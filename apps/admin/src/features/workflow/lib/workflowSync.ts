import type { Pipeline, TaskItem } from '../../../shared/domain';
import { pipelinesStore } from '../mocks/pipelines.ts';
import { tasksStore } from '../mocks/tasks.ts';
import { apiFetch, errorOf } from '../../../shared/api/http.ts';
import { crmModeStore } from '../../../shared/lib/crmMode.ts';
import { markTasksSeen } from './taskNotify.ts';
import { diffPipelines, diffTasks, isSyncableTask, normalizePipeline, pipelineProjection, planInitialPipelines, taskProjection, taskUpdateBody } from './workflowDiff.ts';
import { pushAviso, pushErro, pushNotificacao } from '../../../shared/lib/notify.ts';
import { writableSources } from '../../crm/lib/sourceLink.ts';
import { SEED_DEMO } from '../../../shared/lib/seedDemo.ts';
import { createStore, useStore } from '../../../shared/lib/store.ts';
import { createReconnector } from '../../../shared/lib/reconnect.ts';

// Liga as telas de funis e tarefas à API (docs/api-workflow.md).
//
// As telas continuam lendo e escrevendo as mesmas stores em memória (pipelinesStore e tasksStore).
// Esta camada faz o resto: carrega do servidor na abertura e grava as mudanças depois de um instante.
// Se a API não tem os funis ligados (WORKFLOW_API desligado: as rotas dão 404) ou está fora do ar, o
// modo é "local" e tudo segue como antes, com os dados de exemplo.
//
// Só vão para o servidor as tarefas de oportunidades reais (id numérico, como a API as cria):
// leads, pessoas e empresas ainda são dados de exemplo e não devem poluir o banco.

export type SyncMode = 'loading' | 'api' | 'local';
export const syncModeStore = createStore<SyncMode>('loading');
export const useSyncMode = () => useStore(syncModeStore)[0];

/** Último erro real de sincronização dos funis (null quando tudo ok ou módulo 404 desligado). */
export const workflowErrorStore = createStore<string | null>(null);
export const useWorkflowError = () => useStore(workflowErrorStore)[0];

/** Conflito de edição concorrente (D42, HTTP 409): preserva o rascunho em tela até o usuário recarregar. */
export type PipelineConflict = { pipelineId: string; pipelineName: string; message: string; serverUpdatedAt?: string };
export const pipelineConflictStore = createStore<PipelineConflict | null>(null);
export const usePipelineConflict = () => useStore(pipelineConflictStore)[0];
export const dismissPipelineConflict = () => pipelineConflictStore.set(null);

// ---- rede ----

const FLUSH_MS = 600;
const RETRY_DELAYS_MS = [350, 900];
let subscribed = false;
let inFlight: Promise<SyncMode> | null = null;
const pipeSnap = new Map<string, string>();
const pipeUpdatedAt = new Map<string, string>();
const taskSnap = new Map<string, string>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let flushing: Promise<void> = Promise.resolve();
let silent = false; // mudanças que a própria sincronização faz nas stores não geram nova gravação

type ServerPipeline = Pipeline & { updatedAt?: string };

const withSilence = (fn: () => void) => { silent = true; try { fn(); } finally { silent = false; } };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTransientStatus = (status: number) => status === 401 || status === 408 || status === 429 || status >= 500;

async function fetchWithRetry(path: string): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const res = await apiFetch(path);
      if (res.ok || !isTransientStatus(res.status) || attempt === RETRY_DELAYS_MS.length) return res;
    } catch (err) {
      lastErr = err;
      if (attempt === RETRY_DELAYS_MS.length) throw err;
    }
    await sleep(RETRY_DELAYS_MS[attempt]);
  }
  throw lastErr;
}

const serverError = (res: Response) => errorOf(res, `erro ${res.status}`);

// Falha transitória não pode virar "API desligada" para sempre: volta a tentar sozinho.
const reconnect = createReconnector(() => initWorkflowSync());

function adoptPipelines(raw: ServerPipeline[]) {
  // As fontes de formulário legadas do `config` saem: a verdade é o projeto conectado (sourceLink.ts, B-05).
  const list = raw.map((p) => ({ ...p, sources: writableSources(p.sources) }));
  pipeSnap.clear();
  pipeUpdatedAt.clear();
  list.forEach((p) => {
    pipeSnap.set(p.id, pipelineProjection(p));
    if (typeof p.updatedAt === 'string' && p.updatedAt) pipeUpdatedAt.set(p.id, p.updatedAt);
  });
  withSilence(() => pipelinesStore.set(list));
}

export async function reloadPipelines(): Promise<boolean> {
  const res = await apiFetch('/api/pipelines?archived=1');
  if (!res.ok) return false;
  const raw = (await res.json()) as ServerPipeline[];
  adoptPipelines(raw.map((p) => ({ ...normalizePipeline(p), updatedAt: p.updatedAt })));
  pipelineConflictStore.set(null);
  return true;
}

/** Recarrega do servidor após um conflito D42 (descarta o rascunho local conflitante só por escolha do usuário). */
export async function reloadAfterPipelineConflict(): Promise<boolean> {
  const ok = await reloadPipelines();
  if (ok) pushNotificacao('Funis atualizados', 'A versão mais recente do servidor foi carregada.');
  else pushErro('Não consegui recarregar os funis', 'Confira a conexão e tente de novo.');
  return ok;
}

/** Exclui definitivamente uma pipeline não-padrão sem registros vinculados. */
export async function hardDeletePipeline(id: string): Promise<string | null> {
  if (syncModeStore.get() === 'api') {
    try {
      const res = await apiFetch(`/api/pipelines/${encodeURIComponent(id)}?hard=1`, { method: 'DELETE' });
      if (!res.ok) return await serverError(res);
    } catch {
      return 'Sem conexão com a API para excluir a pipeline.';
    }
  }
  pipeSnap.delete(id);
  withSilence(() => pipelinesStore.set((prev) => prev.filter((p) => p.id !== id)));
  return null;
}

/** Recarrega as tarefas de oportunidades do servidor (ex.: depois de o gate criar as dele). */
export function reloadTasks(): Promise<boolean> {
  if (syncModeStore.get() !== 'api') return Promise.resolve(false);
  // Entra na mesma fila das gravações: recarregar no meio de um POST em andamento deixava o servidor com
  // a tarefa e a tela sem ela, e a gravação seguinte a apagava do servidor. Primeiro grava o que está
  // pendente, depois lê.
  const run = flushing.then(async () => {
    await flushTasks();
    return applyServerTasks();
  });
  flushing = run.then(() => undefined, () => undefined);
  return run;
}

async function applyServerTasks(): Promise<boolean> {
  // No boot, initWorkflowSync roda antes de initCrmSync (crmMode ainda é 'loading'): pedir /api/tasks completo
  // quando não está confirmado como 'local' evita perder tarefas de leads/pessoas na primeira carga.
  const crm = crmModeStore.get() !== 'local';
  const known = new Set(taskSnap.keys());
  const res = await apiFetch(crm ? '/api/tasks' : '/api/tasks?entity=opportunity');
  if (!res.ok) return false;
  const server = (await res.json()) as TaskItem[];
  const serverIds = new Set(server.map((t) => t.id));
  taskSnap.clear();
  server.forEach((t) => taskSnap.set(t.id, taskProjection(t)));
  markTasksSeen(server.map((t) => t.id)); // vieram do servidor: não são "tarefa nova" para as notificações
  // Fica o que é local e ainda não foi gravado (criado enquanto a leitura corria): a próxima gravação o envia.
  const pending = (t: TaskItem) => isSyncableTask(t, crm) && !serverIds.has(t.id) && !known.has(t.id);
  withSilence(() => tasksStore.set((prev) => [
    ...server,
    ...prev.filter((t) => !serverIds.has(t.id) && (!isSyncableTask(t, crm) || pending(t))),
  ]));
  return true;
}

/** Traz do servidor só o que ele calcula (contagens, valores, bloqueadas e atrasadas). */
function mergeComputed(local: Pipeline, saved: Pipeline): Pipeline {
  const byId = new Map(saved.requirements.map((r) => [r.id, r]));
  return {
    ...local,
    counts: saved.counts,
    values: saved.values,
    requirements: local.requirements.map((r) => {
      const s = byId.get(r.id);
      return s ? { ...r, blocked: s.blocked, overdue: s.overdue } : r;
    }),
  };
}

async function flushPipelines() {
  for (const { kind, pipeline } of diffPipelines(pipeSnap, pipelinesStore.get())) {
    // A ordem da lista na tela é a ordem dos funis: vai junto como `position`.
    const position = Math.max(0, pipelinesStore.get().findIndex((x) => x.id === pipeline.id));
    const baseJson = { ...pipeline, sources: writableSources(pipeline.sources), position };
    const expectedUpdatedAt = kind === 'update' ? pipeUpdatedAt.get(pipeline.id) : undefined;
    const json = expectedUpdatedAt ? { ...baseJson, expectedUpdatedAt } : baseJson;
    const res = kind === 'create'
      ? await apiFetch('/api/pipelines', { method: 'POST', json: baseJson })
      : await apiFetch(`/api/pipelines/${encodeURIComponent(pipeline.id)}`, { method: 'PUT', json });
    if (res.ok) {
      const rawSaved = (await res.json()) as ServerPipeline;
      const saved = normalizePipeline(rawSaved);
      if (typeof rawSaved.updatedAt === 'string' && rawSaved.updatedAt) pipeUpdatedAt.set(saved.id, rawSaved.updatedAt);
      pipeSnap.set(pipeline.id, pipelineProjection(pipeline)); // o que foi enviado, não o que voltou
      if (pipelineConflictStore.get()?.pipelineId === pipeline.id) pipelineConflictStore.set(null);
      // o servidor devolve contagens e prazos calculados: entram sem gerar nova gravação
      withSilence(() => pipelinesStore.set((prev) => prev.map((p) => (p.id === saved.id ? mergeComputed(p, saved) : p))));
    } else if (res.status === 409) {
      const body = (await res.json().catch(() => null)) as { error?: string; message?: string; current?: ServerPipeline } | null;
      if (body?.error === 'conflict') {
        const msg = body.message || 'Alguém alterou este funil. Recarregue para não sobrescrever.';
        pipelineConflictStore.set({
          pipelineId: pipeline.id,
          pipelineName: pipeline.name,
          message: msg,
          serverUpdatedAt: body.current?.updatedAt,
        });
        pushAviso(`O funil "${pipeline.name}" foi alterado por outra pessoa`, `${msg} Suas edições nesta tela foram mantidas até você recarregar.`);
        return; // preserva o rascunho digitado em tela
      }
      pushAviso(`Não consegui salvar o funil "${pipeline.name}"`, body?.message || 'Conflito ao salvar o funil.');
      await reloadPipelines(); // volta ao que o servidor tem
      return;
    } else if (res.status === 403 || res.status === 422) {
      pushAviso(`Não consegui salvar o funil "${pipeline.name}"`, await serverError(res));
      await reloadPipelines(); // volta ao que o servidor tem
      return;
    } else {
      pushErro(`Não consegui salvar o funil "${pipeline.name}"`, await serverError(res));
      return; // mantém local; a próxima mudança tenta de novo
    }
  }
}

async function flushTasks() {
  const { create, update, remove } = diffTasks(taskSnap, tasksStore.get(), crmModeStore.get() === 'api');
  for (const t of create) {
    const res = await apiFetch('/api/tasks', { method: 'POST', json: { title: t.title, tag: t.tag, entity: t.entity, entityId: t.entityId, entityName: t.entityName, assignee: t.assignee, assigneeMemberId: t.assigneeMemberId, dueAt: t.dueAt, source: t.source, requirementId: t.requirementId } });
    if (!res.ok) { pushErro('Não consegui salvar a tarefa', await serverError(res)); continue; }
    const saved = (await res.json()) as TaskItem;
    taskSnap.set(saved.id, taskProjection(t));
    markTasksSeen([saved.id]); // só ganhou o id do servidor
    withSilence(() => tasksStore.set((prev) => prev.map((x) => (x.id === t.id ? { ...x, id: saved.id } : x))));
    if (t.done) update.push({ ...t, id: saved.id });
  }
  for (const t of update) {
    const res = await apiFetch(`/api/tasks/${encodeURIComponent(t.id)}`, { method: 'PUT', json: taskUpdateBody(t) });
    if (res.ok) taskSnap.set(t.id, taskProjection(t));
    else if (res.status === 403 || res.status === 409 || res.status === 422) {
      pushAviso('Não consegui atualizar a tarefa', await serverError(res));
      await applyServerTasks(); // desfaz o estado otimista para não travar a fila nem mostrar concluída sem estar
      return;
    } else pushErro('Não consegui atualizar a tarefa', await serverError(res));
  }
  for (const id of remove) {
    const res = await apiFetch(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) taskSnap.delete(id);
    else { pushAviso('Esta tarefa não pode ser apagada', await serverError(res)); await applyServerTasks(); }
  }
}

function schedule() {
  if (silent || syncModeStore.get() !== 'api') return;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushing = flushing.then(async () => {
      try { await flushPipelines(); await flushTasks(); } catch (err) { pushErro('Sem conexão com a API', 'As últimas alterações de funis e tarefas ainda não foram salvas.'); console.error(err); }
    });
  }, FLUSH_MS);
}

/** Chamada na abertura do admin e em reconexões. Decide o modo e liga a gravação automática. */
export function initWorkflowSync(): Promise<SyncMode> {
  if (syncModeStore.get() === 'api') return Promise.resolve('api');
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const res = await fetchWithRetry('/api/pipelines?archived=1');
      if (res.status === 404) {
        workflowErrorStore.set(null);
        syncModeStore.set('local');
        reconnect.clear(); // desligado por flag: estado definitivo, não adianta insistir
        return 'local'; // WORKFLOW_API desligado
      }
      if (!res.ok) {
        const msg = await serverError(res);
        if (!workflowErrorStore.get()) pushErro('Não consegui carregar os funis do servidor', msg); // só no primeiro tropeço
        workflowErrorStore.set(msg);
        syncModeStore.set('local');
        reconnect.schedule();
        return 'local';
      }
      const raw = (await res.json()) as ServerPipeline[];
      const list = raw.map((p) => ({ ...normalizePipeline(p), updatedAt: p.updatedAt }));
      workflowErrorStore.set(null);
      syncModeStore.set('api');
      reconnect.clear();
      const plan = planInitialPipelines(list.length, SEED_DEMO);
      if (plan === 'seed') {
        // Só em desenvolvimento (VITE_SEED_DEMO=1): sobe os funis de exemplo que a tela já mostra, uma única vez.
        const seed = pipelinesStore.get();
        for (const [position, p] of seed.entries()) {
          const r = await apiFetch('/api/pipelines', { method: 'POST', json: { ...p, position } });
          if (!r.ok) { pushErro('Não consegui criar os funis de exemplo', await serverError(r)); break; }
        }
        await reloadPipelines();
        pushNotificacao('Funis de exemplo criados no servidor', 'A partir de agora os funis e as tarefas de oportunidades são salvos na API.');
      } else {
        // Servidor vazio em produção: nada é criado e o exemplo local sai da tela (a lista fica realmente vazia).
        adoptPipelines(list);
      }
      await applyServerTasks();
      if (!subscribed) {
        subscribed = true;
        pipelinesStore.subscribe(schedule);
        tasksStore.subscribe(schedule);
      }
      return 'api';
    } catch {
      workflowErrorStore.set('Sem conexão com a API.');
      syncModeStore.set('local'); // API fora do ar: segue com os dados de exemplo sem travar nova tentativa
      reconnect.schedule();
      return 'local';
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/** Tenta reconectar o sync de funis e tarefas após falha transitória. */
export function retryWorkflowSync(): Promise<SyncMode> {
  return initWorkflowSync();
}

// Em desenvolvimento, recarregar este módulo a quente criaria uma segunda sincronização sobre as mesmas
// stores, que brigaria com a primeira (uma cria o que a outra apaga, sem parar). Recarrega a página.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

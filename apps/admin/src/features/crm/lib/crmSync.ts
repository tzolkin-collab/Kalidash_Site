import type { Company, Lead, Person } from '../../../shared/domain';
import { leadsStore } from '../mocks/leads.ts';
import { companiesStore, peopleStore } from '../mocks/people.ts';
import { ApiError, apiFetch, errorOf, fetchAllPages } from '../../../shared/api/http.ts';
import { crmModeStore } from '../../../shared/lib/crmMode.ts';
import { formatCnpj } from './documents.ts';
import { startHistorySync } from './historySync.ts';
import { pushAviso, pushErro, pushNotificacao } from '../../../shared/lib/notify.ts';
import type { Store } from '../../../shared/lib/store.ts';
import { createStore, useStore } from '../../../shared/lib/store.ts';
import { SEED_DEMO } from '../../../shared/lib/seedDemo.ts';
import { createReconnector } from '../../../shared/lib/reconnect.ts';
import { diffById, shouldSeedCrm } from '../../workflow/lib/workflowDiff.ts';
import { reloadPipelines, reloadTasks } from '../../workflow/lib/workflowSync.ts';
import { tasksStore } from '../../workflow/mocks/tasks.ts';

// Liga pessoas, empresas e leads à API (docs/api-crm.md), no mesmo molde de workflowSync.ts: as telas
// seguem lendo e escrevendo as stores em memória; esta camada carrega do servidor na abertura e grava
// as mudanças depois de um instante. Sem CRM_API na API (rotas dão 404) ou com ela fora do ar, o modo
// é "local" e tudo segue com os dados de exemplo.
//
// CPF: o servidor guarda cifrado e devolve mascarado ("•••.•••.•••-35"). A store mostra o mascarado;
// "revelar" busca o completo (revealPersonDocument). Reenviar o mascarado não muda nada no servidor.

type Spec<T extends { id: string }> = {
  key: string;
  label: string;
  path: string;
  store: Store<T[]>;
  name: (x: T) => string;
  /** Ajusta o que veio do servidor para o formato que as telas esperam. */
  fromServer: (x: T) => T;
  /** Depois de gravar: traz do servidor o que ele decide (ex.: CPF mascarado), sem apagar edições novas. */
  merge: (current: T, sent: T, saved: T) => T;
};

/** Último erro real de carga do CRM (null quando conectado ou módulo 404 desligado). */
export const crmErrorStore = createStore<string | null>(null);
export const useCrmError = () => useStore(crmErrorStore)[0];

// Falha transitoria nao pode virar "CRM desligado" para sempre: volta a tentar sozinho.
const reconnect = createReconnector(() => initCrmSync());

const FLUSH_MS = 600;
const RETRY_DELAYS_MS = [350, 900];
const snap = { people: new Map<string, string>(), companies: new Map<string, string>(), leads: new Map<string, string>() } as Record<string, Map<string, string>>;
let subscribed = false;
let inFlight: Promise<void> | null = null;
let silent = false;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let flushing: Promise<void> = Promise.resolve();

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

const projection = (x: unknown) => JSON.stringify(x);
const withSilence = (fn: () => void) => { silent = true; try { fn(); } finally { silent = false; } };

const people: Spec<Person> = {
  key: 'people', label: 'a pessoa', path: '/api/crm/people', store: peopleStore, name: (p) => p.name,
  fromServer: (p) => p,
  merge: (current, sent, saved) => (current.document === sent.document ? { ...current, document: saved.document } : current),
};
const companies: Spec<Company> = {
  key: 'companies', label: 'a empresa', path: '/api/crm/companies', store: companiesStore, name: (c) => c.name,
  // o servidor guarda o CNPJ só com letras e números; as telas o mostram formatado
  fromServer: (c) => (typeof c.document === 'string' && c.document ? { ...c, document: formatCnpj(c.document) } : c),
  merge: (current) => current,
};
const leads: Spec<Lead> = {
  key: 'leads', label: 'o lead', path: '/api/crm/leads', store: leadsStore, name: (l) => l.name,
  fromServer: (l) => l,
  // quem só enxerga os próprios leads cria sempre em nome próprio: o servidor devolve o responsável que valeu
  merge: (current, sent, saved) => (current.ownerId === sent.ownerId && saved.ownerId !== current.ownerId ? { ...current, ownerId: saved.ownerId } : current),
};
const specs = [people, companies, leads] as unknown as Spec<{ id: string }>[];

const serverError = (res: Response) => errorOf(res, `erro ${res.status}`);

type HydrateResult = { ok: true } | { ok: false; notFound?: boolean; forbidden?: boolean; error: string };

/** Baixa tudo (inclusive arquivados) em páginas de 500, com retry curto em falha transitória e preservando a causa real. */
async function hydrateDetailed(spec: Spec<{ id: string }>): Promise<HydrateResult> {
  let lastError = `falha ao carregar ${spec.key}`;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const list = await fetchAllPages<{ id: string }>(spec.path, { query: 'archived=1' });
      const items = list.map(spec.fromServer);
      snap[spec.key].clear();
      items.forEach((x) => snap[spec.key].set(x.id, projection(x)));
      withSilence(() => spec.store.set(items));
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastError = msg || lastError;
      if (err instanceof ApiError && err.status === 404) return { ok: false, notFound: true, error: lastError };
      if ((err instanceof ApiError && err.status === 403) || /permiss|proibid|403/i.test(msg)) {
        return { ok: false, forbidden: true, error: lastError };
      }
      if (attempt < RETRY_DELAYS_MS.length) await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
  return { ok: false, error: lastError };
}

async function hydrate(spec: Spec<{ id: string }>): Promise<boolean> {
  return (await hydrateDetailed(spec)).ok;
}

async function flushSpec(spec: Spec<{ id: string }>) {
  const { create, update } = diffById(snap[spec.key], spec.store.get(), projection);
  const jobs = [...create.map((x) => ({ x, post: true })), ...update.map((x) => ({ x, post: false }))];
  let savedAny = false;
  for (const { x, post } of jobs) {
    const res = post
      ? await apiFetch(spec.path, { method: 'POST', json: x })
      : await apiFetch(`${spec.path}/${encodeURIComponent(x.id)}`, { method: 'PUT', json: x });
    if (res.ok) {
      savedAny = true;
      const saved = spec.fromServer((await res.json()) as { id: string });
      snap[spec.key].set(x.id, projection(x));
      withSilence(() => spec.store.set((prev) => prev.map((c) => {
        if (c.id !== x.id) return c;
        const merged = spec.merge(c, x, saved);
        if (merged !== c && projection(merged) !== projection(c) && projection(c) === projection(x)) snap[spec.key].set(x.id, projection(merged)); // nada novo do usuário: o snapshot acompanha
        return merged;
      })));
    } else if (res.status === 403 || res.status === 409 || res.status === 422) {
      pushAviso(`Não consegui salvar ${spec.label} "${spec.name(x)}"`, await serverError(res));
      await hydrate(spec); // volta ao que o servidor tem para não travar as próximas gravações
      return;
    } else {
      pushErro(`Não consegui salvar ${spec.label} "${spec.name(x)}"`, await serverError(res));
      return; // mantém local; a próxima mudança tenta de novo
    }
  }
  if (savedAny && tasksStore.get().some((t) => !t.done && t.requirementId)) {
    void reloadTasks();
  }
}

function schedule() {
  if (silent || crmModeStore.get() !== 'api') return;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushing = flushing.then(async () => {
      try { for (const s of specs) await flushSpec(s); } catch (err) { pushErro('Sem conexão com a API', 'As últimas alterações de pessoas, empresas e leads ainda não foram salvas.'); console.error(err); }
    });
  }, FLUSH_MS);
}

/** Estado interno, para diagnóstico (console e testes). */
export const crmSyncState = () => ({ started: subscribed || crmModeStore.get() === 'api', silent, pending: flushTimer !== undefined, snapshots: { people: snap.people.size, companies: snap.companies.size, leads: snap.leads.size } });

/** Revela o CPF completo de uma pessoa. A store passa a ter o completo (sem contar como edição). */
export async function revealPersonDocument(id: string): Promise<string | null> {
  if (crmModeStore.get() !== 'api') return null;
  const res = await apiFetch(`/api/crm/people/${encodeURIComponent(id)}/document`);
  if (!res.ok) { pushErro('Não consegui revelar o CPF', await serverError(res)); return null; }
  const { document } = (await res.json()) as { document: string };
  withSilence(() => peopleStore.set((prev) => prev.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p, document: document || undefined };
    snap.people.set(id, projection(next));
    return next;
  })));
  return document;
}

/** Grava agora o que está pendente (sem esperar o intervalo) e espera terminar. */
function flushNow(): Promise<void> {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  const run = flushing.then(async () => { for (const s of specs) await flushSpec(s); });
  flushing = run.catch(() => undefined);
  return run;
}

/** Relê pessoas, empresas e leads do servidor, depois de gravar o que estiver pendente. */
export async function reloadCrm(): Promise<boolean> {
  if (crmModeStore.get() !== 'api') return false;
  await flushNow();
  const all = await Promise.all(specs.map((s) => hydrateDetailed(s)));
  return all.every((r) => r.ok || r.forbidden); // 403: coleção que a pessoa não pode ver, não é falha
}

export type QualifyOnServer =
  | { ok: true; lead: Lead; opportunityId: string; movedTasks: number }
  | { ok: false; title: string; detail: string; blockers?: string[] };

/**
 * Qualifica no servidor (POST /api/crm/leads/{id}/qualify, WP4-2): a oportunidade nasce na primeira etapa aberta,
 * as tarefas abertas vão junto e o lead vira QUALIFIED, tudo numa transação. Antes, o admin só escrevia na memória
 * do navegador e o lead apontava para uma oportunidade que não existia (B-01).
 */
export async function qualifyLeadOnServer(lead: Lead, extra: { value?: number; ownerId?: string }): Promise<QualifyOnServer> {
  try {
    await flushNow(); // o servidor confere valor e dono no lead que ele tem: as edições pendentes vão antes
  } catch {
    return { ok: false, title: 'Sem conexão com a API', detail: 'O lead não foi qualificado. Tente de novo.' };
  }
  const body: Record<string, unknown> = {};
  if (extra.value !== undefined) body.value = extra.value;
  if (extra.ownerId !== undefined) body.ownerId = extra.ownerId;
  let res: Response;
  try {
    res = await apiFetch(`${leads.path}/${encodeURIComponent(lead.id)}/qualify`, { method: 'POST', json: body });
  } catch {
    return { ok: false, title: 'Sem conexão com a API', detail: 'O lead não foi qualificado. Tente de novo.' };
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; blockers?: { label: string }[]; lead?: Lead; opportunity?: { id: string | number }; movedTasks?: number };

  if (res.ok && data.lead && data.opportunity) {
    const saved = leads.fromServer(data.lead);
    snap.leads.set(saved.id, projection(saved));
    withSilence(() => leadsStore.set((prev) => prev.map((l) => (l.id === saved.id ? saved : l))));
    void reloadTasks(); // as tarefas do lead agora são da oportunidade
    void reloadPipelines();
    return { ok: true, lead: saved, opportunityId: String(data.opportunity.id), movedTasks: data.movedTasks ?? 0 };
  }
  if (res.status === 409 && data.blockers?.length) {
    void reloadTasks(); // o gate pode ter aberto a tarefa do requisito
    const labels = data.blockers.map((b) => b.label);
    return { ok: false, title: `${lead.name} não pode ser qualificado ainda`, detail: labels.length === 1 ? `Pendente: ${labels[0]}.` : `${labels.length} tarefas pendentes: ${labels.join(', ')}.`, blockers: labels };
  }
  if (res.status === 409) await hydrate(leads as unknown as Spec<{ id: string }>); // já qualificado ou descartado em outra aba: mostra o que o servidor tem
  return { ok: false, title: `Não consegui qualificar ${lead.name}`, detail: data.error ?? `A API respondeu ${res.status}.` };
}

/** Semeia o servidor vazio com os exemplos que a tela já mostra. Devolve se algum CPF ficou de fora. */
async function seed(): Promise<{ failed: boolean; withoutKey: boolean }> {
  let withoutKey = false;
  for (const s of specs) {
    for (const x of s.store.get()) {
      let res = await apiFetch(s.path, { method: 'POST', json: x });
      if (res.status === 422 && s.key === 'people') {
        const msg = await serverError(res);
        if (msg.includes('DATA_KEY')) {
          withoutKey = true;
          res = await apiFetch(s.path, { method: 'POST', json: { ...x, document: undefined } });
        } else {
          pushErro(`Exemplo recusado pelo servidor (${s.name(x)})`, msg);
          continue;
        }
      }
      if (!res.ok) { pushErro(`Não consegui criar o exemplo "${s.name(x)}"`, await serverError(res)); return { failed: true, withoutKey }; }
    }
  }
  return { failed: false, withoutKey };
}

/** Chamada na abertura do admin (depois do initWorkflowSync) e em reconexões. */
export function initCrmSync(): Promise<void> {
  if (crmModeStore.get() === 'api') return Promise.resolve();
  if (inFlight) return inFlight;

  inFlight = (async () => {
    const activeSpecs: Spec<{ id: string }>[] = [];
    try {
      // Em desenvolvimento com VITE_SEED_DEMO=1, checa contagens antes de hidratar para semear exemplos se tudo estiver vazio.
      // Em produção (SEED_DEMO=false), pula essa rodada inteira (~0,4s economizados) e deixa a própria hidratação
      // distinguir 404 (CRM_API desligado) e 403 (permissão por coleção, sem derrubar o CRM inteiro do Vendedor).
      if (SEED_DEMO) {
        const countResponses = await Promise.all(specs.map((s) => fetchWithRetry(`${s.path}?archived=1&limit=1`)));
        if (countResponses.some((r) => r.status === 404)) {
          crmErrorStore.set(null);
          crmModeStore.set('local');
          reconnect.clear();
          return;
        }
        const firstErr = countResponses.find((r) => !r.ok && r.status !== 403);
        if (firstErr) {
          const msg = await serverError(firstErr);
          if (!crmErrorStore.get()) pushErro('Não consegui carregar o CRM do servidor', msg);
          crmErrorStore.set(msg);
          crmModeStore.set('local');
          reconnect.schedule();
          return;
        }
        if (countResponses.every((r) => r.ok)) {
          const counts = countResponses.map((r) => Number(r.headers.get('X-Total-Count') ?? '1'));
          if (shouldSeedCrm(counts, SEED_DEMO)) {
            const { failed, withoutKey } = await seed();
            if (!failed) pushNotificacao('Pessoas, empresas e leads de exemplo criados no servidor', 'A partir de agora são salvos na API.');
            if (withoutKey) pushAviso('CPFs de exemplo não foram salvos', 'O servidor não tem DATA_KEY configurada. Defina-a na API para guardar CPFs.');
          }
        }
      }

      // As três coleções baixam ao mesmo tempo; 404 = CRM_API desligado; 403 = coleção sem permissão (segue com as demais).
      const hydrated = await Promise.all(specs.map((s) => hydrateDetailed(s)));
      if (hydrated.some((r) => !r.ok && r.notFound)) {
        crmErrorStore.set(null);
        crmModeStore.set('local');
        reconnect.clear(); // desligado por flag: estado definitivo, não adianta insistir
        return;
      }
      for (const [i, s] of specs.entries()) {
        const res = hydrated[i];
        if (res.ok) {
          activeSpecs.push(s);
        } else if (!res.forbidden) {
          console.error('[crmSync] falha ao carregar', s.key, res.error);
          if (!crmErrorStore.get()) pushErro('Não consegui carregar o CRM do servidor', `Falha ao carregar ${s.label}: ${res.error}`);
          crmErrorStore.set(`${s.key}: ${res.error}`);
          crmModeStore.set('local');
          reconnect.schedule();
          return;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sem conexão com a API.';
      console.error('[crmSync] erro na inicialização:', err);
      if (!crmErrorStore.get()) pushErro('Não consegui carregar o CRM do servidor', msg);
      crmErrorStore.set(msg);
      crmModeStore.set('local');
      reconnect.schedule();
      return;
    } finally {
      inFlight = null;
    }

    crmErrorStore.set(null);
    crmModeStore.set('api');
    reconnect.clear();
    // Numa reconexão, o encadeamento da abertura (App.tsx) já passou: as fontes dos projetos
    // precisam ser ligadas aqui, senão ficam no estado de exemplo mesmo com a API de volta.
    // Import dinâmico só para não criar ciclo com projectSources → workflowSync → crmMode.
    void import('../../projects/lib/projectSources.ts').then((m) => m.startProjectSources());
    void reloadTasks(); // agora que o CRM está na API, as tarefas de leads, pessoas e empresas também
    void startHistorySync(); // e o histórico de mudanças
    if (!subscribed) {
      subscribed = true;
      for (const s of activeSpecs) s.store.subscribe(schedule);
    }
  })();

  return inFlight;
}

/** Tenta reconectar o sync do CRM após falha transitória. */
export function retryCrmSync(): Promise<void> {
  return initCrmSync();
}

/**
 * Cria uma empresa imediatamente na API (quando ligada) e atualiza a store sem disparar um segundo POST no debounce.
 * Necessário quando uma oportunidade ou lead vai vincular a empresa recém-criada em seguida.
 */
export async function createCompanyImmediate(company: Company): Promise<{ ok: true; company: Company } | { ok: false; error: string }> {
  if (crmModeStore.get() !== 'api') {
    companiesStore.set((prev) => [company, ...prev]);
    return { ok: true, company };
  }
  try {
    const res = await apiFetch(companies.path, { method: 'POST', json: company });
    if (!res.ok) return { ok: false, error: await serverError(res) };
    const saved = companies.fromServer((await res.json()) as Company);
    snap.companies.set(saved.id, projection(saved));
    withSilence(() => companiesStore.set((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]));
    return { ok: true, company: saved };
  } catch {
    return { ok: false, error: 'A API não respondeu.' };
  }
}

// Em desenvolvimento, recarregar este módulo a quente criaria uma segunda sincronização sobre as mesmas
// stores, que brigaria com a primeira (uma cria o que a outra apaga, sem parar). Recarrega a página.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

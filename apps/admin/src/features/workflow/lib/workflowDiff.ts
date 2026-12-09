import { statusOf } from './taskStatus.ts';
import type { Pipeline, TaskItem } from '../../../shared/domain';
import { writableSources } from '../../crm/lib/sourceLink.ts';

// Partes puras da sincronização de funis e tarefas com a API (sem rede nem stores), testadas em
// tests/workflowDiff.test.ts. A orquestração fica em workflowSync.ts.

/** Campos calculados pelo servidor: não contam para saber se o funil mudou. */
export function pipelineProjection(p: Pipeline): string {
  const { counts: _c, values: _v, ...rest } = p;
  void _c; void _v;
  // Fontes de formulário vêm dos projetos (sourceLink.ts): não contam como edição do funil.
  return JSON.stringify({ ...rest, sources: writableSources(p.sources), requirements: p.requirements.map(({ blocked: _b, overdue: _o, ...r }) => (void _b, void _o, r)) });
}

/** Pipeline padrão do site (recebe o formulário principal): não pode ser arquivada ou excluída. */
export const isDefaultPipeline = (p: Pick<Pipeline, 'id' | 'isDefault'>): boolean => Boolean(p.isDefault || p.id === 'q4');

/** O servidor omite o que está vazio; as telas esperam sempre arrays e mapas. */
export function normalizePipeline(raw: Partial<Pipeline> & { id: string; name: string }): Pipeline {
  return {
    offer: '',
    stages: [],
    sources: [],
    requirements: [],
    counts: {},
    values: {},
    customFields: [],
    taskTags: [],
    qualifyRequires: [],
    ownerIds: [],
    steps: [],
    ...raw,
    isDefault: Boolean(raw.isDefault || raw.id === 'q4'),
  } as Pipeline;
}

export type PipelineChange = { kind: 'create' | 'update'; pipeline: Pipeline };

/** O que precisa ir ao servidor: funis novos (sem snapshot) e alterados. */
export function diffPipelines(snapshot: Map<string, string>, current: Pipeline[]): PipelineChange[] {
  const out: PipelineChange[] = [];
  for (const p of current) {
    const before = snapshot.get(p.id);
    if (before === undefined) out.push({ kind: 'create', pipeline: p });
    else if (before !== pipelineProjection(p)) out.push({ kind: 'update', pipeline: p });
  }
  return out;
}

/**
 * O que fazer na abertura com o servidor respondendo: 'adopt' (já tem funis), 'seed' (vazio e VITE_SEED_DEMO=1:
 * sobe os exemplos) ou 'empty' (vazio em produção: a tela fica vazia e nada é criado no servidor, D37).
 */
export const planInitialPipelines = (serverCount: number, seedDemo: boolean): 'adopt' | 'seed' | 'empty' =>
  serverCount > 0 ? 'adopt' : seedDemo ? 'seed' : 'empty';

/** Semear pessoas, empresas e leads: só com as três coleções vazias no servidor e VITE_SEED_DEMO=1 (D37). */
export const shouldSeedCrm = (serverCounts: number[], seedDemo: boolean): boolean => seedDemo && serverCounts.every((n) => n === 0);

/**
 * Id de oportunidade real: a API cria como número (`179000...`, via POST /api/leads) ou como
 * `opp-<número>` (`opp-17961038244313222001`, via POST /api/crm/leads/{id}/qualify).
 * Exemplos do protótipo (`o1`, `opp-lz3a`, `opp-x`) não são.
 * Regra (B-10): só as reais sincronizam tarefas com o servidor, então oportunidade de exemplo NUNCA aparece com a API
 * ligada (`withSampleOpportunities`); assim não há ficha com tarefas "mudas" (concluir na tela e o servidor não saber,
 * o que deixaria o gate travado). Em produção a semeadura está desligada (D37) e a lista só tem ids reais.
 */
export const isRealOpportunityId = (id: string) => /^(?:opp-)?\d+$/.test(id);
/** Oportunidades de exemplo (criadas só na memória, ex.: qualificar lead) só valem fora do modo API. */
export const withSampleOpportunities = <T>(samples: T[], api: T[], apiMode: boolean): T[] => (apiMode ? api : [...samples, ...api]);

/** Com o CRM na API (`crm`), tarefas de leads, pessoas e empresas também vão ao servidor: esses registros existem lá. */
export const isSyncableTask = (t: TaskItem, crm = false) =>
  (t.entity === 'opportunity' && isRealOpportunityId(t.entityId)) || (crm && (t.entity === 'lead' || t.entity === 'person' || t.entity === 'company'));

export function taskProjection(t: TaskItem): string {
  return JSON.stringify([t.title, t.tag, t.assignee ?? null, t.assigneeMemberId ?? null, t.dueAt ?? null, t.done, statusOf(t)]);
}

/**
 * Corpo do PUT /api/tasks/{id}. Prazo e responsável vazios vão como `null` (B-07): `undefined` some do JSON e o
 * servidor entende "não enviado", então limpar o campo na ficha voltava no F5. O servidor aceitar `null` é do WP4-1.
 */
export const taskUpdateBody = (t: TaskItem) => ({
  title: t.title,
  tag: t.tag,
  assignee: t.assignee ?? null,
  // assigneeMemberId vai JUNTO do texto, nunca no lugar dele: a tarefa que já existe em produção só tem o nome, e
  // o servidor resolve o nome a partir do id quando ele vem (workflow_tasks.go). Mandar só o id apagaria o
  // responsável das tarefas antigas; mandar só o texto é o que fazia o filtro confundir homônimos.
  assigneeMemberId: t.assigneeMemberId ?? null,
  dueAt: t.dueAt ?? null,
  done: t.done,
  status: statusOf(t),
});

export type TaskChanges = { create: TaskItem[]; update: TaskItem[]; remove: string[] };

export function diffTasks(snapshot: Map<string, string>, current: TaskItem[], crm = false): TaskChanges {
  const mine = current.filter((t) => isSyncableTask(t, crm));
  const ids = new Set(mine.map((t) => t.id));
  return {
    create: mine.filter((t) => !snapshot.has(t.id)),
    update: mine.filter((t) => snapshot.has(t.id) && snapshot.get(t.id) !== taskProjection(t)),
    remove: [...snapshot.keys()].filter((id) => !ids.has(id)),
  };
}

/** Diff genérico por id (pessoas, empresas e leads): novos e alterados, comparando a projeção de cada um. */
export function diffById<T extends { id: string }>(snapshot: Map<string, string>, current: T[], projection: (x: T) => string): { create: T[]; update: T[] } {
  const create: T[] = [];
  const update: T[] = [];
  for (const x of current) {
    const before = snapshot.get(x.id);
    if (before === undefined) create.push(x);
    else if (before !== projection(x)) update.push(x);
  }
  return { create, update };
}

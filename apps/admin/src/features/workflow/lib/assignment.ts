import type { Lead, Pipeline, TaskItem, TeamMember } from '../../../shared/domain';

// Quem responde por um registro: a distribuição de leads e o SLA de primeiro contato do funil (WP4-4, D30/D31) e o
// filtro por responsável de Leads e Tarefas (D19). Partes puras, sem React — testadas em tests/assignment.test.ts.
//
// O contrato é o do `config` do funil na API (apps/api/workflow_pipelines.go, lead_assignment.go, lead_sla.go):
//   assignment               "manual" (padrão) ou "roundRobin"; qualquer outro valor é 422
//   slaFirstContactMinutes   inteiro de minutos; ausente ou 0 = SLA_DEFAULT_MINUTES; < 0 ou > SLA_MAX_MINUTES é 422
// Os dois campos viajam no mesmo PUT /api/pipelines/{id} que já leva sources, qualifyRequires, ownerIds e steps.

export type Assignment = NonNullable<Pipeline['assignment']>;

/** Padrão da API quando o funil não diz nada (lead_sla.go: slaDefaultMinutes). */
export const SLA_DEFAULT_MINUTES = 60;
/** Teto de 7 dias (lead_sla.go: slaMaxMinutes). Acima disso é erro de digitação, e a API responde 422. */
export const SLA_MAX_MINUTES = 7 * 24 * 60;

export const ASSIGNMENT_LABEL: Record<Assignment, string> = {
  manual: 'Distribuir manualmente',
  roundRobin: 'Rodízio entre os vendedores',
};

/** Como este funil distribui o lead que entra. Ausente ou vazio vale "manual". */
export const assignmentOf = (p: Pick<Pipeline, 'assignment'>): Assignment => (p.assignment === 'roundRobin' ? 'roundRobin' : 'manual');

/** O prazo que vale de fato: 0, ausente ou fora da faixa caem no padrão, como o worker do SLA faz. */
export function slaMinutesOf(p: Pick<Pipeline, 'slaFirstContactMinutes'>): number {
  const n = p.slaFirstContactMinutes ?? 0;
  return n <= 0 || n > SLA_MAX_MINUTES ? SLA_DEFAULT_MINUTES : n;
}

/** "45 min", "2 h", "1 h 30 min" — igual ao minutesLabel da API, para a ajuda e o aviso dizerem o mesmo. */
export function minutesLabel(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}

/**
 * O que o campo de minutos aceita antes de ir para o funil. Vazio ou 0 significa "volta ao padrão" e sai do
 * payload (`value: undefined`); o resto tem de ser inteiro até SLA_MAX_MINUTES, senão a API responderia 422 e a
 * gravação automática desfaria a edição na tela.
 */
export function readSlaMinutes(text: string): { value?: number; problem?: string } {
  const t = text.trim();
  if (!t) return {};
  if (!/^\d+$/.test(t)) return { problem: 'Use só números inteiros de minutos.' };
  const n = Number(t);
  if (n === 0) return {};
  if (n > SLA_MAX_MINUTES) return { problem: `O máximo é ${SLA_MAX_MINUTES} minutos (7 dias).` };
  return { value: n };
}

/**
 * Quem entra no rodízio deste funil: só Vendedor ATIVO (Gerente e Admin ficam fora, mesmo podendo ser dono de um
 * lead à mão) e, quando o funil tem responsáveis em `ownerIds`, só quem está na lista. Mesma regra do
 * eligibleSellers da API — aqui serve para a tela avisar antes que o lead caia sem dono.
 */
export function roundRobinPool(team: TeamMember[], ownerIds?: string[]): TeamMember[] {
  const allowed = new Set((ownerIds ?? []).filter(Boolean));
  return team.filter((m) => m.role === 'SELLER' && m.status === 'ACTIVE' && (allowed.size === 0 || allowed.has(m.id)));
}

// ---- filtro por responsável (D19) ------------------------------------------------------------------------------

/** Valor do filtro: '' = todos, NO_OWNER = sem responsável, qualquer outro = id de TeamMember. */
export const NO_OWNER = '__none__';

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase();

/**
 * O registro passa no filtro por responsável? O vínculo que vale é o id da equipe; o texto antigo
 * (`Lead.owner`, `TaskItem.assignee`) só entra quando não há id, para o registro de antes do login não
 * desaparecer da lista de quem o atende.
 */
export function matchesOwner(
  filter: string,
  record: { memberId?: string; legacy?: string },
  nameOfMember: (id: string) => string | undefined,
): boolean {
  if (!filter) return true;
  const { memberId } = record;
  if (filter === NO_OWNER) return !memberId && !norm(record.legacy);
  if (memberId) return memberId === filter;
  const name = nameOfMember(filter);
  return Boolean(name) && norm(record.legacy) === norm(name);
}

export const leadOwnerRef = (l: Pick<Lead, 'ownerId' | 'owner'>) => ({ memberId: l.ownerId, legacy: l.owner });
export const taskOwnerRef = (t: Pick<TaskItem, 'assigneeMemberId' | 'assignee'>) => ({ memberId: t.assigneeMemberId, legacy: t.assignee });

/**
 * As pessoas que o filtro oferece: a equipe que não está desativada, mais quem já responde por algum registro da
 * lista (inclusive quem saiu da equipe) — senão o filtro não acha o que está na tela. Em ordem alfabética.
 */
export function ownerOptions(team: TeamMember[], used: { memberId?: string; legacy?: string }[]): { id: string; name: string }[] {
  const byId = new Map(team.map((m) => [m.id, m]));
  const out = new Map<string, string>();
  for (const m of team) if (m.status !== 'DISABLED') out.set(m.id, m.name);
  for (const r of used) {
    if (r.memberId && !out.has(r.memberId)) out.set(r.memberId, byId.get(r.memberId)?.name ?? 'Fora da equipe');
  }
  return [...out].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Valor do seletor quando o responsável da tarefa não é (mais) alguém da equipe: preserva o texto que está lá. */
export const LEGACY_OWNER = '__legacy__';

/**
 * Qual id o seletor de responsável mostra ao abrir uma tarefa. A tarefa nova já traz `assigneeMemberId`; a antiga só
 * tem o nome, então o id é resolvido pelo nome. Nome que não é de ninguém da equipe (alguém que saiu) vira
 * `LEGACY_OWNER`, para o texto não ser apagado em silêncio ao salvar.
 */
export function memberIdOfTask(task: Pick<TaskItem, 'assigneeMemberId' | 'assignee'> | null | undefined, team: TeamMember[]): string {
  if (!task) return '';
  if (task.assigneeMemberId) return task.assigneeMemberId;
  const name = norm(task.assignee);
  if (!name) return '';
  return team.find((m) => norm(m.name) === name)?.id ?? LEGACY_OWNER;
}

/**
 * O que gravar a partir da escolha do seletor. Manda sempre os DOIS campos: o id identifica a pessoa sem ambiguidade
 * (homônimo) e o texto mantém a tarefa legível para quem lê pela API ou pelo histórico — e é o que sobra quando a
 * pessoa sai da equipe.
 */
export function ownerFields(
  selectedId: string,
  team: TeamMember[],
  task?: Pick<TaskItem, 'assignee'> | null,
): { assignee?: string; assigneeMemberId?: string } {
  if (selectedId === LEGACY_OWNER) return { assignee: task?.assignee || undefined, assigneeMemberId: undefined };
  const member = team.find((m) => m.id === selectedId);
  if (!member) return { assignee: undefined, assigneeMemberId: undefined };
  return { assignee: member.name, assigneeMemberId: member.id };
}

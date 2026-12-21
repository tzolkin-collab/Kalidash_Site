import type { Pipeline, TaskItem, TaskStatus } from '../../../shared/domain.ts';
import { addDays, isoToDateKey } from '../../../shared/components/calendar/calendarDates.ts';
import { matchesOwner, taskOwnerRef } from './assignment.ts';
import { TASK_STATUSES, statusOf } from './taskStatus.ts';

export type ScheduleBucket = 'overdue' | 'today' | 'week' | 'later' | 'nodate' | 'done';
export type TaskScopeFilter = 'open' | 'mine' | 'overdue' | 'today' | 'blocking' | 'done' | 'all';

export type TaskFilterState = {
  scope: TaskScopeFilter;
  search: string;
  /**
   * Responsável (D19): o **id da pessoa da equipe**, `NO_OWNER` para "sem responsável" ou vazio para não filtrar.
   * Quem compara é `matchesOwner` (lib/assignment.ts), que também acha a tarefa antiga pelo nome quando ela não
   * tem id — nenhuma tarefa que está em produção some do filtro por causa disso.
   */
  assignee: string;
  tag: string;
  source: '' | TaskItem['source'];
  currentUserId?: string;
  currentUserName?: string;
  /** Nome de uma pessoa da equipe pelo id, para casar o filtro com a tarefa antiga que só tem texto. */
  nameOfMember?: (id: string) => string | undefined;
};

export type BlockingInfo = {
  gate: 'ENTER' | 'EXIT';
  stageName: string;
  pipelineId: string;
  pipelineName: string;
};

export type TaskSummary = {
  open: number;
  overdue: number;
  today: number;
  week: number;
  blocking: number;
  done: number;
};

export type ScheduleGroup = {
  id: ScheduleBucket;
  label: string;
  danger?: boolean;
  tasks: TaskItem[];
};

const BUCKET_META: { id: ScheduleBucket; label: string; danger?: boolean }[] = [
  { id: 'overdue', label: 'Atrasadas', danger: true },
  { id: 'today', label: 'Para hoje' },
  { id: 'week', label: 'Próximos 7 dias' },
  { id: 'later', label: 'Mais adiante' },
  { id: 'nodate', label: 'Sem prazo' },
  { id: 'done', label: 'Concluídas' },
];

/** Descobre se a tarefa nasce de um requisito que trava entrada ou saída de etapa. */
export function resolveBlockingInfo(task: TaskItem, pipelines: Pipeline[]): BlockingInfo | null {
  if (!task.requirementId) return null;
  for (const p of pipelines) {
    if (p.archivedAt) continue;
    const req = p.requirements.find((r) => r.id === task.requirementId);
    if (!req) continue;
    if (req.gate === 'NONE') return null;
    const stageName = p.stages.find((s) => s.id === req.stageId)?.name ?? 'Etapa';
    return {
      gate: req.gate,
      stageName,
      pipelineId: p.id,
      pipelineName: p.name,
    };
  }
  return null;
}

/** Classifica a tarefa num balde temporal considerando o dia local (`todayKey` = "YYYY-MM-DD"). */
export function bucketOfTask(task: TaskItem, todayKey: string): ScheduleBucket {
  if (task.done) return 'done';
  const dueKey = isoToDateKey(task.dueAt);
  if (!dueKey) return 'nodate';
  if (dueKey < todayKey) return 'overdue';
  if (dueKey === todayKey) return 'today';
  if (dueKey <= addDays(todayKey, 7)) return 'week';
  return 'later';
}

/** Totais rápidos exibidos no cabeçalho operacional da página de Tarefas. */
export function summarizeTasks(tasks: TaskItem[], pipelines: Pipeline[], todayKey: string): TaskSummary {
  const summary: TaskSummary = { open: 0, overdue: 0, today: 0, week: 0, blocking: 0, done: 0 };
  for (const t of tasks) {
    if (t.done) {
      summary.done += 1;
      continue;
    }
    summary.open += 1;
    const bucket = bucketOfTask(t, todayKey);
    if (bucket === 'overdue') summary.overdue += 1;
    else if (bucket === 'today') summary.today += 1;
    else if (bucket === 'week') summary.week += 1;
    if (resolveBlockingInfo(t, pipelines)) summary.blocking += 1;
  }
  return summary;
}

function norm(s: string | undefined): string {
  return (s ?? '').trim().toLowerCase();
}

export function filterTasks(
  tasks: TaskItem[],
  filters: TaskFilterState,
  pipelines: Pipeline[],
  todayKey: string,
): TaskItem[] {
  const q = norm(filters.search);
  const me = norm(filters.currentUserName);

  return tasks.filter((t) => {
    const bucket = bucketOfTask(t, todayKey);
    switch (filters.scope) {
      case 'open':
        if (t.done) return false;
        break;
      case 'mine': {
        if (t.done) return false;
        const byId = Boolean(filters.currentUserId && t.assigneeMemberId && t.assigneeMemberId === filters.currentUserId);
        const resolvedName = t.assignee || (t.assigneeMemberId ? filters.nameOfMember?.(t.assigneeMemberId) : undefined);
        const byName = Boolean(me && norm(resolvedName) === me);
        if (!byId && !byName) return false;
        break;
      }
      case 'overdue':
        if (bucket !== 'overdue') return false;
        break;
      case 'today':
        if (bucket !== 'today') return false;
        break;
      case 'blocking':
        if (t.done || !resolveBlockingInfo(t, pipelines)) return false;
        break;
      case 'done':
        if (!t.done) return false;
        break;
      case 'all':
        break;
    }

    if (!matchesOwner(filters.assignee, taskOwnerRef(t), filters.nameOfMember ?? (() => undefined))) return false;

    if (filters.tag && t.tag !== filters.tag) return false;
    if (filters.source && t.source !== filters.source) return false;

    if (q) {
      const hay = `${t.title} ${t.entityName} ${t.tag} ${t.assignee ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

function compareOpenTasks(a: TaskItem, b: TaskItem): number {
  const da = isoToDateKey(a.dueAt) ?? '9999-12-31';
  const db = isoToDateKey(b.dueAt) ?? '9999-12-31';
  if (da !== db) return da.localeCompare(db);
  return a.createdAt.localeCompare(b.createdAt);
}

function compareDoneTasks(a: TaskItem, b: TaskItem): number {
  const da = a.doneAt ?? a.createdAt;
  const db = b.doneAt ?? b.createdAt;
  return db.localeCompare(da);
}

/** Agrupa por urgência/agenda (Atrasadas → Hoje → Próx. 7 dias → Mais adiante → Sem prazo → Concluídas). */
export function groupTasksBySchedule(tasks: TaskItem[], todayKey: string): ScheduleGroup[] {
  const buckets = new Map<ScheduleBucket, TaskItem[]>();
  for (const m of BUCKET_META) buckets.set(m.id, []);

  for (const t of tasks) {
    buckets.get(bucketOfTask(t, todayKey))!.push(t);
  }

  return BUCKET_META.map((m) => {
    const list = buckets.get(m.id)!;
    list.sort(m.id === 'done' ? compareDoneTasks : compareOpenTasks);
    return { ...m, tasks: list };
  }).filter((g) => g.tasks.length > 0);
}

/** Agrupa nas 4 colunas de status (A fazer, Em andamento, Bloqueada, Concluída). */
export function groupTasksByStatus(tasks: TaskItem[]): { status: TaskStatus; tasks: TaskItem[] }[] {
  const byStatus = new Map<TaskStatus, TaskItem[]>();
  for (const s of TASK_STATUSES) byStatus.set(s, []);

  for (const t of tasks) {
    byStatus.get(statusOf(t))!.push(t);
  }

  return TASK_STATUSES.map((status) => {
    const list = byStatus.get(status)!;
    list.sort(status === 'DONE' ? compareDoneTasks : compareOpenTasks);
    return { status, tasks: list };
  });
}

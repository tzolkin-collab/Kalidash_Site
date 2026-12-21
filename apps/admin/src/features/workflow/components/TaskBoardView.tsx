import { Lock, Plus } from 'lucide-react';
import type { Pipeline, TaskItem } from '../../../shared/domain';
import { isoToDateKey } from '../../../shared/components/calendar/calendarDates';
import { formatDate } from '../../../shared/lib/format';
import { useShell } from '../../../shared/lib/shell';
import { useStore } from '../../../shared/lib/store';
import { teamStore } from '../../access/mocks/team';
import { EmptyBadge, StatusBadge, TaskStatusBadge, TaskStatusPicker } from '../../../shared/components/badges';
import TagChip from '../../tags/components/TagChip';
import { setTaskStatus } from '../lib/taskActions';
import { groupTasksByStatus, resolveBlockingInfo } from '../lib/taskGrouping';

const ENTITY_DEST: Record<TaskItem['entity'], (id: string) => string> = {
  lead: () => '/leads',
  opportunity: () => '/oportunidades',
  person: () => '/pessoas-empresas',
  company: () => '/pessoas-empresas',
  pipeline: (id) => `/automacoes/workflow/${id}`,
};

type TaskBoardViewProps = {
  tasks: TaskItem[];
  pipelines: Pipeline[];
  todayKey: string;
  onEdit: (task: TaskItem) => void;
  onCreate: () => void;
};

export default function TaskBoardView({ tasks, pipelines, todayKey, onEdit, onCreate }: TaskBoardViewProps) {
  const { navigate } = useShell();
  const [team] = useStore(teamStore);
  const columns = groupTasksByStatus(tasks);
  const nameOf = (t: TaskItem) => t.assignee || (t.assigneeMemberId ? team.find((m) => m.id === t.assigneeMemberId)?.name : undefined);

  return (
    <div className="tasks-board">
      {columns.map(({ status, tasks: colTasks }) => (
        <section key={status} className="tasks-board-col" aria-label={`Coluna ${status}`}>
          <header className="tasks-board-head">
            <TaskStatusBadge status={status} />
            <span className="tab-count">{colTasks.length}</span>
          </header>

          <div className="tasks-board-list">
            {colTasks.length === 0 ? (
              <div className="tasks-board-empty">Nenhuma tarefa aqui</div>
            ) : (
              colTasks.map((t) => {
                const dueKey = isoToDateKey(t.dueAt);
                const overdue = !t.done && dueKey !== null && dueKey < todayKey;
                const dueText = formatDate(t.dueAt);
                const blocking = !t.done ? resolveBlockingInfo(t, pipelines) : null;

                return (
                  <article
                    key={t.id}
                    className={`tasks-board-card ${t.done ? 'is-done' : ''}`}
                    onClick={() => onEdit(t)}
                  >
                    <div className="tasks-board-card-top">
                      <span className="tasks-board-title">{t.title}</span>
                    </div>

                    <div className="tasks-board-meta text-xs text-muted">
                      <button
                        type="button"
                        className="tasklist-record"
                        onClick={(e) => { e.stopPropagation(); navigate(ENTITY_DEST[t.entity](t.entityId)); }}
                      >
                        {t.entityName || 'Registro'}
                      </button>
                      {dueText && (
                        <span className={overdue ? 'overdue' : ''}>
                          {overdue ? `Atrasada · ${dueText}` : dueText}
                        </span>
                      )}
                    </div>

                    <div className="tasks-board-foot" onClick={(e) => e.stopPropagation()}>
                      <div className="tag-row">
                        <TaskStatusPicker task={t} onChange={(next) => setTaskStatus(t, next)} />
                        {blocking && (
                          <StatusBadge
                            tone="danger"
                            icon={<Lock size={10} aria-hidden="true" className="tagc-icon" />}
                            title={`${blocking.gate === 'ENTER' ? 'Impede entrar' : 'Impede sair'} em ${blocking.stageName}`}
                          >
                            Bloqueio
                          </StatusBadge>
                        )}
                        {t.tag && <TagChip name={t.tag} category="TASK" />}
                      </div>
                      <span className="text-xs text-muted">
                        {nameOf(t) ? nameOf(t) : <EmptyBadge>Sem dono</EmptyBadge>}
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {status === 'TODO' && (
            <button type="button" className="btn btn-sm tasks-board-add" onClick={onCreate}>
              <Plus size={13} /> Nova tarefa
            </button>
          )}
        </section>
      ))}
    </div>
  );
}

import { useState } from 'react';
import { Briefcase, Building2, Check, Circle, Inbox, Lock, Pencil, Trash2, User, Workflow } from 'lucide-react';
import type { EntityKind, TaskItem } from '../../../shared/domain';
import { isoToDateKey } from '../../../shared/components/calendar/calendarDates';
import { formatDate } from '../../../shared/lib/format';
import { useShell } from '../../../shared/lib/shell';
import { useStore } from '../../../shared/lib/store';
import { teamStore } from '../../access/mocks/team';
import { EmptyBadge, LabelBadge, StatusBadge, TaskStatusPicker } from '../../../shared/components/badges';
import TagChip from '../../tags/components/TagChip';
import { canDeleteTask, deleteTask, setTaskStatus, toggleTask } from '../lib/taskActions';
import type { BlockingInfo } from '../lib/taskGrouping';

const ENTITY_DEST: Record<EntityKind, (id: string) => string> = {
  lead: () => '/leads',
  opportunity: () => '/oportunidades',
  person: () => '/pessoas-empresas',
  company: () => '/pessoas-empresas',
  pipeline: (id) => `/automacoes/workflow/${id}`,
};

function EntityIcon({ kind }: { kind: EntityKind }) {
  if (kind === 'lead') return <Inbox size={12} aria-hidden="true" />;
  if (kind === 'opportunity') return <Briefcase size={12} aria-hidden="true" />;
  if (kind === 'person') return <User size={12} aria-hidden="true" />;
  if (kind === 'company') return <Building2 size={12} aria-hidden="true" />;
  return <Workflow size={12} aria-hidden="true" />;
}

const SOURCE_LABEL: Record<TaskItem['source'], string> = {
  manual: 'Manual',
  passo: 'Ciclo de vida',
  requisito: 'Requisito',
};

type TaskRowProps = {
  task: TaskItem;
  todayKey: string;
  blocking?: BlockingInfo | null;
  onEdit: (task: TaskItem) => void;
};

export default function TaskRow({ task, todayKey, blocking, onEdit }: TaskRowProps) {
  const { navigate } = useShell();
  const [team] = useStore(teamStore);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const assigneeLabel = task.assignee || (task.assigneeMemberId ? team.find((m) => m.id === task.assigneeMemberId)?.name : undefined);

  const dueKey = isoToDateKey(task.dueAt);
  const overdue = !task.done && dueKey !== null && dueKey < todayKey;
  const dueText = formatDate(task.dueAt);
  const doneText = task.done ? formatDate(task.doneAt) : null;
  const deletable = canDeleteTask(task);

  const openEntity = () => {
    navigate(ENTITY_DEST[task.entity](task.entityId));
  };

  return (
    <li className={`task-row ${task.done ? 'done' : ''}`}>
      <button
        type="button"
        className="task-check"
        onClick={() => toggleTask(task)}
        aria-label={task.done ? `Reabrir “${task.title}”` : `Concluir “${task.title}”`}
      >
        {task.done ? <Check size={14} /> : <Circle size={14} />}
      </button>

      <div className="cell-stack">
        <button type="button" className="task-title-btn" onClick={() => onEdit(task)}>
          <span className="cell-primary">{task.title}</span>
        </button>

        <span className="task-meta-line text-xs text-muted">
          <button
            type="button"
            className="tasklist-record"
            onClick={openEntity}
            title={`Abrir ${task.entityName || 'registro vinculado'}`}
          >
            <EntityIcon kind={task.entity} />
            <span>{task.entityName || 'Registro vinculado'}</span>
          </button>

          <span aria-hidden="true">·</span>
          {assigneeLabel ? <span>{assigneeLabel}</span> : <EmptyBadge>Sem responsável</EmptyBadge>}

          {dueText && (
            <>
              <span aria-hidden="true">·</span>
              <span className={overdue ? 'overdue' : ''}>
                {overdue ? `Atrasada (${dueText})` : `Prazo ${dueText}`}
              </span>
            </>
          )}

          {doneText && (
            <>
              <span aria-hidden="true">·</span>
              <span>Concluída em {doneText}</span>
            </>
          )}
        </span>
      </div>

      <div className="tag-row">
        {!task.done && blocking && (
          <StatusBadge
            tone="danger"
            icon={<Lock size={10} aria-hidden="true" className="tagc-icon" />}
            title={`${blocking.gate === 'ENTER' ? 'Impede entrar' : 'Impede sair'} na etapa "${blocking.stageName}" (${blocking.pipelineName})`}
          >
            {blocking.gate === 'ENTER' ? 'Impede entrar' : 'Impede sair'}
          </StatusBadge>
        )}

        <TaskStatusPicker task={task} onChange={(s) => setTaskStatus(task, s)} />
        {task.tag && <TagChip name={task.tag} category="TASK" />}
        {task.source !== 'manual' && <LabelBadge>{SOURCE_LABEL[task.source]}</LabelBadge>}

        <button
          type="button"
          className="icon-btn bare"
          onClick={() => onEdit(task)}
          aria-label={`Editar “${task.title}”`}
          title="Editar tarefa"
        >
          <Pencil size={14} />
        </button>

        {deletable && (
          confirmingDelete ? (
            <span className="task-del-confirm" role="group" aria-label={`Confirmar exclusão de ${task.title}`}>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => { setConfirmingDelete(false); deleteTask(task); }}>
                Excluir
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmingDelete(false)}>
                Cancelar
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="icon-btn bare"
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Excluir “${task.title}”`}
              title="Excluir tarefa"
            >
              <Trash2 size={14} />
            </button>
          )
        )}
      </div>
    </li>
  );
}

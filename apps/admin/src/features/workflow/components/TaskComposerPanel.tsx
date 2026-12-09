import { useMemo, useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import type { EntityKind, TaskItem, TaskStatus } from '../../../shared/domain';
import { addDays, isoToDateKey, toDateKey } from '../../../shared/components/calendar/calendarDates';
import { emit } from '../../../shared/lib/events';
import { useStore } from '../../../shared/lib/store';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { teamStore } from '../../access/mocks/team';
import { logChange } from '../../crm/lib/history';
import { useAllOpportunities } from '../../crm/lib/useAllOpportunities';
import { leadsStore } from '../../crm/mocks/leads';
import { companiesStore, peopleStore } from '../../crm/mocks/people';
import { CustomSelect, Field, SidePanel } from '../../../shared/components/ui';
import { LabelBadge, StatusBadge, TaskStatusPicker } from '../../../shared/components/badges';
import { LEGACY_OWNER, memberIdOfTask, ownerFields } from '../lib/assignment';
import { canDeleteTask, dateToDueAt, deleteTask, editTask, setTaskStatus } from '../lib/taskActions';
import { resolveBlockingInfo } from '../lib/taskGrouping';
import { useSyncMode } from '../lib/workflowSync';
import { pipelinesStore } from '../mocks/pipelines';
import { addTask } from '../mocks/tasks';

const TAG_FALLBACK = ['Dados do cliente', 'Dados da empresa', 'Comercial', 'Jurídico', 'Pós-venda', 'Configuração'];

const ENTITY_LABELS: Record<EntityKind, string> = {
  opportunity: 'Oportunidade',
  lead: 'Lead',
  person: 'Pessoa',
  company: 'Empresa',
  pipeline: 'Funil',
};

type TaskComposerPanelProps = {
  task?: TaskItem | null;
  initialDueDate?: string;
  onClose: () => void;
};

type EntityOption = { id: string; name: string };

export default function TaskComposerPanel({ task, initialDueDate, onClose }: TaskComposerPanelProps) {
  const isEdit = Boolean(task);
  const [pipelines] = useStore(pipelinesStore);
  const [team] = useStore(teamStore);
  const [leads] = useStore(leadsStore);
  const [people] = useStore(peopleStore);
  const [companies] = useStore(companiesStore);
  const { all: opportunities } = useAllOpportunities();
  const syncMode = useSyncMode();
  const crmMode = useCrmMode();

  const tags = useMemo(
    () => [...new Set([...pipelines.filter((p) => !p.archivedAt).flatMap((p) => p.taskTags), ...TAG_FALLBACK])],
    [pipelines],
  );

  const entityOptions = useMemo<Record<EntityKind, EntityOption[]>>(() => ({
    opportunity: opportunities.map((o) => ({ id: o.id, name: o.title })),
    lead: leads.filter((l) => !l.archivedAt).map((l) => ({ id: l.id, name: l.name })),
    person: people.map((p) => ({ id: p.id, name: p.name })),
    company: companies.map((c) => ({ id: c.id, name: c.name })),
    pipeline: pipelines.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name })),
  }), [opportunities, leads, people, companies, pipelines]);

  const defaultKind: EntityKind = useMemo(() => {
    if (entityOptions.opportunity.length > 0) return 'opportunity';
    if (entityOptions.lead.length > 0) return 'lead';
    if (entityOptions.person.length > 0) return 'person';
    if (entityOptions.company.length > 0) return 'company';
    return 'pipeline';
  }, [entityOptions]);

  const [title, setTitle] = useState(task?.title ?? '');
  const [entityKind, setEntityKind] = useState<EntityKind>(task?.entity ?? defaultKind);
  const [entityId, setEntityId] = useState<string>(() => task?.entityId ?? entityOptions[defaultKind][0]?.id ?? '');
  // Responsável agora é o id da pessoa da equipe. Tarefa antiga só tem o nome: resolvemos o id pelo nome ao abrir,
  // e quem não está mais na equipe fica com `LEGACY` — o texto é preservado em vez de virar "Sem responsável".
  const [assigneeId, setAssigneeId] = useState(() => memberIdOfTask(task, teamStore.get()));
  const [due, setDue] = useState(() => (task?.dueAt ? isoToDateKey(task.dueAt) ?? '' : initialDueDate ?? ''));
  const [tag, setTag] = useState(task?.tag ?? tags[0] ?? 'Comercial');
  const [status, setStatus] = useState<TaskStatus>(task?.done ? 'DONE' : task?.status ?? 'TODO');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const activeOptions = entityOptions[entityKind];
  const resolvedEntityId = activeOptions.some((o) => o.id === entityId) ? entityId : activeOptions[0]?.id ?? '';
  const selectedEntity = activeOptions.find((o) => o.id === resolvedEntityId);

  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const blocking = task ? resolveBlockingInfo(task, pipelines) : null;
  const deletable = task ? canDeleteTask(task) : false;

  const handleKindChange = (nextKind: EntityKind) => {
    setEntityKind(nextKind);
    setEntityId(entityOptions[nextKind][0]?.id ?? '');
  };

  const canSave = Boolean(title.trim()) && (isEdit || Boolean(selectedEntity));

  const save = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const dueIso = dateToDueAt(due);
    const { assignee: cleanAssignee, assigneeMemberId } = ownerFields(assigneeId, team, task);

    if (task) {
      editTask(task, { title: cleanTitle, assignee: cleanAssignee, assigneeMemberId, dueAt: dueIso });
      const updated = { ...task, title: cleanTitle, assignee: cleanAssignee, assigneeMemberId, dueAt: dueIso };
      setTaskStatus(updated, status);
      onClose();
      return;
    }

    if (!selectedEntity) return;
    addTask({
      entity: entityKind,
      entityId: selectedEntity.id,
      entityName: selectedEntity.name,
      title: cleanTitle,
      tag,
      assignee: cleanAssignee,
      assigneeMemberId,
      dueAt: dueIso,
      source: 'manual',
    });
    logChange({
      entity: entityKind,
      entityId: selectedEntity.id,
      entityName: selectedEntity.name,
      kind: 'event',
      note: `Tarefa criada: ${cleanTitle}`,
    });
    emit('tarefa.criada', {
      entity: entityKind,
      entityId: selectedEntity.id,
      entityName: selectedEntity.name,
      ...(entityKind === 'lead' ? { leadId: selectedEntity.id } : {}),
      ...(entityKind === 'person' ? { personId: selectedEntity.id } : {}),
      ...(entityKind === 'company' ? { companyId: selectedEntity.id } : {}),
      ...(entityKind === 'pipeline' ? { pipelineId: selectedEntity.id } : {}),
    });
    onClose();
  };

  const showLocalOnlyHint = !isEdit && syncMode === 'api' && (
    entityKind === 'pipeline' ||
    (crmMode !== 'api' && entityKind !== 'opportunity')
  );

  return (
    <SidePanel
      title={isEdit ? 'Editar tarefa' : 'Nova tarefa'}
      subtitle={task ? `${ENTITY_LABELS[task.entity]} · ${task.entityName}` : 'Crie uma tarefa vinculada a um registro do CRM'}
      onClose={onClose}
      footer={
        <div className="tasks-panel-foot">
          <div>
            {isEdit && deletable && (
              confirmingDelete ? (
                <span className="task-del-confirm" role="group" aria-label="Confirmar exclusão da tarefa">
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => { if (task) deleteTask(task); onClose(); }}
                  >
                    Confirmar exclusão
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmingDelete(false)}>
                    Cancelar
                  </button>
                </span>
              ) : (
                <button type="button" className="btn btn-danger" onClick={() => setConfirmingDelete(true)}>
                  <Trash2 size={14} /> Excluir
                </button>
              )
            )}
          </div>
          <div className="tasks-panel-actions">
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button type="button" className="btn btn-solid" disabled={!canSave} onClick={save}>
              {isEdit ? 'Salvar alterações' : 'Criar tarefa'}
            </button>
          </div>
        </div>
      }
    >
      <div className="form-stack">
        {blocking && (
          <div className="task-callout" role="note">
            <Lock size={15} />
            <div>
              <strong>Requisito de etapa</strong>
              <p className="text-xs text-muted" style={{ margin: '2px 0 0' }}>
                {blocking.gate === 'ENTER' ? 'Impede entrar' : 'Impede sair'} na etapa <strong>{blocking.stageName}</strong> ({blocking.pipelineName}).
              </p>
            </div>
          </div>
        )}

        <Field label="O que precisa ser feito">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && canSave) { e.preventDefault(); save(); } }}
            placeholder="Ex.: Enviar proposta revisada, ligar para confirmar reunião…"
            autoFocus
          />
        </Field>

        {!isEdit && (
          <div className="form-grid">
            <Field label="Tipo de registro">
              <CustomSelect
                className="select"
                value={entityKind}
                onChange={(e) => handleKindChange(e.target.value as EntityKind)}
                aria-label="Tipo de registro"
              >
                {(Object.keys(ENTITY_LABELS) as EntityKind[]).map((k) => (
                  <option key={k} value={k}>
                    {ENTITY_LABELS[k]} ({entityOptions[k].length})
                  </option>
                ))}
              </CustomSelect>
            </Field>

            <Field label={ENTITY_LABELS[entityKind]}>
              <CustomSelect
                className="select"
                value={resolvedEntityId}
                onChange={(e) => setEntityId(e.target.value)}
                disabled={activeOptions.length === 0}
                aria-label={ENTITY_LABELS[entityKind]}
              >
                {activeOptions.length === 0 ? (
                  <option value="">Nenhum registro disponível</option>
                ) : (
                  activeOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))
                )}
              </CustomSelect>
            </Field>
          </div>
        )}

        {showLocalOnlyHint && (
          <p className="text-xs text-muted" style={{ margin: 0 }}>
            Tarefas ligadas diretamente a {ENTITY_LABELS[entityKind].toLowerCase()} ficam só neste navegador; para gravar no servidor, vincule a uma Oportunidade ou Lead.
          </p>
        )}

        <div className="form-grid">
          <Field label="Responsável">
            <CustomSelect
              className="select"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              aria-label="Responsável"
            >
              <option value="">Sem responsável</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
              {assigneeId === LEGACY_OWNER && <option value={LEGACY_OWNER}>{task?.assignee} (fora da equipe)</option>}
            </CustomSelect>
          </Field>

          <Field label="Tag">
            <CustomSelect
              className="select"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              disabled={isEdit}
              aria-label="Tag da tarefa"
            >
              {tags.map((t) => <option key={t} value={t}>{t}</option>)}
            </CustomSelect>
          </Field>
        </div>

        <Field label="Prazo">
          <input
            className="input"
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            aria-label="Prazo da tarefa"
          />
          <div className="tasks-quick-dates" role="group" aria-label="Atalhos de prazo">
            <button type="button" className="btn btn-sm" onClick={() => setDue(todayKey)}>Hoje</button>
            <button type="button" className="btn btn-sm" onClick={() => setDue(addDays(todayKey, 1))}>Amanhã</button>
            <button type="button" className="btn btn-sm" onClick={() => setDue(addDays(todayKey, 3))}>+3 dias</button>
            <button type="button" className="btn btn-sm" onClick={() => setDue(addDays(todayKey, 7))}>+7 dias</button>
            {due && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDue('')}>Limpar</button>}
          </div>
        </Field>

        {isEdit && task && (
          <div className="form-grid">
            <Field label="Status">
              <div style={{ paddingTop: '4px' }}>
                <TaskStatusPicker task={{ done: status === 'DONE', status, title: title || task.title }} onChange={setStatus} />
              </div>
            </Field>
            <Field label="Origem">
              <div style={{ paddingTop: '4px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <LabelBadge>{task.source === 'requisito' ? 'Requisito de etapa' : task.source === 'passo' ? 'Passo do ciclo' : 'Manual'}</LabelBadge>
                {blocking && <StatusBadge tone="danger">Bloqueia etapa</StatusBadge>}
              </div>
            </Field>
          </div>
        )}
      </div>
    </SidePanel>
  );
}

import { useMemo, useState } from 'react';
import { CalendarDays, Check, Circle, Columns3, List, Lock, Plus, Workflow } from 'lucide-react';
import type { TaskItem } from '../../../shared/domain';
import { isoToDateKey, toDateKey } from '../../../shared/components/calendar/calendarDates';
import CalendarView from '../../../shared/components/calendar/CalendarView';
import { useAuth } from '../../access/lib/auth';
import { useCan } from '../../access/lib/permissions';
import { NO_OWNER, ownerOptions, taskOwnerRef } from '../lib/assignment';
import { localUserStore, teamStore } from '../../access/mocks/team';
import { useShell } from '../../../shared/lib/shell';
import { useStore } from '../../../shared/lib/store';
import { CustomSelect, EmptyState, ErrorBanner, Page, PageHeader, SampleBanner, SearchBox } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { TaskStatusPicker } from '../../../shared/components/badges';
import TagChip from '../../tags/components/TagChip';
import TaskBoardView from '../components/TaskBoardView';
import TaskComposerPanel from '../components/TaskComposerPanel';
import TaskRow from '../components/TaskRow';
import { setTaskStatus, toggleTask } from '../lib/taskActions';
import {
  filterTasks,
  groupTasksBySchedule,
  resolveBlockingInfo,
  summarizeTasks,
} from '../lib/taskGrouping';
import type { TaskScopeFilter } from '../lib/taskGrouping';
import { retryWorkflowSync, useSyncMode, useWorkflowError } from '../lib/workflowSync';
import { pipelinesStore } from '../mocks/pipelines';
import { tasksStore } from '../mocks/tasks';
import './tasks.css';

type TasksViewMode = 'list' | 'calendar' | 'board';

type ComposerState =
  | { kind: 'new'; initialDueDate?: string }
  | { kind: 'edit'; task: TaskItem }
  | null;

export default function Tasks() {
  const { navigate } = useShell();
  const [tasks] = useStore(tasksStore);
  const [pipelines] = useStore(pipelinesStore);
  const [team] = useStore(teamStore);
  const [localUser] = useStore(localUserStore);
  const auth = useAuth();
  const can = useCan();
  const syncMode = useSyncMode();
  const workflowError = useWorkflowError();

  const [todayKey] = useState(() => toDateKey(new Date()));
  const [view, setView] = useState<TasksViewMode>('list');
  const [scope, setScope] = useState<TaskScopeFilter>('open');
  const [search, setSearch] = useState('');
  const [assignee, setAssignee] = useState('');
  const [tag, setTag] = useState('');
  const [source, setSource] = useState<'' | TaskItem['source']>('');
  const [composer, setComposer] = useState<ComposerState>(null);

  const currentUserId = auth.status === 'in' && auth.user ? auth.user.id : localUser.id !== 'local' ? localUser.id : '';
  const currentUserName = auth.status === 'in' && auth.user ? auth.user.name : localUser.id !== 'local' ? localUser.name : '';

  const summary = useMemo(() => summarizeTasks(tasks, pipelines, todayKey), [tasks, pipelines, todayKey]);

  // Filtrar por responsável é do Gerente e do Admin (D19): o Vendedor já recebe do servidor só as tarefas dos
  // registros dele, então para ele o filtro não aparece (esconder, não desabilitar).
  const canFilterByOwner = can.has('leads:read');
  const memberName = (id: string) => team.find((m) => m.id === id)?.name;
  const assigneeOptions = useMemo(() => ownerOptions(team, tasks.map(taskOwnerRef)), [team, tasks]);

  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    pipelines.filter((p) => !p.archivedAt).forEach((p) => p.taskTags.forEach((tg) => set.add(tg)));
    tasks.forEach((t) => { if (t.tag?.trim()) set.add(t.tag.trim()); });
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [pipelines, tasks]);

  // O responsável entra no próprio filterTasks (um lugar só): quem é Vendedor já vê apenas o que é dele pelo
  // escopo do servidor, então o filtro da tela fica vazio para ele.
  const filtered = useMemo(
    () => filterTasks(
      tasks,
      { scope, search, assignee: canFilterByOwner ? assignee : '', tag, source, currentUserId, currentUserName, nameOfMember: memberName },
      pipelines,
      todayKey,
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, scope, search, assignee, canFilterByOwner, team, tag, source, currentUserId, currentUserName, pipelines, todayKey],
  );

  const groups = useMemo(() => groupTasksBySchedule(filtered, todayKey), [filtered, todayKey]);
  const noDateCount = useMemo(() => filtered.filter((t) => !t.done && !isoToDateKey(t.dueAt)).length, [filtered]);

  const hasFilters = Boolean(search.trim() || assignee || tag || source || scope !== 'open');
  const resetFilters = () => {
    setScope('open');
    setSearch('');
    setAssignee('');
    setTag('');
    setSource('');
  };

  const toggleSummaryScope = (target: TaskScopeFilter) => {
    setScope((cur) => (cur === target ? 'open' : target));
  };

  const renderCalendarItem = (t: TaskItem, { compact }: { compact: boolean }) => {
    const dueKey = isoToDateKey(t.dueAt);
    const overdue = !t.done && dueKey !== null && dueKey < todayKey;
    const blocking = !t.done ? resolveBlockingInfo(t, pipelines) : null;
    return (
      <button
        type="button"
        className={`tasks-cal-item ${t.done ? 'is-done' : overdue ? 'is-overdue' : blocking ? 'is-blocking' : ''}`}
        onClick={() => setComposer({ kind: 'edit', task: t })}
        title={`${t.title} · ${t.entityName}${t.assignee ? ` · ${t.assignee}` : ''}`}
      >
        {blocking && <Lock size={11} aria-hidden="true" style={{ flexShrink: 0, color: '#d97706' }} />}
        <span className="tasks-cal-title">{t.title}</span>
        {!compact && t.assignee && <span className="text-xs text-muted" style={{ flexShrink: 0 }}>{t.assignee.split(' ')[0]}</span>}
      </button>
    );
  };

  const renderAgendaItem = (t: TaskItem) => {
    const blocking = !t.done ? resolveBlockingInfo(t, pipelines) : null;
    return (
      <div className="tasks-cal-agenda-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            className="task-check"
            onClick={() => toggleTask(t)}
            aria-label={t.done ? `Reabrir “${t.title}”` : `Concluir “${t.title}”`}
            style={t.done ? { background: '#10b981', borderColor: '#10b981', color: '#fff' } : undefined}
          >
            {t.done ? <Check size={14} /> : <Circle size={14} />}
          </button>
          <button type="button" className="task-title-btn" onClick={() => setComposer({ kind: 'edit', task: t })} style={{ minWidth: 0, flex: 1 }}>
            <div className="cell-stack">
              <span className="cell-primary" style={t.done ? { textDecoration: 'line-through', color: 'var(--text-muted)' } : undefined}>{t.title}</span>
              <span className="text-xs text-muted">
                {t.entityName}
                {t.assignee ? ` · ${t.assignee}` : ' · Sem responsável'}
                {blocking ? ` · Bloqueia ${blocking.stageName}` : ''}
              </span>
            </div>
          </button>
        </div>
        <div className="tag-row">
          <TaskStatusPicker task={t} onChange={(next) => setTaskStatus(t, next)} />
          {t.tag && <TagChip name={t.tag} category="TASK" />}
        </div>
      </div>
    );
  };

  return (
    <Page>
      <PageHeader
        title="Tarefas"
        subtitle="Acompanhe prazos, follow-ups e bloqueios de etapa da equipe em um só lugar."
        actions={
          <>
            <button type="button" className="btn" onClick={() => navigate('/automacoes/workflows')}>
              <Workflow size={14} /> Workflows dos funis
            </button>
            <button type="button" className="btn btn-solid" onClick={() => setComposer({ kind: 'new' })}>
              <Plus size={14} /> Nova tarefa
            </button>
          </>
        }
      />

      {syncMode === 'loading' ? (
        <LoadingState compact items={['as tarefas']} />
      ) : workflowError ? (
        <ErrorBanner title="Não foi possível sincronizar as tarefas com o servidor." onRetry={() => void retryWorkflowSync()}>
          {workflowError}
        </ErrorBanner>
      ) : (
        syncMode !== 'api' && <SampleBanner offline />
      )}

      <section className="tasks-summary" aria-label="Resumo das tarefas">
        <button
          type="button"
          className={`tasks-metric ${scope === 'overdue' ? 'is-active' : ''}`}
          onClick={() => toggleSummaryScope('overdue')}
        >
          <span className="tasks-metric-label">Atrasadas</span>
          <span className={`tasks-metric-val ${summary.overdue > 0 ? 'is-danger' : ''}`}>{summary.overdue}</span>
          <span className="tasks-metric-hint">{summary.overdue === 0 ? 'Tudo em dia' : 'Prazo vencido'}</span>
        </button>

        <button
          type="button"
          className={`tasks-metric ${scope === 'today' ? 'is-active' : ''}`}
          onClick={() => toggleSummaryScope('today')}
        >
          <span className="tasks-metric-label">Para hoje</span>
          <span className="tasks-metric-val">{summary.today}</span>
          <span className="tasks-metric-hint">{summary.week} nos próximos 7 dias</span>
        </button>

        <button
          type="button"
          className={`tasks-metric ${scope === 'blocking' ? 'is-active' : ''}`}
          onClick={() => toggleSummaryScope('blocking')}
        >
          <span className="tasks-metric-label">Bloqueando etapa</span>
          <span className={`tasks-metric-val ${summary.blocking > 0 ? 'is-warn' : ''}`}>{summary.blocking}</span>
          <span className="tasks-metric-hint">Exigidas para avançar funil</span>
        </button>

        <button
          type="button"
          className={`tasks-metric ${scope === 'open' ? 'is-active' : ''}`}
          onClick={() => setScope('open')}
        >
          <span className="tasks-metric-label">Em aberto</span>
          <span className="tasks-metric-val">{summary.open}</span>
          <span className="tasks-metric-hint">{summary.done} concluídas</span>
        </button>
      </section>

      <div className="tasks-controls">
        <div className="tasks-tabs" role="tablist" aria-label="Recortes rápidos">
          <button type="button" role="tab" aria-selected={scope === 'open'} className={`tasks-tab ${scope === 'open' ? 'active' : ''}`} onClick={() => setScope('open')}>
            Abertas <span className="tab-count">{summary.open}</span>
          </button>
          {currentUserName && (
            <button type="button" role="tab" aria-selected={scope === 'mine'} className={`tasks-tab ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope('mine')}>
              Minhas
            </button>
          )}
          <button type="button" role="tab" aria-selected={scope === 'overdue'} className={`tasks-tab ${scope === 'overdue' ? 'active' : ''}`} onClick={() => setScope('overdue')}>
            Atrasadas <span className="tab-count">{summary.overdue}</span>
          </button>
          <button type="button" role="tab" aria-selected={scope === 'today'} className={`tasks-tab ${scope === 'today' ? 'active' : ''}`} onClick={() => setScope('today')}>
            Hoje <span className="tab-count">{summary.today}</span>
          </button>
          <button type="button" role="tab" aria-selected={scope === 'blocking'} className={`tasks-tab ${scope === 'blocking' ? 'active' : ''}`} onClick={() => setScope('blocking')}>
            Bloqueios <span className="tab-count">{summary.blocking}</span>
          </button>
          <button type="button" role="tab" aria-selected={scope === 'done'} className={`tasks-tab ${scope === 'done' ? 'active' : ''}`} onClick={() => setScope('done')}>
            Concluídas <span className="tab-count">{summary.done}</span>
          </button>
          <button type="button" role="tab" aria-selected={scope === 'all'} className={`tasks-tab ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>
            Todas
          </button>
        </div>

        <div className="tasks-view-switch" role="group" aria-label="Visualização das tarefas">
          <button type="button" className={`tasks-view-btn ${view === 'list' ? 'active' : ''}`} aria-pressed={view === 'list'} onClick={() => setView('list')}>
            <List size={14} /> Lista
          </button>
          <button type="button" className={`tasks-view-btn ${view === 'calendar' ? 'active' : ''}`} aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>
            <CalendarDays size={14} /> Calendário
          </button>
          <button type="button" className={`tasks-view-btn ${view === 'board' ? 'active' : ''}`} aria-pressed={view === 'board'} onClick={() => setView('board')}>
            <Columns3 size={14} /> Por status
          </button>
        </div>
      </div>

      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar tarefa, registro ou tag…" />
        {canFilterByOwner && (
          <CustomSelect className="select select-sm" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Filtrar por responsável">
            <option value="">Todos os responsáveis</option>
            <option value={NO_OWNER}>Sem responsável</option>
            {assigneeOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </CustomSelect>
        )}
        <CustomSelect className="select select-sm" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filtrar por tag">
          <option value="">Todas as tags</option>
          {tagOptions.map((tg) => <option key={tg} value={tg}>{tg}</option>)}
        </CustomSelect>
        <CustomSelect className="select select-sm" value={source} onChange={(e) => setSource(e.target.value as '' | TaskItem['source'])} aria-label="Filtrar por origem">
          <option value="">Todas as origens</option>
          <option value="manual">Manual</option>
          <option value="requisito">Requisito de etapa</option>
          <option value="passo">Passo do ciclo</option>
        </CustomSelect>
      </div>

      {view === 'list' && (
        groups.length === 0 ? (
          <EmptyState
            title={tasks.length === 0 ? 'Nenhuma tarefa por aqui ainda' : 'Nenhuma tarefa corresponde aos filtros'}
            action={
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '12px' }}>
                {hasFilters && <button type="button" className="btn" onClick={resetFilters}>Limpar filtros</button>}
                <button type="button" className="btn btn-solid" onClick={() => setComposer({ kind: 'new' })}>
                  <Plus size={14} /> Nova tarefa
                </button>
              </div>
            }
          >
            {tasks.length === 0
              ? 'Crie uma tarefa para um lead ou oportunidade, ou aguarde requisitos e passos gerarem pendências.'
              : 'Ajuste os filtros acima ou crie uma nova tarefa.'}
          </EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.id} className="tasklist-group" aria-label={g.label}>
              <h2 className={`tasklist-heading ${g.danger ? 'is-danger' : ''}`}>
                {g.label} · {g.tasks.length}
              </h2>
              <ul className="task-list">
                {g.tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    todayKey={todayKey}
                    blocking={resolveBlockingInfo(t, pipelines)}
                    onEdit={(item) => setComposer({ kind: 'edit', task: item })}
                  />
                ))}
              </ul>
            </section>
          ))
        )
      )}

      {view === 'calendar' && (
        <>
          <CalendarView<TaskItem>
            items={filtered}
            getKey={(t) => t.id}
            getDateKey={(t) => isoToDateKey(t.dueAt)}
            renderItem={renderCalendarItem}
            renderAgendaItem={renderAgendaItem}
            onCreateOnDate={(dateKey) => setComposer({ kind: 'new', initialDueDate: dateKey })}
            createLabel="Nova tarefa neste dia"
            emptyDayText="Nenhuma tarefa com prazo para este dia."
            ariaLabel="Calendário de tarefas"
          />
          {noDateCount > 0 && (
            <div className="tasks-cal-nodate">
              <span>
                Há <strong>{noDateCount}</strong> {noDateCount === 1 ? 'tarefa aberta sem prazo definido' : 'tarefas abertas sem prazo definido'} (não aparecem na grade).
              </span>
              <button type="button" className="btn btn-sm" onClick={() => setView('list')}>
                Ver na lista
              </button>
            </div>
          )}
        </>
      )}

      {view === 'board' && (
        <TaskBoardView
          tasks={filtered}
          pipelines={pipelines}
          todayKey={todayKey}
          onEdit={(t) => setComposer({ kind: 'edit', task: t })}
          onCreate={() => setComposer({ kind: 'new' })}
        />
      )}

      {composer && (
        <TaskComposerPanel
          key={composer.kind === 'edit' ? composer.task.id : `new:${composer.initialDueDate ?? ''}`}
          task={composer.kind === 'edit' ? composer.task : null}
          initialDueDate={composer.kind === 'new' ? composer.initialDueDate : undefined}
          onClose={() => setComposer(null)}
        />
      )}
    </Page>
  );
}

import { useMemo, useState } from 'react';
import {
  Archive, ArchiveRestore, ArrowDown, ArrowUp, Bell, BookOpen, Check, ChevronRight, Copy, ExternalLink, Globe, Link2, Lock, Pencil, Plus, Radar, Server, ShieldCheck, SlidersHorizontal, Timer, Trash2, Users, X, Zap,
} from 'lucide-react';
import type { CustomField, CustomFieldType, Pipeline, Requirement, Role, Source, Stage, StageKind } from '../../../shared/domain';
import { API_URL } from '../../../shared/api/http';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { setArchived } from '../../../shared/lib/edit';
import { initials } from '../../../shared/lib/format';
import { pushErro, pushNotificacao } from '../../../shared/lib/notify';
import { useShell } from '../../../shared/lib/shell';
import { newId, useStore } from '../../../shared/lib/store';
import { LabelBadge, SampleBadge, StatusBadge } from '../../../shared/components/badges';
import { CustomSelect, EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, SampleBanner, Switch, Tabs } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { teamStore } from '../../access/mocks/team';
import { companiesStore, contactTagsStore, peopleStore } from '../../crm/mocks/people';
import { leadsStore } from '../../crm/mocks/leads';
import { classifyStepExecution, useAutomationServerBoot } from '../../email/lib/automationsApi';
import { automationsStore } from '../../email/mocks/automations';
import { sourcesKnown, useLiveSources, useProjectsLoad } from '../../projects/lib/projectSources';
import TagCatalogBoard from '../../tags/components/TagCatalogBoard';
import TagChip from '../../tags/components/TagChip';
import TagPicker from '../../tags/components/TagPicker';
import { categoryOf, tagKey } from '../../tags/lib/tagCatalog';
import type { TagCategory } from '../../tags/lib/tagCatalog';
import { saveTagCategory, useKnownTags, useTagCatalog, useTagCategories } from '../../tags/lib/tagSync';
import { MAX_TAG_LENGTH } from '../../tags/lib/tags';
import { ConnectSourcePanel, DisconnectSourceButton, GATE_LABEL, RequirementPanel, SOURCE_TYPE_LABEL } from '../components/PipelineEditors';
import StageConfigDialog from '../components/StageConfigDialog';
import type { StageDraft } from '../components/StageConfigDialog';
import { ASSIGNMENT_LABEL, SLA_DEFAULT_MINUTES, SLA_MAX_MINUTES, assignmentOf, minutesLabel, readSlaMinutes, roundRobinPool, slaMinutesOf } from '../lib/assignment';
import { isDefaultPipeline } from '../lib/workflowDiff';
import { dismissPipelineConflict, hardDeletePipeline, reloadAfterPipelineConflict, retryWorkflowSync, usePipelineConflict, useSyncMode, useWorkflowError } from '../lib/workflowSync';
import { pipelinesStore } from '../mocks/pipelines';
import { tasksStore } from '../mocks/tasks';

type Tab = 'general' | 'stages' | 'fields' | 'tags';
type Patch = (fn: (p: Pipeline) => Pipeline) => void;

const KIND_LABEL: Record<StageKind, string> = { LEAD: 'Lead', OPEN: 'Aberta', WON: 'Ganha', LOST: 'Perdida' };
const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Admin', MANAGER: 'Gerente', SELLER: 'Vendedor' };
const FIELD_TYPE_LABEL: Record<CustomFieldType, string> = { text: 'Texto', number: 'Número', date: 'Data', select: 'Lista de opções', boolean: 'Sim ou não' };

const slugify = (label: string) => label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export default function PipelineSettings({ pipelineId }: { pipelineId?: string }) {
  const { navigate } = useShell();
  const [pipelines, setPipelines] = useStore(pipelinesStore);
  const syncMode = useSyncMode();
  const workflowError = useWorkflowError();
  const conflict = usePipelineConflict();
  const [tab, setTab] = useState<Tab>('general');
  const [showArchived, setShowArchived] = useState(false);
  /** Campo que veio de "Tornar obrigatório" em Campos personalizados — abre Etapas já com a criação da tarefa aberta. */
  const [presetField, setPresetField] = useState<string | undefined>(undefined);

  const visible = useMemo(() => pipelines.filter((p) => showArchived || !p.archivedAt || p.id === pipelineId), [pipelines, showArchived, pipelineId]);
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? visible[0];
  const patch: Patch = (fn) => setPipelines((prev) => prev.map((p) => (p.id === pipeline?.id ? fn(p) : p)));

  const tabs: { id: Tab; label: string; count?: number }[] = pipeline
    ? [
        { id: 'general', label: 'Geral' },
        { id: 'stages', label: 'Etapas', count: pipeline.stages.length },
        { id: 'fields', label: 'Campos personalizados', count: pipeline.customFields.length },
        { id: 'tags', label: 'Tags' },
      ]
    : [];

  return (
    <Page>
      <PageHeader
        back={{ label: 'Oportunidades', to: '/oportunidades' }}
        title="Configurações das pipelines"
        subtitle="Ver, editar, arquivar e criar pipelines. Cada pipeline é um funil, ligado a uma oferta."
        actions={<button type="button" className="btn btn-solid" onClick={() => navigate('/oportunidades/pipelines/nova')}><Plus size={14} /> Nova pipeline</button>}
      />
      {syncMode === 'loading' ? (
        <LoadingState compact items={['os funis']} />
      ) : workflowError ? (
        <ErrorBanner title="Não foi possível sincronizar os funis com o servidor." onRetry={() => void retryWorkflowSync()}>
          {workflowError}
        </ErrorBanner>
      ) : (
        syncMode !== 'api' && <SampleBanner offline>Os funis não estão sendo salvos no servidor: o que for criado aqui vale só até recarregar a página.</SampleBanner>
      )}
      {conflict && (
        <ErrorBanner
          title={`O funil "${conflict.pipelineName}" foi alterado por outra pessoa.`}
          onRetry={() => void reloadAfterPipelineConflict()}
        >
          {conflict.message} Suas alterações ainda estão na tela para não se perderem. Clique em “Tentar de novo” para carregar a versão mais recente do servidor, ou{' '}
          <button type="button" className="link-inline" onClick={dismissPipelineConflict}>fechar aviso</button>.
        </ErrorBanner>
      )}

      <div className="settings-layout">
        <nav className="pipe-list" aria-label="Pipelines">
          {visible.map((p) => {
            const total = Object.values(p.counts).reduce((a, b) => a + b, 0);
            const isDef = isDefaultPipeline(p);
            return (
              <button key={p.id} type="button" className={`pipe-item ${p.id === pipeline?.id ? 'active' : ''} ${p.archivedAt ? 'is-archived' : ''}`} onClick={() => { navigate(`/oportunidades/pipelines/${p.id}`); setTab('general'); }}>
                <span className="cell-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span>{p.name}</span>
                  {isDef && <StatusBadge tone="accent">Default</StatusBadge>}
                  {p.archivedAt && <StatusBadge tone="danger">Arquivada</StatusBadge>}
                </span>
                <span className="text-xs text-muted">{p.offer} · {total} registros</span>
              </button>
            );
          })}
          <label className="check-inline" style={{ padding: '6px 4px' }}>
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar arquivadas
          </label>
        </nav>

        {!pipeline ? (
          <EmptyState title="Nenhuma pipeline">Crie a primeira com "Nova pipeline".</EmptyState>
        ) : (
          <section className="settings-detail" key={pipeline.id}>
            <Tabs tabs={tabs} value={tab} onChange={setTab} />
            {tab === 'general' && <GeneralTab pipeline={pipeline} patch={patch} onArchived={() => navigate('/oportunidades/pipelines')} />}
            {tab === 'stages' && <StagesTab pipeline={pipeline} patch={patch} presetField={presetField} onConsumePreset={() => setPresetField(undefined)} />}
            {tab === 'fields' && <FieldsTab pipeline={pipeline} patch={patch} onMarkRequired={(fieldLabel) => { setPresetField(fieldLabel); setTab('stages'); }} />}
            {tab === 'tags' && <TagsTab pipeline={pipeline} patch={patch} />}
          </section>
        )}
      </div>
    </Page>
  );
}

/* ------------------------------ Geral (Identidade + Responsáveis + Fontes + Automações + Arquivar/Excluir) ------------------------------ */

function GeneralTab({ pipeline, patch, onArchived }: { pipeline: Pipeline; patch: Patch; onArchived: () => void }) {
  const [, setAutomations] = useStore(automationsStore);
  const [team] = useStore(teamStore);
  const [connecting, setConnecting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const live = useLiveSources();
  const known = sourcesKnown(live, useProjectsLoad().status);

  const isDef = isDefaultPipeline(pipeline);
  const byKind = (kinds: StageKind[]) => pipeline.stages.filter((s) => kinds.includes(s.kind)).reduce((a, s) => a + (pipeline.counts[s.id] ?? 0), 0);
  const opportunities = byKind(['OPEN', 'WON', 'LOST']);
  const leads = byKind(['LEAD']);
  const totalRecords = opportunities + leads;

  const ownerIds = useMemo(() => pipeline.ownerIds ?? [], [pipeline.ownerIds]);
  const activeTeam = useMemo(() => team.filter((m) => m.status !== 'DISABLED'), [team]);
  const ownerMembers = useMemo(
    () => ownerIds.map((id) => team.find((m) => m.id === id)).filter((m): m is NonNullable<typeof m> => Boolean(m)),
    [ownerIds, team],
  );
  const availableOwners = useMemo(() => activeTeam.filter((m) => !ownerIds.includes(m.id)), [activeTeam, ownerIds]);
  // Distribuição e SLA (WP4-4, D30/D31). O campo de minutos tem rascunho próprio: valor fora da faixa viraria 422 na
  // gravação automática e a tela perderia o que foi digitado, então só o válido vai para o funil.
  const assignment = assignmentOf(pipeline);
  const rotation = useMemo(() => roundRobinPool(team, ownerIds), [team, ownerIds]);
  const [slaText, setSlaText] = useState(() => String(pipeline.slaFirstContactMinutes || ''));
  const sla = readSlaMinutes(slaText);
  const slaInUse = sla.problem ? slaMinutesOf(pipeline) : (sla.value ?? SLA_DEFAULT_MINUTES);
  const changeSla = (text: string) => {
    setSlaText(text);
    const { value, problem } = readSlaMinutes(text);
    if (!problem) patch((p) => ({ ...p, slaFirstContactMinutes: value }));
  };
  const addOwner = (id: string) => {
    if (!id || ownerIds.includes(id)) return;
    patch((p) => ({ ...p, ownerIds: [...(p.ownerIds ?? []), id] }));
  };
  const removeOwner = (id: string) => {
    patch((p) => ({ ...p, ownerIds: (p.ownerIds ?? []).filter((x) => x !== id) }));
  };

  const managedBy = (s: Source) => `Conectar fonte: ${s.name}`;
  const removeSource = (s: Source) => {
    patch((p) => ({ ...p, sources: p.sources.filter((x) => x.id !== s.id) }));
    setAutomations((prev) => prev.filter((a) => a.managedBy !== managedBy(s)));
  };
  const setSourceActive = (s: Source, active: boolean) => patch((p) => ({ ...p, sources: p.sources.map((x) => (x.id === s.id ? { ...x, active } : x)) }));

  const handleHardDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    const err = await hardDeletePipeline(pipeline.id);
    setDeleting(false);
    setConfirmDelete(false);
    if (err) {
      pushErro('Não foi possível excluir a pipeline', err);
      return;
    }
    pushNotificacao('Pipeline excluída', `"${pipeline.name}" foi removida definitivamente.`);
    onArchived();
  };

  return (
    <div className="form-stack settings-pane">
      <section className="panel-card">
        <h3 className="section-title">Dados do funil</h3>
        <div className="form-grid">
          <Field label="Nome da pipeline"><input className="input" value={pipeline.name} onChange={(e) => patch((p) => ({ ...p, name: e.target.value }))} /></Field>
          <Field label="Oferta" hint="Uma pipeline é um funil, e cada funil vende uma oferta."><input className="input" value={pipeline.offer} onChange={(e) => patch((p) => ({ ...p, offer: e.target.value }))} /></Field>
        </div>
      </section>

      <section className="panel-card">
        <div className="pane-head" style={{ marginBottom: '12px' }}>
          <div>
            <h3 className="section-title" style={{ marginBottom: '4px' }}>Responsáveis pelo funil</h3>
            <p className="section-sub" style={{ margin: 0 }}>
              Pessoas da equipe que respondem por este funil. Qualquer perfil (Admin, Gerente ou Vendedor) pode ser adicionado.
            </p>
          </div>
          <span className="tab-count" title="Total de responsáveis">{ownerMembers.length}</span>
        </div>

        <div className="pipe-owners-list">
          {ownerMembers.length === 0 ? (
            <span className="text-sm text-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Users size={14} aria-hidden="true" /> Nenhum responsável definido ainda.
            </span>
          ) : (
            ownerMembers.map((m) => (
              <span key={m.id} className="pipe-owner-chip">
                {m.avatarUrl ? (
                  <img src={m.avatarUrl} alt={m.name} className="pipe-owner-avatar" />
                ) : (
                  <span className="pipe-owner-avatar is-initials">{initials(m.name)}</span>
                )}
                <span>{m.name}</span>
                <LabelBadge>{ROLE_LABEL[m.role]}</LabelBadge>
                <button type="button" className="pipe-owner-remove" onClick={() => removeOwner(m.id)} aria-label={`Remover ${m.name}`} title={`Remover ${m.name}`}>
                  <X size={12} />
                </button>
              </span>
            ))
          )}
        </div>

        <div className="pipe-owner-add">
          <CustomSelect
            className="select"
            value=""
            disabled={availableOwners.length === 0}
            onChange={(e) => addOwner(e.target.value)}
            aria-label="Adicionar responsável pelo funil"
          >
            <option value="">
              {availableOwners.length === 0 ? 'Toda a equipe já foi adicionada' : 'Adicionar pessoa da equipe…'}
            </option>
            {availableOwners.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({ROLE_LABEL[m.role]})</option>
            ))}
          </CustomSelect>
        </div>
      </section>

      <section className="panel-card">
        <div className="pane-head" style={{ marginBottom: '12px' }}>
          <div>
            <h3 className="section-title" style={{ marginBottom: '4px' }}>Distribuição e prazo de atendimento</h3>
            <p className="section-sub" style={{ margin: 0 }}>
              Quem fica com o lead que entra neste funil e em quanto tempo ele precisa de um primeiro contato.
            </p>
          </div>
        </div>

        <div className="form-grid">
          <Field
            label="Distribuição de leads"
            hint={assignment === 'roundRobin' ? (
              <>
                Cada lead novo que entra pela fonte vai para o próximo vendedor ativo da vez. Só <strong>Vendedor ativo</strong> entra
                no rodízio: Gerente e Admin ficam fora, mesmo podendo ser dono de um lead à mão.
                {ownerMembers.length > 0 && ' Como este funil tem responsáveis definidos acima, só os vendedores dessa lista entram na vez.'}
                {' '}Sem ninguém elegível, o lead fica sem dono e o Gerente é avisado por uma tarefa.
              </>
            ) : (
              'O lead entra sem dono e o Gerente distribui à mão, na tela de Leads.'
            )}
          >
            <CustomSelect
              className="select"
              value={assignment}
              onChange={(e) => patch((p) => ({ ...p, assignment: e.target.value === 'roundRobin' ? 'roundRobin' : 'manual' }))}
              aria-label="Distribuição de leads"
            >
              <option value="manual">{ASSIGNMENT_LABEL.manual}</option>
              <option value="roundRobin">{ASSIGNMENT_LABEL.roundRobin}</option>
            </CustomSelect>
          </Field>

          <Field
            label="SLA de primeiro contato (minutos)"
            hint={
              <>
                {sla.problem
                  ? <span className="text-xs" role="alert" style={{ color: 'var(--danger, #b42318)', display: 'block' }}>{sla.problem} Vale {minutesLabel(slaInUse)} até você corrigir.</span>
                  : null}
                Passado esse tempo sem primeiro contato, o responsável recebe a tarefa “Primeiro contato atrasado”; sem
                responsável, ela fica na fila do Gerente. São <strong>minutos corridos</strong>, sem horário comercial.
                {' '}Em branco vale o padrão de {SLA_DEFAULT_MINUTES} minutos; o máximo é {SLA_MAX_MINUTES} (7 dias).
              </>
            }
          >
            <input
              className="input"
              type="text"
              inputMode="numeric"
              value={slaText}
              placeholder={String(SLA_DEFAULT_MINUTES)}
              onChange={(e) => changeSla(e.target.value)}
              aria-label="Minutos do SLA de primeiro contato"
            />
          </Field>
        </div>

        <p className="text-sm text-muted" style={{ margin: '12px 0 0', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Timer size={14} aria-hidden="true" /> Prazo em uso: <strong>{minutesLabel(slaInUse)}</strong>
          {assignment === 'roundRobin' && (
            rotation.length > 0
              ? <>· No rodízio ({rotation.length}): {rotation.map((m) => m.name).join(', ')}</>
              : <StatusBadge tone="danger">Nenhum vendedor ativo no rodízio</StatusBadge>
          )}
        </p>
      </section>

      <section className="panel-card">
        <div className="pane-head">
          <div>
            <h3 className="section-title" style={{ marginBottom: '4px' }}>Fontes de entrada</h3>
            <p className="section-sub" style={{ margin: 0 }}>De onde chegam os leads deste funil. Uma pipeline pode ter várias fontes; cada formulário alimenta uma só pipeline.</p>
          </div>
          <button type="button" className="btn btn-solid btn-sm" onClick={() => setConnecting(true)}><Link2 size={14} /> Conectar fonte</button>
        </div>

        <ul className="row-list" style={{ marginBottom: 0 }}>
          {isDef && (
            <li className="row-item pipe-source-default">
              <div className="cell-stack">
                <span className="cell-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Globe size={14} aria-hidden="true" style={{ color: 'var(--accent)' }} />
                  Formulário principal do site (Kalidash)
                  <StatusBadge tone="accent">Principal · Default</StatusBadge>
                </span>
                <span className="text-xs text-muted">
                  Entrada fixa do site (<code className="mono">/api/public/leads</code>): os leads entram sempre na 1ª etapa de Lead desta pipeline. Mudar ou reordenar etapas aqui atualiza o destino do site automaticamente.
                </span>
              </div>
            </li>
          )}

          {pipeline.sources.map((s) => (
            <li key={s.id} className="row-item">
              <div className="cell-stack">
                <span className="cell-primary">{s.name}</span>
                <span className="text-xs text-muted">{SOURCE_TYPE_LABEL[s.type]}{s.project ? ` · ${s.project}` : ''}</span>
              </div>
              {s.derived ? (
                <>
                  <a className="link-inline" href="#/projetos" title="O vínculo é do projeto: para trocar de funil, use Projetos conectados"><Link2 size={12} /> Projeto conectado</a>
                  <DisconnectSourceButton source={s} />
                </>
              ) : (
                <>
                  {s.type !== 'MANUAL' && !live && <SampleBadge title="Exemplo: a automação só existe neste navegador" />}
                  <Switch checked={s.active} onChange={(v) => setSourceActive(s, v)} label={`Fonte ${s.name} ativa`} />
                  <button type="button" className="icon-btn bare" onClick={() => removeSource(s)} aria-label={`Remover ${s.name}`}><Trash2 size={14} /></button>
                </>
              )}
            </li>
          ))}
        </ul>

        {!isDef && pipeline.sources.length === 0 && !known && (
          <EmptyState title="Fontes indisponíveis">Não consegui ler os projetos conectados (só Admin e Gerente enxergam). Peça a um deles para conferir.</EmptyState>
        )}
        {!isDef && pipeline.sources.length === 0 && known && (
          <EmptyState title="Este funil está sem fonte">Sem fonte nenhum lead chega sozinho. Conecte um formulário ou cadastre leads à mão.</EmptyState>
        )}
      </section>

      {isDef ? (
        <div className="pipe-default-guard" role="note">
          <span className="pipe-default-icon" aria-hidden="true"><ShieldCheck size={18} /></span>
          <div>
            <strong>Pipeline padrão do site (Default)</strong>
            <p className="text-sm text-muted" style={{ margin: '4px 0 0' }}>
              Esta é a pipeline fixa ligada ao site principal (Q4). Ela não pode ser arquivada nem excluída, e alterações em suas etapas mantêm o site sincronizado sem quebrar o envio de leads.
            </p>
          </div>
        </div>
      ) : (
        <div className="danger-zone">
          <div>
            <strong>{pipeline.archivedAt ? 'Pipeline arquivada' : 'Arquivar ou excluir pipeline'}</strong>
            <p className="text-sm text-muted" style={{ margin: '4px 0 0' }}>
              {pipeline.archivedAt
                ? 'Some do seletor e de Nova Oportunidade. Você pode restaurar ou excluir definitivamente se estiver vazia.'
                : totalRecords > 0
                  ? `Tem ${opportunities} ${opportunities === 1 ? 'oportunidade' : 'oportunidades'} e ${leads} ${leads === 1 ? 'lead' : 'leads'}. Arquivar tira a pipeline do seletor sem perder registros.`
                  : 'Nenhum registro vinculado: você pode arquivar ou excluir do zero.'}
            </p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn"
              onClick={() => { setArchived(pipelinesStore, 'pipeline', pipeline.id, pipeline.name, !pipeline.archivedAt); if (!pipeline.archivedAt) onArchived(); }}
            >
              {pipeline.archivedAt ? <><ArchiveRestore size={14} /> Restaurar</> : <><Archive size={14} /> Arquivar</>}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={totalRecords > 0}
              title={totalRecords > 0 ? 'Mova ou remova oportunidades e leads antes de excluir definitivamente' : 'Excluir pipeline definitivamente'}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} /> Excluir do zero
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <PopupDialog
          eyebrow="EXCLUIR PIPELINE"
          tone="danger"
          title={`Excluir "${pipeline.name}"?`}
          description="A pipeline, suas etapas e requisitos serão apagados definitivamente para que você possa configurar do zero quando quiser."
          onClose={() => { if (!deleting) setConfirmDelete(false); }}
          footer={
            <>
              <button type="button" className="btn" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={() => void handleHardDelete()}>
                {deleting ? 'Excluindo…' : 'Excluir definitivamente'}
              </button>
            </>
          }
        />
      )}

      {connecting && <ConnectSourcePanel pipeline={pipeline} onClose={() => setConnecting(false)} onConnect={(s) => { patch((p) => ({ ...p, sources: [...p.sources, s] })); setConnecting(false); }} />}
    </div>
  );
}

/* ------------------------------ Etapas e Tarefas (timeline horizontal + pop-up) ------------------------------ */

function StagesTab({ pipeline, patch, presetField, onConsumePreset }: {
  pipeline: Pipeline;
  patch: Patch;
  presetField?: string;
  onConsumePreset?: () => void;
}) {
  const { navigate } = useShell();
  const [automations, setAutomations] = useStore(automationsStore);
  const automationServer = useAutomationServerBoot();
  const [selectedStageId, setSelectedStageId] = useState<string>(() => pipeline.stages[0]?.id ?? '');
  const [taskScope, setTaskScope] = useState<'stage' | 'all'>('stage');
  const [marking, setMarking] = useState(false);
  const [editing, setEditing] = useState<Requirement | null>(null);
  const [stageModal, setStageModal] = useState<{ mode: 'create' } | { mode: 'edit'; stageId: string } | null>(null);

  const stepSummary = useMemo(() => {
    const status = automationServer.status ?? null;
    let server = 0;
    let browser = 0;
    let emailOff = 0;
    for (const s of pipeline.steps) {
      if (!s.enabled) continue;
      const exec = classifyStepExecution(s, status);
      if (exec.mode === 'server') server++;
      else if (exec.mode === 'browser') browser++;
      if (exec.emailOff) emailOff++;
    }
    return { server, browser, emailOff };
  }, [pipeline.steps, automationServer.status]);

  const isDef = isDefaultPipeline(pipeline);
  const selectedStage = pipeline.stages.find((s) => s.id === selectedStageId) ?? pipeline.stages[0];

  const move = (index: number, delta: number) =>
    patch((p) => {
      const target = index + delta;
      if (target < 0 || target >= p.stages.length) return p;
      const stages = [...p.stages];
      [stages[index], stages[target]] = [stages[target], stages[index]];
      return { ...p, stages };
    });

  const createStage = (draft: StageDraft) => {
    const stageId = `${pipeline.id}:${newId('st')}`;
    patch((p) => {
      const stage: Stage = { id: stageId, ...draft };
      const at = p.stages.findIndex((s) => s.kind === 'WON' || s.kind === 'LOST');
      const stages = [...p.stages];
      stages.splice(at === -1 ? stages.length : at, 0, stage);
      return { ...p, stages, counts: { ...p.counts, [stage.id]: 0 } };
    });
    setSelectedStageId(stageId);
    setTaskScope('stage');
  };

  const updateStage = (stageId: string, draft: StageDraft) => {
    patch((p) => ({
      ...p,
      stages: p.stages.map((s) => (s.id === stageId ? { ...s, ...draft } : s)),
    }));
  };

  const removeStage = (stage: Stage) => {
    const idx = pipeline.stages.findIndex((s) => s.id === stage.id);
    const remaining = pipeline.stages.filter((s) => s.id !== stage.id);
    const nextSelected = remaining[Math.min(idx, remaining.length - 1)]?.id ?? '';
    patch((p) => ({ ...p, stages: p.stages.filter((s) => s.id !== stage.id), requirements: p.requirements.filter((r) => r.stageId !== stage.id) }));
    setSelectedStageId(nextSelected);
  };

  const removeReq = (r: Requirement) => {
    patch((p) => ({ ...p, requirements: p.requirements.filter((x) => x.id !== r.id) }));
    if (r.linkedAutomationId) setAutomations((prev) => prev.filter((a) => a.id !== r.linkedAutomationId));
  };

  const saveReq = (r: Requirement) => {
    patch((p) => ({ ...p, requirements: p.requirements.some((x) => x.id === r.id) ? p.requirements.map((x) => (x.id === r.id ? r : x)) : [...p.requirements, r] }));
    setSelectedStageId(r.stageId);
  };

  const linkAutomation = (requirementId: string, automationId: string) =>
    patch((p) => ({ ...p, requirements: p.requirements.map((r) => (r.id === requirementId ? { ...r, linkedAutomationId: automationId } : r)) }));

  const countKind = (k: StageKind) => pipeline.stages.filter((s) => s.kind === k).length;
  const stageName = (id: string) => pipeline.stages.find((s) => s.id === id)?.name ?? '—';
  const showRequirementPanel = Boolean(presetField || marking || editing);

  const modalStage = stageModal?.mode === 'edit' ? pipeline.stages.find((s) => s.id === stageModal.stageId) : undefined;
  const modalIndex = modalStage ? pipeline.stages.findIndex((s) => s.id === modalStage.id) : -1;
  const modalCount = modalStage ? (pipeline.counts[modalStage.id] ?? 0) : 0;
  const modalLastWonLost = modalStage ? (modalStage.kind === 'WON' || modalStage.kind === 'LOST') && countKind(modalStage.kind) <= 1 : false;
  const modalLastDefaultLead = Boolean(isDef && modalStage?.kind === 'LEAD' && countKind('LEAD') <= 1);
  const modalDeleteReason = modalCount > 0
    ? 'Mova os registros antes de excluir a etapa'
    : modalLastDefaultLead
      ? 'A pipeline padrão do site precisa manter ao menos uma etapa Lead'
      : modalLastWonLost
        ? 'A pipeline precisa de ao menos uma etapa Ganha e uma Perdida'
        : undefined;

  const stageGroups: { id: string; label: string; kinds: StageKind[]; canQuickAdd?: boolean }[] = [
    { id: 'lead', label: 'Entrada · Leads', kinds: ['LEAD'] },
    { id: 'open', label: 'Negociação · Em andamento', kinds: ['OPEN'], canQuickAdd: true },
    { id: 'closed', label: 'Fechamento · Encerradas', kinds: ['WON', 'LOST'] },
  ];

  const [expandedStageId, setExpandedStageId] = useState<string>(() => pipeline.stages[0]?.id ?? '');
  const activeExpandedId = expandedStageId && pipeline.stages.some((s) => s.id === expandedStageId) ? expandedStageId : '';

  const toggleExpandStage = (id: string) => {
    setSelectedStageId(id);
    setExpandedStageId((prev) => (prev === id ? '' : id));
  };

  return (
    <div className="settings-pane">
      <div className="pane-head">
        <div>
          <h3 className="section-title" style={{ marginBottom: '4px' }}>Etapas do funil</h3>
          <p className="section-sub" style={{ margin: 0 }}>
            Organizadas por fase do ciclo. Clique em uma etapa para ver ou editar as tarefas e travas dela.
          </p>
        </div>
        <div className="row-actions">
          <div className="vs-seg" role="group" aria-label="Modo de visualização">
            <button type="button" className={`vs-seg-btn ${taskScope === 'stage' ? 'active' : ''}`} onClick={() => setTaskScope('stage')}>
              Etapas ({pipeline.stages.length})
            </button>
            <button type="button" className={`vs-seg-btn ${taskScope === 'all' ? 'active' : ''}`} onClick={() => setTaskScope('all')}>
              Todas as tarefas ({pipeline.requirements.length})
            </button>
          </div>
          <button type="button" className="btn" onClick={() => navigate(`/automacoes/workflow/${pipeline.id}`)}>
            <ExternalLink size={14} /> Workflow
          </button>
          <button type="button" className="btn btn-solid" onClick={() => setStageModal({ mode: 'create' })}>
            <Plus size={14} /> Nova etapa
          </button>
        </div>
      </div>

      {taskScope === 'stage' ? (
        <div className="stg-table" role="region" aria-label="Etapas do funil">
          <div className="stg-head" aria-hidden="true">
            <span>Etapa</span>
            <span className="stg-col-num">Prob.</span>
            <span className="stg-col-num">Alerta</span>
            <span>Regras e tarefas</span>
            <span className="stg-col-num">Registros</span>
            <span />
          </div>

          {stageGroups.map((group) => {
            const items = pipeline.stages
              .map((stage, index) => ({ stage, index }))
              .filter(({ stage }) => group.kinds.includes(stage.kind));
            if (items.length === 0) return null;

            return (
              <div key={group.id} className="stg-group">
                <div className="stg-group-bar">
                  <span className="stg-group-title">{group.label}</span>
                  <span className="stg-group-count">{items.length}</span>
                  {group.canQuickAdd && (
                    <button
                      type="button"
                      className="stg-group-add"
                      onClick={() => setStageModal({ mode: 'create' })}
                    >
                      <Plus size={12} /> Adicionar etapa
                    </button>
                  )}
                </div>

                {items.map(({ stage: s, index }) => {
                  const reqs = pipeline.requirements.filter((r) => r.stageId === s.id);
                  const gates = reqs.filter((r) => r.gate !== 'NONE').length;
                  const regCount = pipeline.counts[s.id] ?? 0;
                  const isExpanded = activeExpandedId === s.id;
                  const isTerminal = s.kind === 'WON' || s.kind === 'LOST';
                  const probLabel = s.kind === 'OPEN' && s.probability !== undefined
                    ? `${s.probability}%`
                    : s.kind === 'WON'
                      ? '100%'
                      : s.kind === 'LOST'
                        ? '0%'
                        : '—';
                  const alertLabel = s.alertDays ? `${s.alertDays}d` : '—';
                  const canMoveUp = index > 0 && pipeline.stages[index - 1]?.kind === s.kind;
                  const canMoveDown = index < pipeline.stages.length - 1 && pipeline.stages[index + 1]?.kind === s.kind;

                  return (
                    <div key={s.id} className={`stg-item ${isExpanded ? 'is-expanded' : ''}`}>
                      <div
                        className="stg-row"
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpandStage(s.id)}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                            e.preventDefault();
                            toggleExpandStage(s.id);
                          }
                        }}
                      >
                        <div className="stg-cell-name">
                          <ChevronRight size={14} className={`stg-chev ${isExpanded ? 'is-open' : ''}`} aria-hidden="true" />
                          <span className="stg-dot" style={{ background: s.color }} aria-hidden="true" />
                          <span className="stg-name">{s.name || 'Sem nome'}</span>
                          {isTerminal && (
                            <span className={`stg-kind-tag is-${s.kind.toLowerCase()}`}>{KIND_LABEL[s.kind]}</span>
                          )}
                        </div>

                        <span className={`stg-col-num ${probLabel === '—' ? 'is-muted' : ''}`}>{probLabel}</span>
                        <span className={`stg-col-num ${alertLabel === '—' ? 'is-muted' : ''}`}>{alertLabel}</span>

                        <div className="stg-cell-rules">
                          {reqs.length === 0 ? (
                            <span className="text-muted">—</span>
                          ) : (
                            <>
                              {gates > 0 && <Lock size={11} className="stg-lock" aria-hidden="true" />}
                              <span>{reqs.length} {reqs.length === 1 ? 'tarefa' : 'tarefas'}</span>
                              {gates > 0 && (
                                <span className="stg-gate-pill">
                                  {gates} {gates === 1 ? 'trava' : 'travas'}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        <span className={`stg-col-num ${regCount === 0 ? 'is-muted' : ''}`}>{regCount}</span>

                        <div className="stg-row-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="stg-act-btn"
                            disabled={!canMoveUp}
                            onClick={() => move(index, -1)}
                            aria-label={`Subir ${s.name}`}
                            title="Subir etapa"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="stg-act-btn"
                            disabled={!canMoveDown}
                            onClick={() => move(index, 1)}
                            aria-label={`Descer ${s.name}`}
                            title="Descer etapa"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="stg-act-btn"
                            onClick={() => {
                              setSelectedStageId(s.id);
                              setStageModal({ mode: 'edit', stageId: s.id });
                            }}
                            aria-label={`Configurar ${s.name}`}
                            title="Configurar etapa"
                          >
                            <Pencil size={13} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="stg-expand">
                          {isTerminal && reqs.length === 0 ? (
                            <p className="stg-expand-empty">
                              Etapa final ({s.kind === 'WON' ? 'Ganha' : 'Perdida'}) — encerra o funil e normalmente não exige tarefas.
                            </p>
                          ) : reqs.length === 0 ? (
                            <p className="stg-expand-empty">
                              Nenhuma tarefa ou trava configurada nesta etapa ainda.
                            </p>
                          ) : (
                            <div className="stg-req-list">
                              {reqs.map((r) => {
                                const linked = automations.find((a) => a.id === r.linkedAutomationId);
                                return (
                                  <div
                                    key={r.id}
                                    className="stg-req-row"
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setEditing(r)}
                                    onKeyDown={(e) => {
                                      if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                                        e.preventDefault();
                                        setEditing(r);
                                      }
                                    }}
                                  >
                                    <div className="stg-req-main">
                                      <span className="stg-req-title">{r.label}</span>
                                      <span className="stg-req-sub">{r.kind === 'FIELD' ? 'Campo obrigatório' : 'Ação'}</span>
                                    </div>
                                    <TagChip name={r.tag} category="TASK" />
                                    <LabelBadge tone={r.gate === 'NONE' ? 'neutral' : 'warning'}>{GATE_LABEL[r.gate]}</LabelBadge>
                                    <span className="stg-req-meta">{r.assignee ?? '—'}</span>
                                    <span className="stg-req-meta">{r.dueDays !== undefined ? `${r.dueDays}d` : '—'}</span>
                                    <div className="stg-req-badges">
                                      {r.notifyAssignee && <LabelBadge tone="info" title="Notifica o responsável por push"><Bell size={10} /> Push</LabelBadge>}
                                      {linked && <LabelBadge tone="accent" title={linked.trigger}><Link2 size={10} /> Auto</LabelBadge>}
                                    </div>
                                    <div className="stg-req-actions" onClick={(e) => e.stopPropagation()}>
                                      <button type="button" className="stg-act-btn" onClick={() => setEditing(r)} aria-label={`Editar ${r.label}`}><Pencil size={13} /></button>
                                      <button type="button" className="stg-act-btn" onClick={() => removeReq(r)} aria-label={`Excluir ${r.label}`}><Trash2 size={13} /></button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="stg-expand-foot">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setSelectedStageId(s.id);
                                setMarking(true);
                              }}
                            >
                              <Plus size={13} /> Nova tarefa nesta etapa
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setSelectedStageId(s.id);
                                setStageModal({ mode: 'edit', stageId: s.id });
                              }}
                            >
                              <SlidersHorizontal size={13} /> Configurar etapa
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : (
        <section className="stage-tasks-section" aria-label="Todas as tarefas do funil">
          <div className="stage-tasks-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h3 className="section-title" style={{ margin: 0 }}>Todas as tarefas do funil</h3>
              <span className="tab-count">{pipeline.requirements.length}</span>
            </div>
            <button type="button" className="btn btn-solid btn-sm" onClick={() => setMarking(true)}>
              <Plus size={14} /> Nova tarefa
            </button>
          </div>

          <div className="table-card">
            <div className="table-scroll">
              <table className="data-table data-table-cards">
                <thead>
                  <tr>
                    <th>Tarefa</th>
                    <th>Etapa</th>
                    <th>Tag</th>
                    <th>Efeito</th>
                    <th>Responsável</th>
                    <th>Prazo</th>
                    <th>Avisos</th>
                    <th style={{ width: '76px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {pipeline.requirements.map((r) => {
                    const linked = automations.find((a) => a.id === r.linkedAutomationId);
                    return (
                      <tr
                        key={r.id}
                        className="stage-task-row"
                        tabIndex={0}
                        onClick={() => setEditing(r)}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                            e.preventDefault();
                            setEditing(r);
                          }
                        }}
                      >
                        <td className="cell-block" data-label="Tarefa">
                          <span className="cell-primary">{r.label}</span>
                          <div className="text-xs text-muted">{r.kind === 'FIELD' ? 'Campo do cadastro' : 'Ação'}</div>
                        </td>
                        <td data-label="Etapa">{stageName(r.stageId)}</td>
                        <td data-label="Tag"><TagChip name={r.tag} category="TASK" /></td>
                        <td data-label="Efeito"><LabelBadge tone={r.gate === 'NONE' ? 'neutral' : 'warning'}>{GATE_LABEL[r.gate]}</LabelBadge></td>
                        <td data-label="Responsável">{r.assignee ?? <span className="text-muted">—</span>}</td>
                        <td data-label="Prazo">{r.dueDays !== undefined ? `${r.dueDays} d` : <span className="text-muted">—</span>}</td>
                        <td data-label="Avisos">
                          <div className="tag-row">
                            {r.notifyAssignee && <LabelBadge tone="info" title="Notifica o responsável por push quando a tarefa nasce"><Bell size={10} /> Push</LabelBadge>}
                            {linked && <LabelBadge tone="accent" title={linked.trigger}><Link2 size={10} /> Automação</LabelBadge>}
                            {!r.notifyAssignee && !linked && <span className="text-muted">—</span>}
                          </div>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button type="button" className="icon-btn bare" onClick={(e) => { e.stopPropagation(); setEditing(r); }} aria-label={`Editar ${r.label}`}><Pencil size={14} /></button>
                            <button type="button" className="icon-btn bare" onClick={(e) => { e.stopPropagation(); removeReq(r); }} aria-label={`Excluir ${r.label}`}><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {pipeline.requirements.length === 0 && (
                    <tr>
                      <td colSpan={8}>
                        <EmptyState title="Sem tarefas no funil">
                          Clique em "Nova tarefa" para exigir ou sugerir ações quando um registro chegar numa etapa.
                        </EmptyState>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      <section className="panel-card pipe-auto-card" style={{ marginTop: '20px' }}>
        <div className="pipe-auto-copy">
          <span className="pipe-auto-icon" aria-hidden="true"><Zap size={18} /></span>
          <div>
            <h3 className="section-title" style={{ marginBottom: '4px' }}>Automações e workflow</h3>
            <p className="text-sm text-muted" style={{ margin: 0 }}>
              Automações, disparos e o desenho visual das etapas e tarefas ficam centralizados em Automações.
            </p>
            {automationServer.status && (stepSummary.server > 0 || stepSummary.browser > 0) && (
              <div className="tag-row" style={{ marginTop: '8px' }}>
                {stepSummary.server > 0 && (
                  <LabelBadge tone="success" icon={<Server size={10} />} title="Executados pela API mesmo com o admin fechado.">
                    {stepSummary.server} {stepSummary.server === 1 ? 'passo no servidor' : 'passos no servidor'}
                  </LabelBadge>
                )}
                {stepSummary.browser > 0 && (
                  <SampleBadge title="Estes passos só disparam com o admin aberto no navegador.">
                    {stepSummary.browser} só no navegador
                  </SampleBadge>
                )}
                {stepSummary.emailOff > 0 && (
                  <LabelBadge tone="warning" title="A fila de e-mail (EMAIL_AUTOMATIONS) está desligada nesta API.">
                    {stepSummary.emailOff} com e-mail desligado
                  </LabelBadge>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="row-actions">
          <button type="button" className="btn" onClick={() => navigate(`/automacoes/workflow/${pipeline.id}`)}>
            <ExternalLink size={14} /> Workflow deste funil
          </button>
          <button type="button" className="btn btn-solid" onClick={() => navigate('/automacoes')}>
            <Zap size={14} /> Abrir Automações
          </button>
        </div>
      </section>

      {stageModal && (stageModal.mode === 'create' || modalStage) && (
        <StageConfigDialog
          key={stageModal.mode === 'create' ? 'new-stage' : modalStage?.id}
          mode={stageModal.mode}
          stage={modalStage}
          index={modalIndex}
          total={pipeline.stages.length}
          recordCount={modalCount}
          canDelete={modalCount === 0 && !modalLastWonLost && !modalLastDefaultLead}
          deleteReason={modalDeleteReason}
          onClose={() => setStageModal(null)}
          onSave={(draft) => {
            if (stageModal.mode === 'create') createStage(draft);
            else if (modalStage) updateStage(modalStage.id, draft);
          }}
          onMove={stageModal.mode === 'edit' && modalIndex >= 0 ? (delta) => move(modalIndex, delta) : undefined}
          onDelete={stageModal.mode === 'edit' && modalStage ? () => removeStage(modalStage) : undefined}
        />
      )}

      {showRequirementPanel && (
        <RequirementPanel
          key={editing?.id ?? (presetField ? `preset:${presetField}` : `new:${selectedStage?.id ?? ''}`)}
          pipeline={pipeline}
          requirement={editing ?? undefined}
          stageId={!editing && !presetField && selectedStage && (selectedStage.kind === 'LEAD' || selectedStage.kind === 'OPEN') ? selectedStage.id : undefined}
          initialField={!editing ? presetField : undefined}
          onClose={() => { setMarking(false); setEditing(null); onConsumePreset?.(); }}
          onSave={saveReq}
          onDelete={(r) => { removeReq(r); setEditing(null); }}
          onAutomationCreated={linkAutomation}
        />
      )}
    </div>
  );
}

/* ------------------------------ Campos personalizados (Inspetor + Documentação de fontes) ------------------------------ */

const SYSTEM_CUSTOM_KEYS = new Set([
  'projectId', 'projectName', 'env', 'tokenId', 'via', 'formId', 'formName', 'formSelector', 'attribution', 'match', 'test',
]);

function FieldsTab({ pipeline, patch, onMarkRequired }: { pipeline: Pipeline; patch: Patch; onMarkRequired: (fieldLabel: string) => void }) {
  const { navigate } = useShell();
  const [leads] = useStore(leadsStore);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState('');
  const [type, setType] = useState<CustomFieldType>('text');
  const [options, setOptions] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [docMode, setDocMode] = useState<'connect' | 'api'>('connect');
  const [copied, setCopied] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isDef = isDefaultPipeline(pipeline);
  const hasSources = isDef || pipeline.sources.length > 0;
  const key = slugify(label);
  const duplicate = pipeline.customFields.some((f) => f.key === key);
  const valid = label.trim() !== '' && key !== '' && !duplicate && (type !== 'select' || options.trim() !== '');

  const add = () => {
    if (!valid) return;
    const field: CustomField = { id: newId('cf'), key, label: label.trim(), type, options: type === 'select' ? options.split(',').map((o) => o.trim()).filter(Boolean) : undefined };
    patch((p) => ({ ...p, customFields: [...p.customFields, field] }));
    setLabel('');
    setOptions('');
    setType('text');
    setCreating(false);
  };

  const pipelineLeads = useMemo(() => leads.filter((l) => l.pipelineId === pipeline.id), [leads, pipeline.id]);

  const detectedKeys = useMemo(() => {
    const existing = new Set(pipeline.customFields.map((f) => f.key));
    const found = new Map<string, { sample: string; inferredType: CustomFieldType; count: number }>();
    for (const l of pipelineLeads) {
      if (!l.customData) continue;
      for (const [k, raw] of Object.entries(l.customData)) {
        if (SYSTEM_CUSTOM_KEYS.has(k) || existing.has(k)) continue;
        const cur = found.get(k);
        if (cur) {
          cur.count += 1;
        } else {
          const inferredType: CustomFieldType = typeof raw === 'number' ? 'number' : typeof raw === 'boolean' ? 'boolean' : 'text';
          const sample = typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : 'JSON';
          found.set(k, { sample, inferredType, count: 1 });
        }
      }
    }
    return [...found.entries()].map(([k, info]) => ({ key: k, ...info }));
  }, [pipelineLeads, pipeline.customFields]);

  const importDetected = (k: string, inferredType: CustomFieldType) => {
    const pretty = k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    const field: CustomField = { id: newId('cf'), key: k, label: pretty, type: inferredType };
    patch((p) => ({ ...p, customFields: [...p.customFields, field] }));
    pushNotificacao('Campo importado', `"${pretty}" (${k}) adicionado aos campos personalizados.`);
  };

  const copyFieldKey = (k: string) => {
    void navigator.clipboard?.writeText(k).then(() => {
      setCopiedKey(k);
      setTimeout(() => setCopiedKey((prev) => (prev === k ? null : prev)), 1400);
    });
  };

  // Um campo vira obrigatório de verdade quando alguém o marca como tarefa na aba Etapas — sem
  // dado paralelo aqui, é o mesmo requisito que trava etapa (D9: tarefa é requisito, não invente outro).
  const requirementFor = (f: CustomField) => pipeline.requirements.find((r) => r.label === `Informar ${f.label}`);
  const stageName = (id: string) => pipeline.stages.find((s) => s.id === id)?.name ?? '—';

  const exampleFields = useMemo(
    () => (
      pipeline.customFields.length > 0
        ? pipeline.customFields.slice(0, 4).map((f) => ({ key: f.key, label: f.label, example: f.type === 'number' ? '1500' : f.type === 'boolean' ? 'true' : f.options?.[0] ?? `Valor de ${f.label}` }))
        : [
            { key: 'empresa', label: 'Empresa', example: 'Acme Ltda' },
            { key: 'cargo', label: 'Cargo', example: 'Diretora Comercial' },
            { key: 'interesse', label: 'Interesse', example: 'Diagnóstico' },
          ]
    ),
    [pipeline.customFields],
  );

  const snippet = useMemo(() => {
    if (docMode === 'connect') {
      const inputs = exampleFields
        .map((f) => `  <input name="${f.key}" placeholder="${f.label}" />`)
        .join('\n');
      return `<form id="lead-form">\n  <input name="nome" required />\n  <input name="email" type="email" required />\n  <input name="telefone" />\n${inputs}\n  <button type="submit">Enviar</button>\n</form>\n\n<script src="${API_URL}/connect.js" data-key="kld_live_SUA_CHAVE" async></script>`;
    }
    const extraPairs = exampleFields.map((f) => `    "${f.key}": "${f.example}"`).join(',\n');
    return `POST ${API_URL}/api/connect/leads\nAuthorization: Bearer kld_live_SUA_CHAVE\nContent-Type: application/json\n\n{\n  "form": "LP Diagnóstico",\n  "lead": {\n    "nome": "Ana Silva",\n    "email": "ana@empresa.com",\n    "telefone": "11999990000",\n${extraPairs}\n  }\n}`;
  }, [docMode, exampleFields]);

  const copySnippet = () => {
    void navigator.clipboard?.writeText(snippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const sourceItems = [
    ...(isDef ? [{ id: 'default-site', name: 'Site principal (/api/public/leads)', active: true }] : []),
    ...pipeline.sources.map((s) => ({ id: s.id, name: s.name, active: s.active })),
  ];

  return (
    <div className="settings-pane form-stack">
      <div className="pane-head">
        <div>
          <h3 className="section-title" style={{ marginBottom: '4px' }}>Campos personalizados</h3>
          <p className="section-sub" style={{ margin: 0 }}>
            Aparecem nas fichas e colunas deste funil. Exija um campo em uma etapa para criar uma trava.
          </p>
        </div>
        <button type="button" className="btn btn-solid" onClick={() => setCreating((v) => !v)}>
          <Plus size={14} /> Novo campo
        </button>
      </div>

      <div className="cf-table" role="region" aria-label="Campos personalizados deste funil">
        {creating && (
          <div className="cf-create-bar">
            <div className="cf-create-grid">
              <Field label="Nome do campo" hint={key ? `Chave: ${key}${duplicate ? ' (já existe)' : ''}` : undefined}>
                <input
                  className="input"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Ex.: Faturamento mensal"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === 'Enter' && valid) add(); }}
                />
              </Field>
              <Field label="Tipo">
                <CustomSelect className="select" value={type} onChange={(e) => setType(e.target.value as CustomFieldType)}>
                  {(Object.keys(FIELD_TYPE_LABEL) as CustomFieldType[]).map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>)}
                </CustomSelect>
              </Field>
            </div>
            {type === 'select' && (
              <Field label="Opções" hint="Separe por vírgula.">
                <input className="input" value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Ex.: Pequena, Média, Enterprise" />
              </Field>
            )}
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-sm" onClick={() => setCreating(false)}>Cancelar</button>
              <button type="button" className="btn btn-solid btn-sm" disabled={!valid} onClick={add}><Plus size={13} /> Adicionar campo</button>
            </div>
          </div>
        )}

        <div className="cf-head" aria-hidden="true">
          <span>Campo</span>
          <span>Chave</span>
          <span>Tipo</span>
          <span>Regra na etapa</span>
          <span />
        </div>

        {pipeline.customFields.length === 0 ? (
          <div className="cf-empty">
            Nenhum campo personalizado ainda. Clique em <strong>Novo campo</strong> ou importe uma chave detectada pelo inspetor abaixo.
          </div>
        ) : (
          pipeline.customFields.map((f) => {
            const req = requirementFor(f);
            return (
              <div key={f.id} className="cf-row">
                <div className="cf-cell-label">
                  <span className="cf-name">{f.label}</span>
                  {f.options && f.options.length > 0 && (
                    <span className="cf-opts">{f.options.join(' · ')}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="cf-key-btn"
                  onClick={() => copyFieldKey(f.key)}
                  title="Copiar chave para usar em formulários ou API"
                >
                  <code className="mono">{f.key}</code>
                  {copiedKey === f.key ? <Check size={11} /> : <Copy size={11} />}
                </button>
                <span className="cf-type">{FIELD_TYPE_LABEL[f.type]}</span>
                <div className="cf-cell-rule">
                  {req ? (
                    <span
                      className={`cf-rule-pill ${req.gate === 'NONE' ? 'is-task' : 'is-gate'}`}
                      title={`Requisito da etapa ${stageName(req.stageId)}${req.assignee ? ` · ${req.assignee}` : ''}`}
                    >
                      {req.gate !== 'NONE' && <Lock size={11} aria-hidden="true" />}
                      {req.gate === 'NONE' ? `Tarefa em ${stageName(req.stageId)}` : `Trava em ${stageName(req.stageId)}`}
                    </span>
                  ) : (
                    <button type="button" className="cf-link-btn" onClick={() => onMarkRequired(f.label)}>
                      Exigir em etapa
                    </button>
                  )}
                </div>
                <div className="stg-row-actions">
                  <button
                    type="button"
                    className="stg-act-btn"
                    onClick={() => patch((p) => ({ ...p, customFields: p.customFields.filter((x) => x.id !== f.id) }))}
                    aria-label={`Excluir ${f.label}`}
                    title="Excluir campo"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <section className="cf-insp" aria-label="Inspetor de campos por fonte">
        <div className="cf-insp-head">
          <div className="cf-insp-title-row">
            <Radar size={14} className="cf-insp-radar" aria-hidden="true" />
            <span className="cf-insp-title">Inspetor de fontes</span>
            {!hasSources ? (
              <span className="cf-insp-status is-warn">Sem fonte</span>
            ) : detectedKeys.length > 0 ? (
              <span className="cf-insp-status is-new">{detectedKeys.length} {detectedKeys.length === 1 ? 'chave nova' : 'chaves novas'}</span>
            ) : (
              <span className="cf-insp-status is-ok">Tudo mapeado</span>
            )}
          </div>
          <div className="row-actions">
            <button type="button" className="btn btn-sm" onClick={() => navigate('/projetos')}>
              <ExternalLink size={12} /> Projetos
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setConnecting(true)}>
              <Link2 size={12} /> {hasSources ? 'Conectar fonte' : 'Adicionar fonte'}
            </button>
          </div>
        </div>

        <div className="cf-insp-sources">
          {sourceItems.length === 0 ? (
            <span className="text-xs text-muted">Nenhuma fonte vinculada a esta pipeline.</span>
          ) : (
            sourceItems.map((s) => (
              <span key={s.id} className={`cf-source-tag ${s.active ? '' : 'is-off'}`}>
                <span className="cf-source-dot" aria-hidden="true" />
                {s.name}
              </span>
            ))
          )}
          <span className="cf-insp-count">
            {pipelineLeads.length} {pipelineLeads.length === 1 ? 'envio analisado' : 'envios analisados'}
          </span>
        </div>

        {detectedKeys.length > 0 ? (
          <div className="cf-det-list">
            <div className="cf-det-head" aria-hidden="true">
              <span>Chave recebida</span>
              <span>Exemplo</span>
              <span>Tipo sugerido</span>
              <span />
            </div>
            {detectedKeys.map((d) => (
              <div key={d.key} className="cf-det-row">
                <div className="cf-det-key">
                  <code className="mono">{d.key}</code>
                  <span className="cf-det-occ">{d.count}×</span>
                </div>
                <span className="cf-det-sample" title={d.sample}>{d.sample}</span>
                <span className="cf-type">{FIELD_TYPE_LABEL[d.inferredType]}</span>
                <button type="button" className="btn btn-sm" onClick={() => importDetected(d.key, d.inferredType)}>
                  <Plus size={12} /> Importar
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="cf-insp-foot">
            {hasSources
              ? 'Nenhuma chave extra pendente nos envios recebidos. Quando um formulário enviar um campo novo, ele aparece aqui para importar em 1 clique.'
              : 'Conecte um formulário ou projeto para detectar automaticamente chaves enviadas fora dos campos padrão.'}
          </div>
        )}
      </section>

      <section className="cf-docs-disclosure">
        <button
          type="button"
          className="cf-docs-toggle"
          aria-expanded={docsOpen}
          onClick={() => setDocsOpen((v) => !v)}
        >
          <ChevronRight size={14} className={`stg-chev ${docsOpen ? 'is-open' : ''}`} aria-hidden="true" />
          <BookOpen size={14} className="cf-insp-radar" aria-hidden="true" />
          <span className="cf-docs-toggle-title">Integração para desenvolvedores</span>
          <span className="cf-docs-toggle-sub">connect.js e API direta</span>
        </button>

        {docsOpen && (
          <div className="cf-docs-body">
            <div className="pane-head" style={{ marginBottom: '10px' }}>
              <p className="text-xs text-muted" style={{ margin: 0 }}>
                Envie as chaves cadastradas acima dentro do objeto <code className="mono">lead</code> ou como atributo <code className="mono">name</code> no HTML.
              </p>
              <div className="row-actions">
                <div className="vs-seg" role="tablist" aria-label="Formato de integração">
                  <button type="button" role="tab" aria-selected={docMode === 'connect'} className={`vs-seg-btn ${docMode === 'connect' ? 'active' : ''}`} onClick={() => setDocMode('connect')}>
                    connect.js
                  </button>
                  <button type="button" role="tab" aria-selected={docMode === 'api'} className={`vs-seg-btn ${docMode === 'api' ? 'active' : ''}`} onClick={() => setDocMode('api')}>
                    API direta
                  </button>
                </div>
                <button type="button" className="btn btn-sm" onClick={copySnippet}>
                  {copied ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar</>}
                </button>
              </div>
            </div>
            <pre className="cf-docs-code"><code>{snippet}</code></pre>
          </div>
        )}
      </section>

      {connecting && (
        <ConnectSourcePanel
          pipeline={pipeline}
          onClose={() => setConnecting(false)}
          onConnect={(s) => {
            patch((p) => ({ ...p, sources: [...p.sources, s] }));
            setConnecting(false);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------ Tags (Catálogo visual + Funil + Contato) ------------------------------ */

function TagsTab({ pipeline, patch }: { pipeline: Pipeline; patch: Patch }) {
  const [contactTags, setContactTags] = useStore(contactTagsStore);
  const [leads] = useStore(leadsStore);
  const [people] = useStore(peopleStore);
  const [tasks] = useStore(tasksStore);
  const [companies] = useStore(companiesStore);
  const catalog = useTagCatalog();
  const customCats = useTagCategories();
  const known = useKnownTags([...pipeline.taskTags, ...contactTags]);
  const usedTags = new Set(pipeline.requirements.map((r) => r.tag));

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    const bump = (tag: string) => { const k = tagKey(tag); if (k) m.set(k, (m.get(k) ?? 0) + 1); };
    for (const l of leads) for (const tag of new Set(l.tags.map(tagKey))) bump(tag);
    for (const p of people) for (const tag of new Set(p.tags.map(tagKey))) bump(tag);
    for (const t of tasks) bump(t.tag);
    for (const r of pipeline.requirements) bump(r.tag);
    for (const c of companies) for (const s of c.stakeholders) bump(s.tag);
    return m;
  }, [leads, people, tasks, pipeline.requirements, companies]);

  return (
    <div className="settings-pane form-stack">
      <section className="panel-card">
        <div className="pane-head" style={{ marginBottom: '14px' }}>
          <div>
            <h3 className="section-title" style={{ marginBottom: '4px' }}>Catálogo de tags e categorias</h3>
            <p className="section-sub" style={{ margin: 0 }}>
              Crie tags, personalize categorias com ícones, cores, bordas e tamanhos, e organize todas as tags do CRM.
            </p>
          </div>
          <span className="tab-count">{known.length}</span>
        </div>

        <TagCatalogBoard
          tags={known}
          catalog={catalog}
          customCategories={customCats}
          usage={usage}
          onTagCreated={(name, cat) => {
            if (cat === 'TASK' && !pipeline.taskTags.some((x) => tagKey(x) === tagKey(name))) {
              patch((p) => ({ ...p, taskTags: [...p.taskTags, name] }));
            } else if (cat === 'ROLE' && !contactTags.some((x) => tagKey(x) === tagKey(name))) {
              setContactTags([...contactTags, name]);
            }
          }}
        />
      </section>

      <div className="form-grid">
        <TagList
          title="Tags de tarefa deste funil"
          hint="Opções exibidas ao criar ou editar tarefas deste funil."
          tags={pipeline.taskTags}
          category="TASK"
          locked={usedTags}
          lockedHint="Em uso por uma tarefa"
          onChange={(tags) => patch((p) => ({ ...p, taskTags: tags }))}
        />
        <TagList
          title="Tags de contato"
          hint="Funções de pessoas nas empresas (valem para todas as pipelines)."
          tags={contactTags}
          category="ROLE"
          onChange={setContactTags}
        />
      </div>
    </div>
  );
}

function TagList({ title, hint, tags, category, locked, lockedHint, onChange }: { title: string; hint: string; tags: string[]; category?: TagCategory; locked?: Set<string>; lockedHint?: string; onChange: (tags: string[]) => void }) {
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const catalog = useTagCatalog();
  const crmMode = useCrmMode();
  const known = useKnownTags(tags);
  const options = known.filter((n) => (category ? categoryOf(n, catalog) === category : true));
  const close = () => setAnchorEl(null);
  const add = (name: string) => {
    if (!tags.some((x) => tagKey(x) === tagKey(name))) onChange([...tags, name]);
    close();
  };
  const create = (raw: string, cat: TagCategory) => {
    const name = raw.trim().slice(0, MAX_TAG_LENGTH);
    if (!name) return;
    void saveTagCategory(name, category ?? cat, crmMode === 'api').then((err) => { if (err) pushErro('Não foi possível guardar a categoria da tag', `${err} A tag foi adicionada, mas a categoria vale só por palpite.`); });
    add(name);
  };
  return (
    <div className="panel-card">
      <h3 className="section-title">{title}</h3>
      <p className="section-sub">{hint}</p>
      <div className="tag-row" style={{ marginBottom: '4px' }}>
        {tags.map((t) => (
          <TagChip key={t} name={t} category={category} removeDisabled={locked?.has(t)} removeTitle={locked?.has(t) ? lockedHint : `Remover ${t}`} onRemove={() => onChange(tags.filter((x) => x !== t))} />
        ))}
        <button type="button" className="chip-add" aria-haspopup="listbox" aria-expanded={Boolean(anchorEl)} onClick={(e) => setAnchorEl((cur) => (cur ? null : e.currentTarget))}><Plus size={12} /> Tag</button>
        {anchorEl && <TagPicker anchor={anchorEl} value={tags} options={options} catalog={catalog} allowCreate fixedCategory={category} onPick={add} onCreate={create} onClose={close} />}
      </div>
    </div>
  );
}

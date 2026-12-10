import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, Link2, Plus, RefreshCw, RotateCcw, Server, Trash2 } from 'lucide-react';
import type { AutomationCategory, LifecycleTemplate, Pipeline, Step } from '../../../shared/domain';
import { useShell } from '../../../shared/lib/shell';
import { actionText } from '../../workflow/lib/steps';
import { newId, useStore } from '../../../shared/lib/store';
import { ACTIONS, CATEGORIES, EVENTS, actionLabel, automationsStore, runsStore } from '../mocks/automations';
import type { AutomationRow } from '../mocks/automations';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { templatesStore } from '../mocks/templates';
import StepsEditor from '../../workflow/components/StepsEditor';
import FunnelWorkflowGallery from '../../workflow/components/FunnelWorkflowGallery';
import { EmailFlowsTab } from '../components/EmailFlows';
import { useEmail } from '../lib/emailApi';
import { RUN_STATUS, refreshRuns, retryRun, useAutomationServerBoot } from '../lib/automationsApi';
import type { AutomationRun } from '../lib/automationsApi';
import { HubspotPanel } from '../components/HubspotPanel';
import { useHubspotOn } from '../lib/hubspotApi';
import { CustomSelect, EmptyState, Field, Page, PageHeader, PopupDialog, SampleBanner, SearchBox, SidePanel, Switch, Tabs } from '../../../shared/components/ui';
import { StatusBadge, LabelBadge, SampleBadge } from '../../../shared/components/badges';

type Tab = 'emails' | 'workflows' | 'automations' | 'templates' | 'catalog' | 'runs';

/** Uma linha da lista: automação solta ou passo do ciclo de vida de uma pipeline. */
type Row = AutomationRow & { stepOf?: { pipelineId: string; stepId: string } };

/** Selo das automações que o servidor não executa: avulsas, ou passo com ação que só existe no navegador (D34, B-16). */
const NOT_ON_SERVER = 'Exemplo, não roda no servidor';
const TEMPLATE_NAMES = ['Boas-vindas (Inbound)', 'Follow-up Reunião', 'Boas-vindas ao cliente'];
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const categoryOf = (triggerId: string): AutomationCategory => EVENTS.find((e) => e.id === triggerId)?.category ?? 'Oportunidades';
const eventName = (id: string) => EVENTS.find((e) => e.id === id)?.label ?? id;

function stepRow(p: Pipeline, s: Step, runs: { automation: string; at: string }[], server: AutomationRun[] | null): Row {
  // Com as automações de funil ligadas na API, a contagem vem do servidor (todas as abas, mesmo com o admin fechado).
  const mine = server ? server.filter((r) => r.stepId === s.id && r.status === 'DONE').map((r) => ({ at: r.doneAt ?? r.runAt })) : runs.filter((r) => r.automation === s.name);
  const first = s.actions[0];
  return {
    id: `step-${s.id}`, name: s.name, category: categoryOf(s.triggerId), trigger: eventName(s.triggerId),
    action: first ? actionLabel(first.actionId) + (s.actions.length > 1 ? ` +${s.actions.length - 1}` : '') : 'Sem ações',
    triggerId: s.triggerId, actionId: first?.actionId ?? '', detail: s.actions.map(actionText).join(' · '), pipeline: p.name,
    origin: 'MANAGED', managedBy: `Ciclo de vida: ${p.name}`, active: s.enabled, lastRun: mine[0]?.at, runs: mine.length,
    stepOf: { pipelineId: p.id, stepId: s.id },
  };
}

export default function Automations({ initialTab = 'emails' }: { initialTab?: Tab }) {
  const { navigate } = useShell();
  const [automations, setAutomations] = useStore(automationsStore);
  const [pipelines, setPipelines] = useStore(pipelinesStore);
  const [templates] = useStore(templatesStore);
  const [runs] = useStore(runsStore);
  const [tab, setTab] = useState<Tab>(initialTab);
  const email = useEmail();
  const hubspotOn = useHubspotOn();
  const [category, setCategory] = useState<'' | AutomationCategory>('');
  const [origin, setOrigin] = useState<'' | 'MANUAL' | 'MANAGED'>('');
  const [funnel, setFunnel] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const serverState = useAutomationServerBoot();
  /** Os passos de funil rodam no servidor (WORKFLOW_API e CRM_API ligados, sem FUNNEL_AUTOMATIONS=0). */
  const onServer = serverState.mode === 'api' && !!serverState.status?.funnel;
  const serverActions = useMemo(() => new Set(serverState.status?.serverActions ?? []), [serverState.status]);
  const stepOnServer = (r: Row) => {
    if (!onServer || !r.stepOf) return false;
    const step = pipelines.find((p) => p.id === r.stepOf?.pipelineId)?.steps.find((x) => x.id === r.stepOf?.stepId);
    return !!step && step.actions.length > 0 && step.actions.every((a) => serverActions.has(a.actionId));
  };

  const rows = useMemo<Row[]>(() => [
    ...pipelines.filter((p) => !p.archivedAt).flatMap((p) => p.steps.map((s) => stepRow(p, s, runs, onServer ? serverState.runs : null))),
    ...automations,
  ], [pipelines, automations, runs, onServer, serverState.runs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((a) => (!category || a.category === category) && (!origin || a.origin === origin) && (!funnel || a.pipeline === funnel) && (!q || `${a.name} ${a.trigger} ${a.action} ${a.pipeline}`.toLowerCase().includes(q)));
  }, [rows, category, origin, funnel, search]);
  const funnels = useMemo(() => [...new Set(rows.map((a) => a.pipeline))], [rows]);

  const toggle = (row: Row, active: boolean) => {
    if (row.stepOf) {
      const { pipelineId, stepId } = row.stepOf;
      setPipelines((prev) => prev.map((p) => (p.id === pipelineId ? { ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, enabled: active } : s)) } : p)));
    } else setAutomations((prev) => prev.map((a) => (a.id === row.id ? { ...a, active } : a)));
  };
  const remove = (id: string) => { setAutomations((prev) => prev.filter((a) => a.id !== id)); setEditing(null); };
  const save = (row: AutomationRow) => {
    setAutomations((prev) => (prev.some((a) => a.id === row.id) ? prev.map((a) => (a.id === row.id ? row : a)) : [row, ...prev]));
    setEditing(null);
  };

  const editingTemplate = templates.find((t) => t.id === templateId);
  if (editingTemplate) return <TemplateEditor template={editingTemplate} onBack={() => setTemplateId(null)} />;

  const managedCount = rows.filter((a) => a.origin === 'MANAGED').length;
  const activeFunnelCount = pipelines.filter((p) => !p.archivedAt).length;

  return (
    <Page>
      <PageHeader
        title="Automações"
        subtitle={`${hubspotOn ? 'Os e-mails automáticos saem pelo HubSpot de dois jeitos: fluxos montados no HubSpot, que reagem aos contatos que o Kalidash mantém em dia, e fluxos daqui, em que o Kalidash decide quando enviar um e-mail criado no HubSpot. ' : ''}${onServer
          ? 'Os e-mails automáticos e os passos de ciclo de vida de cada funil rodam no servidor, mesmo com o admin fechado. Só as automações avulsas (fora de um funil) ainda rodam neste navegador.'
          : 'Os e-mails automáticos rodam no servidor, mesmo com o admin fechado. Os passos de ciclo de vida de cada funil e as automações avulsas ainda rodam só neste navegador, com o admin aberto.'}`}
        actions={tab === 'emails' || tab === 'workflows' ? undefined : <button type="button" className="btn btn-solid" onClick={() => setEditing('new')}><Plus size={14} /> Nova automação</button>}
      />
      {tab !== 'emails' && tab !== 'workflows' && !onServer && <SampleBanner>As automações de funil estão desligadas neste servidor: elas só executam neste navegador, enquanto o admin está aberto, e o que chega por formulário no site não dispara nenhuma. As automações de exemplo somem ao recarregar e não há histórico de execuções do servidor.</SampleBanner>}
      {(tab === 'automations' || tab === 'templates') && onServer && <SampleBanner>Os passos de funil marcados "No servidor" rodam na API, também para leads do site e webhooks de entrada. Passos com ação que só existe no navegador e as automações avulsas seguem de exemplo: rodam só com o admin aberto e somem ao recarregar.</SampleBanner>}

      <Tabs
        tabs={[
          { id: 'emails' as Tab, label: 'E-mails automáticos', count: email.mode === 'api' ? email.flows.filter((f) => f.active).length : undefined },
          { id: 'workflows' as Tab, label: 'Workflows de funil', count: activeFunnelCount },
          { id: 'automations' as Tab, label: onServer ? 'Passos e automações' : 'Automações no navegador', count: rows.length },
          { id: 'templates' as Tab, label: 'Templates de ciclo de vida', count: templates.length },
          { id: 'catalog' as Tab, label: 'Catálogo' },
          { id: 'runs' as Tab, label: 'Execuções', count: onServer ? serverState.runs.length : runs.length },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'emails' && <><HubspotPanel /><h2 className="section-title">Fluxos disparados pelo Kalidash</h2><EmailFlowsTab onEditTemplates={() => navigate('/emails')} /></>}

      {tab === 'workflows' && <FunnelWorkflowGallery />}

      {tab === 'automations' && (
        <>
          {/* Selo honesto: as automações avulsas desta aba nunca rodam na API (serverEvents não as cobre), então
              elas só disparam com o admin aberto. Sem isto, montar uma aqui parece montar uma automação de verdade. */}
          <p className="text-sm text-muted" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 12px' }}>
            <LabelBadge tone="warning" title="Executar automações avulsas no servidor ainda não existe na API">Em breve no servidor</LabelBadge>
            As automações desta aba rodam só neste navegador, com o admin aberto. Os passos de ciclo de vida do funil é que rodam na API.
          </p>
          <div className="chip-row" role="group" aria-label="Filtrar por assunto">
            <button type="button" className={`chip ${category === '' ? 'active' : ''}`} onClick={() => setCategory('')}>Todas <span className="tab-count">{rows.length}</span></button>
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className={`chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
                {c} <span className="tab-count">{rows.filter((a) => a.category === c).length}</span>
              </button>
            ))}
          </div>
          <div className="toolbar">
            <SearchBox value={search} onChange={setSearch} placeholder="Buscar automação, gatilho ou ação…" />
            <CustomSelect className="select select-sm" value={origin} onChange={(e) => setOrigin(e.target.value as '' | 'MANUAL' | 'MANAGED')} aria-label="Filtrar por origem">
              <option value="">Manuais e gerenciadas</option>
              <option value="MANUAL">Manuais</option>
              <option value="MANAGED">Gerenciadas ({managedCount})</option>
            </CustomSelect>
            <CustomSelect className="select select-sm" value={funnel} onChange={(e) => setFunnel(e.target.value)} aria-label="Filtrar por funil">
              <option value="">Todos os funis</option>
              {funnels.map((n) => <option key={n} value={n}>{n}</option>)}
            </CustomSelect>
          </div>

          <div className="table-card">
            <div className="table-scroll">
              <table className="data-table data-table-cards">
                <thead><tr><th>Automação</th><th>Quando → Então</th><th>Última execução</th><th>Execuções</th><th style={{ width: '110px' }} title="Passo de funil: liga e desliga no servidor. Automação avulsa: roda só neste navegador.">Ativa</th></tr></thead>
                <tbody>
                  {filtered.map((a) => (
                    <tr key={a.id} className="clickable" onClick={() => setEditing(a)} style={{ opacity: a.active ? 1 : 0.6 }}>
                      <td className="cell-block" data-label="Automação">
                        <div className="cell-stack">
                          <span className="cell-primary">{a.name}</span>
                          <span className="tag-row" style={{ marginTop: '4px' }}>
                            <LabelBadge tone={a.origin === 'MANAGED' ? 'accent' : 'neutral'} title={a.managedBy}>{a.origin === 'MANAGED' ? <><Link2 size={10} /> {a.stepOf ? 'Passo do ciclo de vida' : 'Gerenciada'}</> : 'Manual'}</LabelBadge>
                            {stepOnServer(a)
                              ? <LabelBadge tone="success" title="O servidor executa este passo, mesmo com o admin fechado."><Server size={10} /> No servidor</LabelBadge>
                              : <SampleBadge title={onServer && a.stepOf ? 'Uma das ações deste passo só existe no navegador: o servidor registra o passo como não executado.' : 'Roda só neste navegador, com o admin aberto.'}>{NOT_ON_SERVER}</SampleBadge>}
                          </span>
                          {/* Assunto já é filtro (chips acima): aqui só o funil, como texto, para a linha não virar uma pilha de selos. */}
                          <span className="text-xs text-muted" title="Funil a que a automação pertence">{a.pipeline === 'Todas' ? 'Todos os funis' : a.pipeline}</span>
                        </div>
                      </td>
                      <td className="cell-block" data-label="Quando → Então">
                        <div className="flow-line"><span>{a.trigger}</span><ArrowRight size={13} className="text-muted" /><span>{a.action}</span></div>
                        <div className="text-xs text-muted">{a.detail}</div>
                      </td>
                      <td className="text-muted" data-label="Última execução">{when(a.lastRun)}</td>
                      <td data-label="Execuções">{a.runs > 0 ? a.runs : '—'}</td>
                      <td data-label="Ativa" title={stepOnServer(a) ? 'Liga e desliga o passo no servidor' : 'Roda só neste navegador, com o admin aberto'} onClick={(e) => e.stopPropagation()}><Switch checked={a.active} onChange={(v) => toggle(a, v)} label={`Ativar ${a.name}`} /></td>
                    </tr>
                  ))}
                  {filtered.length === 0 && <tr><td colSpan={5}><EmptyState title="Nenhuma automação aqui">Ajuste os filtros ou crie uma nova.</EmptyState></td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'templates' && <TemplatesTab onEdit={setTemplateId} />}

      {tab === 'catalog' && (
        <div className="catalog">
          {CATEGORIES.map((c) => (
            <section key={c} className="panel-card">
              <h2 className="section-title">{c}</h2>
              <div className="catalog-cols">
                <div>
                  <div className="catalog-head">Quando (eventos)</div>
                  <ul className="catalog-list">
                    {EVENTS.filter((e) => e.category === c).map((e) => (
                      <li key={e.id}><strong>{e.label}</strong><span className="text-xs text-muted">{e.detail}</span><code className="mono text-muted">{e.id}</code></li>
                    ))}
                    {EVENTS.every((e) => e.category !== c) && <li className="text-xs text-muted">Sem eventos próprios.</li>}
                  </ul>
                </div>
                <div>
                  <div className="catalog-head">Então (ações)</div>
                  <ul className="catalog-list">
                    {ACTIONS.filter((a) => a.category === c).map((a) => (
                      <li key={a.id}><strong>{a.label}</strong><span className="text-xs text-muted">{a.detail}</span><code className="mono text-muted">{a.id}</code></li>
                    ))}
                    {ACTIONS.every((a) => a.category !== c) && <li className="text-xs text-muted">Sem ações próprias.</li>}
                  </ul>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'runs' && onServer && <ServerRuns runs={serverState.runs} />}

      {tab === 'runs' && !onServer && (
        <div className="table-card">
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <thead><tr><th>Quando</th><th>Automação</th><th>Evento</th><th>Resultado</th><th>Detalhe</th></tr></thead>
              <tbody>
                {runs.length === 0 && <tr><td colSpan={5}><EmptyState title="Nenhuma execução nesta aba">As automações só rodam neste navegador, com o admin aberto, e o registro some ao recarregar. O servidor não guarda histórico de execuções.</EmptyState></td></tr>}
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="text-muted" data-label="Quando">{when(r.at)}</td>
                    <td data-label="Automação">{r.automation}</td>
                    <td data-label="Evento"><code className="mono">{r.event}</code></td>
                    <td data-label="Resultado"><StatusBadge tone={r.result === 'OK' ? 'success' : r.result === 'SCHEDULED' ? 'info' : 'danger'}>{r.result === 'OK' ? 'Executada' : r.result === 'SCHEDULED' ? 'Agendada' : 'Falhou'}</StatusBadge></td>
                    <td className="text-muted" data-label="Detalhe">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <AutomationPanel
          key={editing === 'new' ? 'new' : editing.id}
          automation={editing === 'new' ? null : editing}
          pipelineNames={pipelines.filter((p) => !p.archivedAt).map((p) => p.name)}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={remove}
          onOpenPipeline={(id) => navigate(`/oportunidades/pipelines/${id}`)}
        />
      )}
    </Page>
  );
}

/* ------------------------------ templates ------------------------------ */

/** Execuções gravadas pelo servidor (AutomationJob): cada ação de cada passo, com tentativa e erro. */
function ServerRuns({ runs }: { runs: AutomationRun[] }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = status ? runs.filter((r) => r.status === status) : runs;
  const reload = () => { setBusy(true); refreshRuns().catch((e: Error) => setError(e.message)).finally(() => setBusy(false)); };
  const retry = (id: string) => { setError(''); retryRun(id).catch((e: Error) => setError(e.message)); };
  return (
    <>
      <div className="toolbar">
        <CustomSelect className="select select-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrar por resultado">
          <option value="">Todos os resultados</option>
          {Object.entries(RUN_STATUS).map(([id, m]) => <option key={id} value={id}>{m.label}</option>)}
        </CustomSelect>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={reload}><RefreshCw size={12} /> Atualizar</button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table data-table-cards">
            <thead><tr><th>Quando</th><th>Passo</th><th>Para quem</th><th>Ação</th><th>Resultado</th><th style={{ width: 48 }} /></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={6}><EmptyState title="Nenhuma execução ainda">Os passos de funil aparecem aqui quando um lead é criado ou uma oportunidade entra numa etapa com passo configurado.</EmptyState></td></tr>}
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="text-muted" data-label="Quando">{when(r.doneAt ?? r.runAt)}</td>
                  <td data-label="Passo"><div className="cell-stack"><span>{r.stepName}</span><span className="text-xs text-muted">{r.pipelineName}</span></div></td>
                  <td data-label="Para quem">{r.entityName || r.entityId}</td>
                  <td data-label="Ação"><div className="cell-stack"><span>{r.action}</span>{r.detail && <span className="text-xs text-muted">{r.detail}</span>}</div></td>
                  <td data-label="Resultado">
                    <div className="cell-stack">
                      <StatusBadge tone={RUN_STATUS[r.status].tone} title={r.attempts > 1 ? `${r.attempts} tentativas` : undefined}>{RUN_STATUS[r.status].label}</StatusBadge>
                      {(r.lastError || r.result) && <span className={`text-xs ${r.lastError ? 'text-danger' : 'text-muted'}`}>{r.lastError || r.result}</span>}
                    </div>
                  </td>
                  <td data-label="">{r.status === 'FAILED' && <button type="button" className="icon-btn bare" title="Tentar de novo" aria-label="Tentar de novo" onClick={() => retry(r.id)}><RotateCcw size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function TemplatesTab({ onEdit }: { onEdit: (id: string) => void }) {
  const [templates, setTemplates] = useStore(templatesStore);
  const [pipelines] = useStore(pipelinesStore);
  const [creating, setCreating] = useState(false);
  const usedBy = (id: string) => pipelines.filter((p) => !p.archivedAt && (p.templateId === id || p.postSaleTemplateId === id)).length;

  const duplicate = (t: LifecycleTemplate) => setTemplates((prev) => [...prev, {
    ...t, id: newId('tpl'), name: `${t.name} (cópia)`, builtIn: false, version: 1,
    steps: t.steps.map((s) => ({ ...s, id: newId('tplstep'), actions: s.actions.map((a) => ({ ...a, id: newId('sa') })) })),
  }]);

  return (
    <>
      <div className="pane-head">
        <p className="section-sub" style={{ margin: 0 }}>Receitas prontas de ciclo de vida: etapas, requisitos e passos. Ao criar uma pipeline, o template é <strong>copiado</strong>; editar a cópia não muda o template, e editar o template não muda as pipelines que já saíram dele.</p>
        <button type="button" className="btn btn-solid" onClick={() => setCreating(true)}><Plus size={14} /> Novo template</button>
      </div>
      <div className="template-grid">
        {templates.map((t) => (
          <article key={t.id} className="template-card static">
            <div className="template-info">
              <div className="tag-row"><LabelBadge tone={t.kind === 'SALE' ? 'info' : 'accent'}>{t.kind === 'SALE' ? 'Venda' : 'Pós-venda'}</LabelBadge>{t.builtIn && <LabelBadge>Pronto</LabelBadge>}<LabelBadge>v{t.version}</LabelBadge></div>
              <h3 className="template-name">{t.name}</h3>
              <p className="text-sm text-muted" style={{ margin: 0 }}>{t.description}</p>
              <p className="text-xs text-muted" style={{ margin: 0 }}>{t.steps.length} passos{t.stages.length > 0 && ` · ${t.stages.length} etapas · ${t.requirements.length} requisitos`} · usado por {usedBy(t.id)} {usedBy(t.id) === 1 ? 'pipeline' : 'pipelines'}</p>
              <div className="row-actions" style={{ justifyContent: 'flex-start', marginTop: '6px' }}>
                <button type="button" className="btn btn-sm" onClick={() => onEdit(t.id)}>Editar passos</button>
                <button type="button" className="btn btn-sm" onClick={() => duplicate(t)}><Copy size={12} /> Duplicar</button>
                {!t.builtIn && usedBy(t.id) === 0 && <button type="button" className="icon-btn bare" onClick={() => setTemplates((prev) => prev.filter((x) => x.id !== t.id))} aria-label={`Excluir ${t.name}`}><Trash2 size={14} /></button>}
              </div>
            </div>
          </article>
        ))}
      </div>
      {creating && <NewTemplatePanel onClose={() => setCreating(false)} onCreate={(t) => { setTemplates((prev) => [...prev, t]); setCreating(false); onEdit(t.id); }} />}
    </>
  );
}

function NewTemplatePanel({ onClose, onCreate }: { onClose: () => void; onCreate: (t: LifecycleTemplate) => void }) {
  const [templates] = useStore(templatesStore);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [copyFrom, setCopyFrom] = useState('');

  const create = () => {
    const base = templates.find((t) => t.id === copyFrom);
    onCreate({
      id: newId('tpl'), name: name.trim(), description: description.trim(), kind: base?.kind ?? 'SALE', builtIn: false, version: 1,
      stages: base?.stages ?? [{ name: 'Novos', kind: 'LEAD', color: '#94a3b8' }, { name: 'Qualificação', kind: 'OPEN', color: '#f59e0b' }, { name: 'Ganho', kind: 'WON', color: '#10b981' }, { name: 'Perdido', kind: 'LOST', color: '#ef4444' }],
      requirements: base?.requirements ?? [],
      steps: (base?.steps ?? []).map((s) => ({ ...s, id: newId('tplstep'), actions: s.actions.map((a) => ({ ...a, id: newId('sa') })) })),
    });
  };

  return (
    <SidePanel
      title="Novo template"
      subtitle="Comece do zero ou de uma cópia de um template pronto."
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={!name.trim()} onClick={create}>Criar e editar</button></>}
    >
      <div className="form-stack">
        <Field label="Nome"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Descrição"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Copiar de" hint="Copiar traz etapas, requisitos e passos. Em branco começa só com as etapas básicas.">
          <CustomSelect className="select" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}><option value="">Em branco</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</CustomSelect>
        </Field>
      </div>
    </SidePanel>
  );
}

/** Edita os passos de um template. As mudanças só valem ao salvar, e cada salvamento sobe a versão. */
function TemplateEditor({ template, onBack }: { template: LifecycleTemplate; onBack: () => void }) {
  const [, setTemplates] = useStore(templatesStore);
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description);
  // O template guarda o nome da etapa; o editor usa o campo stageId, que aqui carrega esse nome
  const [steps, setSteps] = useState<Step[]>(() => template.steps.map((ts) => ({ ...ts, stageId: ts.stageName })));
  const [dirty, setDirty] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);

  const change = (next: Step[]) => { setSteps(next); setDirty(true); };
  const save = () => {
    setTemplates((prev) => prev.map((t) => (t.id === template.id
      ? { ...t, name: name.trim() || t.name, description, version: dirty ? t.version + 1 : t.version, steps: steps.map(({ stageId, ...rest }) => ({ ...rest, stageName: stageId })) }
      : t)));
    setDirty(false);
  };
  const leave = () => { if (dirty) { setLeaveDialogOpen(true); return; } onBack(); };

  return (
    <Page>
      <div className="page-header" style={{ paddingBottom: '8px' }}>
        <div className="page-header-main">
          <div>
            <button type="button" className="page-back" onClick={leave}><ArrowLeft size={14} /> Templates</button>
            <input className="input title-input" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} aria-label="Nome do template" />
            <div className="tag-row" style={{ marginTop: '8px' }}><LabelBadge tone={template.kind === 'SALE' ? 'info' : 'accent'}>{template.kind === 'SALE' ? 'Venda' : 'Pós-venda'}</LabelBadge><LabelBadge>versão {template.version}</LabelBadge>{dirty && <StatusBadge tone="warning">Alterações não salvas</StatusBadge>}</div>
          </div>
        </div>
        <div className="page-actions"><button type="button" className="btn btn-solid" disabled={!dirty} onClick={save}>Salvar nova versão</button></div>
      </div>
      <SampleBanner>Editar um template não muda as pipelines que já saíram dele: elas têm a própria cópia. Para atualizar uma pipeline, use "Comparar com o template" na aba Ciclo de vida dela.</SampleBanner>
      <div className="form-stack" style={{ maxWidth: '760px', marginBottom: '20px' }}>
        <Field label="Descrição"><textarea className="textarea" value={description} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} /></Field>
      </div>
      <StepsEditor steps={steps} onChange={change} stageOptions={template.stages.map((s) => ({ value: s.name, label: s.name }))} phases={template.kind === 'SALE' ? ['sale'] : ['post-sale']} />
      {leaveDialogOpen && <PopupDialog
        eyebrow="TEMPLATE DE AUTOMAÇÃO"
        tone="warning"
        title="Descartar alterações?"
        description="As mudanças ainda não salvas neste template serão perdidas."
        onClose={() => setLeaveDialogOpen(false)}
        footer={<><button type="button" className="btn" onClick={() => setLeaveDialogOpen(false)}>Continuar editando</button><button type="button" className="btn btn-danger" onClick={() => { setLeaveDialogOpen(false); onBack(); }}>Descartar e sair</button></>}
      />}
    </Page>
  );
}

/* ------------------------------ automação solta ------------------------------ */

type PanelProps = { automation: Row | null; pipelineNames: string[]; onClose: () => void; onSave: (a: AutomationRow) => void; onDelete: (id: string) => void; onOpenPipeline: (id: string) => void };

function AutomationPanel({ automation, pipelineNames, onClose, onSave, onDelete, onOpenPipeline }: PanelProps) {
  const managed = automation?.origin === 'MANAGED';
  const [name, setName] = useState(automation?.name ?? '');
  const [triggerId, setTriggerId] = useState(automation?.triggerId ?? EVENTS[0].id);
  const [actionId, setActionId] = useState(automation?.actionId || ACTIONS[0].id);
  const [pipeline, setPipeline] = useState(automation?.pipeline ?? 'Todas');
  const [detail, setDetail] = useState(automation?.detail ?? '');

  const trigger = EVENTS.find((e) => e.id === triggerId);
  const valid = name.trim() !== '' && !managed;

  const submit = () => {
    if (!valid || !trigger) return;
    onSave({
      id: automation?.id ?? newId('au'), name: name.trim(), category: trigger.category, trigger: trigger.label, action: actionLabel(actionId),
      triggerId, actionId, detail: detail.trim() || actionLabel(actionId), pipeline, origin: 'MANUAL', active: automation?.active ?? true,
      lastRun: automation?.lastRun, runs: automation?.runs ?? 0,
    });
  };

  const byCategory = (items: typeof EVENTS) => CATEGORIES.map((c) => ({ c, items: items.filter((i) => i.category === c) })).filter((g) => g.items.length > 0);

  return (
    <SidePanel
      title={automation ? automation.name : 'Nova automação'}
      subtitle={managed ? automation?.managedBy : 'Escolha o evento, a ação e onde ela vale.'}
      onClose={onClose}
      footer={
        <>
          {automation && !managed && <button type="button" className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={() => onDelete(automation.id)}><Trash2 size={14} /> Excluir</button>}
          <button type="button" className="btn" onClick={onClose}>{managed ? 'Fechar' : 'Cancelar'}</button>
          {managed && automation?.stepOf && <button type="button" className="btn btn-solid" onClick={() => onOpenPipeline(automation.stepOf!.pipelineId)}>Editar na pipeline</button>}
          {!managed && <button type="button" className="btn btn-solid" disabled={!valid} onClick={submit}>Salvar</button>}
        </>
      }
    >
      {managed ? (
        <div className="form-stack">
          <div className="task-callout" role="note">
            <Link2 size={16} />
            <div>
              <strong>Automação gerenciada.</strong>
              <div className="text-xs">Foi criada por "{automation?.managedBy}". {automation?.stepOf ? 'É um passo do ciclo de vida da pipeline: edite na aba Ciclo de vida dela. Aqui dá só para pausar.' : 'Para mudar ou apagar, altere a fonte ou o campo marcado como tarefa em Configurações das pipelines. Aqui dá só para pausar.'}</div>
            </div>
          </div>
          <dl className="detail-list">
            <dt>Quando</dt><dd>{automation?.trigger}</dd>
            <dt>Então</dt><dd>{automation?.detail}</dd>
            <dt>Pipeline</dt><dd>{automation?.pipeline}</dd>
            <dt>Execuções (nesta aba)</dt><dd>{automation?.runs ? `${automation.runs} · última em ${when(automation.lastRun)}` : 'Nenhuma ainda'}</dd>
          </dl>
        </div>
      ) : (
        <div className="form-stack">
          <Field label="Nome"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
          <Field label="Quando isto acontecer" hint={trigger?.detail}>
            <CustomSelect className="select" value={triggerId} onChange={(e) => setTriggerId(e.target.value)}>
              {byCategory(EVENTS).map((g) => <optgroup key={g.c} label={g.c}>{g.items.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</optgroup>)}
            </CustomSelect>
          </Field>
          <Field label="Onde vale">
            <CustomSelect className="select" value={pipeline} onChange={(e) => setPipeline(e.target.value)}>
              <option>Todas</option>
              {pipelineNames.map((n) => <option key={n}>{n}</option>)}
            </CustomSelect>
          </Field>
          <Field label="Então faça" hint={ACTIONS.find((a) => a.id === actionId)?.detail}>
            <CustomSelect className="select" value={actionId} onChange={(e) => setActionId(e.target.value)}>
              {byCategory(ACTIONS).map((g) => <optgroup key={g.c} label={g.c}>{g.items.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</optgroup>)}
            </CustomSelect>
          </Field>
          {actionId === 'email.enviar' ? (
            <Field label="Modelo de e-mail">
              <CustomSelect className="select" value={detail} onChange={(e) => setDetail(e.target.value)}>
                <option value="">Escolha um modelo…</option>
                {TEMPLATE_NAMES.map((t) => <option key={t} value={`Modelo: ${t}`}>{t}</option>)}
              </CustomSelect>
            </Field>
          ) : (
            <Field label="Detalhe" hint="Ex.: tag, pessoa a notificar, etapa de destino."><input className="input" value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>
          )}
        </div>
      )}
    </SidePanel>
  );
}

import { Suspense, lazy, useMemo, useState } from 'react';
import { GitBranch, Plus, RefreshCw, RotateCcw, Settings } from 'lucide-react';
import type { Pipeline, Step } from '../../../shared/domain';
import { useShell } from '../../../shared/lib/shell';
import { newId, useStore } from '../../../shared/lib/store';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import {
  RULE_RECIPES,
  RuleRow,
  formatActionParts,
  triggerTitle,
} from '../../workflow/components/StepsEditor';
import { useEmail } from '../lib/emailApi';
import { RUN_STATUS, classifyStepExecution, refreshRuns, retryRun, useAutomationServerBoot } from '../lib/automationsApi';
import type { AutomationRun } from '../lib/automationsApi';
import { CustomSelect, EmptyState, Page, PageHeader, SearchBox, SidePanel, StatCard, Tabs } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { StatusBadge } from '../../../shared/components/badges';
import './automations.css';

// Abas secundárias sob demanda: abrir Regras não baixa Funis visuais, E-mails/HubSpot nem Webhooks.
const FunnelWorkflowGallery = lazy(() => import('../../workflow/components/FunnelWorkflowGallery'));
const EmailFlowsTab = lazy(() => import('../components/EmailFlows').then((m) => ({ default: m.EmailFlowsTab })));
const HubspotPanel = lazy(() => import('../components/HubspotPanel').then((m) => ({ default: m.HubspotPanel })));
const WebhooksTab = lazy(() => import('../../settings/components/WebhooksTab').then((m) => ({ default: m.WebhooksTab })));

type Tab = 'automations' | 'workflows' | 'emails' | 'webhooks' | 'runs';
type ExecFilter = '' | 'server' | 'partial' | 'browser';

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

type RuleEntry = {
  pipeline: Pipeline;
  step: Step;
  index: number;
  execMode: 'server' | 'browser' | 'unknown';
  execPartial: boolean;
};

export default function Automations({ initialTab = 'automations' }: { initialTab?: Tab }) {
  const { navigate } = useShell();
  const [pipelines, setPipelines] = useStore(pipelinesStore);
  const [tab, setTab] = useState<Tab>(initialTab);
  const email = useEmail();
  const serverState = useAutomationServerBoot();

  const onServer = serverState.mode === 'api' && !!serverState.status?.funnel;
  const serverStatus = serverState.status ?? null;
  const activePipelines = useMemo(() => pipelines.filter((p) => !p.archivedAt), [pipelines]);

  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('all');
  const [execFilter, setExecFilter] = useState<ExecFilter>('');
  const [search, setSearch] = useState('');
  const [recipesOpen, setRecipesOpen] = useState(false);

  const effectivePipelineId =
    selectedPipelineId === 'all' || activePipelines.some((p) => p.id === selectedPipelineId)
      ? selectedPipelineId
      : 'all';
  const pickedPipeline = effectivePipelineId !== 'all' ? activePipelines.find((p) => p.id === effectivePipelineId) : undefined;

  const allEntries = useMemo<RuleEntry[]>(() => {
    const out: RuleEntry[] = [];
    for (const p of activePipelines) {
      p.steps.forEach((step, index) => {
        const exec = classifyStepExecution(step, serverStatus);
        out.push({ pipeline: p, step, index, execMode: exec.mode, execPartial: Boolean(exec.partial) });
      });
    }
    return out;
  }, [activePipelines, serverStatus]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (effectivePipelineId !== 'all' && entry.pipeline.id !== effectivePipelineId) return false;
      if (execFilter === 'server' && entry.execMode !== 'server') return false;
      if (execFilter === 'partial' && !entry.execPartial) return false;
      if (execFilter === 'browser' && (entry.execMode !== 'browser' || entry.execPartial)) return false;
      if (!q) return true;
      const hay = [
        entry.step.name,
        entry.pipeline.name,
        triggerTitle(entry.step.triggerId),
        ...entry.step.actions.map((a) => {
          const parts = formatActionParts(a, activePipelines, email.templates);
          return `${parts.verb} ${parts.main} ${parts.pill ?? ''}`;
        }),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allEntries, effectivePipelineId, execFilter, search, activePipelines, email.templates]);

  const totalRules = allEntries.length;
  const activeServerRules = allEntries.filter((e) => e.step.enabled && e.execMode === 'server').length;
  const funnelsWithRules = useMemo(() => activePipelines.filter((p) => p.steps.length > 0).length, [activePipelines]);
  const activeEmailCount = email.mode === 'api' ? email.flows.filter((f) => f.active).length : undefined;

  const updatePipelineSteps = (pipelineId: string, fn: (steps: Step[]) => Step[]) => {
    setPipelines((prev) => prev.map((p) => (p.id === pipelineId ? { ...p, steps: fn(p.steps) } : p)));
  };

  const openBlankRule = (targetPipelineId?: string) => {
    const pid = targetPipelineId ?? pickedPipeline?.id ?? activePipelines[0]?.id ?? '';
    if (!pid) return;
    navigate(`/automacoes/regras/${pid}/nova`);
  };

  const openRecipe = (recipeIndex: number) => {
    const recipe = RULE_RECIPES[recipeIndex];
    const pid = pickedPipeline?.id ?? activePipelines[0]?.id ?? '';
    if (!recipe || !pid) return;
    setRecipesOpen(false);
    navigate(`/automacoes/regras/${pid}/receita-${recipe.id}`);
  };

  const targetRecipeFunnelName = pickedPipeline?.name ?? activePipelines[0]?.name ?? 'seu funil';

  return (
    <Page>
      <PageHeader
        title="Automações"
        subtitle="Regras executadas automaticamente quando um lead entra ou um negócio avança."
        actions={
          tab === 'automations' && activePipelines.length > 0 ? (
            <>
              <button type="button" className="btn" onClick={() => setRecipesOpen(true)}>
                Usar receita
              </button>
              <button type="button" className="btn btn-solid" onClick={() => openBlankRule()}>
                <Plus size={14} /> Nova regra
              </button>
            </>
          ) : undefined
        }
      />

      <Tabs
        tabs={[
          { id: 'automations' as Tab, label: 'Regras', count: totalRules },
          { id: 'workflows' as Tab, label: 'Funis visuais', count: activePipelines.length },
          { id: 'emails' as Tab, label: 'E-mails e HubSpot', count: activeEmailCount },
          { id: 'webhooks' as Tab, label: 'Webhooks' },
          { id: 'runs' as Tab, label: 'Histórico', count: onServer ? serverState.runs.length : undefined },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'automations' && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard
              label="Regras ativas no servidor"
              value={onServer ? activeServerRules : 'Desligado'}
              tone={onServer ? 'success' : 'warning'}
              hint={onServer ? 'Executadas em segundo plano a cada 15s' : 'Conecte a API para rodar com o admin fechado'}
            />
            <StatCard
              label="Funis configurados"
              value={`${funnelsWithRules} de ${activePipelines.length}`}
              hint={`${totalRules} ${totalRules === 1 ? 'regra no total' : 'regras no total'}`}
            />
            <StatCard
              label="Execuções recentes"
              value={onServer ? serverState.runs.length : 0}
              hint="Ações disparadas pelo servidor"
            />
          </div>

          {activePipelines.length === 0 ? (
            <EmptyState
              title="Nenhum funil ativo"
              action={
                <button type="button" className="btn btn-solid" onClick={() => navigate('/oportunidades/pipelines/nova')}>
                  Criar primeiro funil
                </button>
              }
            >
              Crie um funil para configurar regras automáticas de venda e pós-venda.
            </EmptyState>
          ) : (
            <>
              <div className="toolbar">
                <SearchBox value={search} onChange={setSearch} placeholder="Buscar regra, funil, gatilho ou ação…" />
                <CustomSelect
                  className="select select-sm"
                  value={effectivePipelineId}
                  onChange={(e) => setSelectedPipelineId(e.target.value)}
                  aria-label="Filtrar por funil"
                >
                  <option value="all">Todos os funis ({totalRules})</option>
                  {activePipelines.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.steps.length})
                    </option>
                  ))}
                </CustomSelect>
                <CustomSelect
                  className="select select-sm"
                  value={execFilter}
                  onChange={(e) => setExecFilter(e.target.value as ExecFilter)}
                  aria-label="Filtrar por execução"
                >
                  <option value="">Todas as execuções</option>
                  <option value="server">No servidor</option>
                  <option value="partial">Roda parcialmente</option>
                  <option value="browser">Só no navegador</option>
                </CustomSelect>
                {pickedPipeline && (
                  <span className="toolbar-end row-actions">
                    <button type="button" className="btn btn-sm" onClick={() => navigate(`/automacoes/workflow/${pickedPipeline.id}`)}>
                      <GitBranch size={13} /> Funil visual
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => navigate(`/oportunidades/pipelines/${pickedPipeline.id}`)}>
                      <Settings size={13} /> Configurar funil
                    </button>
                  </span>
                )}
              </div>

              {filteredEntries.length > 0 ? (
                <div className="table-card">
                  <div className="table-scroll">
                    <table className="data-table data-table-cards auto-rules-table">
                      <thead>
                        <tr>
                          <th>Regra</th>
                          <th>Quando</th>
                          <th>Então faz</th>
                          <th>Execução</th>
                          <th style={{ width: effectivePipelineId === 'all' ? '132px' : '168px' }} />
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEntries.map(({ pipeline, step, index }) => {
                          const stageName = pipeline.stages.find((s) => s.id === step.stageId)?.name;
                          const canMove = effectivePipelineId !== 'all';
                          return (
                            <RuleRow
                              key={`${pipeline.id}:${step.id}`}
                              step={step}
                              pipelineName={effectivePipelineId === 'all' ? pipeline.name : undefined}
                              stageName={stageName}
                              customFields={pipeline.customFields}
                              pipelines={activePipelines}
                              emailTemplates={email.templates}
                              serverStatus={serverStatus}
                              onToggle={(enabled) =>
                                updatePipelineSteps(pipeline.id, (steps) => steps.map((s) => (s.id === step.id ? { ...s, enabled } : s)))
                              }
                              onEdit={() => navigate(`/automacoes/regras/${pipeline.id}/${step.id}`)}
                              onDuplicate={() =>
                                updatePipelineSteps(pipeline.id, (steps) => [
                                  ...steps,
                                  {
                                    ...step,
                                    id: newId('step'),
                                    key: newId('key'),
                                    name: `${step.name} (cópia)`,
                                    actions: step.actions.map((a) => ({ ...a, id: newId('sa') })),
                                  },
                                ])
                              }
                              onDelete={() =>
                                updatePipelineSteps(pipeline.id, (steps) => steps.filter((s) => s.id !== step.id))
                              }
                              onMoveUp={
                                canMove && index > 0
                                  ? () =>
                                      updatePipelineSteps(pipeline.id, (steps) => {
                                        const next = [...steps];
                                        [next[index - 1], next[index]] = [next[index], next[index - 1]];
                                        return next;
                                      })
                                  : undefined
                              }
                              onMoveDown={
                                canMove && index < pipeline.steps.length - 1
                                  ? () =>
                                      updatePipelineSteps(pipeline.id, (steps) => {
                                        const next = [...steps];
                                        [next[index + 1], next[index]] = [next[index], next[index + 1]];
                                        return next;
                                      })
                                  : undefined
                              }
                            />
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : search || execFilter ? (
                <EmptyState
                  title="Nenhuma regra corresponde ao filtro"
                  action={
                    <button type="button" className="btn" onClick={() => { setSearch(''); setExecFilter(''); }}>
                      Limpar filtros
                    </button>
                  }
                >
                  Ajuste a busca ou crie uma nova regra.
                </EmptyState>
              ) : (
                <EmptyState
                  title={`Nenhuma regra em ${targetRecipeFunnelName}`}
                  action={
                    <div className="row-actions">
                      <button type="button" className="btn btn-solid" onClick={() => openBlankRule()}>
                        <Plus size={14} /> Nova regra
                      </button>
                      <button type="button" className="btn" onClick={() => setRecipesOpen(true)}>
                        Escolher receita pronta
                      </button>
                    </div>
                  }
                >
                  Crie uma regra do zero ou comece por uma receita pronta do servidor.
                </EmptyState>
              )}
            </>
          )}
        </>
      )}

      {tab === 'workflows' && (
        <Suspense fallback={<LoadingState items={['os funis visuais']} compact />}>
          <FunnelWorkflowGallery />
        </Suspense>
      )}

      {tab === 'emails' && (
        <Suspense fallback={<LoadingState items={['os fluxos de e-mail e HubSpot']} compact />}>
          <HubspotPanel />
          <h2 className="section-title">Fluxos disparados pelo Kalidash</h2>
          <EmailFlowsTab onEditTemplates={() => navigate('/emails')} />
        </Suspense>
      )}

      {tab === 'webhooks' && (
        <Suspense fallback={<LoadingState items={['os webhooks']} compact />}>
          <WebhooksTab />
        </Suspense>
      )}

      {tab === 'runs' && <ServerRuns runs={serverState.runs} onServer={onServer} />}

      {recipesOpen && (
        <SidePanel
          title="Receitas prontas"
          subtitle={`Aplicar em ${targetRecipeFunnelName}. Abre no construtor para você revisar antes de salvar.`}
          onClose={() => setRecipesOpen(false)}
          footer={
            <button type="button" className="btn" onClick={() => setRecipesOpen(false)}>
              Fechar
            </button>
          }
        >
          <ul className="auto-recipe-list">
            {RULE_RECIPES.map((r, idx) => (
              <li key={r.id} className="auto-recipe-item">
                <div className="auto-recipe-lead">
                  {r.icon}
                  <div className="auto-recipe-copy">
                    <strong>{r.title}</strong>
                    <span>{r.desc}</span>
                    <span className="auto-recipe-flow">{r.flowSummary}</span>
                  </div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => openRecipe(idx)}>
                  Usar
                </button>
              </li>
            ))}
          </ul>
        </SidePanel>
      )}
    </Page>
  );
}

/** Execuções gravadas pelo servidor (AutomationJob): cada ação de cada passo, com tentativa e erro. */
function ServerRuns({ runs, onServer }: { runs: AutomationRun[]; onServer: boolean }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = status ? runs.filter((r) => r.status === status) : runs;
  const reload = () => {
    setBusy(true);
    refreshRuns().catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
  };
  const retry = (id: string) => {
    setError('');
    retryRun(id).catch((e: Error) => setError(e.message));
  };

  if (!onServer) {
    return (
      <EmptyState title="Histórico indisponível">
        O histórico de execuções aparece quando a API estiver conectada.
      </EmptyState>
    );
  }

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
            <thead><tr><th>Quando</th><th>Regra</th><th>Para quem</th><th>Ação</th><th>Resultado</th><th style={{ width: 48 }} /></tr></thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState title="Nenhuma execução ainda">
                      As execuções aparecem aqui automaticamente assim que um lead entra ou muda de etapa com uma regra ativa.
                    </EmptyState>
                  </td>
                </tr>
              )}
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="text-muted" data-label="Quando">{when(r.doneAt ?? r.runAt)}</td>
                  <td data-label="Regra"><div className="cell-stack"><span>{r.stepName}</span><span className="text-xs text-muted">{r.pipelineName}</span></div></td>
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

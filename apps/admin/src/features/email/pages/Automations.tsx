import { Suspense, lazy, useMemo, useState } from 'react';
import { GitBranch, Plus, RefreshCw, RotateCcw, Settings, X } from 'lucide-react';
import type { Pipeline, Step } from '../../../shared/domain';
import { useShell } from '../../../shared/lib/shell';
import { newId, useStore } from '../../../shared/lib/store';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import {
  RULE_RECIPES,
  triggerTitle,
} from '../../workflow/components/StepsEditor';
import RuleCard from '../../workflow/components/RuleCard';
import RuleSentence, { useRuleText } from '../../workflow/components/RuleSentence';
import { ruleTextPlain } from '../../workflow/lib/ruleSentence';
import { useEmailBoot } from '../lib/emailApi';
import { RUN_STATUS, classifyStepExecution, refreshRuns, retryRun, useAutomationServerBoot } from '../lib/automationsApi';
import type { AutomationRun } from '../lib/automationsApi';
import { CustomSelect, EmptyState, Page, PageHeader, SearchBox, SidePanel, Tabs } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { StatusBadge } from '../../../shared/components/badges';
import './automations.css';

// Abas secundárias sob demanda: abrir Regras não baixa Funis visuais, E-mails/HubSpot nem Webhooks.
const FunnelWorkflowGallery = lazy(() => import('../../workflow/components/FunnelWorkflowGallery'));
const EmailFlowsTab = lazy(() => import('../components/EmailFlows').then((m) => ({ default: m.EmailFlowsTab })));
const HubspotPanel = lazy(() => import('../components/HubspotPanel').then((m) => ({ default: m.HubspotPanel })));
const WebhooksTab = lazy(() => import('../../settings/components/WebhooksTab').then((m) => ({ default: m.WebhooksTab })));

type Tab = 'automations' | 'workflows' | 'emails' | 'webhooks' | 'runs';

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

type RuleRef = { pipelineId: string; stepId: string; name: string };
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
  const email = useEmailBoot();
  const ruleText = useRuleText();
  const [historyOf, setHistoryOf] = useState<RuleRef | null>(null);
  const serverState = useAutomationServerBoot();

  const onServer = serverState.mode === 'api' && !!serverState.status?.funnel;
  const serverStatus = serverState.status ?? null;
  const activePipelines = useMemo(() => pipelines.filter((p) => !p.archivedAt), [pipelines]);

  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('all');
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
      if (!q) return true;
      const hay = [
        entry.step.name,
        entry.pipeline.name,
        triggerTitle(entry.step.triggerId),
        ruleTextPlain(ruleText(entry.step, entry.pipeline)),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allEntries, effectivePipelineId, search, ruleText]);

  const lastRunOf = useMemo(() => {
    const out = new Map<string, AutomationRun>();
    const at = (r: AutomationRun) => r.doneAt ?? r.runAt;
    for (const r of serverState.runs) {
      const key = `${r.pipelineId}:${r.stepId}`;
      const cur = out.get(key);
      if (r.doneAt && (!cur || at(r) > at(cur))) out.set(key, r);
    }
    return out;
  }, [serverState.runs]);

  const totalRules = allEntries.length;
  // Modelos prontos, só os que este servidor sabe rodar.
  const models = useMemo(() => {
    const events = serverState.status?.serverEvents;
    return RULE_RECIPES.map((recipe) => ({ recipe, step: recipe.build() })).filter((m) => !events?.length || events.includes(m.step.triggerId));
  }, [serverState.status]);
  const activeEmailCount = email.mode === 'api' ? email.flows.filter((f) => f.active).length : undefined;

  const updatePipelineSteps = (pipelineId: string, fn: (steps: Step[]) => Step[]) => {
    setPipelines((prev) => prev.map((p) => (p.id === pipelineId ? { ...p, steps: fn(p.steps) } : p)));
  };

  const openBlankRule = (targetPipelineId?: string) => {
    const pid = targetPipelineId ?? pickedPipeline?.id ?? activePipelines[0]?.id ?? '';
    if (!pid) return;
    navigate(`/automacoes/regras/${pid}/nova`);
  };

  const openRecipe = (recipeId: string) => {
    const pid = pickedPipeline?.id ?? activePipelines[0]?.id ?? '';
    if (!pid) return;
    setRecipesOpen(false);
    navigate(`/automacoes/regras/${pid}/receita-${recipeId}`);
  };

  const targetRecipeFunnelName = pickedPipeline?.name ?? activePipelines[0]?.name ?? 'seu funil';

  return (
    <Page>
      <PageHeader
        title="Automações"
        subtitle="O que o Kalidash faz sozinho quando algo acontece."
        actions={
          tab === 'automations' && activePipelines.length > 0 ? (
            <button type="button" className="btn btn-solid" onClick={() => setRecipesOpen(true)}>
              <Plus size={14} /> Nova regra
            </button>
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
        onChange={(t) => { setHistoryOf(null); setTab(t); }}
      />

      {tab === 'automations' && (
        <>
          {serverState.mode === 'off' && <p className="rule-note">Sem a API conectada, as regras só rodam com o painel aberto.</p>}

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
                <SearchBox value={search} onChange={setSearch} placeholder="Buscar regra…" />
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
                <ul className="rule-list">
                  {filteredEntries.map(({ pipeline, step, index }) => {
                    const canMove = effectivePipelineId !== 'all';
                    const swap = (to: number) => () =>
                      updatePipelineSteps(pipeline.id, (steps) => {
                        const next = [...steps];
                        [next[to], next[index]] = [next[index], next[to]];
                        return next;
                      });
                    return (
                      <RuleCard
                        key={`${pipeline.id}:${step.id}`}
                        step={step}
                        pipeline={pipeline}
                        showPipeline={effectivePipelineId === 'all'}
                        serverStatus={serverStatus}
                        lastRun={lastRunOf.get(`${pipeline.id}:${step.id}`)}
                        onToggle={(enabled) => updatePipelineSteps(pipeline.id, (steps) => steps.map((s) => (s.id === step.id ? { ...s, enabled } : s)))}
                        onEdit={() => navigate(`/automacoes/regras/${pipeline.id}/${step.id}`)}
                        onDuplicate={() =>
                          updatePipelineSteps(pipeline.id, (steps) => [
                            ...steps,
                            { ...step, id: newId('step'), key: newId('key'), name: `${step.name} (cópia)`, actions: step.actions.map((a) => ({ ...a, id: newId('sa') })) },
                          ])
                        }
                        onDelete={() => updatePipelineSteps(pipeline.id, (steps) => steps.filter((s) => s.id !== step.id))}
                        onHistory={() => { setHistoryOf({ pipelineId: pipeline.id, stepId: step.id, name: step.name || 'Regra sem nome' }); setTab('runs'); }}
                        onMoveUp={canMove && index > 0 ? swap(index - 1) : undefined}
                        onMoveDown={canMove && index < pipeline.steps.length - 1 ? swap(index + 1) : undefined}
                      />
                    );
                  })}
                </ul>
              ) : search ? (
                <EmptyState
                  title="Nenhuma regra corresponde ao filtro"
                  action={
                    <button type="button" className="btn" onClick={() => { setSearch(''); }}>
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
                    <button type="button" className="btn btn-solid" onClick={() => setRecipesOpen(true)}>
                      <Plus size={14} /> Nova regra
                    </button>
                  }
                >
                  Uma regra faz sozinha o que a equipe faria à mão. Comece por um modelo pronto.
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

      {tab === 'runs' && <ServerRuns runs={serverState.runs} onServer={onServer} rule={historyOf} onClearRule={() => setHistoryOf(null)} />}

      {recipesOpen && (
        <SidePanel title="Nova regra" subtitle="Escolha a mais parecida com o que você quer. Dá para mudar tudo antes de salvar." onClose={() => setRecipesOpen(false)}>
          <ul className="rule-models">
            <li><button type="button" className="rule-model is-blank" onClick={() => { setRecipesOpen(false); openBlankRule(); }}><Plus size={15} /> <strong>Começar do zero</strong></button></li>
            {models.map(({ recipe, step }) => (
              <li key={recipe.id}>
                <button type="button" className="rule-model" onClick={() => openRecipe(recipe.id)}>
                  <strong>{recipe.title}</strong>
                  <RuleSentence text={ruleText(step, undefined)} />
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
function ServerRuns({ runs, onServer, rule, onClearRule }: { runs: AutomationRun[]; onServer: boolean; rule: RuleRef | null; onClearRule: () => void }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = runs.filter((r) => (!status || r.status === status) && (!rule || (r.stepId === rule.stepId && r.pipelineId === rule.pipelineId)));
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
        {rule && <button type="button" className="btn btn-sm" onClick={onClearRule} title="Ver todas as regras">Só: {rule.name} <X size={12} /></button>}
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

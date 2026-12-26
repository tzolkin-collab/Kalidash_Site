import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Play, RefreshCw, RotateCcw, Save } from 'lucide-react';
import type { Pipeline, Step } from '../../../shared/domain';
import { newId, useStore } from '../../../shared/lib/store';
import { useShell } from '../../../shared/lib/shell';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { leadsStore } from '../../crm/mocks/leads';
import { companiesStore } from '../../crm/mocks/people';
import { useAllOpportunities } from '../../crm/lib/useAllOpportunities';
import { resolveStage } from '../../workflow/lib/stages';
import { useRuleText } from '../../workflow/components/RuleSentence';
import RuleForm, { cleanRule, ruleReady } from '../../workflow/components/RuleForm';
import { autoRuleName } from '../../workflow/lib/ruleSentence';
import {
  RUN_STATUS,
  dryRunAutomation,
  refreshRuns,
  retryRun,
  useAutomationServerBoot,
} from '../lib/automationsApi';
import {
  simulateStepLocal,
  type DryRunEntityContext,
  type DryRunResult,
} from '../lib/dryRunLocal';
import { CONDITION_OPS, RULE_RECIPES, formatConditionFieldLabel } from '../../workflow/components/StepsEditor';
import { CustomSelect, EmptyState, Field, Page, PageHeader, Switch, Tabs } from '../../../shared/components/ui';
import { LabelBadge, StatusBadge } from '../../../shared/components/badges';
import './automations.css';

type SideTab = 'test' | 'history';

const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

const makeBlankStep = (): Step => ({
  id: newId('step'),
  key: newId('key'),
  phase: 'sale',
  name: '',
  triggerId: 'lead.criado',
  actions: [{ id: newId('sa'), actionId: 'tarefa.criar', detail: '', delayDays: 0 }],
  enabled: true,
});

export default function AutomationRuleEditor({
  pipelineId: rawPipelineId,
  stepId: rawStepId,
}: {
  pipelineId?: string;
  stepId?: string;
}) {
  const { navigate } = useShell();
  const [pipelines, setPipelines] = useStore(pipelinesStore);
  const [leads] = useStore(leadsStore);
  const [companies] = useStore(companiesStore);
  const { all: opportunities } = useAllOpportunities();
  const ruleText = useRuleText();
  const serverState = useAutomationServerBoot();

  const onServer = serverState.mode === 'api' && !!serverState.status?.funnel;
  const serverStatus = serverState.status ?? null;
  const activePipelines = useMemo(() => pipelines.filter((p) => !p.archivedAt), [pipelines]);

  const resolved = useMemo<{
    pipeline: Pipeline | undefined;
    step: Step | null;
    isNew: boolean;
    notFound: boolean;
  }>(() => {
    const pipeline =
      (rawPipelineId ? activePipelines.find((p) => p.id === rawPipelineId) : undefined) ??
      activePipelines[0];
    if (!pipeline) return { pipeline: undefined, step: null, isNew: true, notFound: false };

    if (!rawStepId || rawStepId === 'nova') {
      return { pipeline, step: makeBlankStep(), isNew: true, notFound: false };
    }
    if (rawStepId.startsWith('receita-')) {
      const recipeId = rawStepId.slice('receita-'.length);
      const recipe = RULE_RECIPES.find((r) => r.id === recipeId);
      if (recipe) {
        const others = activePipelines.filter((p) => p.id !== pipeline.id);
        const preferredOther =
          others.find((p) => /p[oó]s|onboarding|entrega|cliente/i.test(p.name)) ?? others[0];
        return {
          pipeline,
          step: recipe.build({ otherPipelineId: preferredOther?.id }),
          isNew: true,
          notFound: false,
        };
      }
    }
    const existing = pipeline.steps.find((s) => s.id === rawStepId);
    if (existing) return { pipeline, step: existing, isNew: false, notFound: false };
    return { pipeline, step: null, isNew: false, notFound: true };
  }, [activePipelines, rawPipelineId, rawStepId]);

  const [draft, setDraft] = useState<{ pipelineId: string; step: Step } | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>('test');
  const [selectedEntityKey, setSelectedEntityKey] = useState<string>('');
  const [lastSim, setLastSim] = useState<{
    key: string;
    result: DryRunResult;
    source: 'server' | 'local';
    at: string;
    runNumber: number;
  } | null>(null);
  const [simFresh, setSimFresh] = useState(false);
  const sideRef = useRef<HTMLElement>(null);
  const freshTimerRef = useRef<number | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [runsBusy, setRunsBusy] = useState(false);
  const [runsError, setRunsError] = useState('');

  useEffect(() => () => {
    if (freshTimerRef.current !== null) window.clearTimeout(freshTimerRef.current);
  }, []);

  const activePipelineId = draft?.pipelineId ?? resolved.pipeline?.id ?? '';
  const currentPipeline = activePipelines.find((p) => p.id === activePipelineId) ?? activePipelines[0];
  const step = draft?.step ?? resolved.step;
  const isNew = resolved.isNew;

  // Opções de entidades reais para simular (leads ou oportunidades) + um exemplo seguro se o funil estiver vazio.
  const entityChoices = useMemo<DryRunEntityContext[]>(() => {
    const isLead = step ? step.triggerId.startsWith('lead.') : true;
    const list: DryRunEntityContext[] = [];
    if (isLead) {
      const pipelineLeads = leads.filter((l) => !l.archivedAt && (!activePipelineId || l.pipelineId === activePipelineId));
      const pool = pipelineLeads.length > 0 ? pipelineLeads : leads.filter((l) => !l.archivedAt);
      for (const l of pool.slice(0, 25)) {
        const pl = pipelines.find((p) => p.id === l.pipelineId);
        const st = pl?.stages.find((s) => s.id === l.stageId);
        const comp = companies.find((c) => c.id === l.companyId);
        list.push({
          kind: 'lead',
          id: l.id,
          name: l.name,
          email: l.email,
          phone: l.phone,
          origin: l.origin,
          sourceName: l.sourceName,
          pipelineId: l.pipelineId,
          pipelineName: pl?.name,
          stageId: l.stageId,
          stageName: st?.name,
          ownerName: l.owner,
          companyName: comp?.name,
          contactName: l.name,
          value: l.estimatedValue,
          tags: l.tags,
          customData: l.customData,
        });
      }
    } else {
      const pipelineOpps = opportunities.filter((o) => {
        if (o.isLead) return false;
        if (!activePipelineId) return true;
        const resolvedOpp = resolveStage(o, pipelines);
        return (
          resolvedOpp.pipeline?.id === activePipelineId ||
          o.pipeline === activePipelineId ||
          o.pipeline === currentPipeline?.name
        );
      });
      const pool = pipelineOpps.length > 0 ? pipelineOpps : opportunities.filter((o) => !o.isLead);
      for (const o of pool.slice(0, 25)) {
        const resolvedOpp = resolveStage(o, pipelines);
        const pl = resolvedOpp.pipeline;
        const st = resolvedOpp.stage;
        list.push({
          kind: 'opportunity',
          id: o.id,
          name: o.title,
          origin: o.origin,
          sourceName: o.sourceName,
          pipelineId: pl?.id ?? o.pipeline,
          pipelineName: pl?.name ?? o.pipeline,
          stageId: st?.id ?? o.stage,
          stageName: st?.name ?? o.stage,
          ownerName: o.ownerName,
          priority: o.priority,
          companyName: o.companyName,
          contactName: o.contactName,
          value: o.value,
          tags: o.tags,
          customData: o.customData,
        });
      }
    }
    const firstStage = currentPipeline?.stages[0];
    const demoCustom: Record<string, unknown> = {
      attribution: { utm_source: 'meta_ads', utm_campaign: 'diagnostico-q4', utm_medium: 'cpc', utm_content: 'anuncio-principal' },
      formAnswers: [{ key: 'segmento', label: 'Segmento', value: 'Serviços B2B' }],
    };
    for (const f of currentPipeline?.customFields ?? []) {
      if (f.type === 'number') demoCustom[f.key] = 25;
      else if (f.type === 'boolean') demoCustom[f.key] = true;
      else if (f.type === 'select' && f.options?.length) demoCustom[f.key] = f.options[0];
      else if (f.type === 'date') demoCustom[f.key] = '2026-12-15';
      else demoCustom[f.key] = `Exemplo ${f.label}`;
    }
    list.push({
      kind: isLead ? 'lead' : 'opportunity',
      id: '__demo__',
      name: 'Lucas de Oliveira (exemplo)',
      email: 'lucas@empresa.com.br',
      phone: '(11) 99999-0000',
      origin: 'INBOUND',
      sourceName: 'Site — site-pagina-diagnostico',
      pipelineId: currentPipeline?.id ?? 'q4',
      pipelineName: currentPipeline?.name ?? 'Q4 Site pipeline',
      stageId: step?.stageId || firstStage?.id,
      stageName: currentPipeline?.stages.find((s) => s.id === (step?.stageId || firstStage?.id))?.name ?? firstStage?.name ?? 'Novos',
      ownerName: 'Iago Braz',
      priority: 'HIGH',
      companyName: 'Oliveira Serviços',
      contactName: 'Lucas de Oliveira',
      value: 15000,
      tags: ['Quente', 'B2B'],
      customData: demoCustom,
    });
    return list;
  }, [step, leads, opportunities, pipelines, companies, activePipelineId, currentPipeline]);

  const pickedEntity =
    entityChoices.find((e) => `${e.kind}:${e.id}` === selectedEntityKey) ?? entityChoices[0];
  const pickedKey = pickedEntity ? `${pickedEntity.kind}:${pickedEntity.id}` : '';
  const currentSnapshotKey = step && pickedKey ? `${pickedKey}:${JSON.stringify(step)}` : '';

  const ruleRuns = useMemo(() => {
    if (!step) return [];
    return serverState.runs.filter(
      (r) => r.stepId === step.id && (!activePipelineId || r.pipelineId === activePipelineId),
    );
  }, [serverState.runs, step, activePipelineId]);

  if (activePipelines.length === 0) {
    return (
      <Page>
        <PageHeader back={{ label: 'Voltar para Automações', to: '/automacoes' }} title="Editor de regra" />
        <EmptyState
          title="Nenhum funil ativo"
          action={<button type="button" className="btn btn-solid" onClick={() => navigate('/oportunidades/pipelines/nova')}>Criar primeiro funil</button>}
        >
          Crie um funil antes de montar regras automáticas.
        </EmptyState>
      </Page>
    );
  }

  if (resolved.notFound || !step || !currentPipeline) {
    return (
      <Page>
        <PageHeader back={{ label: 'Voltar para Automações', to: '/automacoes' }} title="Regra não encontrada" />
        <EmptyState
          title="Esta regra não existe mais"
          action={<button type="button" className="btn btn-solid" onClick={() => navigate('/automacoes')}>Voltar para Automações</button>}
        >
          Ela pode ter sido removida ou o funil foi arquivado.
        </EmptyState>
      </Page>
    );
  }

  const text = ruleText(step, currentPipeline);

  const handleSave = () => {
    const cleanStep = cleanRule(step, autoRuleName(text));
    setPipelines((prev) =>
      prev.map((p) => {
        if (p.id !== activePipelineId) return p;
        return {
          ...p,
          steps: isNew
            ? [...p.steps, cleanStep]
            : p.steps.map((s) => (s.id === cleanStep.id ? cleanStep : s)),
        };
      }),
    );
    navigate('/automacoes');
  };

  const runDryRun = async () => {
    if (!pickedEntity || !step) return;
    setSideTab('test');
    sideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const snapshotKey = `${pickedKey}:${JSON.stringify(step)}`;
    const at = new Date().toLocaleTimeString('pt-BR');
    const commitSim = (result: DryRunResult, source: 'server' | 'local') => {
      setLastSim((prev) => ({
        key: snapshotKey,
        result,
        source,
        at,
        runNumber: (prev?.runNumber ?? 0) + 1,
      }));
      setSimFresh(true);
      if (freshTimerRef.current !== null) window.clearTimeout(freshTimerRef.current);
      freshTimerRef.current = window.setTimeout(() => setSimFresh(false), 900);
    };

    if (pickedEntity.id === '__demo__' || !onServer) {
      commitSim(simulateStepLocal(step, pickedEntity, serverStatus, activePipelines), 'local');
      return;
    }
    setSimBusy(true);
    try {
      const apiRes = await dryRunAutomation({
        pipelineId: activePipelineId,
        step,
        entityKind: pickedEntity.kind,
        entityId: pickedEntity.id,
      });
      if (apiRes) {
        commitSim(apiRes, 'server');
      } else {
        commitSim(simulateStepLocal(step, pickedEntity, serverStatus, activePipelines), 'local');
      }
    } finally {
      setSimBusy(false);
    }
  };

  const reloadRuns = () => {
    setRunsBusy(true);
    setRunsError('');
    refreshRuns().catch((e: Error) => setRunsError(e.message)).finally(() => setRunsBusy(false));
  };

  const retryJob = (id: string) => {
    setRunsError('');
    retryRun(id).catch((e: Error) => setRunsError(e.message));
  };

  return (
    <Page>
      <PageHeader
        back={{ label: 'Voltar para Automações', to: '/automacoes' }}
        title={isNew ? step.name.trim() || 'Nova regra' : step.name || 'Editar regra'}
        subtitle={currentPipeline.name}
        actions={
          <div className="row-actions">
            <label className="auto-switch-inline">
              <Switch checked={step.enabled} onChange={(enabled) => setDraft({ pipelineId: activePipelineId, step: { ...step, enabled } })} label="Ativar regra" />
              <span className="text-xs text-muted">{step.enabled ? 'Ativa' : 'Pausada'}</span>
            </label>
            <button type="button" className="btn btn-solid" onClick={handleSave} disabled={!ruleReady(step)}>
              <Save size={13} /> Salvar regra
            </button>
          </div>
        }
      />

      <div className="rule-page">
        <div className="auto-flow">
          <section className="panel-card">
            {activePipelines.length > 1 && (
              <div className="rule-funnel">
                <Field label="Funil">
                  <CustomSelect
                    className="select"
                    value={activePipelineId}
                    disabled={!isNew}
                    onChange={(e) => setDraft({ pipelineId: e.target.value, step: { ...step, stageId: undefined, webhookId: undefined } })}
                  >
                    {activePipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </CustomSelect>
                </Field>
              </div>
            )}
            <RuleForm step={step} pipeline={currentPipeline} serverStatus={serverStatus} onChange={(next) => setDraft({ pipelineId: activePipelineId, step: next })} />
          </section>
        </div>

        <details className="panel-card rule-extra">
          <summary><ChevronDown size={13} /> Testar com um registro e ver o histórico</summary>
          <section ref={sideRef} aria-label="Teste e histórico da regra">
          <Tabs
            tabs={[
              { id: 'test' as SideTab, label: 'Testar regra' },
              { id: 'history' as SideTab, label: 'Histórico', count: onServer ? ruleRuns.length : undefined },
            ]}
            value={sideTab}
            onChange={setSideTab}
          />

          {sideTab === 'test' && (
            <div className="form-stack">
              <Field label="Simular contra qual registro?" hint="Não grava nada no CRM nem dispara webhooks ou e-mails.">
                <CustomSelect
                  className="select"
                  value={pickedKey}
                  onChange={(e) => setSelectedEntityKey(e.target.value)}
                  aria-label="Registro para simulação"
                >
                  {entityChoices.map((c) => (
                    <option key={`${c.kind}:${c.id}`} value={`${c.kind}:${c.id}`}>
                      {c.name}{c.sourceName ? ` · ${c.sourceName}` : ''}
                    </option>
                  ))}
                </CustomSelect>
              </Field>

              <button type="button" className="btn" onClick={() => { void runDryRun(); }} disabled={simBusy || !pickedEntity}>
                <Play size={13} /> {simBusy ? 'Executando simulação…' : 'Executar simulação'}
              </button>

              {!lastSim ? (
                <div className="auto-dry-idle">
                  Escolha um registro acima e clique em <strong>Executar simulação</strong> para ver se a regra dispararia, quais condições passariam e o texto final de cada ação.
                </div>
              ) : (
                <div className={`auto-dry-box ${simFresh ? 'is-fresh' : ''}`} role="status" aria-live="polite">
                  <div className="auto-dry-head">
                    {lastSim.result.willRun ? (
                      <StatusBadge tone="success">Dispararia</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Não dispararia</StatusBadge>
                    )}
                    <LabelBadge tone={lastSim.source === 'server' ? 'info' : 'neutral'}>
                      {lastSim.source === 'server' ? 'Simulado no servidor' : 'Simulação local'}
                    </LabelBadge>
                  </div>

                  <div className="auto-dry-meta">
                    Teste #{lastSim.runNumber} às {lastSim.at}
                  </div>

                  {lastSim.key !== currentSnapshotKey && (
                    <div className="auto-dry-stale">
                      Regra ou registro alterado — clique em <strong>Executar simulação</strong> para retestar.
                    </div>
                  )}

                  {lastSim.result.reason && (
                    <p className="text-xs text-muted" style={{ margin: 0 }}>{lastSim.result.reason}</p>
                  )}

                  {lastSim.result.conditions.length > 0 && (
                    <div>
                      <span className="field-label">Condições ({step.conditionMatch === 'any' ? 'OU' : 'E'})</span>
                      <ul className="auto-dry-list">
                        {lastSim.result.conditions.map((c, idx) => (
                          <li key={idx} className="auto-dry-item">
                            <div className="auto-dry-row">
                              <span className="text-xs" style={{ fontWeight: 600 }}>{formatConditionFieldLabel(c.field, currentPipeline.customFields)} {CONDITION_OPS.find((o) => o.value === c.op)?.label ?? c.op} {c.value ?? ''}</span>
                              <StatusBadge tone={c.passed ? 'success' : 'danger'}>{c.passed ? 'Passou' : 'Falhou'}</StatusBadge>
                            </div>
                            <span className="text-xs text-muted">Valor real: {c.actual || '—'}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <span className="field-label">Ações previstas para {lastSim.result.entityName}</span>
                    <ul className="auto-dry-list">
                      {lastSim.result.actions.map((a, idx) => (
                        <li key={idx} className="auto-dry-item">
                          <div className="auto-dry-row">
                            <span className="text-xs" style={{ fontWeight: 600 }}>{a.label}</span>
                            <StatusBadge tone={a.status === 'WOULD_RUN' ? 'success' : a.status === 'WARNING' ? 'warning' : 'neutral'}>
                              {a.status === 'WOULD_RUN' ? a.delay : a.status === 'WARNING' ? 'Atenção' : 'Pulado'}
                            </StatusBadge>
                          </div>
                          {a.renderedDetail && <span className="mono text-xs">{a.renderedDetail}</span>}
                          {a.note && <span className="text-xs text-muted">{a.note}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {sideTab === 'history' && (
            <div className="form-stack">
              {!onServer ? (
                <EmptyState title="Histórico indisponível">
                  Conecte a API para ver as execuções desta regra.
                </EmptyState>
              ) : (
                <>
                  <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                    <span className="text-xs text-muted">{ruleRuns.length} execuções recentes</span>
                    <button type="button" className="btn btn-sm" disabled={runsBusy} onClick={reloadRuns}>
                      <RefreshCw size={12} /> Atualizar
                    </button>
                  </div>
                  {runsError && <p className="text-xs text-danger">{runsError}</p>}
                  {ruleRuns.length === 0 ? (
                    <EmptyState title="Nenhuma execução ainda">
                      Esta regra ainda não foi disparada para registros reais.
                    </EmptyState>
                  ) : (
                    <ul className="auto-dry-list">
                      {ruleRuns.slice(0, 20).map((r) => (
                        <li key={r.id} className="auto-dry-item">
                          <div className="auto-dry-row">
                            <span className="text-xs" style={{ fontWeight: 600 }}>{r.action}</span>
                            <StatusBadge tone={RUN_STATUS[r.status].tone}>{RUN_STATUS[r.status].label}</StatusBadge>
                          </div>
                          <span className="text-xs text-muted">{r.entityName || r.entityId} · {when(r.doneAt ?? r.runAt)}</span>
                          {(r.lastError || r.result) && (
                            <span className={`text-xs ${r.lastError ? 'text-danger' : 'text-muted'}`}>
                              {r.lastError || r.result}
                            </span>
                          )}
                          {r.status === 'FAILED' && (
                            <button type="button" className="btn btn-sm" onClick={() => retryJob(r.id)}>
                              <RotateCcw size={12} /> Tentar de novo
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}
          </section>
        </details>
      </div>
    </Page>
  );
}

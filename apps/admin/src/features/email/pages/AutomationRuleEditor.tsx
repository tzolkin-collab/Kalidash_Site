import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { Pipeline, Step, StepAction, StepCondition, StepConditionOperator, StepPhase } from '../../../shared/domain';
import { newId, useStore } from '../../../shared/lib/store';
import { useShell } from '../../../shared/lib/shell';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { leadsStore } from '../../crm/mocks/leads';
import { companiesStore } from '../../crm/mocks/people';
import { useAllOpportunities } from '../../crm/lib/useAllOpportunities';
import { resolveStage } from '../../workflow/lib/stages';
import { ACTIONS, CATEGORIES } from '../mocks/automations';
import { useEmail } from '../lib/emailApi';
import { classifyStepExecution } from '../lib/stepExecution';
import { actionText } from '../../workflow/lib/steps';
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
import {
  ActionDetail,
  CONDITION_OPS,
  CREATED_EVENTS,
  FIELD_OPTIONS,
  OPP_ONLY_ACTIONS,
  RULE_RECIPES,
  TRIGGER_META,
  formatConditionFieldLabel,
  readDelay,
  renderConditionFieldOptions,
  summarizeConditions,
  triggerTitle,
  writeDelay,
  type DelayUnit,
} from '../../workflow/components/StepsEditor';
import { CustomSelect, EmptyState, Field, Page, PageHeader, Switch, Tabs } from '../../../shared/components/ui';
import { LabelBadge, SampleBadge, StatusBadge } from '../../../shared/components/badges';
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
  const email = useEmail();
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

  const stageOptions = currentPipeline.stages.map((s) => ({ value: s.id, label: s.name }));
  const taskTags = currentPipeline.taskTags ?? [];

  const patchStep = (change: Partial<Step>) => {
    setDraft({ pipelineId: activePipelineId, step: { ...step, ...change } });
  };
  const setAction = (id: string, change: Partial<StepAction>) =>
    patchStep({ actions: step.actions.map((a) => (a.id === id ? { ...a, ...change } : a)) });
  const moveAction = (i: number, d: number) => {
    const t = i + d;
    if (t < 0 || t >= step.actions.length) return;
    const next = [...step.actions];
    [next[i], next[t]] = [next[t], next[i]];
    patchStep({ actions: next });
  };

  const conditions = step.conditions ?? [];
  const updateCondition = (index: number, change: Partial<StepCondition>) => {
    patchStep({ conditions: conditions.map((c, idx) => (idx === index ? { ...c, ...change } : c)) });
  };
  const removeCondition = (index: number) => {
    const next = conditions.filter((_, idx) => idx !== index);
    patchStep({ conditions: next.length > 0 ? next : undefined });
  };

  const serverEventSet = serverStatus?.serverEvents?.length ? new Set(serverStatus.serverEvents) : null;
  const serverActionSet = serverStatus?.serverActions?.length ? new Set(serverStatus.serverActions) : null;
  const availableTriggers = serverEventSet ? TRIGGER_META.filter((t) => serverEventSet.has(t.id)) : TRIGGER_META;
  const leadTriggers = availableTriggers.filter((t) => t.id.startsWith('lead.'));
  const oppTriggers = availableTriggers.filter((t) => !t.id.startsWith('lead.'));
  const selectedTriggerDesc = TRIGGER_META.find((t) => t.id === step.triggerId)?.desc;
  const isLegacyTrigger = !TRIGGER_META.some((t) => t.id === step.triggerId);
  const isLeadTrigger = step.triggerId.startsWith('lead.');

  const selectableActions = (currentId: string) =>
    (serverActionSet ? ACTIONS.filter((x) => serverActionSet.has(x.id) || x.id === currentId) : ACTIONS)
      .filter((x) => !isLeadTrigger || x.id === currentId || !OPP_ONLY_ACTIONS.has(x.id));

  const supportsFields = serverStatus?.fieldConditions !== false || Boolean(step.fieldKey);
  const needsField = supportsFields && (step.triggerId === 'campo.mudou' || CREATED_EVENTS.includes(step.triggerId));
  const missingDetail = step.actions.some((a) => {
    if (a.actionId === 'tarefa.criar') return (a.detail.split('|')[0] ?? '').trim() === '';
    if (a.actionId === 'campo.definir') return (a.detail.split('|')[0] ?? '').trim() === '';
    return a.actionId !== 'notificar.equipe' && a.detail.trim() === '';
  });
  const valid = step.name.trim() !== '' && step.actions.length > 0 && (step.triggerId !== 'campo.mudou' || Boolean(step.fieldKey));
  const exec = classifyStepExecution(
    {
      triggerId: step.triggerId,
      actions: step.actions,
      fieldKey: needsField ? step.fieldKey : undefined,
      onlyIfEmpty: needsField && step.triggerId !== 'campo.mudou' ? step.onlyIfEmpty : undefined,
    },
    serverStatus,
  );

  const stageLabel = stageOptions.find((o) => o.value === step.stageId)?.label;
  const condLabel = summarizeConditions(step, currentPipeline.customFields);
  const actionsSummary = step.actions.map((a) => actionText(a)).join(' e ');
  const derivedPhase: StepPhase = step.triggerId === 'oportunidade.ganha' ? 'post-sale' : 'sale';

  const handleSave = () => {
    const cleanStep: Step = {
      ...step,
      phase: derivedPhase,
      name: step.name.trim(),
      fieldKey: needsField ? step.fieldKey : undefined,
      onlyIfEmpty: needsField && step.triggerId !== 'campo.mudou' ? step.onlyIfEmpty : undefined,
      conditions: conditions.length > 0 ? conditions : undefined,
      conditionMatch: conditions.length > 1 ? step.conditionMatch ?? 'all' : undefined,
    };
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
        title={isNew ? step.name.trim() || 'Nova regra automática' : step.name || 'Editar regra'}
        subtitle={`${currentPipeline.name} · Fluxo completo com condições e simulação antes de salvar.`}
        actions={
          <div className="row-actions">
            <label className="auto-switch-inline">
              <Switch checked={step.enabled} onChange={(enabled) => patchStep({ enabled })} label="Ativar regra" />
              <span className="text-xs text-muted">{step.enabled ? 'Ativa' : 'Pausada'}</span>
            </label>
            <button type="button" className="btn btn-solid" onClick={handleSave} disabled={!valid || missingDetail}>
              <Save size={13} /> Salvar regra
            </button>
          </div>
        }
      />

      <div className="auto-editor-grid">
        {/* Coluna esquerda: fluxo estruturado (Identificação -> Gatilho -> Condições -> Ações) */}
        <div className="auto-flow">
          <section className="panel-card">
            <div className="form-stack">
              <div className="auto-split">
                <Field label="Nome da regra">
                  <input
                    className="input"
                    value={step.name}
                    onChange={(e) => patchStep({ name: e.target.value })}
                    placeholder="Ex.: Follow-up rápido de Diagnóstico"
                  />
                </Field>
                <Field label="Funil">
                  <CustomSelect
                    className="select"
                    value={activePipelineId}
                    disabled={!isNew}
                    onChange={(e) => setDraft({ pipelineId: e.target.value, step: { ...step, stageId: undefined } })}
                  >
                    {activePipelines.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </CustomSelect>
                </Field>
              </div>
              <p className="auto-preview" role="status">
                Quando <strong>{triggerTitle(step.triggerId).toLowerCase()}</strong>
                {stageLabel ? <> na etapa <strong>{stageLabel}</strong></> : null}
                {condLabel ? <> ({condLabel})</> : null}, o Kalidash vai{' '}
                <strong>{actionsSummary || 'executar as ações configuradas abaixo'}</strong>.
              </p>
            </div>
          </section>

          <div className="auto-flow-connector" aria-hidden="true">
            <ArrowDown size={14} />
          </div>

          {/* Nó 1: Gatilho */}
          <section className="panel-card auto-flow-node">
            <div className="auto-node-head">
              <div className="auto-node-title">
                <span className="auto-node-num" aria-hidden="true">1</span>
                <h2 className="section-title" style={{ margin: 0 }}>Quando acontecer</h2>
              </div>
              {!step.enabled ? (
                <StatusBadge tone="neutral">Pausada</StatusBadge>
              ) : exec.mode === 'server' ? (
                <StatusBadge tone="success">Roda no servidor</StatusBadge>
              ) : exec.partial ? (
                <StatusBadge tone="warning">Roda parcialmente</StatusBadge>
              ) : exec.mode === 'browser' ? (
                <SampleBadge>Só no navegador</SampleBadge>
              ) : null}
            </div>

            <div className="form-stack">
              <div className="auto-trigger-groups" role="radiogroup" aria-label="Gatilho da regra">
                {leadTriggers.length > 0 && (
                  <div>
                    <span className="auto-trigger-group-label">Leads</span>
                    <div className="auto-trigger-grid">
                      {leadTriggers.map((t) => {
                        const selected = step.triggerId === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            title={t.desc}
                            className={`auto-trigger-option ${selected ? 'is-selected' : ''}`}
                            onClick={() => patchStep({ triggerId: t.id })}
                          >
                            {t.icon}
                            <span className="auto-trigger-copy"><strong>{t.title}</strong></span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {oppTriggers.length > 0 && (
                  <div>
                    <span className="auto-trigger-group-label">Oportunidades</span>
                    <div className="auto-trigger-grid">
                      {oppTriggers.map((t) => {
                        const selected = step.triggerId === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            title={t.desc}
                            className={`auto-trigger-option ${selected ? 'is-selected' : ''}`}
                            onClick={() => patchStep({ triggerId: t.id })}
                          >
                            {t.icon}
                            <span className="auto-trigger-copy"><strong>{t.title}</strong></span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              {selectedTriggerDesc && <p className="auto-trigger-desc">{selectedTriggerDesc}</p>}

              {isLegacyTrigger && (
                <div className="task-callout" role="note">
                  <CircleAlert size={15} />
                  <div className="text-xs">
                    Gatilho antigo (<code className="mono">{step.triggerId}</code>): não roda automaticamente no servidor. Escolha um dos gatilhos acima.
                  </div>
                </div>
              )}

              {stageOptions.length > 0 && (
                <Field label="Filtrar por etapa (opcional)" hint="Deixe em branco para valer em qualquer etapa do funil.">
                  <CustomSelect className="select" value={step.stageId ?? ''} onChange={(e) => patchStep({ stageId: e.target.value || undefined })}>
                    <option value="">Qualquer etapa</option>
                    {stageOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </CustomSelect>
                </Field>
              )}

              {needsField && (
                <div className="auto-split">
                  <Field label="Campo">
                    <CustomSelect className="select" value={step.fieldKey ?? ''} onChange={(e) => patchStep({ fieldKey: e.target.value || undefined })}>
                      <option value="">{step.triggerId === 'campo.mudou' ? 'Escolha o campo…' : 'Qualquer'}</option>
                      {FIELD_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </CustomSelect>
                  </Field>
                  {step.triggerId !== 'campo.mudou' && step.fieldKey && (
                    <label className="check-row" style={{ alignSelf: 'end', paddingBottom: '8px' }}>
                      <input type="checkbox" checked={Boolean(step.onlyIfEmpty)} onChange={(e) => patchStep({ onlyIfEmpty: e.target.checked })} />
                      <span>Só se vazio na criação</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          </section>

          <div className="auto-flow-connector" aria-hidden="true">
            <ArrowDown size={14} />
          </div>

          {/* Nó 2: Condições SE / E / OU */}
          <section className="panel-card auto-flow-node">
            <div className="auto-node-head">
              <div className="auto-node-title">
                <span className="auto-node-num" aria-hidden="true">2</span>
                <h2 className="section-title" style={{ margin: 0 }}>Se atender aos critérios <span className="text-xs text-muted" style={{ fontWeight: 400 }}>(opcional)</span></h2>
              </div>
              <div className="row-actions">
                {conditions.length > 1 && (
                  <CustomSelect
                    className="select select-sm"
                    value={step.conditionMatch ?? 'all'}
                    onChange={(e) => patchStep({ conditionMatch: e.target.value as 'all' | 'any' })}
                    aria-label="Modo das condições"
                  >
                    <option value="all">Todas (E)</option>
                    <option value="any">Qualquer uma (OU)</option>
                  </CustomSelect>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => patchStep({ conditions: [...conditions, { field: 'sourceName', op: 'contains', value: '' }] })}
                >
                  <Plus size={12} /> Condição
                </button>
              </div>
            </div>

            {conditions.length === 0 ? (
              <p className="field-hint" style={{ margin: 0 }}>
                Sem filtros extras: dispara para qualquer registro deste gatilho. Clique em <strong>+ Condição</strong> para filtrar por Fonte, Origem, Valor, Tag, UTMs ou campos personalizados do funil.
              </p>
            ) : (
              <div className="auto-cond-list">
                {conditions.map((c, idx) => {
                  const isUnary = c.op === 'empty' || c.op === 'not_empty';
                  return (
                    <div key={idx} className={`auto-cond-row ${isUnary ? 'is-unary' : ''}`}>
                      <CustomSelect
                        className="select select-sm"
                        value={c.field}
                        onChange={(e) => updateCondition(idx, { field: e.target.value })}
                        aria-label="Campo da condição"
                      >
                        {renderConditionFieldOptions(currentPipeline.customFields, c.field)}
                      </CustomSelect>
                      <CustomSelect
                        className="select select-sm"
                        value={c.op}
                        onChange={(e) => updateCondition(idx, { op: e.target.value as StepConditionOperator })}
                        aria-label="Operador da condição"
                      >
                        {CONDITION_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </CustomSelect>
                      {!isUnary && (
                        <input
                          className="input"
                          value={c.value ?? ''}
                          onChange={(e) => updateCondition(idx, { value: e.target.value })}
                          placeholder="Valor…"
                          aria-label="Valor da condição"
                        />
                      )}
                      <button type="button" className="icon-btn bare" onClick={() => removeCondition(idx)} aria-label="Remover condição">
                        <X size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="auto-flow-connector" aria-hidden="true">
            <ArrowDown size={14} />
          </div>

          {/* Nó 3: Ações em ordem */}
          <section className="panel-card auto-flow-node">
            <div className="auto-node-head">
              <div className="auto-node-title">
                <span className="auto-node-num" aria-hidden="true">3</span>
                <h2 className="section-title" style={{ margin: 0 }}>Então execute em ordem</h2>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => patchStep({ actions: [...step.actions, { id: newId('sa'), actionId: 'tarefa.criar', detail: '', delayDays: 0 }] })}
              >
                <Plus size={12} /> Adicionar ação
              </button>
            </div>

            <ul className="action-editor">
              {step.actions.map((a, i) => {
                const delay = readDelay(a);
                return (
                  <li key={a.id} className="action-row">
                    <div className="action-row-head">
                      <span className="action-index">Ação {i + 1}</span>
                      <div className="row-actions">
                        <button type="button" className="icon-btn bare" disabled={i === 0} onClick={() => moveAction(i, -1)} aria-label="Subir ação"><ArrowUp size={13} /></button>
                        <button type="button" className="icon-btn bare" disabled={i === step.actions.length - 1} onClick={() => moveAction(i, 1)} aria-label="Descer ação"><ArrowDown size={13} /></button>
                        <button type="button" className="icon-btn bare" onClick={() => patchStep({ actions: step.actions.filter((x) => x.id !== a.id) })} aria-label="Remover ação"><Trash2 size={13} /></button>
                      </div>
                    </div>
                    <Field label="O que fazer">
                      <CustomSelect
                        className="select"
                        value={a.actionId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const def = nextId === 'ciclo.definir' ? 'LEAD' : nextId === 'prioridade.definir' ? 'HIGH' : nextId === 'notificar.equipe' ? 'Responsável do registro' : '';
                          setAction(a.id, { actionId: nextId, detail: def });
                        }}
                        aria-label="Ação"
                      >
                        {CATEGORIES.map((c) => {
                          const items = selectableActions(a.actionId).filter((x) => x.category === c);
                          return items.length ? (
                            <optgroup key={c} label={c}>
                              {items.map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.label}{serverActionSet && !serverActionSet.has(x.id) ? ' (só no navegador)' : ''}
                                </option>
                              ))}
                            </optgroup>
                          ) : null;
                        })}
                      </CustomSelect>
                    </Field>
                    <ActionDetail action={a} stageOptions={stageOptions} taskTags={taskTags} customFields={currentPipeline.customFields} currentPipelineId={currentPipeline.id} onChange={(detail) => setAction(a.id, { detail })} />
                    {a.actionId === 'email.enviar' && (!email.configured || exec.emailOff) && (
                      <div className="task-callout" role="note">
                        <CircleAlert size={15} />
                        <span className="text-xs">
                          O disparo automático de e-mail está desligado neste servidor no momento; configure a conta de envio para esta ação sair.
                        </span>
                      </div>
                    )}
                    <div className="action-delay">
                      <span className="text-xs text-muted">{a.actionId === 'tarefa.criar' ? 'Prazo da tarefa' : 'Atraso antes de rodar'}</span>
                      <input
                        className="input"
                        type="number"
                        min={0}
                        value={delay.amount}
                        onChange={(e) => setAction(a.id, writeDelay(Number(e.target.value), delay.unit))}
                        aria-label="Tempo de atraso"
                      />
                      <CustomSelect
                        className="select select-sm"
                        value={delay.unit}
                        onChange={(e) => setAction(a.id, writeDelay(delay.amount, e.target.value as DelayUnit))}
                        aria-label="Unidade de atraso"
                      >
                        <option value="min">min</option>
                        <option value="h">horas</option>
                        <option value="d">dias</option>
                      </CustomSelect>
                    </div>
                  </li>
                );
              })}
            </ul>
            {(step.actions.some((a) => a.actionId !== 'tarefa.criar' && ((a.delayMinutes ?? 0) > 0 || a.delayDays > 0)) || step.cancelOnAdvance === false) && (
              <label className="check-row" style={{ marginTop: '10px' }}>
                <input
                  type="checkbox"
                  checked={step.cancelOnAdvance !== false}
                  onChange={(e) => patchStep({ cancelOnAdvance: e.target.checked ? undefined : false })}
                />
                <span>Cancelar ações agendadas se o registro avançar, mudar de status ou deixar de atender às condições</span>
              </label>
            )}
            <label className="check-row" style={{ marginTop: '8px' }}>
              <input
                type="checkbox"
                checked={Boolean(step.stopAfterMatch)}
                onChange={(e) => patchStep({ stopAfterMatch: e.target.checked || undefined })}
              />
              <span>Parar de avaliar regras abaixo deste gatilho quando esta regra disparar (roteamento exclusivo)</span>
            </label>
            {step.actions.length === 0 && <p className="text-xs text-muted">Inclua ao menos uma ação.</p>}
            {missingDetail && <p className="text-xs" style={{ color: 'var(--tc-warning)', margin: '8px 0 0' }}>Preencha o detalhe de cada ação para salvar.</p>}
          </section>
        </div>

        {/* Coluna direita: workbench sticky com Testar regra (dry-run) e Histórico desta regra */}
        <aside ref={sideRef} className="panel-card auto-editor-side" aria-label="Simulador e histórico da regra">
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
        </aside>
      </div>
    </Page>
  );
}

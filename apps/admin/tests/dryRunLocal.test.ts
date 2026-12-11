import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderAutoTemplateLocal, simulateStepLocal, type DryRunEntityContext } from '../src/features/email/lib/dryRunLocal.ts';
import type { Step } from '../src/shared/domain.ts';

const SAMPLE_LEAD: DryRunEntityContext = {
  kind: 'lead',
  id: 'l1',
  name: 'Lucas Oliveira',
  origin: 'INBOUND',
  sourceName: 'Site — site-pagina-diagnostico',
  stageId: 'q4:novos',
  stageName: 'Novos',
  companyName: 'Oliveira Tech',
  value: 15000,
  tags: ['Quente', 'B2B'],
  customData: { utms: { utm_source: 'meta_ads', utm_campaign: 'diagnostico' } },
};

test('renderAutoTemplateLocal interpola campos padrão e utms', () => {
  const got = renderAutoTemplateLocal('Ligar para {{lead.nome}} ({{empresa}}) — {{valor}} [{{utm_source}}]', SAMPLE_LEAD);
  assert.equal(got, 'Ligar para Lucas Oliveira (Oliveira Tech) — R$ 15000.00 [meta_ads]');
});

test('simulateStepLocal aprova regra com AND e marca SKIPPED em ação de oportunidade', () => {
  const step: Step = {
    id: 's1',
    key: 'k1',
    phase: 'sale',
    name: 'Diagnóstico',
    triggerId: 'lead.criado',
    conditionMatch: 'all',
    conditions: [
      { field: 'sourceName', op: 'contains', value: 'diagnostico' },
      { field: 'value', op: 'gte', value: '10000' },
      { field: 'tag', op: 'has_tag', value: 'quente' },
    ],
    actions: [
      { id: 'a1', actionId: 'tarefa.criar', detail: 'Ligar para {{lead.nome}}|Comercial', delayDays: 0, delayMinutes: 30 },
      { id: 'a2', actionId: 'oportunidade.mover', detail: 'q4:proposta', delayDays: 0 },
    ],
    enabled: true,
  };
  const res = simulateStepLocal(step, SAMPLE_LEAD, null);
  assert.equal(res.willRun, true);
  assert.equal(res.conditionsMatched, true);
  assert.equal(res.actions[0].renderedDetail, 'Ligar para Lucas Oliveira|Comercial');
  assert.equal(res.actions[0].delay, '+30min');
  assert.equal(res.actions[1].status, 'SKIPPED');
});

test('simulateStepLocal suporta OR (any) e bloqueia quando nenhuma condição bate', () => {
  const step: Step = {
    id: 's2',
    key: 'k2',
    phase: 'sale',
    name: 'OR',
    triggerId: 'lead.criado',
    conditionMatch: 'any',
    conditions: [
      { field: 'origin', op: 'equals', value: 'OUTBOUND' },
      { field: 'utm_source', op: 'equals', value: 'meta_ads' },
    ],
    actions: [{ id: 'a1', actionId: 'tag.adicionar', detail: 'Meta', delayDays: 0 }],
    enabled: true,
  };
  assert.equal(simulateStepLocal(step, SAMPLE_LEAD, null).willRun, true);

  const failStep: Step = {
    ...step,
    conditions: [{ field: 'origin', op: 'equals', value: 'OUTBOUND' }],
  };
  const failed = simulateStepLocal(failStep, SAMPLE_LEAD, null);
  assert.equal(failed.willRun, false);
  assert.equal(failed.conditionsMatched, false);
});

test('simulateStepLocal lê attribution (UTMs reais do site), formAnswers[] e customFields do funil', () => {
  const siteLead: DryRunEntityContext = {
    kind: 'lead',
    id: 'l-site',
    name: 'Mariana Costa',
    origin: 'INBOUND',
    sourceName: 'Site — site-pagina-diagnostico',
    pipelineId: 'q4',
    customData: {
      faturamento_mensal: 350000,
      attribution: {
        utm_source: 'instagram',
        utm_campaign: 'diagnostico-q4',
        utm_content: 'video-carol',
      },
      formAnswers: [
        { key: 'segmento', label: 'Segmento da empresa', value: 'Educação' },
        { key: 'equipe', label: 'Tamanho do time', value: '25' },
      ],
    },
  };

  const step: Step = {
    id: 's-custom',
    key: 'k-custom',
    phase: 'sale',
    name: 'Lead qualificado por campo do funil',
    triggerId: 'lead.criado',
    conditionMatch: 'all',
    conditions: [
      { field: 'utm_source', op: 'equals', value: 'instagram' },
      { field: 'utm_content', op: 'contains', value: 'carol' },
      { field: 'custom.segmento', op: 'equals', value: 'educação' },
      { field: 'custom.Tamanho do time', op: 'gte', value: '20' },
      { field: 'custom.faturamento_mensal', op: 'gte', value: '100000' },
    ],
    actions: [
      {
        id: 'a1',
        actionId: 'tarefa.criar',
        detail: 'Ligar para {{lead.nome}} ({{custom.segmento}} · {{utm_campaign}})|Diagnóstico',
        delayDays: 0,
        delayMinutes: 30,
      },
    ],
    enabled: true,
  };

  const res = simulateStepLocal(step, siteLead, null);
  assert.equal(res.willRun, true);
  assert.equal(res.conditionsMatched, true);
  assert.equal(
    res.actions[0].renderedDetail,
    'Ligar para Mariana Costa (Educação · diagnostico-q4)|Diagnóstico',
  );
});

test('simulateStepLocal valida e resolve destino em oportunidade.abrir (pós-venda)', () => {
  const opp: DryRunEntityContext = {
    kind: 'opportunity',
    id: 'opp_1',
    name: 'Projeto Acme',
    pipelineId: 'q4',
    stageId: 'q4:ganho',
  };
  const pipes = [
    { id: 'q4', name: 'Q4 Site pipeline', stages: [{ id: 'q4:ganho', name: 'Ganho' }] },
    { id: 'pv', name: 'Pós-venda & Onboarding', stages: [{ id: 'pv:kickoff', name: 'Kickoff' }] },
  ];

  const base: Step = {
    id: 'ps',
    key: 'ps',
    phase: 'post-sale',
    name: 'Abrir pós-venda',
    triggerId: 'oportunidade.ganha',
    actions: [{ id: 'a1', actionId: 'oportunidade.abrir', detail: '', delayDays: 0 }],
    enabled: true,
  };

  const empty = simulateStepLocal(base, opp, null, pipes);
  assert.equal(empty.willRun, false);
  assert.equal(empty.actions[0].status, 'WARNING');

  const same = simulateStepLocal(
    { ...base, actions: [{ id: 'a1', actionId: 'oportunidade.abrir', detail: 'q4', delayDays: 0 }] },
    opp,
    null,
    pipes,
  );
  assert.equal(same.willRun, false);
  assert.equal(same.actions[0].status, 'WARNING');

  const ok = simulateStepLocal(
    { ...base, actions: [{ id: 'a1', actionId: 'oportunidade.abrir', detail: 'pv|pv:kickoff', delayDays: 0 }] },
    opp,
    null,
    pipes,
  );
  assert.equal(ok.willRun, true);
  assert.equal(ok.actions[0].status, 'WOULD_RUN');
  assert.equal(ok.actions[0].renderedDetail, 'Pós-venda & Onboarding → Kickoff');
});

test('simulateStepLocal reconhece o gatilho de re-engajamento lead.novo_envio', () => {
  const step: Step = {
    id: 'reeng',
    key: 'reeng',
    phase: 'sale',
    name: 'Lead voltou no diagnóstico',
    triggerId: 'lead.novo_envio',
    conditions: [{ field: 'sourceName', op: 'contains', value: 'diagnostico' }],
    actions: [
      { id: 'a1', actionId: 'tarefa.criar', detail: 'Retornar {{lead.nome}}|Re-engajamento', delayDays: 0, delayMinutes: 30 },
    ],
    enabled: true,
  };
  const res = simulateStepLocal(step, SAMPLE_LEAD, null);
  assert.equal(res.willRun, true);
  assert.equal(res.triggerSupported, true);
  assert.equal(res.actions[0].renderedDetail, 'Retornar Lucas Oliveira|Re-engajamento');
});

test('simulateStepLocal suporta campo.definir, rodízio e destino de webhook cadastrado', () => {
  const step: Step = {
    id: 'o2',
    key: 'o2',
    phase: 'sale',
    name: 'Classificar e rotear',
    triggerId: 'lead.criado',
    stopAfterMatch: true,
    actions: [
      { id: 'a1', actionId: 'campo.definir', detail: 'tier|Enterprise', delayDays: 0 },
      { id: 'a2', actionId: 'responsavel.atribuir', detail: '__round_robin__', delayDays: 0 },
      { id: 'a3', actionId: 'webhook.chamar', detail: 'wh:wh_whatsapp_1', delayDays: 0 },
    ],
    enabled: true,
  };
  const res = simulateStepLocal(step, SAMPLE_LEAD, null);
  assert.equal(res.willRun, true);
  assert.equal(res.actions[0].renderedDetail, 'tier = Enterprise');
  assert.equal(res.actions[1].renderedDetail, 'Rodízio do funil (próximo vendedor ativo)');
  assert.equal(res.actions[2].status, 'WOULD_RUN');

  const reserved = simulateStepLocal(
    { ...step, actions: [{ id: 'a1', actionId: 'campo.definir', detail: 'attribution|x', delayDays: 0 }] },
    SAMPLE_LEAD,
    null,
  );
  assert.equal(reserved.willRun, false);
  assert.equal(reserved.actions[0].status, 'WARNING');
});

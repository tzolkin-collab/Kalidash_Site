import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyStepExecution, formatDelayShort, type StepServerCapabilities } from '../src/features/email/lib/stepExecution.ts';

// Onde cada passo do funil roda. A regra espelha matchingSteps em apps/api/funnel_automations.go: gatilho na lista
// do servidor, sem condição de campo e com todas as ações suportadas. O resto só dispara com o admin aberto, e a
// tela precisa dizer isso — foi o que fez a Carol montar 12 passos no funil de evento achando que todos rodavam.

const STATUS: StepServerCapabilities = {
  email: true,
  fieldConditions: false,
  serverActions: ['ciclo.definir', 'email.enviar', 'tarefa.concluir', 'tarefa.criar', 'webhook.chamar'],
  serverEvents: ['lead.criado', 'oportunidade.criada', 'oportunidade.ganha', 'oportunidade.mudou_de_etapa', 'oportunidade.perdida'],
};

const acao = (actionId: string) => ({ id: 'a1', actionId, detail: '', delayDays: 0 });

test('passo suportado roda no servidor', () => {
  const r = classifyStepExecution({ triggerId: 'oportunidade.ganha', actions: [acao('tarefa.criar')] }, STATUS);
  assert.equal(r.mode, 'server');
  assert.equal(r.reason, undefined);
  assert.ok(!r.emailOff);
});

test('gatilho fora da lista do servidor fica no navegador, dizendo qual', () => {
  const r = classifyStepExecution({ triggerId: 'lead.sem_contato', actions: [acao('tarefa.criar')] }, STATUS);
  assert.equal(r.mode, 'browser');
  assert.match(r.reason ?? '', /lead\.sem_contato/);
});

test('condição de campo barra mesmo com gatilho suportado', () => {
  const r = classifyStepExecution(
    { triggerId: 'oportunidade.ganha', actions: [acao('tarefa.criar')], fieldKey: 'cnpj', onlyIfEmpty: true },
    STATUS,
  );
  assert.equal(r.mode, 'browser');
  assert.match(r.reason ?? '', /condição de campo/i);
});

test('ação que o servidor não executa barra o passo', () => {
  const r = classifyStepExecution({ triggerId: 'oportunidade.ganha', actions: [acao('tarefa.criar'), acao('sms.enviar')] }, STATUS);
  assert.equal(r.mode, 'browser');
  assert.match(r.reason ?? '', /sms\.enviar/);
});

test('ação de e-mail com a fila desligada avisa emailOff', () => {
  const r = classifyStepExecution({ triggerId: 'oportunidade.ganha', actions: [acao('email.enviar')] }, { ...STATUS, email: false });
  assert.equal(r.mode, 'server');
  assert.equal(r.emailOff, true);
});

test('sem status (API fora do ar ou rota 404) não afirma nada', () => {
  const r = classifyStepExecution({ triggerId: 'oportunidade.ganha', actions: [acao('tarefa.criar')] }, null);
  assert.equal(r.mode, 'unknown');
});

test('API antiga, sem fieldConditions no payload, não rebaixa o passo', () => {
  const { fieldConditions: _ignorado, ...antiga } = STATUS;
  const r = classifyStepExecution({ triggerId: 'oportunidade.ganha', actions: [acao('tarefa.criar')], fieldKey: 'cnpj' }, antiga);
  assert.equal(r.mode, 'server');
});

test('passo misto (ação suportada + não suportada) marca partial=true', () => {
  const r = classifyStepExecution(
    { triggerId: 'lead.criado', actions: [acao('ciclo.definir'), acao('notificar.equipe'), acao('email.enviar')] },
    STATUS,
  );
  assert.equal(r.mode, 'browser');
  assert.equal(r.partial, true);
  assert.match(r.reason ?? '', /notificar\.equipe/);
});

test('formatDelayShort prioriza delayMinutes sobre delayDays', () => {
  assert.equal(formatDelayShort({ delayDays: 2, delayMinutes: 30 }), '+30min');
  assert.equal(formatDelayShort({ delayDays: 0, delayMinutes: 120 }), '+2h');
  assert.equal(formatDelayShort({ delayDays: 3 }), '+3d');
  assert.equal(formatDelayShort({ delayDays: 0 }), '');
});

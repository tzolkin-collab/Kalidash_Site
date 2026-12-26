import test from 'node:test';
import assert from 'node:assert/strict';
import { autoRuleName, buildRuleText, humanVars, ruleStageId, ruleTextPlain } from '../src/features/workflow/lib/ruleSentence.ts';

const act = (id: string, actionId = 'tarefa.criar', extra = {}) => ({ id, actionId, detail: '', delayDays: 0, ...extra });
const names = { action: () => ({ verb: 'Criar tarefa', main: 'Ligar' }) };

test('a regra vira duas frases: quando e então', () => {
  const t = buildRuleText(
    { triggerId: 'oportunidade.mudou_de_etapa', stageId: 's2', actions: [act('a1', 'tarefa.criar', { delayDays: 2 }), act('a2')] },
    { ...names, stage: 'Proposta', conditions: 'SE Tag é igual a "VIP"' },
  );
  assert.equal(ruleTextPlain(t), 'Quando uma oportunidade muda de etapa para Proposta, se Tag é igual a "VIP", então criar tarefa Ligar com prazo de 2 dias e criar tarefa Ligar');
});

test('webhook de entrada aparece pelo nome, e o apagado é avisado', () => {
  const step = { triggerId: 'webhook.recebido', webhookId: 'in1', actions: [act('a1')] };
  assert.match(ruleTextPlain(buildRuleText(step, { ...names, webhook: 'Compra paga' })), /um webhook é recebido de Compra paga/);
  assert.match(ruleTextPlain(buildRuleText(step, names)), /não existe mais/);
});

test('variáveis aparecem com nome legível', () => {
  assert.equal(humanVars('Ligar para {{lead.nome}} ({{custom.porte}})'), 'Ligar para [nome do lead] ([porte])');
});

test('regra sem nome recebe o que ela faz, sem passar de 80 letras', () => {
  assert.equal(autoRuleName(buildRuleText({ triggerId: 'lead.criado', actions: [act('a1')] }, names)), 'Criar tarefa Ligar');
  assert.ok(autoRuleName({ when: [], then: [{ text: 'x'.repeat(200) }] }).length <= 80);
});

test('cada regra cai na etapa certa do funil visual', () => {
  const stages = [
    { id: 'l', name: 'Novos', kind: 'LEAD' as const, color: '' }, { id: 'o', name: 'Proposta', kind: 'OPEN' as const, color: '' },
    { id: 'w', name: 'Ganho', kind: 'WON' as const, color: '' }, { id: 'x', name: 'Perdido', kind: 'LOST' as const, color: '' },
  ];
  const at = (s: object) => ruleStageId({ triggerId: '', ...s }, stages, [{ id: 'in1', stageId: 'w' }]);
  assert.equal(at({ triggerId: 'lead.criado' }), 'l');
  assert.equal(at({ triggerId: 'oportunidade.perdida' }), 'x');
  assert.equal(at({ triggerId: 'webhook.recebido', webhookId: 'in1' }), 'w');
  assert.equal(at({ triggerId: 'webhook.recebido' }), null);
  assert.equal(at({ triggerId: 'oportunidade.ganha', stageId: 'o' }), 'o');
  assert.equal(at({ triggerId: 'lead.criado', stageId: 'apagada' }), null);
});

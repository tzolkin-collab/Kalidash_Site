import test from 'node:test';
import assert from 'node:assert/strict';
import { moveField, moveToStep, nudgeField, visibleIn, type FormField, removeStep, stepTextDefs } from '../src/features/forms/lib/formsCore.ts';

const f = (key: string, step?: number, extra: Partial<FormField> = {}): FormField => ({ key, type: 'text', label: key, required: false, hidden: false, step, ...extra });
const order = (list: FormField[]) => list.map((x) => (x.step ? `${x.key}@${x.step}` : x.key)).join(' ');

test('moveField: põe antes ou depois do destino', () => {
  const list = [f('a'), f('b'), f('c'), f('d')];
  assert.equal(order(moveField(list, 'a', 'c', true)), 'b c a d');
  assert.equal(order(moveField(list, 'd', 'b', false)), 'a d b c');
});

test('moveField: sem mudança devolve a mesma lista', () => {
  const list = [f('a'), f('b'), f('c')];
  assert.equal(moveField(list, 'a', 'b', false), list);
  assert.equal(moveField(list, 'b', 'a', true), list);
  assert.equal(moveField(list, 'a', 'a', true), list);
  assert.equal(moveField(list, 'x', 'a', true), list);
});

test('moveField: em etapas, a pergunta assume a etapa do destino', () => {
  const list = [f('a', 1), f('b', 1), f('c', 2), f('d', 3)];
  assert.equal(order(moveField(list, 'a', 'c', true)), 'b@1 c@2 a@2 d@3');
  assert.equal(order(moveField(list, 'd', 'a', false)), 'd@1 a@1 b@1 c@2');
});

test('moveToStep: leva para o fim de outra etapa', () => {
  const list = [f('a', 1), f('b', 1), f('c', 3)];
  assert.equal(order(moveToStep(list, 'a', 2)), 'b@1 c@3 a@2');
  assert.equal(moveToStep(list, 'a', 1), list);
});

test('nudgeField: anda dentro da etapa e troca de etapa na ponta', () => {
  const list = [f('a', 1), f('b', 1), f('c', 2), f('d', 2)];
  assert.equal(order(nudgeField(list, 'a', 1, 2)), 'b@1 a@1 c@2 d@2');
  assert.equal(order(nudgeField(list, 'b', 1, 2)), 'a@1 b@2 c@2 d@2');
  assert.equal(order(nudgeField(list, 'c', -1, 2)), 'a@1 b@1 d@2 c@1');
  assert.equal(nudgeField(list, 'a', -1, 2), list);
  assert.equal(nudgeField(list, 'd', 1, 2), list);
  assert.equal(order(nudgeField([f('a'), f('b')], 'b', -1, 0)), 'b a');
});

test('visibleIn: só as perguntas à mostra da etapa', () => {
  const list = [f('a', 1), f('b', 1, { hidden: true }), f('c', 2)];
  assert.deepEqual(visibleIn(list, 1).map((x) => x.key), ['a']);
  assert.deepEqual(visibleIn([f('a'), f('b', undefined, { hidden: true })], 0).map((x) => x.key), ['a']);
});

test('stepTextDefs acompanha a quantidade de etapas', () => {
  const defs = [
    { key: 'title', label: 'Título', kind: 'text' as const, default: 'x' },
    { key: 'step1Title', group: 'Etapas', label: 'Etapa 1: título', kind: 'text' as const, default: 'Um' },
    { key: 'step2Title', group: 'Etapas', label: 'Etapa 2: título', kind: 'text' as const, default: 'Dois' },
    { key: 'next', label: 'Botão', kind: 'text' as const, default: 'Continuar' },
  ];
  assert.deepEqual(stepTextDefs(defs, 1).map((d) => d.key), ['title', 'step1Title', 'step1Text', 'next']);
  const three = stepTextDefs(defs, 3);
  assert.deepEqual(three.map((d) => d.key), ['title', 'step1Title', 'step2Title', 'step1Text', 'step2Text', 'step3Title', 'step3Text', 'next']);
  assert.equal(three.find((d) => d.key === 'step3Title')?.default, 'Etapa 3');
  assert.equal(three.find((d) => d.key === 'step3Title')?.group, 'Etapas');
});

test('removeStep junta as perguntas na etapa anterior e sobe as de baixo', () => {
  const f = (key: string, step: number) => ({ key, type: 'text' as const, label: key, required: false, hidden: false, step });
  const fields = [f('a', 1), f('b', 2), f('c', 3)];
  const texts = { step1Title: 'Um', step2Title: '', step3Title: 'Três', other: 'fica' };
  const defaults = { step1Title: 'P1', step2Title: 'P2', step3Title: 'P3' };

  const mid = removeStep(fields, texts, defaults, 2, 3);
  assert.deepEqual(mid.fields.map((x) => [x.key, x.step]), [['a', 1], ['b', 1], ['c', 2]]);
  assert.deepEqual(mid.texts, { step1Title: 'Um', step2Title: 'Três', other: 'fica', step2Text: '' });

  const first = removeStep(fields, texts, defaults, 1, 3);
  assert.deepEqual(first.fields.map((x) => [x.key, x.step]), [['a', 1], ['b', 1], ['c', 2]]);
  assert.equal(first.texts.step1Title, 'P2'); // a 2ª etapa não tinha título próprio: sobe com o padrão dela
  assert.equal(first.texts.step2Title, 'Três');

  assert.equal(removeStep(fields, texts, defaults, 1, 1).fields, fields);
});

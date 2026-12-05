import test from 'node:test';
import assert from 'node:assert/strict';
import { formAnswersOf, reusedForm } from '../src/features/crm/lib/formAnswers.ts';

test('formAnswersOf: lê as respostas válidas e ignora o resto', () => {
  assert.deepEqual(formAnswersOf(undefined), []);
  assert.deepEqual(formAnswersOf({ formAnswers: 'x' }), []);
  assert.deepEqual(
    formAnswersOf({ formAnswers: [{ key: 'company', label: ' Empresa ', value: 'Kalidash' }, { label: 'Cargo', value: ' ' }, null, { label: 3, value: 'x' }, { label: 'Objetivos', value: 'A; B' }] }),
    [{ key: 'company', label: 'Empresa', value: 'Kalidash' }, { key: undefined, label: 'Objetivos', value: 'A; B' }],
  );
});

test('reusedForm: só com a marca gravada pela API', () => {
  assert.equal(reusedForm({ formReused: true }), true);
  assert.equal(reusedForm({ formReused: 'sim' }), false);
  assert.equal(reusedForm(undefined), false);
});

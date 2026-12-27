import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// D34 / B-16: a tela Automações não pode mostrar números nem logs inventados. O módulo importa a store do app
// (sem extensão, que o Node não resolve), então a guarda lê o texto-fonte.
const src = readFileSync(new URL('../src/features/email/mocks/automations.ts', import.meta.url), 'utf8');
const page = readFileSync(new URL('../src/features/email/pages/Automations.tsx', import.meta.url), 'utf8');

test('as automações de exemplo não trazem contagem nem data de execução inventadas', () => {
  assert.equal(/runs:\s*[1-9]/.test(src), false);
  assert.equal(/lastRun:/.test(src), false);
});

test('o registro de execuções começa vazio (sem logs fabricados)', () => {
  assert.match(src, /runsStore = createStore<RunEntry\[\]>\(\[\]\)/);
  assert.equal(/renata\.moura/.test(src), false);
});

test('a tela Automações não importa nem exibe automações mock (automationsStore)', () => {
  assert.equal(/automationsStore/.test(page), false);
  assert.equal(/runsStore/.test(page), false);
  assert.equal(/Nova automação/.test(page), false);
});

test('todo modelo de regra aparece em algum assunto da galeria, e todo assunto aponta para modelo que existe', () => {
  const steps = readFileSync(new URL('../src/features/workflow/components/StepsEditor.tsx', import.meta.url), 'utf8');
  const recipes = [...steps.matchAll(/^ {4}id: '([\w-]+)',\r?\n {4}title:/gm)].map((m) => m[1]);
  const topics = steps.slice(steps.indexOf('RECIPE_TOPICS'), steps.indexOf('RULE_RECIPES: RuleRecipe[]'));
  const listed = [...topics.matchAll(/recipes: \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'([\w-]+)'/g)].map((x) => x[1]));
  assert.ok(recipes.length >= 12);
  assert.deepEqual([...new Set(listed)].sort(), [...recipes].sort());
});

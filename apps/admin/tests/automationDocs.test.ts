import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchDocs } from '../src/features/docs/data/index.ts';

// Automações de funil e webhooks: a Documentação cobre a equipe e os devs, e o navegador não repete o que o
// servidor executa (events.ts lê o status de /api/automations/status).

test('Documentação acha os capítulos de automações e webhooks', () => {
  assert.ok(searchDocs('webhook simpla', 'team').some((d) => d.id === 'automacoes-e-webhooks'));
  assert.ok(searchDocs('x-kalidash-signature', 'dev').some((d) => d.id === 'dev-automacoes-webhooks'));
});

test('o motor do navegador pula os passos de funil quando o servidor os executa', () => {
  const src = readFileSync(new URL('../src/shared/lib/events.ts', import.meta.url), 'utf8');
  assert.match(src, /stepsOnServer = server\.mode === 'api' && !!server\.status\?\.funnel && server\.status\.serverEvents\.includes\(eventId\)/);
  assert.match(src, /for \(const p of stepsOnServer \? \[\] : pipelines\)/);
});

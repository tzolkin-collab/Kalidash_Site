import test from 'node:test';
import assert from 'node:assert/strict';
import { projectDestination, projectDestinations } from '../src/features/traffic/lib/linkDestinations.ts';

test('endereço do projeto vira destino como a API grava', () => {
  assert.equal(projectDestination('https://Evento.Kalidash.events'), 'https://evento.kalidash.events/');
  assert.equal(projectDestination(' https://lp.com.br/inscricao?utm_source=velho&ref=a '), 'https://lp.com.br/inscricao?ref=a');
  assert.equal(projectDestination('javascript:alert(1)'), '');
  assert.equal(projectDestination('lp.com.br'), '');
});

test('projetos conectados viram opções, sem repetir nem os inválidos', () => {
  const out = projectDestinations([
    { id: 'a', name: 'Evento Kalidash', url: 'https://evento.kalidash.events' },
    { id: 'b', name: 'Cópia', url: 'https://evento.kalidash.events/' },
    { id: 'c', name: 'Quebrado', url: 'sem-esquema' },
  ]);
  assert.deepEqual(out, [{ id: 'a', name: 'Evento Kalidash', value: 'https://evento.kalidash.events/', host: 'evento.kalidash.events', campaign: 'evento_kalidash' }]);
});


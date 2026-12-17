import test from 'node:test';
import assert from 'node:assert/strict';
import { projectDestination, projectDestinations } from '../src/features/traffic/lib/linkDestinations.ts';

test('endereço do projeto vira destino como a API grava', () => {
  assert.equal(projectDestination('https://Evento.Kalidash.events'), 'https://evento.kalidash.events/');
  assert.equal(projectDestination(' https://lp.com.br/inscricao?utm_source=velho&ref=a '), 'https://lp.com.br/inscricao?ref=a');
  assert.equal(projectDestination('https://lp.com.br/?b=2&a=1'), 'https://lp.com.br/?a=1&b=2');
  assert.equal(projectDestination('javascript:alert(1)'), '');
  assert.equal(projectDestination('lp.com.br'), '');
});

test('projetos conectados viram opções, sem repetir nem os inválidos', () => {
  const out = projectDestinations([
    { id: 'a', name: 'Evento Kalidash', url: 'https://evento.kalidash.events', pipelineId: 'p1' },
    { id: 'b', name: 'Cópia', url: 'https://evento.kalidash.events/' },
    { id: 'c', name: 'Quebrado', url: 'sem-esquema' },
    { id: 'd', name: 'LP sem funil', url: 'https://lp.com.br', pipelineId: null },
  ]);
  assert.deepEqual(out, [
    { id: 'a', name: 'Evento Kalidash', value: 'https://evento.kalidash.events/', host: 'evento.kalidash.events', campaign: 'evento_kalidash', noFunnel: false },
    { id: 'd', name: 'LP sem funil', value: 'https://lp.com.br/', host: 'lp.com.br', campaign: 'lp_sem_funil', noFunnel: true },
  ]);
});


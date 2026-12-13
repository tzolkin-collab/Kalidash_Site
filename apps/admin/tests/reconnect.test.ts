import test from 'node:test';
import assert from 'node:assert/strict';
import { createReconnector } from '../src/shared/lib/reconnect.ts';

// Sem window/document no node:test: o reconector precisa funcionar só com os timers.
// Os atrasos reais (5s/15s/45s) são trocados por milissegundos para o teste não dormir.
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FAST = [10, 20, 30];

test('falha transitória volta a tentar sozinha (sem depender de F5)', async () => {
  let tentativas = 0;
  const r = createReconnector(async () => { tentativas += 1; }, FAST);
  r.schedule();
  assert.equal(tentativas, 0, 'não tenta na hora: espera o backoff');
  await tick(40);
  assert.equal(tentativas, 1, 'tentou sozinha depois do primeiro atraso');
  r.clear();
});

test('clear() para de tentar: é o caso do 404 (recurso desligado por flag)', async () => {
  let tentativas = 0;
  const r = createReconnector(async () => { tentativas += 1; }, FAST);
  r.schedule();
  r.clear();
  await tick(40);
  assert.equal(tentativas, 0, 'desligado por flag não gera tentativa nenhuma');
});

test('schedule() repetido não acumula timers nem dispara em rajada', async () => {
  let tentativas = 0;
  const r = createReconnector(async () => { tentativas += 1; }, FAST);
  r.schedule();
  r.schedule();
  r.schedule();
  await tick(40);
  assert.equal(tentativas, 1, 'três pedidos, uma tentativa só');
  r.clear();
});

test('o backoff cresce e as tentativas cronometradas acabam (não insiste para sempre)', async () => {
  let tentativas = 0;
  const r = createReconnector(async () => { tentativas += 1; }, FAST);
  for (let i = 0; i < 6; i++) { r.schedule(); await tick(60); }
  assert.equal(tentativas, FAST.length, 'exatamente 3 tentativas cronometradas, e para');
  r.clear();
});

test('clear() zera o backoff: a próxima queda recomeça do atraso curto', async () => {
  let tentativas = 0;
  const r = createReconnector(async () => { tentativas += 1; }, FAST);
  for (let i = 0; i < 6; i++) { r.schedule(); await tick(60); }
  assert.equal(tentativas, 3);
  r.clear();                      // reconectou
  r.schedule();                   // caiu de novo mais tarde
  await tick(40);
  assert.equal(tentativas, 4, 'o contador reiniciou: volta a tentar em vez de ficar travado');
  r.clear();
});

test('uma tentativa lenta não é atropelada por outra em paralelo', async () => {
  let emVoo = 0;
  let pico = 0;
  const r = createReconnector(async () => {
    emVoo += 1; pico = Math.max(pico, emVoo);
    await tick(50);
    emVoo -= 1;
  }, [10, 10, 10]);
  for (let i = 0; i < 4; i++) { r.schedule(); await tick(15); }
  await tick(80);
  assert.equal(pico, 1, 'nunca duas tentativas ao mesmo tempo');
  r.clear();
});

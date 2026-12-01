import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DAYS, lastDays, monthCells, periodLabel, presets, rangeOf, spanDays } from '../src/features/traffic/lib/period.ts';
import { addDays, dayBR, todayBR } from '../src/shared/lib/day.ts';

test('hoje no Brasil vira o dia anterior até as 3h UTC', () => {
  assert.equal(todayBR(new Date('2026-12-01T02:30:00Z')), '2026-11-30');
  assert.equal(todayBR(new Date('2026-12-01T03:30:00Z')), '2026-12-01');
});

test('dias e períodos', () => {
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(lastDays(7, '2026-11-30'), { from: '2026-11-24', to: '2026-11-30' });
  assert.equal(spanDays({ from: '2026-11-24', to: '2026-11-30' }), 7);
});

test('rangeOf põe em ordem e corta acima do máximo', () => {
  assert.deepEqual(rangeOf('2026-11-20', '2026-11-02'), { from: '2026-11-02', to: '2026-11-20' });
  const long = rangeOf('2026-01-01', '2026-11-30');
  assert.equal(long.to, '2026-11-30');
  assert.equal(spanDays(long), MAX_DAYS);
});

test('atalhos de período', () => {
  const p = Object.fromEntries(presets('2026-11-30').map((x) => [x.id, x.period]));
  assert.deepEqual(p.month, { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(p.lastMonth, { from: '2026-10-01', to: '2026-10-31' });
  assert.equal(spanDays(p['90']), 90);
});

test('casas do mês começam na segunda', () => {
  const nov = monthCells(2026, 10); // novembro de 2026 começa num domingo
  assert.equal(nov.slice(0, 6).every((c) => c === null), true);
  assert.equal(nov[6], '2026-11-01');
  assert.equal(nov.length % 7, 0);
  assert.equal(nov.filter(Boolean).length, 30);
});

test('rótulo do período', () => {
  assert.equal(periodLabel({ from: '2026-11-01', to: '2026-11-15' }), '1 – 15 de nov. de 2026');
  assert.equal(periodLabel({ from: '2026-10-28', to: '2026-11-03' }), '28 de out. – 3 de nov. de 2026');
  assert.equal(periodLabel({ from: '2025-12-20', to: '2026-01-05' }), '20 de dez. de 2025 – 5 de jan. de 2026');
});

test('dia do Brasil de um instante, qualquer que seja o fuso da máquina', () => {
  assert.equal(dayBR('2026-11-30T02:59:00Z'), '2026-11-29');
  assert.equal(dayBR('2026-11-30T03:00:00Z'), '2026-11-30');
  assert.equal(dayBR(Date.UTC(2026, 0, 1, 1)), '2025-12-31');
});

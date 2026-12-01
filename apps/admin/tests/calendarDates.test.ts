import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays,
  addMonths,
  formatMonthTitle,
  isoToDateKey,
  monthGrid,
  parseDateKey,
  toDateKey,
  weekDays,
} from '../src/shared/components/calendar/calendarDates.ts';

test('toDateKey e parseDateKey mantêm o dia local sem deslocamento de fuso', () => {
  const d = parseDateKey('2026-12-01');
  assert.equal(toDateKey(d), '2026-12-01');
  assert.equal(d.getHours(), 12);
});

test('isoToDateKey aceita data simples, ISO completo e rejeita vazios ou datas zeradas', () => {
  assert.equal(isoToDateKey('2026-12-15'), '2026-12-15');
  assert.equal(isoToDateKey('2026-12-15T12:00:00Z'), toDateKey(new Date('2026-12-15T12:00:00Z')));
  assert.equal(isoToDateKey(''), null);
  assert.equal(isoToDateKey(undefined), null);
  assert.equal(isoToDateKey('0001-01-01T00:00:00Z'), null);
});

test('addDays e addMonths lidam com virada de mês e ano', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(addMonths(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(addMonths(2026, 0, -1), { year: 2025, month: 11 });
});

test('monthGrid começa no domingo, fecha semanas completas e marca hoje/fora do mês', () => {
  // Dezembro de 2026 começa numa terça-feira (dia 1 = ter, então domingo anterior é 29/11)
  const cells = monthGrid(2026, 11, '2026-12-10');
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].key, '2026-11-29');
  assert.equal(cells[0].inMonth, false);
  assert.equal(cells[2].key, '2026-12-01');
  assert.equal(cells[2].inMonth, true);
  assert.equal(cells.find((c) => c.key === '2026-12-10')?.isToday, true);
  assert.equal(cells.filter((c) => c.isToday).length, 1);

  // Fevereiro de 2026 (28 dias, dia 1 é domingo) -> 28 células exatas
  const feb = monthGrid(2026, 1, '2026-02-01');
  assert.equal(feb.length, 28);
  assert.equal(feb[0].key, '2026-02-01');
  assert.equal(feb[27].key, '2026-02-28');
});

test('weekDays devolve 7 dias consecutivos de domingo a sábado', () => {
  const days = weekDays('2026-12-02', '2026-12-02'); // quarta
  assert.equal(days.length, 7);
  assert.equal(days[0].key, '2026-11-29');
  assert.equal(days[6].key, '2026-12-05');
  assert.equal(days[3].isToday, true);
  assert.match(formatMonthTitle(2026, 11), /Dezembro 2026/i);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { changeRatio, changeTone, formatChange, formatNumber, formatPct } from '../src/shared/lib/format.ts';

test('changeRatio: sem anterior ou anterior zerado não tem base', () => {
  assert.equal(changeRatio(15, 10), 0.5);
  assert.equal(changeRatio(0, 10), -1);
  assert.equal(changeRatio(5, 0), null);
  assert.equal(changeRatio(5, undefined), null);
  assert.equal(changeRatio(undefined, 5), null);
  assert.equal(changeRatio(5, null), null);
});

test('formatChange e changeTone concordam com o número mostrado', () => {
  assert.equal(formatChange(0.25), '+25%');
  assert.equal(changeTone(0.25), 'up');
  assert.equal(formatChange(-0.08), '−8%');
  assert.equal(changeTone(-0.08), 'down');
  // −0,3% aparece como 0%: sem sinal e sem cor (antes saía "−0%" em vermelho no Dashboard).
  assert.equal(formatChange(-0.003), '0%');
  assert.equal(changeTone(-0.003), 'flat');
  assert.equal(formatChange(0.004), '0%');
  assert.equal(changeTone(0.004), 'flat');
  assert.equal(formatChange(12.345), '+1.235%');
  assert.equal(formatChange(null), '—');
  assert.equal(changeTone(null), 'flat');
});

test('formatNumber e formatPct mostram "—" quando a fonte não entregou', () => {
  assert.equal(formatNumber(1234), '1.234');
  assert.equal(formatNumber(null), '—');
  assert.equal(formatNumber(undefined), '—');
  assert.equal(formatNumber(Number.NaN), '—');
  assert.equal(formatPct(0.125), '12,5%');
  assert.equal(formatPct(0.125, 0), '13%');
  assert.equal(formatPct(null), '—');
});

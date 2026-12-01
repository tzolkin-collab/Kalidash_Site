import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hexToHsv, hsvToHex, normalizeHex } from '../src/shared/lib/color.ts';

test('normalizeHex normaliza hex de 3 e 6 dígitos e rejeita entradas inválidas', () => {
  assert.equal(normalizeHex('#635BFF'), '#635bff');
  assert.equal(normalizeHex('  0ea5e9 '), '#0ea5e9');
  assert.equal(normalizeHex('#F0A'), '#ff00aa');
  assert.equal(normalizeHex('transparent'), null);
  assert.equal(normalizeHex('#12345'), null);
  assert.equal(normalizeHex('zzzzzz'), null);
});

test('hexToHsv e hsvToHex preservam cores puras, neutras e paletas do admin', () => {
  for (const hex of ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#635bff', '#0ea5e9', '#efedff', '#475569']) {
    assert.equal(hsvToHex(hexToHsv(hex)), hex);
  }
  assert.deepEqual(hexToHsv('#ffffff'), { h: 0, s: 0, v: 100 });
  assert.deepEqual(hexToHsv('#000000'), { h: 0, s: 0, v: 0 });
  assert.equal(hsvToHex({ h: 360, s: 100, v: 100 }), '#ff0000');
});

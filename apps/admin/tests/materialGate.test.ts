import assert from 'node:assert/strict';
import test from 'node:test';
import { GATE_FALLBACK, gatePlaceholders, mayBeTransparent } from '../src/features/materials/lib/materialGate.ts';

test('placeholder da tela de acesso: os textos do formulário escolhido', () => {
  assert.deepEqual(
    gatePlaceholders({ title: 'Baixe o diagnóstico', text: 'Dois minutos.', submit: 'Quero o material' }),
    { title: 'Baixe o diagnóstico', text: 'Dois minutos.', button: 'Quero o material' },
  );
});

test('formulário sem texto (ou API fora do ar) cai no padrão do site', () => {
  assert.deepEqual(gatePlaceholders(undefined), GATE_FALLBACK);
  assert.deepEqual(gatePlaceholders({}), GATE_FALLBACK);
  assert.deepEqual(gatePlaceholders({ title: '   ', submit: '' }), GATE_FALLBACK);
});

test('capa que pode vir sem fundo: PNG, WebP, AVIF, GIF e SVG', () => {
  for (const ok of ['image/png', 'image/webp', 'image/avif', 'image/gif', 'image/svg+xml', 'mockup.PNG', 'https://cdn.x/blog/a-1.webp']) {
    assert.equal(mayBeTransparent(ok), true, ok);
  }
  for (const no of ['image/jpeg', 'foto.jpg', 'https://cdn.x/blog/a.jpeg', 'https://cdn.x/a.jpg?v=png', '', null, undefined]) {
    assert.equal(mayBeTransparent(no), false, String(no));
  }
});

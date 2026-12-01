import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, galleryHeroHtml, oneLine } from '../src/features/blog/lib/text.ts';

test('título e resumo ficam numa linha só (Enter e texto colado viram espaço)', () => {
  assert.equal(oneLine('Primeira linha\nSegunda'), 'Primeira linha Segunda');
  assert.equal(oneLine('Colado  \r\n\r\n  do Word'), 'Colado do Word');
  // o espaço digitado no fim fica: a pessoa ainda está escrevendo
  assert.equal(oneLine('Como medir '), 'Como medir ');
});

test('escapeHtml', () => {
  assert.equal(escapeHtml('P&D <beta> "x"'), 'P&amp;D &lt;beta&gt; &quot;x&quot;');
});

test('topo da galeria: texto escapado e uma linha do título por <br>', () => {
  const html = galleryHeroHtml({ eyebrow: ' O BLOG ', title: 'P&D\n na era <dos> agentes ', description: 'A & B' });
  assert.equal(html, '<p>O BLOG</p><h1>P&amp;D<br>na era &lt;dos&gt; agentes</h1><div>A &amp; B</div>');
});

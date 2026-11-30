import { test } from 'node:test';
import assert from 'node:assert/strict';
import { belongsTo, captionWithLink, formatLabel, placementTip } from '../src/features/traffic/lib/creativeRules.ts';

test('o ID do criativo fecha o utm_content, sem pegar outro parecido', () => {
  assert.ok(belongsTo('stories_cr7k2m9q', 'cr7k2m9q'));
  assert.ok(belongsTo('cr7k2m9q', 'cr7k2m9q'));
  assert.ok(!belongsTo('stories_xcr7k2m9q', 'cr7k2m9q'));
  assert.ok(!belongsTo('cr7k2m9q_stories', 'cr7k2m9q'));
});

test('nome do formato', () => {
  assert.equal(formatLabel('carrossel'), 'Carrossel');
  assert.equal(formatLabel('outro'), 'outro');
});

test('texto para colar e dica por lugar', () => {
  assert.equal(captionWithLink('  Olá  ', 'https://x/l/a'), 'Olá\n\nhttps://x/l/a');
  assert.equal(captionWithLink('', 'https://x/l/a'), 'https://x/l/a');
  assert.match(placementTip('ig-stories'), /adesivo/);
  assert.equal(placementTip('li-post'), '');
});

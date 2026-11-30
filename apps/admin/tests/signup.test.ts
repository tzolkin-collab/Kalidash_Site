import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formSourceOf, parseSource, signupKind, signupOf } from '../src/shared/lib/signup.ts';

// Mesmos casos da API (signup_test.go): a leitura do admin e a da API não podem divergir.
const vectors = JSON.parse(
  readFileSync(new URL('../../api/internal/newsletter/testdata/signup_vectors.json', import.meta.url), 'utf8'),
) as { cases: { in: string; newsletter: boolean; placement: string; material: string; kind: string }[] };

test('origem do formulário: mesmos casos da API', () => {
  assert.ok(vectors.cases.length > 0);
  for (const c of vectors.cases) {
    const s = parseSource(c.in);
    assert.deepEqual({ ...s, kind: signupKind(s) }, { newsletter: c.newsletter, placement: c.placement, material: c.material, kind: c.kind }, c.in);
  }
});

test('lead: formSource primeiro, nome da fonte em lead antigo, etiqueta Newsletter conta', () => {
  assert.equal(formSourceOf({ sourceName: 'Site — x', customData: { formSource: 'blog-newsletter-topo' } }), 'blog-newsletter-topo');
  assert.equal(formSourceOf({ sourceName: 'Site — blog-newsletter-material-guia', customData: {} }), 'blog-newsletter-material-guia');
  assert.equal(formSourceOf({ sourceName: 'Site — home', customData: {} }), '');
  assert.deepEqual(signupOf({ sourceName: 'Manual', customData: {}, tags: ['Newsletter'] }), { newsletter: true, placement: 'outro', material: '' });
  assert.equal(signupOf({ sourceName: 'Manual', customData: {}, tags: [] }).newsletter, false);
});

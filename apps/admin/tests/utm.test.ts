import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { campaignKey, normalizeUTM } from '../src/shared/lib/utm.ts';

// Mesmos casos da API (text_test.go): a convenção de UTMs do admin e a da API não podem divergir.
const vectors = JSON.parse(
  readFileSync(new URL('../../api/internal/platform/text/testdata/utm_vectors.json', import.meta.url), 'utf8'),
) as { cases: { in: string; utm: string; key: string }[] };

test('UTM: mesmos casos da API (gravação e identidade da campanha)', () => {
  assert.ok(vectors.cases.length > 0);
  for (const c of vectors.cases) {
    assert.equal(normalizeUTM(c.in), c.utm, `utm de ${JSON.stringify(c.in)}`);
    assert.equal(campaignKey(c.in), c.key, `key de ${JSON.stringify(c.in)}`);
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ADMIN_HOST, OLD_ADMIN_HOST, apiBase } from '../src/shared/lib/adminHost.ts';

type Redirect = { source: string; destination: string; permanent: boolean; has: { type: string; value: string }[] };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('no endereço oficial a API é ele mesmo; fora dele vale o que veio no build', () => {
  assert.equal(apiBase(ADMIN_HOST, `https://${OLD_ADMIN_HOST}`), `https://${ADMIN_HOST}`);
  assert.equal(apiBase('localhost', undefined), 'http://localhost:8080');
  assert.equal(apiBase('previa.vercel.app', 'https://x.com'), 'https://x.com');
  assert.equal(apiBase(undefined, undefined), 'http://localhost:8080');
});

test('login e telas do endereço antigo vão para o oficial, sem mexer no que as LPs usam', () => {
  const { redirects } = JSON.parse(read('../vercel.json')) as { redirects: Redirect[] };
  for (const r of redirects) {
    assert.deepEqual(r.has, [{ type: 'host', value: OLD_ADMIN_HOST }], `${r.source} só pode valer no endereço antigo`);
    assert.equal(r.destination, `https://${ADMIN_HOST}${r.source}`);
    assert.equal(r.permanent, false);
  }
  // Só o login: as telas passam pelo index.html, que leva as preferências; e LPs já instaladas usam /api e /connect.js
  // do endereço antigo.
  assert.deepEqual(redirects.map((r) => r.source), ['/auth/google/login', '/auth/google/callback']);
  assert.ok(read('../index.html').includes(`location.hostname === '${OLD_ADMIN_HOST}'`));
});

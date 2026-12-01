import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { API_PATHS } from '../pwaRoutes.ts';

// O service worker do admin responde com o app toda navegação que não estiver em API_PATHS. Uma rota que a Vercel
// manda para a API e que fique fora da lista abre "Não existe nada em …" no navegador de quem já tem o admin
// instalado, como o /oauth/authorize em 01/12. A API confere o outro lado (TestAdminVercelRepassaRotasDaAPI).

type Rewrite = { source: string; destination: string };
const vercel = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'vercel.json'), 'utf8')) as { rewrites: Rewrite[] };
const denied = (path: string) => API_PATHS.some((r) => r.test(path));
/** Um endereço concreto que cai na regra da Vercel: /oauth/:path* vira /oauth/authorize. */
const sample = (source: string) => source.replace(/:path\*$/, 'authorize');

test('toda rota que a Vercel repassa à API passa direto pelo service worker, com ou sem busca', () => {
  const toApi = vercel.rewrites.filter((r) => /^https?:\/\//.test(r.destination));
  assert.ok(toApi.length >= 5, 'o vercel.json deveria repassar /api, /auth, /oauth, /.well-known e /connect.js');
  for (const r of toApi) {
    const path = sample(r.source);
    assert.ok(denied(path), `${r.source} vai para a API, mas o service worker abriria o app em ${path}`);
    assert.ok(denied(`${path}?client_id=kmcp_c_x&state=y`), `${r.source} com busca também precisa ir à API`);
  }
});

test('as páginas do app continuam abrindo pelo service worker', () => {
  const pages = vercel.rewrites.filter((r) => r.destination === '/index.html').map((r) => r.source);
  for (const path of [...pages, '/', '/autorizar-agente?client_id=kmcp_c_x', '/blog/a1', '/apis', '/authors', '/oauth', '/connect.json']) {
    assert.ok(!denied(path), `${path} é página do app e não pode ser barrada`);
  }
});

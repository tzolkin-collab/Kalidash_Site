import test from 'node:test';
import assert from 'node:assert/strict';
import { byNetwork, byPlace, conversion, placeOf, share, totals } from '../src/features/traffic/lib/organicCompare.ts';
import type { CampaignLink } from '../src/features/traffic/lib/campaignLinks.ts';

const link = (source: string, content: string, clicks: number, leads?: number): CampaignLink => ({
  id: `${source}-${content}`, code: 'x', destination: '/', utm_source: source, utm_medium: 'social', utm_campaign: 'guia', utm_content: content, utm_term: '',
  label: '', clicks, leads, createdBy: 'a',
});

// Recorte dos canais de campaignLinks.ts (o arquivo carrega o cliente HTTP, que não roda no Node).
const CH = [
  { source: 'instagram', network: 'Instagram', content: 'bio', place: 'Link da bio' },
  { source: 'instagram', network: 'Instagram', content: 'stories', place: 'Stories (figurinha de link)' },
  { source: 'linkedin', network: 'LinkedIn', content: 'post', place: 'Post' },
];

const links = [
  link('instagram', 'stories_cr1', 40, 4),
  link('instagram', 'stories', 10, 1),
  link('instagram', 'bio', 30),
  link('linkedin', 'post_cr1', 20, 6),
  link('newsletter', 'rodape', 5, 0),
];

test('lugar pela convenção do utm_content', () => {
  assert.equal(placeOf(CH, link('instagram', 'stories_cr1', 0)), 'Stories (figurinha de link)');
  assert.equal(placeOf(CH, link('instagram', 'bio', 0)), 'Link da bio');
  assert.equal(placeOf(CH, link('instagram', 'storiesx', 0)), 'Outro lugar');
});

test('por canal soma links, cliques e leads e ordena por leads', () => {
  const rows = byNetwork(CH, links);
  assert.deepEqual(rows.map((r) => [r.network, r.links, r.clicks, r.leads]), [['LinkedIn', 1, 20, 6], ['Instagram', 3, 80, 5], ['Newsletter', 1, 5, 0]]);
  assert.deepEqual(totals(rows), { links: 5, clicks: 105, leads: 11 });
});

test('por lugar junta as peças do mesmo lugar', () => {
  const ig = byPlace(CH, links).filter((r) => r.source === 'instagram');
  assert.deepEqual(ig.map((r) => [r.place, r.clicks, r.leads]), [['Stories (figurinha de link)', 50, 5], ['Link da bio', 30, 0]]);
});

test('conversão e participação', () => {
  assert.equal(conversion({ clicks: 20, leads: 5 }), 0.25);
  assert.equal(conversion({ clicks: 0, leads: 0 }), null);
  assert.equal(share(5, 20), 0.25);
  assert.equal(share(5, 0), 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { byCreative, byNetwork, conversion, inPeriod, placeOf, totals } from '../src/features/traffic/lib/organicCompare.ts';
import { changeRatio as change } from '../src/shared/lib/format.ts';
import type { CampaignLink } from '../src/features/traffic/lib/campaignLinks.ts';

const link = (source: string, content: string, clicks: number, leads?: number, signups?: number): CampaignLink => ({
  id: `${source}-${content}`, code: 'x', destination: '/', utm_source: source, utm_medium: 'social', utm_campaign: 'guia', utm_content: content, utm_term: '',
  label: '', clicks, leads, signups, createdBy: 'a',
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
  link('newsletter', 'rodape', 5, 0, 3),
];

test('lugar pela convenção do utm_content', () => {
  assert.equal(placeOf(CH, link('instagram', 'stories_cr1', 0)), 'Stories (figurinha de link)');
  assert.equal(placeOf(CH, link('instagram', 'bio', 0)), 'Link da bio');
  assert.equal(placeOf(CH, link('instagram', 'storiesx', 0)), 'Outro lugar');
});

test('por canal soma links, cliques, leads e inscrições e ordena por leads', () => {
  const rows = byNetwork(CH, links);
  assert.deepEqual(rows.map((r) => [r.network, r.links, r.clicks, r.leads, r.signups]), [['LinkedIn', 1, 20, 6, 0], ['Instagram', 3, 80, 5, 0], ['Newsletter', 1, 5, 0, 3]]);
  assert.deepEqual(totals(rows), { links: 5, clicks: 105, leads: 11, signups: 3 });
});

test('empate em leads e cliques: quem tem mais links vem antes', () => {
  const rows = byNetwork(CH, [link('a', 'x', 10, 1), link('b', 'x', 10, 1), link('b', 'y', 0, 0)]);
  assert.deepEqual(rows.map((r) => r.source), ['b', 'a']);
});

test('conversão: inscrição não entra no clique → lead', () => {
  assert.equal(conversion({ clicks: 20, leads: 5 }), 0.25);
  assert.equal(conversion({ clicks: 0, leads: 0 }), null);
});

test('período troca os totais pelos números do período', () => {
  const p = inPeriod(links, { 'instagram-bio': { clicks: 3, leads: 1, signups: 2 } });
  assert.deepEqual(p.map((l) => [l.id, l.clicks, l.leads, l.signups]).slice(1, 3), [['instagram-stories', 0, 0, 0], ['instagram-bio', 3, 1, 2]]);
  assert.equal(p.length, links.length);
});

test('variação contra o anterior', () => {
  assert.equal(change(15, 10), 0.5);
  assert.equal(change(5, 10), -0.5);
  assert.equal(change(5, 0), null);
  assert.equal(change(undefined, 10), null);
});

test('criativos de um canal, cada lugar separado', () => {
  const extra = [...links, link('instagram', 'bio_cr1', 5, 1), link('instagram', 'bio_cr2', 2)];
  const rows = byCreative(CH, extra, [{ id: 'cr1', title: 'Guia' }, { id: 'cr2', title: 'Post' }], 'instagram', { 'instagram-stories_cr1': { clicks: 20, leads: 0 } });
  assert.deepEqual(rows.map((r) => [r.id, r.links, r.clicks, r.leads]), [['cr1', 2, 45, 5], ['cr2', 1, 2, 0], ['', 2, 40, 1]]);
  assert.equal(rows[0].creative?.title, 'Guia');
  assert.deepEqual(rows[0].parts.map((p) => [p.place, p.clicks, p.prevClicks]), [['Stories (figurinha de link)', 40, 20], ['Link da bio', 5, 0]]);
  assert.equal(rows[2].creative, null);
  assert.equal(byCreative(CH, extra, [], 'tiktok').length, 0);
});

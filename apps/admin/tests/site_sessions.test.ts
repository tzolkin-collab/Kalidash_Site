import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoSessions, describeEvent, duration, filterSessions, isPartial, sessionChannel, sessionStats, timeline } from '../src/features/analytics/lib/sessions.ts';
import type { SiteSession } from '../src/features/analytics/lib/sessions.ts';

const base = (o: Partial<SiteSession>): SiteSession => ({
  id: 's_x', visitorId: 'v_x', newVisitor: true, startedAt: '2026-12-01T12:00:00.000Z', lastSeenAt: '2026-12-01T12:01:00.000Z',
  device: 'celular', browser: 'Chrome', landingPath: '/', referrer: '', origin: {}, pages: [], events: [], step: 'visita',
  formName: '', formStep: '', converted: '', leadEventId: '', durationSecs: 60, live: false, ...o,
});

test('canal da visita usa a mesma regra dos leads', () => {
  assert.equal(sessionChannel(base({ origin: { utm_source: 'google', utm_medium: 'cpc' } })).key, 'google_ads');
  assert.equal(sessionChannel(base({ origin: { gclid: '1' } })).key, 'google_ads');
  assert.equal(sessionChannel(base({ origin: { utm_source: 'instagram', utm_medium: 'social' } })).group, 'organico');
  assert.equal(sessionChannel(base({ referrer: 'https://www.google.com/' })).key, 'busca');
  assert.equal(sessionChannel(base({ origin: { fbclid: '1' }, referrer: 'https://l.instagram.com/' })).group, 'organico');
  assert.equal(sessionChannel(base({})).key, 'direto');
});

test('lead parcial: começou o formulário e não enviou', () => {
  assert.equal(isPartial(base({ step: 'formulario' })), true);
  assert.equal(isPartial(base({ step: 'enviou', converted: 'lead' })), false);
  assert.equal(isPartial(base({ step: 'cta' })), false);
});

test('contas da aba: funil acumulado, canais, formulários e visitantes', () => {
  const list = [
    base({ id: 'a', visitorId: 'v1', step: 'enviou', converted: 'lead', formName: 'diagnostico', origin: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'busca' }, pages: [{ path: '/', at: '', secs: 30 }, { path: '/diagnostico', at: '', secs: 90 }], durationSecs: 120 }),
    base({ id: 'b', visitorId: 'v1', newVisitor: false, step: 'formulario', formName: 'diagnostico', durationSecs: 60, live: true }),
    base({ id: 'c', visitorId: 'v2', step: 'cta', durationSecs: 5, pages: [{ path: '/blog', at: '', secs: 5 }], landingPath: '/blog' }),
    base({ id: 'd', visitorId: 'v3', durationSecs: 3 }),
  ];
  const s = sessionStats(list);
  assert.equal(s.sessions, 4);
  assert.equal(s.visitors, 3);
  assert.deepEqual(s.funnel.map((f) => f.reached), [4, 3, 2, 1]);
  assert.equal(s.partial, 1);
  assert.equal(s.live, 1);
  assert.equal(s.bounces, 2);
  assert.deepEqual(s.forms, [{ key: 'diagnostico', started: 2, sent: 1 }]);
  assert.deepEqual(s.campaigns, [{ key: 'busca', sessions: 1, sent: 1 }]);
  const google = s.channels.find((c) => c.key === 'google_ads')!;
  // foi direto ao formulário: não clicou em CTA
  assert.deepEqual([google.sessions, google.cta, google.forms, google.sent], [1, 0, 1, 1]);
  assert.equal(filterSessions(list, 'parciais').length, 1);
  assert.equal(filterSessions(list, 'todas', 'direto').length, 3);
});

test('linha do tempo em ordem e eventos em português', () => {
  const items = timeline(base({
    pages: [{ path: '/', at: '2026-12-01T12:00:00.000Z', secs: 10 }, { path: '/diagnostico', at: '2026-12-01T12:00:20.000Z', secs: 40 }],
    events: [{ name: 'cta_click', at: '2026-12-01T12:00:19.000Z', data: { label: 'Agendar', href: '/diagnostico' } }, { name: 'form_start', at: '2026-12-01T12:00:20.000Z', data: { form: 'diagnostico' } }],
  }));
  assert.deepEqual(items.map((i) => (i.kind === 'page' ? i.path : i.name)), ['/', 'cta_click', '/diagnostico', 'form_start']);
  assert.equal(describeEvent({ name: 'form_step', data: { form: 'diagnostico', step: 'empresa' } }), 'Chegou à etapa Empresa do formulário Diagnóstico (página)');
  assert.equal(describeEvent({ name: 'form_error', data: { field: 'email,phone' } }), 'Erro de preenchimento em email, phone');
});

test('duração legível e sessões de exemplo válidas', () => {
  assert.equal(duration(45), '45 s');
  assert.equal(duration(200), '3 min 20 s');
  assert.equal(duration(3900), '1 h 05 min');
  assert.ok(demoSessions().length > 0);
});

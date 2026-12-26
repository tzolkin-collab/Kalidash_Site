import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byLanding } from '../src/features/analytics/lib/acquisitionMetrics.ts';
import type { Outcome } from '../src/features/analytics/lib/acquisitionMetrics.ts';
import { sessionStats } from '../src/features/analytics/lib/sessions.ts';
import type { SiteSession } from '../src/features/analytics/lib/sessions.ts';
import { channelSpend, paidTotals, totalSpend } from '../src/features/analytics/lib/spend.ts';
import { deliveryLayers } from '../src/features/analytics/lib/trackingHealth.ts';
import { firstRows } from '../src/features/dashboard/lib/commercialMetrics.ts';
import { joinCrm } from '../src/features/traffic/lib/paidJoin.ts';
import { METRICS, byLevel, creativeGroups, sum, withoutCrm } from '../src/features/traffic/lib/paidMedia.ts';
import type { AdRow } from '../src/features/traffic/lib/paidMedia.ts';

const metric = (id: string) => METRICS.find((m) => m.id === id)!;
const ad = (x: Partial<AdRow> = {}): AdRow => ({
  date: '2026-11-10', accountId: '1', accountName: 'Conta', campaignId: 'c', campaignName: 'Diagnóstico', campaignStatus: 'ACTIVE', campaignBudget: 5000,
  adsetId: 's', adsetName: 'S', adsetStatus: 'ACTIVE', adId: '111', adName: 'Stories', adStatus: 'ACTIVE', creativeId: 'cr', format: 'video',
  spend: 100, impressions: 1000, clicks: 1, pageViews: 1, views3s: 0, leads: 0, qualified: 0, sales: 0, revenue: 0, ...x,
});

test('plataforma que falhou fica fora do gasto e dos leads pagos, em vez de valer R$ 0', () => {
  const r = { from: '', to: '', configured: { meta: true, google: true }, errors: { meta: 'token vencido' }, campaigns: [{ platform: 'google' as const, id: '1', name: 'marca', spendCents: 100000, impressions: 0, clicks: 0 }] };
  const ch = (key: string, qualified: number) => ({ key, label: key, group: 'pago' as const, leads: 9, qualified, opps: 0, pipelineCents: 0, won: 0, wonCents: 0, lost: 0 });
  assert.equal(channelSpend(r, 'meta_ads'), undefined);
  assert.equal(totalSpend(r, 'meta_ads'), undefined);
  assert.equal(totalSpend(r), 100000);
  assert.equal(paidTotals([ch('meta_ads', 10), ch('google_ads', 5)], r).qualified, 5);
  assert.equal(totalSpend({ ...r, campaigns: [], errors: { meta: 'x', google: 'y' } }), undefined);
  assert.equal(totalSpend(r, 'linkedin_ads', true), undefined);
  assert.equal(totalSpend(r, 'org_instagram'), 0);
});

test('página de entrada do site não soma com a de um projeto conectado', () => {
  const o = (landing_page: string, projectId?: string) => ({ lead: { origin: 'INBOUND', customData: { attribution: { landing_page }, projectId } }, channel: { key: 'x', label: 'x', group: 'direto' }, qualified: false, hasOpp: false, pipelineCents: 0, won: false, wonCents: 0, lost: false }) as unknown as Outcome;
  assert.deepEqual(byLanding([o('https://www.kalidash.com/'), o('https://lp.cliente.com/', 'prj')]).map((r) => r.label).sort(), ['/', 'lp.cliente.com']);
});

test('visita: CTA só com clique, e cada formulário com o próprio envio', () => {
  const at = '2026-12-01T12:00:00.000Z';
  const ev = (name: string, form?: string) => ({ name, at, data: form ? { form } : undefined });
  const s = { id: 'a', visitorId: 'v', newVisitor: true, startedAt: at, lastSeenAt: at, device: '', browser: '', landingPath: '/', referrer: '', origin: {}, pages: [], events: [ev('form_start', 'newsletter_blog'), ev('signup'), ev('form_start', 'diagnostico')], step: 'enviou', formName: 'diagnostico', formStep: '', converted: 'signup', leadEventId: '', durationSecs: 60, live: false } as unknown as SiteSession;
  const st = sessionStats([s]);
  assert.equal(st.ctaClicks, 0);
  assert.equal(st.channels[0].cta, 0);
  assert.deepEqual(st.forms, [{ key: 'newsletter_blog', started: 1, sent: 1 }, { key: 'diagnostico', started: 1, sent: 0 }]);
});

test('conversões offline: a falha de um destino não some atrás do outro', () => {
  const c = (layer: 'meta' | 'ga4', status: string, count: number) => ({ name: 'Purchase', layer, status, count });
  const off = (...x: ReturnType<typeof c>[]) => deliveryLayers(x)[2];
  assert.equal(off(c('meta', 'failed', 3), c('ga4', 'skipped', 3)).status, 'Com falhas');
  assert.equal(off(c('meta', 'failed', 3), c('ga4', 'sent', 3)).status, 'Com falhas');
  assert.equal(off(c('meta', 'skipped', 3)).status, 'Sem credencial');
  assert.equal(off(c('meta', 'sent', 3), c('ga4', 'sent', 3)).status, 'Entregando');
});

test('lead orgânico com os mesmos nomes não vira lead do anúncio; pelo ID continua valendo', () => {
  const lead = (utm_content: string, key: string, group: string, utm_medium: string) => ({ lead: { createdAt: '2026-11-10T15:00:00', customData: { attribution: { utm_content, utm_campaign: 'diagnostico', utm_medium } } }, channel: { key, label: key, group }, qualified: false, hasOpp: false, pipelineCents: 0, won: false, wonCents: 0, lost: false }) as unknown as Outcome;
  const p = { from: '2026-11-01', to: '2026-11-30' };
  assert.equal(joinCrm([ad()], [lead('stories', 'org_instagram', 'organico', 'social')], p).rows[0].leads, 0);
  assert.equal(joinCrm([ad()], [lead('stories', 'google_ads', 'pago', 'cpc')], p).rows[0].leads, 0);
  assert.equal(joinCrm([ad()], [lead('stories', 'meta_ads', 'pago', 'paid_social')], p).rows[0].leads, 1);
  assert.equal(joinCrm([ad()], [lead('111', 'org_instagram', 'organico', 'social')], p).rows[0].leads, 1);
});

test('sem o CRM, leads e lucro são desconhecidos, e o gasto continua', () => {
  const t = sum(withoutCrm([ad()]));
  assert.equal(metric('spend').value(t), 100);
  for (const id of ['leads', 'cpl', 'sales', 'revenue', 'profit', 'roas', 'roi', 'margin']) assert.equal(metric(id).value(t), null, id);
});

test('campanha: anúncio apagado não decide a situação; Hook só divide por impressão de vídeo', () => {
  const gone = ad({ adId: '1', creativeId: '', campaignStatus: 'PAUSED', campaignBudget: undefined, format: 'image', impressions: 9000 });
  const [row] = byLevel([gone, ad({ views3s: 300 })], 'campaign');
  assert.deepEqual([row.status, row.budget], ['ACTIVE', 5000]);
  assert.equal(metric('hook').value(row), 0.3);
  assert.equal(byLevel([gone], 'campaign')[0].status, undefined);
});

test('criativos sem ID têm chaves próprias', () => {
  const g = creativeGroups([ad({ adId: '1', adName: 'Um', creativeId: '' }), ad({ adId: '2', adName: 'Dois', creativeId: '' })]);
  assert.equal(new Set(g.map((x) => x.key)).size, 2);
  assert.ok(g.every((x) => x.key));
});

test('lista cortada vira "Outros" sem perder a soma nem a ordem', () => {
  const rows = [5, 4, 3].map((n) => ({ label: `L${n}`, count: 1, cents: n }));
  assert.deepEqual(firstRows(rows, 2).map((r) => [r.label, r.cents]), [['L5', 5], ['L4', 4], ['Outros', 3]]);
});

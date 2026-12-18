import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelOf } from '../src/features/analytics/lib/channels.ts';
import { PAID_PRESETS } from '../src/features/traffic/lib/paidPresets.ts';
import { normalizeUTM } from '../src/shared/lib/utm.ts';

const channel = (utm_source: string, utm_medium: string) =>
  channelOf({ origin: 'INBOUND', sourceName: 'Site', customData: { attribution: { utm_source, utm_medium } } }, 'last');

test('presets pagos: Meta, Google, TikTok e YouTube viram mídia paga', () => {
  const keys = Object.fromEntries(PAID_PRESETS.map((p) => [p.source, channel(p.source, p.medium)]));
  assert.equal(keys.meta.key, 'meta_ads');
  assert.equal(keys.google.key, 'google_ads');
  assert.equal(keys.tiktok.key, 'pago_tiktok');
  assert.equal(keys.youtube.key, 'pago_youtube');
  for (const c of Object.values(keys)) assert.equal(c.group, 'pago');
});

test('presets pagos: medium segue a convenção e o tema normaliza', () => {
  assert.deepEqual(PAID_PRESETS.map((p) => p.medium), ['paid_social', 'cpc', 'paid_social', 'cpc']);
  for (const p of PAID_PRESETS) {
    assert.ok(normalizeUTM('Diagnóstico_202612') && p.content && p.source);
  }
});


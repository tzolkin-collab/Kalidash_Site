import assert from 'node:assert/strict';
import test from 'node:test';
import { extractAttributionRows, extractMaterialOrigin } from '../src/features/crm/lib/opportunityOrigin.ts';

test('extractAttributionRows lê UTMs e ignora cookies internos', () => {
  const rows = extractAttributionRows({
    attribution: {
      utm_source: 'meta_ads',
      utm_campaign: 'diagnostico-q4',
      landing_page: '/diagnostico',
      _fbp: 'fb.1.123',
      _fbc: 'fb.1.456',
      utm_term: '   ',
    },
    match: { ip: '1.2.3.4' },
  });
  assert.deepEqual(rows, [
    { key: 'utm_campaign', label: 'Campanha', value: 'diagnostico-q4' },
    { key: 'utm_source', label: 'Origem (UTM)', value: 'meta_ads' },
    { key: 'landing_page', label: 'Página de entrada', value: '/diagnostico' },
  ]);
  assert.deepEqual(extractAttributionRows(undefined), []);
});

test('extractMaterialOrigin retorna slug e código quando presentes', () => {
  assert.deepEqual(extractMaterialOrigin({ materialSlug: 'guia-ia', materialCode: 'agente7' }), {
    slug: 'guia-ia',
    code: 'agente7',
  });
  assert.equal(extractMaterialOrigin({ via: 'site' }), null);
});

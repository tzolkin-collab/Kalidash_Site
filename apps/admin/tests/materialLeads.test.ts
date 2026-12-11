import assert from 'node:assert/strict';
import test from 'node:test';
import type { Lead } from '../src/shared/domain.ts';
import {
  countsByMaterialCode,
  formatEmailsList,
  leadMaterialCode,
  leadMaterialSlug,
  leadsForMaterial,
} from '../src/features/materials/lib/materialLeads.ts';

const mkLead = (over: Partial<Lead> & Pick<Lead, 'id' | 'name' | 'email'>): Lead => ({
  pipelineId: 'q4',
  stageId: 'q4:novos',
  origin: 'INBOUND',
  sourceName: 'Site',
  tags: [],
  status: 'ACTIVE',
  wasSeen: false,
  createdAt: '2026-12-05T10:00:00Z',
  ...over,
});

test('leadMaterialSlug identifica slug via customData.materialSlug, formSource e sourceName', () => {
  assert.equal(leadMaterialSlug({ sourceName: 'Site', customData: { materialSlug: 'Guia-IA' } }), 'guia-ia');
  assert.equal(leadMaterialSlug({ sourceName: 'Site', customData: { formSource: 'site-material-agente-7-passos' } }), 'agente-7-passos');
  assert.equal(leadMaterialSlug({ sourceName: 'Site — site-material-claude-mercado' }), 'claude-mercado');
  assert.equal(leadMaterialSlug({ sourceName: 'Site — site-pagina-diagnostico' }), null);
});

test('leadMaterialCode lê materialCode e tag "Código ..."', () => {
  assert.equal(leadMaterialCode({ tags: [], customData: { materialCode: 'Agente 7' } }), 'agente7');
  assert.equal(leadMaterialCode({ tags: ['Material', 'Código 4syzmn'] }), '4syzmn');
  assert.equal(leadMaterialCode({ tags: ['Material'] }), null);
});

test('leadsForMaterial filtra, ordena por data e ignora arquivados', () => {
  const leads: Lead[] = [
    mkLead({ id: 'l1', name: 'Antigo', email: 'a@x.com', createdAt: '2026-12-01T10:00:00Z', customData: { materialSlug: 'guia-ia', materialCode: 'agente7' } }),
    mkLead({ id: 'l2', name: 'Novo', email: 'b@x.com', createdAt: '2026-12-06T10:00:00Z', customData: { materialSlug: 'guia-ia', materialCode: 'agente7' } }),
    mkLead({ id: 'l3', name: 'Arquivado', email: 'c@x.com', archivedAt: '2026-12-07T00:00:00Z', customData: { materialSlug: 'guia-ia' } }),
    mkLead({ id: 'l4', name: 'Outro', email: 'd@x.com', customData: { materialSlug: 'outro-material' } }),
  ];
  const got = leadsForMaterial(leads, 'guia-ia');
  assert.deepEqual(got.map((l) => l.id), ['l2', 'l1']);

  const buckets = countsByMaterialCode(got, ['agente7', 'vazio1']);
  assert.deepEqual(buckets.codes, [
    { code: 'agente7', count: 2, configured: true },
    { code: 'vazio1', count: 0, configured: true },
  ]);
  assert.equal(buckets.withoutCode, 0);
});

test('formatEmailsList remove duplicados preservando ordem', () => {
  assert.equal(
    formatEmailsList([{ email: 'ana@x.com' }, { email: 'ANA@x.com' }, { email: 'bruno@x.com' }, { email: '' }]),
    'ana@x.com, bruno@x.com',
  );
});

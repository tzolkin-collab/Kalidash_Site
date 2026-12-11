import assert from 'node:assert/strict';
import test from 'node:test';
import type { Lead } from '../src/shared/domain.ts';
import { leadsForSiteForm } from '../src/features/forms/lib/formSubmissions.ts';

const mkLead = (over: Partial<Lead> & Pick<Lead, 'id' | 'name' | 'email'>): Lead => ({
  pipelineId: 'q4',
  stageId: 'q4:novos',
  origin: 'INBOUND',
  sourceName: 'Site',
  tags: [],
  status: 'ACTIVE',
  wasSeen: false,
  createdAt: '2026-12-06T10:00:00Z',
  ...over,
});

test('leadsForSiteForm separa Diagnóstico, Material padrão e formulário customizado de material', () => {
  const materials = [
    { slug: 'guia-ia', formId: '' },
    { slug: 'kit-diretoria', formId: 'mat-exec' },
  ];
  const leads: Lead[] = [
    mkLead({ id: 'l-diag', name: 'Ana Diag', email: 'a@x.com', sourceName: 'Site — site-pagina-diagnostico' }),
    mkLead({ id: 'l-mat-def', name: 'Bruno Guia', email: 'b@x.com', customData: { materialSlug: 'guia-ia' } }),
    mkLead({ id: 'l-mat-cust', name: 'Carla Dir', email: 'c@x.com', customData: { materialSlug: 'kit-diretoria' } }),
    mkLead({ id: 'l-mat-old', name: 'Diego Antigo', email: 'd@x.com', customData: { formSource: 'site-material-removido' } }),
    mkLead({ id: 'l-arch', name: 'Arquivado', email: 'e@x.com', archivedAt: '2026-12-07T00:00:00Z', sourceName: 'Site — site-pagina-diagnostico' }),
  ];

  assert.deepEqual(leadsForSiteForm({ id: 'diagnostico' }, leads, materials).map((l) => l.id), ['l-diag']);
  assert.deepEqual(
    leadsForSiteForm({ id: 'material', skipAllowed: true }, leads, materials).map((l) => l.id),
    ['l-mat-def', 'l-mat-old'],
  );
  assert.deepEqual(
    leadsForSiteForm({ id: 'mat-exec', skipAllowed: true }, leads, materials).map((l) => l.id),
    ['l-mat-cust'],
  );
  assert.deepEqual(leadsForSiteForm({ id: 'newsletter' }, leads, materials), []);
});

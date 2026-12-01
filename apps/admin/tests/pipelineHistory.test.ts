import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeEntry, Company, Lead, Person, Pipeline } from '../src/shared/domain.ts';
import type { Note, Opportunity } from '../src/shared/types.ts';
import {
  GENERAL_PIPELINE_ID,
  buildPipelineHistoryGroups,
  resolveRelatedRecords,
} from '../src/features/crm/lib/pipelineHistory.ts';

const mkPipeline = (id: string, name: string, color: string): Pipeline => ({
  id,
  name,
  offer: name,
  stages: [
    { id: `${id}:lead`, name: 'Entrada', kind: 'LEAD', color },
    { id: `${id}:open`, name: 'Negociação', kind: 'OPEN', color },
    { id: `${id}:won`, name: 'Ganho', kind: 'WON', color },
  ],
  sources: [],
  requirements: [],
  counts: {},
  values: {},
  customFields: [],
  taskTags: [],
  qualifyRequires: [],
  steps: [],
});

const q4 = mkPipeline('q4', 'Q4 Sales', '#635bff');
const b2b = mkPipeline('b2b', 'Parcerias B2B', '#10b981');

const people: Person[] = [
  {
    id: 'p1',
    name: 'Ana Costa',
    email: 'ana@empresa.com',
    phone: '11999990000',
    extraEmails: [],
    extraPhones: [],
    tags: [],
    lifecycle: 'CLIENT',
    createdAt: '2026-10-01T10:00:00Z',
  },
];

const companies: Company[] = [
  {
    id: 'c1',
    name: 'Empresa Alpha',
    segment: 'Tech',
    status: 'ACTIVE',
    defaultContactId: 'p1',
    stakeholders: [{ personId: 'p1', description: 'Diretora', tag: 'Decisor' }],
    lifecycle: 'CLIENT',
    createdAt: '2026-10-01T10:00:00Z',
  },
];

const leads: Lead[] = [
  {
    id: 'l1',
    name: 'Ana Costa',
    email: 'ana@empresa.com',
    personId: 'p1',
    companyId: 'c1',
    pipelineId: 'q4',
    stageId: 'q4:lead',
    origin: 'INBOUND',
    sourceName: 'Site',
    tags: [],
    status: 'QUALIFIED',
    convertedOpportunityId: 'o1',
    wasSeen: true,
    createdAt: '2026-10-02T10:00:00Z',
  },
  {
    id: 'l2',
    name: 'Ana Costa (B2B)',
    email: 'ana@empresa.com',
    personId: 'p1',
    pipelineId: 'b2b',
    stageId: 'b2b:lead',
    origin: 'OUTBOUND',
    sourceName: 'Iago',
    tags: [],
    status: 'ACTIVE',
    wasSeen: true,
    createdAt: '2026-10-10T10:00:00Z',
  },
];

const opportunities: Opportunity[] = [
  {
    id: 'o1',
    title: 'Contrato Q4',
    value: 15000,
    stage: 'q4:won',
    priority: 'HIGH',
    tags: [],
    contactId: 'p1',
    companyId: 'c1',
    leadId: 'l1',
    created_at: '2026-10-03T10:00:00Z',
  },
  {
    id: 'o2',
    title: 'Parceria B2B',
    value: 8000,
    stage: 'b2b:open',
    priority: 'MEDIUM',
    tags: [],
    contactId: 'p1',
    companyId: 'c1',
    created_at: '2026-10-12T10:00:00Z',
  },
];

const history: ChangeEntry[] = [
  {
    id: 'h1',
    at: '2026-10-01T10:05:00Z',
    actor: 'Carol',
    entity: 'company',
    entityId: 'c1',
    entityName: 'Empresa Alpha',
    kind: 'edit',
    field: 'CNPJ',
    from: '(vazio)',
    to: '12.345.678/0001-90',
  },
  {
    id: 'h2',
    at: '2026-10-02T11:00:00Z',
    actor: 'Cezar',
    entity: 'lead',
    entityId: 'l1',
    entityName: 'Ana Costa',
    kind: 'qualify',
    note: 'Lead qualificado para Q4',
  },
  {
    id: 'h3',
    at: '2026-10-12T12:00:00Z',
    actor: 'Iago',
    entity: 'opportunity',
    entityId: 'o2',
    entityName: 'Parceria B2B',
    kind: 'edit',
    field: 'Valor',
    from: 'R$ 5.000',
    to: 'R$ 8.000',
  },
];

const notesByOppId: Record<string, Note[]> = {
  o1: [
    { id: 'n1', content: 'Proposta assinada no Q4', type: 'NOTE', created_at: '2026-10-04T14:00:00Z', authorName: 'Iago' },
  ],
  o2: [
    { id: 'n2', content: 'Alinhamento inicial B2B', type: 'CALL', created_at: '2026-10-13T15:00:00Z', authorName: 'Cezar' },
  ],
};

test('resolveRelatedRecords conecta pessoa, empresa, leads e oportunidades de todas as pipelines', () => {
  const fromClient = resolveRelatedRecords({
    scope: { kind: 'company', id: 'c1' },
    people,
    companies,
    leads,
    opportunities,
  });
  assert.equal(fromClient.leads.length, 2);
  assert.equal(fromClient.opportunities.length, 2);

  const fromOpp = resolveRelatedRecords({
    scope: { kind: 'opportunity', opp: opportunities[0] },
    people,
    companies,
    leads,
    opportunities,
  });
  assert.equal(fromOpp.leads.length, 2);
  assert.equal(fromOpp.opportunities.length, 2);
});

test('buildPipelineHistoryGroups categoriza alterações e anotações por pipeline com foco ordenado', () => {
  const related = resolveRelatedRecords({
    scope: { kind: 'opportunity', opp: opportunities[0] },
    people,
    companies,
    leads,
    opportunities,
  });

  const groups = buildPipelineHistoryGroups({
    history,
    notesByOppId,
    related,
    pipelines: [q4, b2b],
    focusPipelineId: 'q4',
  });

  assert.equal(groups.length, 3);
  assert.equal(groups[0].pipelineId, 'q4');
  assert.equal(groups[0].items.length, 2); // n1 + h2
  assert.equal(groups[0].items[0].id, 'note:o1:n1');
  assert.equal(groups[1].pipelineId, 'b2b');
  assert.equal(groups[1].items.length, 2); // n2 + h3
  assert.equal(groups[2].pipelineId, GENERAL_PIPELINE_ID);
  assert.equal(groups[2].items.length, 1); // h1
});

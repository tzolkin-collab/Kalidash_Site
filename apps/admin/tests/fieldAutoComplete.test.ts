import assert from 'node:assert/strict';
import test from 'node:test';
import type { Company, Lead, Person, Pipeline, TaskItem } from '../src/shared/domain.ts';
import type { Opportunity } from '../src/shared/types.ts';
import { findSatisfiedFieldTaskIds, isFieldRequirementSatisfied, resolveCheckedFieldKey } from '../src/features/workflow/lib/fieldAutoComplete.ts';

test('resolveCheckedFieldKey reconhece apenas FIELD conhecidos', () => {
  assert.equal(resolveCheckedFieldKey({ kind: 'ACTION', label: 'Informar CNPJ', fieldKey: 'cnpj' }), null);
  assert.equal(resolveCheckedFieldKey({ kind: 'FIELD', label: 'Qualquer', fieldKey: 'CNPJ' }), 'cnpj');
  assert.equal(resolveCheckedFieldKey({ kind: 'FIELD', label: 'Informar CNPJ' }), 'cnpj');
  assert.equal(resolveCheckedFieldKey({ kind: 'FIELD', label: 'Informar CPF' }), 'cpf');
  assert.equal(resolveCheckedFieldKey({ kind: 'FIELD', label: 'E-mail principal' }), 'email');
  assert.equal(resolveCheckedFieldKey({ kind: 'FIELD', label: 'WhatsApp' }), 'phone');
  assert.equal(resolveCheckedFieldKey({ kind: 'FIELD', label: 'Informar orçamento', fieldKey: 'orcamento' }), null);
});

const basePipeline: Pipeline = {
  id: 'g',
  name: 'Consultoria',
  offer: 'Consultoria',
  stages: [],
  sources: [],
  requirements: [
    { id: 'r-cnpj', stageId: 'g:ass', label: 'Informar CNPJ', tag: 'Dados', kind: 'FIELD', gate: 'ENTER', blocked: 0, overdue: 0 },
    { id: 'r-act', stageId: 'g:ass', label: 'Enviar contrato', tag: 'Comercial', kind: 'ACTION', gate: 'ENTER', blocked: 0, overdue: 0 },
    { id: 'r-orc', stageId: 'g:ass', label: 'Informar orçamento', tag: 'Dados', kind: 'FIELD', gate: 'NONE', blocked: 0, overdue: 0 },
  ],
  counts: {},
  values: {},
  customFields: [],
  taskTags: [],
  qualifyRequires: [],
  steps: [],
};

test('findSatisfiedFieldTaskIds conclui tarefas CNPJ sem tocar em ACTION ou FIELD desconhecido', () => {
  const companies: Company[] = [
    { id: 'c1', name: 'Acme', document: '11.222.333/0001-81', status: 'ACTIVE', stakeholders: [], lifecycle: 'LEAD', segment: 'Tech', createdAt: '2026-12-01T00:00:00Z' },
    { id: 'c2', name: 'Sem Doc', status: 'REVIEW', stakeholders: [], lifecycle: 'LEAD', segment: 'Tech', createdAt: '2026-12-01T00:00:00Z' },
  ];
  const people: Person[] = [];
  const leads: Lead[] = [
    { id: 'l1', name: 'Lead Com CNPJ', email: 'a@b.com', companyId: 'c1', pipelineId: 'g', stageId: 'g:ass', origin: 'INBOUND', sourceName: 'Site', tags: [], status: 'ACTIVE', wasSeen: false, createdAt: '2026-12-01T00:00:00Z' },
  ];
  const opportunities: Opportunity[] = [
    { id: 'o1', title: 'Opp Com CNPJ', value: 1000, stage: 'g:ass', priority: 'MEDIUM', tags: [], companyId: 'c1' },
    { id: 'o2', title: 'Opp Sem CNPJ', value: 1000, stage: 'g:ass', priority: 'MEDIUM', tags: [], companyId: 'c2' },
  ];
  const tasks: TaskItem[] = [
    { id: 't-opp-ok', entity: 'opportunity', entityId: 'o1', entityName: 'Opp Com CNPJ', title: 'Informar CNPJ', tag: 'Dados', source: 'requisito', requirementId: 'r-cnpj', done: false, createdAt: '2026-12-01T00:00:00Z' },
    { id: 't-lead-ok', entity: 'lead', entityId: 'l1', entityName: 'Lead Com CNPJ', title: 'Informar CNPJ', tag: 'Dados', source: 'requisito', requirementId: 'r-cnpj', done: false, createdAt: '2026-12-01T00:00:00Z' },
    { id: 't-co-ok', entity: 'company', entityId: 'c1', entityName: 'Acme', title: 'Informar CNPJ', tag: 'Dados', source: 'requisito', requirementId: 'r-cnpj', done: false, createdAt: '2026-12-01T00:00:00Z' },
    { id: 't-opp-empty', entity: 'opportunity', entityId: 'o2', entityName: 'Opp Sem CNPJ', title: 'Informar CNPJ', tag: 'Dados', source: 'requisito', requirementId: 'r-cnpj', done: false, createdAt: '2026-12-01T00:00:00Z' },
    { id: 't-action', entity: 'opportunity', entityId: 'o1', entityName: 'Opp Com CNPJ', title: 'Enviar contrato', tag: 'Comercial', source: 'requisito', requirementId: 'r-act', done: false, createdAt: '2026-12-01T00:00:00Z' },
    { id: 't-unknown', entity: 'opportunity', entityId: 'o1', entityName: 'Opp Com CNPJ', title: 'Informar orçamento', tag: 'Dados', source: 'requisito', requirementId: 'r-orc', done: false, createdAt: '2026-12-01T00:00:00Z' },
  ];

  const got = findSatisfiedFieldTaskIds(tasks, [basePipeline], { companies, people, leads, opportunities });
  assert.deepEqual(got, ['t-opp-ok', 't-lead-ok', 't-co-ok']);
});

// O gate não pode travar o que já está feito: com o CNPJ da empresa preenchido, o requisito de campo está cumprido e
// `gate.ts` o pula (sem criar tarefa), igual ao servidor em `gateFieldAlreadyFilled`.
test('isFieldRequirementSatisfied diz quando o requisito de campo já está cumprido', () => {
  const companies: Company[] = [
    { id: 'c1', name: 'Acme', document: '11.222.333/0001-81', status: 'ACTIVE', stakeholders: [], lifecycle: 'LEAD', segment: 'Tech', createdAt: '2026-12-01T00:00:00Z' },
    { id: 'c2', name: 'Sem Doc', status: 'REVIEW', stakeholders: [], lifecycle: 'LEAD', segment: 'Tech', createdAt: '2026-12-01T00:00:00Z' },
  ];
  const opportunities: Opportunity[] = [
    { id: 'o1', title: 'Com CNPJ', value: 1000, stage: 'g:neg', priority: 'MEDIUM', tags: [], companyId: 'c1' },
    { id: 'o2', title: 'Sem CNPJ', value: 1000, stage: 'g:neg', priority: 'MEDIUM', tags: [], companyId: 'c2' },
    { id: 'o3', title: 'Sem empresa', value: 1000, stage: 'g:neg', priority: 'MEDIUM', tags: [] },
  ];
  const ctx = { companies, people: [] as Person[], leads: [] as Lead[], opportunities };
  const [cnpj, acao, desconhecido] = basePipeline.requirements;

  assert.equal(isFieldRequirementSatisfied(cnpj, 'opportunity', 'o1', ctx), true, 'empresa com CNPJ cumpre o requisito');
  assert.equal(isFieldRequirementSatisfied(cnpj, 'opportunity', 'o2', ctx), false);
  assert.equal(isFieldRequirementSatisfied(cnpj, 'opportunity', 'o3', ctx), false, 'sem empresa não há CNPJ');
  assert.equal(isFieldRequirementSatisfied(cnpj, 'company', 'c1', ctx), true);
  assert.equal(isFieldRequirementSatisfied(acao, 'opportunity', 'o1', ctx), false, 'ACTION nunca é cumprida por campo');
  assert.equal(isFieldRequirementSatisfied(desconhecido, 'opportunity', 'o1', ctx), false, 'campo que não sabemos conferir continua travando');
});

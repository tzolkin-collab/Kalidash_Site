import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pipeline, TaskItem } from '../src/shared/domain.ts';
import {
  bucketOfTask,
  filterTasks,
  groupTasksBySchedule,
  groupTasksByStatus,
  resolveBlockingInfo,
  summarizeTasks,
} from '../src/features/workflow/lib/taskGrouping.ts';

const pipelines: Pipeline[] = [
  {
    id: 'p1',
    name: 'Vendas B2B',
    offer: 'Consultoria',
    stages: [
      { id: 'p1:prop', name: 'Proposta', kind: 'OPEN', color: '#f59e0b' },
      { id: 'p1:assin', name: 'Assinatura', kind: 'OPEN', color: '#3b82f6' },
    ],
    sources: [],
    requirements: [
      { id: 'r-cnpj', stageId: 'p1:assin', label: 'Informar CNPJ', tag: 'Dados', kind: 'FIELD', gate: 'ENTER', blocked: 0, overdue: 0 },
      { id: 'r-livre', stageId: 'p1:prop', label: 'Notas internas', tag: 'Comercial', kind: 'ACTION', gate: 'NONE', blocked: 0, overdue: 0 },
    ],
    counts: {},
    values: {},
    customFields: [],
    taskTags: ['Dados', 'Comercial'],
    qualifyRequires: [],
    steps: [],
  },
];

const TODAY = '2026-12-01';

const baseTasks: TaskItem[] = [
  { id: 't1', entity: 'opportunity', entityId: '10', entityName: 'Acme', title: 'Cobrar retorno', tag: 'Comercial', assignee: 'Carol Nunes', dueAt: '2026-11-28', done: false, status: 'TODO', source: 'manual', createdAt: '2026-11-20T10:00:00Z' },
  { id: 't2', entity: 'opportunity', entityId: '10', entityName: 'Acme', title: 'Informar CNPJ', tag: 'Dados', assignee: 'Iago Braz', dueAt: '2026-12-01', done: false, status: 'DOING', source: 'requisito', requirementId: 'r-cnpj', createdAt: '2026-11-25T10:00:00Z' },
  { id: 't3', entity: 'lead', entityId: 'l1', entityName: 'Renata', title: 'Agendar call', tag: 'Comercial', assignee: 'Carol Nunes', dueAt: '2026-12-05', done: false, status: 'BLOCKED', source: 'passo', createdAt: '2026-11-26T10:00:00Z' },
  { id: 't4', entity: 'lead', entityId: 'l2', entityName: 'Lumen', title: 'Revisar briefing', tag: 'Comercial', dueAt: '2026-12-20', done: false, status: 'TODO', source: 'manual', createdAt: '2026-11-27T10:00:00Z' },
  { id: 't5', entity: 'person', entityId: 'p1', entityName: 'João', title: 'Organizar pasta', tag: 'Comercial', done: false, status: 'TODO', source: 'manual', createdAt: '2026-11-28T10:00:00Z' },
  { id: 't6', entity: 'opportunity', entityId: '11', entityName: 'Tzolkin', title: 'Enviar contrato', tag: 'Dados', assignee: 'Carol Nunes', dueAt: '2026-11-30', done: true, doneAt: '2026-11-30T15:00:00Z', status: 'DONE', source: 'requisito', requirementId: 'r-livre', createdAt: '2026-11-20T10:00:00Z' },
];

test('bucketOfTask classifica atrasada, hoje, semana, adiante, sem prazo e concluída', () => {
  assert.equal(bucketOfTask(baseTasks[0], TODAY), 'overdue');
  assert.equal(bucketOfTask(baseTasks[1], TODAY), 'today');
  assert.equal(bucketOfTask(baseTasks[2], TODAY), 'week');
  assert.equal(bucketOfTask(baseTasks[3], TODAY), 'later');
  assert.equal(bucketOfTask(baseTasks[4], TODAY), 'nodate');
  assert.equal(bucketOfTask(baseTasks[5], TODAY), 'done');
});

test('resolveBlockingInfo reconhece apenas requisitos com gate ENTER ou EXIT', () => {
  const b = resolveBlockingInfo(baseTasks[1], pipelines);
  assert.deepEqual(b, { gate: 'ENTER', stageName: 'Assinatura', pipelineId: 'p1', pipelineName: 'Vendas B2B' });
  assert.equal(resolveBlockingInfo(baseTasks[5], pipelines), null);
  assert.equal(resolveBlockingInfo(baseTasks[0], pipelines), null);
});

test('summarizeTasks soma corretamente cada recorte', () => {
  const s = summarizeTasks(baseTasks, pipelines, TODAY);
  assert.deepEqual(s, { open: 5, overdue: 1, today: 1, week: 1, blocking: 1, done: 1 });
});

test('filterTasks aplica escopo, responsável, sem responsável, tag e busca', () => {
  const empty = { scope: 'open' as const, search: '', assignee: '', tag: '', source: '' as const, currentUserName: 'Carol Nunes' };
  assert.deepEqual(filterTasks(baseTasks, empty, pipelines, TODAY).map((t) => t.id), ['t1', 't2', 't3', 't4', 't5']);
  assert.deepEqual(filterTasks(baseTasks, { ...empty, scope: 'mine' }, pipelines, TODAY).map((t) => t.id), ['t1', 't3']);
  assert.deepEqual(filterTasks(baseTasks, { ...empty, scope: 'blocking' }, pipelines, TODAY).map((t) => t.id), ['t2']);
  assert.deepEqual(filterTasks(baseTasks, { ...empty, assignee: '__none__' }, pipelines, TODAY).map((t) => t.id), ['t4', 't5']);
  assert.deepEqual(filterTasks(baseTasks, { ...empty, scope: 'all', search: 'contrato' }, pipelines, TODAY).map((t) => t.id), ['t6']);
});

test('groupTasksBySchedule e groupTasksByStatus ordenam grupos e colunas', () => {
  const schedule = groupTasksBySchedule(baseTasks, TODAY);
  assert.deepEqual(schedule.map((g) => g.id), ['overdue', 'today', 'week', 'later', 'nodate', 'done']);

  const board = groupTasksByStatus(baseTasks);
  assert.deepEqual(board.map((c) => [c.status, c.tasks.map((t) => t.id)]), [
    ['TODO', ['t1', 't4', 't5']],
    ['DOING', ['t2']],
    ['BLOCKED', ['t3']],
    ['DONE', ['t6']],
  ]);
});

test('filterTasks separa homônimos por assigneeMemberId e mantém tarefa legada sem id', () => {
  const homonimos: TaskItem[] = [
    { id: 'h1', entity: 'lead', entityId: 'l1', entityName: 'A', title: 'Tarefa Ana 1', tag: 'Comercial', assignee: 'Ana Silva', assigneeMemberId: 'm1', done: false, status: 'TODO', source: 'manual', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'h2', entity: 'lead', entityId: 'l2', entityName: 'B', title: 'Tarefa Ana 2', tag: 'Comercial', assignee: 'Ana Silva', assigneeMemberId: 'm2', done: false, status: 'TODO', source: 'manual', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'h-legacy', entity: 'lead', entityId: 'l3', entityName: 'C', title: 'Tarefa legada', tag: 'Comercial', assignee: 'Ana Silva', done: false, status: 'TODO', source: 'manual', createdAt: '2026-12-01T10:00:00Z' },
  ];
  const nameOfMember = (id: string) => (id === 'm1' || id === 'm2' ? 'Ana Silva' : undefined);
  const base = { scope: 'open' as const, search: '', tag: '', source: '' as const, nameOfMember };
  assert.deepEqual(filterTasks(homonimos, { ...base, assignee: 'm1' }, pipelines, TODAY).map((t) => t.id), ['h1', 'h-legacy']);
  assert.deepEqual(filterTasks(homonimos, { ...base, assignee: 'm2' }, pipelines, TODAY).map((t) => t.id), ['h2', 'h-legacy']);
});

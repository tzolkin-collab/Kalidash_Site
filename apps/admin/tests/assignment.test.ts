import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lead, TaskItem, TeamMember } from '../src/shared/domain.ts';
import {
  ASSIGNMENT_LABEL,
  NO_OWNER,
  SLA_DEFAULT_MINUTES,
  SLA_MAX_MINUTES,
  assignmentOf,
  leadOwnerRef,
  matchesOwner,
  minutesLabel,
  ownerOptions,
  readSlaMinutes,
  roundRobinPool,
  slaMinutesOf,
  taskOwnerRef,
} from '../src/features/workflow/lib/assignment.ts';

// WP4-4: rodízio (D30), SLA de primeiro contato (D31) e filtro por responsável (D19).
// O contrato é o do `config` do funil na API: ver apps/api/lead_assignment.go e lead_sla.go.

const member = (id: string, name: string, role: TeamMember['role'], status: TeamMember['status'] = 'ACTIVE'): TeamMember =>
  ({ id, name, email: `${id}@exemplo.com`, role, status });

const team: TeamMember[] = [
  member('u1', 'Carol Nunes', 'ADMIN'),
  member('u2', 'Iago Braz', 'MANAGER'),
  member('u3', 'Vera Lima', 'SELLER'),
  member('u4', 'Bruno Alves', 'SELLER'),
  member('u5', 'Saiu da Casa', 'SELLER', 'DISABLED'),
  member('u6', 'Ainda Nao Entrou', 'SELLER', 'INVITED'),
];

test('assignment: ausente, vazio e inválido valem manual; só roundRobin liga o rodízio', () => {
  assert.equal(assignmentOf({}), 'manual');
  assert.equal(assignmentOf({ assignment: undefined }), 'manual');
  assert.equal(assignmentOf({ assignment: 'manual' }), 'manual');
  assert.equal(assignmentOf({ assignment: 'roundRobin' }), 'roundRobin');
  // valor estranho vindo de um funil antigo não deve virar rodízio sem ninguém pedir
  assert.equal(assignmentOf({ assignment: 'aleatorio' as 'manual' }), 'manual');
  assert.equal(ASSIGNMENT_LABEL.roundRobin, 'Rodízio entre os vendedores');
});

test('SLA: 0, ausente e fora da faixa caem no padrão de 60 minutos', () => {
  assert.equal(SLA_DEFAULT_MINUTES, 60);
  assert.equal(SLA_MAX_MINUTES, 10080);
  assert.equal(slaMinutesOf({}), 60);
  assert.equal(slaMinutesOf({ slaFirstContactMinutes: 0 }), 60);
  assert.equal(slaMinutesOf({ slaFirstContactMinutes: -5 }), 60);
  assert.equal(slaMinutesOf({ slaFirstContactMinutes: SLA_MAX_MINUTES + 1 }), 60);
  assert.equal(slaMinutesOf({ slaFirstContactMinutes: 15 }), 15);
  assert.equal(slaMinutesOf({ slaFirstContactMinutes: SLA_MAX_MINUTES }), SLA_MAX_MINUTES);
});

test('o campo de minutos só manda o que a API aceita (o resto é 422)', () => {
  assert.deepEqual(readSlaMinutes(''), {}); // em branco = volta ao padrão: o campo sai do payload
  assert.deepEqual(readSlaMinutes('   '), {});
  assert.deepEqual(readSlaMinutes('0'), {});
  assert.deepEqual(readSlaMinutes('90'), { value: 90 });
  assert.deepEqual(readSlaMinutes(' 90 '), { value: 90 });
  assert.deepEqual(readSlaMinutes(String(SLA_MAX_MINUTES)), { value: SLA_MAX_MINUTES });
  for (const bad of ['-5', '1,5', '1.5', 'abc', '30min', String(SLA_MAX_MINUTES + 1)]) {
    assert.ok(readSlaMinutes(bad).problem, `“${bad}” tinha de ser recusado antes de ir para a API`);
    assert.equal(readSlaMinutes(bad).value, undefined);
  }
});

test('minutesLabel fala como o aviso da API', () => {
  assert.equal(minutesLabel(45), '45 min');
  assert.equal(minutesLabel(60), '1 h');
  assert.equal(minutesLabel(90), '1 h 30 min');
  assert.equal(minutesLabel(SLA_MAX_MINUTES), '168 h');
});

test('rodízio: só Vendedor ativo entra; Gerente, Admin, desativado e convidado ficam fora', () => {
  assert.deepEqual(roundRobinPool(team).map((m) => m.id), ['u3', 'u4']);
  assert.deepEqual(roundRobinPool(team, []).map((m) => m.id), ['u3', 'u4']);
});

test('rodízio: com responsáveis no funil, só os vendedores dessa lista entram na vez', () => {
  assert.deepEqual(roundRobinPool(team, ['u4']).map((m) => m.id), ['u4']);
  // na lista mas sem ser vendedor ativo: continua fora (o Gerente e o desativado não recebem lead pelo rodízio)
  assert.deepEqual(roundRobinPool(team, ['u2', 'u5']).map((m) => m.id), []);
  assert.deepEqual(roundRobinPool(team, ['u2', 'u3']).map((m) => m.id), ['u3']);
});

const nameOf = (id: string) => team.find((m) => m.id === id)?.name;

const lead = (over: Partial<Lead>): Lead => ({
  id: 'l1', name: 'Renata', email: 'r@exemplo.com', pipelineId: 'q4', stageId: 'q4:novos', origin: 'INBOUND',
  sourceName: 'Formulário', tags: [], status: 'ACTIVE', wasSeen: false, createdAt: '2026-12-01T10:00:00Z', ...over,
});

const task = (over: Partial<TaskItem>): TaskItem => ({
  id: 't1', entity: 'lead', entityId: 'l1', entityName: 'Renata', title: 'Ligar', tag: '', done: false,
  source: 'manual', createdAt: '2026-12-01T10:00:00Z', ...over,
});

test('filtro por responsável: vazio passa tudo e o id da equipe é o que vale', () => {
  const vera = lead({ ownerId: 'u3', owner: 'Vera Lima' });
  const bruno = lead({ ownerId: 'u4' });
  assert.equal(matchesOwner('', leadOwnerRef(vera), nameOf), true);
  assert.equal(matchesOwner('u3', leadOwnerRef(vera), nameOf), true);
  assert.equal(matchesOwner('u4', leadOwnerRef(vera), nameOf), false);
  assert.equal(matchesOwner('u4', leadOwnerRef(bruno), nameOf), true);
});

test('filtro por responsável: “Sem responsável” é só quem não tem id nem o texto antigo', () => {
  assert.equal(matchesOwner(NO_OWNER, leadOwnerRef(lead({})), nameOf), true);
  assert.equal(matchesOwner(NO_OWNER, leadOwnerRef(lead({ owner: '   ' })), nameOf), true);
  assert.equal(matchesOwner(NO_OWNER, leadOwnerRef(lead({ ownerId: 'u3' })), nameOf), false);
  // registro antigo, só com o texto: tem dono, então NÃO é da fila do Gerente
  assert.equal(matchesOwner(NO_OWNER, leadOwnerRef(lead({ owner: 'Vera Lima' })), nameOf), false);
});

test('filtro por responsável: o texto antigo só vale quando não há id', () => {
  const legado = lead({ owner: 'vera lima' }); // sem ownerId, e com o nome em outra caixa
  assert.equal(matchesOwner('u3', leadOwnerRef(legado), nameOf), true);
  assert.equal(matchesOwner('u4', leadOwnerRef(legado), nameOf), false);
  // com id, o texto desencontrado não pode fazer o lead aparecer para a pessoa errada
  const trocado = lead({ ownerId: 'u4', owner: 'Vera Lima' });
  assert.equal(matchesOwner('u3', leadOwnerRef(trocado), nameOf), false);
  assert.equal(matchesOwner('u4', leadOwnerRef(trocado), nameOf), true);
  // pessoa que não está na equipe não casa por nome nenhum
  assert.equal(matchesOwner('u9', leadOwnerRef(legado), nameOf), false);
});

test('filtro por responsável: tarefa usa assigneeMemberId, com o texto assignee como legado', () => {
  assert.equal(matchesOwner('u3', taskOwnerRef(task({ assigneeMemberId: 'u3' })), nameOf), true);
  assert.equal(matchesOwner('u3', taskOwnerRef(task({ assignee: 'Vera Lima' })), nameOf), true);
  assert.equal(matchesOwner(NO_OWNER, taskOwnerRef(task({})), nameOf), true);
  assert.equal(matchesOwner(NO_OWNER, taskOwnerRef(task({ assigneeMemberId: 'u3' })), nameOf), false);
  assert.equal(matchesOwner('u4', taskOwnerRef(task({ assigneeMemberId: 'u3', assignee: 'Bruno Alves' })), nameOf), false);
});

test('a lista do filtro tem a equipe ativa e quem responde por registro na tela, em ordem', () => {
  const nomes = ownerOptions(team, []).map((m) => m.name);
  assert.deepEqual(nomes, ['Ainda Nao Entrou', 'Bruno Alves', 'Carol Nunes', 'Iago Braz', 'Vera Lima']);
  // quem saiu da equipe entra na lista só se ainda responde por algo que está na tela
  assert.ok(!ownerOptions(team, []).some((m) => m.id === 'u5'));
  assert.ok(ownerOptions(team, [{ memberId: 'u5' }]).some((m) => m.id === 'u5'));
  // id que não existe mais na equipe: aparece para dar como filtrar, sem fingir um nome
  assert.deepEqual(ownerOptions([], [{ memberId: 'u9' }]), [{ id: 'u9', name: 'Fora da equipe' }]);
  // o texto antigo sozinho não cria opção (não há id para filtrar)
  assert.deepEqual(ownerOptions([], [{ legacy: 'Alguém' }]), []);
});

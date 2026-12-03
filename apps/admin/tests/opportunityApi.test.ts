import test from 'node:test';
import assert from 'node:assert/strict';
import { asCreatedOpportunity } from '../src/features/crm/lib/opportunityApi.ts';

test('aceita uma oportunidade com id e título', () => {
  const o = { id: '1', title: 'Nova', value: 10, stage: 'INBOUND', priority: 'MEDIUM', tags: [] };
  assert.equal(asCreatedOpportunity(o), o);
});

test('recusa corpo de erro, nulo, lista e texto', () => {
  for (const bad of [{ error: 'gate' }, { id: 5, title: 'x' }, { id: '', title: 'x' }, { id: '1' }, null, undefined, [], 'erro', 42]) {
    assert.equal(asCreatedOpportunity(bad), null, JSON.stringify(bad));
  }
});

import { changeNote, mergeSaved, updateBody } from '../src/features/crm/lib/opportunityApi.ts';
import type { Opportunity } from '../src/shared/types.ts';

const base: Opportunity = { id: 'o1', title: 'Acme', value: 100, stage: 'q4:novos', priority: 'MEDIUM', tags: ['a'], contactId: 'p1', contactName: 'Ana', ownerMemberId: 'tm1', ownerName: 'Carol' };

test('o corpo do PUT leva id, título, valor e só o que mudou', () => {
  assert.deepEqual(updateBody(base, { priority: 'HIGH' }), { id: 'o1', title: 'Acme', value: 100, priority: 'HIGH' });
  assert.deepEqual(updateBody(base, { contactId: null }), { id: 'o1', title: 'Acme', value: 100, contactId: null });
  assert.equal('contactId' in updateBody(base, { title: 'Novo' }), false, 'não reenvia o vínculo que não mudou');
});

test('depois de salvar, o vínculo que o servidor omitiu fica vazio', () => {
  const saved = { id: 'o1', title: 'Acme', value: 100, priority: 'HIGH', tags: ['a', 'b'], stage: 'q4:novos' } as Opportunity;
  const m = mergeSaved(base, saved);
  assert.equal(m.contactId, undefined);
  assert.equal(m.contactName, undefined);
  assert.equal(m.ownerName, undefined);
  assert.equal(m.priority, 'HIGH');
  assert.deepEqual(m.tags, ['a', 'b']);
  assert.equal(m.stage, 'q4:novos');
  assert.equal(mergeSaved(base, null), base);
});

test('as anotações automáticas descrevem cada mudança', () => {
  const notes = changeNote({ priority: 'HIGH', tags: [], contactId: null, companyId: 'c1', ownerMemberId: 'tm2' }, { company: 'Acme', owner: 'Diego' });
  assert.deepEqual(notes, [
    'A prioridade foi alterada para Alta',
    'As tags foram alteradas para: nenhuma',
    'O contato foi removido',
    'A empresa passou a ser Acme',
    'O responsável passou a ser Diego',
  ]);
});

import { canEditOpportunity, proposalFileError } from '../src/features/crm/lib/opportunityApi.ts';
import { describeChange } from '../src/features/crm/lib/historyText.ts';

test('proposta: só PDF, não vazio e até 20 MB', () => {
  assert.equal(proposalFileError({ name: 'Proposta Acme.pdf', size: 1024, type: 'application/pdf' }), null);
  assert.equal(proposalFileError({ name: 'PROPOSTA.PDF', size: 1024, type: '' }), null, 'sem tipo informado vale a extensão');
  assert.match(proposalFileError({ name: 'proposta.docx', size: 10 }) ?? '', /não é PDF/);
  assert.match(proposalFileError({ name: 'falso.pdf', size: 10, type: 'text/html' }) ?? '', /não é PDF/);
  assert.match(proposalFileError({ name: 'grande.pdf', size: 20 * 1024 * 1024 + 1, type: 'application/pdf' }) ?? '', /20 MB/);
  assert.match(proposalFileError({ name: 'vazio.pdf', size: 0, type: 'application/pdf' }) ?? '', /vazio/);
});

test('quem pode anexar e excluir: leads:write sempre; opportunities:own só a dele', () => {
  const scopes = (list: string[]) => (s: string) => list.includes(s);
  const opp = { ownerMemberId: 'tm1' };
  assert.equal(canEditOpportunity(scopes(['leads:write']), opp, 'outra'), true);
  assert.equal(canEditOpportunity(scopes(['opportunities:own']), opp, 'tm1'), true);
  assert.equal(canEditOpportunity(scopes(['opportunities:own']), opp, 'tm2'), false);
  assert.equal(canEditOpportunity(scopes(['opportunities:own']), { ownerMemberId: undefined }, undefined), false);
  assert.equal(canEditOpportunity(scopes(['leads:read']), opp, 'tm1'), false, 'só ver não exclui');
});

test('a proposta salva vem do servidor; tirada, some da tela', () => {
  const withPdf = mergeSaved(base, { ...base, proposalUrl: 'https://cdn/p.pdf', proposalName: 'p.pdf', proposalSize: 10, proposalAt: '2026-12-02T10:00:00Z' });
  assert.equal(withPdf.proposalUrl, 'https://cdn/p.pdf');
  assert.equal(withPdf.proposalName, 'p.pdf');
  const without = mergeSaved(withPdf, { ...base });
  assert.equal(without.proposalUrl, undefined);
  assert.equal(without.proposalName, undefined);
});

test('a exclusão aparece no histórico como "Excluído"', () => {
  const d = describeChange({ id: 'h1', at: '2026-12-02T10:00:00Z', actor: 'Carol', entity: 'opportunity', entityId: 'o1', entityName: 'Acme', kind: 'delete', note: 'Excluída pelo pipeline' });
  assert.equal(d.title, 'Excluído');
  assert.equal(d.detail, 'Excluída pelo pipeline');
});

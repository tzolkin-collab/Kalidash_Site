import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectStatus, shortUrl, SITE_PROJECT_ID } from '../src/features/projects/lib/projectStatus.ts';

const p = (x: Partial<Parameters<typeof projectStatus>[0]> = {}) => ({ id: 'prj-1', pipelineId: 'p1', submissions: 3, forms: [{}], ...x });
const live = [{ env: 'live' }];

test('projeto completo com envios está recebendo; sem envios, aguarda', () => {
  assert.equal(projectStatus(p(), live).label, 'Recebendo');
  assert.equal(projectStatus(p({ submissions: 0 }), live).label, 'Aguardando envio');
});

test('o que impede o envio vem primeiro: funil, chave, formulário', () => {
  const vazio = p({ pipelineId: null, forms: [], submissions: 0 });
  assert.equal(projectStatus(vazio, []).step, 'pipeline');
  assert.equal(projectStatus({ ...vazio, pipelineId: 'p1' }, []).step, 'key');
  assert.equal(projectStatus({ ...vazio, pipelineId: 'p1' }, live).step, 'form');
});

test('chaves que não carregaram não viram "falta a chave"', () => {
  assert.equal(projectStatus(p(), undefined).label, 'Recebendo');
});

test('só chave de teste é aviso; envio pela API direta dispensa formulário cadastrado', () => {
  assert.equal(projectStatus(p(), [{ env: 'test' }]).label, 'Só em teste');
  assert.equal(projectStatus(p(), [{ env: 'test' }, { env: 'live' }]).label, 'Recebendo');
  assert.equal(projectStatus(p({ forms: [] }), live).label, 'Recebendo');
});

test('o site da Kalidash não usa chave nem seletor: não acusa falta de nenhum', () => {
  const site = p({ id: SITE_PROJECT_ID, forms: [] });
  assert.equal(projectStatus(site, []).label, 'Recebendo');
  assert.equal(projectStatus({ ...site, submissions: 0 }, []).label, 'Aguardando envio');
  assert.equal(projectStatus({ ...site, pipelineId: null }, []).label, 'Sem funil');
});

test('endereço curto', () => {
  assert.equal(shortUrl('https://www.kalidash.com/'), 'kalidash.com');
  assert.equal(shortUrl('https://summit.kalidash.com/inscricao'), 'summit.kalidash.com/inscricao');
});

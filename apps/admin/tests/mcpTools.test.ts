import test from 'node:test';
import assert from 'node:assert/strict';
import { filterTools } from '../src/features/access/lib/mcpTools.ts';

const tools = [
  { name: 'buscar_leads', title: 'Buscar leads', description: 'Lista leads do CRM.', scope: 'leads:read' },
  { name: 'enviar_edicao', title: 'Enviar edição da newsletter', description: 'Envia a edição para o público.', scope: 'automations:manage' },
  { name: 'publicar_artigo', title: 'Publicar artigo', description: 'Publica um artigo no site.', scope: 'blog:write' },
];

test('busca de ferramentas: nome, título, descrição ou permissão, sem acento e com várias palavras', () => {
  assert.equal(filterTools(tools, '').length, 3);
  assert.deepEqual(filterTools(tools, 'edicao').map((t) => t.name), ['enviar_edicao']);
  assert.deepEqual(filterTools(tools, 'BLOG:WRITE').map((t) => t.name), ['publicar_artigo']);
  assert.deepEqual(filterTools(tools, 'publica site').map((t) => t.name), ['publicar_artigo']);
  assert.deepEqual(filterTools(tools, 'leads nada'), []);
});

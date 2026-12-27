import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  ALL_DOCS,
  DEV_DOCS,
  DOC_AREAS,
  TEAM_DOCS,
  getAdjacentDocs,
  getDocById,
  searchDocs,
  BOOK_PARTS,
  chapterMark,
} from '../src/features/docs/data/index.ts';
import { CHAPTER_SCREENS, groupArt, screenSrc } from '../src/features/docs/pages/docsArt.ts';

test('docs contém capítulos válidos tanto para a equipe quanto para devs', () => {
  assert.ok(TEAM_DOCS.length >= 5);
  assert.ok(DEV_DOCS.length >= 5);
  assert.equal(ALL_DOCS.length, TEAM_DOCS.length + DEV_DOCS.length);

  const ids = new Set<string>();
  for (const doc of ALL_DOCS) {
    assert.match(doc.id, /^[a-z0-9-]+$/, `slug inválido: ${doc.id}`);
    assert.equal(ids.has(doc.id), false, `id duplicado: ${doc.id}`);
    ids.add(doc.id);
    assert.ok(doc.title.trim().length > 0);
    assert.ok(doc.summary.trim().length > 0);
    assert.ok(doc.blocks.length > 0, `sem blocos: ${doc.id}`);
  }
});

test('guia da equipe é organizado por área (sem separar por nomes de pessoas)', () => {
  for (const area of DOC_AREAS) {
    const docs = searchDocs('', 'team', area);
    assert.ok(docs.length >= 2, `esperava capítulos para a área ${area}`);
  }
  for (const doc of TEAM_DOCS) {
    assert.doesNotMatch(doc.title, /Carol|Iago|Cezar/i, `título não deve usar nome próprio: ${doc.title}`);
    assert.doesNotMatch(doc.summary, /Cezar/i, `resumo com grafia incorreta: ${doc.summary}`);
  }
});

test('getDocById resolve exatamente ou retorna ao início seguro', () => {
  assert.equal(getDocById('dev-connect-captura').id, 'dev-connect-captura');
  assert.equal(getDocById('guia-equipe').id, 'guia-equipe');
  assert.equal(getDocById('slug-inexistente').id, 'guia-equipe');
  assert.equal(getDocById(undefined).id, 'guia-equipe');
});

test('searchDocs normaliza acentos e encontra conteúdo de equipe e devs', () => {
  const qual = searchDocs('qualificacao', 'team');
  assert.ok(qual.some((d) => d.id === 'funil-leads-oportunidades'));

  assert.equal(searchDocs('webhooks', 'team')[0].id, 'automacoes-e-webhooks', 'título vem antes de citação no texto');

  const connect = searchDocs('connect.js', 'dev');
  assert.ok(connect.some((d) => d.id === 'dev-connect-captura'));

  const hist = searchDocs('aumentar reduzir pipelines', 'team');
  assert.ok(hist.some((d) => d.id === 'funil-leads-oportunidades'));
});

test('getAdjacentDocs navega dentro da mesma audiência', () => {
  const firstTeam = TEAM_DOCS[0];
  const adj = getAdjacentDocs(firstTeam);
  assert.equal(adj.prev, null);
  assert.equal(adj.next?.id, TEAM_DOCS[1].id);
});

test('o livro numera todo capítulo em sequência, e cada um tem a sua imagem', () => {
  const groups = new Set(BOOK_PARTS.map((p) => p.group));
  for (const doc of TEAM_DOCS) assert.ok(groups.has(doc.group), `grupo fora do sumário: ${doc.group}`);
  // Grupo que não está nas partes sumiria do livro inteiro: a contagem pega.
  assert.equal(TEAM_DOCS.length, 12);
  assert.deepEqual(TEAM_DOCS.map(chapterMark), TEAM_DOCS.map((_, i) => String(i + 1)));
  assert.deepEqual(DEV_DOCS.map(chapterMark), ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  for (const doc of ALL_DOCS) {
    assert.ok(existsSync(new URL(`../public${groupArt(doc)}`, import.meta.url)), `sem imagem: ${doc.id}`);
  }
  for (const [id, screen] of Object.entries(CHAPTER_SCREENS)) {
    assert.ok(ALL_DOCS.some((d) => d.id === id), `capítulo não existe: ${id}`);
    assert.ok(existsSync(new URL(`../public${screenSrc(screen.file)}`, import.meta.url)), `sem tela: ${screen.file}`);
  }
});

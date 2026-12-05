import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RICH_HTML_RE, errorPartsFrom, slugify, splitLead, tocEntries } from '../src/features/blog/pages/guideParse.ts';

test('RICH_HTML_RE liga a proteção nos guias em HTML', () => {
  for (const html of [
    '<nav class="toc" aria-label="Neste guia"><ol></ol></nav>',
    '<div class="answer"><p>x</p></div>',
    '<section class="gate" data-block="material"></section>',
    '<div class="calc" data-calc="roi"></div>',
    "<ol class='steps'><li>a</li></ol>",
    '<div class="faq"><details></details></div>',
    '<p>a</p><div class="x error-card">b</div>',
  ]) assert.equal(RICH_HTML_RE.test(html), true, html);
});

test('RICH_HTML_RE não liga em texto comum nem em palavra parecida', () => {
  for (const html of [
    '<p>Um parágrafo com <strong>negrito</strong> e <a href="/x">link</a>.</p><h2>Título</h2><ul><li>a</li></ul>',
    '<table><tr><td>a</td></tr></table>',
    '<div class="answers">x</div>',
    '<navigation>x</navigation>',
  ]) assert.equal(RICH_HTML_RE.test(html), false, html);
});

test('o arquivo da expressão não tem caractere de controle no lugar de \\b', () => {
  const src = readFileSync(new URL('../src/features/blog/pages/guideParse.ts', import.meta.url), 'utf8');
  // eslint-disable-next-line no-control-regex
  assert.equal(/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(src), false);
});

test('slugify faz a mesma conta do site', () => {
  assert.equal(slugify('  Checklist: sua empresa está pronta?  '), 'checklist-sua-empresa-esta-pronta');
  assert.equal(slugify('???'), 'secao');
});

test('tocEntries lista só os títulos de nível 2 e numera ids repetidos contando os subtítulos', () => {
  const h = (level: number, text: string) => ({ type: 'heading', props: { level }, content: [{ type: 'text', text }] });
  const doc = [
    h(2, 'Como começar'),
    { type: 'paragraph', props: {}, content: [{ type: 'text', text: 'x' }] },
    h(3, 'Como começar'),
    h(2, 'Como começar'),
    h(2, ''),
    { type: 'heading', props: { level: 2 }, content: [{ type: 'link', content: [{ type: 'text', text: 'Com link' }] }] },
  ];
  assert.deepEqual(tocEntries(doc), [
    { id: 'como-comecar', text: 'Como começar' },
    { id: 'como-comecar-3', text: 'Como começar' },
    { id: 'com-link', text: 'Com link' },
  ]);
});

test('splitLead: negrito que abre a linha vira título, com o emoji da frente', () => {
  assert.deepEqual(splitLead('Custo: é alto no começo.', 'Custo:'), { title: 'Custo:', text: 'é alto no começo.' });
  assert.deepEqual(
    splitLead('⚠️ Um lembrete que vale dinheiro: use só ferramentas aprovadas.', 'Um lembrete que vale dinheiro:'),
    { title: '⚠️ Um lembrete que vale dinheiro:', text: 'use só ferramentas aprovadas.' },
  );
});

test('splitLead: negrito no meio da frase e linha sem negrito ficam inteiros no texto', () => {
  assert.deepEqual(splitLead('Nunca cole dado sensível sem checar.', 'dado sensível'), { title: '', text: 'Nunca cole dado sensível sem checar.' });
  assert.deepEqual(splitLead('Sem negrito.', ''), { title: '', text: 'Sem negrito.' });
});

test('errorPartsFrom: três partes, com a de evitar marcada', () => {
  assert.deepEqual(errorPartsFrom(['Como aparece', 'O que custa', 'Como evitar'], ['a', 'b', 'c'], 2), {
    symptomLabel: 'Como aparece', symptom: 'a', costLabel: 'O que custa', cost: 'b', fixLabel: 'Como evitar', fix: 'c',
  });
});

test('errorPartsFrom: duas partes sem marca, a última é como evitar e não há custo', () => {
  assert.deepEqual(errorPartsFrom(['Sintoma', 'Saída'], ['a', 'b'], -1), {
    symptomLabel: 'Sintoma', symptom: 'a', costLabel: 'O que custa', cost: '', fixLabel: 'Saída', fix: 'b',
  });
});

test('errorPartsFrom: nenhuma parte some quando há mais de três', () => {
  const p = errorPartsFrom(['A', 'B', 'C', 'D'], ['a', 'b', 'c', 'd'], 3);
  assert.equal(p.symptom, 'a');
  assert.equal(p.cost, 'b\n\nc');
  assert.equal(p.fix, 'd');
});

test('errorPartsFrom: uma parte só é o sintoma', () => {
  const p = errorPartsFrom(['Como aparece'], ['a'], -1);
  assert.deepEqual([p.symptom, p.cost, p.fix], ['a', '', '']);
});

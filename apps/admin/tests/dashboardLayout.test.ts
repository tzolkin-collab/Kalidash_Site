import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCustom, addItem, addItemsAfter, defaultLayout, limitsOf, normalizeLayout, removeItem, updateCustom } from '../src/features/dashboard/lib/dashboardLayout.ts';
import { normalizeChart } from '../src/features/dashboard/lib/chartSpec.ts';
import { collides } from '../src/features/dashboard/lib/dashboardGrid.ts';
import type { Layout, WidgetSpec } from '../src/features/dashboard/lib/dashboardLayout.ts';

const CATALOG: WidgetSpec[] = [
  { id: 'a', defaultSpan: 4, spans: [3, 4, 6], inDefault: true },
  { id: 'b', defaultSpan: 8, spans: [6, 8, 12], inDefault: true },
  { id: 'c', defaultSpan: 6, spans: [6, 12], defaultH: 7 },
];

const box = (l: Layout) => l.map((i) => [i.id, i.x, i.y, i.w, i.h]);
const noOverlap = (l: Layout) => l.every((a) => l.every((b) => !collides(a, b)));

test('layout de fábrica: só os widgets marcados, lado a lado enquanto couber, altura pelo tipo', () => {
  // 'a' é cartão de número (aceita 1/4): 4 linhas; 'b' é painel: 10
  assert.deepEqual(box(defaultLayout(CATALOG)), [['a', 0, 0, 4, 4], ['b', 4, 0, 8, 10]]);
  assert.ok(defaultLayout(CATALOG).every((i) => i.auto));
});

test('normaliza a forma antiga (só largura, em ordem): distribui em linhas e tira desconhecidos e repetidos', () => {
  const out = normalizeLayout([{ id: 'b', span: 12 }, { id: 'zzz', span: 4 }, { id: 'b', span: 6 }, { id: 'a', span: 6 }, { id: 'c' }], CATALOG);
  assert.deepEqual(box(out), [['b', 0, 0, 12, 10], ['a', 0, 10, 6, 4], ['c', 6, 10, 6, 7]]);
  assert.ok(noOverlap(out));
});

test('normaliza a forma nova: mantém posição e tamanho, prende na grade, desfaz sobreposição e buraco', () => {
  const out = normalizeLayout([
    { id: 'a', x: 9, y: 9, w: 6, h: 3 }, // passa da borda direita e flutua: encosta e sobe até 'b'
    { id: 'b', x: 0, y: 0, w: 8, h: 1 }, // menor que o mínimo do painel
    { id: 'c', x: 0, y: 0, w: 6, h: 6 }, // em cima de 'b'
  ], CATALOG);
  assert.ok(noOverlap(out));
  const a = out.find((i) => i.id === 'a')!;
  assert.deepEqual([a.x, a.w, a.y], [6, 6, 4]);
  assert.equal(out.find((i) => i.id === 'b')!.h, limitsOf('b', CATALOG).minH);
  assert.equal(a.auto, undefined); // altura veio do disco: é da pessoa
});

test('normaliza lixo vira o layout de fábrica; lista vazia continua vazia', () => {
  assert.deepEqual(normalizeLayout('x', CATALOG), defaultLayout(CATALOG));
  assert.deepEqual(normalizeLayout(null, CATALOG), defaultLayout(CATALOG));
  assert.deepEqual(normalizeLayout([], CATALOG), []);
});

test('adicionar vai para o fim, uma vez só; remover tira e fecha o buraco', () => {
  const l = defaultLayout(CATALOG);
  const added = addItem(l, 'c', CATALOG);
  assert.deepEqual(box(added)[2], ['c', 0, 10, 6, 7]);
  assert.equal(addItem(added, 'c', CATALOG), added);
  assert.equal(addItem(l, 'nada', CATALOG), l);
  assert.deepEqual(box(removeItem(added, 'b')), [['a', 0, 0, 4, 4], ['c', 0, 4, 6, 7]]);
});

test('encaixar depois de um bloco: os novos entram logo abaixo dele e o resto desce', () => {
  const l = normalizeLayout([{ id: 'a', span: 12 }, { id: 'b', span: 12 }], CATALOG);
  const out = addItemsAfter(l, 'a', ['c', 'a', 'nada'], CATALOG);
  assert.deepEqual(box(out), [['a', 0, 0, 12, 4], ['b', 0, 11, 12, 10], ['c', 0, 4, 6, 7]]);
  assert.equal(addItemsAfter(l, 'a', ['a'], CATALOG), l);
});

test('layout de fábrica respeita defaultOrder; sem ele vale a ordem do catálogo', () => {
  const inverted: WidgetSpec[] = [
    { id: 'a', defaultSpan: 6, spans: [6], inDefault: true, defaultOrder: 2 },
    { id: 'b', defaultSpan: 6, spans: [6], inDefault: true, defaultOrder: 1 },
    { id: 'fora', defaultSpan: 6, spans: [6], defaultOrder: 0 }, // fora do padrão: nunca entra
  ];
  assert.deepEqual(defaultLayout(inverted).map((i) => i.id), ['b', 'a']);
  const plain: WidgetSpec[] = [
    { id: 'x', defaultSpan: 6, spans: [6], inDefault: true },
    { id: 'y', defaultSpan: 6, spans: [6], inDefault: true },
  ];
  assert.deepEqual(defaultLayout(plain).map((i) => i.id), ['x', 'y']);
});

test('gráfico configurável: entra com id próprio, no fim, com a largura padrão do formato; ids não repetem', () => {
  const line = normalizeChart({ visual: 'line', measure: 'won-value' })!;
  const donut = normalizeChart({ visual: 'donut', measure: 'open-value', dimension: 'owner' })!;
  const a = addCustom([], line);
  const b = addCustom(a.layout, donut);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(b.layout.map((i) => [i.x, i.y, i.w]), [[0, 0, 8], [0, 10, 6]]);
  assert.ok(b.layout.every((i) => i.id.startsWith('chart-') && i.config));
});

test('gráfico solto em uma célula: fica ali e empurra quem estava', () => {
  const l = defaultLayout(CATALOG);
  const line = normalizeChart({ visual: 'line', measure: 'won-value' })!;
  const { layout, id } = addCustom(l, line, { x: 4, y: 0 });
  assert.ok(noOverlap(layout));
  const chart = layout.find((i) => i.id === id)!;
  assert.deepEqual([chart.x, chart.y], [4, 0]);
  assert.equal(layout.find((i) => i.id === 'b')!.y, chart.h);
  // solto além da borda direita: encosta
  assert.equal(addCustom(l, line, { x: 11, y: 30 }).layout.at(-1)!.x, 4);
});

test('gráfico configurável: editar troca a configuração e mantém o lugar; normalizar valida', () => {
  const line = normalizeChart({ visual: 'line', measure: 'won-value' })!;
  const { layout, id } = addCustom([], line);
  const bars = normalizeChart({ visual: 'bars', measure: 'lost-value', dimension: 'reason' })!;
  const edited = updateCustom(layout, id, bars)[0];
  assert.equal(edited.config?.visual, 'bars');
  assert.deepEqual([edited.x, edited.y, edited.w, edited.h], [layout[0].x, layout[0].y, layout[0].w, layout[0].h]);
  const raw = JSON.parse(JSON.stringify([...layout, { id: 'chart-lixo', span: 6, config: { visual: 'nada' } }, { id: 'chart-sem-config', span: 6 }]));
  const out = normalizeLayout(raw, CATALOG);
  assert.deepEqual(out.map((i) => i.id), [id]);
  assert.equal(out[0].config?.measure, 'won-value');
  assert.equal(limitsOf(id, CATALOG).minW, 3);
});

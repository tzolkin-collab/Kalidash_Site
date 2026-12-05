import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrange, clampBox, collides, compact, flow, insertAt, moveBox, resizeBox } from '../src/features/dashboard/lib/dashboardGrid.ts';
import type { Box } from '../src/features/dashboard/lib/dashboardGrid.ts';

const b = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });
const at = (items: Box[]) => Object.fromEntries(items.map((i) => [i.id, [i.x, i.y, i.w, i.h]]));
const noOverlap = (l: Box[]) => l.every((p) => l.every((q) => !collides(p, q)));

test('prender na grade: não passa da borda nem fica menor que o mínimo', () => {
  assert.deepEqual(clampBox(b('a', 10, -3, 6, 0), { minW: 3, minH: 4 }), b('a', 6, 0, 6, 4));
  assert.deepEqual(clampBox(b('a', 0, 0, 40, 2)), b('a', 0, 0, 12, 2));
  assert.deepEqual(clampBox(b('a', 2.4, 1.6, 1, 4), { minW: 3, minH: 4 }), b('a', 2, 2, 3, 4));
});

test('compactar: sobe tudo até encostar, sem trocar a ordem da lista', () => {
  const out = compact([b('a', 0, 5, 6, 2), b('b', 6, 9, 6, 3), b('c', 0, 20, 12, 1)]);
  assert.deepEqual(at(out), { a: [0, 0, 6, 2], b: [6, 0, 6, 3], c: [0, 3, 12, 1] });
  assert.deepEqual(out.map((i) => i.id), ['a', 'b', 'c']);
});

test('distribuir em linhas: quebra quando não cabe e respeita a mais alta da linha', () => {
  const out = flow([{ id: 'a', w: 8, h: 10 }, { id: 'b', w: 4, h: 4 }, { id: 'c', w: 6, h: 3 }, { id: 'd', w: 8, h: 2 }]);
  // 'c' cabe sob 'b' (que é mais baixo que 'a')? não: começa na coluna 0, sob 'a'
  assert.deepEqual(at(out), { a: [0, 0, 8, 10], b: [8, 0, 4, 4], c: [0, 10, 6, 3], d: [0, 13, 8, 2] });
});

test('mover para um espaço vazio ao lado: ninguém mais sai do lugar', () => {
  const l = [b('a', 0, 0, 6, 4), b('b', 0, 4, 6, 4)];
  assert.deepEqual(at(moveBox(l, 'b', 6, 0)), { a: [0, 0, 6, 4], b: [6, 0, 6, 4] });
});

test('mover para cima de outro: toma o lugar de quem começa na mesma linha ou abaixo', () => {
  const l = [b('a', 0, 0, 12, 4), b('b', 0, 4, 12, 10), b('c', 0, 14, 12, 3)];
  // 'c' solto no topo: vira o primeiro
  assert.deepEqual(at(moveBox(l, 'c', 0, 0)), { c: [0, 0, 12, 3], a: [0, 3, 12, 4], b: [0, 7, 12, 10] });
  // 'a' descendo um pouco continua onde está; passando do topo de 'b', troca com ele
  assert.deepEqual(at(moveBox(l, 'a', 0, 2)), at(l));
  assert.deepEqual(at(moveBox(l, 'a', 0, 5)), { b: [0, 0, 12, 10], a: [0, 10, 12, 4], c: [0, 14, 12, 3] });
});

test('mover nunca deixa sobreposição nem sai da grade', () => {
  const l = [b('a', 0, 0, 4, 4), b('b', 4, 0, 8, 10), b('c', 0, 4, 4, 6), b('d', 0, 10, 12, 5)];
  for (const [x, y] of [[0, 0], [8, 3], [11, 0], [-5, 40], [3, 9]]) {
    const out = moveBox(l, 'd', x, y);
    assert.ok(noOverlap(out), `sobrepôs em ${x},${y}`);
    assert.ok(out.every((i) => i.x >= 0 && i.x + i.w <= 12 && i.y >= 0));
  }
});

test('mudar o tamanho: empurra o vizinho de baixo, respeita mínimo e borda direita', () => {
  const l = [b('a', 0, 0, 6, 4), b('b', 6, 0, 6, 4), b('c', 0, 4, 12, 3)];
  const lim = { minW: 3, minH: 3 };
  assert.deepEqual(at(resizeBox(l, 'a', 6, 8, lim)), { a: [0, 0, 6, 8], b: [6, 0, 6, 4], c: [0, 8, 12, 3] });
  // alargar por cima do vizinho: ele desce
  assert.deepEqual(at(resizeBox(l, 'a', 9, 4, lim)), { a: [0, 0, 9, 4], b: [6, 4, 6, 4], c: [0, 8, 12, 3] });
  assert.deepEqual(at(resizeBox(l, 'b', 20, 1, lim)).b, [6, 0, 6, 3]);
  // encolher abre espaço e o de baixo sobe
  assert.deepEqual(at(resizeBox([b('a', 0, 0, 12, 8), b('c', 0, 8, 12, 3)], 'a', 12, 3, lim)).c, [0, 3, 12, 3]);
});

test('arrange sem ativo só compacta; inserir em uma linha abre espaço', () => {
  const l = [b('a', 0, 3, 12, 2), b('b', 0, 9, 12, 2)];
  assert.deepEqual(arrange(l), compact(l));
  const out = insertAt(compact(l), 2, [b('n', 0, 0, 6, 5), b('m', 0, 0, 6, 1)]);
  assert.deepEqual(at(out), { a: [0, 0, 12, 2], n: [0, 2, 6, 5], m: [6, 2, 6, 1], b: [0, 7, 12, 2] });
});

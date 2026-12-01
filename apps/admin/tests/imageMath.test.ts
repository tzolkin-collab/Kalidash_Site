import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aspectOf, baseCrop, clampView, cropRect, fitFrame, objectPositionOf, outputSize, panView, rotatedSize,
  viewFromObjectPosition, zoomView,
} from '../src/shared/lib/imageMath.ts';

const photo = { w: 3000, h: 2000 }; // 3:2, como sai de uma câmera
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('proporção: "16:9", "4:3" e "original"', () => {
  near(aspectOf('16:9', photo), 16 / 9);
  near(aspectOf('4:3', photo), 4 / 3);
  near(aspectOf('original', photo), 1.5);
  near(aspectOf('lixo', photo), 1.5);
});

test('zoom 1 pega o maior recorte da proporção que cabe na foto (antes: a foto em tamanho natural, só o miolo)', () => {
  const wide = baseCrop(photo, 16 / 9);
  near(wide.w, 3000);
  near(wide.h, 3000 / (16 / 9));
  const square = baseCrop(photo, 1);
  near(square.w, 2000);
  near(square.h, 2000);
  const r = cropRect(photo, 16 / 9, { zoom: 1, cx: 0.5, cy: 0.5 });
  near(r.x, 0);
  near(r.y, (2000 - 3000 / (16 / 9)) / 2);
});

test('o recorte nunca sai da foto, por mais que se arraste (antes sobrava borda preta)', () => {
  const r = cropRect(photo, 16 / 9, { zoom: 2, cx: -5, cy: 9 });
  near(r.x, 0);
  near(r.y + r.h, 2000);
  const v = panView(photo, 16 / 9, { zoom: 2, cx: 0.5, cy: 0.5 }, 99999, -99999, 0.3);
  const after = cropRect(photo, 16 / 9, v);
  assert.ok(after.x >= 0 && after.y >= 0 && after.x + after.w <= 3000 + 1e-6 && after.y + after.h <= 2000 + 1e-6);
});

test('arrastar para a direita mostra mais da esquerda da foto', () => {
  const v0 = { zoom: 2, cx: 0.5, cy: 0.5 };
  const v1 = panView(photo, 16 / 9, v0, 100, 0, 0.5); // 100px de tela = 200px de foto
  near(cropRect(photo, 16 / 9, v1).x, cropRect(photo, 16 / 9, v0).x - 200);
});

test('zoom no cursor mantém parado o ponto da foto sob ele', () => {
  const v0 = { zoom: 1.5, cx: 0.5, cy: 0.5 };
  const r0 = cropRect(photo, 16 / 9, v0);
  const ax = 0.25;
  const ay = 0.4;
  const before = { x: r0.x + ax * r0.w, y: r0.y + ay * r0.h };
  const r1 = cropRect(photo, 16 / 9, zoomView(photo, 16 / 9, v0, 3, ax, ay));
  near(r1.x + ax * r1.w, before.x, 1e-6);
  near(r1.y + ay * r1.h, before.y, 1e-6);
  near(r1.w, r0.w / 2);
});

test('zoom fica entre 1 e 8', () => {
  assert.equal(clampView(photo, 1, { zoom: 0.2, cx: 0.5, cy: 0.5 }).zoom, 1);
  assert.equal(clampView(photo, 1, { zoom: 40, cx: 0.5, cy: 0.5 }).zoom, 8);
});

test('reabrir uma capa começa do que o object-position mostra, e volta ao mesmo número', () => {
  for (const pos of [0, 25, 50, 80, 100]) {
    const v = viewFromObjectPosition(photo, 16 / 9, pos);
    assert.equal(objectPositionOf(photo, cropRect(photo, 16 / 9, v)), pos);
  }
  // Recorte com a altura toda: não há para onde mover, fica 50.
  assert.equal(objectPositionOf(photo, cropRect(photo, 1, { zoom: 1, cx: 0.5, cy: 0.5 })), 50);
});

test('arquivo final limitado no lado maior, sem aumentar foto pequena', () => {
  assert.deepEqual(outputSize({ x: 0, y: 0, w: 3000, h: 1687.5 }, 2000), { w: 2000, h: 1125 });
  assert.deepEqual(outputSize({ x: 0, y: 0, w: 800, h: 600 }, 2000), { w: 800, h: 600 });
  assert.deepEqual(outputSize({ x: 0, y: 0, w: 900, h: 3000 }, 2000), { w: 600, h: 2000 });
});

test('quadro cabe no palco com a proporção certa', () => {
  const f = fitFrame({ w: 800, h: 500 }, 16 / 9, 20);
  near(f.w / f.h, 16 / 9);
  assert.ok(f.w <= 760 + 1e-6 && f.h <= 460 + 1e-6);
  const tall = fitFrame({ w: 800, h: 500 }, 3 / 4, 20);
  near(tall.h, 460);
});

test('girar 90° troca largura e altura', () => {
  assert.deepEqual(rotatedSize(photo, 1), { w: 2000, h: 3000 });
  assert.deepEqual(rotatedSize(photo, 2), photo);
  assert.deepEqual(rotatedSize(photo, -1), { w: 2000, h: 3000 });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { themeColor } from '../src/shared/lib/theme.ts';
import { isKeyboardOpen } from '../src/shared/lib/viewport.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('barra do sistema tem a cor do fundo da tela nos dois temas', () => {
  const [light, dark] = [...read('../src/index.css').matchAll(/--bg-app:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1]);
  assert.equal(themeColor(false), light);
  assert.equal(themeColor(true), dark);
  const html = read('../index.html');
  assert.ok(html.includes(`name="theme-color" content="${light}"`));
  assert.ok(html.includes(`content = '${dark}'`));
  assert.ok(read('../vite.config.ts').includes(`theme_color: '${light}'`));
});

test('teclado aberto encolhe a área visível; zoom de pinça e barra do navegador não contam', () => {
  assert.equal(isKeyboardOpen(812, 480, 1), true);
  assert.equal(isKeyboardOpen(812, 406, 2), false);
  assert.equal(isKeyboardOpen(812, 750, 1), false);
});

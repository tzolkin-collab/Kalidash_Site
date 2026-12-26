import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDarkTheme, saveDarkTheme } from '../src/shared/lib/theme.ts';

const withStorage = (storage: unknown, run: () => void) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try { run(); } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete (globalThis as Record<string, unknown>).localStorage;
  }
};

test('tema escolhido sobrevive à recarga; sem escolha é claro', () => {
  const data = new Map<string, string>();
  withStorage({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } }, () => {
    assert.equal(loadDarkTheme(), false);
    saveDarkTheme(true);
    assert.equal(loadDarkTheme(), true);
    saveDarkTheme(false);
    assert.equal(loadDarkTheme(), false);
  });
});

test('armazenamento bloqueado não derruba o app', () => {
  const blocked = () => { throw new Error('bloqueado'); };
  withStorage({ getItem: blocked, setItem: blocked }, () => {
    saveDarkTheme(true);
    assert.equal(loadDarkTheme(), false);
  });
});

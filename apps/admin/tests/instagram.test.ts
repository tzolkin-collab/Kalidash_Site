import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_LABEL, averages, engagementRate, formatKey, interactions, sortMedia } from '../src/features/traffic/lib/instagram.ts';
import type { IgMedia } from '../src/features/traffic/lib/instagram.ts';

const post = (id: string, extra: Partial<IgMedia> = {}): IgMedia => ({ id, type: 'IMAGE', product: 'FEED', timestamp: '2026-11-01T10:00:00Z', likes: 10, comments: 2, ...extra });

test('interações: total da Meta quando vem, senão a soma', () => {
  assert.equal(interactions(post('a', { interactions: 99 })), 99);
  assert.equal(interactions(post('b', { saved: 3, shares: 1 })), 16);
});

test('engajamento só com alcance', () => {
  assert.equal(engagementRate(post('a', { reach: 120 })), 0.1);
  assert.equal(engagementRate(post('b')), null);
});

test('formato', () => {
  assert.equal(FORMAT_LABEL(post('a', { type: 'VIDEO', product: 'REELS' })), 'Reels');
  assert.equal(formatKey(post('b', { type: 'CAROUSEL_ALBUM' })), 'carrossel');
  assert.equal(formatKey(post('c', { type: 'VIDEO' })), 'video');
});

test('ordenação deixa os ausentes no fim nas duas direções', () => {
  const list = [post('sem'), post('pouco', { reach: 10 }), post('muito', { reach: 500 })];
  assert.deepEqual(sortMedia(list, 'reach', true).map((m) => m.id), ['muito', 'pouco', 'sem']);
  assert.deepEqual(sortMedia(list, 'reach', false).map((m) => m.id), ['pouco', 'muito', 'sem']);
  assert.deepEqual(sortMedia([post('velho'), post('novo', { timestamp: '2026-11-20T10:00:00Z' })], 'timestamp', true).map((m) => m.id), ['novo', 'velho']);
});

test('médias ignoram posts sem o número', () => {
  const a = averages([post('a', { reach: 100 }), post('b', { reach: 300 }), post('c')]);
  assert.equal(a.reach, 200);
  assert.equal(averages([]).reach, null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareNullsLast, nextOrder } from '../src/shared/lib/sort.ts';

test('sem valor fica no fim nos dois sentidos', () => {
  const values = [3, null, 10, 1, null];
  assert.deepEqual([...values].sort((a, b) => compareNullsLast(a, b, true)), [10, 3, 1, null, null]);
  assert.deepEqual([...values].sort((a, b) => compareNullsLast(a, b, false)), [1, 3, 10, null, null]);
});

test('clique: mesma coluna inverte, número começa do maior, texto de A a Z', () => {
  const start = { id: 'spend', desc: true };
  assert.deepEqual(nextOrder(start, 'spend'), { id: 'spend', desc: false });
  assert.deepEqual(nextOrder(start, 'leads'), { id: 'leads', desc: true });
  assert.deepEqual(nextOrder(start, 'name', ['name']), { id: 'name', desc: false });
  assert.deepEqual(nextOrder({ id: 'name', desc: false }, 'name', ['name']), { id: 'name', desc: true });
});

import { useState } from 'react';

// Ordem das tabelas ordenáveis (Pago › Campanhas e Criativos, Instagram). O cabeçalho é shared/components/SortHeader.

export type SortOrder<K extends string = string> = { id: K; desc: boolean };
export type Sort<K extends string = string> = { order: SortOrder<K>; by: (id: K) => void };

/** Próxima ordem ao clicar em `id`: a mesma coluna inverte; outra começa do maior para o menor, salvo as de `text` (A a Z). */
export function nextOrder<K extends string>(current: SortOrder<K>, id: K, text: readonly K[] = []): SortOrder<K> {
  return { id, desc: current.id === id ? !current.desc : !text.includes(id) };
}

/** Ordem da tabela, com `by` para o clique no cabeçalho. */
export function useSort<K extends string>(initial: SortOrder<K>, text: readonly K[] = []): Sort<K> {
  const [order, setOrder] = useState(initial);
  return { order, by: (id: K) => setOrder((o) => nextOrder(o, id, text)) };
}

/** Comparador de números com os sem valor no fim nos dois sentidos. */
export function compareNullsLast(x: number | null, y: number | null, desc: boolean): number {
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  return desc ? y - x : x - y;
}

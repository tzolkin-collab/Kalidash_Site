import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { Sort } from '../lib/sort';

// Cabeçalho das tabelas ordenáveis (Pago › Campanhas e Criativos, Instagram). Antes cada tabela tinha a sua cópia do
// botão, da seta e do aria-sort, e a sua regra de qual coluna começa crescente. A ordem fica em shared/lib/sort.

/** th com aria-sort e o botão com a seta. `before` vai antes do botão (a caixa de marcar tudo). */
export function SortHeader<K extends string>({ id, sort, label, hint, className, before }: { id: K; sort: Sort<K>; label: ReactNode; hint?: string; className?: string; before?: ReactNode }) {
  const active = sort.order.id === id;
  const button = (
    <button type="button" className="tr-sort" title={hint} onClick={() => sort.by(id)}>
      {label}{active && (sort.order.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
    </button>
  );
  return (
    <th className={className} aria-sort={active ? (sort.order.desc ? 'descending' : 'ascending') : undefined}>
      {before ? <span className="tr-cell">{before}{button}</span> : button}
    </th>
  );
}

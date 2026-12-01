import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { changeTone, formatChange } from '../lib/format';

/**
 * Variação contra o período anterior nos cartões (Dashboard, Analytics, Tráfego): seta e % coloridos; sem base, a razão
 * em texto neutro. `hasPrevious` falso = o período é "Tudo", sem anterior para comparar.
 */
export function Delta({ value, hasPrevious }: { value: number | null; hasPrevious: boolean }) {
  if (!hasPrevious) return <span className="dash-delta" data-tone="flat">Sem comparação em "Tudo"</span>;
  if (value === null) return <span className="dash-delta" data-tone="flat">Sem base no período anterior</span>;
  const tone = changeTone(value);
  return (
    <span className="dash-delta" data-tone={tone}>
      {tone === 'up' && <ArrowUpRight size={14} aria-hidden="true" />}
      {tone === 'down' && <ArrowDownRight size={14} aria-hidden="true" />}
      <strong>{formatChange(value)}</strong> <span>vs. período anterior</span>
    </span>
  );
}

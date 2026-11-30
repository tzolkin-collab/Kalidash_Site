import { useEffect, useState } from 'react';

/** Carregamento padrão do admin: uma barra fina e uma mensagem que passa pelos itens, "Carregando os links…",
 *  "Carregando as peças…". Ao chegar no último item, fica nele (a espera longa não volta para o começo).
 *
 *  <LoadingState items={['os links', 'as peças', 'os cliques do período']} />
 *  <LoadingState prefix="Lendo" items={['o perfil', 'os posts']} hint="A primeira leitura pode levar alguns segundos." />
 */
export function LoadingState({ items, prefix = 'Carregando', interval = 1600, hint, compact }: {
  items: string[];
  prefix?: string;
  /** milissegundos em cada mensagem */
  interval?: number;
  /** linha fixa abaixo da mensagem */
  hint?: string;
  /** sem o espaço em volta (dentro de um card ou painel) */
  compact?: boolean;
}) {
  const [step, setStep] = useState(0);
  const last = Math.max(items.length - 1, 0);

  useEffect(() => {
    if (step >= last) return;
    const t = window.setTimeout(() => setStep((n) => Math.min(n + 1, last)), interval);
    return () => window.clearTimeout(t);
  }, [step, last, interval]);

  const item = items[Math.min(step, last)];
  return (
    <div className={`loading-state${compact ? ' is-compact' : ''}`} role="status" aria-live="polite">
      <span className="loading-bar" aria-hidden><span /></span>
      <p className="loading-text" key={step}>{item ? `${prefix} ${item}…` : `${prefix}…`}</p>
      {hint && <p className="loading-hint">{hint}</p>}
    </div>
  );
}

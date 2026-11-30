import { LoadingState } from './LoadingState';

/**
 * Enquanto a biblioteca de gráficos carrega (Suspense): guarda a altura do gráfico, para a página não pular, e mostra
 * o carregamento padrão. Antes o Dashboard mostrava "Carregando gráfico…" solto e o Analytics e o Tráfego um bloco
 * vazio. A altura vem de `height` ou da classe (`an-chart-wait` já tem a altura dos gráficos do Analytics).
 */
export function ChartFallback({ height, className }: { height?: number; className?: string }) {
  return (
    <div className={`chart-wait${className ? ` ${className}` : ''}`} style={height ? { minHeight: height } : undefined}>
      <LoadingState compact items={['o gráfico']} />
    </div>
  );
}

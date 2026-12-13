import { ErrorBanner, SampleBanner } from '../../../shared/components/ui';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { retryCrmSync, useCrmError } from '../lib/crmSync';

/**
 * O aviso do topo das telas de CRM quando elas não estão na API. São dois estados diferentes, e
 * chamar os dois de "API desligada" é o que fazia a tela mentir num 502 passageiro:
 *
 * - **desligado por flag** (`CRM_API` ausente: as rotas dão 404) → amarelo, informativo, definitivo;
 * - **falhou** (rede, proxy, sessão) → vermelho, com "Tentar de novo", porque a API está no ar.
 */
export function CrmModeBanner() {
  const crmMode = useCrmMode();
  const crmError = useCrmError();
  if (crmMode === 'api') return null;
  if (crmError) {
    return (
      <ErrorBanner title="Não consegui falar com o servidor do CRM." onRetry={() => void retryCrmSync()}>
        A tela está mostrando o que havia antes e não grava nada enquanto isso. Já estou tentando de novo sozinho.
      </ErrorBanner>
    );
  }
  return <SampleBanner offline />;
}

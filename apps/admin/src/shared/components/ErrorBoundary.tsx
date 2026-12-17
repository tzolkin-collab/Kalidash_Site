import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { EmptyState, Page } from './ui';

type Props = {
  children: ReactNode;
  /** Quando muda (ex.: troca de rota), limpa o erro automaticamente. */
  resetKey?: string;
};

type State = {
  error: Error | null;
};

const isChunkLoadError = (err: Error | null) => {
  if (!err) return false;
  const msg = `${err.name} ${err.message}`;
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(msg);
};

/**
 * Captura erros de renderização e falhas ao baixar chunks lazy após deploy novo,
 * evitando tela branca no PWA e oferecendo recuperação em um clique.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunkErr = isChunkLoadError(this.state.error);
    return (
      <Page>
        <EmptyState
          title={chunkErr ? 'Há uma versão nova do painel no ar' : 'Algo deu errado nesta tela'}
          action={
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
              <button type="button" className="btn btn-solid" onClick={() => window.location.reload()}>
                Recarregar painel
              </button>
              {!chunkErr && (
                <button type="button" className="btn" onClick={() => this.setState({ error: null })}>
                  Tentar de novo
                </button>
              )}
            </div>
          }
        >
          {chunkErr
            ? 'O navegador tentou abrir um arquivo de uma versão anterior. Recarregue para pegar a atualização.'
            : 'Se o erro continuar após recarregar, avise o suporte.'}
        </EmptyState>
      </Page>
    );
  }
}

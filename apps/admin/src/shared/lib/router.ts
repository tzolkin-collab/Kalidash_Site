import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Roteamento por hash (#/leads, #/tarefas/q4). Sem dependência e sem configuração de servidor:
// funciona em qualquer hospedagem estática e mantém o botão "voltar" do navegador.

const read = () => {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return hash || window.location.pathname.replace(/^\/+|\/+$/g, '');
};

const hashFor = (to: string) => `#${to.startsWith('/') ? to : `/${to}`}`;

/* Guarda de saída (01/12): uma tela com alterações não salvas (os editores do blog) registra aqui quem decide se a troca
 * de rota pode seguir. Recusada, a URL volta para a tela atual sem nova entrada no histórico e a tela pergunta do jeito
 * dela ("Sair sem salvar?"). Vale para o menu lateral, links e o voltar do navegador; fechar ou recarregar a aba cai no
 * aviso do próprio navegador (useLeaveGuard). */
type LeaveGuard = (to: string) => boolean;
let leaveGuard: LeaveGuard | null = null;
let skipGuard = false;

/** Troca de rota sem passar pela guarda (a tela já perguntou). */
export function leaveTo(to: string) {
  const target = hashFor(to);
  if (window.location.hash === target) return;
  skipGuard = true;
  window.location.hash = target;
}

/**
 * Enquanto a tela estiver montada, isDirty() diz se há alterações não salvas. Com alteração, trocar de rota chama
 * onBlocked(destino) em vez de sair, e fechar ou recarregar a aba pede confirmação ao navegador. isDirty deve ler um
 * ref atualizado na hora (não um estado): a tela pode navegar logo depois de salvar, antes de renderizar de novo.
 */
export function useLeaveGuard(isDirty: () => boolean, onBlocked: (to: string) => void) {
  const latest = useRef({ isDirty, onBlocked });
  useLayoutEffect(() => { latest.current = { isDirty, onBlocked }; });

  useEffect(() => {
    leaveGuard = (to) => {
      if (!latest.current.isDirty()) return true;
      latest.current.onBlocked(to);
      return false;
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!latest.current.isDirty()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      leaveGuard = null;
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);
}

export function useHashRoute() {
  const [hash, setHash] = useState(read);

  useEffect(() => {
    const onChange = (e: HashChangeEvent) => {
      const next = read();
      const skip = skipGuard;
      skipGuard = false;
      if (!skip && leaveGuard && !leaveGuard(`/${next}`)) {
        window.history.replaceState(window.history.state, '', e.oldURL);
        return;
      }
      setHash(next);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((to: string) => {
    window.location.hash = hashFor(to);
  }, []);

  const segments = hash.split('/').filter(Boolean).map(decodeURIComponent);
  return { segments, path: `/${segments.join('/')}`, navigate };
}

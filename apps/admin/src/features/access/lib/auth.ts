import type { Role } from '../../../shared/domain';
import { API_URL, apiFetch } from '../../../shared/api/http';
import { clearUserCaches } from '../../../shared/lib/cacheClean';
import { ALLOW_NO_LOGIN, classifyMe, decideAuth, readConfigured, writeConfigured } from './authDecision';
import { createStore, useStore } from '../../../shared/lib/store';

// Sessão do admin (docs/auth-study.md). O servidor decide tudo: aqui só se pergunta "quem sou eu?"
// em GET /auth/me e se mostra a tela certa.
//   off     só em desenvolvimento: a API está sem AUTH_API (ou fora do ar) e o admin abre com a equipe local
//   nologin build de produção com uma API sem login: tela de bloqueio, nada da área logada aparece
//   anon    a API exige login e não há sessão: mostra a tela de entrada
//   in      há sessão: `user` é a pessoa real, com o perfil que o servidor aplica
//   unreachable  o login já foi visto ligado nesta instalação e agora o servidor não responde: tela
//           "Sem conexão com o servidor", sem entrar na área logada nem em modo de exemplo (authDecision.ts)
// A sessão é um cookie HttpOnly: o JavaScript nunca vê o token. Depois que a API confirma que o login
// está ligado, o fetch passa a mandar o cookie nas chamadas à API (credentials: 'include').

export type SessionUser = { id: string; name: string; email: string; role: Role; avatarUrl?: string; /** Escopos efetivos que o servidor aplica (ausente numa API antiga: vale o perfil). */ scopes?: string[] };
export type AuthState = {
  status: 'loading' | 'off' | 'anon' | 'in' | 'unreachable' | 'nologin';
  user?: SessionUser;
  /** A API tem o login com Google configurado. */
  google: boolean;
  /** A API aceita a entrada de desenvolvimento (sem Google). */
  dev: boolean;
  /** Aviso para a tela de entrada (ex.: sessão expirada). */
  notice?: string;
};

/**
 * E-mail da entrada de desenvolvimento. Exportado porque a tela de entrada precisa do MESMO valor: enquanto ela
 * repetia a string, o preenchimento automático do navegador trocava por uma variante parecida (brztolkin por
 * brtzolkin) e a API respondia 403 "não está na equipe", sem ninguém entender o porquê.
 */
export const DEV_ADMIN_EMAIL = ((import.meta.env.VITE_DEV_LOGIN_EMAIL as string | undefined) ?? '').trim() || 'brtzolkin@gmail.com';
const DEV_LOGOUT_KEY = 'kalidash.devLoggedOut';
const isLocalhost = () =>
  typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const authStore = createStore<AuthState>({ status: 'loading', google: false, dev: false });
export const useAuth = () => useStore(authStore)[0];

/** Id de quem está logado, ou undefined sem login (as telas de exemplo usam o usuário fictício). */
export const sessionUserId = () => authStore.get().user?.id;

let installed = false;

/** Faz o fetch mandar o cookie para a API e voltar ao login quando a sessão acaba (401). */
function installSessionFetch() {
  if (installed) return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(API_URL)) return original(input, init);
    let res: Response;
    try {
      res = await original(input, { ...init, credentials: 'include' });
    } catch (err) {
      // API fora do ar (reiniciando, por exemplo) não é sessão expirada: a tela de sem conexão tem "Tentar de novo",
      // a de entrada não. Dizer "sua sessão terminou" aqui manda a pessoa fazer login à toa.
      const abortado = err instanceof DOMException && err.name === 'AbortError';
      if (!abortado && authStore.get().status === 'in') {
        authStore.set((s) => ({ ...s, status: 'unreachable', notice: 'A API não respondeu. Ela pode estar reiniciando.' }));
      }
      throw err;
    }
    if (res.status === 401 && authStore.get().status === 'in') {
      authStore.set((s) => ({ ...s, status: 'anon', user: undefined, notice: 'Sua sessão terminou. Entre de novo.' }));
      // a tela de entrada precisa saber quais formas de entrar a API oferece
      void original(`${API_URL}/auth/me`, { credentials: 'include' })
        .then((r) => r.json())
        .then((b: { google?: boolean; dev?: boolean }) => authStore.set((s) => ({ ...s, google: !!b.google, dev: !!b.dev })))
        .catch(() => undefined);
    }
    return res;
  };
}

export async function initAuth(): Promise<void> {
  let res: Response | null = null;
  try {
    res = await apiFetch(`/auth/me`, { credentials: 'include' });
  } catch {
    /* rede fora do ar, CORS ou API desligada */
  }
  const outcome = classifyMe(res ? res.status : null);
  if (outcome === 'ok' || outcome === 'unauthorized') writeConfigured(true);
  else if (outcome === 'missing') writeConfigured(false);
  const decision = decideAuth(outcome, readConfigured(), ALLOW_NO_LOGIN);
  if (decision === 'in' && res) {
    installSessionFetch();
    const user = (await res.json()) as SessionUser;
    try {
      const savedAvatar = localStorage.getItem('kalidash_user_avatar_' + user.id);
      if (savedAvatar) user.avatarUrl = savedAvatar;
    } catch { /* ignore */ }
    authStore.set({ status: 'in', user, google: false, dev: false });
  } else if (decision === 'anon' && res) {
    installSessionFetch();
    const body = (await res.json().catch(() => ({}))) as { google?: boolean; dev?: boolean };
    let explicitlyLoggedOut = false;
    try { explicitlyLoggedOut = Boolean(sessionStorage.getItem(DEV_LOGOUT_KEY)); } catch { /* ignore */ }
    if (body.dev && isLocalhost() && !explicitlyLoggedOut) {
      const err = await devLogin(DEV_ADMIN_EMAIL);
      if (err === null) return;
    }
    authStore.set({ status: 'anon', google: !!body.google, dev: !!body.dev });
  } else {
    authStore.set({ status: decision, google: false, dev: false });
  }
}

/** Botão "Tentar de novo" da tela de sem conexão. */
export function retryAuth(): void {
  authStore.set({ status: 'loading', google: false, dev: false });
  void initAuth();
}

export const startGoogleLogin = () => { window.location.href = `${API_URL}/auth/google/login`; };

/** Entrada de desenvolvimento (a API só aceita do próprio computador, com AUTH_DEV_LOGIN=1). */
export async function devLogin(email: string): Promise<string | null> {
  try {
    const res = await apiFetch(`/auth/dev/login`, { method: 'POST', credentials: 'include', json: { email } });
    if (!res.ok) {
      if (res.status !== 403) return 'Não foi possível entrar.';
      // Dizer qual e-mail esta instalação espera: em desenvolvimento não é segredo, e poupa a caça ao erro de digitação.
      return email.trim().toLowerCase() === DEV_ADMIN_EMAIL.toLowerCase()
        ? `Este e-mail não está na equipe deste servidor (${DEV_ADMIN_EMAIL}). Confira AUTH_ROOT_ADMIN na API.`
        : `Este e-mail não está na equipe. Em desenvolvimento, use ${DEV_ADMIN_EMAIL}.`;
    }
    try { sessionStorage.removeItem(DEV_LOGOUT_KEY); } catch { /* ignore */ }
    authStore.set({ status: 'in', user: (await res.json()) as SessionUser, google: false, dev: false });
    return null;
  } catch {
    return 'A API não respondeu.';
  }
}

export async function logout(): Promise<void> {
  try { sessionStorage.setItem(DEV_LOGOUT_KEY, '1'); } catch { /* ignore */ }
  try {
    await apiFetch(`/auth/logout`, { method: 'POST', credentials: 'include' });
  } finally {
    await clearUserCaches();
    // recarrega para largar da memória tudo o que a pessoa carregou
    window.location.reload();
  }
}

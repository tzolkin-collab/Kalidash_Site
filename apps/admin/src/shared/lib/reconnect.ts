// Reconexão automática depois de uma falha transitória da API.
//
// Sem isto, o admin que tropeça num 502 do proxy, num cold start do container ou numa sessão que
// acabou de expirar cai em modo local e **fica lá até o F5**: a tela passa a dizer que a API está
// desligada com a API no ar, e o que o usuário digitar nesse meio-tempo não vai para o servidor.
// O 404 (recurso realmente desligado por flag) não entra aqui — esse estado é definitivo.

const DELAYS_MS = [5_000, 15_000, 45_000];

export type Reconnector = {
  /** Agenda nova tentativa depois de uma falha transitória (backoff + volta da rede ou da aba). */
  schedule: () => void;
  /** Para de tentar: ou conectou, ou o recurso está desligado por flag (404). */
  clear: () => void;
};

/** `delaysMs` só é trocado nos testes, para não esperar o backoff real. */
export function createReconnector(retry: () => Promise<unknown>, delaysMs: number[] = DELAYS_MS): Reconnector {
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let listening = false;
  let running = false;

  const run = () => {
    if (running) return;
    running = true;
    void Promise.resolve(retry()).catch(() => {}).finally(() => { running = false; });
  };

  const onWake = () => {
    // Rede ou aba voltaram: não faz sentido esperar o resto do backoff.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    run();
  };

  const listen = () => {
    if (listening || typeof window === 'undefined') return;
    listening = true;
    window.addEventListener('online', onWake);
    document.addEventListener('visibilitychange', onWake);
  };

  const unlisten = () => {
    if (!listening || typeof window === 'undefined') return;
    listening = false;
    window.removeEventListener('online', onWake);
    document.removeEventListener('visibilitychange', onWake);
  };

  return {
    schedule() {
      // As tentativas cronometradas são limitadas; a volta da rede/aba continua valendo depois disso.
      listen();
      if (timer || attempt >= delaysMs.length) return;
      const delay = delaysMs[attempt];
      attempt += 1;
      timer = setTimeout(() => { timer = undefined; run(); }, delay);
    },
    clear() {
      attempt = 0;
      if (timer) { clearTimeout(timer); timer = undefined; }
      unlisten();
    },
  };
}

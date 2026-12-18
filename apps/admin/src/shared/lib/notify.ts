import type { Blocker } from '../../features/workflow/lib/gate';
import { createStore, newId, useStore } from './store.ts';
import type { SomAcao } from './notifySound.ts';

// Caixa de notificações (notificacoes.md §1): três categorias num sino só.
//  - erro: falha de infraestrutura/acesso. Urgente, nunca silenciável (hoje só a UI sabe gerar; o
//    backend vai gerar quando houver API de notificações).
//  - aviso: uma regra do sistema barrou a ação (ex.: gate de etapa). Toast no canto inferior
//    esquerdo + cópia na caixa. Nunca só um dos dois.
//  - notificacao: acompanhamento de negócio (tarefa atrasada, oportunidade avançou…). Só na caixa.
// O histórico fica no navegador (localStorage, últimas 100): a caixa ainda não tem API/servidor.

export type Categoria = 'erro' | 'aviso' | 'notificacao';

export type Aviso = {
  id: string;
  at: string;
  category: Categoria;
  read: boolean;
  title: string;
  detail: string;
  /** Para onde ir ao clicar. */
  entityRef?: { kind: 'lead' | 'opportunity' | 'person' | 'company'; id: string };
};

export const MAX_ITEMS = 100;
const KEY = 'kalidash.notificacoes.v1';
const PUSH_KEY = 'kalidash.push.v1';
const SOUND_KEY = 'kalidash.sound.v1';

const load = <T,>(key: string, fallback: T): T => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, value: unknown) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage cheio ou bloqueado: a caixa segue só em memória */
  }
};

/** Itens antigos (antes de category/read existirem) ganham os padrões. */
const migrate = (list: Partial<Aviso>[]): Aviso[] =>
  list.map((a) => ({ category: 'aviso', read: true, title: '', detail: '', id: newId('aviso'), at: new Date().toISOString(), ...a }) as Aviso).slice(0, MAX_ITEMS);

export const avisosStore = createStore<Aviso[]>(migrate(load<Partial<Aviso>[]>(KEY, [])));
avisosStore.subscribe(() => save(KEY, avisosStore.get()));

/** Toasts visíveis agora (subconjunto de avisosStore, some sozinho). */
export const activeToastsStore = createStore<string[]>([]);

/** Preferência do aviso do navegador (Configurações → Notificações). A caixa nunca desliga. */
export const pushPrefStore = createStore<boolean>(load<boolean>(PUSH_KEY, false));
pushPrefStore.subscribe(() => save(PUSH_KEY, pushPrefStore.get()));

/** Preferência de som para novos alertas e notificações. */
export const soundPrefStore = createStore<boolean>(load<boolean>(SOUND_KEY, false));
soundPrefStore.subscribe(() => save(SOUND_KEY, soundPrefStore.get()));

const TOAST_MS = 6000;

/** Som curto via Web Audio API; seguro em Node/testes e quando o navegador bloqueia autoplay. */
export function playNotificationSound(category: Categoria, force = false, sound: SomAcao = 'padrao'): void {
  try {
    if (sound === 'mudo') return;
    if ((!force && !soundPrefStore.get()) || typeof window === 'undefined') return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    let freqs: [number, number] =
      category === 'erro' ? [440, 330] : category === 'aviso' ? [587.33, 440] : [587.33, 880];
    let type: OscillatorType = category === 'erro' ? 'triangle' : 'sine';
    if (sound === 'suave') { freqs = [523.25, 659.25]; type = 'sine'; }
    else if (sound === 'alerta') { freqs = [880, 660]; type = 'square'; }

    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.085;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.06, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    });

    const closer = setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
    (closer as { unref?: () => void }).unref?.();
  } catch {
    /* ambiente sem áudio ou bloqueado antes de gesto */
  }
}

/** Notificação do navegador: só com a preferência ligada, permissão concedida e a aba em segundo plano. */
function browserPush(a: Aviso) {
  try {
    if (!pushPrefStore.get() || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted' || !document.hidden) return;
    new Notification(a.title, { body: a.detail, tag: a.id });
  } catch {
    /* navegador sem suporte */
  }
}

/** Repetição idêntica (mesmo tipo, título e detalhe) dentro desta janela não vira outra notificação: um laço de erro não pode afogar a caixa. */
export const REPEAT_WINDOW_MS = 30_000;

function add(category: Categoria, title: string, detail: string, entityRef: Aviso['entityRef'], toast: boolean, sound: SomAcao = 'padrao') {
  const last = avisosStore.get()[0];
  if (last && last.category === category && last.title === title && last.detail === detail && Date.now() - Date.parse(last.at) < REPEAT_WINDOW_MS) return last;
  const aviso: Aviso = { id: newId('aviso'), at: new Date().toISOString(), category, read: false, title, detail, entityRef };
  avisosStore.set((prev) => [aviso, ...prev].slice(0, MAX_ITEMS));
  if (toast) {
    activeToastsStore.set((prev) => [aviso.id, ...prev]);
    const timer = setTimeout(() => dismissToast(aviso.id), TOAST_MS);
    (timer as { unref?: () => void }).unref?.();
  }
  playNotificationSound(category, false, sound);
  browserPush(aviso);
  return aviso;
}

/** Aviso: uma regra barrou a ação. Toast + cópia na caixa. */
export const pushAviso = (title: string, detail: string, entityRef?: Aviso['entityRef']) => add('aviso', title, detail, entityRef, true);
/** Erro: falha de infraestrutura ou acesso. Toast + caixa, sempre. */
export const pushErro = (title: string, detail: string) => add('erro', title, detail, undefined, true);
/** Notificação de negócio: só na caixa (e no navegador, se ligado). */
export const pushNotificacao = (title: string, detail: string, entityRef?: Aviso['entityRef'], sound: SomAcao = 'padrao') => add('notificacao', title, detail, entityRef, false, sound);

export function dismissToast(id: string) {
  activeToastsStore.set((prev) => prev.filter((x) => x !== id));
}

export const unreadCount = (list: Aviso[]) => list.filter((a) => !a.read).length;
export const markRead = (id: string) => avisosStore.set((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
export const markAllRead = () => avisosStore.set((prev) => prev.map((a) => (a.read ? a : { ...a, read: true })));
export const clearAll = () => avisosStore.set([]);

/** Liga/desliga o aviso do navegador; ao ligar, pede a permissão. Devolve o estado final. */
export async function setPush(on: boolean): Promise<boolean> {
  if (!on) {
    pushPrefStore.set(false);
    return false;
  }
  if (typeof Notification === 'undefined') return false;
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  const ok = permission === 'granted';
  pushPrefStore.set(ok);
  return ok;
}

/** Liga/desliga os sons de notificação; ao ligar, toca uma prévia curta para confirmar. */
export function setSound(on: boolean): boolean {
  soundPrefStore.set(on);
  if (on) playNotificationSound('notificacao', true);
  return on;
}

/** Estado atual de permissão do navegador para notificações push locais. */
export function getPushPermission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** Envia uma notificação de teste no navegador, pedindo permissão se necessário. */
export async function testBrowserPush(): Promise<{ ok: boolean; reason?: string }> {
  if (typeof Notification === 'undefined') return { ok: false, reason: 'Este navegador não suporta notificações.' };
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') {
    return { ok: false, reason: 'O navegador bloqueou as notificações. Libere nas permissões do site e tente de novo.' };
  }
  pushPrefStore.set(true);
  try {
    new Notification('Kalidash — Notificações ativas', {
      body: 'Alertas de erros, bloqueios e atualizações do funil aparecerão aqui.',
    });
  } catch {
    /* navegador bloqueou criação direta */
  }
  return { ok: true };
}

/** Mensagem pronta pra um gate barrado: junta os nomes das tarefas que ainda travam. */
export function avisoForBlockers(entityName: string, blockers: Blocker[]): { title: string; detail: string } {
  return avisoForLabels(entityName, blockers.map((b) => b.requirement.label));
}

/** Mesma mensagem a partir só dos nomes das tarefas (é o que a API devolve no 409 do gate). */
export function avisoForLabels(entityName: string, names: string[]): { title: string; detail: string } {
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
  return {
    title: `${entityName} não pode avançar`,
    detail: names.length === 1 ? `Pendente: ${list}.` : `${names.length} tarefas pendentes: ${list}.`,
  };
}

export const useAvisos = () => useStore(avisosStore);
export const useActiveToasts = () => useStore(activeToastsStore);
export const usePushPref = () => useStore(pushPrefStore);
export const useSoundPref = () => useStore(soundPrefStore);

/** Mescla notificações recebidas da API sem duplicar por id nem apagar alertas locais do navegador. */
export function mergeServerNotifications(serverItems: Aviso[]): void {
  if (!Array.isArray(serverItems) || serverItems.length === 0) return;
  const serverIds = new Set(serverItems.map((i) => i.id));
  const localOnly = avisosStore.get().filter((a) => !serverIds.has(a.id) && !a.id.startsWith('ntf_'));
  const combined = [...serverItems, ...localOnly]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_ITEMS);
  avisosStore.set(combined);
}

/** Busca notificações persistidas no servidor (GET /api/notifications). Falha em silêncio se offline ou 404. */
export async function syncServerNotifications(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { apiFetch } = await import('../api/http');
    const res = await apiFetch('/api/notifications?limit=50');
    if (!res.ok) return;
    const list = (await res.json()) as Aviso[];
    mergeServerNotifications(list);
  } catch {
    /* API desligada ou rota ausente: mantém a caixa local */
  }
}

export async function markServerRead(id: string): Promise<void> {
  markRead(id);
  if (typeof window === 'undefined' || !id.startsWith('ntf_')) return;
  try {
    const { apiFetch } = await import('../api/http');
    await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
  } catch {
    /* melhor esforço */
  }
}

export async function markAllServerRead(): Promise<void> {
  markAllRead();
  if (typeof window === 'undefined') return;
  try {
    const { apiFetch } = await import('../api/http');
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
  } catch {
    /* melhor esforço */
  }
}

/* Sessões do site (01/12), no modelo do rastreamento do Natal: cada visita grava, no nosso banco, as páginas vistas e
 * o tempo em cada uma, os CTAs clicados, as etapas de formulário (quem começou e não enviou = lead parcial), a rolagem
 * e a conversão. O admin mostra em Analytics > Sessões e Tempo real (apps/api/site_sessions.go).
 *
 * - Visitante: id aleatório em localStorage (kld_vid). Sessão: id em localStorage (kld_sess), nova depois de 30 minutos
 *   parada; vale para todas as abas da visita. Nenhum cookie, nenhum dado pessoal: formulário registra o nome do
 *   formulário e da etapa, nunca o que foi digitado.
 * - Os eventos vão em lotes para /api/track (mesma origem, app/api/track/route.ts); ao sair da página, por sendBeacon.
 * - CTAs e início de formulário são lidos sozinhos (cliques e foco no documento): um formulário entra no rastreio com
 *   data-track-form="nome"; um botão que não é link de diagnóstico, WhatsApp, e-mail ou download entra com
 *   data-cta="rótulo". Etapas de formulário de várias páginas: trackFormStep.
 * - O envio (form_submit) é avisado pelo próprio formulário, com trackFormSubmit, depois da validação dele. Antes o
 *   submit do documento contava também os envios barrados pela validação (e o de material contava duas vezes).
 * - Fora: /preview e /admin (lib/untracked.ts), como as outras tags. */

import { ctaOf, originSearch, randomId, scrollMarks, sessionToUse, type Cta, type StoredSession } from "./sessionCore";
import { isUntracked } from "./untracked";

type EventName = "page_view" | "cta_click" | "scroll" | "form_start" | "form_step" | "form_error" | "form_submit" | "lead" | "signup" | "ping";
type QueuedEvent = { name: EventName; t: number; url: string; title?: string; referrer?: string; data?: Record<string, string | number> };

const VISITOR_KEY = "kld_vid";
const SESSION_KEY = "kld_sess";
const ENDPOINT = "/api/track";
const FLUSH_DELAY_MS = 3000;
const PRESENCE_MS = 30_000;
const ACTIVE_MS = 2 * 60_000; // presença só enquanto a pessoa mexeu na página nos últimos 2 minutos
const MAX_QUEUE = 40;

let started = false;
const queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let visitor = { id: "", isNew: false };
let lastActivity = 0;
let firstView = true;
let scrollDone = new Set<number>();
let formsStarted = new Set<string>();

// Só depois de startSessionTracking, que só o público liga (components/Analytics): antes os formulários da equipe
// (?interno=1) e do endereço *.vercel.app ainda gravavam sessão, lead e etapas no nosso banco.
const off = () => typeof window === "undefined" || !started || isUntracked(window.location.pathname);
// Caminho e, da busca, só a origem (sessionCore.originSearch): antes ia a busca inteira, com o que viesse nela.
const here = () => window.location.pathname + originSearch(window.location.search);

function readJSON<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* modo privado sem storage: a sessão vale só nesta página */
  }
}

function ensureVisitor() {
  if (visitor.id) return;
  let id = "";
  try {
    id = window.localStorage.getItem(VISITOR_KEY) || "";
  } catch {
    /* sem storage */
  }
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    id = randomId("v_");
    write(VISITOR_KEY, id);
    visitor = { id, isNew: true };
    return;
  }
  visitor = { id, isNew: false };
}

let memorySession: StoredSession | null = null;

/** Sessão atual (renova o "parado desde"). renewed = abriu sessão nova agora. */
function session(now = Date.now()): { id: string; renewed: boolean } {
  ensureVisitor();
  const hadSession = memorySession !== null;
  const stored = readJSON<StoredSession>(SESSION_KEY) ?? memorySession;
  const renewed = sessionToUse(stored, now) === "new";
  const id = renewed || !stored ? randomId("s_") : stored.id;
  memorySession = { id, at: now };
  write(SESSION_KEY, JSON.stringify(memorySession));
  if (renewed && hadSession) visitor.isNew = false; // segunda visita do mesmo navegador, com a aba aberta
  return { id, renewed };
}

/** Id da sessão atual, para ir junto no lead (atribuição session_id): liga o lead à ficha da visita. */
export function currentSessionId(): string {
  if (off()) return "";
  const stored = readJSON<StoredSession>(SESSION_KEY) ?? memorySession;
  return stored && sessionToUse(stored, Date.now()) === "keep" ? stored.id : "";
}

function enqueue(ev: Omit<QueuedEvent, "t" | "url"> & { url?: string }, flushNow = false) {
  if (off()) return;
  const now = Date.now();
  const { renewed } = session(now);
  // A API só abre sessão com uma página vista: se a visita expirou com a página aberta, a sessão nova começa por ela.
  if (renewed && ev.name !== "page_view") {
    queue.push({ name: "page_view", t: now, url: here(), title: document.title });
    scrollDone = new Set();
    formsStarted = new Set();
  }
  queue.push({ ...ev, t: now, url: ev.url ?? here() });
  if (queue.length >= MAX_QUEUE || flushNow) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_DELAY_MS);
}

function flush(beacon = false) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length) return;
  const stored = readJSON<StoredSession>(SESSION_KEY) ?? memorySession;
  if (!stored) return;
  const events = queue.splice(0, MAX_QUEUE);
  const body = JSON.stringify({ sid: stored.id, vid: visitor.id, new: visitor.isNew || undefined, now: Date.now(), events });
  try {
    if (beacon && navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) return;
    void fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    /* rede fora: a visita fica sem esses eventos */
  }
  if (queue.length) flush(beacon);
}

/** Uma página vista. Chamado pelo components/Analytics a cada troca de rota. */
export function trackPageView() {
  if (off()) return;
  let referrer = "";
  if (firstView) {
    try {
      if (document.referrer && new URL(document.referrer).host !== window.location.host) referrer = document.referrer;
    } catch {
      /* referrer inválido */
    }
  }
  firstView = false;
  scrollDone = new Set();
  formsStarted = new Set();
  lastActivity = Date.now();
  enqueue({ name: "page_view", title: document.title, ...(referrer ? { referrer } : {}) }, true);
}

/** Evento avulso da sessão (lead, inscrição, etapa de formulário). */
export function trackSessionEvent(name: Exclude<EventName, "page_view" | "ping">, data: Record<string, string | number> = {}, flushNow = false) {
  enqueue({ name, data }, flushNow);
}

/*
 * Formulários já começados NESTA sessão, guardados no navegador. O Set em memória zera a cada página vista; sem isto,
 * recarregar ou voltar à página do material soltava outro form_start na mesma sessão (Papo site, 16/12/2026: "a pessoa
 * fica entrando e saindo e ele vai marcando de novo"). Sessão nova (30 min parada) começa do zero.
 */
const FORMS_KEY = "kld_forms";
type FormMarks = { sid: string; started: string[] };

function startedInSession(form: string): boolean {
  const sid = currentSessionId();
  const marks = sid ? readJSON<FormMarks>(FORMS_KEY) : null;
  return !!marks && marks.sid === sid && Array.isArray(marks.started) && marks.started.includes(form);
}

function markStarted(form: string) {
  formsStarted.add(form);
  const sid = currentSessionId();
  if (!sid) return;
  const marks = readJSON<FormMarks>(FORMS_KEY);
  const started = marks && marks.sid === sid && Array.isArray(marks.started) ? marks.started : [];
  if (!started.includes(form)) write(FORMS_KEY, JSON.stringify({ sid, started: [...started, form].slice(-20) }));
}

/** Etapa alcançada num formulário de várias etapas (o nome da etapa, nunca o que foi preenchido). */
export function trackFormStep(form: string, step: string) {
  markStarted(form);
  enqueue({ name: "form_step", data: { form, step } }, true);
}

/**
 * Envio de formulário que a API aceitou (chamado depois da resposta ok). Antes saía antes do envio: um 422, um 5xx ou
 * a rede fora ficavam como "Enviou o formulário" no admin, e cada nova tentativa somava outro. Robô (ignored) e
 * reenvio do mesmo event_id (duplicate) não contam.
 */
export function trackFormSubmit(form: string, res: { ignored?: boolean; duplicate?: boolean } = {}) {
  if (res.ignored || res.duplicate) return;
  enqueue({ name: "form_submit", data: { form } }, true);
}

/** Campos com erro de validação (só os nomes). */
export function trackFormError(form: string, fields: string[]) {
  if (fields.length) enqueue({ name: "form_error", data: { form, field: fields.join(",").slice(0, 160) } });
}

function placementOf(el: Element): string {
  const block = el.closest<HTMLElement>("[data-block]")?.dataset.block;
  return block || el.closest("section[id]")?.id || "";
}

/* Quem mais quer saber dos CTAs clicados (components/Analytics: o WhatsApp vira Contact no Pixel e no GA4). A mesma regra
 * do ctaOf vale para a sessão e para a mídia. */
type CtaListener = (cta: Cta & { placement: string }) => void;
const ctaListeners = new Set<CtaListener>();
export function onCtaClick(fn: CtaListener): () => void {
  ctaListeners.add(fn);
  return () => {
    ctaListeners.delete(fn);
  };
}

function onClick(e: MouseEvent) {
  if (off()) return;
  const el = (e.target as Element | null)?.closest?.("a, button, [data-cta]");
  if (!el) return;
  const cta = ctaOf({
    href: el.getAttribute("href") || "",
    text: el.getAttribute("aria-label") || el.textContent || "",
    marked: el.getAttribute("data-cta") || undefined,
    download: el.hasAttribute("download"),
    origin: window.location.origin,
  });
  if (!cta) return;
  const placement = placementOf(el);
  // Link que sai da página: vai na hora (o beacon da saída cobre o resto).
  enqueue({ name: "cta_click", data: { label: cta.label, href: cta.href, ...(placement ? { placement } : {}) } }, true);
  for (const fn of ctaListeners) {
    try {
      fn({ ...cta, placement });
    } catch {
      /* um ouvinte com erro não derruba o clique */
    }
  }
}

function formNameOf(el: Element | null): { form: HTMLFormElement; name: string } | null {
  const form = el?.closest?.("form");
  const name = form?.getAttribute("data-track-form");
  return form && name ? { form, name } : null;
}

function onFocusIn(e: FocusEvent) {
  const target = e.target as Element | null;
  if (!target?.matches?.("input, textarea, select")) return;
  const f = formNameOf(target);
  if (!f || formsStarted.has(f.name) || startedInSession(f.name)) return;
  formsStarted.add(f.name);
  enqueue({ name: "form_start", data: { form: f.name, ...(placementOf(f.form) ? { placement: placementOf(f.form) } : {}) } });
  markStarted(f.name); // depois do enqueue: se a sessão renovou ali, a marca vai para a sessão nova
}

let scrollQueued = false;
function onScroll() {
  lastActivity = Date.now();
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    const doc = document.documentElement;
    const total = doc.scrollHeight - window.innerHeight;
    if (total < 200) return; // página curta: rolagem não diz nada
    const percent = Math.round(((window.scrollY + window.innerHeight) / doc.scrollHeight) * 100);
    for (const m of scrollMarks(percent, scrollDone)) {
      scrollDone.add(m);
      enqueue({ name: "scroll", data: { depth: m } });
    }
  });
}

function presence() {
  if (document.visibilityState !== "visible" || Date.now() - lastActivity > ACTIVE_MS) return;
  enqueue({ name: "ping" }, true);
}

function onHide() {
  if (document.visibilityState === "hidden") {
    // Fecha o tempo na página, só com a sessão ainda viva: uma aba parada há horas reabria a visita velha (duração
    // inflada e "No site agora") ao ser escondida.
    if (!off() && currentSessionId()) queue.push({ name: "ping", t: Date.now(), url: here() });
    flush(true);
  }
}

/** Liga os ouvintes uma vez por carregamento (components/Analytics). */
export function startSessionTracking() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Uma instalação por página, mesmo se o módulo for carregado de novo (recarga a quente no desenvolvimento): ouvintes
  // em dobro mandariam cada evento várias vezes.
  const w = window as Window & { __kldSessions?: boolean };
  if (w.__kldSessions) return;
  w.__kldSessions = true;
  lastActivity = Date.now();
  const active = () => {
    lastActivity = Date.now();
  };
  document.addEventListener("click", onClick, { capture: true });
  document.addEventListener("focusin", onFocusIn);
  window.addEventListener("scroll", onScroll, { passive: true });
  for (const ev of ["pointerdown", "keydown", "mousemove", "touchstart"]) window.addEventListener(ev, active, { passive: true });
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", () => flush(true));
  setInterval(presence, PRESENCE_MS);
}

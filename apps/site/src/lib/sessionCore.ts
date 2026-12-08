/* Regras puras do rastreador de sessões (lib/sessionTracker.ts), sem DOM e sem imports de valor: testadas com
 * `node --test` em test-unit/sessionCore.test.ts. */

/** Visita parada por 30 minutos acaba: o próximo evento abre outra (mesma janela do GA4 e do Natal). */
export const SESSION_IDLE_MS = 30 * 60 * 1000;

export type StoredSession = { id: string; at: number };

/** Continua a sessão guardada ou pede uma nova (sem sessão, inválida ou parada há mais de 30 minutos). */
export function sessionToUse(stored: StoredSession | null, now: number): "keep" | "new" {
  if (!stored || typeof stored.id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(stored.id)) return "new";
  if (typeof stored.at !== "number" || now - stored.at > SESSION_IDLE_MS || stored.at > now + 60_000) return "new";
  return "keep";
}

export function randomId(prefix: string, rand: () => number = Math.random): string {
  let out = prefix;
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 16; i++) out += abc[Math.floor(rand() * abc.length)];
  return out;
}

/** Busca que vai para a sessão: só as UTMs e os ids de clique (a API tira daí a origem da visita e grava o resto como
 *  "teve clique"). O resto da busca (?email=, tokens, códigos) não sai do navegador. */
const ORIGIN_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "gbraid", "wbraid", "fbclid"];
export function originSearch(search: string): string {
  const q = new URLSearchParams(search);
  const out = new URLSearchParams();
  for (const k of ORIGIN_PARAMS) {
    const v = q.get(k);
    if (v) out.set(k, v);
  }
  const s = out.toString();
  return s ? `?${s}` : "";
}

export type Cta = { label: string; href: string; kind: "diagnostico" | "whatsapp" | "email" | "download" | "marcado" };

/**
 * O clique conta como CTA? Sim para: elemento marcado com data-cta, link para o diagnóstico, WhatsApp (menos o botão
 * de compartilhar, que é "share"), e-mail e download de material. href volta só com o caminho (internos) ou o host
 * (externos): a busca pode ter dados.
 */
export function ctaOf(input: { href: string; text: string; marked?: string; download?: boolean; origin: string }): Cta | null {
  const label = (input.marked || input.text || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const raw = input.href.trim();
  let url: URL | null = null;
  try {
    url = raw ? new URL(raw, input.origin) : null;
  } catch {
    url = null;
  }
  const short = !url ? "" : url.protocol === "mailto:" ? "mailto" : url.origin === input.origin ? url.pathname + (url.hash || "") : url.host;
  if (input.marked) return { label, href: short, kind: "marcado" };
  if (!url) return null;
  if (input.download) return { label, href: short, kind: "download" };
  if (url.protocol === "mailto:") return { label, href: short, kind: "email" };
  const host = url.host.replace(/^www\./, "");
  // wa.link é o encurtador que o site usa (config.whatsappUrl): antes ficava de fora e nenhum clique de WhatsApp contava.
  if (host === "wa.me" || host === "wa.link" || (host.endsWith("whatsapp.com") && !url.searchParams.has("text"))) {
    return { label, href: short, kind: "whatsapp" };
  }
  if (url.origin === input.origin && (url.pathname.replace(/\/+$/, "") === "/diagnostico" || url.hash === "#diagnostico")) {
    return { label, href: short, kind: "diagnostico" };
  }
  return null;
}

/** Marcos de rolagem que ainda não foram contados nesta página (25, 50, 75 e 100%). */
export function scrollMarks(percent: number, done: Set<number>): number[] {
  return [25, 50, 75, 100].filter((m) => percent >= m && !done.has(m));
}

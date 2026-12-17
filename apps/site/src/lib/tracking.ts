/* Atribuição e conversão dos formulários do site (camada navegador).
 *
 * - UTMs e ids de clique (gclid, fbclid, gbraid, wbraid) são guardados ao chegar ao site, não lidos só na hora
 *   do envio: quem entra pela Home com UTM e converte em /diagnostico continua atribuído.
 *   · último toque (utm_*, ids de clique): troca inteiro quando chega uma nova campanha; expira em 90 dias.
 *   · primeiro toque (first_utm_*, first_click, first_referrer, landing_page, first_seen_at): gravado uma vez e
 *     nunca sobrescrito. Vai inteiro no envio: a peça (utm_content), o tipo de clique de anúncio e o site de origem
 *     da primeira visita, para o canal de descoberta não virar "Direto" quando a pessoa volta depois por outra campanha.
 * - UTMs na convenção (trackingCore.normalizeUTM), a mesma da API e do admin.
 * - Cada envio de formulário leva um event_id (newEventId), repetido nas novas tentativas do mesmo envio.
 *   A API usa esse id para não gravar o lead duas vezes e para a Meta juntar o Pixel com a API de Conversões.
 * - Conversão: o Pixel dispara Lead com o mesmo event_id. O GA4 conta generate_lead por UMA camada só: se a API
 *   avisar que envia pelo Measurement Protocol (serverSide.ga4), o navegador não dispara.
 * A camada servidor está em apps/api/tracking.go. */

import { cookieValue, gaClientIdFrom, gaSessionIdFrom, nextLastTouch, normalizeUTM, type LastTouch } from "./trackingCore";
import type { ShareMethod } from "./trackingCore";
import { currentSessionId, trackSessionEvent } from "./sessionTracker";
import { trackingScope } from "./trackingScope";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const CLICK_KEYS = ["gclid", "gbraid", "wbraid", "fbclid"] as const;
const LAST_KEYS = [...UTM_KEYS, ...CLICK_KEYS] as const;
const STORE_KEY = "kld_attr";
const REFERRER_KEY = "kld_referrer";
const LAST_TOUCH_TTL_MS = 90 * 24 * 60 * 60 * 1000;

// referrer: último toque vindo de outro site sem UTM (busca, indicação), trackingCore.nextLastTouch.
type Touch = Partial<Record<(typeof LAST_KEYS)[number], string>> & { at?: number; fbclid_at?: number; referrer?: string };
interface Stored {
  first?: Touch & { landing_page?: string; referrer?: string };
  last?: Touch;
}

function readStore(): Stored {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "{}") as Stored;
  } catch {
    return {};
  }
}

function writeStore(s: Stored) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* modo privado ou armazenamento bloqueado: segue só com a URL */
  }
}

function touchFromUrl(search: string): Touch {
  const q = new URLSearchParams(search);
  const t: Touch = {};
  for (const k of LAST_KEYS) {
    let v = q.get(k)?.trim();
    // Convenção de UTMs (a mesma da API ao gravar). Ids de clique (gclid, fbclid…) ficam como vieram: diferenciam
    // maiúsculas e a Meta/Google recusam o id alterado.
    if (v && k.startsWith("utm_")) v = normalizeUTM(v);
    if (v) t[k] = v.slice(0, 300);
  }
  return t;
}

const hasTouch = (t: Touch) => LAST_KEYS.some((k) => t[k]);

/* Referência de outro site nesta visita (navegação interna não conta como origem). */
function externalReferrer(): string {
  try {
    if (document.referrer && new URL(document.referrer).host !== window.location.host) return document.referrer.slice(0, 500);
  } catch {
    /* referrer inválido */
  }
  return "";
}

/* Primeira página deste carregamento já vista? Na navegação do Next o document.referrer continua o da entrada: só a
 * primeira página conta como chegada de outro site (trackingCore.nextLastTouch). */
let landingSeen = false;

/* Recarregar e voltar/avançar mantêm o document.referrer da entrada: não são chegada nova. Antes, recarregar o
 * /diagnostico depois de entrar por um anúncio (utm + fbclid, vindo do facebook.com) trocava o último toque por
 * "indicação do facebook.com" e o lead perdia a campanha e o id do clique. */
function isFreshNavigation(): boolean {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return !nav || nav.type === "navigate" || nav.type === "prerender";
  } catch {
    return true;
  }
}

/* Chamado a cada página vista (components/Analytics). Grava primeiro e último toque. */
export function captureAttribution() {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const store = readStore();
  const touch = touchFromUrl(window.location.search);
  const referrer = externalReferrer();
  // A URL da página (UTM, clique) vale sempre (nextLastTouch); só a chegada pelo referrer depende de ser navegação nova.
  const landing = !landingSeen && isFreshNavigation();
  landingSeen = true;

  store.last = nextLastTouch(store.last as LastTouch | undefined, touch as LastTouch, referrer, landing, now) as Touch | undefined;
  if (!store.first) {
    store.first = { ...touch, at: now, landing_page: window.location.pathname + window.location.search, ...(referrer ? { referrer } : {}) };
  }
  writeStore(store);

  // Referência externa da sessão.
  try {
    if (referrer && !sessionStorage.getItem(REFERRER_KEY)) sessionStorage.setItem(REFERRER_KEY, referrer);
  } catch {
    /* sem sessionStorage */
  }
}

/* Atribuição completa do envio. A URL atual vence o último toque guardado (o anúncio mais recente). */
export function getAttribution(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const now = Date.now();
  const store = readStore();
  const current = touchFromUrl(window.location.search);
  const last: Touch = hasTouch(current)
    ? { ...current, fbclid_at: current.fbclid && store.last?.fbclid === current.fbclid ? store.last.fbclid_at : now }
    : store.last && store.last.at && now - store.last.at < LAST_TOUCH_TTL_MS
      ? store.last
      : {};

  const attr: Record<string, string> = {
    page_url: window.location.href.split("#")[0],
    device: window.innerWidth < 768 ? "mobile" : "desktop",
  };
  // Sessão do site em que o formulário foi enviado (lib/sessionTracker.ts): o lead abre a ficha da visita no admin.
  const sessionId = currentSessionId();
  if (sessionId) attr.session_id = sessionId;
  // Navegador da equipe (?interno=1) ou endereço não medido: a API grava o lead, mas não manda conversão pelo
  // servidor (public_leads.go, internalTraffic).
  if (trackingScope(window.location.hostname, document.cookie) !== "public") attr.traffic_type = "internal";
  for (const k of LAST_KEYS) if (last[k]) attr[k] = last[k] as string;
  if (last.fbclid && last.fbclid_at) attr.fbclid_at = String(last.fbclid_at);

  const first = store.first;
  if (first) {
    for (const k of UTM_KEYS) if (first[k]) attr[`first_${k}`] = first[k] as string;
    // Só o tipo do clique (o id em si já foi no envio daquela visita, se houve): diz se a descoberta foi por anúncio.
    const click = CLICK_KEYS.find((k) => first[k]);
    if (click) attr.first_click = click;
    if (first.referrer) attr.first_referrer = first.referrer;
    if (first.landing_page) attr.landing_page = first.landing_page;
    if (first.at) attr.first_seen_at = new Date(first.at).toISOString();
  }

  // Último toque vindo de outro site (busca, indicação) é a origem da conversão, mesmo numa visita direta depois; sem
  // ele, o site de origem desta visita.
  let referrer = !hasTouch(last) && last.referrer ? last.referrer : "";
  try {
    referrer ||= sessionStorage.getItem(REFERRER_KEY) || "";
  } catch {
    /* sem sessionStorage */
  }
  if (!referrer && document.referrer && !document.referrer.startsWith(window.location.origin)) referrer = document.referrer;
  if (referrer) attr.referrer = referrer;

  try {
    const cookies = document.cookie;
    const fbp = cookieValue(cookies, "_fbp");
    if (fbp) attr._fbp = fbp;
    // _fbc: o cookie do Pixel; sem ele (Pixel bloqueado no clique), monta a partir do fbclid guardado.
    const fbc = cookieValue(cookies, "_fbc") || (last.fbclid ? `fb.1.${last.fbclid_at ?? now}.${last.fbclid}` : "");
    if (fbc) attr._fbc = fbc;
    const cid = gaClientIdFrom(cookies);
    if (cid) attr.ga_client_id = cid;
    const sid = gaSessionIdFrom(cookies, process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);
    if (sid) attr.ga_session_id = sid;
  } catch {
    /* cookies bloqueados */
  }
  return attr;
}

/* Microsoft Clarity (components/Analytics). Cria a mesma fila do snippet oficial quando o Clarity está ligado,
 * para as chamadas feitas antes do script carregar não se perderem (o snippet reaproveita a fila). Sem o id do
 * projeto não faz nada. */
type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };

function clarity(...args: unknown[]) {
  if (typeof window === "undefined" || !process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID) return;
  const w = window as Window & { clarity?: ClarityFn };
  try {
    if (typeof w.clarity !== "function") {
      const stub: ClarityFn = (...a: unknown[]) => {
        (stub.q = stub.q || []).push(a);
      };
      w.clarity = stub;
    }
    w.clarity(...args);
  } catch {
    /* Clarity bloqueado */
  }
}

const CLARITY_TAGS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "first_utm_source", "first_utm_campaign"] as const;

/* Marca a gravação com a campanha (último e primeiro toque) para filtrar sessões por UTM no painel do Clarity. */
export function tagClarityAttribution(attr: Record<string, string> = getAttribution()) {
  for (const k of CLARITY_TAGS) if (attr[k]) clarity("set", k, attr[k]);
}

export function newEventId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* contexto inseguro (http sem localhost) */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}

interface LeadResponse {
  ok?: boolean;
  eventId?: string;
  duplicate?: boolean;
  pending?: boolean;
  /** Honeypot preenchido: a API respondeu sucesso para o robô, mas não gravou nada. Não é conversão. */
  ignored?: boolean;
  serverSide?: { meta?: boolean; ga4?: boolean };
  /** Envio com o passe do visitante: a pessoa já converteu antes; a API não manda conversão, o navegador também não. */
  reused?: boolean;
}

type Win = Window & {
  fbq?: (...args: unknown[]) => void;
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
};

/* Conversão no navegador, depois que a API confirmou o lead. Reenvio já registrado (duplicate) ou ainda em
 * andamento (pending) não dispara de novo: a 1ª resposta e a camada servidor já cobrem. Envio de robô (ignored, o
 * honeypot) e resposta sem eventId (a API não gravou) não são conversão. */
function isConversion(res: LeadResponse): boolean {
  return !res.duplicate && !res.pending && !res.ignored && !res.reused && !!res.eventId;
}

export function trackLead(eventId: string, formName: string, res: LeadResponse, extra: Record<string, unknown> = {}) {
  if (typeof window === "undefined" || !isConversion(res)) return;
  const w = window as Win;
  const id = res.eventId || eventId;
  trackSessionEvent("lead", { form: formName, event_id: id }, true);
  try {
    w.fbq?.("track", "Lead", { content_name: formName }, { eventID: id });
  } catch {
    /* Pixel bloqueado: a API de Conversões cobre */
  }
  if (!res.serverSide?.ga4) {
    try {
      w.gtag?.("event", "generate_lead", { form_name: formName, event_id: id });
    } catch {
      /* gtag bloqueado */
    }
  }
  try {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event: "lead_form_submitted", form_name: formName, event_id: id, ...extra });
  } catch {
    /* sem dataLayer */
  }
  // Clarity: a sessão ganha o formulário e o event_id (o mesmo do lead no CRM e na Meta), o evento de conversão
  // e prioridade de gravação, para a sessão de quem converteu não cair na amostragem.
  clarity("set", "lead_form", formName);
  clarity("set", "event_id", id);
  clarity("event", "lead_submitted");
  clarity("upgrade", "lead_submitted");
}

/* Inscrição na newsletter ou pedido de material gratuito (blog). NÃO é Lead: o Lead fica para diagnóstico e
 * contato, e as campanhas que otimizam por ele não se misturam com inscrição.
 *   Meta: CompleteRegistration com o mesmo event_id da API de Conversões (a Meta junta os dois);
 *         content_category = "newsletter" | "material" separa os dois numa conversão personalizada.
 *   GA4:  sign_up (method = newsletter | material), por UMA camada só (serverSide.ga4 diz se o servidor mandou).
 * A camada servidor está em apps/api/tracking.go (buildSignupConversion). */
export function trackSignup(eventId: string, kind: "newsletter" | "material", source: string, res: LeadResponse, extra: Record<string, unknown> = {}) {
  if (typeof window === "undefined" || !isConversion(res)) return;
  const w = window as Win;
  const id = res.eventId || eventId;
  trackSessionEvent("signup", { form: source, event_id: id }, true);
  try {
    w.fbq?.("track", "CompleteRegistration", { content_category: kind, content_name: source }, { eventID: id });
  } catch {
    /* Pixel bloqueado: a API de Conversões cobre */
  }
  if (!res.serverSide?.ga4) {
    try {
      w.gtag?.("event", "sign_up", { method: kind, content_name: source, event_id: id });
    } catch {
      /* gtag bloqueado */
    }
  }
  try {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event: kind === "material" ? "material_signup" : "newsletter_signup", signup_kind: kind, lead_source: source, event_id: id, ...extra });
  } catch {
    /* sem dataLayer */
  }
  clarity("set", "lead_form", source);
  clarity("set", "event_id", id);
  clarity("event", `${kind}_signup`);
  clarity("upgrade", `${kind}_signup`);
}

/* Clique para conversar no WhatsApp (botão flutuante, Home, menu). Não é Lead: a conversa ainda não aconteceu e não
 * há dado de contato para a API de Conversões, então sai só do navegador e sem event_id.
 *   Meta: Contact (evento padrão), para público e para conversão personalizada.
 *   GA4:  contact (method = whatsapp, placement = onde estava o botão).
 * O clique também entra na sessão como cta_click (lib/sessionTracker.ts). */
export function trackContact(method: "whatsapp", placement = "") {
  if (typeof window === "undefined") return;
  const w = window as Win;
  try {
    w.fbq?.("track", "Contact", { content_name: method, ...(placement ? { content_category: placement } : {}) });
  } catch {
    /* Pixel bloqueado */
  }
  try {
    w.gtag?.("event", "contact", { method, ...(placement ? { placement } : {}) });
  } catch {
    /* gtag bloqueado */
  }
  try {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event: "whatsapp_click", contact_method: method, placement });
  } catch {
    /* sem dataLayer */
  }
  clarity("event", "whatsapp_click");
}

/* Botão de compartilhar do blog (ShareButtons): GA4 "share" (evento recomendado do Google), dataLayer para as tags
 * extras do GTM e evento no Clarity. Quem chega pelo link compartilhado é atribuído pela UTM (trackingCore.shareUrl). */
export function trackShare(method: ShareMethod, slug: string) {
  if (typeof window === "undefined") return;
  const w = window as Win;
  try {
    w.gtag?.("event", "share", { method, content_type: "article", item_id: slug });
  } catch {
    /* gtag bloqueado */
  }
  try {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event: "article_shared", share_method: method, article_slug: slug });
  } catch {
    /* sem dataLayer */
  }
  clarity("event", "article_shared");
}

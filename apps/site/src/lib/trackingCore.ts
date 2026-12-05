/* Regras puras do rastreio do site (sem window, sem env): a convenção de UTMs, a leitura dos cookies do GA4 e o link
 * de compartilhar. lib/tracking.ts usa estas funções no navegador; test-unit/ confere tudo no Node, inclusive contra
 * os mesmos casos da API (apps/api/internal/platform/text/testdata/utm_vectors.json). O connect.js (apps/api) tem a
 * mesma convenção de UTMs em ES5, conferida pelos mesmos casos. Sem import: o Node roda este arquivo direto. */

// Mesma tabela da API (text.Fold) e do admin (shared/lib/utm.ts): tira acento e troca letras sem decomposição.
const FOLD: Record<string, string> = {};
for (const [from, to] of [
  ["áàãâäåāăą", "a"], ["éèêëēĕėęě", "e"], ["íìîïĩīĭį", "i"], ["óòõôöøōŏő", "o"], ["úùûüũūŭůűų", "u"],
  ["çćčĉċ", "c"], ["ñńňņ", "n"], ["ýÿŷ", "y"], ["śšşŝș", "s"], ["źžż", "z"], ["ğĝġģ", "g"],
  ["řŕ", "r"], ["ťţț", "t"], ["ď", "d"], ["ľĺ", "l"], ["ķ", "k"], ["ĵ", "j"], ["ĥ", "h"],
  ["łı", "l"], ["đð", "d"],
] as const) for (const ch of from) FOLD[ch] = to;
Object.assign(FOLD, { ß: "ss", æ: "ae", œ: "oe", þ: "th", ı: "i" });

// O \s do Go (RE2) é só ASCII; aqui a mesma classe, para as pontas darem o mesmo resultado.
const SEPARATORS = /[\t\n\f\r +]+/g;
const INVALID = /[^a-z0-9_-]+/g;

/** Valor de UTM como é gravado: "Guia de IA" → "guia_de_ia"; "Promoção!" → "promocao". Antes o site só baixava a
 *  caixa e trocava espaço, e "Promoção" virava "promoção" no navegador (Clarity, dataLayer) e "promocao" no CRM. */
export function normalizeUTM(v: string): string {
  let out = "";
  for (const ch of v.trim().toLowerCase()) out += FOLD[ch] ?? ch;
  return out.replace(SEPARATORS, "_").replace(INVALID, "");
}

/** Tema (utm_campaign) de um conteúdo do site pelo slug: "agentes-de-ia" → "agentes_de_ia". O mesmo do link orgânico
 *  e da newsletter (admin: campaignForSlug), para o artigo somar numa campanha só. */
export function campaignForSlug(slug: string): string {
  return normalizeUTM(slug.replace(/-/g, "_"));
}

/** Valor de um cookie numa string de document.cookie. */
export function cookieValue(cookies: string, name: string): string {
  for (const part of cookies.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return part.slice(i + 1).trim();
      }
    }
  }
  return "";
}

/** _ga = "GA1.1.<rand>.<ts>" → client_id "<rand>.<ts>". */
export function gaClientIdFrom(cookies: string): string {
  const parts = cookieValue(cookies, "_ga").split(".");
  return parts.length >= 4 ? `${parts[parts.length - 2]}.${parts[parts.length - 1]}` : "";
}

/** Session id de um cookie _ga_<ID>: "GS1.1.<session>.…" (formato antigo) ou "GS2.1.s<session>$o1$g1…" (atual). */
export function gaSessionFromValue(value: string): string {
  const parts = value.split(".");
  if (parts.length < 3 || !/^GS\d$/.test(parts[0])) return "";
  const raw = parts[2].startsWith("s") ? parts[2].slice(1).split("$")[0] : parts[2];
  return /^\d+$/.test(raw) ? raw : "";
}

/**
 * Session id do GA4 para o Measurement Protocol. Usa o cookie da propriedade (`measurementId`, "G-XXXX") quando é
 * conhecido; senão o primeiro cookie _ga_<ID> válido. Antes só lia com NEXT_PUBLIC_GA_MEASUREMENT_ID definido, e com o
 * GA4 vindo pelo GTM o generate_lead do servidor chegava sem sessão (origem "(not set)" no GA4).
 */
export function gaSessionIdFrom(cookies: string, measurementId = ""): string {
  const id = measurementId.replace(/^G-/i, "");
  if (id) {
    const own = gaSessionFromValue(cookieValue(cookies, `_ga_${id}`));
    if (own) return own;
  }
  for (const part of cookies.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && /^_ga_[A-Z0-9]+$/i.test(part.slice(0, i).trim())) {
      const s = gaSessionFromValue(part.slice(i + 1).trim());
      if (s) return s;
    }
  }
  return "";
}

/** Redes do botão de compartilhar e a origem de quem chega pelo link (docs/tracking.md, "Compartilhar do blog"). */
export const SHARE_UTM = {
  whatsapp: { source: "whatsapp", medium: "messaging" },
  linkedin: { source: "linkedin", medium: "social" },
  x: { source: "x", medium: "social" },
  // Link copiado: não se sabe para onde vai; conta como indicação (alguém passou o link adiante).
  copiar: { source: "compartilhamento", medium: "referral" },
} as const;
export type ShareMethod = keyof typeof SHARE_UTM;

/** URL do artigo com a UTM do compartilhamento: quem chega por ela conta como "compartilhado por <rede>", não como
 *  "Direto / sem origem" (o WhatsApp quase nunca manda referrer). O canonical do artigo continua sem UTM (SEO). */
export function shareUrl(url: string, method: ShareMethod, slug: string): string {
  const { source, medium } = SHARE_UTM[method];
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  u.searchParams.set("utm_source", source);
  u.searchParams.set("utm_medium", medium);
  const campaign = campaignForSlug(slug);
  if (campaign) u.searchParams.set("utm_campaign", campaign);
  u.searchParams.set("utm_content", method === "copiar" ? "copiar_link" : "compartilhar");
  return u.toString();
}

/** Último toque guardado (lib/tracking.ts e connect.js): UTMs e ids de clique da campanha, ou o site de onde veio a
 *  visita. `at` é quando chegou; `fbclid_at`, quando o fbclid apareceu (monta o _fbc). */
export type LastTouch = Record<string, string | number | undefined> & { at?: number; fbclid_at?: number; referrer?: string };

/* A mesma regra está no connect.js (ES5, trecho lasttouch:begin … lasttouch:end), conferida pelos mesmos casos em
 * test-unit/trackingCore.test.ts. */
/**
 * Último toque depois de uma página vista.
 * - URL com UTM ou id de clique: vira o último toque inteiro (o fbclid repetido guarda a hora em que chegou).
 * - Primeira página da visita vinda de outro site, sem UTM: o último toque passa a ser esse site (busca, indicação),
 *   como o "último clique não direto" do GA4. Antes a campanha antiga ficava valendo por 90 dias e uma conversão vinda
 *   da busca contava para o anúncio de semanas atrás.
 * - Resto (visita direta, navegação dentro do site): mantém o que estava.
 * `landing` é a primeira página deste carregamento: na navegação do Next o document.referrer não muda, e sem essa
 * trava o site de origem apagaria a campanha da URL de entrada na segunda página.
 */
export function nextLastTouch(prev: LastTouch | undefined, urlTouch: LastTouch, referrer: string, landing: boolean, now: number): LastTouch | undefined {
  if (Object.keys(urlTouch).length) {
    const next: LastTouch = { ...urlTouch, at: now };
    if (urlTouch.fbclid) next.fbclid_at = prev && prev.fbclid === urlTouch.fbclid && prev.fbclid_at ? prev.fbclid_at : now;
    return next;
  }
  if (landing && referrer) return { referrer, at: now };
  return prev;
}

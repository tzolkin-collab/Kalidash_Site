/* Quem entra no rastreio (GA4, Pixel, Clarity, GTM e as sessões do nosso banco). Regras puras, testadas em
 * test-unit/trackingScope.test.ts; quem aplica é components/Analytics.tsx.
 *
 * - "off": o site aberto num endereço *.vercel.app (produção também responde em kalidash-site-one.vercel.app, e a
 *   equipe abre por ali pelo painel da Vercel). Nada carrega: essas visitas entravam no GA4 como "vercel.com /
 *   referral" e no Clarity. O endereço continua funcionando (a pré-visualização do admin e a revalidação usam ele),
 *   só não é medido.
 * - "internal": navegador da equipe, marcado uma vez com ?interno=1 (e desmarcado com ?interno=0). Só o GA4 carrega,
 *   com traffic_type=internal, para o filtro "Tráfego interno" do GA4 tirar essas visitas dos relatórios; Pixel,
 *   Clarity, GTM e as sessões do nosso banco não rodam (a equipe não entra em audiência nem em gravação).
 * - "public": o resto. */

export type TrackingScope = "public" | "internal" | "off";

export const INTERNAL_COOKIE = "kld_internal";
export const INTERNAL_PARAM = "interno";
/** Um ano: o navegador da equipe fica marcado até alguém desmarcar ou limpar os cookies. */
export const INTERNAL_MAX_AGE = 60 * 60 * 24 * 365;

/** ?interno=1 marca, ?interno=0 desmarca; sem o parâmetro (ou outro valor), null = não mexe. */
export function internalFlagFrom(search: string): boolean | null {
  const v = new URLSearchParams(search).get(INTERNAL_PARAM);
  if (v === "1") return true;
  if (v === "0") return false;
  return null;
}

export function hasInternalCookie(cookies: string): boolean {
  return cookies.split(";").some((c) => c.trim() === `${INTERNAL_COOKIE}=1`);
}

/** `search` (opcional) é a query da página: ?interno=1/0 vale já nesta visita, antes de o cookie ser gravado. */
export function trackingScope(hostname: string, cookies: string, search = ""): TrackingScope {
  const host = hostname.toLowerCase();
  if (host === "vercel.app" || host.endsWith(".vercel.app")) return "off";
  return (internalFlagFrom(search) ?? hasInternalCookie(cookies)) ? "internal" : "public";
}

/** O document.cookie que grava (marcar) ou apaga (desmarcar) a marca da equipe. */
export function internalCookie(on: boolean, secure: boolean): string {
  const attrs = `; Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
  return on ? `${INTERNAL_COOKIE}=1; Max-Age=${INTERNAL_MAX_AGE}${attrs}` : `${INTERNAL_COOKIE}=; Max-Age=0${attrs}`;
}

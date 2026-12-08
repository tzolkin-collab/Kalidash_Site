"use client";

import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { captureAttribution, tagClarityAttribution, trackContact } from "@/lib/tracking";
import { onCtaClick, startSessionTracking, trackPageView } from "@/lib/sessionTracker";
import { isUntracked } from "@/lib/untracked";
import { internalCookie, internalFlagFrom, trackingScope, type TrackingScope } from "@/lib/trackingScope";

/* Todas as tags do site num lugar só (docs/tracking.md, decisão de 26/11):
 * - GA4 (gtag.js), Meta Pixel e Microsoft Clarity carregados aqui, no código. Nunca criar tag de GA4 nem de Pixel no
 *   GTM: o ga_session_id (que liga a conversão do servidor à visita), a deduplicação da Meta pelo event_id e o Clarity
 *   dependem deles virem daqui, e uma tag GA4 no GTM disparada por lead_form_submitted contaria o lead em dobro.
 * - GTM só para as tags extras (LinkedIn Insight, remarketing do Google Ads, Hotjar), lendo os eventos do dataLayer
 *   (lead_form_submitted, newsletter_signup, material_signup, article_shared).
 * Fora do rastreamento, inclusive o GTM: /preview (a pré-visualização embutida no admin) e /admin (lib/untracked.ts,
 *   a mesma lista do aviso de privacidade). Antes o GTM ficava fora daqui e rodava no /preview: a equipe que edita no
 *   admin entrava nas audiências de remarketing.
 * Quem é medido (lib/trackingScope.ts): nada em *.vercel.app; a equipe marcada com ?interno=1 só no GA4, como tráfego
 *   interno. Isso depende do endereço e de um cookie, que só o navegador conhece: as tags entram depois de a página
 *   abrir (o afterInteractive delas já era assim).
 * Consentimento (LGPD): ao continuar navegando (decisão do dono em 30/11). As tags carregam desde a primeira página e o
 *   aviso (PrivacyNotice.tsx) informa e leva à política. */

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/* Os ids vão dentro de scripts inline: só passam no formato de cada ferramenta (env errada não vira código na página). */
const FORMAT = {
  ga: /^G-[A-Z0-9]{4,20}$/i,
  pixel: /^\d{5,20}$/,
  clarity: /^[a-z0-9]{6,20}$/i,
  gtm: /^GTM-[A-Z0-9]{4,12}$/i,
} as const;
const valid = (id: string | undefined, kind: keyof typeof FORMAT) => (id && FORMAT[kind].test(id.trim()) ? id.trim() : "");

type Props = { gaId?: string; pixelId?: string; clarityId?: string; gtmId?: string };

// Endereço e cookie não avisam quando mudam; o componente já renderiza de novo a cada troca de rota.
const noSubscribe = () => () => {};

/* PageView do Pixel nas trocas de página do Next. A primeira já sai no script de init. Chave = caminho + busca: antes só
 * o caminho contava, e /diagnostico?interesse=x vindo de /diagnostico não gerava PageView no Pixel (o GA4 contava). Uma
 * URL já contada não conta de novo (efeito duplo do StrictMode, novo render), e enquanto o Pixel está desligado (antes de
 * decidir o escopo, rota fora do rastreio) a URL é só anotada: quando ele liga, o script de init manda o PageView dela.
 * O GA4 não precisa disto: a medição otimizada registra as mudanças de histórico sozinha.
 * Fica num componente à parte, dentro de um Suspense: useSearchParams fora dele quebra a pré-renderização das páginas. */
function PixelPageViews({ enabled }: { enabled: boolean }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const last = useRef<string | null>(null);
  useEffect(() => {
    const url = search ? `${pathname}?${search}` : pathname;
    if (!enabled || last.current === null) {
      last.current = enabled ? url : null;
      return;
    }
    if (last.current === url) return;
    last.current = url;
    window.fbq?.("track", "PageView");
  }, [pathname, search, enabled]);
  return null;
}

export default function Analytics(props: Props) {
  const pathname = usePathname() ?? "/";
  const untracked = isUntracked(pathname);
  const gaId = valid(props.gaId, "ga");
  const pixelId = valid(props.pixelId, "pixel");
  const clarity = valid(props.clarityId, "clarity");
  const gtmId = valid(props.gtmId, "gtm");
  // null no servidor e na hidratação (lá não há endereço nem cookie para decidir); no navegador, lido a cada render.
  const scope = useSyncExternalStore<TrackingScope | null>(
    noSubscribe,
    () => trackingScope(window.location.hostname, document.cookie, window.location.search),
    () => null,
  );
  const isPublic = scope === "public" && !untracked;

  // ?interno=1 / ?interno=0 marca ou desmarca este navegador como da equipe (a decisão acima já leu o parâmetro).
  useEffect(() => {
    const flag = internalFlagFrom(window.location.search);
    if (flag !== null) document.cookie = internalCookie(flag, window.location.protocol === "https:");
  }, [pathname]);

  // Guarda UTMs e ids de clique a cada página vista (primeiro e último toque, lib/tracking.ts; vale também para a
  // equipe, que testa os formulários) e marca a gravação do Clarity com a campanha (a fila do snippet guarda as
  // chamadas até o script carregar).
  useEffect(() => {
    if (untracked || scope === null || scope === "off") return;
    captureAttribution();
    if (scope === "public") tagClarityAttribution();
  }, [pathname, untracked, scope]);

  // Sessões do site no nosso banco (lib/sessionTracker.ts): a página vista abre ou continua a visita. O título da
  // rota nova chega logo depois da troca; a espera curta faz a ficha mostrar o título certo.
  useEffect(() => {
    if (!isPublic) return;
    startSessionTracking();
    const t = setTimeout(trackPageView, 150);
    return () => clearTimeout(t);
  }, [pathname, isPublic]);

  // Clique no WhatsApp vira Contact no Pixel e contact no GA4 (a mesma regra de CTA das sessões, lib/sessionCore.ts).
  // Só para o público: a equipe (internal) não conta como contato.
  useEffect(() => {
    if (!isPublic) return;
    return onCtaClick((cta) => cta.kind === "whatsapp" && trackContact("whatsapp", cta.placement));
  }, [isPublic]);

  const pageViews = (
    <Suspense fallback={null}>
      <PixelPageViews enabled={!!pixelId && isPublic} />
    </Suspense>
  );

  if (untracked || scope === null || scope === "off") return pageViews;

  // Equipe: só o GA4, com traffic_type=internal (o filtro "Tráfego interno" do GA4 tira dos relatórios).
  if (scope === "internal") {
    return (
      <>
        {pageViews}
        {gaId ? (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
            <Script
              id="ga4-init"
              strategy="afterInteractive"
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}',{traffic_type:'internal'});`,
              }}
            />
          </>
        ) : null}
      </>
    );
  }

  return (
    <>
      {pageViews}
      {gtmId ? (
        <>
          <Script
            id="gtm-script"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`,
            }}
          />
          <noscript>
            <iframe src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} />
          </noscript>
        </>
      ) : null}
      {gaId ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
          <Script
            id="ga4-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`,
            }}
          />
        </>
      ) : null}
      {pixelId ? (
        <>
          <Script
            id="meta-pixel"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');`,
            }}
          />
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              height="1"
              width="1"
              style={{ display: "none" }}
              alt=""
              src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
            />
          </noscript>
        </>
      ) : null}
      {clarity ? (
        <Script
          id="ms-clarity"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${clarity}");`,
          }}
        />
      ) : null}
    </>
  );
}

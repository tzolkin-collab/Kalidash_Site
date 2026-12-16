import type { Metadata, Viewport } from "next";
import { Archivo, Google_Sans_Flex, Inter, Source_Sans_3 } from "next/font/google";
import Analytics from "./components/Analytics";
import PrePaintScripts from "./components/PrePaintScripts";
import PrivacyNotice from "./components/PrivacyNotice";
import RouteTransition from "./components/RouteTransition";
import SmoothScroll from "./components/SmoothScroll";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});

// Fontes do design system, carregadas uma única vez no layout raiz e disponíveis em todas as rotas.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Texto corrido: Source Sans 3, alternativa aberta (da Adobe) no mesmo estilo da Myriad e da Acumin do brand guide.
const sourceSans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans", display: "swap" });

/* Rótulos pequenos em caixa-alta, em todas as páginas (pedido do dono em 06/11). */
const googleSansFlex = Google_Sans_Flex({ subsets: ["latin"], variable: "--font-label", display: "swap", preload: false });

export const metadata: Metadata = {
  // O site é servido com www; sem www, a Vercel devolve 308 e o crawler do WhatsApp desiste da miniatura, que foi o
  // que a Carol viu em 11/12. O padrão aqui é a rede de segurança para quando NEXT_PUBLIC_SITE_URL não estiver na Vercel.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.kalidash.com"),
  // Propriedade https://www.kalidash.com/ no Search Console (exigida pela verificação de marca do OAuth do admin).
  verification: { google: "yL1slF7R6YqDAfUBp5yye4cHaKPfIu7gpv3YNQ3Bwoo" },
  // Apresentação da Kalidash (texto da Carol, 11/12): a mesma do topo da Home, para o que se lê no compartilhamento
  // ser o que se lê ao abrir o site.
  title: {
    default: "Kalidash — Aceleradora de eficiência operacional",
    template: "%s | Kalidash",
  },
  description:
    "Treinamos equipes, estruturamos a governança e implementamos agentes de IA e automações em empresas da economia real.",
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Kalidash",
    title: "Kalidash — Aceleradora de eficiência operacional",
    description:
      "Treinamos equipes, estruturamos a governança e implementamos agentes de IA e automações em empresas da economia real.",
    images: [{ url: "/og-kalidash.jpg", width: 1200, height: 630, alt: "Kalidash — Aceleradora de eficiência operacional" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Kalidash — Aceleradora de eficiência operacional",
    description:
      "Treinamos equipes, estruturamos a governança e implementamos agentes de IA e automações em empresas da economia real.",
    images: ["/og-kalidash.jpg"],
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: "/apple-icon.png",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

const PRE_PAINT_HEADER_SCRIPT = `(function(){try{var nav=performance.getEntriesByType("navigation")[0];var isReload=nav&&nav.type==="reload";var saved=sessionStorage.getItem("kalidash:header-collapsed")==="1";var samePath=sessionStorage.getItem("kalidash:header-path")===location.pathname;var collapsed=window.scrollY>15||(isReload&&samePath&&saved);document.documentElement.setAttribute("data-header-collapsed",collapsed?"true":"false");}catch(e){}})();`;

/* Abertura com o logo (components/LogoIntro): decide antes da pintura se ela roda nesta visita.
 * Roda uma vez por sessão, nunca em reload e nunca com movimento reduzido; sem a marca no <html> o overlay é display:none. */
const LOGO_INTRO_SCRIPT = `try{var n=performance.getEntriesByType("navigation")[0];if(location.pathname==="/"&&!sessionStorage.getItem("kalidash:intro-played")&&!(n&&n.type==="reload")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.setAttribute("data-intro","1")}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${archivo.variable} ${inter.variable} ${sourceSans.variable} ${googleSansFlex.variable}`}
      style={{ backgroundColor: "#ffffff" }}
    >
      <body>
        <PrePaintScripts scripts={[PRE_PAINT_HEADER_SCRIPT, LOGO_INTRO_SCRIPT]} />
        <Analytics
          gtmId={process.env.NEXT_PUBLIC_GTM_ID}
          gaId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}
          pixelId={process.env.NEXT_PUBLIC_META_PIXEL_ID}
          clarityId={process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID}
        />
        {children}
        <RouteTransition />
        <SmoothScroll />
        <PrivacyNotice />
      </body>
    </html>
  );
}

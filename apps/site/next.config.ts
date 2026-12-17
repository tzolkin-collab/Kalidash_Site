import type { NextConfig } from "next";
import { ADMIN_ORIGINS } from "./src/lib/adminOrigins";

// Tags de medição (GA4, Meta Pixel, Clarity, GTM) só no deploy de produção da Vercel. O local e as prévias usavam os
// mesmos ids de produção (o .env.local e as variáveis herdadas da Vercel) e as visitas de localhost e *.vercel.app
// entravam no GA4 e no Pixel reais (auditoria de 05/12, F2). TRACKING_ENABLED=1 liga as tags fora da produção, com os
// ids que estiverem nas variáveis (use ids de teste).
const IS_PRODUCTION = process.env.VERCEL_ENV === "production";
const TRACKING_ON = IS_PRODUCTION || process.env.TRACKING_ENABLED === "1";
const tagId = (value: string | undefined) => (TRACKING_ON ? (value ?? "").trim() : "");

// Projeto da Kalidash no Microsoft Clarity. O ID é público (vai no HTML). A variável NEXT_PUBLIC_CLARITY_PROJECT_ID, se
// preenchida, tem prioridade; o id padrão vale só em produção.
const CLARITY_PROJECT_ID = tagId(process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID) || (IS_PRODUCTION ? "zk8398z5in" : "");

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_CLARITY_PROJECT_ID: CLARITY_PROJECT_ID,
    NEXT_PUBLIC_GA_MEASUREMENT_ID: tagId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID),
    NEXT_PUBLIC_META_PIXEL_ID: tagId(process.env.NEXT_PUBLIC_META_PIXEL_ID),
    NEXT_PUBLIC_GTM_ID: tagId(process.env.NEXT_PUBLIC_GTM_ID),
  },
  images: {
    qualities: [75, 90], // 90 só na foto de abertura da Advisory
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.r2.dev",
      },
      {
        protocol: "https",
        hostname: "**.kalidash.com",
      },
      {
        protocol: "https",
        hostname: "**.kalidash.com.br",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  // "Cases" agora é uma categoria do Blog (/blog?categoria=cases). Rotas antigas redirecionam para as canônicas.
  async redirects() {
    return [
      { source: "/cases", destination: "/blog/categoria/cases", permanent: false },
      { source: "/cases/:slug", destination: "/blog/:slug", permanent: false },
      { source: "/consultoria-governanca-ia", destination: "/advisory", permanent: true },
      { source: "/spectra-ai", destination: "/spectra", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // Rotas de preview: só o admin pode embutir (frame-ancestors), fora do índice, sem cache.
        source: "/preview/:path*",
        headers: [
          { key: "Content-Security-Policy", value: `frame-ancestors 'self' ${ADMIN_ORIGINS.join(" ")}` },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        // Ambientes de visualização na Vercel (*.vercel.app) não entram no Google: o canonical e o
        // sitemap apontam para o domínio final, e o preview não deve competir com ele.
        source: "/:path*",
        has: [{ type: "host", value: ".*\\.vercel\\.app" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;

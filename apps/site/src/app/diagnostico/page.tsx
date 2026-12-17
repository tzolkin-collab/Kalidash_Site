import type { Metadata } from "next";
import DiagnosticoClient from "./DiagnosticoClient";
import { fetchSiteForm } from "@/lib/siteForms";
import { SITE_URL } from "@/lib/siteUrl";
import { DEFAULT_OG_IMAGE, jsonLd } from "@/lib/blogSeo";

export const revalidate = 60;

const url = `${SITE_URL}/diagnostico`;
const ogImage = `${SITE_URL}${DEFAULT_OG_IMAGE}`;

export const metadata: Metadata = {
  title: "Sessão de Diagnóstico Estratégico",
  description:
    "Descubra o potencial de eficiência da sua operação. Agende uma sessão individual com os especialistas da Kalidash para mapear gargalos e estruturar agentes de IA.",
  alternates: { canonical: url },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Kalidash",
    url,
    title: "Diagnóstico Estratégico | Kalidash",
    description:
      "Descubra o potencial de eficiência da sua operação com especialistas em agentes de IA.",
    images: [{ url: ogImage, width: 1200, height: 630, alt: "Diagnóstico Estratégico | Kalidash" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Diagnóstico Estratégico | Kalidash",
    description:
      "Descubra o potencial de eficiência da sua operação com especialistas em agentes de IA.",
    images: [ogImage],
  },
};

const diagnosticoLd = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  name: "Sessão de Diagnóstico Estratégico — Kalidash",
  description:
    "Agende uma sessão individual com os especialistas da Kalidash para mapear gargalos e estruturar agentes de IA.",
  url,
  inLanguage: "pt-BR",
  mainEntity: {
    "@type": "Organization",
    name: "Kalidash",
    url: SITE_URL,
  },
};

// Perguntas e textos do formulário: admin > Formulários > Diagnóstico (sem a API, o padrão de lib/siteForms.ts).
export default async function DiagnosticoPage() {
  const form = await fetchSiteForm("diagnostico");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(diagnosticoLd) }} />
      <DiagnosticoClient form={form} />
    </>
  );
}

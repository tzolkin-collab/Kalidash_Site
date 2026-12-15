import type { Metadata } from "next";
import HomePage from "./home/HomePage";
import { hero } from "./home/content";
import { SITE_URL } from "@/lib/siteUrl";

/* O que aparece ao compartilhar a Home é o que se lê no topo dela: a apresentação vem de home/content.ts (texto da
 * Carol, 11/12), em vez de uma segunda cópia que envelhece sozinha. */
const title = `Kalidash — ${hero.eyebrow}`;
const ogImage = `${SITE_URL}/home/comite-reuniao.jpg`; // absoluto, com o domínio www: sem www a Vercel responde 308 e o WhatsApp não mostra miniatura
const description = hero.paragraphs[0];

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: SITE_URL },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Kalidash",
    url: SITE_URL,
    title,
    description,
    images: [{ url: ogImage, width: 2000, height: 1334, alt: "Equipe da Kalidash em reunião olhando um gráfico de resultados" }],
  },
  twitter: { card: "summary_large_image", title, description, images: [ogImage] },
};

export default function Page() {
  return <HomePage />;
}

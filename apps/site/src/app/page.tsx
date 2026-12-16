import type { Metadata } from "next";
import HomePage from "./home/HomePage";
import { hero } from "./home/content";
import { SITE_URL } from "@/lib/siteUrl";

/* O que aparece ao compartilhar a Home é o que se lê no topo dela: a apresentação vem de home/content.ts (texto da
 * Carol, 11/12), em vez de uma segunda cópia que envelhece sozinha. */
const title = `Kalidash — ${hero.eyebrow}`;
const ogImage = `${SITE_URL}/og-kalidash.jpg`; // card de marca enviado pela Carol (11/12), 1200×630 com domínio www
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
    images: [{ url: ogImage, width: 1200, height: 630, alt: "Kalidash — Aceleradora de eficiência operacional. Sua operação pronta para a era dos agentes." }],
  },
  twitter: { card: "summary_large_image", title, description, images: [ogImage] },
};

export default function Page() {
  return <HomePage />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import articleStyles from "../../blog/[slug]/article.module.css";
import HomeHeader from "../../home/HomeHeader";
import SiteFooter from "../../home/SiteFooter";
import { fraunces } from "../../solucoes/kit-font";
import { MaterialContent, MaterialHead } from "../MaterialView";
import { GatedMaterial } from "../MaterialGate";
import { fetchPublicMaterial } from "@/lib/materials";
import { fetchSiteForm } from "@/lib/siteForms";
import { sanitizeArticleHtml } from "@/lib/sanitizeHtml";
import { SITE_URL } from "@/lib/siteUrl";

export const revalidate = 60;

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const m = await fetchPublicMaterial(slug);
  if (!m) return { title: "Material não encontrado", robots: { index: false, follow: false } };
  const title = m.seoTitle || m.title;
  const description = m.seoDescription || m.excerpt || undefined;
  const url = `${SITE_URL}/materiais/${m.slug}`;
  return {
    title: /kalidash/i.test(title) ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    // Material por código não entra na busca: sem o código, a página leva para a tela de código.
    robots: m.noindex || m.access === "CODE" ? { index: false, follow: false } : undefined,
    openGraph: {
      title, description, url, siteName: "Kalidash", locale: "pt_BR", type: "article",
      images: m.coverImageUrl ? [{ url: m.coverImageUrl, alt: m.title }] : undefined,
    },
  };
}

// Página do material: só o material. Por código, ela confere o código salvo no navegador e, sem ele, leva para a
// tela de código (/materiais), que é outra página. Pedindo os dados antes, mostra o formulário "Material" (admin >
// Formulários) até a pessoa enviar; quem já enviou abre direto. Nos dois casos o conteúdo vem do navegador, depois
// de liberado: a página publicada não leva corpo, arquivos nem links.
export default async function MaterialPage({ params }: PageProps) {
  const { slug } = await params;
  const material = await fetchPublicMaterial(slug);
  if (!material) notFound();
  const gated = material.locked || material.needsForm;
  const form = gated ? await fetchSiteForm(material.formId || "material") : undefined;

  return (
    <div className={`${articleStyles.page} ${fraunces.variable}`}>
      <HomeHeader />
      <main className={articleStyles.mainContainer}>
        <article className={articleStyles.articleContent}>
          {gated ? (
            <GatedMaterial material={material} form={form} />
          ) : (
            <>
              <MaterialHead material={material} />
              <MaterialContent material={material} html={sanitizeArticleHtml(material.body ?? "")} />
            </>
          )}
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}

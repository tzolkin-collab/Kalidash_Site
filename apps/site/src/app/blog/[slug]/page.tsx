import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { ArticleView } from "../views";
import type { GalleryItem } from "../views";
import { articleModifiedAt, fetchArticleBySlug, fetchPublishedArticles, isReservedArticleSlug } from "@/lib/blog";
import { fetchPublicMaterial } from "@/lib/materials";
import { fetchNewsletterCtas } from "@/lib/newsletterCtas";
import { fetchBlogTexts } from "@/lib/blogTexts";
import { fetchSiteForm } from "@/lib/siteForms";
import { SITE_URL } from "@/lib/siteUrl";
import { DEFAULT_OG_IMAGE, absoluteUrl, articleJsonLd, jsonLd } from "@/lib/blogSeo";
import { sanitizeArticleHtml } from "@/lib/sanitizeHtml";
import { withAuthorSignature } from "@/lib/authorSignature";

export const revalidate = 60;

export async function generateStaticParams() {
  const articles = await fetchPublishedArticles();
  return articles.filter((a) => !isReservedArticleSlug(a.slug)).map((a) => ({ slug: a.slug }));
}

type PageProps = { params: Promise<{ slug: string }> };

async function resolveArticle(slug: string) {
  if (isReservedArticleSlug(slug)) return null;
  try {
    return await fetchArticleBySlug(slug);
  } catch (err) {
    const all = await fetchPublishedArticles().catch(() => null);
    const match = all?.find((a) => a.slug === slug);
    if (match) return match;
    throw err;
  }
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await resolveArticle(slug);

  if (!article) {
    return { title: "Artigo não encontrado", robots: { index: false, follow: false } };
  }

  const title = article.seoTitle || article.title || "Blog";
  const description = article.seoDescription || article.excerpt || undefined;
  const url = article.canonicalUrl || `${SITE_URL}/blog/${article.slug}`;
  const image = absoluteUrl(article.ogImageUrl || article.coverImageUrl || DEFAULT_OG_IMAGE);

  return {
    // seoTitle que já traz a marca não ganha o sufixo "| Kalidash" do layout de novo.
    title: /kalidash/i.test(title) ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    robots: article.noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      title,
      description,
      type: "article",
      url,
      siteName: "Kalidash",
      locale: "pt_BR",
      publishedTime: article.publishedAt || undefined,
      modifiedTime: articleModifiedAt(article) || undefined,
      authors: article.authorName ? [article.authorName] : undefined,
      images: [{ url: image, alt: article.title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = await resolveArticle(slug);

  if (isReservedArticleSlug(slug) || !article) notFound();
  // Slug antigo: a API devolve o artigo pelo histórico de slugs, com o slug atual. Redireciona (308, permanente).
  if (article.slug !== slug) permanentRedirect(`/blog/${encodeURIComponent(article.slug)}`);

  // Busca outros artigos publicados para recomendação (priorizando a mesma categoria)
  const [all, texts, newsletterForm] = await Promise.all([fetchPublishedArticles(), fetchBlogTexts(), fetchSiteForm("newsletter")]);
  const primaryCat = article.categories?.[0];
  const relatedArticles: GalleryItem[] = all
    .filter(
      (a) =>
        a.slug !== slug &&
        !isReservedArticleSlug(a.slug) &&
        a.slug !== "artigo-teste-template",
    )
    .sort((a, b) => {
      const aMatch = primaryCat && a.categories?.includes(primaryCat) ? 2 : 0;
      const bMatch = primaryCat && b.categories?.includes(primaryCat) ? 2 : 0;
      const aCover = a.coverImageUrl ? 1 : 0;
      const bCover = b.coverImageUrl ? 1 : 0;
      return bMatch + bCover - (aMatch + aCover);
    })
    .slice(0, texts.relatedCount)
    .map((a) => ({
      id: a.id,
      title: a.title,
      excerpt: a.excerpt,
      coverImageUrl: a.coverImageUrl,
      coverImagePos: a.coverImagePos,
      meta: `${a.categories?.[0] || texts.defaultCategory} · ${
        a.publishedAt ? new Date(a.publishedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : ""
      }`,
      authorName: a.authorName || texts.defaultAuthor,
      href: `/blog/${a.slug}`,
    }));

  // Material que o banner "Material gratuito" entrega (escolhido no admin). Despublicado ou apagado: o banner volta ao
  // aviso de envio pela equipe.
  const material = article.gateMaterial ? await fetchPublicMaterial(article.gateMaterial).catch(() => null) : null;
  const bannerMaterial = material ? { slug: material.slug, title: material.title, excerpt: material.excerpt } : null;
  const ctas = await fetchNewsletterCtas();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(articleJsonLd(article)) }}
      />
      <ArticleView
        article={{ ...article, body: withAuthorSignature(sanitizeArticleHtml(article.body)), bannerMaterial }}
        relatedArticles={relatedArticles}
        shareUrl={`${SITE_URL}/blog/${article.slug}`}
        ctas={ctas}
        texts={texts}
        newsletterForm={newsletterForm}
      />
    </>
  );
}

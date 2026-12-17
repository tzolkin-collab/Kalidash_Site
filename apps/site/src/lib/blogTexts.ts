import { API_URL } from "./api";
import { DEFAULT_BLOG_TEXTS, mergeBlogTexts, type BlogTexts } from "./blogTextsCore";

export * from "./blogTextsCore";

/* Textos e blocos do blog (02/12): o que /blog e os artigos escreviam fixo no código, agora editado no admin
 * (Blog > Textos e blocos) e guardado na API (apps/api/internal/blog/texts.go). Sem a API o site mostra os textos
 * padrão (blogTextsCore.ts), e nada some por falha de leitura. */

/** Tag do cache: a API avisa o site por ela quando os textos são salvos (route /api/revalidate). */
export const BLOG_TEXTS_TAG = "blog-texts";

/** Lê os textos (cache de 60 s, como as páginas do blog). */
export async function fetchBlogTexts(): Promise<BlogTexts> {
  try {
    const res = await fetch(`${API_URL}/api/blog/texts`, { next: { revalidate: 60, tags: [BLOG_TEXTS_TAG] }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`API respondeu ${res.status}`);
    const data = (await res.json()) as { texts?: unknown };
    return mergeBlogTexts(data.texts);
  } catch (error) {
    console.warn("Textos do blog: ficam os textos padrão", error instanceof Error ? error.message : error);
    return DEFAULT_BLOG_TEXTS;
  }
}


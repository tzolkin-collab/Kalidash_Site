import { API_URL } from "./api";
import { defaultForm, normalizeForm, type SiteForm } from "./siteFormsCore";

export * from "./siteFormsCore";

/* Formulários do site (02/12): perguntas e textos editados no admin (Formulários) e guardados na API
 * (apps/api/internal/siteforms). Sem a API o site desenha o formulário padrão (siteFormsCore.ts), e um formulário
 * nunca some por falha de leitura. */

/** Tag do cache: a API avisa o site por ela quando um formulário é salvo (route /api/revalidate). */
export const SITE_FORMS_TAG = "site-forms";

/** Lê o formulário (cache de 60 s). O id é um do catálogo ou o de um formulário criado no admin ("mf_..."). */
export async function fetchSiteForm(id: string): Promise<SiteForm> {
  try {
    const res = await fetch(`${API_URL}/api/public/forms/${encodeURIComponent(id)}`, { next: { revalidate: 60, tags: [SITE_FORMS_TAG] }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`API respondeu ${res.status}`);
    return normalizeForm(id, await res.json());
  } catch (error) {
    console.warn(`Formulário ${id}: fica o padrão`, error instanceof Error ? error.message : error);
    return defaultForm(id);
  }
}


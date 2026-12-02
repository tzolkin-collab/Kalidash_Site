import { API_URL } from "./api";
import { DEFAULT_FORMS, normalizeForm, type SiteForm, type SiteFormId } from "./siteFormsCore";

export * from "./siteFormsCore";

/* Formulários do site (02/12): perguntas e textos editados no admin (Formulários) e guardados na API
 * (apps/api/internal/siteforms). Sem a API o site desenha o formulário padrão (siteFormsCore.ts), e um formulário
 * nunca some por falha de leitura. */

/** Tag do cache: a API avisa o site por ela quando um formulário é salvo (route /api/revalidate). */
export const SITE_FORMS_TAG = "site-forms";

/** Lê o formulário (cache de 60 s). */
export async function fetchSiteForm(id: SiteFormId): Promise<SiteForm> {
  try {
    const res = await fetch(`${API_URL}/api/public/forms/${id}`, { next: { revalidate: 60, tags: [SITE_FORMS_TAG] } });
    if (!res.ok) throw new Error(`API respondeu ${res.status}`);
    return normalizeForm(id, await res.json());
  } catch (error) {
    console.warn(`Formulário ${id}: fica o padrão`, error instanceof Error ? error.message : error);
    return DEFAULT_FORMS[id];
  }
}


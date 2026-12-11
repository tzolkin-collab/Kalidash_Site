import type { Lead } from '../../../shared/domain.ts';
import { leadMaterialSlug } from '../../materials/lib/materialLeads.ts';

const plain = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export type FormRef = { id: string; skipAllowed?: boolean };
export type MaterialFormRef = { slug: string; formId?: string };

/**
 * Filtra os leads que vieram de um formulário do site (Diagnóstico ou Materiais).
 * Inscrições na newsletter ficam em /api/email/newsletter/subscribers (não viram lead).
 */
export function leadsForSiteForm(form: FormRef, leads: Lead[], materials: MaterialFormRef[]): Lead[] {
  const active = leads.filter((l) => !l.archivedAt);
  const sortNewest = (list: Lead[]) =>
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  if (form.id === 'diagnostico') {
    return sortNewest(
      active.filter((l) => {
        if (leadMaterialSlug(l)) return false;
        const formSource = typeof l.customData?.formSource === 'string' ? plain(l.customData.formSource) : '';
        const src = plain(l.sourceName ?? '');
        return formSource.includes('diagnostico') || src.includes('diagnostico');
      }),
    );
  }

  if (form.skipAllowed) {
    const slugToForm = new Map<string, string>();
    for (const m of materials) {
      if (m.slug) slugToForm.set(m.slug.trim().toLowerCase(), m.formId || 'material');
    }
    return sortNewest(
      active.filter((l) => {
        const slug = leadMaterialSlug(l);
        if (!slug) return false;
        const assigned = slugToForm.get(slug);
        if (assigned) return assigned === form.id;
        return form.id === 'material';
      }),
    );
  }

  return [];
}

import type { Lead } from '../domain.ts';

/* Leitura da origem dos formulários da newsletter do site (customData.formSource). Formato único, montado em
 * apps/site/src/app/blog/NewsletterSignup.tsx:
 *   blog-newsletter                          inscrição sem lugar (formulários antigos)
 *   blog-newsletter-<lugar>[-<complemento>]  lugar = topo | artigo | blog | material
 *   blog-newsletter-material-<slug>          banner "Material gratuito" do artigo; slug = o material que o artigo
 *                                            entrega (módulo Materiais); antes de 30/11, o próprio artigo
 * Espelho de newsletter.ParseSource (apps/api/internal/newsletter/signup.go); os dois conferem os mesmos casos de
 * apps/api/internal/newsletter/testdata/signup_vectors.json (tests/signup.test.ts). Toda tela que separa newsletter
 * de material (Newsletter, Analytics) lê por aqui. */

export const NEWSLETTER_SOURCE = 'blog-newsletter';

export type Placement = '' | 'topo' | 'artigo' | 'blog' | 'material' | 'outro';

export type Signup = {
  newsletter: boolean;
  placement: Placement;
  /** slug do material pedido (só com placement "material") */
  material: string;
};

const PLACEMENTS = new Set(['topo', 'artigo', 'blog', 'material']);
const NONE: Signup = { newsletter: false, placement: '', material: '' };

export function parseSource(source: string): Signup {
  const s = source.trim();
  if (!s.startsWith(NEWSLETTER_SOURCE)) return NONE;
  const rest = s.slice(NEWSLETTER_SOURCE.length);
  if (rest !== '' && rest[0] !== '-') return NONE;
  const body = rest.replace(/^-/, '');
  const i = body.indexOf('-');
  const head = i < 0 ? body : body.slice(0, i);
  const tail = i < 0 ? '' : body.slice(i + 1);
  if (head === '') return { newsletter: true, placement: '', material: '' };
  if (!PLACEMENTS.has(head)) return { newsletter: true, placement: 'outro', material: '' };
  return { newsletter: true, placement: head as Placement, material: head === 'material' ? tail : '' };
}

/** "material", "newsletter" ou "" (não é inscrição): o content_category da conversão. */
export function signupKind(s: Signup): '' | 'newsletter' | 'material' {
  if (!s.newsletter) return '';
  return s.placement === 'material' ? 'material' : 'newsletter';
}

/** A origem do formulário de um lead: customData.formSource (gravado pela API) ou, em lead antigo sem o campo, o
 *  trecho "blog-newsletter…" do nome da fonte ("Site — blog-newsletter-topo"). */
export function formSourceOf(l: Pick<Lead, 'sourceName' | 'customData'>): string {
  const fs = l.customData?.formSource;
  if (typeof fs === 'string' && fs) return fs;
  return /blog-newsletter[\w-]*/.exec(l.sourceName ?? '')?.[0] ?? '';
}

/** Inscrição de um lead: pela origem do formulário; a etiqueta Newsletter (posta à mão) também conta. */
export function signupOf(l: Pick<Lead, 'sourceName' | 'customData' | 'tags'>): Signup {
  const s = parseSource(formSourceOf(l));
  if (!s.newsletter && l.tags?.includes('Newsletter')) return { newsletter: true, placement: 'outro', material: '' };
  return s;
}

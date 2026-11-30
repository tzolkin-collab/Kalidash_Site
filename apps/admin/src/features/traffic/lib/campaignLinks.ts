import { request } from '../../../shared/api/http';
import { SITE_URL } from '../../../shared/lib/site';
import type { ChannelPreset } from './placeRules.ts';

// Links de divulgação (tagueamento orgânico): os canais e a convenção de UTMs de docs/tracking.md, e o cliente de
// /api/blog/links (apps/api/campaign_links.go). O link curto é SITE_URL/l/<código>, resolvido pelo site.

export type CampaignLink = {
  id: string;
  code: string;
  destination: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_content: string;
  utm_term: string;
  label: string;
  clicks: number;
  /** Leads (diagnóstico e contato) e inscrições (newsletter e material) com as UTMs do link, desde a criação. Conta
   *  da API (campaign_link_leads.go): um lead vale para um link só. Ausentes com listLinks({ counts: false }). */
  leads?: number;
  signups?: number;
  lastClickAt?: string;
  createdBy: string;
  createdAt?: string;
};

export type LinkInput = Pick<CampaignLink, 'destination' | 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'label'>;

/** Páginas fixas do site que costumam ser divulgadas (além dos artigos publicados). */
export const SITE_PAGES: { path: string; label: string; campaign: string }[] = [
  { path: '/', label: 'Home', campaign: 'home' },
  { path: '/diagnostico', label: 'Diagnóstico', campaign: 'diagnostico' },
  { path: '/blog', label: 'Blog (lista de artigos)', campaign: 'blog' },
  { path: '/sobre-nos', label: 'Sobre nós', campaign: 'sobre_nos' },
  { path: '/solucoes', label: 'Soluções', campaign: 'solucoes' },
  { path: '/treinamento-corporativo-ia', label: 'Treinamento corporativo em IA', campaign: 'treinamento_ia' },
  { path: '/consultoria-governanca-ia', label: 'Consultoria de governança de IA', campaign: 'governanca_ia' },
];

/** Mesma convenção da API (normalizeUTM) e sem acento: "Guia de IA" → "guia_de_ia". */
export function normalizeUTM(v: string): string {
  return v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/[\s+]+/g, '_').replace(/[^a-z0-9_-]/g, '');
}

export function linkInputFor(destination: string, campaign: string, ch: ChannelPreset, piece: string): LinkInput {
  const extra = normalizeUTM(piece);
  return {
    destination,
    utm_source: ch.source,
    utm_medium: ch.medium,
    utm_campaign: normalizeUTM(campaign),
    utm_content: extra ? `${ch.content}_${extra}` : ch.content,
    label: `${ch.network} — ${ch.place}`,
  };
}

/** Link completo com UTMs (botão, e-mail, newsletter: onde o link curto não cabe). */
export function fullUrl(input: Pick<LinkInput, 'destination' | 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content'>): string {
  const url = new URL(input.destination || '/', SITE_URL);
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const) {
    if (input[k]) url.searchParams.set(k, input[k]);
  }
  return url.toString();
}

export const shortUrl = (code: string) => `${SITE_URL.replace(/\/+$/, '')}/l/${code}`;
/** Para mostrar e ditar: "kalidash.com.br/l/abc123". */
export const shortLabel = (code: string) => shortUrl(code).replace(/^https?:\/\//, '');

/** Os links ativos. `counts: false` pula a contagem de leads (quem relê em laço, como o Tempo real). */
export const listLinks = (opts: { counts?: boolean } = {}): Promise<CampaignLink[]> =>
  request<CampaignLink[]>(`/api/blog/links${opts.counts === false ? '?counts=0' : ''}`);

// Cliques, leads e inscrições por período (GET /api/blog/links/stats): o período escolhido e o anterior, do mesmo tamanho.
export type LinkCount = { clicks: number; leads: number; signups?: number };
export type LinkStats = {
  days: number;
  from: string;
  to: string;
  prevFrom: string;
  clicksSince?: string; // primeiro dia com clique contado por dia; antes disso só existe o total
  current: Record<string, LinkCount>;
  previous: Record<string, LinkCount>;
  daily: { day: string; clicks: number; leads: number; signups?: number }[]; // de prevFrom até to: a 1ª metade é o período anterior
};

/** Cliques e leads no período (datas AAAA-MM-DD, `to` entra) e no anterior, do mesmo tamanho. */
export const loadLinkStats = (period: { from: string; to: string }): Promise<LinkStats> =>
  request<LinkStats>(`/api/blog/links/stats?from=${period.from}&to=${period.to}`);

export const createLink = (input: LinkInput): Promise<CampaignLink> => request<CampaignLink>('/api/blog/links', { method: 'POST', json: input });

/** Desativa o link: o link curto passa a levar para a home, sem UTMs. Já desativado (404) conta como feito. */
export async function archiveLink(id: string): Promise<void> {
  await request<void>(`/api/blog/links/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch((e: unknown) => {
    if (!(e instanceof Error && /404|não encontrad/i.test(e.message))) throw e;
  });
}

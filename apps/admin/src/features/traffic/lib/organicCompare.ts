import type { CampaignLink, LinkCount } from './campaignLinks.ts';
import type { ChannelPreset } from './placeRules.ts';
import { belongsTo } from './creativeRules.ts';

// Orgânico > Geral: compara os canais (Instagram, LinkedIn, WhatsApp…) e os lugares de cada um (bio, stories, DM…)
// pelos links curtos: quantos links, cliques, leads e inscrições, e quanto do clique vira lead. Leads e inscrições vêm
// contados da API por link (um lead conta num link só); aqui só se soma. Sem React (tests/organicCompare.test.ts).
// Recebe a lista de canais (fixos de placeRules.ts + cadastrados) como parâmetro.

export type CompareRow = { key: string; network: string; source: string; links: number; clicks: number; leads: number; signups: number };

type Channels = Pick<ChannelPreset, 'source' | 'network' | 'content' | 'place' | 'medium'>[];
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : 'Sem origem');
const PAID_MEDIUMS = new Set(['cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'cpm', 'display', 'sponsored']);

/** Link criado com preset de anúncio pago (paid_social, cpc…): não entra nas somas de Orgânico > Geral. */
export const isPaidLink = (l: Pick<CampaignLink, 'utm_medium'>): boolean =>
  PAID_MEDIUMS.has((l.utm_medium ?? '').trim().toLowerCase());

function findChannel(channels: Channels, l: Pick<CampaignLink, 'utm_source' | 'utm_content'> & { utm_medium?: string }) {
  const matchContent = (c: Channels[number]) => c.source === l.utm_source && (l.utm_content === c.content || l.utm_content.startsWith(`${c.content}_`));
  if (l.utm_medium) {
    const exact = channels.find((c) => matchContent(c) && c.medium === l.utm_medium);
    if (exact) return exact;
  }
  return channels.find(matchContent);
}

/** Lugar de publicação do link pela convenção: utm_content é o lugar ("stories") ou o lugar + ID da peça ("stories_cr7k"). */
export function placeOf(channels: Channels, l: Pick<CampaignLink, 'utm_source' | 'utm_content'> & { utm_medium?: string }): string {
  return findChannel(channels, l)?.place ?? 'Outro lugar';
}

/** Nome da rede de um utm_source pelos canais cadastrados ("instagram" → "Instagram"; desconhecido vira capitalizado). */
export const networkName = (channels: Channels, source: string, medium?: string): string => {
  if (medium) {
    const exact = channels.find((c) => c.source === source && c.medium === medium);
    if (exact) return exact.network;
  }
  return channels.find((c) => c.source === source)?.network ?? cap(source);
};

/** Rede e lugar de um link, para mostrar de onde ele é ("Instagram · Link da bio"). */
export function channelOf(channels: Channels, l: Pick<CampaignLink, 'utm_source' | 'utm_content'> & { utm_medium?: string }): { network: string; place: string } {
  const ch = findChannel(channels, l);
  return { network: ch?.network ?? networkName(channels, l.utm_source, l.utm_medium), place: ch?.place ?? 'Outro lugar' };
}

/**
 * Links avulsos: os que não pertencem a nenhuma peça. São os de lugar fixo (bio, assinatura de e-mail, status),
 * criados sozinhos; os de uma peça têm o ID dela no fim do utm_content e aparecem dentro da peça.
 */
export function looseLinks<C extends { id: string }>(links: CampaignLink[], creatives: C[]): CampaignLink[] {
  return links.filter((l) => !creatives.some((c) => belongsTo(l.utm_content, c.id)));
}

/** Um canal (rede) por linha, na ordem da tabela: quem trouxe mais leads, depois cliques, depois mais links. */
export function byNetwork(channels: Channels, links: CampaignLink[]): CompareRow[] {
  const network = (source: string) => channels.find((c) => c.source === source)?.network ?? cap(source);
  const rows = new Map<string, CompareRow>();
  for (const l of links) {
    const key = l.utm_source;
    const r = rows.get(key) ?? { key, network: network(l.utm_source), source: l.utm_source, links: 0, clicks: 0, leads: 0, signups: 0 };
    r.links += 1;
    r.clicks += l.clicks;
    r.leads += l.leads ?? 0;
    r.signups += l.signups ?? 0;
    rows.set(key, r);
  }
  return [...rows.values()].sort((a, b) => b.leads - a.leads || b.clicks - a.clicks || b.links - a.links || a.key.localeCompare(b.key));
}

export type Totals = { links: number; clicks: number; leads: number; signups: number };

export function totals(rows: CompareRow[]): Totals {
  return rows.reduce((t, r) => ({ links: t.links + r.links, clicks: t.clicks + r.clicks, leads: t.leads + r.leads, signups: t.signups + r.signups }), { links: 0, clicks: 0, leads: 0, signups: 0 });
}

/** Clique → lead. Sem clique não há taxa. */
export const conversion = (r: { clicks: number; leads: number }): number | null => (r.clicks > 0 ? r.leads / r.clicks : null);

/** Os links com cliques, leads e inscrições de um período no lugar dos totais (sem registro no período = zero). */
export function inPeriod(links: CampaignLink[], counts: Record<string, LinkCount>): CampaignLink[] {
  return links.map((l) => ({ ...l, clicks: counts[l.id]?.clicks ?? 0, leads: counts[l.id]?.leads ?? 0, signups: counts[l.id]?.signups ?? 0 }));
}

/** Um link do criativo num canal: o lugar onde foi publicado e os números dele. */
export type PartRow = { linkId: string; place: string; clicks: number; leads: number; prevClicks: number | null };
/** Um criativo dentro de um canal, com a soma dos links e cada lugar separado. `creative` null = links sem peça. */
export type CreativeRow<C> = { id: string; creative: C | null; links: number; clicks: number; leads: number; signups: number; parts: PartRow[] };

/** Criativos de um canal (utm_source): cada um com os links dele nesse canal. O link pertence à peça pelo utm_content
 *  ("stories_<id>"); `previous` são os cliques do período anterior por link, para a variação de cada lugar. */
export function byCreative<C extends { id: string }>(channels: Channels, links: CampaignLink[], creatives: C[], source: string, previous?: Record<string, LinkCount>): CreativeRow<C>[] {
  const rows = new Map<string, CreativeRow<C>>();
  for (const l of links) {
    if (l.utm_source !== source) continue;
    const c = creatives.find((x) => belongsTo(l.utm_content, x.id)) ?? null;
    const key = c?.id ?? '';
    const r = rows.get(key) ?? { id: key, creative: c, links: 0, clicks: 0, leads: 0, signups: 0, parts: [] };
    r.links += 1;
    r.clicks += l.clicks;
    r.leads += l.leads ?? 0;
    r.signups += l.signups ?? 0;
    r.parts.push({ linkId: l.id, place: placeOf(channels, l), clicks: l.clicks, leads: l.leads ?? 0, prevClicks: previous ? previous[l.id]?.clicks ?? 0 : null });
    rows.set(key, r);
  }
  for (const r of rows.values()) r.parts.sort((a, b) => b.leads - a.leads || b.clicks - a.clicks || a.place.localeCompare(b.place));
  // peças antes dos links soltos; entre elas, quem trouxe mais leads, depois cliques, depois mais links
  return [...rows.values()].sort((a, b) => Number(!a.creative) - Number(!b.creative) || b.leads - a.leads || b.clicks - a.clicks || b.links - a.links);
}

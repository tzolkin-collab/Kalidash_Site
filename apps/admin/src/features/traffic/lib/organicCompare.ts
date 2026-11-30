import type { CampaignLink, ChannelPreset, LinkCount } from './campaignLinks.ts';
import { belongsTo } from './creativeRules.ts';

// Orgânico > Geral: compara os canais (Instagram, LinkedIn, WhatsApp…) e os lugares de cada um (bio, stories, DM…)
// pelos links curtos: quantos links, cliques e leads, e quanto do clique vira lead. Sem React (tests/organicCompare.test.ts).
// Recebe a lista de canais (CHANNELS de campaignLinks.ts) para não carregar o cliente HTTP nos testes.

export type CompareRow = { key: string; network: string; source: string; place?: string; links: number; clicks: number; leads: number };

type Channels = Pick<ChannelPreset, 'source' | 'network' | 'content' | 'place'>[];
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : 'Sem origem');

/** Lugar de publicação do link pela convenção: utm_content é o lugar ("stories") ou o lugar + ID da peça ("stories_cr7k"). */
export function placeOf(channels: Channels, l: Pick<CampaignLink, 'utm_source' | 'utm_content'>): string {
  const ch = channels.find((c) => c.source === l.utm_source && (l.utm_content === c.content || l.utm_content.startsWith(`${c.content}_`)));
  return ch?.place ?? 'Outro lugar';
}

function group(channels: Channels, links: CampaignLink[], keyOf: (l: CampaignLink) => string, place: boolean): CompareRow[] {
  const network = (source: string) => channels.find((c) => c.source === source)?.network ?? cap(source);
  const rows = new Map<string, CompareRow>();
  for (const l of links) {
    const key = keyOf(l);
    const r = rows.get(key) ?? { key, network: network(l.utm_source), source: l.utm_source, place: place ? placeOf(channels, l) : undefined, links: 0, clicks: 0, leads: 0 };
    r.links += 1;
    r.clicks += l.clicks;
    r.leads += l.leads ?? 0;
    rows.set(key, r);
  }
  return [...rows.values()].sort((a, b) => b.leads - a.leads || b.clicks - a.clicks || a.key.localeCompare(b.key));
}

export const byNetwork = (channels: Channels, links: CampaignLink[]) => group(channels, links, (l) => l.utm_source, false);
export const byPlace = (channels: Channels, links: CampaignLink[]) => group(channels, links, (l) => `${l.utm_source}|${placeOf(channels, l)}`, true);

export function totals(rows: CompareRow[]): { links: number; clicks: number; leads: number } {
  return rows.reduce((t, r) => ({ links: t.links + r.links, clicks: t.clicks + r.clicks, leads: t.leads + r.leads }), { links: 0, clicks: 0, leads: 0 });
}

/** Clique → lead. Sem clique não há taxa. */
export const conversion = (r: { clicks: number; leads: number }): number | null => (r.clicks > 0 ? r.leads / r.clicks : null);

/** Parte de cada linha no total de uma métrica (0 a 1), para a barra de comparação. */
export const share = (value: number, total: number): number => (total > 0 ? value / total : 0);

/** Os links com cliques e leads de um período no lugar dos totais (sem registro no período = zero). */
export function inPeriod(links: CampaignLink[], counts: Record<string, LinkCount>): CampaignLink[] {
  return links.map((l) => ({ ...l, clicks: counts[l.id]?.clicks ?? 0, leads: counts[l.id]?.leads ?? 0 }));
}

/** Variação contra o período anterior (0,25 = +25%). Sem base no anterior não há variação. */
export function change(current: number | undefined, previous: number | undefined): number | null {
  if (current === undefined || previous === undefined || previous <= 0) return null;
  return (current - previous) / previous;
}

/** Um link do criativo num canal: o lugar onde foi publicado e os números dele. */
export type PartRow = { linkId: string; place: string; clicks: number; leads: number; prevClicks: number | null };
/** Um criativo dentro de um canal, com a soma dos links e cada lugar separado. `creative` null = links sem peça. */
export type CreativeRow<C> = { id: string; creative: C | null; links: number; clicks: number; leads: number; parts: PartRow[] };

/** Criativos de um canal (utm_source): cada um com os links dele nesse canal. O link pertence à peça pelo utm_content
 *  ("stories_<id>"); `previous` são os cliques do período anterior por link, para a variação de cada lugar. */
export function byCreative<C extends { id: string }>(channels: Channels, links: CampaignLink[], creatives: C[], source: string, previous?: Record<string, LinkCount>): CreativeRow<C>[] {
  const rows = new Map<string, CreativeRow<C>>();
  for (const l of links) {
    if (l.utm_source !== source) continue;
    const c = creatives.find((x) => belongsTo(l.utm_content, x.id)) ?? null;
    const key = c?.id ?? '';
    const r = rows.get(key) ?? { id: key, creative: c, links: 0, clicks: 0, leads: 0, parts: [] };
    r.links += 1;
    r.clicks += l.clicks;
    r.leads += l.leads ?? 0;
    r.parts.push({ linkId: l.id, place: placeOf(channels, l), clicks: l.clicks, leads: l.leads ?? 0, prevClicks: previous ? previous[l.id]?.clicks ?? 0 : null });
    rows.set(key, r);
  }
  for (const r of rows.values()) r.parts.sort((a, b) => b.leads - a.leads || b.clicks - a.clicks || a.place.localeCompare(b.place));
  // peças antes dos links soltos; entre elas, quem trouxe mais leads, depois cliques, depois mais links
  return [...rows.values()].sort((a, b) => Number(!a.creative) - Number(!b.creative) || b.leads - a.leads || b.clicks - a.clicks || b.links - a.links);
}

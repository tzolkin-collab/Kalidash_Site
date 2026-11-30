import type { ChannelPreset } from './campaignLinks.ts';

// Lugares de divulgação cadastrados pela equipe (apps/api/organic_places.go), além dos fixos (CHANNELS). Regras puras,
// sem o cliente HTTP (tests/placeRules.test.ts).

export type OrganicPlace = { id: string; network: string; place: string; source: string; medium: string; content: string; imageUrl: string };

export const PLACE_MEDIUMS: { id: string; label: string }[] = [
  { id: 'social', label: 'Rede social' },
  { id: 'messaging', label: 'Mensagem (WhatsApp, Telegram…)' },
  { id: 'email', label: 'E-mail' },
  { id: 'community', label: 'Comunidade ou grupo' },
  { id: 'referral', label: 'Site ou parceiro' },
];

/** Nome → pedaço de UTM: sem acento, minúsculas, números e hífen ("Grupo VIP" → "grupo-vip"). Sem "_", que no
 *  utm_content separa o lugar do ID da peça. */
export function placeSlug(v: string): string {
  return v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

/** O que vai para a API: a rede escolhida (com a UTM dela) ou uma rede nova, e o lugar. */
export function placeInput(network: { name: string; source?: string }, place: string, medium: string, imageUrl: string): Omit<OrganicPlace, 'id'> {
  return { network: network.name.trim(), place: place.trim(), source: network.source || placeSlug(network.name), medium, content: placeSlug(place), imageUrl };
}

export const placeToChannel = (p: OrganicPlace): ChannelPreset => ({
  id: `pl-${p.id}`, network: p.network, place: p.place, source: p.source, medium: p.medium, content: p.content, imageUrl: p.imageUrl || undefined,
});

/** Fixos + cadastrados, sem repetir rede|lugar (o fixo ganha). */
export function mergeChannels(fixed: ChannelPreset[], places: OrganicPlace[]): ChannelPreset[] {
  const seen = new Set(fixed.map((c) => `${c.source}|${c.content}`));
  return [...fixed, ...places.map(placeToChannel).filter((c) => !seen.has(`${c.source}|${c.content}`))];
}

/** Redes para escolher no cadastro: nome e UTM de cada uma, na ordem em que aparecem. */
export function networksOf(channels: ChannelPreset[]): { name: string; source: string }[] {
  const out = new Map<string, string>();
  for (const c of channels) if (!out.has(c.network)) out.set(c.network, c.source);
  return [...out].map(([name, source]) => ({ name, source }));
}

/** Foto de uma rede sem logo próprio: a de um lugar cadastrado nela. */
export const networkImage = (channels: ChannelPreset[], source: string): string | undefined =>
  channels.find((c) => c.source === source && c.imageUrl)?.imageUrl;

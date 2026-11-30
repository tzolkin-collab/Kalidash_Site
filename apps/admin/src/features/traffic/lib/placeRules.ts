// Lugares de divulgação: os fixos (CHANNELS) e os cadastrados pela equipe (apps/api/organic_places.go). Regras puras,
// sem o cliente HTTP (tests/placeRules.test.ts). A API conhece os fixos (presetPlaces) para não deixar cadastrá-los de
// novo; tests/placeRules.test.ts confere que as duas listas são as mesmas.

import { OWN_MEDIUMS } from '../../analytics/lib/channels.ts';

/** Um lugar onde o link é colado. source/medium/content seguem a tabela de convenção de docs/tracking.md. */
export type ChannelPreset = { id: string; network: string; place: string; source: string; medium: string; content: string; imageUrl?: string };

export const CHANNELS: ChannelPreset[] = [
  { id: 'ig-bio', network: 'Instagram', place: 'Link da bio', source: 'instagram', medium: 'social', content: 'bio' },
  { id: 'ig-stories', network: 'Instagram', place: 'Stories (figurinha de link)', source: 'instagram', medium: 'social', content: 'stories' },
  { id: 'ig-comentario', network: 'Instagram', place: '"Comente aqui" e resposta automática', source: 'instagram', medium: 'social', content: 'comentario' },
  { id: 'ig-dm', network: 'Instagram', place: 'Direct (DM)', source: 'instagram', medium: 'social', content: 'dm' },
  { id: 'li-post', network: 'LinkedIn', place: 'Post', source: 'linkedin', medium: 'social', content: 'post' },
  { id: 'li-comentario', network: 'LinkedIn', place: 'Primeiro comentário', source: 'linkedin', medium: 'social', content: 'comentario' },
  { id: 'li-perfil', network: 'LinkedIn', place: 'Perfil (Destaques / site)', source: 'linkedin', medium: 'social', content: 'perfil' },
  { id: 'wa-lista', network: 'WhatsApp', place: 'Lista de transmissão', source: 'whatsapp', medium: 'messaging', content: 'lista' },
  { id: 'wa-grupo', network: 'WhatsApp', place: 'Grupo', source: 'whatsapp', medium: 'messaging', content: 'grupo' },
  { id: 'wa-direto', network: 'WhatsApp', place: 'Conversa 1:1', source: 'whatsapp', medium: 'messaging', content: 'direto' },
  { id: 'wa-status', network: 'WhatsApp', place: 'Status', source: 'whatsapp', medium: 'messaging', content: 'status' },
  { id: 'yt-descricao', network: 'YouTube', place: 'Descrição do vídeo', source: 'youtube', medium: 'social', content: 'descricao' },
  { id: 'tt-bio', network: 'TikTok', place: 'Link da bio', source: 'tiktok', medium: 'social', content: 'bio' },
  { id: 'email-assinatura', network: 'E-mail', place: 'Assinatura de e-mail', source: 'email', medium: 'email', content: 'assinatura' },
];

export type OrganicPlace = { id: string; network: string; place: string; source: string; medium: string; content: string; imageUrl: string };

/** Meios oferecidos no cadastro de lugar: os da convenção (analytics/lib/channels.ts), a mesma lista da regra de canais. */
export const PLACE_MEDIUMS: { id: string; label: string }[] = OWN_MEDIUMS.filter((m) => m.place).map(({ id, label }) => ({ id, label }));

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

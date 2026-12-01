// Regras puras dos criativos (sem rede), testadas em tests/creatives.test.ts.

/** O utm_content é deste criativo? (o link é do criativo; os leads dele vêm contados da API, por link) */
export const belongsTo = (utmContent: string, id: string): boolean => utmContent === id || utmContent.endsWith(`_${id}`);

export type CreativeFormat = 'post' | 'carrossel' | 'reels' | 'stories' | 'video';

export const FORMATS: { id: CreativeFormat; label: string }[] = [
  { id: 'post', label: 'Post' },
  { id: 'carrossel', label: 'Carrossel' },
  { id: 'reels', label: 'Reels' },
  { id: 'stories', label: 'Stories' },
  { id: 'video', label: 'Vídeo' },
];

/** Nome do formato para a tela ("carrossel" → "Carrossel"); formato desconhecido aparece como veio. */
export const formatLabel = (f: string): string => FORMATS.find((x) => x.id === f)?.label ?? f;

/** Onde o link pode ser clicado em cada lugar: a legenda do Instagram não abre link. */
export function placementTip(channelId: string): string {
  if (channelId === 'ig-bio') return 'Troque o link da bio por este e escreva "link na bio" na legenda.';
  if (channelId === 'ig-stories') return 'No stories, use o adesivo de link e cole este endereço.';
  if (channelId === 'ig-comentario' || channelId === 'ig-dm') return 'Envie este link na resposta por direct. Em comentário e legenda ele não vira clique.';
  return '';
}

/** O texto para colar: legenda e link, ou só o link quando não há legenda. */
export const captionWithLink = (caption: string, link: string): string => (caption.trim() ? `${caption.trim()}\n\n${link}` : link);

// Padrões de UTM dos anúncios pagos (Meta, Google, TikTok, YouTube), na convenção de docs/tracking.md. São só presets do
// gerador de links avulsos (Organic.tsx > NewLink): não são lugares cadastráveis, então ficam fora de CHANNELS (que a API
// espelha em presetPlaces). A regra de canais (analytics/lib/channels.ts fromUtm) os reconhece como mídia paga.

import type { ChannelPreset } from './placeRules.ts';

export const PAID_PRESETS: ChannelPreset[] = [
  { id: 'ad-meta', network: 'Anúncio pago', place: 'Meta Ads (Instagram e Facebook)', source: 'meta', medium: 'paid_social', content: 'anuncio' },
  { id: 'ad-google', network: 'Anúncio pago', place: 'Google Ads (Pesquisa)', source: 'google', medium: 'cpc', content: 'grupo' },
  { id: 'ad-tiktok', network: 'Anúncio pago', place: 'TikTok Ads', source: 'tiktok', medium: 'paid_social', content: 'anuncio' },
  { id: 'ad-youtube', network: 'Anúncio pago', place: 'YouTube Ads (vídeo)', source: 'youtube', medium: 'cpc', content: 'video' },
];

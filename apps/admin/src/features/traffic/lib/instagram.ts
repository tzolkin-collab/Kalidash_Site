// Instagram orgânico: perfil, resumo de 28 dias e posts recentes, lidos da Meta pela API (só leitura). Números que a
// Meta não entrega para um post ou para a conta chegam ausentes e aparecem como "—", nunca como zero.

export type IgAccount = { id: string; username: string; name?: string; picture?: string; followers: number; follows: number; mediaCount: number };

export type IgMedia = {
  id: string;
  caption?: string;
  type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM' | string;
  product: 'FEED' | 'REELS' | 'STORY' | string;
  permalink?: string;
  thumbnail?: string;
  timestamp: string;
  likes: number;
  comments: number;
  reach?: number;
  views?: number;
  saved?: number;
  shares?: number;
  interactions?: number;
};

export type IgSummary = { from: string; to: string; reach?: number; views?: number; engaged?: number; interactions?: number; profileViews?: number; followersGain?: number; daily?: { day: string; reach: number }[] };

export type IgAccountRef = { id: string; username: string };

export type IgReport = { configured: boolean; account?: IgAccount; accounts: IgAccountRef[]; summary?: IgSummary; previous?: IgSummary; media: IgMedia[]; warning?: string; error?: string; fetchedAt: string };

export type IgComment = { id: string; username: string; text: string; timestamp: string; likes: number; replies: number };

/** Um perfil na visão geral (GET /api/analytics/instagram/overview): perfil e resumo do período, sem os posts.
 *  error: o perfil não abriu (só id e @ chegam); warning: abriu, mas faltou parte dos números. */
export type IgProfile = { account: IgAccount; summary?: IgSummary; previous?: IgSummary; warning?: string; error?: string };

export type IgOverview = { configured: boolean; profiles: IgProfile[]; error?: string; fetchedAt: string };

export type IgProfileKey = 'followers' | 'reach' | 'views' | 'engaged' | 'interactions' | 'profileViews' | 'followersGain';

/** Número de um perfil na visão geral; null quando a Meta não entregou (ou o perfil não abriu). */
export function profileValue(p: IgProfile, key: IgProfileKey, period: 'summary' | 'previous' = 'summary'): number | null {
  if (p.error) return null;
  if (key === 'followers') return period === 'summary' ? p.account.followers : null;
  const v = p[period]?.[key];
  return typeof v === 'number' ? v : null;
}

/** O que se pode somar entre perfis. Alcance e contas engajadas ficam fora: a mesma pessoa conta em mais de um perfil. */
export const SUMMABLE: IgProfileKey[] = ['followers', 'views', 'interactions', 'profileViews', 'followersGain'];

/** Soma de cada número somável entre os perfis que o têm; null quando nenhum tem. */
export function profileTotals(list: IgProfile[]): Partial<Record<IgProfileKey, number | null>> {
  const out: Partial<Record<IgProfileKey, number | null>> = {};
  for (const key of SUMMABLE) {
    const xs = list.map((p) => profileValue(p, key)).filter((v): v is number => v !== null);
    out[key] = xs.length ? xs.reduce((s, x) => s + x, 0) : null;
  }
  return out;
}

/** Ordena perfis por um número, com os sem número (e os que não abriram) no fim. */
export function sortProfiles(list: IgProfile[], key: IgProfileKey, desc: boolean): IgProfile[] {
  return [...list].sort((a, b) => {
    const x = profileValue(a, key), y = profileValue(b, key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return desc ? y - x : x - y;
  });
}

/** Interações do post: o total da Meta quando vem, senão curtidas + comentários + salvos + compartilhamentos. */
export function interactions(m: IgMedia): number {
  return m.interactions ?? m.likes + m.comments + (m.saved ?? 0) + (m.shares ?? 0);
}

/** Taxa de engajamento sobre o alcance (interações ÷ pessoas alcançadas). Sem alcance, não há taxa. */
export function engagementRate(m: IgMedia): number | null {
  return m.reach ? interactions(m) / m.reach : null;
}

export const FORMAT_LABEL = (m: IgMedia): string =>
  m.product === 'REELS' ? 'Reels' : m.product === 'STORY' ? 'Story' : m.type === 'CAROUSEL_ALBUM' ? 'Carrossel' : m.type === 'VIDEO' ? 'Vídeo' : 'Imagem';

export type IgFormat = '' | 'reels' | 'carrossel' | 'imagem' | 'video';
export function formatKey(m: IgMedia): Exclude<IgFormat, ''> {
  const l = FORMAT_LABEL(m);
  return l === 'Reels' ? 'reels' : l === 'Carrossel' ? 'carrossel' : l === 'Vídeo' ? 'video' : 'imagem';
}

export type IgSortKey = 'timestamp' | 'reach' | 'views' | 'likes' | 'comments' | 'saved' | 'shares' | 'rate';

export function sortValue(m: IgMedia, key: IgSortKey): number | null {
  if (key === 'timestamp') return Date.parse(m.timestamp) || 0;
  if (key === 'rate') return engagementRate(m);
  const v = m[key];
  return typeof v === 'number' ? v : null;
}

/** Ordena com os ausentes sempre no fim, qualquer que seja a direção. */
export function sortMedia(list: IgMedia[], key: IgSortKey, desc: boolean): IgMedia[] {
  return [...list].sort((a, b) => {
    const x = sortValue(a, key), y = sortValue(b, key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return desc ? y - x : x - y;
  });
}

/** Médias por post (só dos posts que têm o número), para comparar um post com o normal da conta. */
export function averages(list: IgMedia[]): { reach: number | null; rate: number | null } {
  const reach = list.map((m) => m.reach).filter((v): v is number => typeof v === 'number');
  const rates = list.map(engagementRate).filter((v): v is number => v !== null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  return { reach: avg(reach), rate: avg(rates) };
}

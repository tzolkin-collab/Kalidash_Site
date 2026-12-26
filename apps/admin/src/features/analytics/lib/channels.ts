import type { Lead } from '../../../shared/domain.ts';

// Canal de aquisição de um lead (Analytics). Regra única, na ordem da tabela de docs/tracking.md (seção Analytics),
// a partir da atribuição gravada em Lead.customData.attribution (site e connect.js) e da origem do lead.
// Sem React e sem imports de valor: testável com `node --test`.

export type Touch = 'first' | 'last';
export type ChannelGroup = 'pago' | 'organico' | 'mensagem' | 'busca' | 'indicacao' | 'direto' | 'projeto' | 'outbound';
export type Channel = { key: string; label: string; group: ChannelGroup };

export const GROUP_LABEL: Record<ChannelGroup, string> = {
  pago: 'Mídia paga',
  organico: 'Social orgânico',
  mensagem: 'Mensagens e e-mail',
  busca: 'Busca orgânica',
  indicacao: 'Indicação (sites)',
  direto: 'Direto / sem origem',
  projeto: 'Projetos conectados',
  outbound: 'Outbound',
};

export const UNTRACKED_KEY = 'direto';
/** Primeiro toque sem campanha num lead que veio de campanha depois: a descoberta foi direta, mas o lead tem origem. */
export const DISCOVERY_KEY = 'direto_descoberta';

export type Attribution = Record<string, string>;

/** Atribuição do lead como texto (chaves desconhecidas e valores não textuais ficam de fora). */
export function attributionOf(lead: Pick<Lead, 'customData'>): Attribution {
  const raw = lead.customData?.attribution;
  const out: Attribution = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
  }
  return out;
}

const NETWORK: Record<string, string> = {
  instagram: 'Instagram', ig: 'Instagram', linkedin: 'LinkedIn', facebook: 'Facebook', fb: 'Facebook', meta: 'Meta',
  youtube: 'YouTube', tiktok: 'TikTok', twitter: 'X', x: 'X', threads: 'Threads', pinterest: 'Pinterest',
  whatsapp: 'WhatsApp', telegram: 'Telegram', discord: 'Discord',
};

const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const networkName = (source: string) => NETWORK[source] ?? titleCase(source || 'outra rede');

const PAID_MEDIUM = /^(cpc|ppc|paid|paid_social|paidsocial|paid-social|display|cpm)$/;
// Só o buscador: antes qualquer host do Google contava (mail.google.com, docs.google.com e o app do Gmail,
// android-app://com.google.android.gm) e um e-mail aberto no Gmail virava "Busca orgânica".
const SEARCH_HOST = /^(www\.)?(google|bing|duckduckgo|yahoo|ecosia|yandex|baidu)\.[a-z.]+$|(^|\.)search\.(yahoo|brave)\.com$|^com\.google\.android\.googlequicksearchbox$/;
/** utm_source de anúncio do Google: o autotag e as contas antigas escrevem de jeitos diferentes. */
const GOOGLE_ADS_SOURCE = new Set(['google', 'google_ads', 'googleads', 'adwords']);
const SOCIAL_HOST: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'twitter'],
  [/(^|\.)threads\.net$/, 'threads'],
];
const OWN_HOST = /(^|\.)kalidash\.com(\.br)?$|^localhost$/;

function hostOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Meios (utm_medium) da convenção de docs/tracking.md, num lugar só: o cadastro de lugares do Tráfego oferece os que têm
 * `place` (placeRules.PLACE_MEDIUMS) e a regra de canais reconhece todos. Antes eram duas listas, e "community" (grupo
 * ou comunidade) existia no cadastro mas não aqui: o lead virava "Indicação" ou, com fonte fb/ig, Meta Ads.
 */
export const OWN_MEDIUMS = [
  { id: 'social', label: 'Rede social', place: true },
  { id: 'messaging', label: 'Mensagem (WhatsApp, Telegram…)', place: true },
  { id: 'email', label: 'E-mail', place: true },
  { id: 'community', label: 'Comunidade ou grupo', place: true },
  { id: 'referral', label: 'Site ou parceiro', place: true },
  { id: 'organic', label: 'Busca orgânica', place: false },
] as const;
const OWN_MEDIUM = new Set<string>(OWN_MEDIUMS.map((m) => m.id));

// Anúncios antigos da conta usam utm_source={{site_source_name}} (fb, ig, an, msg: só a Meta preenche assim) e o nome
// do conjunto em utm_medium. Sem um meio da nossa convenção, é anúncio da Meta; os orgânicos usam "instagram"/"social".
const META_PLACEMENT = /^(fb|ig|an|msg)$/;

function fromUtm(source: string, medium: string): Channel | null {
  if (!source && !medium) return null;
  if (META_PLACEMENT.test(source) && medium && !OWN_MEDIUM.has(medium)) return { key: 'meta_ads', label: 'Meta Ads', group: 'pago' };
  if (PAID_MEDIUM.test(medium)) {
    if (GOOGLE_ADS_SOURCE.has(source) || medium === 'cpc' && !source) return { key: 'google_ads', label: 'Google Ads', group: 'pago' };
    if (['meta', 'facebook', 'fb', 'instagram', 'ig'].includes(source)) return { key: 'meta_ads', label: 'Meta Ads', group: 'pago' };
    if (source === 'linkedin') return { key: 'linkedin_ads', label: 'LinkedIn Ads', group: 'pago' };
    return { key: `pago_${source || 'outro'}`, label: `Mídia paga · ${titleCase(source || 'outra')}`, group: 'pago' };
  }
  if (medium === 'social') return { key: `org_${NETWORK[source] ? NETWORK[source].toLowerCase() : source || 'outra'}`, label: `Orgânico · ${networkName(source)}`, group: 'organico' };
  if (medium === 'community') return { key: `comunidade_${source || 'outra'}`, label: `Comunidade · ${networkName(source)}`, group: 'mensagem' };
  if (medium === 'messaging' || source === 'whatsapp') return { key: 'whatsapp', label: 'WhatsApp', group: 'mensagem' };
  if (medium === 'email' || source === 'newsletter') return { key: 'email', label: 'E-mail e newsletter', group: 'mensagem' };
  if (medium === 'organic' && source) return { key: 'busca', label: 'Busca orgânica', group: 'busca' };
  if (medium === 'referral') return { key: 'indicacao', label: 'Indicação (outros sites)', group: 'indicacao' };
  // UTM fora da convenção: ainda é origem rastreada, com o nome que veio.
  return { key: `outro_${source || medium}`, label: `${titleCase(source || medium)} (${medium || 'sem medium'})`, group: 'indicacao' };
}

function fromReferrer(ref: string | undefined): Channel | null {
  const host = hostOf(ref);
  if (!host || OWN_HOST.test(host)) return null;
  if (SEARCH_HOST.test(host)) return { key: 'busca', label: 'Busca orgânica', group: 'busca' };
  for (const [re, net] of SOCIAL_HOST) {
    if (re.test(host)) return { key: `org_${NETWORK[net].toLowerCase()}`, label: `Orgânico · ${NETWORK[net]}`, group: 'organico' };
  }
  return { key: 'indicacao', label: 'Indicação (outros sites)', group: 'indicacao' };
}

/**
 * Clique de anúncio sem UTM: gclid/gbraid/wbraid = Google Ads (o autotag só existe em anúncio); fbclid NÃO é anúncio
 * (a Meta põe fbclid em qualquer link de post) = Orgânico pela rede do referrer, ou Facebook/Instagram.
 */
function fromClick(google: boolean, meta: boolean, referrer: string | undefined): Channel | null {
  if (google) return { key: 'google_ads', label: 'Google Ads', group: 'pago' };
  if (!meta) return null;
  const ref = fromReferrer(referrer);
  // Chave própria: com 'org_facebook' o agrupamento juntava esse resto com o Facebook e ficava com o rótulo que viesse primeiro.
  return ref?.group === 'organico' ? ref : { key: 'org_meta', label: 'Orgânico · Facebook/Instagram', group: 'organico' };
}

const GOOGLE_CLICK = new Set(['gclid', 'gbraid', 'wbraid']);

/** Tem primeiro toque gravado (leads de antes do tagueamento 360 só têm o último). */
const hasFirstTouch = (a: Attribution) => !!(a.first_utm_source || a.first_utm_medium || a.landing_page || a.first_seen_at);

/**
 * Canal do lead.
 * - Outbound e projetos conectados vêm da origem do lead (não dependem de UTM).
 * - Último toque: UTMs da última campanha; gclid/gbraid/wbraid = Google Ads (autotag só existe em anúncio);
 *   fbclid sozinho NÃO é anúncio (a Meta põe fbclid em qualquer link de post) = Orgânico · Facebook/Instagram;
 *   sem UTM, o referrer externo (buscador, rede social, outro site); nada = Direto / sem origem.
 * - Primeiro toque: first_utm_*; sem UTM, o tipo do clique (first_click) e o site da primeira visita
 *   (first_referrer), enviados desde 30/11. Sem nenhuma pista no primeiro toque mas com campanha depois = Direto
 *   (descoberta); sem pista em nenhum toque, usa as do último. Leads sem primeiro toque gravado usam o último.
 */
export function channelOf(lead: Pick<Lead, 'origin' | 'customData' | 'sourceName'>, touch: Touch = 'first'): Channel {
  if (lead.origin === 'OUTBOUND') return { key: 'outbound', label: 'Outbound', group: 'outbound' };
  const projectName = lead.customData?.projectName;
  if (lead.customData?.projectId) {
    const name = typeof projectName === 'string' && projectName ? projectName : lead.sourceName || 'projeto';
    return { key: `projeto_${String(lead.customData.projectId)}`, label: `Projeto · ${name}`, group: 'projeto' };
  }
  const a = attributionOf(lead);
  if (touch === 'first' && hasFirstTouch(a)) {
    const first = fromUtm((a.first_utm_source ?? '').toLowerCase(), (a.first_utm_medium ?? '').toLowerCase())
      ?? fromClick(GOOGLE_CLICK.has(a.first_click ?? ''), a.first_click === 'fbclid', a.first_referrer)
      ?? fromReferrer(a.first_referrer);
    if (first) return first;
    // Primeiro toque sem UTM e com UTM depois: a descoberta não foi por campanha. Chave própria, para não contar como
    // "sem origem" (o lead tem campanha). Sem UTM em nenhum toque, a melhor pista do primeiro é a do último.
    if (a.utm_source || a.utm_medium) return { key: DISCOVERY_KEY, label: 'Direto (descoberta)', group: 'direto' };
  }
  const utm = fromUtm((a.utm_source ?? '').toLowerCase(), (a.utm_medium ?? '').toLowerCase());
  if (utm) return utm;
  const click = fromClick(!!(a.gclid || a.gbraid || a.wbraid), !!a.fbclid, a.referrer);
  if (click) return click;
  return fromReferrer(a.referrer) ?? { key: UNTRACKED_KEY, label: GROUP_LABEL.direto, group: 'direto' };
}

/** Lead que chegou pelo site (nem outbound, nem de projeto conectado): a base da qualidade do tracking e do "visita → lead". */
export const isSiteLead = (lead: Pick<Lead, 'origin' | 'customData'>): boolean => lead.origin !== 'OUTBOUND' && !lead.customData?.projectId;

/**
 * Tem alguma pista de origem em algum toque: UTM (primeiro ou último), id de clique ou referrer de outro site. É o que
 * a qualidade do tracking mede, sem depender do toque escolhido na tela.
 */
export function hasTracking(lead: Pick<Lead, 'customData'>): boolean {
  const a = attributionOf(lead);
  if (a.utm_source || a.utm_medium || a.first_utm_source || a.first_utm_medium) return true;
  if (a.gclid || a.gbraid || a.wbraid || a.fbclid || a.first_click) return true;
  return fromReferrer(a.referrer) !== null || fromReferrer(a.first_referrer) !== null;
}

/** UTMs do toque escolhido (o primeiro, quando gravado; senão o último). */
function touchOf(a: Attribution, touch: Touch): { campaign: string; source: string; content: string } {
  if (touch === 'first' && hasFirstTouch(a)) return { campaign: a.first_utm_campaign ?? '', source: a.first_utm_source ?? '', content: a.first_utm_content ?? '' };
  return { campaign: a.utm_campaign ?? '', source: a.utm_source ?? '', content: a.utm_content ?? '' };
}

/** Campanha (utm_campaign) do toque escolhido, ou "" sem campanha. */
export function campaignOf(lead: Pick<Lead, 'customData'>, touch: Touch = 'first'): string {
  return touchOf(attributionOf(lead), touch).campaign;
}

/** utm_content do mesmo toque da campanha (lugar e peça do link orgânico), ou "". */
export function contentOf(lead: Pick<Lead, 'customData'>, touch: Touch = 'first'): string {
  return touchOf(attributionOf(lead), touch).content;
}

/**
 * Rótulo da campanha para contagens (Dashboard e gráficos): a campanha do toque; sem ela, a fonte da UTM do mesmo
 * toque ("Fonte: google"); sem nada, "Sem campanha". Antes o Dashboard lia a atribuição crua com outra regra
 * (último toque, senão o primeiro) e não batia com o Analytics.
 */
export function campaignLabelOf(lead: Pick<Lead, 'customData'>, touch: Touch = 'first'): string {
  const t = touchOf(attributionOf(lead), touch);
  return t.campaign || (t.source ? `Fonte: ${t.source}` : 'Sem campanha');
}

/** Página de entrada (só o caminho): landing_page do primeiro toque, ou a página do formulário. */
/**
 * Página de entrada como identidade: no site, só o caminho; num projeto conectado, com o domínio dele. Sem isso a "/" de
 * uma LP somava com a página inicial do site.
 */
export function landingKey(lead: Pick<Lead, 'origin' | 'customData'>): string {
  const path = landingOf(lead);
  if (!path || isSiteLead(lead)) return path;
  const a = attributionOf(lead);
  const host = hostOf(a.landing_page || a.page_url).replace(/^www\./, '');
  return host ? `${host}${path === '/' ? '' : path}` : path;
}

export function landingOf(lead: Pick<Lead, 'customData'>): string {
  const a = attributionOf(lead);
  const raw = a.landing_page || a.page_url || '';
  if (!raw) return '';
  try {
    const u = new URL(raw, 'https://kalidash.com.br');
    return u.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return '';
  }
}

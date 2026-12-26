// Mídia paga: uma linha por anúncio (o formato que a Marketing API entrega), somada por conta, campanha, conjunto ou
// anúncio, e os criativos reconhecidos entre contas. Dinheiro em centavos. Sem React (tests/paidMedia.test.ts).

import { addDays, todayBR } from '../../../shared/lib/day.ts';

export type Status = 'ACTIVE' | 'PAUSED';

export type Counts = {
  spend: number;
  impressions: number;
  clicks: number; // cliques no link
  pageViews: number;
  views3s: number; // reproduções de 3 s; 0 em imagem
  /** Impressões só dos vídeos (o divisor do Hook). Sai do formato em cada linha; as somas o carregam. */
  videoImpressions?: number;
  leads: number;
  qualified: number;
  sales: number;
  revenue: number;
};

export type AdRow = Counts & {
  /** Dia (AAAA-MM-DD) a que os números se referem; a leitura vem uma linha por anúncio e por dia. */
  date: string;
  accountId: string;
  accountName: string;
  campaignId: string;
  campaignName: string;
  campaignStatus: Status;
  /** Orçamento diário da campanha; ausente quando o orçamento é por conjunto. */
  campaignBudget?: number;
  adsetId: string;
  adsetName: string;
  adsetStatus: Status;
  adsetBudget?: number;
  adId: string;
  adName: string;
  adStatus: Status;
  /** O anúncio precisa de ação (reprovado, em análise, com problema); o status continua ACTIVE/PAUSED para os filtros. */
  adIssue?: string;
  /** ID do criativo no Meta. Muda quando o anúncio é recriado em outra conta. */
  creativeId: string;
  /** O que identifica o arquivo ou a publicação: hash da imagem, ID do vídeo ou ID do post. */
  assetKey?: string;
  format: 'video' | 'image' | 'carousel';
  /** Miniatura servida pela Meta; ausente nos exemplos. */
  thumbnailUrl?: string;
};

type CountKey = Exclude<keyof Counts, 'videoImpressions'>;
const KEYS: CountKey[] = ['spend', 'impressions', 'clicks', 'pageViews', 'views3s', 'leads', 'qualified', 'sales', 'revenue'];
const zero = (): Counts => ({ spend: 0, impressions: 0, clicks: 0, pageViews: 0, views3s: 0, leads: 0, qualified: 0, sales: 0, revenue: 0 });
const videoImpressions = (r: Counts & { format?: AdRow['format'] }): number => r.videoImpressions ?? (r.format === 'video' ? r.impressions : 0);
export function sum(rows: Counts[]): Counts {
  const t = zero();
  let video = 0;
  for (const r of rows) {
    for (const k of KEYS) t[k] += r[k];
    video += videoImpressions(r);
  }
  return { ...t, videoImpressions: video };
}

/** Linhas da Meta sem o CRM lido: leads, vendas e faturamento são desconhecidos (NaN, que a tela mostra como "—"), não zero. */
export const withoutCrm = (rows: Omit<AdRow, 'leads' | 'qualified' | 'sales' | 'revenue'>[]): AdRow[] =>
  rows.map((r) => ({ ...r, leads: NaN, qualified: NaN, sales: NaN, revenue: NaN }));

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export type MetricKind = 'money' | 'int' | 'pct' | 'times';
export type Metric = { id: string; label: string; kind: MetricKind; hint: string; value: (c: Counts) => number | null; on: boolean };

/** As métricas na ordem das colunas. `on` = aparece sem a pessoa escolher. */
const ALL_METRICS: Metric[] = [
  { id: 'spend', label: 'Gasto', kind: 'money', hint: 'Valor investido', value: (c) => c.spend, on: true },
  { id: 'sales', label: 'Vendas', kind: 'int', hint: 'Oportunidades ganhas no CRM', value: (c) => c.sales, on: true },
  { id: 'cpa', label: 'CPA', kind: 'money', hint: 'Gasto ÷ vendas', value: (c) => div(c.spend, c.sales), on: true },
  { id: 'revenue', label: 'Faturamento', kind: 'money', hint: 'Valor das oportunidades ganhas', value: (c) => c.revenue, on: true },
  { id: 'profit', label: 'Lucro', kind: 'money', hint: 'Faturamento menos gasto em mídia (sem impostos nem outros custos)', value: (c) => c.revenue - c.spend, on: true },
  { id: 'roas', label: 'ROAS', kind: 'times', hint: 'Faturamento ÷ gasto', value: (c) => div(c.revenue, c.spend), on: true },
  { id: 'margin', label: 'Margem', kind: 'pct', hint: 'Lucro ÷ faturamento', value: (c) => div(c.revenue - c.spend, c.revenue), on: false },
  { id: 'roi', label: 'ROI', kind: 'pct', hint: 'Lucro ÷ gasto', value: (c) => div(c.revenue - c.spend, c.spend), on: false },
  { id: 'leads', label: 'Leads', kind: 'int', hint: 'Leads no CRM', value: (c) => c.leads, on: true },
  { id: 'cpl', label: 'CPL', kind: 'money', hint: 'Gasto ÷ leads', value: (c) => div(c.spend, c.leads), on: true },
  { id: 'qualified', label: 'Qualificados', kind: 'int', hint: 'Leads qualificados', value: (c) => c.qualified, on: false },
  { id: 'cpql', label: 'Custo/qualificado', kind: 'money', hint: 'Gasto ÷ leads qualificados', value: (c) => div(c.spend, c.qualified), on: false },
  { id: 'impressions', label: 'Impressões', kind: 'int', hint: 'Vezes em que o anúncio apareceu', value: (c) => c.impressions, on: false },
  { id: 'cpm', label: 'CPM', kind: 'money', hint: 'Gasto a cada mil impressões', value: (c) => div(c.spend * 1000, c.impressions), on: true },
  { id: 'clicks', label: 'Cliques', kind: 'int', hint: 'Cliques no link', value: (c) => c.clicks, on: false },
  { id: 'cpc', label: 'CPC', kind: 'money', hint: 'Gasto ÷ cliques', value: (c) => div(c.spend, c.clicks), on: true },
  { id: 'ctr', label: 'CTR', kind: 'pct', hint: 'Cliques ÷ impressões', value: (c) => div(c.clicks, c.impressions), on: true },
  { id: 'pageViews', label: 'Vis. de página', kind: 'int', hint: 'Páginas carregadas depois do clique', value: (c) => c.pageViews, on: false },
  { id: 'cpv', label: 'CPV', kind: 'money', hint: 'Gasto ÷ visualizações de página', value: (c) => div(c.spend, c.pageViews), on: false },
  { id: 'connect', label: 'Conexão', kind: 'pct', hint: 'Visualizações de página ÷ cliques', value: (c) => div(c.pageViews, c.clicks), on: false },
  { id: 'pageConv', label: 'Conv. da página', kind: 'pct', hint: 'Leads ÷ visualizações de página', value: (c) => div(c.leads, c.pageViews), on: false },
  { id: 'hook', label: 'Hook (3 s)', kind: 'pct', hint: 'Reproduções de 3 segundos ÷ impressões dos vídeos', value: (c) => (c.views3s > 0 ? div(c.views3s, videoImpressions(c)) : null), on: false },
];

/** Número desconhecido (CRM não lido) vira null em toda métrica que depende dele. */
export const METRICS: Metric[] = ALL_METRICS.map((m) => ({ ...m, value: (c) => { const v = m.value(c); return v === null || Number.isNaN(v) ? null : v; } }));

/** Junta os dias de cada anúncio numa linha só. */
export function mergeAds(rows: AdRow[]): AdRow[] {
  const map = new Map<string, AdRow>();
  for (const r of rows) {
    const cur = map.get(r.adId);
    if (!cur) map.set(r.adId, { ...r });
    else for (const k of KEYS) cur[k] += r[k];
  }
  return [...map.values()];
}

export type Period = 'today' | 'yesterday' | '7d' | '14d' | '30d' | '90d';
export const PAID_PERIODS: { id: Period; label: string }[] = [
  { id: 'today', label: 'Hoje' }, { id: 'yesterday', label: 'Ontem' }, { id: '7d', label: 'Últimos 7 dias' }, { id: '14d', label: 'Últimos 14 dias' }, { id: '30d', label: 'Últimos 30 dias' }, { id: '90d', label: 'Últimos 90 dias' },
];

/** Primeiro e último dia (inclusive) do período, no dia do Brasil; "últimos N dias" inclui hoje. */
export function periodDays(period: Period, now = new Date()): { from: string; to: string } {
  const today = todayBR(now);
  const back = (n: number) => addDays(today, -n);
  if (period === 'today') return { from: back(0), to: back(0) };
  if (period === 'yesterday') return { from: back(1), to: back(1) };
  return { from: back(Number.parseInt(period, 10) - 1), to: back(0) };
}

export const inPeriod = (rows: AdRow[], period: Period, now = new Date()): AdRow[] => {
  const { from, to } = periodDays(period, now);
  return rows.filter((r) => r.date >= from && r.date <= to);
};

/** Célula de CSV: aspas dobradas, e nada que a planilha leia como fórmula (os nomes vêm de fora). */
export function csvCell(value: string): string {
  const formula = /^[=+@\t\r-]/.test(value) && !/^-?\d/.test(value);
  return `"${(formula ? `'${value}` : value).replace(/"/g, '""')}"`;
}

export type Level = 'account' | 'campaign' | 'adset' | 'ad';
export const LEVELS: { id: Level; label: string }[] = [
  { id: 'account', label: 'Contas' }, { id: 'campaign', label: 'Campanhas' }, { id: 'adset', label: 'Conjuntos' }, { id: 'ad', label: 'Anúncios' },
];

export type LevelRow = Counts & { id: string; name: string; context: string; status?: Status; budget?: number; /** false: a Meta não devolveu a estrutura (anúncio apagado). */ known: boolean };

export function byLevel(rows: AdRow[], level: Level): LevelRow[] {
  const map = new Map<string, { first: AdRow; list: AdRow[] }>();
  for (const r of rows) {
    const id = level === 'account' ? r.accountId : level === 'campaign' ? r.campaignId : level === 'adset' ? r.adsetId : r.adId;
    const g = map.get(id) ?? { first: r, list: [] };
    // Anúncio apagado (ou cuja estrutura não veio) chega como pausado e sem orçamento: não fala pela campanha.
    if (!g.first.creativeId && r.creativeId) g.first = r;
    g.list.push(r);
    map.set(id, g);
  }
  return [...map].map(([id, { first, list }]) => ({
    ...sum(list),
    id,
    name: level === 'account' ? first.accountName : level === 'campaign' ? first.campaignName : level === 'adset' ? first.adsetName : first.adName,
    context: level === 'account' ? first.accountId : level === 'campaign' ? first.accountName : level === 'adset' ? first.campaignName : first.adsetName,
    status: !first.creativeId ? undefined : level === 'campaign' ? first.campaignStatus : level === 'adset' ? first.adsetStatus : level === 'ad' ? first.adStatus : undefined,
    known: !!first.creativeId,
    budget: level === 'campaign' ? first.campaignBudget : level === 'adset' ? first.adsetBudget : undefined,
  }));
}

/** Uma conta de anúncio como a API a lista (GET /api/analytics/ads > accounts). error: a leitura dela falhou. */
export type AdAccountInfo = { id: string; name: string; currency?: string; error?: string };

/** Uma linha da visão geral das contas: os números do período e o que se sabe da conta. */
export type AccountOverviewRow = Counts & AdAccountInfo;

/**
 * Visão geral das contas do Pago: cada conta lida, com a mesma soma de byLevel(rows, 'account'). Conta sem entrega no
 * período entra zerada (some da tabela de campanhas, mas não daqui), e a que falhou entra com o erro, no fim. Linhas de
 * uma conta fora da lista (os exemplos) também entram. Por gasto, maior primeiro.
 */
export function accountOverview(rows: AdRow[], accounts: AdAccountInfo[]): AccountOverviewRow[] {
  const numbers = new Map(byLevel(rows, 'account').map((r) => [r.id, r]));
  const known = new Set(accounts.map((a) => a.id));
  const list: AccountOverviewRow[] = accounts.map((a) => ({ ...sum(numbers.has(a.id) ? [numbers.get(a.id)!] : []), ...a }));
  for (const [id, r] of numbers) if (!known.has(id)) list.push({ ...sum([r]), id, name: r.name });
  return list.sort((a, b) => Number(!!a.error) - Number(!!b.error) || b.spend - a.spend || a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Como as peças de um grupo foram reconhecidas como a mesma:
 * "id" = um só ID de criativo; "arquivo" = IDs diferentes com o mesmo arquivo ou post; "nome" = só o nome bate.
 */
export type Match = 'id' | 'arquivo' | 'nome';

export type CreativeGroup = Counts & {
  key: string; name: string; format: AdRow['format']; match: Match;
  creativeIds: string[]; accounts: string[]; ads: AdRow[];
};

export const creativeName = (name: string) =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s*[-–]?\s*(c[oó]pia|copy)(\s*\d+)?$/i, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Agrupa anúncios do mesmo criativo, inclusive entre contas: pelo ID do criativo, pelo arquivo (ou post) e, por
 * último, pelo nome com o mesmo formato (vídeo reenviado ganha outro ID). O grupo guarda o vínculo mais fraco usado.
 */
export function creativeGroups(daily: AdRow[]): CreativeGroup[] {
  const rows = mergeAds(daily);
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (keyOf: (r: AdRow) => string) => {
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const k = keyOf(r);
      if (!k) return;
      const j = seen.get(k);
      if (j === undefined) seen.set(k, i);
      else parent[find(i)] = find(j);
    });
  };
  join((r) => r.creativeId);
  join((r) => r.assetKey ?? '');
  const strong = rows.map((_, i) => find(i));
  join((r) => (creativeName(r.adName) ? `${r.format}|${creativeName(r.adName)}` : ''));

  const groups = new Map<number, number[]>();
  rows.forEach((_, i) => { const root = find(i); groups.set(root, [...(groups.get(root) ?? []), i]); });
  return [...groups.values()].map((idx) => {
    const ads = idx.map((i) => rows[i]);
    const creativeIds = [...new Set(ads.map((a) => a.creativeId).filter(Boolean))];
    const match: Match = new Set(idx.map((i) => strong[i])).size > 1 ? 'nome' : creativeIds.length > 1 ? 'arquivo' : creativeIds.length ? 'id' : 'nome';
    const top = [...ads].sort((a, b) => b.spend - a.spend)[0];
    return { ...sum(ads), key: (creativeIds.length ? creativeIds : ads.map((a) => `ad:${a.adId}`)).slice().sort().join('+'), name: top.adName, format: top.format, match, creativeIds, accounts: [...new Set(ads.map((a) => a.accountName))], ads };
  });
}

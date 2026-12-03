import type { ChangeEntry, Lead, Pipeline, TaskItem } from '../../../shared/domain.ts';
import type { Opportunity } from '../../../shared/types.ts';
import { KIND_LABEL } from './commercialMetrics.ts';
import { periodStart, stageInfo, toCents } from './salesMetrics.ts';
import type { Period } from './salesMetrics.ts';
import { shortSource } from '../../crm/lib/sourceName.ts';
import { campaignLabelOf, campaignOf, channelOf } from '../../analytics/lib/channels.ts';
import { campaignKey, campaignSpellings } from '../../../shared/lib/utm.ts';
import { resolveStage } from '../../workflow/lib/stages.ts';
import { funnelRows, pickFunnelPipeline } from './funnelData.ts';
import { MEASURE_BY_ID, VISUAL_BY_ID } from './chartSpec.ts';
import type { ChartConfig, DimId, MeasureId, Unit } from './chartSpec.ts';

// Motor dos gráficos configuráveis: recebe a configuração (lib/chartSpec.ts) e os dados do CRM e devolve o
// resultado no formato que o visual pede. Puro e testado em tests/chartData.test.ts. Valores em reais (dinheiro)
// ou unidades (contagem); as somas são feitas em centavos para não acumular erro de ponto flutuante.

export type ChartCtx = { opps: Opportunity[]; pipelines: Pipeline[]; leads: Lead[]; tasks: TaskItem[]; history: ChangeEntry[]; period: Period; now?: Date; /** Funil escolhido no widget de funil (senão o primeiro ativo). */ funnelPipelineId?: string };

export type SeriesPoint = { label: string; value: number; prev?: number };
export type SeriesResult = { kind: 'series'; unit: Unit; points: SeriesPoint[]; hasPrev: boolean; total: number };
export type StackedResult = { kind: 'stacked'; unit: Unit; groups: string[]; points: ({ label: string } & Record<string, number | string>)[] };
export type Row = { label: string; value: number };
export type RowsResult = { kind: 'rows'; unit: Unit; rows: Row[]; total: number };
export type StageRow = { label: string; value: number; color: string };
export type StagesResult = { kind: 'stages'; unit: Unit; rows: StageRow[] };
export type TreeNode = { name: string; value: number; children: { name: string; value: number }[] };
export type TreeResult = { kind: 'tree'; unit: Unit; nodes: TreeNode[]; total: number };
/** Dia da semana (segunda = 0) por hora (0 a 23). */
export type MatrixResult = { kind: 'matrix'; unit: Unit; cells: number[][]; max: number; total: number };
export type ScatterPoint = { x: number; y: number; label: string };
export type PointsResult = { kind: 'points'; unit: Unit; points: ScatterPoint[] };
export type BoxRow = { label: string; n: number; min: number; q1: number; median: number; q3: number; max: number };
export type BoxResult = { kind: 'box'; unit: Unit; rows: BoxRow[] };
export type GoalResult = { kind: 'goal'; unit: Unit; value: number; goal: number; rate: number };
/** Várias medidas lado a lado: no tempo (um ponto por dia ou semana) ou por grupo (um ponto por responsável, funil…). */
export type MultiSeries = { key: MeasureId; label: string; unit: Unit };
export type MultiResult = { kind: 'multi'; by: 'time' | 'category'; series: MultiSeries[]; points: ({ label: string } & Record<string, number | string>)[] };
export type ChartResult = MultiResult | SeriesResult | StackedResult | RowsResult | StagesResult | TreeResult | MatrixResult | PointsResult | BoxResult | GoalResult;

const DAY = 86_400_000;
export const OTHERS = 'Outros';

/** Um registro já traduzido: quando aconteceu (ms ou null), quanto vale (centavos ou 1) e os cortes. */
type Rec = { at: number | null; v: number; d: Partial<Record<DimId, string | null>> };

const ts = (iso: string | null | undefined) => {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(at) ? null : at;
};

function oppRecs(c: ChartCtx, keep: (kind: string | undefined) => boolean, date: (o: Opportunity) => number | null, money: boolean): Rec[] {
  const out: Rec[] = [];
  for (const o of c.opps) {
    if (o.isLead) continue;
    const kind = stageInfo(o.stage, c.pipelines)?.kind;
    if (!keep(kind)) continue;
    const r = resolveStage(o, c.pipelines);
    out.push({
      at: date(o),
      v: money ? toCents(o.value) : 1,
      d: {
        owner: o.ownerName?.trim() || 'Sem responsável',
        pipeline: r.pipeline?.name ?? o.pipeline ?? 'Sem funil',
        stage: r.stage?.name ?? 'Sem etapa',
        reason: o.lostReason?.trim() || 'Sem motivo',
      },
    });
  }
  return out;
}

const STATUS_LABEL = { ACTIVE: 'Ativo', QUALIFIED: 'Qualificado', DISCARDED: 'Descartado' } as const;
const TASK_SOURCE = { manual: 'Manual', passo: 'Passo do ciclo', requisito: 'Requisito' } as const;

function records(id: MeasureId, c: ChartCtx): Rec[] {
  switch (id) {
    case 'won-value': return oppRecs(c, (k) => k === 'WON', (o) => ts(o.wonAt), true);
    case 'won-count': return oppRecs(c, (k) => k === 'WON', (o) => ts(o.wonAt), false);
    case 'opp-created': return oppRecs(c, (k) => k !== undefined && k !== 'LEAD', (o) => ts(o.created_at), false);
    case 'open-value': return oppRecs(c, (k) => k === 'OPEN', () => null, true);
    case 'lost-value': return oppRecs(c, (k) => k === 'LOST', () => null, true);
    case 'lost-count': return oppRecs(c, (k) => k === 'LOST', () => null, false);
    case 'leads-created': {
      // Campanha e canal pela regra do Analytics (primeiro toque); grafias da mesma campanha viram um valor só.
      const leads = c.leads.filter((l) => !l.archivedAt);
      const spelled = campaignSpellings(leads.map((l) => campaignOf(l)));
      return leads.map((l) => {
        const c = campaignOf(l);
        return {
          at: ts(l.createdAt), v: 1,
          d: {
            source: l.sourceName ? shortSource(l.sourceName) : 'Sem fonte',
            channel: channelOf(l).label,
            campaign: c ? spelled.get(campaignKey(c)) ?? c : campaignLabelOf(l),
            status: STATUS_LABEL[l.status] ?? l.status,
            reason: l.status === 'DISCARDED' ? l.discardReason?.trim() || 'Sem motivo' : null,
          },
        };
      });
    }
    case 'tasks-open':
    case 'tasks-done': {
      const done = id === 'tasks-done';
      return c.tasks.filter((t) => t.done === done).map((t) => ({
        at: done ? ts(t.doneAt) : null, v: 1,
        d: { assignee: t.assignee?.trim() || 'Sem responsável', tag: t.tag?.trim() || 'Sem tag', source: TASK_SOURCE[t.source] ?? t.source },
      }));
    }
    case 'actions':
      return c.history.map((h) => ({ at: ts(h.at), v: 1, d: { actor: h.actor || 'Sistema', action: KIND_LABEL[h.kind] ?? h.kind } }));
    case 'stage-count':
    case 'stage-value':
    case 'deal-scatter':
    case 'close-days': return []; // têm caminho próprio (stagesResult, dealRecs)
  }
}

const toUnit = (n: number, unit: Unit) => (unit === 'money' ? n / 100 : n);

// ---- Baldes de tempo -------------------------------------------------------------------------------------------

/** Início de cada balde (dia ou semana de segunda), do mais antigo ao mais novo, terminando no atual. */
export function bucketStarts(now: Date, granularity: 'day' | 'week', count: number): number[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const anchor = granularity === 'day' ? today : new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
  const step = granularity === 'day' ? 1 : 7;
  const out: number[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - i * step).getTime());
  return out;
}

const bucketIndex = (starts: number[], at: number, now: number) => {
  if (at > now) return -1;
  for (let i = starts.length - 1; i >= 0; i--) if (at >= starts[i]) return i;
  return -1;
};

const label = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Quantos baldes cada granularidade mostra. */
export const BUCKETS = { day: 30, week: 12 } as const;

/** Junta o resto em "Outros" mantendo os `top` maiores. */
export function topWithOthers<T extends { label: string; value: number }>(rows: T[], top: number): { label: string; value: number }[] {
  const sorted = [...rows].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  if (sorted.length <= top) return sorted.map((r) => ({ label: r.label, value: r.value }));
  const rest = sorted.slice(top).reduce((n, r) => n + r.value, 0);
  return [...sorted.slice(0, top).map((r) => ({ label: r.label, value: r.value })), { label: OTHERS, value: rest }];
}

// ---- Resultado -------------------------------------------------------------------------------------------------

export function runChart(cfg: ChartConfig, c: ChartCtx): ChartResult {
  const meta = MEASURE_BY_ID.get(cfg.measure)!;
  const shape = VISUAL_BY_ID.get(cfg.visual)!.shape;
  const now = c.now ?? new Date();
  const nowMs = now.getTime();
  const unit = meta.unit;

  if (shape === 'stages') return stagesResult(cfg.measure, c, unit);
  if (shape === 'points') return pointsResult(c);
  if (shape === 'distribution') return boxResult(cfg.dimension!, c);

  if (cfg.extras?.length && (shape === 'series' || shape === 'ranking')) return multiResult(cfg, c, shape === 'series' ? 'time' : 'category', now);

  const recs = records(cfg.measure, c);

  if (shape === 'series') {
    const n = BUCKETS[cfg.granularity];
    const starts = bucketStarts(now, cfg.granularity, n * 2);
    const sums = new Array<number>(starts.length).fill(0);
    for (const r of recs) {
      if (r.at === null) continue;
      const i = bucketIndex(starts, r.at, nowMs);
      if (i >= 0) sums[i] += r.v;
    }
    const points: SeriesPoint[] = starts.slice(n).map((s, i) => ({ label: label(s), value: toUnit(sums[n + i], unit), ...(cfg.compare ? { prev: toUnit(sums[i], unit) } : {}) }));
    return { kind: 'series', unit, points, hasPrev: cfg.compare, total: points.reduce((a, p) => a + p.value, 0) };
  }

  if (shape === 'stacked') {
    const dim = cfg.stackBy!;
    const n = BUCKETS[cfg.granularity];
    const starts = bucketStarts(now, cfg.granularity, n);
    const byGroup = new Map<string, number[]>();
    for (const r of recs) {
      const g = r.d[dim];
      if (r.at === null || g == null) continue;
      const i = bucketIndex(starts, r.at, nowMs);
      if (i < 0) continue;
      const arr = byGroup.get(g) ?? new Array<number>(n).fill(0);
      arr[i] += r.v;
      byGroup.set(g, arr);
    }
    const ranked = [...byGroup.entries()].map(([g, arr]) => ({ g, arr, total: arr.reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total || a.g.localeCompare(b.g));
    const keep = ranked.slice(0, cfg.topN);
    const rest = ranked.slice(cfg.topN);
    const groups = keep.map((k) => k.g);
    if (rest.length) groups.push(OTHERS);
    const points = starts.map((s, i) => {
      const p: { label: string } & Record<string, number | string> = { label: label(s) };
      for (const k of keep) p[k.g] = toUnit(k.arr[i], unit);
      if (rest.length) p[OTHERS] = toUnit(rest.reduce((a, k) => a + k.arr[i], 0), unit);
      return p;
    });
    return { kind: 'stacked', unit, groups, points };
  }

  if (shape === 'matrix' || shape === 'goal') {
    const from = periodStart(c.period, now);
    const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    let total = 0;
    for (const r of recs) {
      if (r.at === null || r.at > nowMs || (from !== null && r.at < from)) continue;
      const d = new Date(r.at);
      grid[(d.getDay() + 6) % 7][d.getHours()] += r.v;
      total += r.v;
    }
    if (shape === 'goal') {
      const value = toUnit(total, unit);
      const goal = cfg.goal ?? 1;
      return { kind: 'goal', unit, value, goal, rate: goal > 0 ? value / goal : 0 };
    }
    const cells = grid.map((row) => row.map((v) => toUnit(v, unit)));
    return { kind: 'matrix', unit, cells, max: Math.max(0, ...cells.flat()), total: toUnit(total, unit) };
  }

  if (shape === 'hierarchy') {
    const d1 = cfg.dimension!;
    const d2 = cfg.dimension2!;
    const from = meta.hasDate ? periodStart(c.period, now) : null;
    const tree = new Map<string, Map<string, number>>();
    for (const r of recs) {
      const a = r.d[d1];
      const b = r.d[d2];
      if (a == null || b == null) continue;
      if (from !== null && (r.at === null || r.at < from || r.at > nowMs)) continue;
      const inner = tree.get(a) ?? new Map<string, number>();
      inner.set(b, (inner.get(b) ?? 0) + r.v);
      tree.set(a, inner);
    }
    const parents = topWithOthers([...tree.entries()].map(([label, inner]) => ({ label, value: [...inner.values()].reduce((x, y) => x + y, 0) })), cfg.topN);
    const nodes: TreeNode[] = parents.map((p) => {
      const inner = p.label === OTHERS
        ? new Map<string, number>([[OTHERS, p.value]])
        : tree.get(p.label) ?? new Map<string, number>();
      const kids = topWithOthers([...inner.entries()].map(([label, v]) => ({ label, value: v })), 5);
      return { name: p.label, value: toUnit(p.value, unit), children: kids.map((k) => ({ name: k.label, value: toUnit(k.value, unit) })) };
    });
    return { kind: 'tree', unit, nodes, total: nodes.reduce((n, x) => n + x.value, 0) };
  }

  // parts / ranking: um corte, no período da Dashboard quando a medida tem data
  const dim = cfg.dimension!;
  const from = meta.hasDate ? periodStart(c.period, now) : null;
  const sums = new Map<string, number>();
  for (const r of recs) {
    const g = r.d[dim];
    if (g == null) continue;
    if (from !== null && (r.at === null || r.at < from || r.at > nowMs)) continue;
    sums.set(g, (sums.get(g) ?? 0) + r.v);
  }
  const rows = topWithOthers([...sums.entries()].map(([label, v]) => ({ label, value: toUnit(v, unit) })), cfg.topN);
  return { kind: 'rows', unit, rows, total: rows.reduce((a, r) => a + r.value, 0) };
}

/** Comparação de medidas: cada uma vira uma série, sobre os mesmos baldes de tempo ou os mesmos grupos. */
function multiResult(cfg: ChartConfig, c: ChartCtx, by: 'time' | 'category', now: Date): MultiResult {
  const nowMs = now.getTime();
  const metas = [cfg.measure, ...(cfg.extras ?? [])].map((id) => MEASURE_BY_ID.get(id)!);
  const series: MultiSeries[] = metas.map((m) => ({ key: m.id, label: m.label, unit: m.unit }));
  if (by === 'time') {
    const starts = bucketStarts(now, cfg.granularity, BUCKETS[cfg.granularity]);
    const points = starts.map((s) => ({ label: label(s) }) as MultiResult['points'][number]);
    for (const m of metas) {
      const sums = new Array<number>(starts.length).fill(0);
      for (const r of records(m.id, c)) {
        if (r.at === null) continue;
        const i = bucketIndex(starts, r.at, nowMs);
        if (i >= 0) sums[i] += r.v;
      }
      sums.forEach((v, i) => { points[i][m.id] = toUnit(v, m.unit); });
    }
    return { kind: 'multi', by, series, points };
  }
  const dim = cfg.dimension!;
  const sums = new Map<string, Record<string, number>>();
  for (const m of metas) {
    const from = m.hasDate ? periodStart(c.period, now) : null;
    for (const r of records(m.id, c)) {
      const g = r.d[dim];
      if (g == null) continue;
      if (from !== null && (r.at === null || r.at < from || r.at > nowMs)) continue;
      const row = sums.get(g) ?? {};
      row[m.id] = (row[m.id] ?? 0) + r.v;
      sums.set(g, row);
    }
  }
  // Quem entra é decidido pela medida principal; empate, pelas outras em ordem. O resto vira "Outros".
  const rank = (row: Record<string, number>) => metas.map((m) => row[m.id] ?? 0);
  const ranked = [...sums.entries()].sort((a, b) => {
    const [x, y] = [rank(a[1]), rank(b[1])];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return a[0].localeCompare(b[0]);
  });
  const toPoint = (name: string, row: Record<string, number>) => {
    const p: MultiResult['points'][number] = { label: name };
    for (const m of metas) p[m.id] = toUnit(row[m.id] ?? 0, m.unit);
    return p;
  };
  const points = ranked.slice(0, cfg.topN).map(([name, row]) => toPoint(name, row));
  const rest = ranked.slice(cfg.topN);
  if (rest.length) {
    const others: Record<string, number> = {};
    for (const [, row] of rest) for (const m of metas) others[m.id] = (others[m.id] ?? 0) + (row[m.id] ?? 0);
    points.push(toPoint(OTHERS, others));
  }
  return { kind: 'multi', by, series, points };
}

function stagesResult(id: MeasureId, c: ChartCtx, unit: Unit): StagesResult {
  const rows = funnelRows(pickFunnelPipeline(c.pipelines, c.funnelPipelineId), c.opps, c.leads, c.pipelines);
  const money = id === 'stage-value';
  return { kind: 'stages', unit, rows: rows.map((r) => ({ label: r.label, value: toUnit(money ? r.cents : r.count, unit), color: r.color })) };
}

/** Resultado sem nada para mostrar (tudo zero ou vazio): o visual mostra o estado vazio em vez de um gráfico em branco. */
export function isEmptyResult(r: ChartResult): boolean {
  switch (r.kind) {
    case 'multi': return r.points.every((p) => r.series.every((s) => !p[s.key]));
    case 'series': return r.points.every((p) => !p.value && !p.prev);
    case 'stacked': return r.groups.length === 0;
    case 'rows': return r.rows.length === 0 || r.total === 0;
    case 'stages': return r.rows.every((x) => !x.value);
    case 'tree': return r.nodes.length === 0 || r.total === 0;
    case 'matrix': return r.total === 0;
    case 'points': return r.points.length === 0;
    case 'box': return r.rows.length === 0;
    case 'goal': return false; // a meta sempre mostra o quanto falta, mesmo em 0%
  }
}

// ---- Vendas ganhas com as duas datas (dispersão e box plot) -----------------------------------------------------

type Deal = { days: number; cents: number; title: string; owner: string; pipeline: string };

/** Ganhas com data de criação e de ganho válidas: dias até fechar, valor e cortes. */
function deals(c: ChartCtx): Deal[] {
  const out: Deal[] = [];
  for (const o of c.opps) {
    if (o.isLead || stageInfo(o.stage, c.pipelines)?.kind !== 'WON') continue;
    const won = ts(o.wonAt);
    const born = ts(o.created_at);
    if (won === null || born === null || won < born) continue;
    const r = resolveStage(o, c.pipelines);
    out.push({ days: (won - born) / DAY, cents: toCents(o.value), title: o.title, owner: o.ownerName?.trim() || 'Sem responsável', pipeline: r.pipeline?.name ?? o.pipeline ?? 'Sem funil' });
  }
  return out;
}

function pointsResult(c: ChartCtx): PointsResult {
  return { kind: 'points', unit: 'money', points: deals(c).map((d) => ({ x: Math.round(d.days * 10) / 10, y: d.cents / 100, label: d.title })) };
}

/** Quantil por interpolação linear (p entre 0 e 1) de uma lista já ordenada. */
export function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function boxResult(dim: DimId, c: ChartCtx): BoxResult {
  const groups = new Map<string, number[]>();
  for (const d of deals(c)) {
    const key = dim === 'pipeline' ? d.pipeline : d.owner;
    groups.set(key, [...(groups.get(key) ?? []), d.days]);
  }
  const rows: BoxRow[] = [...groups.entries()].map(([label, xs]) => {
    const s = [...xs].sort((a, b) => a - b);
    return { label, n: s.length, min: s[0], q1: quantile(s, 0.25), median: quantile(s, 0.5), q3: quantile(s, 0.75), max: s[s.length - 1] };
  });
  return { kind: 'box', unit: 'days', rows: rows.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, 8) };
}

// Microsoft Clarity no Analytics. A API grava uma foto por dia da exportação do Clarity (apps/api/clarity.go): o
// total do projeto e a quebra por página (URL) e por canal, cada uma com a resposta do Clarity como veio. Aqui vira
// números de comportamento (rolagem, tempo ativo, cliques de raiva e mortos, voltas rápidas, erros) e as páginas com
// mais atrito. A resposta do Clarity muda de forma entre métricas e traz números como texto: a leitura é tolerante.

export type ClarityMetric = { metricName: string; information?: Record<string, unknown>[] };
export type ClarityDay = { day: string; dimension: '' | 'URL' | 'Channel' | string; fetchedAt: string; data: ClarityMetric[] };
export type ClarityReport =
  | { configured: false }
  | { configured: true; from: string; to: string; days: ClarityDay[]; sync?: { at?: string; error?: string } };

export type ClarityTotals = {
  days: number;
  sessions: number;
  botSessions: number;
  users: number;
  pagesPerSession: number | null;
  /** rolagem média da página, 0 a 100 */
  scrollDepth: number | null;
  /** segundos por sessão */
  activeSecs: number | null;
  totalSecs: number | null;
  /** fatia das sessões (0 a 1) com cada problema */
  rage: number | null;
  dead: number | null;
  quickback: number | null;
  excessiveScroll: number | null;
  scriptErrors: number | null;
  errorClicks: number | null;
};
export type ClarityPage = { url: string; sessions: number; rage: number | null; dead: number | null; quickback: number | null; scrollDepth: number | null };
export type ClarityRow = { label: string; sessions: number };
export type ClaritySummary = { totals: ClarityTotals; pages: ClarityPage[]; channels: ClarityRow[]; devices: ClarityRow[]; popular: ClarityRow[]; referrers: ClarityRow[]; firstDay: string | null; lastDay: string | null };

const key = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

/** Número do Clarity: vem como número ou texto ("9554", "12.5%"). */
export const num = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') { const n = Number(v.replace('%', '').replace(',', '.').trim()); return Number.isFinite(n) ? n : 0; }
  return 0;
};
const has = (o: Record<string, unknown>, ...ks: string[]) => ks.find((k) => o[k] !== undefined && o[k] !== null && o[k] !== '');
const field = (o: Record<string, unknown>, ...ks: string[]) => { const k = has(o, ...ks); return k ? num(o[k]) : null; };
/** Fatia 0..1 de um percentual que o Clarity manda como 0..100 (sessionsWithMetricPercentage: 3.2 = 3,2%). */
const share = (v: number | null) => (v === null ? null : v / 100);

/** Valor da dimensão numa linha (URL, Channel...), achado sem ligar para maiúsculas. */
function dimValue(o: Record<string, unknown>, dim: string): string {
  const want = key(dim);
  for (const [k, v] of Object.entries(o)) if (key(k) === want && typeof v === 'string') return v;
  return '';
}

/** Rótulo e contagem de uma linha das listas do total (páginas populares, aparelhos, origens). */
function labeled(o: Record<string, unknown>): ClarityRow | null {
  const lk = has(o, 'url', 'Url', 'URL', 'name', 'Name', 'title', 'Title', 'value') ?? Object.keys(o).find((k) => typeof o[k] === 'string' && Number.isNaN(Number(o[k])));
  if (!lk) return null;
  const ck = has(o, 'sessionsCount', 'visitsCount', 'totalSessionCount', 'count', 'sessions', 'pageViews', 'pagesViews');
  return { label: String(o[lk]), sessions: ck ? num(o[ck]) : 0 };
}

const metricRows = (data: ClarityMetric[], ...names: string[]) => {
  const want = names.map(key);
  return data.find((m) => want.includes(key(m.metricName ?? '')))?.information ?? [];
};

/** Junta os mesmos rótulos somando as sessões, do maior para o menor. */
function mergeRows(rows: ClarityRow[]): ClarityRow[] {
  const m = new Map<string, number>();
  for (const r of rows) if (r.label) m.set(r.label, (m.get(r.label) ?? 0) + r.sessions);
  return [...m].map(([label, sessions]) => ({ label, sessions })).sort((a, b) => b.sessions - a.sessions);
}

/** Média ponderada pelas sessões de cada dia (o Clarity dá uma média por dia). */
class Weighted {
  private sum = 0;
  private w = 0;
  add(v: number | null, weight: number) { if (v === null || !weight) return; this.sum += v * weight; this.w += weight; }
  get value() { return this.w ? this.sum / this.w : null; }
}

/** Os números de um dia sem quebra. */
export function dayTotals(data: ClarityMetric[]) {
  const t = metricRows(data, 'Traffic')[0] ?? {};
  const first = (...names: string[]) => metricRows(data, ...names)[0] ?? {};
  const pct = (...names: string[]) => share(field(first(...names), 'sessionsWithMetricPercentage', 'percentage', 'sessionsPercentage'));
  const eng = first('EngagementTime');
  return {
    sessions: field(t, 'totalSessionCount', 'sessionsCount') ?? 0,
    botSessions: field(t, 'totalBotSessionCount') ?? 0,
    users: field(t, 'distantUserCount', 'distinctUserCount', 'userCount') ?? 0,
    pagesPerSession: field(t, 'PagesPerSessionPercentage', 'pagesPerSession'),
    scrollDepth: field(first('ScrollDepth'), 'averageScrollDepth', 'scrollDepth'),
    activeSecs: field(eng, 'activeTime', 'averageActiveTime'),
    totalSecs: field(eng, 'totalTime', 'averageTotalTime'),
    rage: pct('RageClickCount'),
    dead: pct('DeadClickCount'),
    quickback: pct('QuickbackClick'),
    excessiveScroll: pct('ExcessiveScroll'),
    scriptErrors: pct('ScriptErrorCount'),
    errorClicks: pct('ErrorClickCount'),
  };
}

/** Uma foto quebrada por URL vira uma linha por página. */
export function dayPages(data: ClarityMetric[]): ClarityPage[] {
  const pages = new Map<string, ClarityPage>();
  const get = (url: string) => {
    let p = pages.get(url);
    if (!p) { p = { url, sessions: 0, rage: null, dead: null, quickback: null, scrollDepth: null }; pages.set(url, p); }
    return p;
  };
  for (const o of metricRows(data, 'Traffic')) { const u = dimValue(o, 'URL'); if (u) get(u).sessions += num(o.totalSessionCount ?? o.sessionsCount); }
  const pct = (name: string, prop: 'rage' | 'dead' | 'quickback') => {
    for (const o of metricRows(data, name)) { const u = dimValue(o, 'URL'); if (u) get(u)[prop] = share(field(o, 'sessionsWithMetricPercentage', 'percentage')); }
  };
  pct('RageClickCount', 'rage');
  pct('DeadClickCount', 'dead');
  pct('QuickbackClick', 'quickback');
  for (const o of metricRows(data, 'ScrollDepth')) { const u = dimValue(o, 'URL'); if (u) get(u).scrollDepth = field(o, 'averageScrollDepth', 'scrollDepth'); }
  return [...pages.values()];
}

/** Caminho legível de uma URL completa do Clarity (sem domínio nem parâmetros). */
export function pathOf(url: string): string {
  try { const u = new URL(url); return (u.pathname || '/') + (u.hash && u.hash !== '#' ? u.hash : ''); } catch { return url; }
}

export function summarizeClarity(days: ClarityDay[]): ClaritySummary {
  const totalDays = days.filter((d) => !d.dimension);
  const w = {
    pages: new Weighted(), scroll: new Weighted(), active: new Weighted(), total: new Weighted(),
    rage: new Weighted(), dead: new Weighted(), quickback: new Weighted(), excessive: new Weighted(), script: new Weighted(), errorClicks: new Weighted(),
  };
  let sessions = 0, bots = 0, users = 0;
  const devices: ClarityRow[] = [], popular: ClarityRow[] = [], referrers: ClarityRow[] = [];
  for (const d of totalDays) {
    const t = dayTotals(d.data);
    sessions += t.sessions; bots += t.botSessions; users += t.users;
    w.pages.add(t.pagesPerSession, t.sessions); w.scroll.add(t.scrollDepth, t.sessions);
    w.active.add(t.activeSecs, t.sessions); w.total.add(t.totalSecs, t.sessions);
    w.rage.add(t.rage, t.sessions); w.dead.add(t.dead, t.sessions); w.quickback.add(t.quickback, t.sessions);
    w.excessive.add(t.excessiveScroll, t.sessions); w.script.add(t.scriptErrors, t.sessions); w.errorClicks.add(t.errorClicks, t.sessions);
    for (const o of metricRows(d.data, 'Device')) { const r = labeled(o); if (r) devices.push(r); }
    for (const o of metricRows(d.data, 'PopularPages', 'Popular Pages')) { const r = labeled(o); if (r) popular.push({ ...r, label: pathOf(r.label) }); }
    for (const o of metricRows(d.data, 'ReferrerUrl', 'Referrer URL')) { const r = labeled(o); if (r) referrers.push(r); }
  }

  // Páginas: soma as sessões de todos os dias e pondera as fatias pelas sessões de cada dia.
  const pageAcc = new Map<string, { sessions: number; rage: Weighted; dead: Weighted; quickback: Weighted; scroll: Weighted }>();
  for (const d of days.filter((x) => x.dimension === 'URL')) {
    for (const p of dayPages(d.data)) {
      const path = pathOf(p.url);
      let a = pageAcc.get(path);
      if (!a) { a = { sessions: 0, rage: new Weighted(), dead: new Weighted(), quickback: new Weighted(), scroll: new Weighted() }; pageAcc.set(path, a); }
      a.sessions += p.sessions;
      a.rage.add(p.rage, p.sessions || 1); a.dead.add(p.dead, p.sessions || 1); a.quickback.add(p.quickback, p.sessions || 1); a.scroll.add(p.scrollDepth, p.sessions || 1);
    }
  }
  const pages = [...pageAcc].map(([url, a]) => ({ url, sessions: a.sessions, rage: a.rage.value, dead: a.dead.value, quickback: a.quickback.value, scrollDepth: a.scroll.value }))
    .sort((a, b) => b.sessions - a.sessions);

  const channels = mergeRows(days.filter((x) => x.dimension === 'Channel').flatMap((d) =>
    metricRows(d.data, 'Traffic').map((o) => ({ label: dimValue(o, 'Channel'), sessions: num(o.totalSessionCount ?? o.sessionsCount) }))));

  const sorted = totalDays.map((d) => d.day).sort();
  return {
    totals: {
      days: totalDays.length, sessions, botSessions: bots, users,
      pagesPerSession: w.pages.value, scrollDepth: w.scroll.value, activeSecs: w.active.value, totalSecs: w.total.value,
      rage: w.rage.value, dead: w.dead.value, quickback: w.quickback.value, excessiveScroll: w.excessive.value, scriptErrors: w.script.value, errorClicks: w.errorClicks.value,
    },
    pages, channels, devices: mergeRows(devices), popular: mergeRows(popular), referrers: mergeRows(referrers),
    firstDay: sorted[0] ?? null, lastDay: sorted[sorted.length - 1] ?? null,
  };
}

/** Atrito de uma página: a maior fatia entre cliques de raiva, mortos e voltas rápidas. */
export const friction = (p: ClarityPage) => Math.max(p.rage ?? 0, p.dead ?? 0, p.quickback ?? 0);

/** Exemplo para o admin sem API (VITE_SEED_DEMO). Números inventados, marcados como exemplo na tela. */
export function demoClarity(today = new Date()): ClarityReport {
  const days: ClarityDay[] = [];
  const pages = ['/', '/diagnostico', '/blog/como-calcular-roi-de-ia', '/blog', '/servicos'];
  for (let i = 7; i >= 1; i--) {
    const d = new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    const s = 120 + ((i * 37) % 60);
    days.push({ day: d, dimension: '', fetchedAt: d + 'T03:15:00Z', data: [
      { metricName: 'Traffic', information: [{ totalSessionCount: String(s), totalBotSessionCount: '14', distantUserCount: String(s - 21), PagesPerSessionPercentage: 2.1 }] },
      { metricName: 'ScrollDepth', information: [{ averageScrollDepth: 58.4 }] },
      { metricName: 'EngagementTime', information: [{ totalTime: '142', activeTime: '61' }] },
      { metricName: 'RageClickCount', information: [{ sessionsWithMetricPercentage: 3.2 }] },
      { metricName: 'DeadClickCount', information: [{ sessionsWithMetricPercentage: 11.5 }] },
      { metricName: 'QuickbackClick', information: [{ sessionsWithMetricPercentage: 7.8 }] },
      { metricName: 'ExcessiveScroll', information: [{ sessionsWithMetricPercentage: 1.4 }] },
      { metricName: 'ScriptErrorCount', information: [{ sessionsWithMetricPercentage: 0.9 }] },
      { metricName: 'Device', information: [{ name: 'Mobile', sessionsCount: String(Math.round(s * 0.62)) }, { name: 'PC', sessionsCount: String(Math.round(s * 0.38)) }] },
    ] });
    days.push({ day: d, dimension: 'URL', fetchedAt: d + 'T03:15:00Z', data: [
      { metricName: 'Traffic', information: pages.map((p, j) => ({ totalSessionCount: String(Math.round(s / (j + 1.6))), Url: 'https://www.kalidash.com' + p })) },
      { metricName: 'RageClickCount', information: pages.map((p, j) => ({ sessionsWithMetricPercentage: j === 1 ? 9.4 : 1.2 * j, Url: 'https://www.kalidash.com' + p })) },
      { metricName: 'DeadClickCount', information: pages.map((p, j) => ({ sessionsWithMetricPercentage: j === 4 ? 21 : 6 + j, Url: 'https://www.kalidash.com' + p })) },
      { metricName: 'ScrollDepth', information: pages.map((p, j) => ({ averageScrollDepth: 70 - j * 8, Url: 'https://www.kalidash.com' + p })) },
    ] });
    days.push({ day: d, dimension: 'Channel', fetchedAt: d + 'T03:15:00Z', data: [
      { metricName: 'Traffic', information: [
        { totalSessionCount: String(Math.round(s * 0.41)), Channel: 'Organic Search' },
        { totalSessionCount: String(Math.round(s * 0.27)), Channel: 'Paid Social' },
        { totalSessionCount: String(Math.round(s * 0.2)), Channel: 'Direct' },
        { totalSessionCount: String(Math.round(s * 0.12)), Channel: 'Referral' },
      ] },
    ] });
  }
  return { configured: true, from: days[0].day, to: days[days.length - 1].day, days, sync: { at: today.toISOString() } };
}

// Layout da Dashboard: quais widgets aparecem, onde ficam e com que tamanho (grade livre de 12 colunas, ver
// lib/dashboardGrid.ts). Funções puras, sem React: testadas em tests/dashboardLayout.test.ts. O layout é de cada
// pessoa e fica no navegador (localStorage), então não depende da API.

import { VISUAL_BY_ID, normalizeChart } from './chartSpec.ts';
import type { ChartConfig } from './chartSpec.ts';
import { arrange, bottom, clampBox, compact, flow, insertAt } from './dashboardGrid.ts';
import type { Limits } from './dashboardGrid.ts';

/** Largura em colunas usada nos modelos prontos e nos layouts antigos: 3 = 1/4, 4 = 1/3, 6 = 1/2, 8 = 2/3, 12 = inteira. */
export type Span = 3 | 4 | 6 | 8 | 12;
export const SPANS: Span[] = [3, 4, 6, 8, 12];

/** Forma curta (só largura, em ordem de leitura): modelos prontos e layouts salvos antes da grade livre. */
export type SeedItem = { id: string; span: Span; config?: ChartConfig };

/**
 * Um bloco na grade. `auto` = a altura nunca foi mexida à mão, então a tela pode aumentá-la para o conteúdo caber.
 * `config` só existe nos gráficos configuráveis (id `chart-…`): cada um carrega a própria configuração.
 */
export type LayoutItem = { id: string; x: number; y: number; w: number; h: number; auto?: boolean; config?: ChartConfig };
export type Layout = LayoutItem[];

/** O que o layout precisa saber de cada widget (o catálogo completo mora em components/dashboard/widgets.tsx). */
export type WidgetSpec = {
  id: string; defaultSpan: Span; spans: Span[]; inDefault?: boolean;
  /** Posição no layout de fábrica (menor primeiro); sem ela vale a ordem do catálogo. */ defaultOrder?: number;
  /** Altura inicial em linhas da grade; sem ela vale 4 (cartão de número) ou 10 (painel). */ defaultH?: number;
};

const isSpan = (n: unknown): n is Span => SPANS.includes(n as Span);
const num = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? n : null);

// ---- Gráficos configuráveis -------------------------------------------------------------------------------------

export const CUSTOM_PREFIX = 'chart-';
export const isCustomId = (id: string) => id.startsWith(CUSTOM_PREFIX);
const CUSTOM_LIMITS: Limits = { minW: 3, minH: 6 };
const CUSTOM_H = 10;

/** Largura inicial: séries e pareto precisam de espaço; rosca, barras e funil cabem em meia largura. */
export function defaultCustomSpan(config: ChartConfig): Span {
  const shape = VISUAL_BY_ID.get(config.visual)?.shape;
  return shape === 'series' || shape === 'stacked' || config.visual === 'pareto' ? 8 : 6;
}

let customCounter = 0;
const newCustomId = () => `${CUSTOM_PREFIX}${Date.now().toString(36)}${(customCounter++).toString(36)}`;

// ---- Tamanhos ---------------------------------------------------------------------------------------------------

const isKpi = (spec: WidgetSpec) => Math.min(...spec.spans) <= 3;
const defaultH = (spec: WidgetSpec) => spec.defaultH ?? (isKpi(spec) ? 4 : 10);

/** Menor tamanho a que cada bloco pode ser reduzido. */
export function limitsOf(id: string, catalog: WidgetSpec[]): Limits {
  if (isCustomId(id)) return CUSTOM_LIMITS;
  const spec = catalog.find((w) => w.id === id);
  if (!spec) return { minW: 2, minH: 3 };
  return isKpi(spec) ? { minW: 2, minH: 3 } : { minW: 3, minH: 4 };
}

/** Layout de fábrica: os widgets marcados `inDefault`, na ordem do catálogo, distribuídos em linhas. */
export const defaultLayout = (catalog: WidgetSpec[]): Layout =>
  compact(flow(catalog
    .map((w, index) => ({ w, index }))
    .filter(({ w }) => w.inDefault)
    .sort((a, b) => (a.w.defaultOrder ?? a.index) - (b.w.defaultOrder ?? b.index) || a.index - b.index)
    .map(({ w }) => ({ id: w.id, w: w.defaultSpan, h: defaultH(w), auto: true }))));

/**
 * Limpa um layout vindo do disco, de um modelo pronto ou de uma visão salva: some com widgets que não existem
 * mais e com repetidos, e põe cada bloco dentro da grade. Aceita a forma antiga (só `span`, em ordem): nesse caso
 * distribui em linhas. Não inventa widgets novos: quem quiser, adiciona pelo catálogo.
 */
export function normalizeLayout(raw: unknown, catalog: WidgetSpec[]): Layout {
  if (!Array.isArray(raw)) return defaultLayout(catalog);
  const seen = new Set<string>();
  const out: (Omit<LayoutItem, 'x' | 'y'> & { x: number | null; y: number | null })[] = [];
  for (const it of raw) {
    const id = typeof it?.id === 'string' ? it.id : '';
    if (!id || seen.has(id)) continue;
    const config = isCustomId(id) ? normalizeChart(it.config) : null;
    const spec = isCustomId(id) ? undefined : catalog.find((w) => w.id === id);
    if (!config && !spec) continue;
    seen.add(id);
    const w = num(it.w) ?? (isSpan(it.span) ? it.span : config ? defaultCustomSpan(config) : spec!.defaultSpan);
    const h = num(it.h);
    out.push({ id, x: num(it.x), y: num(it.y), w, h: h ?? (config ? CUSTOM_H : defaultH(spec!)), auto: h === null || it.auto === true, ...(config ? { config } : {}) });
  }
  const clean = (i: LayoutItem): LayoutItem => {
    const b = clampBox(i, limitsOf(i.id, catalog));
    return b.auto ? b : (({ auto: _auto, ...rest }) => rest)(b);
  };
  if (out.every((i) => i.x !== null && i.y !== null)) return compact(out.map((i) => clean(i as LayoutItem)));
  return compact(flow(out.map(({ x: _x, y: _y, ...i }) => i)).map(clean));
}

/** Põe um gráfico configurável na grade: em `at` (célula onde foi solto) ou no fim. Devolve o layout e o id criado. */
export function addCustom(layout: Layout, config: ChartConfig, at?: { x: number; y: number }): { layout: Layout; id: string } {
  const id = newCustomId();
  const w = defaultCustomSpan(config);
  const item: LayoutItem = { id, x: 0, y: bottom(layout), w, h: CUSTOM_H, auto: true, config };
  if (!at) return { id, layout: [...layout, item] };
  return { id, layout: arrange([...layout, clampBox({ ...item, x: at.x, y: at.y }, CUSTOM_LIMITS)], id) };
}

/** Troca a configuração de um gráfico (posição e tamanho continuam os mesmos). */
export const updateCustom = (layout: Layout, id: string, config: ChartConfig): Layout =>
  layout.map((it) => (it.id === id && isCustomId(id) ? { ...it, config } : it));

export const removeItem = (layout: Layout, id: string): Layout => compact(layout.filter((it) => it.id !== id));

const fresh = (spec: WidgetSpec) => ({ id: spec.id, w: spec.defaultSpan, h: defaultH(spec), auto: true });

/** Põe o widget no fim da grade, no tamanho padrão. Se já está lá, não repete. */
export function addItem(layout: Layout, id: string, catalog: WidgetSpec[]): Layout {
  const spec = catalog.find((w) => w.id === id);
  if (!spec || layout.some((it) => it.id === id)) return layout;
  return compact([...layout, ...flow([fresh(spec)], bottom(layout))]);
}

/** Encaixa vários widgets logo abaixo de `afterId` (ou no topo, se ele não está na grade); os de baixo descem. */
export function addItemsAfter(layout: Layout, afterId: string, ids: string[], catalog: WidgetSpec[]): Layout {
  const specs = ids.map((id) => catalog.find((w) => w.id === id)).filter((s): s is WidgetSpec => !!s && !layout.some((it) => it.id === s.id));
  if (specs.length === 0) return layout;
  const anchor = layout.find((i) => i.id === afterId);
  return insertAt(layout, anchor ? anchor.y + anchor.h : 0, specs.map((s) => ({ ...fresh(s), x: 0, y: 0 })));
}

// ---- Disco -------------------------------------------------------------------------------------------------------

const KEY = 'kalidash.dashboard.layout.v1';
/** Cada pessoa tem o seu layout; sem login (modo exemplo) vale um só. */
export const layoutKey = (userId?: string) => `${KEY}.${userId || 'anon'}`;

export function loadLayout(key: string, catalog: WidgetSpec[]): Layout {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeLayout(JSON.parse(raw), catalog) : defaultLayout(catalog);
  } catch {
    return defaultLayout(catalog); // sem storage (aba privada, bloqueio): funciona só nesta sessão
  }
}

export function saveLayout(key: string, layout: Layout): void {
  try { localStorage.setItem(key, JSON.stringify(layout)); } catch { /* sem storage: vale só nesta sessão */ }
}

export function clearLayout(key: string): void {
  try { localStorage.removeItem(key); } catch { /* idem */ }
}

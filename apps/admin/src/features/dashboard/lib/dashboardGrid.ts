// Geometria da grade livre da Dashboard: 12 colunas, linhas de altura fixa, cada bloco com posição (x, y) e
// tamanho (w, h) em células. Nada se sobrepõe: quem é solto em cima de outro toma o lugar e empurra o resto para
// baixo; depois tudo sobe até encostar no que está acima (sem buracos verticais). Puro, sem React: testado em
// tests/dashboardGrid.test.ts.

export const COLS = 12;
/** Altura de uma linha e espaço entre blocos, em px (o CSS usa os mesmos números). */
export const ROW = 20;
export const GAP = 16;
export const MAX_H = 40;

export type Box = { id: string; x: number; y: number; w: number; h: number };
export type Limits = { minW: number; minH: number };

const int = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** Põe o bloco dentro da grade respeitando o tamanho mínimo. */
export function clampBox<T extends Box>(b: T, lim: Limits = { minW: 1, minH: 1 }): T {
  const w = int(b.w, Math.min(lim.minW, COLS), COLS);
  const h = int(b.h, lim.minH, Math.max(lim.minH, MAX_H));
  return { ...b, w, h, x: int(b.x, 0, COLS - w), y: int(b.y, 0, 10_000) };
}

export const collides = (a: Box, b: Box) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const byPosition = (a: Box, b: Box) => a.y - b.y || a.x - b.x;

/** Sobe cada bloco até encostar no de cima, mantendo a ordem de leitura. */
export function compact<T extends Box>(items: T[]): T[] {
  const placed: T[] = [];
  for (const it of [...items].sort(byPosition)) {
    let y = 0;
    for (const p of placed) if (it.x < p.x + p.w && p.x < it.x + it.w) y = Math.max(y, p.y + p.h);
    placed.push({ ...it, y });
  }
  return keepOrder(items, placed);
}

/**
 * Reorganiza com um bloco "ativo" (o que a pessoa está arrastando ou redimensionando): quem bate nele e começa
 * na mesma linha ou abaixo desce, e no fim tudo sobe. Sem ativo, só compacta.
 */
export function arrange<T extends Box>(items: T[], activeId?: string): T[] {
  if (!items.some((i) => i.id === activeId)) return compact(items);
  // Quem começa acima do topo do ativo fica onde está; na mesma linha ou abaixo, o ativo passa na frente.
  const order = [...items].sort((a, b) => a.y - b.y || Number(b.id === activeId) - Number(a.id === activeId) || a.x - b.x);
  const placed: T[] = [];
  for (const it of order) {
    let y = it.y;
    // desce até não bater em ninguém já posto
    for (let guard = 0; guard < 500; guard++) {
      const hit = placed.find((p) => collides({ ...it, y }, p));
      if (!hit) break;
      y = hit.y + hit.h;
    }
    placed.push({ ...it, y });
  }
  return keepOrder(items, compact(placed));
}

const keepOrder = <T extends Box>(original: T[], next: T[]): T[] => {
  const map = new Map(next.map((n) => [n.id, n]));
  return original.map((o) => map.get(o.id) ?? o);
};

export function moveBox<T extends Box>(items: T[], id: string, x: number, y: number): T[] {
  return arrange(items.map((i) => (i.id === id ? clampBox({ ...i, x, y }) : i)), id);
}

export function resizeBox<T extends Box>(items: T[], id: string, w: number, h: number, lim: Limits): T[] {
  return arrange(items.map((i) => (i.id === id ? clampBox({ ...i, w: Math.min(w, COLS - i.x), h }, lim) : i)), id);
}

/** Primeira linha livre depois de tudo. */
export const bottom = (items: Box[]) => items.reduce((n, i) => Math.max(n, i.y + i.h), 0);

/**
 * Distribui blocos sem posição em linhas, da esquerda para a direita (como texto), a partir da linha `fromY`.
 * Usado para layouts antigos (só largura), modelos prontos e blocos novos. Não compacta: quem chama decide.
 */
export function flow<T extends { id: string; w: number; h: number }>(items: T[], fromY = 0): (T & Box)[] {
  const out: (T & Box)[] = [];
  let x = 0;
  let y = fromY;
  let rowH = 0;
  for (const it of items) {
    const w = int(it.w, 1, COLS);
    if (x + w > COLS) { x = 0; y += rowH; rowH = 0; }
    out.push({ ...it, w, x, y });
    x += w;
    rowH = Math.max(rowH, it.h);
  }
  return out;
}

/** Abre espaço na linha `y` e encaixa os blocos novos ali (os de baixo descem). */
export function insertAt<T extends Box>(items: T[], y: number, added: T[]): T[] {
  const placed = flow(added, y);
  const push = bottom(placed) - y;
  return compact([...items.map((i) => (i.y >= y ? { ...i, y: i.y + push } : i)), ...placed]);
}

/** Tamanho de um bloco em px, dado quanto mede uma coluna. */
export const pxWidth = (w: number, col: number) => w * col + (w - 1) * GAP;
export const pxHeight = (h: number) => h * ROW + (h - 1) * GAP;

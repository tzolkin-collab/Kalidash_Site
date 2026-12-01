// Conta do editor de imagem (ImageEditor): onde fica o recorte dentro da foto para um zoom, um centro e uma
// proporção. Tudo em pixels da foto, nunca da tela, para a prévia e o arquivo final saírem do mesmo número.
// Sem dependências: testado em tests/imageMath.test.ts.

export type Size = { w: number; h: number };
export type Rect = { x: number; y: number; w: number; h: number };
/** zoom 1 = o maior recorte que cabe na foto; cx/cy = centro do recorte, em fração da foto (0..1). */
export type View = { zoom: number; cx: number; cy: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** "16:9" → 1.777…; "original" (ou inválido) → a proporção da própria foto. */
export function aspectOf(value: string, img: Size): number {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value);
  if (m && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
  return img.w / img.h;
}

/** O maior retângulo com essa proporção (largura/altura) que cabe na foto. */
export function baseCrop(img: Size, aspect: number): Size {
  const w = Math.min(img.w, img.h * aspect);
  return { w, h: w / aspect };
}

/** O recorte da vista, sempre inteiro dentro da foto (nunca sobra borda vazia). */
export function cropRect(img: Size, aspect: number, v: View): Rect {
  const base = baseCrop(img, aspect);
  const zoom = clamp(v.zoom, MIN_ZOOM, MAX_ZOOM);
  const w = base.w / zoom;
  const h = base.h / zoom;
  return {
    x: clamp(v.cx * img.w - w / 2, 0, img.w - w),
    y: clamp(v.cy * img.h - h / 2, 0, img.h - h),
    w,
    h,
  };
}

function viewOf(img: Size, r: Rect, zoom: number): View {
  return { zoom, cx: (r.x + r.w / 2) / img.w, cy: (r.y + r.h / 2) / img.h };
}

/** A mesma vista com zoom e centro trazidos para dentro dos limites. */
export function clampView(img: Size, aspect: number, v: View): View {
  const zoom = clamp(v.zoom, MIN_ZOOM, MAX_ZOOM);
  return viewOf(img, cropRect(img, aspect, { ...v, zoom }), zoom);
}

/** Arrastar a foto: dx/dy em pixels da tela; `scale` = pixels da tela por pixel da foto. */
export function panView(img: Size, aspect: number, v: View, dx: number, dy: number, scale: number): View {
  return clampView(img, aspect, { ...v, cx: v.cx - dx / scale / img.w, cy: v.cy - dy / scale / img.h });
}

/** Zoom que mantém parado o ponto da foto sob o cursor (ax/ay em fração do quadro; 0.5 = centro). */
export function zoomView(img: Size, aspect: number, v: View, nextZoom: number, ax = 0.5, ay = 0.5): View {
  const r = cropRect(img, aspect, v);
  const px = r.x + clamp(ax, 0, 1) * r.w;
  const py = r.y + clamp(ay, 0, 1) * r.h;
  const zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
  const base = baseCrop(img, aspect);
  const w = base.w / zoom;
  const h = base.h / zoom;
  const x = px - clamp(ax, 0, 1) * w;
  const y = py - clamp(ay, 0, 1) * h;
  return clampView(img, aspect, { zoom, cx: (x + w / 2) / img.w, cy: (y + h / 2) / img.h });
}

/**
 * A vista que mostra o mesmo que `object-fit: cover; object-position: 50% <pos>%` mostra num quadro dessa
 * proporção. É de onde o editor começa ao reabrir uma capa: a pessoa vê o que já está no site.
 */
export function viewFromObjectPosition(img: Size, aspect: number, posY: number): View {
  const base = baseCrop(img, aspect);
  const y = (clamp(posY, 0, 100) / 100) * (img.h - base.h);
  return { zoom: 1, cx: 0.5, cy: (y + base.h / 2) / img.h };
}

/** O `object-position` vertical (0..100) que mostra esse recorte; 50 quando o recorte tem a altura toda. */
export function objectPositionOf(img: Size, r: Rect): number {
  const free = img.h - r.h;
  return free <= 0.5 ? 50 : Math.round(clamp(r.y / free, 0, 1) * 100);
}

/** Tamanho do arquivo final: o recorte em pixels da foto, com o lado maior limitado a `maxSide`. */
export function outputSize(r: Rect, maxSide: number): Size {
  const k = Math.min(1, maxSide / Math.max(r.w, r.h));
  return { w: Math.max(1, Math.round(r.w * k)), h: Math.max(1, Math.round(r.h * k)) };
}

/** O maior quadro com essa proporção dentro do palco, deixando `pad` de folga em volta. */
export function fitFrame(stage: Size, aspect: number, pad: number): Size {
  const maxW = Math.max(1, stage.w - pad * 2);
  const maxH = Math.max(1, stage.h - pad * 2);
  const w = Math.min(maxW, maxH * aspect);
  return { w, h: w / aspect };
}

/** Tamanho da foto depois de girar `quarterTurns` × 90°. */
export function rotatedSize(img: Size, quarterTurns: number): Size {
  return ((quarterTurns % 4) + 4) % 2 === 1 ? { w: img.h, h: img.w } : img;
}

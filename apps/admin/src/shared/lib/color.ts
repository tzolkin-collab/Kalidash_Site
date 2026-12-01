export type Hsv = { h: number; s: number; v: number };

export const DEFAULT_COLOR_SWATCHES = [
  '#635bff',
  '#2563eb',
  '#0ea5e9',
  '#0f766e',
  '#10b981',
  '#84cc16',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#475569',
];

export const SOFT_BG_SWATCHES = [
  '#efedff',
  '#dbeafe',
  '#e0f2fe',
  '#ccfbf1',
  '#dcfce7',
  '#fef3c7',
  '#ffedd5',
  '#ffe4e6',
  '#fae8ff',
  '#f1f5f9',
  '#f3f4f6',
  '#ffffff',
];

export const SOFT_BORDER_SWATCHES = [
  '#c9c5ff',
  '#93c5fd',
  '#7dd3fc',
  '#99f6e4',
  '#86efac',
  '#fde68a',
  '#fdba74',
  '#fda4af',
  '#f0abfc',
  '#cbd5e1',
  '#d1d5db',
  '#94a3b8',
];

export function normalizeHex(raw: string): string | null {
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`;
  return null;
}

export function hexToHsv(hex: string): Hsv {
  const norm = normalizeHex(hex) ?? '#635bff';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }

  return {
    h: h < 0 ? h + 360 : h % 360,
    s: max === 0 ? 0 : (d / max) * 100,
    v: max * 100,
  };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(100, Math.max(0, s)) / 100;
  const val = Math.min(100, Math.max(0, v)) / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

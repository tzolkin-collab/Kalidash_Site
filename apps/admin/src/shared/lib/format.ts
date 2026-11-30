/** "R$ 15.000" para valores inteiros; com centavos, sempre duas casas ("R$ 7.500,50"). */
export function formatCurrency(val: number): string {
  const n = val || 0;
  const cents = Number.isInteger(n) ? 0 : 2;
  return `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: cents, maximumFractionDigits: 2 })}`;
}

/** Valor para o campo de edição: 15000 vira "15000,00". */
export function moneyToInput(value: number): string {
  return (value || 0).toFixed(2).replace('.', ',');
}

/**
 * Lê dinheiro digitado no formato brasileiro. Devolve `null` quando não dá para ter certeza,
 * para nunca gravar um valor errado em silêncio.
 *
 *   "5000"        -> 5000        "5.000"      -> 5000
 *   "5000,50"     -> 5000.5      "R$ 5.000,5" -> 5000.5
 *   "1,234.56"    -> null        "abc"        -> null
 */
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/R\$/gi, '').replace(/\s/g, '');
  if (!s || !/^[\d.,]+$/.test(s)) return null;

  const commas = (s.match(/,/g) ?? []).length;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (commas > 1) return null;
  if (lastComma !== -1 && lastDot > lastComma) return null; // "1,234.56" é ambíguo

  let normalized: string;
  if (lastComma !== -1) {
    normalized = s.replace(/\./g, '').replace(',', '.'); // vírgula = decimal, ponto = milhar
  } else if (lastDot !== -1) {
    // só pontos: milhar se vier em grupos de 3 ("5.000"), senão decimal ("5000.5")
    normalized = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
  } else {
    normalized = s;
  }

  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** Data em pt-BR, ou null se vier vazia ou zerada (a API devolve 0001-01-01 quando não sabe). */
export function formatDate(iso?: string): string | null {
  if (!iso) return null;
  // "2026-10-15" (sem hora) é lido como UTC e voltaria um dia no fuso do Brasil: monta como data local.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = dateOnly ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])) : new Date(iso);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return null;
  return d.toLocaleDateString('pt-BR');
}

export function formatDateTime(iso?: string): string | null {
  const date = formatDate(iso);
  if (!date || !iso || !/T\d{2}:\d{2}/.test(iso)) return date;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return date;
  return `${date} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

// Números e variação. Antes Tráfego > Orgânico, os criativos do canal, o Instagram, o Dashboard e o Analytics tinham
// cada um a sua cópia, e a cor da variação era decidida pelo número exato enquanto o texto mostrava o arredondado
// (−0,3% aparecia "−0%" em vermelho no Dashboard e "0%" em vermelho no Tráfego).

/** Número em pt-BR ("1.234"); "—" quando a fonte não entregou. */
export function formatNumber(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('pt-BR') : '—';
}

/** Fração como porcentagem (0,125 → "12,5%"), com até `digits` casas; "—" sem base. */
export function formatPct(v: number | null | undefined, digits = 1): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: digits })}%` : '—';
}

/** Variação contra o período anterior (0,25 = +25%). Sem anterior, ou anterior zerado, não há base: null. */
export function changeRatio(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (typeof current !== 'number' || typeof previous !== 'number' || !(previous > 0)) return null;
  return (current - previous) / previous;
}

/** Variação em pontos percentuais inteiros, como aparece na tela. */
const shownChange = (c: number) => Math.round(c * 100) || 0;

/** Variação escrita: "+12%", "−8%", "0%"; "—" sem base. */
export function formatChange(c: number | null): string {
  if (c === null) return '—';
  const n = shownChange(c);
  const v = `${Math.abs(n).toLocaleString('pt-BR')}%`;
  return n > 0 ? `+${v}` : n < 0 ? `−${v}` : v;
}

export type ChangeTone = 'up' | 'down' | 'flat';
/** Cor da variação, decidida pelo número mostrado: o que aparece como "0%" é neutro. */
export function changeTone(c: number | null): ChangeTone {
  if (c === null) return 'flat';
  const n = shownChange(c);
  return n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
}

/** Iniciais para avatar e logo sem imagem ("Ana Souza" → "AS"). */
export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}

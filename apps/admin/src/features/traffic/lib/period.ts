// Período escolhido no calendário do Orgânico > Geral. Datas AAAA-MM-DD no dia do Brasil; `to` entra no período.
// Funções puras: a tela e os testes usam as mesmas regras.

export type Period = { from: string; to: string };

/** Maior período aceito (a API recusa acima disso). */
export const MAX_DAYS = 92;

const DAY = 864e5;
const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Hoje no Brasil (UTC−3), qualquer que seja o fuso do navegador. */
export const todayBR = (now: Date = new Date()) => iso(now.getTime() - 3 * 3600e3);
export const addDays = (d: string, n: number) => iso(ms(d) + n * DAY);
/** Dias do período, contando as duas pontas. */
export const spanDays = (p: Period) => Math.round((ms(p.to) - ms(p.from)) / DAY) + 1;
export const lastDays = (n: number, today: string): Period => ({ from: addDays(today, -(n - 1)), to: today });
export const samePeriod = (a: Period, b: Period) => a.from === b.from && a.to === b.to;

/** Junta dois dias clicados num período: em ordem e com no máximo MAX_DAYS (corta o início). */
export function rangeOf(a: string, b: string): Period {
  const [from, to] = a <= b ? [a, b] : [b, a];
  return spanDays({ from, to }) > MAX_DAYS ? { from: addDays(to, -(MAX_DAYS - 1)), to } : { from, to };
}

export function presets(today: string): { id: string; label: string; period: Period }[] {
  const first = `${today.slice(0, 8)}01`;
  const lastMonthEnd = addDays(first, -1);
  return [
    { id: '7', label: 'Últimos 7 dias', period: lastDays(7, today) },
    { id: '14', label: 'Últimos 14 dias', period: lastDays(14, today) },
    { id: '28', label: 'Últimos 28 dias', period: lastDays(28, today) },
    { id: '90', label: 'Últimos 90 dias', period: lastDays(90, today) },
    { id: 'month', label: 'Este mês', period: { from: first, to: today } },
    { id: 'lastMonth', label: 'Mês passado', period: { from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd } },
  ];
}

/** Casas do mês (segunda primeiro): null nas vazias antes do dia 1 e depois do último. */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(iso(Date.UTC(year, month, d)));
  while (cells.length % 7) cells.push(null);
  return cells;
}

const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(ms(d) + 12 * 3600e3).toLocaleDateString('pt-BR', { timeZone: 'UTC', ...opts });

/** "1 – 15 de nov. de 2026", "28 de out. – 3 de nov. de 2026" ou com os dois anos quando mudam. */
export function periodLabel(p: Period): string {
  const sameYear = p.from.slice(0, 4) === p.to.slice(0, 4);
  const sameMonth = sameYear && p.from.slice(5, 7) === p.to.slice(5, 7);
  const end = fmt(p.to, { day: 'numeric', month: 'short', year: 'numeric' });
  if (p.from === p.to) return end;
  const start = sameMonth ? fmt(p.from, { day: 'numeric' }) : fmt(p.from, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  return `${start} – ${end}`;
}

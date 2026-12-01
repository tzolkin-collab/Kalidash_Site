// Utilitários puros de data para o calendário (sem fuso UTC deslocando dias).
// Usa strings "YYYY-MM-DD" em horário local como chave estável de célula.

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

export type CalendarCell = {
  key: string;
  date: Date;
  day: number;
  inMonth: boolean;
  isToday: boolean;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Converte um Date local para "YYYY-MM-DD". */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Constrói um Date local ao meio-dia a partir de "YYYY-MM-DD" (evita virar o dia anterior em fusos negativos). */
export function parseDateKey(key: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!m) return new Date(NaN);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
}

/** Extrai "YYYY-MM-DD" em horário local a partir de ISO ou data simples; null se vazio/inválido. */
export function isoToDateKey(iso?: string): string | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = parseDateKey(trimmed);
    return Number.isNaN(d.getTime()) || d.getFullYear() < 2000 ? null : trimmed;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime()) || d.getFullYear() < 2000) return null;
  return toDateKey(d);
}

/** Soma `delta` dias a uma chave "YYYY-MM-DD". */
export function addDays(key: string, delta: number): string {
  const d = parseDateKey(key);
  if (Number.isNaN(d.getTime())) return key;
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

/** Avança ou recua `delta` meses mantendo ano e índice do mês (0..11). */
export function addMonths(year: number, monthIndex: number, delta: number): { year: number; month: number } {
  const d = new Date(year, monthIndex + delta, 1, 12, 0, 0, 0);
  return { year: d.getFullYear(), month: d.getMonth() };
}

/** Grade mensal completa (35 ou 42 dias), sempre começando no Domingo. */
export function monthGrid(year: number, monthIndex: number, todayKey = toDateKey(new Date())): CalendarCell[] {
  const first = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const last = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0);
  const startOffset = first.getDay(); // 0 = Domingo
  const totalDays = startOffset + last.getDate();
  const cellCount = Math.ceil(totalDays / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < cellCount; i++) {
    const d = new Date(year, monthIndex, 1 - startOffset + i, 12, 0, 0, 0);
    const key = toDateKey(d);
    cells.push({
      key,
      date: d,
      day: d.getDate(),
      inMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
      isToday: key === todayKey,
    });
  }
  return cells;
}

/** Os 7 dias (Dom..Sáb) da semana que contém `anchorKey`. */
export function weekDays(anchorKey: string, todayKey = toDateKey(new Date())): CalendarCell[] {
  const anchor = parseDateKey(anchorKey);
  if (Number.isNaN(anchor.getTime())) return [];
  const sundayOffset = -anchor.getDay();
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + sundayOffset + i, 12, 0, 0, 0);
    const key = toDateKey(d);
    cells.push({
      key,
      date: d,
      day: d.getDate(),
      inMonth: d.getMonth() === anchor.getMonth() && d.getFullYear() === anchor.getFullYear(),
      isToday: key === todayKey,
    });
  }
  return cells;
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Título do mês em pt-BR (ex.: "Dezembro 2026"). */
export function formatMonthTitle(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const month = d.toLocaleDateString('pt-BR', { month: 'long' });
  return `${capitalize(month)} ${year}`;
}

/** Intervalo da semana em pt-BR (ex.: "29 nov – 5 dez 2026"). */
export function formatWeekRange(days: CalendarCell[]): string {
  if (days.length === 0) return '';
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const sameYear = first.getFullYear() === last.getFullYear();
  const sameMonth = sameYear && first.getMonth() === last.getMonth();
  const shortMonth = (d: Date) => d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');

  if (sameMonth) {
    return `${first.getDate()} – ${last.getDate()} ${shortMonth(last)} ${last.getFullYear()}`;
  }
  if (sameYear) {
    return `${first.getDate()} ${shortMonth(first)} – ${last.getDate()} ${shortMonth(last)} ${last.getFullYear()}`;
  }
  return `${first.getDate()} ${shortMonth(first)} ${first.getFullYear()} – ${last.getDate()} ${shortMonth(last)} ${last.getFullYear()}`;
}

/** Rótulo legível do dia selecionado (ex.: "Terça-feira, 1 de dezembro"). */
export function formatDayHeading(key: string): string {
  const d = parseDateKey(key);
  if (Number.isNaN(d.getTime())) return key;
  return capitalize(d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));
}

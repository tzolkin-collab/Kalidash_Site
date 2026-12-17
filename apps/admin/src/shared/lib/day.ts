// O dia do Brasil (America/Sao_Paulo) em AAAA-MM-DD, qualquer que seja o fuso do navegador. É o mesmo dia da API
// (apps/api/internal/platform/period: BRT) e da conta de anúncios. Antes o Orgânico usava "agora − 3h", o Pago e o
// investimento do Analytics usavam a data local do navegador: com a máquina em UTC, "Últimos 7 dias" cobria dias
// diferentes em cada aba.

const BR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const DAY = 864e5;
const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));

/** Dia do Brasil de um instante ("2026-11-30T02:00:00Z" → "2026-11-29"). */
export const dayBR = (t: Date | number | string): string => BR.format(new Date(t));

/** Hoje no Brasil. */
export const todayBR = (now: Date = new Date()): string => dayBR(now);

/** Soma (ou subtrai) dias de um AAAA-MM-DD, sem passar pelo fuso. */
export const addDays = (d: string, n: number): string => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);

/**
 * Início (ms) de um dia do Brasil AAAA-MM-DD: meia-noite em America/Sao_Paulo. O Brasil não tem horário de verão
 * desde 2019, então é sempre UTC−3. Serve para montar períodos que não dependem do fuso da máquina.
 */
export const startBR = (d: string): number => ms(d) + 3 * 3_600_000;

/** Dias entre duas datas AAAA-MM-DD (to − from). */
export const daysBetween = (from: string, to: string): number => Math.round((ms(to) - ms(from)) / DAY);

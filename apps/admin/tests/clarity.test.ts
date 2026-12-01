import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayTotals, demoClarity, friction, num, pathOf, summarizeClarity } from '../src/features/analytics/lib/clarity.ts';
import type { ClarityDay } from '../src/features/analytics/lib/clarity.ts';

test('num lê número e texto do Clarity', () => {
  assert.equal(num('9554'), 9554);
  assert.equal(num(1.0931), 1.0931);
  assert.equal(num('12.5%'), 12.5);
  assert.equal(num(undefined), 0);
  assert.equal(num('abc'), 0);
});

test('dayTotals lê a resposta do exemplo da documentação', () => {
  const t = dayTotals([{ metricName: 'Traffic', information: [{ totalSessionCount: '9554', totalBotSessionCount: '8369', distantUserCount: '189733', PagesPerSessionPercentage: 1.0931 }] }]);
  assert.equal(t.sessions, 9554);
  assert.equal(t.botSessions, 8369);
  assert.equal(t.users, 189733);
  assert.equal(t.pagesPerSession, 1.0931);
  assert.equal(t.rage, null);
});

test('percentuais do Clarity (0 a 100) viram fatia, inclusive abaixo de 1%', () => {
  const t = dayTotals([
    { metricName: 'Traffic', information: [{ totalSessionCount: '100' }] },
    { metricName: 'ScriptErrorCount', information: [{ sessionsWithMetricPercentage: 0.9 }] },
    { metricName: 'RageClickCount', information: [{ sessionsWithMetricPercentage: '3.2' }] },
  ]);
  assert.ok(Math.abs((t.scriptErrors ?? 0) - 0.009) < 1e-12);
  assert.ok(Math.abs((t.rage ?? 0) - 0.032) < 1e-12);
});

test('summarizeClarity pondera as médias pelas sessões de cada dia', () => {
  const day = (d: string, sessions: number, rage: number): ClarityDay => ({ day: d, dimension: '', fetchedAt: '', data: [
    { metricName: 'Traffic', information: [{ totalSessionCount: String(sessions) }] },
    { metricName: 'RageClickCount', information: [{ sessionsWithMetricPercentage: rage }] },
  ] });
  const s = summarizeClarity([day('2026-12-01', 100, 10), day('2026-12-02', 300, 2)]);
  assert.equal(s.totals.sessions, 400);
  assert.equal(s.totals.days, 2);
  assert.ok(Math.abs((s.totals.rage ?? 0) - 0.04) < 1e-9); // (100×10% + 300×2%) / 400
  assert.equal(s.firstDay, '2026-12-01');
  assert.equal(s.lastDay, '2026-12-02');
});

test('a quebra por URL vira páginas pelo caminho, somando os dias', () => {
  const r = demoClarity(new Date('2026-12-01T12:00:00Z'));
  assert.ok(r.configured);
  const s = summarizeClarity(r.days);
  assert.equal(s.totals.days, 7);
  assert.equal(s.pages[0].url, '/');
  assert.ok(s.pages.find((p) => p.url === '/diagnostico')!.rage! > 0.09);
  assert.ok(s.channels.length > 0 && s.channels[0].label === 'Organic Search');
  assert.ok(friction(s.pages.find((p) => p.url === '/servicos')!) >= 0.2);
});

test('pathOf tira domínio e parâmetros', () => {
  assert.equal(pathOf('https://www.kalidash.com/blog/x?utm_source=a'), '/blog/x');
  assert.equal(pathOf('https://www.kalidash.com'), '/');
  assert.equal(pathOf('/ja-e-caminho'), '/ja-e-caminho');
});

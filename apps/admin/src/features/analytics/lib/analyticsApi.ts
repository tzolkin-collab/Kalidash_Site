import { request } from '../../../shared/api/http';
import type { SpendReport } from './spend';
import type { SignupFact } from './acquisitionMetrics';
import type { MetaRow } from '../../traffic/lib/paidJoin';
import type { AdAccountInfo } from '../../traffic/lib/paidMedia';
import type { OtherVisit, SiteSession } from './sessions';
import type { ClarityReport } from './clarity';
import type { SiteMetrics } from '../../dashboard/components/widgets';

// Leituras do Analytics e do Tráfego pela API, todas pelo cliente único (shared/api/http.ts: erro da API, limite de
// espera). Antes cada função repetia o fetch e a leitura do erro.

// GET /api/analytics/tracking-health (apps/api/analytics.go): entregas para a Meta e o GA4 por evento e status.
export type HealthCount = { name: string; layer: 'meta' | 'ga4'; status: string; count: number };
export type HealthError = { name: string; source: string; error: string; at?: string };
export type TrackingHealth = { days: number; configured: { meta?: boolean; ga4?: boolean }; offline: boolean; counts: HealthCount[]; errors: HealthError[] };

export const loadTrackingHealth = (days = 30) => request<TrackingHealth>(`/api/analytics/tracking-health?days=${days}`);

// GET /api/analytics/signups (apps/api/analytics.go): inscrições na newsletter e pedidos de material, sem nome nem
// e-mail, datas AAAA-MM-DD.
export const loadSignups = (from: string, to: string) =>
  request<{ from: string; to: string; signups: SignupFact[] }>(`/api/analytics/signups?from=${from}&to=${to}`).then((r) => r.signups ?? []);

// GET /api/analytics/spend (apps/api/analytics_spend.go): gasto por campanha na Meta e no Google Ads, datas AAAA-MM-DD.
export const loadSpend = (from: string, to: string) =>
  request<SpendReport>(`/api/analytics/spend?from=${from}&to=${to}`, { timeoutMs: 60_000 });

// GET /api/analytics/ads (apps/api/analytics_ads.go): uma linha por anúncio e por dia, lida da Meta. Até 92 dias.
/** accounts: todas as contas de anúncio que o token alcança, com o erro de cada uma (a visão geral do Pago).
 *  warning: os números vieram, mas faltou parte (uma das contas, a estrutura de parte dos anúncios, moedas diferentes). */
export type AdsReport = { from: string; to: string; configured: boolean; currency?: string; rows: MetaRow[]; accounts?: AdAccountInfo[]; warning?: string; error?: string; fetchedAt: string };
export const loadAds = (from: string, to: string) =>
  request<AdsReport>(`/api/analytics/ads?from=${from}&to=${to}`, {
    timeoutMs: 75_000,
    timeoutMessage: 'A leitura passou de 75 segundos. Tente de novo ou escolha um período menor.',
  });

// GET /api/analytics/sessions (apps/api/site_sessions.go): visitas ao site que começaram no período (dias AAAA-MM-DD,
// "to" entra), da mais nova para a mais antiga, até 3000. live: só quem mexeu no site nos últimos 5 minutos.
export type SessionsReport = { sessions: SiteSession[]; truncated: boolean; now: string };
export const loadSessions = (from: string, to: string) => request<SessionsReport>(`/api/analytics/sessions?from=${from}&to=${to}`, { timeoutMs: 45_000 });
export const loadLiveSessions = () => request<SessionsReport>('/api/analytics/sessions?live=1');
// GET /api/analytics/sessions/{id}: a ficha da visita, com todos os eventos e as outras visitas do mesmo navegador.
export const loadSessionDetail = (id: string) =>
  request<{ session: SiteSession; otherVisits: OtherVisit[] }>(`/api/analytics/sessions/${encodeURIComponent(id)}`);

// GET /api/site-metrics (apps/api/internal/sitemetrics): relatórios do GA4 no período (o mesmo da Dashboard). Sem as
// variáveis do GA4 na API responde {configured:false}, com o motivo quando a variável existe mas está errada.
export type SiteMetricsRead = { configured: false; error?: string } | SiteMetrics;
export const loadSiteMetrics = (period: string) => request<SiteMetricsRead>(`/api/site-metrics?period=${period}`, { timeoutMs: 45_000 });

// GET /api/analytics/clarity (apps/api/clarity.go): as fotos diárias do Microsoft Clarity no período.
export const loadClarity = (from: string, to: string) => request<ClarityReport>(`/api/analytics/clarity?from=${from}&to=${to}`);

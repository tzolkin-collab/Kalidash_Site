import { request } from '../../../shared/api/http';
import type { SpendReport } from './spend';
import type { MetaRow } from '../../traffic/lib/paidJoin';

// Leituras do Analytics e do Tráfego pela API, todas pelo cliente único (shared/api/http.ts: erro da API, limite de
// espera). Antes cada função repetia o fetch e a leitura do erro.

// GET /api/analytics/tracking-health (apps/api/analytics.go): entregas para a Meta e o GA4 por evento e status.
export type HealthCount = { name: string; layer: 'meta' | 'ga4'; status: string; count: number };
export type HealthError = { name: string; source: string; error: string; at?: string };
export type TrackingHealth = { days: number; configured: { meta?: boolean; ga4?: boolean }; offline: boolean; counts: HealthCount[]; errors: HealthError[] };

export const loadTrackingHealth = (days = 30) => request<TrackingHealth>(`/api/analytics/tracking-health?days=${days}`);

// GET /api/analytics/spend (apps/api/analytics_spend.go): gasto por campanha na Meta e no Google Ads, datas AAAA-MM-DD.
export const loadSpend = (from: string, to: string) =>
  request<SpendReport>(`/api/analytics/spend?from=${from}&to=${to}`, { timeoutMs: 60_000 });

// GET /api/analytics/ads (apps/api/analytics_ads.go): uma linha por anúncio e por dia, lida da Meta. Até 92 dias.
/** warning: os números vieram, mas a Meta não devolveu a estrutura (status, orçamento, criativo) de parte dos anúncios. */
export type AdsReport = { from: string; to: string; configured: boolean; currency?: string; rows: MetaRow[]; warning?: string; error?: string; fetchedAt: string };
export const loadAds = (from: string, to: string) =>
  request<AdsReport>(`/api/analytics/ads?from=${from}&to=${to}`, {
    timeoutMs: 75_000,
    timeoutMessage: 'A leitura passou de 75 segundos. Tente de novo ou escolha um período menor.',
  });

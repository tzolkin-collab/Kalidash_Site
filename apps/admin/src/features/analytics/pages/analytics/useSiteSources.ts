import { useEffect, useMemo, useState } from 'react';
import { dayBR } from '../../../../shared/lib/day';
import { SEED_DEMO } from '../../../../shared/lib/seedDemo';
import { periodWindows } from '../../../dashboard/lib/commercialMetrics';
import type { Period } from '../../../dashboard/lib/salesMetrics';
import type { SiteMetrics } from '../../../dashboard/components/widgets';
import { loadClarity, loadSessions, loadSiteMetrics } from '../../lib/analyticsApi';
import { demoClarity } from '../../lib/clarity';
import type { ClarityReport } from '../../lib/clarity';
import { demoSessions } from '../../lib/sessions';
import type { SiteSession } from '../../lib/sessions';

// As três fontes do site na Visão geral, cada uma lida por conta própria (uma fora do ar não apaga as outras):
// Google Analytics (histórico de visitas, desde que o GA4 foi instalado), Microsoft Clarity (comportamento, uma foto
// por dia desde que o token entrou) e o nosso rastreador de sessões (funil até o envio, desde 01/12/2026).

export type Source<T> =
  | { status: 'loading' }
  | { status: 'off'; reason?: string }
  | { status: 'error'; error: string }
  | { status: 'ok'; data: T; demo?: boolean; truncated?: boolean };

export type SiteSources = {
  ga4: Source<SiteMetrics>;
  clarity: Source<Extract<ClarityReport, { configured: true }>>;
  sessions: Source<SiteSession[]>;
  range: { from: string; to: string };
};

const message = (e: unknown) => (e instanceof Error ? e.message : 'erro');

export function useSiteSources(period: Period): SiteSources {
  const [today] = useState(() => Date.now());
  // Em "Tudo", o último ano: a API de sessões lê até 366 dias por vez.
  const range = useMemo(() => {
    const w = periodWindows(period);
    return { from: dayBR(w ? w.from : today - 365 * 86_400_000), to: dayBR(today) };
  }, [period, today]);

  const [ga4, setGa4] = useState<SiteSources['ga4']>({ status: 'loading' });
  const [clarity, setClarity] = useState<SiteSources['clarity']>({ status: 'loading' });
  const [sessions, setSessions] = useState<SiteSources['sessions']>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    setGa4({ status: 'loading' });
    loadSiteMetrics(period)
      .then((r) => { if (live) setGa4(r.configured ? { status: 'ok', data: r } : { status: 'off', reason: r.error }); })
      .catch((e: unknown) => {
        if (!live) return;
        if (SEED_DEMO) setGa4({ status: 'ok', data: demoSiteMetrics(range.from, range.to), demo: true });
        else setGa4({ status: 'error', error: message(e) });
      });
    return () => { live = false; };
  }, [period, range.from, range.to]);

  useEffect(() => {
    let live = true;
    setClarity({ status: 'loading' });
    setSessions({ status: 'loading' });
    loadClarity(range.from, range.to)
      .then((r) => { if (live) setClarity(r.configured ? { status: 'ok', data: r } : { status: 'off' }); })
      .catch((e: unknown) => {
        if (!live) return;
        const demo = demoClarity();
        if (SEED_DEMO && demo.configured) setClarity({ status: 'ok', data: demo, demo: true });
        else setClarity({ status: 'error', error: message(e) });
      });
    loadSessions(range.from, range.to)
      .then((r) => { if (live) setSessions({ status: 'ok', data: r.sessions ?? [], truncated: r.truncated }); })
      .catch((e: unknown) => {
        if (!live) return;
        if (SEED_DEMO) setSessions({ status: 'ok', data: demoSessions(), demo: true });
        else setSessions({ status: 'error', error: message(e) });
      });
    return () => { live = false; };
  }, [range.from, range.to]);

  return { ga4, clarity, sessions, range };
}

/** GA4 de exemplo para o admin sem API (VITE_SEED_DEMO): números inventados, a tela marca como exemplo. */
export function demoSiteMetrics(from: string, to: string): SiteMetrics {
  const daily: SiteMetrics['daily'] = [];
  const end = Date.parse(to + 'T12:00:00Z');
  const start = Math.max(Date.parse(from + 'T12:00:00Z'), end - 89 * 86_400_000);
  for (let t = start, i = 0; t <= end; t += 86_400_000, i++) {
    const sessions = Math.round(140 + 40 * Math.sin(i / 4) + ((i * 53) % 37));
    daily.push({ date: new Date(t).toISOString().slice(0, 10), sessions, users: Math.round(sessions * 0.82) });
  }
  const sum = (k: 'sessions' | 'users') => daily.reduce((n, d) => n + d[k], 0);
  return {
    configured: true, period: 'demo', from, to, fetchedAt: new Date().toISOString(),
    totals: { sessions: sum('sessions'), users: sum('users'), newUsers: Math.round(sum('users') * 0.7), views: Math.round(sum('sessions') * 2.3), engagementRate: 0.61, avgSessionSeconds: 98 },
    previous: { sessions: Math.round(sum('sessions') * 0.88), users: Math.round(sum('users') * 0.9), newUsers: 0, views: 0, engagementRate: 0.57, avgSessionSeconds: 91 },
    daily,
    pages: [
      { path: '/', title: 'Kalidash', views: 4210, users: 2380 },
      { path: '/diagnostico', title: 'Diagnóstico de IA', views: 1630, users: 1190 },
      { path: '/blog/como-calcular-roi-de-ia', title: 'Como calcular o ROI de IA', views: 980, users: 870 },
      { path: '/blog', title: 'Blog', views: 720, users: 540 },
      { path: '/servicos', title: 'Serviços', views: 410, users: 330 },
    ],
    channels: [
      { label: 'Organic Search', sessions: 5120 }, { label: 'Paid Social', sessions: 3310 }, { label: 'Direct', sessions: 2460 },
      { label: 'Organic Social', sessions: 1180 }, { label: 'Referral', sessions: 640 },
    ],
    sources: [{ label: 'google / organic', sessions: 5020 }, { label: 'instagram / paid', sessions: 2900 }],
  };
}

import type { Lead } from '../../../shared/domain.ts';
import { channelOf } from './channels.ts';
import type { Channel } from './channels.ts';

// Sessões do site (01/12): cada visita gravada pelo rastreador do site (apps/site/src/lib/sessionTracker.ts) na API
// (apps/api/site_sessions.go). Aqui ficam o formato, o canal da visita (a mesma regra dos leads, channels.ts) e as
// contas da aba Sessões. Sem React e sem imports de valor fora de channels.ts: testável com `node --test`.

export type SessionStep = 'visita' | 'cta' | 'formulario' | 'enviou';
export type SessionPage = { path: string; title?: string; at: string; secs: number };
export type SessionEvent = { name: string; at: string; path?: string; data?: Record<string, string> };

export type SiteSession = {
  id: string;
  visitorId: string;
  newVisitor: boolean;
  startedAt: string;
  lastSeenAt: string;
  device: string;
  browser: string;
  landingPath: string;
  referrer: string;
  /** utm_* e gclid/gbraid/wbraid/fbclid ("1") da primeira página com campanha */
  origin: Record<string, string>;
  pages: SessionPage[] | null;
  events: SessionEvent[] | null;
  step: SessionStep;
  formName: string;
  formStep: string;
  converted: '' | 'lead' | 'signup';
  leadEventId: string;
  durationSecs: number;
  live: boolean;
};

export type OtherVisit = { id: string; startedAt: string; pageCount: number; step: SessionStep; converted: string };

export const STEPS: { id: SessionStep; label: string }[] = [
  { id: 'visita', label: 'Visitou' },
  { id: 'cta', label: 'Clicou num CTA' },
  { id: 'formulario', label: 'Começou um formulário' },
  { id: 'enviou', label: 'Enviou' },
];
const stepIdx = (s: SessionStep) => Math.max(0, STEPS.findIndex((x) => x.id === s));

/** Nomes dos formulários do site (data-track-form), para a tela. */
const FORM_LABEL: Record<string, string> = {
  diagnostico: 'Diagnóstico (página)',
  home_diagnostico: 'Diagnóstico (home)',
  newsletter_topo: 'Newsletter · topo do artigo',
  newsletter_artigo: 'Newsletter · fim do artigo',
  newsletter_blog: 'Newsletter · página do blog',
  newsletter_material: 'Material gratuito',
  material_codigo: 'Código de material',
  material: 'Material (formulário de acesso)',
};
export function formLabel(form: string): string {
  if (!form) return '';
  if (FORM_LABEL[form]) return FORM_LABEL[form];
  if (form.startsWith('blog-newsletter-material')) return 'Material gratuito';
  if (form.startsWith('blog-newsletter')) return 'Newsletter';
  return form.replace(/[_-]+/g, ' ');
}

const STEP_LABEL: Record<string, string> = { contato: 'Contato', empresa: 'Empresa', objetivos: 'Objetivos' };
export const formStepLabel = (step: string) => STEP_LABEL[step] ?? step;

/** Canal da visita: a origem gravada vira a atribuição de um lead do site, e a regra é a mesma dos leads. */
export function sessionChannel(s: Pick<SiteSession, 'origin' | 'referrer' | 'landingPath'>): Channel {
  const attribution: Record<string, string> = { ...s.origin };
  if (s.referrer) attribution.referrer = s.referrer;
  const lead = { origin: 'INBOUND', sourceName: '', customData: { attribution } } as unknown as Pick<Lead, 'origin' | 'customData' | 'sourceName'>;
  return channelOf(lead, 'last');
}

/** Lead parcial: começou um formulário (passou do foco no primeiro campo) e não enviou. */
/** Clicou mesmo num CTA: quem foi direto ao formulário passa desta etapa sem ter clicado. */
export const clickedCta = (s: Pick<SiteSession, 'step' | 'events'>) => s.step === 'cta' || !!s.events?.some((e) => e.name === 'cta_click');
export const isPartial = (s: Pick<SiteSession, 'step' | 'converted'>) => s.step === 'formulario' && !s.converted;
export const campaignOfSession = (s: Pick<SiteSession, 'origin'>) => s.origin.utm_campaign || '';

export type SessionFilter = 'todas' | 'parciais' | 'convertidas' | 'ao-vivo';
export function filterSessions(list: SiteSession[], f: SessionFilter, channelKey = ''): SiteSession[] {
  return list.filter((s) => {
    if (channelKey && sessionChannel(s).key !== channelKey) return false;
    if (f === 'parciais') return isPartial(s);
    if (f === 'convertidas') return !!s.converted;
    if (f === 'ao-vivo') return s.live;
    return true;
  });
}

export type ChannelRow = { key: string; label: string; group: Channel['group']; sessions: number; cta: number; forms: number; sent: number };
export type SessionStats = {
  sessions: number;
  visitors: number;
  newVisitors: number;
  /** média de segundos por visita, só das que tiveram mais de uma página ou algum tempo */
  avgSecs: number;
  pagesPerSession: number;
  /** visitas com uma página só e menos de 10 segundos */
  bounces: number;
  /** visitas com clique num CTA de verdade (sem as que pularam direto para o formulário) */
  ctaClicks: number;
  funnel: { id: SessionStep; label: string; reached: number }[];
  partial: number;
  live: number;
  channels: ChannelRow[];
  campaigns: { key: string; sessions: number; sent: number }[];
  landings: { key: string; sessions: number; sent: number }[];
  forms: { key: string; started: number; sent: number }[];
  devices: { key: string; sessions: number }[];
};

function bump<T extends { key: string }>(map: Map<string, T>, key: string, make: () => T, f: (row: T) => void) {
  let row = map.get(key);
  if (!row) { row = make(); map.set(key, row); }
  f(row);
}

/**
 * Formulários que a visita começou e se cada um foi enviado. `formName` guarda só o último; a visita que assinou a
 * newsletter e depois abriu o diagnóstico tem os dois nos eventos.
 */
function formsOf(s: SiteSession): Map<string, boolean> {
  const out = new Map<string, boolean>();
  let last = '';
  let sentAny = false;
  for (const e of s.events ?? []) {
    const form = e.data?.form || '';
    if (form && (e.name === 'form_start' || e.name === 'form_step' || e.name === 'form_submit')) {
      last = form;
      if (!out.has(form)) out.set(form, false);
    } else if (e.name === 'lead' || e.name === 'signup') {
      const done = form || last;
      if (done) { out.set(done, true); sentAny = true; }
    }
  }
  if (!out.size && s.formName) out.set(s.formName, !!s.converted);
  else if (s.converted && !sentAny && s.formName) out.set(s.formName, true);
  return out;
}

export function sessionStats(list: SiteSession[]): SessionStats {
  const visitors = new Set<string>();
  const newVisitors = new Set<string>();
  const reached = STEPS.map(() => 0);
  let ctaClicks = 0;
  const channels = new Map<string, ChannelRow>();
  const campaigns = new Map<string, { key: string; sessions: number; sent: number }>();
  const landings = new Map<string, { key: string; sessions: number; sent: number }>();
  const forms = new Map<string, { key: string; started: number; sent: number }>();
  const devices = new Map<string, { key: string; sessions: number }>();
  let secs = 0;
  let pages = 0;
  let bounces = 0;
  let partial = 0;
  let live = 0;
  for (const s of list) {
    if (s.visitorId) visitors.add(s.visitorId);
    if (s.visitorId && s.newVisitor) newVisitors.add(s.visitorId);
    const n = s.pages?.length ?? 0;
    pages += n;
    secs += s.durationSecs;
    if (n <= 1 && s.durationSecs < 10) bounces++;
    const idx = stepIdx(s.step);
    for (let i = 0; i <= idx; i++) reached[i]++;
    const cta = clickedCta(s);
    if (cta) ctaClicks++;
    if (isPartial(s)) partial++;
    if (s.live) live++;
    const sent = s.converted ? 1 : 0;
    const c = sessionChannel(s);
    bump(channels, c.key, () => ({ key: c.key, label: c.label, group: c.group, sessions: 0, cta: 0, forms: 0, sent: 0 }), (r) => {
      r.sessions++;
      if (cta) r.cta++;
      if (idx >= 2) r.forms++;
      r.sent += sent;
    });
    const camp = campaignOfSession(s);
    if (camp) bump(campaigns, camp, () => ({ key: camp, sessions: 0, sent: 0 }), (r) => { r.sessions++; r.sent += sent; });
    const landing = s.landingPath || '/';
    bump(landings, landing, () => ({ key: landing, sessions: 0, sent: 0 }), (r) => { r.sessions++; r.sent += sent; });
    for (const [form, done] of formsOf(s)) bump(forms, form, () => ({ key: form, started: 0, sent: 0 }), (r) => { r.started++; if (done) r.sent++; });
    const dev = s.device || 'desconhecido';
    bump(devices, dev, () => ({ key: dev, sessions: 0 }), (r) => { r.sessions++; });
  }
  const desc = <T,>(map: Map<string, T>, by: (r: T) => number) => [...map.values()].sort((a, b) => by(b) - by(a));
  return {
    sessions: list.length,
    visitors: visitors.size,
    newVisitors: newVisitors.size,
    avgSecs: list.length ? Math.round(secs / list.length) : 0,
    pagesPerSession: list.length ? pages / list.length : 0,
    bounces,
    ctaClicks,
    // O funil é acumulado: quem foi direto ao formulário conta na etapa do CTA, e o nome diz isso.
    funnel: STEPS.map((st, i) => ({ id: st.id, label: st.id === 'cta' ? 'Clicou em CTA ou foi além' : st.label, reached: reached[i] })),
    partial,
    live,
    channels: desc(channels, (r) => r.sessions),
    campaigns: desc(campaigns, (r) => r.sessions),
    landings: desc(landings, (r) => r.sessions),
    forms: desc(forms, (r) => r.started),
    devices: desc(devices, (r) => r.sessions),
  };
}

/** "3 min 20 s", "45 s", "1 h 05 min". */
export function duration(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, '0')} s` : ''}`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
}

export type TimelineItem =
  | { kind: 'page'; at: string; path: string; title?: string; secs: number }
  | { kind: 'event'; at: string; name: string; path?: string; data?: Record<string, string> };

/** Linha do tempo da ficha: páginas e eventos na ordem em que aconteceram. */
export function timeline(s: Pick<SiteSession, 'pages' | 'events'>): TimelineItem[] {
  const items: TimelineItem[] = [
    ...(s.pages ?? []).map((p) => ({ kind: 'page' as const, at: p.at, path: p.path, title: p.title, secs: p.secs })),
    ...(s.events ?? []).map((e) => ({ kind: 'event' as const, at: e.at, name: e.name, path: e.path, data: e.data })),
  ];
  // Mesmo instante: a página vem antes do que aconteceu nela.
  return items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === 'page' ? -1 : 1) - (b.kind === 'page' ? -1 : 1));
}

/** O que um evento da linha do tempo diz, em português. */
export function describeEvent(e: { name: string; data?: Record<string, string> }): string {
  const d = e.data ?? {};
  switch (e.name) {
    case 'cta_click': return `Clicou em “${d.label || d.href || 'CTA'}”${d.href && d.label ? ` (${d.href})` : ''}`;
    case 'scroll': return `Rolou ${d.depth ?? '?'}% da página`;
    case 'form_start': return `Começou o formulário ${formLabel(d.form ?? '')}`;
    case 'form_step': return `Chegou à etapa ${formStepLabel(d.step ?? '')} do formulário ${formLabel(d.form ?? '')}`;
    case 'form_error': return `Erro de preenchimento em ${(d.field ?? '').split(',').filter(Boolean).join(', ') || 'algum campo'}`;
    case 'form_submit': return `Enviou o formulário ${formLabel(d.form ?? '')}`;
    case 'lead': return `Virou lead (${formLabel(d.form ?? '')})`;
    case 'signup': return `Inscreveu-se (${formLabel(d.form ?? '')})`;
    default: return e.name;
  }
}

/** Sessões de exemplo para o admin sem API (VITE_SEED_DEMO=1): a tela mostra como fica, com aviso. */
export function demoSessions(now = Date.now()): SiteSession[] {
  const iso = (ms: number) => new Date(ms).toISOString();
  const make = (i: number, o: Partial<SiteSession>): SiteSession => {
    const start = now - (i * 47 + 3) * 60_000;
    const pages = o.pages ?? [{ path: o.landingPath ?? '/', title: 'Kalidash', at: iso(start), secs: 40 }];
    const dur = o.durationSecs ?? pages.reduce((x, p) => x + p.secs, 0);
    return {
      id: `s_demo${String(i).padStart(10, '0')}`, visitorId: `v_demo${String(i % 7).padStart(10, '0')}`, newVisitor: i % 3 !== 0,
      startedAt: iso(start), lastSeenAt: iso(start + dur * 1000), device: i % 2 ? 'celular' : 'computador', browser: i % 2 ? 'Instagram (app)' : 'Chrome',
      landingPath: pages[0].path, referrer: '', origin: {}, events: [], step: 'visita', formName: '', formStep: '', converted: '', leadEventId: '',
      durationSecs: dur, live: false, ...o, pages,
    };
  };
  const t = (min: number) => iso(now - min * 60_000);
  return [
    make(0, {
      live: true, origin: { utm_source: 'instagram', utm_medium: 'social', utm_campaign: 'agentes_dezembro' }, step: 'formulario', formName: 'diagnostico', formStep: 'empresa',
      lastSeenAt: t(1), durationSecs: 260,
      pages: [{ path: '/blog/agentes-de-ia', title: 'Agentes de IA na operação', at: t(5), secs: 150 }, { path: '/diagnostico', title: 'Diagnóstico', at: t(2.5), secs: 110 }],
      events: [
        { name: 'scroll', at: t(4), path: '/blog/agentes-de-ia', data: { depth: '75' } },
        { name: 'cta_click', at: t(2.6), path: '/blog/agentes-de-ia', data: { label: 'Quero o diagnóstico', href: '/diagnostico' } },
        { name: 'form_start', at: t(2.2), path: '/diagnostico', data: { form: 'diagnostico' } },
        { name: 'form_step', at: t(1.5), path: '/diagnostico', data: { form: 'diagnostico', step: 'empresa' } },
      ],
    }),
    make(1, {
      origin: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'diagnostico_search', gclid: '1' }, step: 'enviou', formName: 'diagnostico', formStep: 'objetivos', converted: 'lead', leadEventId: 'evt_demo1',
      pages: [{ path: '/', title: 'Kalidash', at: t(50), secs: 70 }, { path: '/diagnostico', title: 'Diagnóstico', at: t(48.8), secs: 190 }],
      events: [
        { name: 'cta_click', at: t(48.9), path: '/', data: { label: 'Agendar diagnóstico', href: '/diagnostico', placement: 'hero' } },
        { name: 'form_start', at: t(48.5), path: '/diagnostico', data: { form: 'diagnostico' } },
        { name: 'lead', at: t(45.7), path: '/diagnostico', data: { form: 'diagnostico', event_id: 'evt_demo1' } },
      ],
    }),
    make(2, { referrer: 'https://www.google.com/', landingPath: '/blog/ia-no-financeiro', pages: [{ path: '/blog/ia-no-financeiro', title: 'IA no financeiro', at: t(97), secs: 210 }], step: 'formulario', formName: 'newsletter_artigo' }),
    make(3, { origin: { utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'agentes_dezembro' }, step: 'enviou', converted: 'signup', formName: 'newsletter_topo' }),
    make(4, { referrer: 'https://www.linkedin.com/' }),
    make(5, {}),
    make(6, { origin: { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'edicao_12' }, step: 'cta' }),
    make(7, { origin: { fbclid: '1' }, referrer: 'https://l.instagram.com/' }),
  ];
}

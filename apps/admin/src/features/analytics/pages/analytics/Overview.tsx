import { Suspense, lazy, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { Delta } from '../../../../shared/components/Delta';
import { changeRatio } from '../../../../shared/lib/format';
import { dayBR } from '../../../../shared/lib/day';
import { ChartFallback } from '../../../../shared/components/ChartFallback';
import { unitFor } from '../../lib/analyticsSeries';
import type { Point, Unit } from '../../lib/analyticsSeries';
import { readout } from '../../lib/acquisitionMetrics';
import { costPer, roas } from '../../lib/spend';
import { BarList } from '../../components/parts';
import { money, moneyOrDash, pct, share, times } from '../../components/format';
import { BrandLogo, ChannelLogo, SiteLogo } from '../../components/SourceLogo';
import { friction, summarizeClarity } from '../../lib/clarity';
import type { ClarityPage } from '../../lib/clarity';
import { duration, sessionStats } from '../../lib/sessions';
import type { SiteSession } from '../../lib/sessions';
import type { SiteMetrics } from '../../../dashboard/components/widgets';
import type { Acquisition } from './useAcquisition';
import { useSiteSources } from './useSiteSources';
import type { SiteSources } from './useSiteSources';

const TrendChart = lazy(() => import('../../components/TrendChart'));

// Visão geral do Analytics (01/12): o site primeiro. Quantas visitas e de onde (Google Analytics, com o histórico
// desde que foi instalado; sem ele, o nosso rastreador), como as pessoas usam as páginas (Microsoft Clarity), até
// onde a visita chega (rastreador de sessões: CTA, formulário, envio) e, no fim, o que cada canal gerou em leads,
// pipeline e receita. Os leads em si ficam na Dashboard e no CRM.

const DAY = 86_400_000;

// Canais padrão do GA4 e do Clarity, em português.
const CHANNEL_PT: Record<string, string> = {
  'organic search': 'Busca orgânica', 'paid search': 'Busca paga', direct: 'Direto', 'organic social': 'Social orgânico',
  'paid social': 'Social pago', referral: 'Sites que indicam', email: 'E-mail', unassigned: 'Sem classificação',
  'organic video': 'Vídeo orgânico', 'paid video': 'Vídeo pago', display: 'Display', 'cross-network': 'Várias redes (Google)',
  'organic shopping': 'Shopping orgânico', 'paid shopping': 'Shopping pago', affiliates: 'Afiliados', sms: 'SMS',
  'paid other': 'Outros pagos', 'mobile push notifications': 'Notificações push', 'ai assistant': 'Assistentes de IA', other: 'Outros', social: 'Social', search: 'Busca',
};
const channelPT = (label: string) => CHANNEL_PT[label.trim().toLowerCase()] ?? label;

/**
 * Pontos do gráfico a partir de contagens por dia (AAAA-MM-DD), em blocos de `unit`. Os blocos são contados a partir do
 * fim, para o último ser sempre cheio (antes, um mês de 1 dia no fim parecia uma queda); o primeiro pode ser parcial.
 */
function dayPoints(byDay: Map<string, number>, from: string, to: string, unit: Unit): Point[] {
  const start = Date.parse(from + 'T12:00:00Z');
  const end = Date.parse(to + 'T12:00:00Z');
  if (!(end >= start)) return [];
  const size = unit === 'day' ? 1 : unit === 'week' ? 7 : 30;
  const out: Point[] = [];
  for (let last = end; last >= start; last -= size * DAY) {
    let n = 0;
    const t = Math.max(last - (size - 1) * DAY, start);
    for (let d = t; d <= last; d += DAY) n += byDay.get(new Date(d).toISOString().slice(0, 10)) ?? 0;
    out.push({ start: t, end: last, current: n, previous: null });
  }
  return out.reverse();
}

type Traffic = {
  source: 'ga4' | 'tracker';
  demo: boolean;
  visits: number; visitors: number; engagement: number | null; avgSecs: number | null;
  prev: { visits: number; visitors: number; engagement: number | null; avgSecs: number | null } | null;
  daily: { visits: Map<string, number>; visitors: Map<string, number> };
  from: string; to: string;
  channels: { key: string; label: string; value: number; icon?: ReactNode }[];
  pages: { key: string; label: string; sub?: string; value: number }[];
};

function fromGA4(m: SiteMetrics, demo: boolean, range: SiteSources['range']): Traffic {
  const visits = new Map<string, number>(), visitors = new Map<string, number>();
  for (const d of m.daily) { visits.set(d.date, d.sessions); visitors.set(d.date, d.users); }
  // "Tudo" no GA4 começa no primeiro dia com dado; o gráfico também.
  const first = m.daily[0]?.date;
  return {
    source: 'ga4', demo,
    visits: m.totals.sessions, visitors: m.totals.users, engagement: m.totals.engagementRate, avgSecs: m.totals.avgSessionSeconds,
    prev: m.previous ? { visits: m.previous.sessions, visitors: m.previous.users, engagement: m.previous.engagementRate, avgSecs: m.previous.avgSessionSeconds } : null,
    daily: { visits, visitors },
    from: m.period === 'all' && first ? first : m.from || range.from, to: m.to || range.to,
    channels: m.channels.map((c) => ({ key: c.label, label: channelPT(c.label), value: c.sessions })),
    pages: m.pages.map((p) => ({ key: p.path, label: p.path, sub: p.title && p.title !== p.path ? p.title : undefined, value: p.views })),
  };
}

function fromTracker(list: SiteSession[], demo: boolean, range: SiteSources['range']): Traffic {
  const st = sessionStats(list);
  const visits = new Map<string, number>(), seen = new Map<string, Set<string>>();
  for (const s of list) {
    const d = dayBR(Date.parse(s.startedAt));
    visits.set(d, (visits.get(d) ?? 0) + 1);
    const set = seen.get(d) ?? new Set<string>();
    set.add(s.visitorId || s.id);
    seen.set(d, set);
  }
  const visitors = new Map([...seen].map(([d, set]) => [d, set.size]));
  const firstDay = list.length ? dayBR(Math.min(...list.map((s) => Date.parse(s.startedAt)))) : range.to;
  return {
    source: 'tracker', demo,
    visits: st.sessions, visitors: st.visitors, engagement: st.sessions ? 1 - st.bounces / st.sessions : null, avgSecs: st.sessions ? st.avgSecs : null,
    prev: null, daily: { visits, visitors },
    from: firstDay > range.from ? firstDay : range.from, to: range.to,
    channels: st.channels.map((c) => ({ key: c.key, label: c.label, value: c.sessions, icon: <ChannelLogo channel={c.key} name={c.label} /> })),
    pages: st.landings.map((l) => ({ key: l.key, label: l.key, sub: l.sent ? `${l.sent} enviaram` : undefined, value: l.sessions })),
  };
}

export default function Overview({ a, go }: { a: Acquisition; go: (path: string) => void }) {
  const src = useSiteSources(a.period);
  const [metric, setMetric] = useState<'visits' | 'visitors'>('visits');

  const traffic = useMemo<Traffic | null>(() => {
    if (src.ga4.status === 'ok') return fromGA4(src.ga4.data, !!src.ga4.demo, src.range);
    if (src.ga4.status === 'loading') return null;
    if (src.sessions.status === 'ok') return fromTracker(src.sessions.data, !!src.sessions.demo, src.range);
    return null;
  }, [src.ga4, src.sessions, src.range]);
  // Visitante é gente única: somar os dias de uma semana contaria a mesma pessoa várias vezes, então fica sempre por dia.
  const unit: Unit = metric === 'visitors' || !traffic ? 'day' : unitFor(Date.parse(traffic.to) - Date.parse(traffic.from));
  const points = useMemo(() => (traffic ? dayPoints(traffic.daily[metric], traffic.from, traffic.to, unit) : []), [traffic, metric, unit]);
  const stats = useMemo(() => (src.sessions.status === 'ok' ? sessionStats(src.sessions.data) : null), [src.sessions]);

  const loading = !traffic && (src.ga4.status === 'loading' || src.sessions.status === 'loading');
  const label = metric === 'visits' ? 'Visitas' : 'Visitantes';

  return (
    <>
      <section className="an-panel" aria-label="Visitas ao site">
        <div className="an-metrics an-metrics-static">
          <MetricTab on={metric === 'visits'} pick={() => setMetric('visits')} label="Visitas" value={traffic?.visits} prev={traffic?.prev?.visits} hasPrev={!!traffic?.prev} />
          <MetricTab on={metric === 'visitors'} pick={() => setMetric('visitors')} label="Visitantes" value={traffic?.visitors} prev={traffic?.prev?.visitors} hasPrev={!!traffic?.prev} />
          <div className="an-metric">
            <span className="an-metric-label">{traffic?.source === 'ga4' ? 'Visitas engajadas' : 'Ficaram mais de 10 s'}</span>
            <span className="an-metric-value">{traffic ? pct(traffic.engagement) : '—'}</span>
            {traffic?.prev && <Delta value={changeRatio(traffic.engagement ?? 0, traffic.prev.engagement ?? undefined)} hasPrevious />}
          </div>
          <div className="an-metric">
            <span className="an-metric-label">Tempo médio</span>
            <span className="an-metric-value">{traffic?.avgSecs != null ? duration(traffic.avgSecs) : '—'}</span>
            {traffic?.prev && <Delta value={changeRatio(traffic.avgSecs ?? 0, traffic.prev.avgSecs ?? undefined)} hasPrevious />}
          </div>
        </div>
        {loading ? <ChartFallback className="an-chart-wait" /> : traffic ? (
          <Suspense fallback={<ChartFallback className="an-chart-wait" />}>
            <TrendChart points={points} unit={unit} label={label} isMoney={false} height={240} />
          </Suspense>
        ) : <p className="an-note">Não consegui ler as visitas: {src.sessions.status === 'error' ? src.sessions.error : 'sem dados'}.</p>}
        <TrafficSource src={src} traffic={traffic} />
      </section>

      {traffic && (
        <section className="an-panel an-split" aria-label="Origem e páginas">
          <div>
            <h2 className="an-split-title">De onde vêm</h2>
            <BarList empty="Nenhuma visita no período." head={['Canal', 'Visitas']}
              rows={traffic.channels.slice(0, 7).map((c) => ({ ...c, display: c.value.toLocaleString('pt-BR') }))} />
          </div>
          <div>
            <h2 className="an-split-title">{traffic.source === 'ga4' ? 'Páginas mais vistas' : 'Páginas de entrada'}</h2>
            <BarList empty="Nenhuma página no período." head={['Página', traffic.source === 'ga4' ? 'Visualizações' : 'Visitas']}
              rows={traffic.pages.slice(0, 7).map((p) => ({ ...p, icon: <SiteLogo />, display: p.value.toLocaleString('pt-BR') }))} />
          </div>
        </section>
      )}

      {stats && stats.sessions > 0 && (
        <section className="an-journey" aria-label="Do clique ao envio">
          <header>
            <h2>Até onde a visita chega</h2>
            <button type="button" className="an-link" onClick={() => go('sessoes')}>Ver as visitas <ArrowRight size={14} /></button>
          </header>
          <ol>
            {stats.funnel.map((st, i) => (
              <li key={st.id}>
                <span className="an-journey-label">{st.label}</span>
                <strong>{st.reached.toLocaleString('pt-BR')}</strong>
                <span className="an-sub">{i === 0 ? 'visitas' : `${share(st.reached, stats.funnel[i - 1].reached)} da etapa anterior`}</span>
              </li>
            ))}
          </ol>
          <p className="an-sub">
            {stats.partial ? `${stats.partial} ${stats.partial === 1 ? 'pessoa começou um formulário e não enviou' : 'pessoas começaram um formulário e não enviaram'}. ` : ''}
            Rastreador de sessões do site{src.sessions.status === 'ok' && src.sessions.demo ? ' (exemplo, sem a API)' : ', no ar desde 01/12/2026'}.
            {src.sessions.status === 'ok' && src.sessions.truncated && ' O período tem mais de 3.000 visitas: os números contam as 3.000 mais recentes. Escolha um período menor para ver tudo.'}
          </p>
        </section>
      )}

      <Behavior src={src} />

      <Results a={a} go={go} />
    </>
  );
}

function MetricTab({ on, pick, label, value, prev, hasPrev }: { on: boolean; pick: () => void; label: string; value?: number; prev?: number; hasPrev: boolean }) {
  return (
    <button type="button" className="an-metric" aria-pressed={on} onClick={pick} title={`Ver ${label.toLowerCase()} no gráfico`}>
      <span className="an-metric-label">{label}</span>
      <span className="an-metric-value">{value === undefined ? '—' : value.toLocaleString('pt-BR')}</span>
      {hasPrev && value !== undefined && <Delta value={changeRatio(value, prev)} hasPrevious />}
    </button>
  );
}

/** De onde vieram os números do painel, e o que falta para o histórico completo. */
function TrafficSource({ src, traffic }: { src: SiteSources; traffic: Traffic | null }) {
  if (!traffic) return null;
  if (traffic.source === 'ga4') {
    return (
      <p className="an-note an-source">
        <BrandLogo provider="ga4" name="Google Analytics" size={16} />
        {traffic.demo ? 'Google Analytics (exemplo, sem a API).' : 'Google Analytics 4. Comparação com o período anterior de mesmo tamanho.'}
      </p>
    );
  }
  // Ligado, mas a leitura falhou agora: é outro problema, e não se resolve com o passo a passo de ligar.
  if (src.ga4.status === 'error') {
    return (
      <p className="an-note an-source">
        <SiteLogo /> O Google Analytics não respondeu agora ({src.ga4.error}). Estes números vêm do nosso rastreador de sessões, no ar desde 01/12/2026.
      </p>
    );
  }
  const why = src.ga4.status === 'off' ? src.ga4.reason : undefined;
  return (
    <div className="an-note an-source an-source-off">
      <p>
        <SiteLogo /> Estes números vêm do nosso rastreador de sessões, no ar desde 01/12/2026. O histórico anterior está no Google
        Analytics, que ainda não está ligado ao admin{why ? `: ${why}` : '.'}
      </p>
      <details className="an-setup">
        <summary>Como ligar o Google Analytics</summary>
        <ol>
          <li>No Google Cloud, crie uma conta de serviço, gere uma chave JSON e ative a <em>Google Analytics Data API</em> no mesmo projeto.</li>
          <li>No GA4, em Admin › Gerenciamento de acesso à propriedade, adicione o e-mail da conta de serviço como <strong>Leitor</strong>.</li>
          <li>No EasyPanel, na API, preencha <code>GA4_PROPERTY_ID</code> (o número da propriedade, em Admin › Detalhes da propriedade, não o G-…) e <code>GA4_SERVICE_ACCOUNT</code> (o JSON da chave inteiro) e reimplante.</li>
        </ol>
      </details>
    </div>
  );
}

const pctOrDash = (v: number | null) => (v === null ? '—' : pct(v));
const HIGH = 0.1; // 10% das sessões com o problema já merece olhar a gravação

/** Comportamento no site, das fotos diárias do Clarity. */
function Behavior({ src }: { src: SiteSources }) {
  const c = src.clarity;
  const sum = useMemo(() => (c.status === 'ok' ? summarizeClarity(c.data.days) : null), [c]);
  const head = (
    <header className="an-block-head">
      <div>
        <h2>Como as pessoas usam o site</h2>
        <p>Rolagem, tempo de atenção e os sinais de frustração que o Microsoft Clarity grava em cada sessão.</p>
      </div>
      <a className="an-link" href="https://clarity.microsoft.com/" target="_blank" rel="noreferrer">Abrir gravações no Clarity <ExternalLink size={13} /></a>
    </header>
  );
  if (c.status === 'loading') return <section className="an-block">{head}<ChartFallback className="an-block-wait" /></section>;
  if (c.status === 'error') return <section className="an-block">{head}<p className="an-none">Não consegui ler os dados do Clarity: {c.error}</p></section>;
  if (c.status === 'off') {
    return (
      <section className="an-block">
        {head}
        <div className="an-setup-panel">
          <p>O Clarity está gravando o site, mas o admin ainda não lê os números dele. Para trazer:</p>
          <ol>
            <li>No Clarity, abra o projeto do site › Settings › Data Export › <strong>Generate new API token</strong> (precisa ser admin do projeto).</li>
            <li>No EasyPanel, na API, crie a variável <code>CLARITY_API_TOKEN</code> com esse token e reimplante.</li>
          </ol>
          <p className="an-sub">A API do Clarity entrega só as últimas 72 horas. A partir do token, a API guarda um resumo por dia; o que aconteceu antes continua no painel do Clarity.</p>
        </div>
      </section>
    );
  }
  if (!sum || !sum.totals.days) {
    const err = c.data.sync?.error;
    return (
      <section className="an-block">
        {head}
        <p className="an-none">
          {err ? `A última leitura falhou: ${err}` : 'Clarity ligado. O primeiro resumo chega logo depois da meia-noite (as 24 horas do dia que terminou) e um novo a cada dia.'}
          {' '}O que aconteceu antes está no painel do Clarity.
        </p>
      </section>
    );
  }
  const t = sum.totals;
  const facts: { label: string; value: string; note: string; warn?: boolean }[] = [
    { label: 'Rolagem média', value: t.scrollDepth === null ? '—' : `${Math.round(t.scrollDepth)}%`, note: 'da página' },
    { label: 'Tempo ativo', value: t.activeSecs === null ? '—' : duration(t.activeSecs), note: t.totalSecs ? `de ${duration(t.totalSecs)} com a página aberta` : 'por sessão' },
    { label: 'Cliques de raiva', value: pctOrDash(t.rage), note: 'das sessões', warn: (t.rage ?? 0) >= HIGH },
    { label: 'Cliques sem efeito', value: pctOrDash(t.dead), note: 'das sessões', warn: (t.dead ?? 0) >= HIGH },
    { label: 'Voltaram logo', value: pctOrDash(t.quickback), note: 'das sessões', warn: (t.quickback ?? 0) >= HIGH },
    { label: 'Erros de script', value: pctOrDash(t.scriptErrors), note: 'das sessões', warn: (t.scriptErrors ?? 0) >= 0.05 },
  ];
  const pages = sum.pages.slice(0, 8);
  // Coluna que o Clarity não mandou em nenhuma página some (a quebra por página nem sempre traz todas as métricas).
  const cols = COLS.filter((k) => pages.some((p) => p[k] !== null));
  const span = sum.firstDay === sum.lastDay ? fmtDay(sum.firstDay) : `${fmtDay(sum.firstDay)} a ${fmtDay(sum.lastDay)}`;
  return (
    <section className="an-block">
      {head}
      <dl className="an-facts">
        {facts.map((f) => (
          <div key={f.label} data-warn={f.warn || undefined}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
            <dd className="an-sub">{f.note}</dd>
          </div>
        ))}
      </dl>
      {pages.length > 0 && (
        <div className="table-scroll">
          <table className="data-table an-table">
            <thead><tr><th>Página</th><th className="an-num">Sessões</th>{cols.map((k) => <th key={k} className="an-num">{COL_LABEL[k]}</th>)}</tr></thead>
            <tbody>
              {pages.map((p) => <PageRow key={p.url} p={p} cols={cols} />)}
            </tbody>
          </table>
        </div>
      )}
      <p className="an-sub an-block-foot">
        {c.demo ? 'Exemplo, sem a API. ' : ''}{t.sessions.toLocaleString('pt-BR')} sessões de pessoas em {t.days} {t.days === 1 ? 'dia' : 'dias'} ({span}), sem {t.botSessions.toLocaleString('pt-BR')} de robôs.
        {' '}Raiva: vários cliques seguidos no mesmo ponto. Sem efeito: clique em algo que não reage. Voltaram: saíram da página e voltaram em segundos.
      </p>
    </section>
  );
}

const fmtDay = (d: string | null) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') : '—');

type Col = 'rage' | 'dead' | 'quickback' | 'scrollDepth';
const COLS: Col[] = ['rage', 'dead', 'quickback', 'scrollDepth'];
const COL_LABEL: Record<Col, string> = { rage: 'Raiva', dead: 'Sem efeito', quickback: 'Voltaram', scrollDepth: 'Rolagem' };

function PageRow({ p, cols }: { p: ClarityPage; cols: Col[] }) {
  return (
    <tr data-friction={friction(p) >= HIGH || undefined}>
      <td><div className="an-cell"><SiteLogo /><code className="an-path">{p.url}</code></div></td>
      <td className="an-num">{p.sessions.toLocaleString('pt-BR')}</td>
      {cols.map((k) => k === 'scrollDepth'
        ? <td key={k} className="an-num">{p.scrollDepth === null ? '—' : `${Math.round(p.scrollDepth)}%`}</td>
        : <td key={k} className={`an-num${(p[k] ?? 0) >= HIGH ? ' an-warn' : ''}`}>{pctOrDash(p[k])}</td>)}
    </tr>
  );
}

/** O que cada canal gerou: leads, qualificados, pipeline e receita (coorte do período, atribuição escolhida). */
function Results({ a, go }: { a: Acquisition; go: (path: string) => void }) {
  const rows = [...a.channels].sort((x, y) => y.pipelineCents - x.pipelineCents || y.leads - x.leads);
  const logo = (key: string, name: string) => <ChannelLogo channel={key} name={name} domain={a.projectDomain.get(key)} />;
  return (
    <section className="an-block">
      <header className="an-block-head">
        <div>
          <h2>O que cada canal gerou</h2>
          {/* A leitura usa o mesmo recorte do resumo: com um canal escolhido, só ele (antes saía "Infinity%"). */}
          <p>{readout(a.s, a.channel ? a.channels.filter((c) => c.key === a.channel) : a.channels, a.q, money)}</p>
        </div>
        <button type="button" className="an-link" onClick={() => go('campanhas')}>Comparar campanhas <ArrowRight size={14} /></button>
      </header>
      {a.spendOn && (
        <dl className="an-facts an-facts-compact">
          <div><dt>Investimento em mídia</dt><dd>{a.spent === undefined ? '—' : money(a.spent)}</dd></div>
          <div><dt>Custo por qualificado</dt><dd>{moneyOrDash(a.paid ? costPer(a.spent, a.paid.qualified) : null)}</dd></div>
          <div><dt>Retorno</dt><dd>{a.paid ? times(roas(a.paid.wonCents, a.spent)) : '—'}</dd></div>
        </dl>
      )}
      {rows.length ? (
        <div className="table-scroll">
          <table className="data-table an-table">
            <thead><tr><th>Canal</th><th className="an-num">Leads</th><th className="an-num">Qualificados</th><th className="an-num">Pipeline</th><th className="an-num">Receita</th></tr></thead>
            <tbody>
              {rows.slice(0, 10).map((c) => {
                const pick = () => a.setChannel(a.channel === c.key ? '' : c.key);
                return (
                  <tr key={c.key} className="clickable" tabIndex={0} aria-selected={a.channel === c.key} onClick={pick}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>
                    <td><div className="an-cell">{logo(c.key, c.label)}<span className="cell-primary">{c.label}</span></div></td>
                    <td className="an-num">{c.leads}</td>
                    <td className="an-num">{c.qualified}</td>
                    <td className="an-num">{c.pipelineCents ? money(c.pipelineCents) : '—'}</td>
                    <td className="an-num">{c.wonCents ? money(c.wonCents) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="an-empty">Nenhum lead no período.</p>}
      <p className="an-sub an-block-foot">Leads criados no período e o que geraram depois. Clique num canal para filtrar as outras abas.</p>
    </section>
  );
}

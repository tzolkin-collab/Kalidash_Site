import { useCallback, useEffect, useRef, useState } from 'react';
import { ago, recentBuckets } from '../../lib/analyticsSeries';
import { fetchAllPages } from '../../../../shared/api/http';
import type { Lead } from '../../../../shared/domain';
import { attributionOf, channelOf } from '../../lib/channels';
import { accountDomain } from '../../lib/brandLogos';
import { useStore } from '../../../../shared/lib/store';
import { companiesStore } from '../../../crm/mocks/people';
import { ProviderLogo } from '../../../../shared/components/ProviderLogo';
import { ChannelLogo, NetworkLogo } from '../../components/SourceLogo';
import { useChannels } from '../../../traffic/lib/places';
import { networkImage } from '../../../traffic/lib/placeRules';
import type { Touch } from '../../lib/channels';
import { listLinks } from '../../../traffic/lib/campaignLinks';
import type { CampaignLink } from '../../../traffic/lib/campaignLinks';
import { ErrorBanner } from '../../../../shared/components/ui';
import { BarList, Card } from '../../components/parts';
import { LoadingState } from '../../../../shared/components/LoadingState';
import { SEED_DEMO } from '../../../../shared/lib/seedDemo';
import { loadLiveSessions } from '../../lib/analyticsApi';
import { demoSessions, duration, sessionChannel } from '../../lib/sessions';
import type { SiteSession } from '../../lib/sessions';
import SessionSheet from './SessionSheet';
import { StepBadge } from './StepBadge';

// Tempo real, relido a cada 15 s enquanto a aba está visível: quem está no site agora (sessões do nosso rastreador,
// lib/sessions.ts: mexeu no site nos últimos 5 minutos), os leads que o CRM registra e os cliques nos links curtos.

const EVERY = 15_000;

const fetchLeads = () => fetchAllPages<Lead>('/api/crm/leads');

function MinuteBars({ values, label, from }: { values: number[]; label: string; from: string }) {
  const max = Math.max(...values, 1);
  return (
    <figure className="an-live-chart">
      <div className="an-minibars an-minibars-tall" role="img" aria-label={label}>
        {values.map((n, i) => <span key={i} data-zero={!n || undefined} title={`${n}`} style={{ height: n ? `${(n / max) * 100}%` : undefined }} />)}
      </div>
      <figcaption><span>{from}</span><span>agora</span></figcaption>
    </figure>
  );
}

export default function Realtime({ touch, go }: { touch: Touch; go: (path: string) => void }) {
  const [companies] = useStore(companiesStore);
  const { channels } = useChannels();
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [links, setLinks] = useState<CampaignLink[]>([]);
  const [linksFailed, setLinksFailed] = useState(false);
  const [at, setAt] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const base = useRef<Map<string, number> | null>(null);
  const [clicks, setClicks] = useState<Map<string, number>>(new Map());
  // null: não deu para ler (API sem a rota de sessões ou sem permissão); a tela segue com leads e links.
  const [visitors, setVisitors] = useState<SiteSession[] | null>(null);
  const [visitorsDemo, setVisitorsDemo] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // Visitantes à parte: uma falha nos leads não esconde quem está no site.
      void loadLiveSessions().then((r) => r.sessions ?? []).catch(() => null).then((liveRead) => {
        if (liveRead === null && SEED_DEMO) {
          setVisitors(demoSessions().filter((x) => x.live));
          setVisitorsDemo(true);
        } else {
          setVisitors(liveRead);
        }
        setAt(Date.now());
      });
      const [l, read] = await Promise.all([fetchLeads(), listLinks({ counts: false }).catch(() => null)]);
      setLinksFailed(read === null);
      const k = read ?? [];
      if (read && !base.current) base.current = new Map(k.map((x) => [x.id, x.clicks]));
      setClicks(new Map(k.map((x) => [x.id, Math.max(0, x.clicks - (base.current?.get(x.id) ?? 0))])));
      setLeads(l.filter((x) => !x.archivedAt));
      setLinks(k);
      setAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'erro');
    }
  }, []);

  useEffect(() => {
    const tick = () => { if (!document.hidden) void load(); };
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(tick, EVERY);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [load]);

  const visitorsPanel = (
      <section className="an-panel an-visitors" aria-label="Pessoas no site agora">
        <div className="an-visitors-head">
          <div>
            <div className="an-metric-label">No site agora</div>
            <div className="an-live-value">{visitors ? visitors.length : '—'}</div>
          </div>
          <p className="an-sub">
            {visitors === null ? 'Não consegui ler as sessões do site (a API ainda sem a rota de sessões, ou sem permissão).'
              : visitorsDemo ? 'Exemplo: sem a API aqui.'
              : 'Quem mexeu no site nos últimos 5 minutos. Clique para ver a visita.'}
          </p>
        </div>
        {visitors && visitors.length > 0 && (
          <ul className="an-feed an-visitors-list">
            {visitors.map((v) => {
              const c = sessionChannel(v);
              const page = v.pages?.[v.pages.length - 1];
              return (
                <li key={v.id}>
                  <button type="button" className="an-visitor" onClick={() => setOpenId(v.id)}>
                    <ChannelLogo channel={c.key} name={c.label} size={28} />
                    <span className="an-feed-name">{page?.title || page?.path || v.landingPath || '/'}<small>{page?.path} · {c.label} · {v.device}</small></span>
                    <StepBadge s={v} />
                    <time dateTime={v.startedAt}>há {duration(Math.max(0, (at - Date.parse(v.startedAt)) / 1000))}</time>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
  );
  const sheet = openId && <SessionSheet id={openId} demo={visitorsDemo && visitors ? demoSessions() : undefined} onOpen={setOpenId} onClose={() => setOpenId(null)} />;

  if (!leads) {
    return (
      <>
        {visitors !== null && visitorsPanel}
        {error
          ? <ErrorBanner title="Não consegui ler os leads de agora" onRetry={() => void load()}>{error}</ErrorBanner>
          : <LoadingState prefix="Lendo" items={['os últimos registros', 'os leads de agora']} compact />}
        {sheet}
      </>
    );
  }

  const dates = leads.map((l) => l.createdAt);
  const minutes = recentBuckets(dates, 30, 60_000, at);
  const hours = recentBuckets(dates, 24, 3_600_000, at);
  const last30 = minutes.reduce((x, y) => x + y, 0);
  const last24 = hours.reduce((x, y) => x + y, 0);
  const sorted = [...leads].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const feed = sorted.slice(0, 8);
  const recent = sorted.filter((l) => at - Date.parse(l.createdAt) < 86_400_000);
  // Conta do lead: a empresa dele (site cadastrado) ou o domínio do e-mail corporativo.
  const account = (l: Lead) => {
    const company = companies.find((c) => c.id === l.companyId);
    return { name: company?.name ?? l.name, domain: accountDomain(company?.website, l.email) };
  };
  const channelDomain = (l: Lead) => { const x = attributionOf(l); return l.customData?.projectId ? accountDomain(x.page_url || x.landing_page) : undefined; };
  const byChannel = new Map<string, { label: string; n: number; domain?: string }>();
  for (const l of recent) {
    const c = channelOf(l, touch);
    byChannel.set(c.key, { label: c.label, n: (byChannel.get(c.key)?.n ?? 0) + 1, domain: channelDomain(l) });
  }
  const newClicks = [...clicks.values()].reduce((x, y) => x + y, 0);
  const clicked = [...links].filter((l) => l.clicks > 0).sort((a, b) => Date.parse(b.lastClickAt ?? '') - Date.parse(a.lastClickAt ?? '') || b.clicks - a.clicks).slice(0, 6);

  return (
    <>
      {error && <ErrorBanner title="A última leitura falhou" onRetry={() => void load()}>Mostrando os dados das {new Date(at).toLocaleTimeString('pt-BR')}.</ErrorBanner>}
      <p className="an-live"><span className="an-live-dot" data-off={!!error || undefined} />Atualiza a cada 15 segundos · última leitura às {new Date(at).toLocaleTimeString('pt-BR')}</p>

      {visitorsPanel}

      <section className="an-panel an-live-panel" aria-label="Leads nos últimos 30 minutos">
        <div>
          <div className="an-metric-label">Leads nos últimos 30 minutos</div>
          <div className="an-live-value">{last30}</div>
          <dl className="an-pairs">
            <div><dt>Últimas 24 horas</dt><dd>{last24}</dd></div>
            <div><dt>Cliques em links desde que abriu</dt><dd>{newClicks}</dd></div>
          </dl>
        </div>
        <div>
          <div className="an-metric-label">Por minuto</div>
          <MinuteBars values={minutes} label={`${last30} leads nos últimos 30 minutos, minuto a minuto`} from="há 30 min" />
          <div className="an-metric-label">Por hora</div>
          <MinuteBars values={hours} label={`${last24} leads nas últimas 24 horas, hora a hora`} from="há 24 h" />
        </div>
      </section>

      <div className="an-grid">
        <Card title="Últimos leads" note="Os mais recentes primeiro" action="Abrir leads" onAction={() => go('/leads')} span="half">
          {feed.length ? (
            <ul className="an-feed">
              {feed.map((l) => {
                const c = channelOf(l, touch);
                const acc = account(l);
                return (
                  <li key={l.id}>
                    <ProviderLogo name={acc.name} domain={acc.domain} size={32} />
                    <span className="an-feed-name">{l.name}<small><ChannelLogo channel={c.key} name={c.label} domain={channelDomain(l)} size={14} />{c.label}</small></span>
                    <time dateTime={l.createdAt}>{ago(l.createdAt, at)}</time>
                  </li>
                );
              })}
            </ul>
          ) : <p className="an-none">Nenhum lead ainda.</p>}
        </Card>
        <Card title="Canais nas últimas 24 horas">
          <BarList
            empty="Nenhum lead nas últimas 24 horas." head={['Canal', 'Leads']}
            rows={[...byChannel].sort((a, b) => b[1].n - a[1].n).map(([key, v]) => ({ icon: <ChannelLogo channel={key} name={v.label} domain={v.domain} />, key, label: v.label, value: v.n, display: String(v.n) }))}
          />
        </Card>
        <Card title="Links clicados" note="Total de cliques de cada link curto" action="Ver os links" onAction={() => go('/trafego/links')}>
          <BarList
            empty={linksFailed ? 'Não consegui ler os links (sem permissão ou a API não respondeu).' : 'Nenhum clique em link de divulgação ainda.'} head={['Link', 'Cliques']}
            rows={clicked.map((l) => ({
              key: l.id, label: l.label, icon: <NetworkLogo source={l.utm_source} name={l.utm_source} photo={networkImage(channels, l.utm_source)} />,
              sub: [clicks.get(l.id) ? `+${clicks.get(l.id)} agora há pouco` : '', l.lastClickAt ? `último ${ago(l.lastClickAt, at)}` : ''].filter(Boolean).join(' · ') || undefined,
              value: l.clicks, display: String(l.clicks),
            }))}
          />
        </Card>
      </div>
      <p className="an-note">Visitantes: as sessões do site gravadas pelo nosso rastreador (aba Sessões). Leads e cliques: o que o CRM e os links curtos registram.</p>
      {sheet}
    </>
  );
}

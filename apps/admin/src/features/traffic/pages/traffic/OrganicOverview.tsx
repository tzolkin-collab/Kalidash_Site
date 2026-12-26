import { Fragment, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { listLinks, loadLinkStats } from '../../lib/campaignLinks';
import { useChannels } from '../../lib/places';
import { networkImage } from '../../lib/placeRules';
import type { CampaignLink, LinkStats } from '../../lib/campaignLinks';
import { belongsTo, listCreatives } from '../../lib/creatives';
import type { Creative } from '../../lib/creatives';
import { ChannelCreatives } from './ChannelCreatives';
import { byCreative, byNetwork, conversion, inPeriod, isPaidLink, looseLinks, totals } from '../../lib/organicCompare';
import { FORMAT_LABEL, engagementRate, interactions } from '../../lib/instagram';
import type { IgReport } from '../../lib/instagram';
import { loadInstagram, savedIgAccount } from '../../lib/instagramApi';
import type { Point } from '../../../analytics/lib/analyticsSeries';
import { NetworkLogo } from '../../../analytics/components/SourceLogo';
import { MediaThumb } from '../../../../shared/components/MediaThumb';
import { Section } from '../../../analytics/components/parts';
import { PeriodPicker } from './PeriodPicker';
import { lastDays, spanDays } from '../../lib/period';
import { addDays, dayBR, todayBR } from '../../../../shared/lib/day';
import type { Period } from '../../lib/period';
import { Delta } from '../../../../shared/components/Delta';
import { changeRatio as change, changeTone, formatChange as signed, formatNumber as int, formatPct as pct } from '../../../../shared/lib/format';
import { EmptyState, ErrorBanner } from '../../../../shared/components/ui';
import { useShell } from '../../../../shared/lib/shell';
import { LoadingState } from '../../../../shared/components/LoadingState';
import { ChartFallback } from '../../../../shared/components/ChartFallback';

const TrendChart = lazy(() => import('../../../analytics/components/TrendChart'));

// Orgânico > Geral, no mesmo desenho do Analytics > Visão geral:
//   1. Quatro números do período (alcance e visitas do Instagram, cliques e leads dos links) com a variação contra o
//      período anterior; o escolhido vira o gráfico dia a dia, com o anterior tracejado.
//   2. Canais: tabela com links, cliques, leads e conversão; cada canal abre os lugares (bio, stories, DM…).
//   3. Posts publicados no período, pelo alcance.


type Metric = 'reach' | 'profileViews' | 'clicks' | 'leads' | 'signups';

const ratio = (a: number | undefined, b: number | undefined) => (a !== undefined && b ? a / b : null);
const at = (iso: string) => new Date(`${iso}T12:00:00`).getTime();
const short = (iso?: string) => (iso ? new Date(at(iso)).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');

/** Série do gráfico: os dias do período, cada um com o dia correspondente do período anterior. */
function points(cur: { day: string; value: number }[], prev: { day: string; value: number }[]): Point[] {
  return cur.map((d, i) => ({ start: at(d.day), end: at(d.day), current: d.value, previous: prev[i]?.value ?? null }));
}

export default function OrganicOverview() {
  const { navigate } = useShell();
  const [data, setData] = useState<{ links: CampaignLink[]; creatives: Creative[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<Period>(() => lastDays(28, todayBR()));
  const key = `${period.from}|${period.to}`;
  const [statsLoaded, setStatsLoaded] = useState<{ key: string; stats: LinkStats | null } | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [igLoaded, setIgLoaded] = useState<{ key: string; report: IgReport | null; error?: string } | null>(null);
  const [metric, setMetric] = useState<Metric | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { channels } = useChannels(); // fixos + lugares cadastrados pela equipe

  useEffect(() => {
    let live = true;
    Promise.all([listLinks(), listCreatives()])
      .then(([links, creatives]) => { if (live) { setData({ links, creatives }); setError(null); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    return () => { live = false; };
  }, [attempt]);
  useEffect(() => {
    let live = true;
    loadLinkStats(period)
      .then((r) => { if (live) { setStatsLoaded({ key, stats: r }); setStatsError(false); } })
      .catch(() => { if (live) { setStatsLoaded({ key, stats: null }); setStatsError(true); } });
    return () => { live = false; };
  }, [period, key, attempt]);
  useEffect(() => {
    let live = true;
    // O Instagram é complemento: se falhar, o resto da página continua.
    loadInstagram(savedIgAccount(), false, period)
      .then((r) => { if (live) setIgLoaded({ key, report: r }); })
      .catch((e: unknown) => { if (live) setIgLoaded({ key, report: null, error: e instanceof Error ? e.message : 'erro' }); });
    return () => { live = false; };
  }, [period, key]);

  // Só vale o Instagram lido para o período escolhido; enquanto o novo não chega, os números dele ficam em espera.
  const igReady = igLoaded?.key === key;
  // A contagem dos links também: antes, ao trocar o período, os cartões e a tabela mostravam o período anterior.
  const stats = statsLoaded?.key === key ? statsLoaded.stats : null;
  const statsWaiting = !statsError && !stats;
  const ig = igReady && igLoaded.report?.account ? igLoaded.report : null;
  const igError = igReady ? igLoaded.error ?? igLoaded.report?.error : undefined;
  const s = ig?.summary;
  const ps = ig?.previous;

  // Links de anúncio pago (presets Meta/Google/TikTok/YouTube Ads) ficam fora de Orgânico > Geral.
  const organicLinks = useMemo(() => (data ? data.links.filter((l) => !isPaidLink(l)) : []), [data]);
  // Enquanto a contagem do período não chega, a tabela fica vazia: os totais desde a criação não são do período.
  const current = useMemo(() => (data && stats ? inPeriod(organicLinks, stats.current) : statsWaiting ? [] : organicLinks), [data, organicLinks, stats, statsWaiting]);
  const previous = useMemo(() => (data && stats ? inPeriod(organicLinks, stats.previous) : null), [data, organicLinks, stats]);
  const networks = useMemo(() => byNetwork(channels, current), [channels, current]); // já na ordem da tabela
  // Peças com link (não todas as peças cadastradas): o "N links de M peças" do resumo.
  const loose = useMemo(() => (data ? looseLinks(organicLinks, data.creatives).length : 0), [data, organicLinks]);
  const pieces = useMemo(() => (data ? data.creatives.filter((c) => organicLinks.some((l) => belongsTo(l.utm_content, c.id))).length : 0), [data, organicLinks]);
  const prevNetworks = useMemo(() => (previous ? byNetwork(channels, previous) : null), [channels, previous]);
  const t = totals(networks);
  const pt = prevNetworks ? totals(prevNetworks) : null;

  // Pelo dia de publicação no Brasil e pelo período escolhido (o resumo da Meta termina ontem e deixava o post de hoje fora).
  const allPosts = useMemo(() => {
    if (!ig) return [];
    return ig.media.filter((p) => { const d = dayBR(Date.parse(p.timestamp)); return d >= period.from && d <= period.to; }).sort((a, b) => (b.reach ?? -1) - (a.reach ?? -1));
  }, [ig, period]);
  const posts = allPosts.slice(0, 6);
  // A API lê só os posts mais recentes: se o mais antigo deles é posterior ao início do período, pode faltar post.
  const oldest = ig?.media.length ? dayBR(Math.min(...ig.media.map((p) => Date.parse(p.timestamp)))) : '';
  const postsPartial = !!ig && ig.media.length >= 30 && oldest > period.from;

  const charts = useMemo((): Record<Metric, Point[] | null> => {
    const daily = stats?.daily ?? []; // API antiga não manda a série: fica sem gráfico, não quebra
    const half = daily.length / 2;
    const link = (k: 'clicks' | 'leads' | 'signups') => (daily.length
      ? points(daily.slice(half).map((d) => ({ day: d.day, value: d[k] ?? 0 })), daily.slice(0, half).map((d) => ({ day: d.day, value: d[k] ?? 0 })))
      : null);
    const reach = s?.daily?.length ? points(s.daily.map((d) => ({ day: d.day, value: d.reach })), (ps?.daily ?? []).map((d) => ({ day: d.day, value: d.reach }))) : null;
    return { reach, profileViews: null, clicks: link('clicks'), leads: link('leads'), signups: link('signups') };
  }, [stats, s, ps]);

  if (error) return <ErrorBanner title="Não foi possível carregar os links" onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>;
  if (!data) return <LoadingState items={['os links de divulgação', 'as peças', 'os canais']} />;

  const metrics: { id: Metric; label: string; value: number | undefined; prev: number | undefined; instagram?: boolean }[] = [
    { id: 'reach', label: 'Alcance no Instagram', value: s?.reach, prev: ps?.reach, instagram: true },
    { id: 'profileViews', label: 'Visitas ao perfil', value: s?.profileViews, prev: ps?.profileViews, instagram: true },
    // Sem a contagem por período (stats falhou) os cartões ficam sem número: os totais desde a criação não são do período.
    { id: 'clicks', label: 'Cliques nos links', value: stats ? t.clicks : undefined, prev: pt?.clicks },
    { id: 'leads', label: 'Leads dos links', value: stats ? t.leads : undefined, prev: pt?.leads },
    { id: 'signups', label: 'Inscrições pelos links', value: stats ? t.signups : undefined, prev: pt?.signups },
  ];
  const chosen: Metric = metric ?? (s ? 'reach' : 'clicks');
  const chosenMeta = metrics.find((m) => m.id === chosen)!;
  const series = charts[chosen];

  // Links arquivados (e, na API antiga, os pagos) entram na série diária, mas não nos cartões: diz a diferença.
  const kind = chosen === 'clicks' || chosen === 'leads' || chosen === 'signups' ? chosen : null;
  const extra = kind && series && stats ? Math.max(0, series.reduce((n, p) => n + p.current, 0) - t[kind]) : 0;

  const path = [
    s?.reach ? `${int(Math.round((ratio(s.profileViews, s.reach) ?? 0) * 100))} visitas ao perfil a cada 100 contas alcançadas` : '',
    statsWaiting ? 'contando os cliques nos links' : t.clicks ? `${pct(conversion(t))} dos cliques nos links viraram lead` : 'nenhum clique nos links no período',
  ].filter(Boolean).join('; ');

  return (
    <>
      <div className="og-period">
        <PeriodPicker value={period} onChange={setPeriod} />
        <span className="og-span">
          {statsError
            ? 'Sem contagem por período agora: cliques e leads desde a criação dos links.'
            : stats ? `Comparado com ${short(stats.prevFrom)} a ${short(addDays(stats.from, -1))}` : ''}
        </span>
      </div>

      <section className="an-panel" aria-label="Orgânico no período">
        <div className="an-metrics og-metrics" role="tablist" aria-label="Métrica do gráfico">
          {metrics.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={chosen === m.id} className="an-metric" onClick={() => setMetric(m.id)}>
              <span className="an-metric-label">{m.label}</span>
              <span className="an-metric-value">{(m.instagram ? !igReady : statsWaiting) ? '…' : int(m.value)}</span>
              {m.instagram && !igReady ? <span className="dash-delta" data-tone="flat">Lendo o Instagram</span>
                : !m.instagram && statsWaiting ? <span className="dash-delta" data-tone="flat">Contando os links</span>
                : m.value === undefined ? <span className="dash-delta" data-tone="flat">{!m.instagram ? 'Sem dados' : !ig ? (igError ? 'Não consegui ler' : 'Sem conta do Instagram') : m.id === 'reach' && spanDays(period) > 30 ? 'A Meta dá até 30 dias' : 'Sem dados'}</span>
                : <Delta value={change(m.value, m.prev)} hasPrevious />}
            </button>
          ))}
        </div>
        {series ? (
          <Suspense fallback={<ChartFallback className="an-chart-wait" />}>
            <TrendChart points={series} unit="day" label={chosenMeta.label} isMoney={false} height={240} />
          </Suspense>
        ) : (
          <p className="og-nochart">
            {chosen === 'profileViews'
              ? 'A Meta entrega as visitas ao perfil só como total do período, sem o número de cada dia.'
              : chosenMeta.instagram && !igReady ? 'Lendo o Instagram…' : !chosenMeta.instagram && statsWaiting ? 'Contando os cliques e os leads…' : 'Sem números dia a dia para mostrar.'}
          </p>
        )}
        <p className="an-note">
          {path.charAt(0).toUpperCase() + path.slice(1)}.
          {ig && <> Conta @{ig.account?.username}{period.to === todayBR() ? '; alcance e visitas vão até ontem (a Meta fecha o dia depois)' : ''}.</>}
          {igError && <> Instagram: {igError.replace(/\.$/, '')}.</>}
          {ig?.warning && <> {ig.warning.replace(/\.$/, '')}.</>}
          {extra > 0 && <> O gráfico inclui {int(extra)} de links que não estão na tabela (arquivados).</>}
          {stats?.clicksSince && stats.clicksSince > stats.prevFrom && <> Cliques por dia contam desde {short(stats.clicksSince)}.</>}
        </p>
      </section>

      <Section title="Canais" note={`${int(organicLinks.length - loose)} links de ${int(pieces)} ${pieces === 1 ? 'peça' : 'peças'}${loose ? ` e ${int(loose)} ${loose === 1 ? 'avulso' : 'avulsos'}` : ''}. Abra um canal para ver as peças e cada lugar.`}>
        {statsWaiting ? (
          <LoadingState items={['os cliques e os leads de cada canal']} compact />
        ) : !t.links ? (
          <EmptyState title="Nenhum link de divulgação ainda" action={<button type="button" className="btn btn-solid" onClick={() => navigate('/trafego/links')}>Criar links</button>}>
            Cadastre a peça em Links e use o link de cada lugar: o clique e o lead voltam para cá.
          </EmptyState>
        ) : (
          <div className="tr-table og-table">
            <table className="data-table an-table">
              <thead>
                <tr>
                  <th>Canal</th>
                  <th className="an-num">Links</th>
                  <th className="an-num">Cliques</th>
                  <th className="an-num" title="Cliques contra o período anterior">Variação</th>
                  <th className="an-num" title="Diagnóstico e contato">Leads</th>
                  <th className="an-num" title="Newsletter e material gratuito (não entram no clique → lead)">Inscrições</th>
                  <th className="an-num" title="Leads ÷ cliques">Clique → lead</th>
                </tr>
              </thead>
              <tbody>
                {networks.map((r) => {
                  const isOpen = open === r.source;
                  const c = prevNetworks ? change(r.clicks, prevNetworks.find((p) => p.source === r.source)?.clicks ?? 0) : null;
                  const toggle = () => setOpen(isOpen ? null : r.source);
                  return (
                    <Fragment key={r.key}>
                      <tr className="og-row" data-open={isOpen || undefined} onClick={toggle}>
                        <td>
                          <button type="button" className="og-toggle" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggle(); }}>
                            <ChevronRight size={14} aria-hidden className="og-chev" />
                            <NetworkLogo source={r.source} name={r.network} photo={networkImage(channels, r.source)} size={18} />
                            <span>{r.network}</span>
                          </button>
                        </td>
                        <td className="an-num">{int(r.links)}</td>
                        <td className="an-num">{int(r.clicks)}</td>
                        <td className="an-num" data-tone={changeTone(c)}>{signed(c)}</td>
                        <td className="an-num">{int(r.leads)}</td>
                        <td className="an-num">{int(r.signups)}</td>
                        <td className="an-num">{pct(conversion(r))}</td>
                      </tr>
                      {isOpen && (
                        <tr className="og-cards-row">
                          <td colSpan={7}>
                            <ChannelCreatives network={r.network} rows={byCreative(channels, current, data.creatives, r.source, stats?.previous)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="an-num">{int(t.links)}</td>
                  <td className="an-num">{int(t.clicks)}</td>
                  <td className="an-num" data-tone={changeTone(pt ? change(t.clicks, pt.clicks) : null)}>{signed(pt ? change(t.clicks, pt.clicks) : null)}</td>
                  <td className="an-num">{int(t.leads)}</td>
                  <td className="an-num">{int(t.signups)}</td>
                  <td className="an-num">{pct(conversion(t))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>

      {ig && (
        <Section title="Posts do período" note={`Publicados por @${ig.account?.username} no período, pelo alcance${allPosts.length > posts.length ? ` (os ${posts.length} maiores de ${allPosts.length})` : ''}.${postsPartial ? ` A leitura traz só os ${ig.media.length} posts mais recentes, desde ${short(oldest)}.` : ''}`}>
          {!posts.length ? (
            <p className="an-none">{postsPartial ? 'Nenhum dos posts mais recentes é deste período.' : 'Nenhum post publicado no período.'} <button type="button" className="an-link" onClick={() => navigate('/trafego/instagram')}>Ver todos os posts</button></p>
          ) : (
            <div className="tr-table og-table">
              <table className="data-table an-table">
                <thead>
                  <tr>
                    <th>Post</th>
                    <th>Formato</th>
                    <th className="an-num">Alcance</th>
                    <th className="an-num">Interações</th>
                    <th className="an-num" title="Interações ÷ alcance">Engajamento</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <a className="og-post" href={p.permalink} target="_blank" rel="noreferrer">
                          <MediaThumb className="og-post-media" src={p.thumbnail} fallback="" />
                          <span className="og-post-text"><strong>{(p.caption ?? '').split('\n')[0] || 'Sem legenda'}</strong><small>{new Date(p.timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</small></span>
                        </a>
                      </td>
                      <td>{FORMAT_LABEL(p)}</td>
                      <td className="an-num">{int(p.reach)}</td>
                      <td className="an-num">{int(interactions(p))}</td>
                      <td className="an-num">{pct(engagementRate(p))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}
    </>
  );
}

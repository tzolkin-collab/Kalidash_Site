import { Suspense, lazy, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { METRICS, metricValue, series } from '../../lib/analyticsSeries';
import type { MetricId } from '../../lib/analyticsSeries';
import { byCampaign, byLanding, byOrganicPiece, signupsByPage } from '../../lib/acquisitionMetrics';
import type { GroupRow, Outcome } from '../../lib/acquisitionMetrics';
import { campaignOf, landingKey } from '../../lib/channels';
import { campaignKey } from '../../../../shared/lib/utm';
import { currencyNote, mergeCampaigns } from '../../lib/spend';
import type { CampaignRow } from '../../lib/spend';
import { ErrorBanner } from '../../../../shared/components/ui';
import GroupTable from '../../components/GroupTable';
import { ChannelLogo, SiteLogo } from '../../components/SourceLogo';
import { BarList, Section, Segmented } from '../../components/parts';
import { money, pct } from '../../components/format';
import type { Acquisition } from './useAcquisition';
import { ChartFallback } from '../../../../shared/components/ChartFallback';

const TrendChart = lazy(() => import('../../components/TrendChart'));

type Dim = 'campaign' | 'channel' | 'piece' | 'landing';
const DIMS: { id: Dim; label: string; first: string; empty: string }[] = [
  { id: 'campaign', label: 'Campanha', first: 'Campanha', empty: 'Nenhum lead com utm_campaign no período. Todo anúncio precisa de UTM (convenção em docs/tracking.md).' },
  { id: 'channel', label: 'Canal', first: 'Canal', empty: 'Nenhum lead no período.' },
  { id: 'piece', label: 'Peça orgânica', first: 'Peça', empty: 'Nenhum lead veio de um link orgânico com UTM.' },
  { id: 'landing', label: 'Página de entrada', first: 'Página', empty: 'Nenhum lead do site com página registrada.' },
];

type Kind = 'all' | 'pago' | 'organico';
const KINDS: { id: Kind; label: string }[] = [{ id: 'all', label: 'Pagas e orgânicas' }, { id: 'pago', label: 'Pagas' }, { id: 'organico', label: 'Orgânicas' }];
/** Orgânica: rede social, mensagem e busca sem anúncio. Outbound, direto e indicação só aparecem em "Pagas e orgânicas". */
const isKind = (group: GroupRow['group'], kind: Kind) =>
  kind === 'all' || (kind === 'pago' ? group === 'pago' : group === 'organico' || group === 'mensagem' || group === 'busca');

const groupValue = (r: GroupRow, m: MetricId) => (m === 'pipeline' ? r.pipelineCents : m === 'revenue' ? r.wonCents : m === 'qualified' ? r.qualified : r.leads);

export default function Campaigns({ a, go }: { a: Acquisition; go: (path: string) => void }) {
  const [dim, setDim] = useState<Dim>('campaign');
  const [metric, setMetric] = useState<MetricId>('pipeline');
  const [picked, setPicked] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const meta = METRICS.find((m) => m.id === metric)!;
  const info = DIMS.find((d) => d.id === dim)!;

  // Leads do tipo escolhido (pagas ou orgânicas): valem para o gráfico, as quebras e o total.
  const base = useMemo(() => a.rows.filter((o) => isKind(o.channel.group, kind)), [a.rows, kind]);
  const prevBase = useMemo(() => a.prevRows?.filter((o) => isKind(o.channel.group, kind)) ?? null, [a.prevRows, kind]);

  const rows: (GroupRow | CampaignRow)[] = useMemo(() => {
    // Com um tipo escolhido, a campanha é somada só com os leads dele; o gasto da plataforma só existe nas pagas.
    if (dim === 'campaign') {
      if (kind === 'all') return a.campaigns;
      const only = byCampaign(base, a.touch);
      if (kind === 'pago' && a.spendOn && a.spend && (!a.channel || a.pickedPlatform)) {
        const scopedSpend = a.pickedPlatform
          ? { ...a.spend, campaigns: a.spend.campaigns.filter((c) => c.platform === a.pickedPlatform) }
          : a.spend;
        return mergeCampaigns(only, scopedSpend, a.campaignsOther);
      }
      return only;
    }
    // Com um canal escolhido, só ele: o total (base) já é desse canal, e os outros davam fatias acima de 100%.
    if (dim === 'channel') return a.channelRows.filter((r) => isKind(r.group, kind) && (!a.channel || r.key === a.channel));
    if (dim === 'piece') return byOrganicPiece(base, a.touch);
    return byLanding(base);
  }, [dim, kind, a.campaigns, a.channelRows, a.touch, a.spend, a.spendOn, a.channel, a.pickedPlatform, a.campaignsOther, base]);

  const selected = rows.find((r) => r.key === picked);
  // Leads do item escolhido, com a mesma chave que o agrupamento usa (vale para o período atual e o anterior).
  const matches = useMemo(() => {
    if (!selected) return null;
    return (o: Outcome) => {
      if (dim === 'channel') return o.channel.key === selected.key;
      if (dim === 'campaign') return campaignKey(campaignOf(o.lead, a.touch)) === campaignKey(selected.label);
      if (dim === 'landing') return landingKey(o.lead) === selected.key;
      return byOrganicPiece([o], a.touch)[0]?.key === selected.key;
    };
  }, [selected, dim, a.touch]);

  const chart = useMemo(
    () => series(matches ? base.filter(matches) : base, prevBase && matches ? prevBase.filter(matches) : prevBase, a.win, a.prevWin, metric),
    [base, prevBase, a.win, a.prevWin, metric, matches],
  );

  const logo = (r: GroupRow | CampaignRow) => {
    if (dim === 'landing') return <SiteLogo />;
    const platform = 'platform' in r && r.platform ? `${r.platform}_ads` : '';
    const key = dim === 'channel' ? r.key : dim === 'piece' ? r.key.split('|')[0] : a.campaignChannel.get(campaignKey(r.label)) ?? platform;
    return <ChannelLogo channel={key} name={r.label} domain={a.projectDomain.get(key)} />;
  };

  const bars = useMemo(
    () => [...rows].filter((r) => groupValue(r, metric) > 0).sort((x, y) => groupValue(y, metric) - groupValue(x, metric)).slice(0, 8),
    [rows, metric],
  );
  const total = base.reduce((sum, o) => sum + metricValue(o, metric), 0);

  const signups = useMemo(() => signupsByPage(a.signups).slice(0, 8), [a.signups]);
  const note = currencyNote(a.spend);
  const showSpend = a.spendOn && kind !== 'organico' && (dim === 'channel' || (dim === 'campaign' && (!a.channel || a.pickedPlatform)));
  const spendOf = !showSpend ? undefined
    : dim === 'channel' ? (r: GroupRow | CampaignRow) => a.spendOfChannel!(r.key)
    : (r: GroupRow | CampaignRow) => ('spendCents' in r ? r.spendCents : undefined);
  // A mesma função do agrupamento: no primeiro toque, o lead cuja descoberta foi sem campanha também fica fora.
  const untagged = base.filter((o) => !campaignOf(o.lead, a.touch)).length;

  return (
    <>
      <div className="an-controls">
        <Segmented label="Tipo" options={KINDS} value={kind} onChange={(k) => { setKind(k); setPicked(''); }} />
        <Segmented label="Agrupar por" options={DIMS} value={dim} onChange={(d) => { setDim(d); setPicked(''); }} />
        <Segmented label="Métrica" options={METRICS} value={metric} onChange={setMetric} />
      </div>
      {note && <ErrorBanner title="Moeda do investimento">{note}</ErrorBanner>}

      <div className="an-compare">
        <section className="an-card">
          <header><h2>{meta.label} por {info.label.toLowerCase()}</h2><p>Clique em um item para ver a evolução dele</p></header>
          <div className="an-card-body">
            <BarList
              empty={rows.length ? 'Nada com valor nesta métrica no período.' : info.empty} picked={picked}
              onPick={(k) => setPicked((cur) => (cur === k ? '' : k))}
              rows={bars.map((r) => ({
                key: r.key, label: r.label, icon: logo(r), value: groupValue(r, metric),
                display: `${meta.money ? money(groupValue(r, metric)) : groupValue(r, metric)}${total ? ` · ${pct(groupValue(r, metric) / total)}` : ''}`,
              }))}
            />
          </div>
        </section>
        <section className="an-card">
          <header>
            <h2>{selected ? selected.label : 'Todos os leads'}</h2>
            <p>{meta.label} ao longo do período{selected && <> · <button type="button" className="an-link" onClick={() => setPicked('')}>ver todos</button></>}</p>
          </header>
          <div className="an-card-body">
            <Suspense fallback={<ChartFallback className="an-chart-wait" />}>
              <TrendChart points={chart.points} unit={chart.unit} label={meta.label} isMoney={meta.money} height={240} />
            </Suspense>
          </div>
        </section>
      </div>

      <Section title="Relatório completo" note={dim === 'campaign' && untagged ? `${untagged} ${untagged === 1 ? 'lead sem campanha fica' : 'leads sem campanha ficam'} fora desta quebra.` : undefined}>
        {rows.length ? <GroupTable rows={rows} first={info.first} picked={picked} onPick={(k) => setPicked((cur) => (cur === k ? '' : k))} spendOf={spendOf} icon={logo} /> : <p className="an-empty">{info.empty}</p>}
      </Section>

      <p className="an-none an-section">
        Cliques e leads por link de divulgação, com período, comparação, peças e lugares, ficam em{' '}
        <button type="button" className="an-link" onClick={() => go('/trafego')}>Tráfego › Orgânico <ArrowRight size={14} /></button>
      </p>

      {signups.length > 0 && (
        <Section title="Newsletter e material" note="Inscrições do blog por artigo.">
          <table className="data-table an-table">
            <thead><tr><th>Página</th><th className="an-num">Newsletter</th><th className="an-num">Material</th></tr></thead>
            <tbody>{signups.map((r) => <tr key={r.page}><td><div className="an-cell"><SiteLogo /><code className="an-path">{r.page}</code></div></td><td className="an-num">{r.newsletter}</td><td className="an-num">{r.material}</td></tr>)}</tbody>
          </table>
        </Section>
      )}
    </>
  );
}

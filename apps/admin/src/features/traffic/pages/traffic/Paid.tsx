import { useEffect, useMemo, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { paidSample } from '../../lib/paidSample';
import { METRICS, PAID_PERIODS, accountOverview, inPeriod, mergeAds, periodDays, sum, withoutCrm } from '../../lib/paidMedia';
import type { AdAccountInfo, Period } from '../../lib/paidMedia';
import { useShell } from '../../../../shared/lib/shell';
import { CustomSelect, EmptyState, ErrorBanner, Tabs } from '../../../../shared/components/ui';
import { BrandLogo } from '../../../analytics/components/SourceLogo';
import { loadAds } from '../../../analytics/lib/analyticsApi';
import type { AdsReport } from '../../../analytics/lib/analyticsApi';
import { joinCrm } from '../../lib/paidJoin';
import { cohort, outcomes } from '../../../analytics/lib/acquisitionMetrics';
import { useOpportunities } from '../../../crm/lib/useOpportunities';
import { useStore } from '../../../../shared/lib/store';
import { retryCrmSync, useCrmError } from '../../../crm/lib/crmSync';
import { useCrmMode } from '../../../../shared/lib/crmMode';
import { leadsStore } from '../../../crm/mocks/leads';
import { pipelinesStore } from '../../../workflow/mocks/pipelines';
import PaidCampaigns from './PaidCampaigns';
import PaidCreatives from './PaidCreatives';
import PaidAccounts from './PaidAccounts';
import { show } from './paidFormat';
import { LoadingState } from '../../../../shared/components/LoadingState';

// Tráfego pago. Os anúncios nascem no gerenciador do Meta e são LIDOS aqui (nada é alterado lá), de todas as contas de
// anúncio que o token alcança. Leads, vendas e faturamento vêm do CRM. Com "Todas as contas" e mais de uma conta, a
// visão geral mostra cada conta. Sem conta conectada, as duas abas mostram exemplos fixos e identificados.

/** Número principal e, embaixo, o que o explica. */
const SUMMARY: [string, string?][] = [['spend'], ['revenue'], ['profit', 'margin'], ['roas'], ['sales', 'cpa'], ['leads', 'cpl']];
const metric = (id: string) => METRICS.find((m) => m.id === id)!;

export default function Paid({ view }: { view?: string }) {
  const { navigate } = useShell();
  const current = view === 'criativos' ? 'criativos' : 'campanhas';
  const [account, setAccount] = useState('');
  const [period, setPeriod] = useState<Period>('30d');
  const [sample] = useState(() => paidSample());
  const days = useMemo(() => periodDays(period), [period]);
  const [loaded, setLoaded] = useState<{ key: string; report?: AdsReport; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${days.from}|${days.to}|${attempt}`;
  useEffect(() => {
    let live = true;
    loadAds(days.from, days.to)
      .then((report) => { if (live) setLoaded({ key: requestKey, report }); })
      .catch((e: unknown) => { if (live) setLoaded({ key: requestKey, error: e instanceof Error ? e.message : 'erro' }); });
    return () => { live = false; };
  }, [days, requestKey]);
  const current_ = loaded?.key === requestKey ? loaded : null;
  const report = current_?.report;
  const real = report?.configured === true;
  const failure = current_?.error ?? report?.error;

  const [leads] = useStore(leadsStore);
  const [pipelines] = useStore(pipelinesStore);
  const { opportunities, loading: oppLoading, error: oppError, reload: reloadOpps } = useOpportunities();
  const crmMode = useCrmMode();
  const crmError = useCrmError();
  // Até o CRM chegar (ou se ele falhar), leads, vendas e faturamento são desconhecidos ("—"): zero viraria prejuízo falso.
  const crmFailed = !!oppError || !!crmError;
  const crmReady = !crmFailed && !oppLoading && crmMode !== 'loading';
  // Último toque: o anúncio do último clique (o utm_content leva o ID). Arquivados ficam fora, como no Analytics.
  const joined = useMemo(() => (real && report && crmReady ? joinCrm(report.rows, outcomes(cohort(leads, null), opportunities, pipelines, 'last'), days) : null), [real, report, crmReady, leads, opportunities, pipelines, days]);
  // Exemplo só quando a API diz que não há conta conectada: erro ou carregando nunca viram número inventado.
  const isSample = report?.configured === false;
  const data = useMemo(() => joined?.rows ?? (isSample ? sample : real && report ? withoutCrm(report.rows) : []), [joined, isSample, sample, real, report]);
  // As contas que a API leu (inclusive as sem entrega no período e as que falharam); nos exemplos, as das linhas.
  const accounts = useMemo<AdAccountInfo[]>(
    () => (report?.accounts?.length ? report.accounts : [...new Map(data.map((r) => [r.accountId, r.accountName]))].map(([id, name]) => ({ id, name }))),
    [report, data],
  );
  const periodRows = useMemo(() => inPeriod(data, period), [data, period]);
  const rows = useMemo(() => periodRows.filter((r) => !account || r.accountId === account), [periodRows, account]);
  const total = sum(rows);
  const ads = useMemo(() => mergeAds(rows), [rows]);
  const overview = useMemo(() => (!account && accounts.length > 1 ? accountOverview(periodRows, accounts) : null), [account, accounts, periodRows]);
  const picked = accounts.find((a) => a.id === account);
  // Contas cujo gasto não está em reais (com uma conta escolhida, só ela). A API antiga só mandava a moeda geral.
  const foreign = report?.accounts
    ? accounts.filter((a) => (!account || a.id === account) && a.currency && a.currency !== 'BRL')
    : report?.currency && report.currency !== 'BRL' ? [{ id: '', name: 'A conta', currency: report.currency }] : [];

  return (
    <>
      <div className="tr-subbar">
        <Tabs
          tabs={[{ id: 'campanhas' as const, label: 'Campanhas' }, { id: 'criativos' as const, label: 'Criativos' }]}
          value={current}
          onChange={(id) => navigate(id === 'campanhas' ? '/trafego/pago' : '/trafego/pago/criativos')}
        />
        {isSample && <span className="tr-sample" title="As contas do Meta não estão conectadas nesta API. Contas, anúncios e números são inventados, para avaliar as telas."><FlaskConical size={13} aria-hidden /> Dados de exemplo</span>}
        {real && !failure && <span className="tr-source" title="Lido da Meta, sem alterar nada. Atualiza a cada 15 minutos."><BrandLogo provider="meta" name="Meta" size={16} /> Meta · lido às {new Date(report!.fetchedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}
        {!report && <span className="tr-source" />}
        <CustomSelect className="select" value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Período">
          {PAID_PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </CustomSelect>
        <CustomSelect className="select" value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Conta de anúncio">
          <option value="">Todas as contas</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </CustomSelect>
      </div>
      {failure && <ErrorBanner title="Não consegui ler os anúncios" onRetry={() => setAttempt((n) => n + 1)}>{failure}</ErrorBanner>}
      {!current_ && <LoadingState prefix="Lendo" items={['as campanhas', 'os anúncios', 'o investimento do período', 'os leads de cada anúncio']} hint="A primeira leitura do período na Meta pode levar alguns segundos." />}
      {report?.warning && !failure && <p className="tr-hint" role="status">{report.warning}</p>}
      {picked?.error && !failure && <ErrorBanner title={`Não consegui ler a conta ${picked.name}`} onRetry={() => setAttempt((n) => n + 1)}>{picked.error}</ErrorBanner>}
      {real && crmFailed && <ErrorBanner title="Não consegui ler o CRM" onRetry={() => { retryCrmSync(); reloadOpps(); }}>O gasto está certo, mas leads, vendas e faturamento aparecem como “—” até o CRM carregar.</ErrorBanner>}
      {foreign.length > 0 && <ErrorBanner title="Moeda da conta">{foreign.map((a) => `${a.name} usa ${a.currency}`).join('; ')}: esses valores de gasto não estão em reais.</ErrorBanner>}
      {joined && joined.unmatched > 0 && <p className="tr-hint">{joined.unmatched} {joined.unmatched === 1 ? 'lead de Meta Ads não foi ligado' : 'leads de Meta Ads não foram ligados'} a um anúncio (UTM fora do padrão ou anúncio sem entrega no período).</p>}
      {current_ && !failure && rows.length === 0 && !isSample && !accounts.some((a) => a.error && (!account || a.id === account)) ? (
        <EmptyState title="Nenhum anúncio entregue no período">
          Não houve gasto nem impressões nas contas conectadas para o intervalo selecionado.
        </EmptyState>
      ) : current_ && !failure && <><dl className="tr-summary">
        {SUMMARY.map(([main, extra]) => (
          <div key={main} title={metric(main).hint}>
            <dt>{metric(main).label}</dt>
            <dd>{show(metric(main).value(total), metric(main).kind)}</dd>
            {extra && <dd className="tr-summary-extra">{metric(extra).label} {show(metric(extra).value(total), metric(extra).kind)}</dd>}
          </div>
        ))}
      </dl>
      {overview && <PaidAccounts rows={overview} onPick={setAccount} />}
      {current === 'campanhas' ? <PaidCampaigns rows={ads} sample={isSample} /> : <PaidCreatives rows={ads} />}</>}
    </>
  );
}

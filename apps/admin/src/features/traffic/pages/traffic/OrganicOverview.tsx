import { useEffect, useMemo, useState } from 'react';
import { CHANNELS, listLinks } from '../../lib/campaignLinks';
import type { CampaignLink } from '../../lib/campaignLinks';
import { listCreatives } from '../../lib/creatives';
import { byNetwork, byPlace, conversion, share, totals } from '../../lib/organicCompare';
import type { CompareRow } from '../../lib/organicCompare';
import { averages } from '../../lib/instagram';
import type { IgReport } from '../../lib/instagram';
import { loadInstagram, savedIgAccount } from '../../lib/instagramApi';
import { providerOfSource } from '../../../analytics/lib/brandLogos';
import { BrandLogo } from '../../../analytics/components/SourceLogo';
import { EmptyState, ErrorBanner } from '../../../../shared/components/ui';
import { useShell } from '../../../../shared/lib/shell';

// Orgânico > Geral: um quadro para comparar. Cada canal (Instagram, LinkedIn, WhatsApp…) e cada lugar (bio, stories,
// DM…) pelos links curtos: links, cliques, leads e quanto do clique vira lead. Ao lado, o alcance do Instagram, para
// ver quanto do que é visto vira clique.

const int = (v: number | null | undefined) => (typeof v === 'number' ? v.toLocaleString('pt-BR') : '—');
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);

function Share({ value, total }: { value: number; total: number }) {
  if (!total) return null; // sem nada para comparar, a barra vazia só faz ruído
  return <span className="an-share" aria-hidden><span style={{ width: `${Math.max(value ? 3 : 0, Math.round(share(value, total) * 100))}%` }} /></span>;
}

function CompareTable({ title, rows, place }: { title: string; rows: CompareRow[]; place?: boolean }) {
  const t = totals(rows);
  return (
    <section className="og-block">
      <h3>{title}</h3>
      <div className="tr-table">
        <table className="data-table an-table">
          <thead>
            <tr>
              <th className="tr-name">{place ? 'Canal · lugar' : 'Canal'}</th>
              <th className="an-num">Links</th>
              <th className="an-num" title="Aberturas dos links curtos">Cliques</th>
              <th className="an-num" title="Leads cuja última campanha é a do link">Leads</th>
              <th className="an-num" title="Leads ÷ cliques">Clique → lead</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="tr-name">
                  <span className="tr-cell">
                    <BrandLogo provider={providerOfSource(r.source) ?? ''} name={r.network} size={20} />
                    <span className="tr-label"><strong>{r.network}</strong>{place && <span className="tr-meta">{r.place}</span>}</span>
                  </span>
                </td>
                <td className="an-num">{int(r.links)}</td>
                <td className="an-num">{int(r.clicks)}<Share value={r.clicks} total={t.clicks} /></td>
                <td className="an-num">{int(r.leads)}<Share value={r.leads} total={t.leads} /></td>
                <td className="an-num">{pct(conversion(r))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="tr-name">Total</td>
              <td className="an-num">{int(t.links)}</td>
              <td className="an-num">{int(t.clicks)}</td>
              <td className="an-num">{int(t.leads)}</td>
              <td className="an-num">{pct(conversion(t))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export default function OrganicOverview() {
  const { navigate } = useShell();
  const [data, setData] = useState<{ links: CampaignLink[]; creatives: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ig, setIg] = useState<IgReport | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([listLinks(), listCreatives()])
      .then(([links, creatives]) => { if (live) { setData({ links, creatives: creatives.length }); setError(null); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    return () => { live = false; };
  }, [attempt]);
  useEffect(() => {
    let live = true;
    // O Instagram é complemento: se falhar, o quadro dos links continua.
    loadInstagram(savedIgAccount()).then((r) => { if (live) setIg(r); }).catch(() => { if (live) setIg(null); });
    return () => { live = false; };
  }, []);

  const networks = useMemo(() => byNetwork(CHANNELS, data?.links ?? []), [data]);
  const places = useMemo(() => byPlace(CHANNELS, data?.links ?? []), [data]);
  const t = totals(networks);
  const igRow = networks.find((r) => r.source === 'instagram');
  const igAvg = useMemo(() => averages(ig?.media ?? []), [ig]);
  const s = ig?.account ? ig.summary : undefined;

  return (
    <>
      {error && <ErrorBanner title="Não foi possível carregar os links" onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>}
      {!data && !error && <p className="an-empty" role="status">Carregando os links e os criativos…</p>}

      {data && (
        <>
          <dl className="tr-summary">
            <div title="Peças cadastradas em Criativos"><dt>Criativos</dt><dd>{int(data.creatives)}</dd></div>
            <div title="Links curtos ativos"><dt>Links</dt><dd>{int(t.links)}</dd></div>
            <div title="Aberturas dos links curtos, desde a criação"><dt>Cliques</dt><dd>{int(t.clicks)}</dd></div>
            <div title="Leads cuja última campanha é a de um link"><dt>Leads</dt><dd>{int(t.leads)}</dd></div>
            <div title="Leads ÷ cliques"><dt>Clique → lead</dt><dd>{pct(conversion(t))}</dd></div>
          </dl>

          {!t.links ? (
            <EmptyState title="Nenhum link de divulgação ainda" action={<button type="button" className="btn btn-solid" onClick={() => navigate('/trafego/criativos')}>Ir para Criativos</button>}>
              A comparação aparece quando os criativos tiverem links publicados. Cadastre a peça em Criativos e use o link de cada lugar.
            </EmptyState>
          ) : (
            <div className="og-grid">
              <CompareTable title="Por canal" rows={networks} />
              <CompareTable title="Por lugar" rows={places} place />
            </div>
          )}

          {ig?.account && (
            <section className="og-block">
              <h3>Instagram: do alcance ao lead</h3>
              <p className="tr-hint">Alcance da conta @{ig.account.username} nos últimos 28 dias, ao lado dos cliques e leads de todos os links do Instagram (desde a criação). Os períodos não são iguais: use para ordem de grandeza.</p>
              <dl className="tr-summary">
                <div title="Contas diferentes que viram algum conteúdo (28 dias)"><dt>Alcance</dt><dd>{int(s?.reach)}</dd></div>
                <div title="Visitas ao perfil (28 dias)"><dt>Visitas ao perfil</dt><dd>{int(s?.profileViews)}</dd></div>
                <div title="Interações ÷ alcance, na média dos posts recentes"><dt>Engajamento médio</dt><dd>{pct(igAvg.rate)}</dd></div>
                <div title="Aberturas dos links do Instagram"><dt>Cliques nos links</dt><dd>{int(igRow?.clicks ?? 0)}</dd></div>
                <div title="Leads dos links do Instagram"><dt>Leads</dt><dd>{int(igRow?.leads ?? 0)}</dd></div>
              </dl>
              <button type="button" className="an-link" onClick={() => navigate('/trafego/instagram')}>Ver os posts no Instagram</button>
            </section>
          )}
        </>
      )}
    </>
  );
}

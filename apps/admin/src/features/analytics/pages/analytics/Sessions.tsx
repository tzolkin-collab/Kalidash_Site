import { useEffect, useMemo, useState } from 'react';
import { dayBR } from '../../../../shared/lib/day';
import { periodWindows } from '../../../dashboard/lib/commercialMetrics';
import { ErrorBanner, SampleBanner } from '../../../../shared/components/ui';
import { LoadingState } from '../../../../shared/components/LoadingState';
import { SEED_DEMO } from '../../../../shared/lib/seedDemo';
import { BarList, Card, Section, Segmented } from '../../components/parts';
import { share } from '../../components/format';
import { ChannelLogo } from '../../components/SourceLogo';
import { loadSessions } from '../../lib/analyticsApi';
import { GROUP_LABEL } from '../../lib/channels';
import {
  demoSessions, duration, filterSessions, formLabel, sessionChannel, sessionStats,
} from '../../lib/sessions';
import type { SessionFilter, SiteSession } from '../../lib/sessions';
import SessionSheet from './SessionSheet';
import { StepBadge } from './StepBadge';
import type { Acquisition } from './useAcquisition';

// Analytics > Sessões (01/12): as visitas ao site gravadas pelo nosso rastreador (não o GA4). Quantas sessões vieram
// de cada canal e campanha, até onde cada uma chegou (visitou, clicou num CTA, começou um formulário, enviou), os
// leads parciais (começou e não enviou) e a ficha de cada visita. Os leads em si ficam na Dashboard e no CRM.

const PAGE = 100;
const FILTERS: { id: SessionFilter; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'parciais', label: 'Leads parciais' },
  { id: 'convertidas', label: 'Enviaram' },
  { id: 'ao-vivo', label: 'No site agora' },
];

type Load = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ok'; sessions: SiteSession[]; truncated: boolean; demo: boolean };

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).replace('.', '');

export default function Sessions({ a }: { a: Acquisition }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<SessionFilter>('todas');
  const [channel, setChannel] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  // Período das outras abas; em "Tudo", o último ano (a API guarda e lê até 366 dias por vez).
  const [today] = useState(() => Date.now());
  const range = useMemo(() => {
    const w = periodWindows(a.period);
    return { from: dayBR(w ? w.from : today - 365 * 86_400_000), to: dayBR(today) };
  }, [a.period, today]);

  useEffect(() => {
    let live = true;
    setLoad({ status: 'loading' });
    loadSessions(range.from, range.to)
      .then((r) => { if (live) setLoad({ status: 'ok', sessions: r.sessions ?? [], truncated: r.truncated, demo: false }); })
      .catch((e: unknown) => {
        if (!live) return;
        if (SEED_DEMO) setLoad({ status: 'ok', sessions: demoSessions(), truncated: false, demo: true });
        else setLoad({ status: 'error', error: e instanceof Error ? e.message : 'erro' });
      });
    return () => { live = false; };
  }, [range, attempt]);

  const sessions = useMemo(() => (load.status === 'ok' ? load.sessions : []), [load]);
  const stats = useMemo(() => sessionStats(sessions), [sessions]);
  const list = useMemo(() => filterSessions(sessions, filter, channel), [sessions, filter, channel]);

  if (load.status === 'loading') return <LoadingState prefix="Lendo" items={['as visitas ao site', 'as páginas e os cliques']} compact />;
  if (load.status === 'error') {
    return (
      <ErrorBanner title="Não consegui ler as sessões do site" onRetry={() => setAttempt((n) => n + 1)}>
        {load.error}. As sessões chegam com a API que tem a rota /api/analytics/sessions (site_sessions.go).
      </ErrorBanner>
    );
  }

  const pickedChannel = stats.channels.find((c) => c.key === channel);
  const visits = stats.funnel[0].reached;
  // Com um canal escolhido, a contagem dos filtros é a da lista dele.
  const count = (f: SessionFilter) => filterSessions(sessions, f, channel).length;
  const filterCount: Record<SessionFilter, number> = { todas: count('todas'), parciais: count('parciais'), convertidas: count('convertidas'), 'ao-vivo': count('ao-vivo') };

  return (
    <>
      {load.demo && <SampleBanner offline>Sem a API aqui: estas são sessões de exemplo, para ver como a tela fica.</SampleBanner>}
      {load.truncated && <div className="sample-banner" role="note"><span>O período tem mais de 3.000 visitas: os números contam as 3.000 mais recentes. Escolha um período menor para ver tudo.</span></div>}

      <section className="an-panel" aria-label="Resumo das visitas">
        <div className="an-metrics an-metrics-static">
          <div className="an-metric"><span className="an-metric-label">Sessões</span><span className="an-metric-value">{stats.sessions.toLocaleString('pt-BR')}</span></div>
          <div className="an-metric">
            <span className="an-metric-label">Visitantes</span>
            <span className="an-metric-value">{stats.visitors.toLocaleString('pt-BR')}</span>
            <span className="an-sub">{stats.newVisitors} na primeira visita</span>
          </div>
          <div className="an-metric">
            <span className="an-metric-label">Tempo médio</span>
            <span className="an-metric-value">{duration(stats.avgSecs)}</span>
            <span className="an-sub">{stats.pagesPerSession.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} páginas por visita</span>
          </div>
          <button type="button" className="an-metric" aria-pressed={filter === 'parciais'} onClick={() => setFilter(filter === 'parciais' ? 'todas' : 'parciais')}>
            <span className="an-metric-label">Leads parciais</span>
            <span className="an-metric-value">{stats.partial}</span>
            <span className="an-sub">começaram um formulário e não enviaram</span>
          </button>
        </div>
        <p className="an-lead">
          <strong>{stats.funnel[3].reached}</strong> de <strong>{visits}</strong> visitas terminaram em envio ({share(stats.funnel[3].reached, visits)}).
          {stats.live > 0 && <> <strong>{stats.live}</strong> {stats.live === 1 ? 'pessoa está' : 'pessoas estão'} no site agora.</>}
        </p>
        <ol className="an-funnel">
          {stats.funnel.map((st, i) => {
            const before = i ? stats.funnel[i - 1].reached : null;
            return (
              <li key={st.id}>
                <span className="an-funnel-name">{st.label}</span>
                <span className="an-funnel-track"><span className="an-funnel-fill" style={{ width: visits ? `${(st.reached / visits) * 100}%` : 0 }} /></span>
                <span className="an-funnel-count">{st.reached}</span>
                <span className="an-funnel-step">{before === null ? 'entrada' : before ? <>{share(st.reached, before)}<small>da etapa anterior</small></> : '—'}</span>
              </li>
            );
          })}
        </ol>
        <p className="an-note">
          Visitou: abriu alguma página. CTA: clicou num botão de diagnóstico, WhatsApp, e-mail ou download ({stats.ctaClicks} {stats.ctaClicks === 1 ? 'visita clicou' : 'visitas clicaram'}) ou
          foi direto ao formulário. Formulário: começou a
          preencher (o que foi digitado não é gravado, só até onde a pessoa foi). Enviou: virou lead ou se inscreveu.
        </p>
      </section>

      <Section title="Canais" note="De onde vieram as visitas e até onde cada canal leva. Clique para filtrar a lista.">
        {stats.channels.length ? (
          <div className="table-scroll">
            <table className="data-table an-table">
              <thead>
                <tr><th>Canal</th><th className="an-num">Sessões</th><th className="an-num">Clicaram em CTA</th><th className="an-num">Começaram formulário</th><th className="an-num">Enviaram</th><th className="an-num">Visita → envio</th></tr>
              </thead>
              <tbody>
                {stats.channels.map((c) => {
                  const pick = () => { setChannel(channel === c.key ? '' : c.key); setShown(PAGE); };
                  return (
                    <tr key={c.key} className="clickable" tabIndex={0} aria-selected={channel === c.key} onClick={pick}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>
                      <td><div className="an-cell"><ChannelLogo channel={c.key} name={c.label} /><div><span className="cell-primary">{c.label}</span>{GROUP_LABEL[c.group] !== c.label && <span className="an-sub">{GROUP_LABEL[c.group]}</span>}</div></div></td>
                      <td className="an-num">{c.sessions}</td>
                      <td className="an-num">{c.cta}</td>
                      <td className="an-num">{c.forms}</td>
                      <td className="an-num">{c.sent}</td>
                      <td className="an-num">{share(c.sent, c.sessions)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="an-empty">Nenhuma visita no período.</p>}
      </Section>

      <div className="an-grid">
        <Card title="Campanhas" note="utm_campaign da visita">
          <BarList empty="Nenhuma visita com campanha no período." head={['Campanha', 'Sessões']}
            rows={stats.campaigns.slice(0, 8).map((c) => ({ key: c.key, label: c.key, sub: c.sent ? `${c.sent} enviaram` : undefined, value: c.sessions, display: String(c.sessions) }))} />
        </Card>
        <Card title="Páginas de entrada">
          <BarList empty="Nenhuma visita no período." head={['Página', 'Sessões']}
            rows={stats.landings.slice(0, 8).map((l) => ({ key: l.key, label: l.key, sub: l.sent ? `${l.sent} enviaram` : undefined, value: l.sessions, display: String(l.sessions) }))} />
        </Card>
        <Card title="Formulários" note="Quem começou e quantos enviaram">
          <BarList empty="Ninguém começou um formulário no período." head={['Formulário', 'Começaram']}
            rows={stats.forms.map((f) => ({ key: f.key, label: formLabel(f.key), sub: `${f.sent} enviaram · ${f.started - f.sent} pararam`, value: f.started, display: String(f.started) }))} />
        </Card>
      </div>

      <Section title="Visitas" note={pickedChannel ? `Só ${pickedChannel.label}.` : 'Da mais recente para a mais antiga. Clique para abrir a ficha.'}>
        <div className="an-controls">
          <Segmented label="Filtrar visitas" options={FILTERS.map((f) => ({ id: f.id, label: `${f.label} (${filterCount[f.id]})` }))} value={filter} onChange={(f) => { setFilter(f); setShown(PAGE); }} />
          {channel && <button type="button" className="chip active" onClick={() => setChannel('')}>Limpar canal</button>}
        </div>
        {list.length ? (
          <div className="table-scroll">
            <table className="data-table an-table an-sessions">
              <thead>
                <tr><th>Início</th><th>Canal</th><th>Entrada</th><th className="an-num">Páginas</th><th className="an-num">Duração</th><th>Até onde foi</th><th>Aparelho</th></tr>
              </thead>
              <tbody>
                {list.slice(0, shown).map((s) => {
                  const c = sessionChannel(s);
                  const open = () => setOpenId(s.id);
                  return (
                    <tr key={s.id} className="clickable" tabIndex={0} aria-selected={openId === s.id} onClick={open}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}>
                      <td className="an-nowrap">{s.live && <span className="an-live-dot an-live-dot-inline" title="No site agora" />}{when(s.startedAt)}{!s.newVisitor && <span className="an-sub">voltou</span>}</td>
                      <td><div className="an-cell"><ChannelLogo channel={c.key} name={c.label} size={16} /><div><span className="cell-primary">{c.label}</span>{s.origin.utm_campaign && <span className="an-sub">{s.origin.utm_campaign}</span>}</div></div></td>
                      <td><span className="an-path">{s.landingPath || '/'}</span></td>
                      <td className="an-num">{s.pages?.length ?? 0}</td>
                      <td className="an-num">{duration(s.durationSecs)}</td>
                      <td><StepBadge s={s} /></td>
                      <td>{s.device}<span className="an-sub">{s.browser}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="an-empty">{filter === 'parciais' ? 'Nenhum lead parcial no período.' : filter === 'ao-vivo' ? 'Ninguém no site agora.' : 'Nenhuma visita com esse filtro.'}</p>}
        {list.length > shown && (
          <p className="an-more"><button type="button" className="btn btn-sm" onClick={() => setShown((n) => n + PAGE)}>Mostrar mais {Math.min(PAGE, list.length - shown)} de {list.length - shown}</button></p>
        )}
      </Section>

      {openId && <SessionSheet id={openId} demo={load.demo ? sessions : undefined} onOpen={setOpenId} onClose={() => setOpenId(null)} />}
    </>
  );
}

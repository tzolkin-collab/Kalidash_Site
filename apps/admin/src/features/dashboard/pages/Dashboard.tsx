import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Check, Pencil, Plus, RefreshCw, RotateCcw, Save, SlidersHorizontal, X } from 'lucide-react';
import { useAllOpportunities } from '../../crm/lib/useAllOpportunities';
import { useShell } from '../../../shared/lib/shell';
import { useStore } from '../../../shared/lib/store';
import { useAuth } from '../../access/lib/auth';
import { useCan } from '../../access/lib/permissions';
import { apiFetch } from '../../../shared/api/http';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { leadsStore } from '../../crm/mocks/leads';
import { tasksStore } from '../../workflow/mocks/tasks';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { reloadPipelines, reloadTasks, useSyncMode } from '../../workflow/lib/workflowSync';
import { leadMetrics, leadOrigins, overdueTasks, taskMetrics } from '../lib/dashboardMetrics';
import { activityByDay, activityByPerson, activityKinds, cpfReveals, discardReasons, firstContact, firstMeasuredDay, leadCampaigns, leadsBetween, lostCents, lostReasons, openByPipeline, openTasksByAssignee, periodWindows, salesCycle, weeklyTrend, winRate, wonBetween, wonByOwner } from '../lib/commercialMetrics';
import { changeRatio } from '../../../shared/lib/format';
import { isSiteLead } from '../../analytics/lib/channels';
import { historyStore } from '../../crm/lib/history';
import { loadHistorySince } from '../../crm/lib/historySync';
import { reloadCrm } from '../../crm/lib/crmSync';
import { pushErro } from '../../../shared/lib/notify';
import { PERIODS, periodStart, salesMetrics, stageInfo } from '../lib/salesMetrics';
import { funnelPrefKey, funnelRows, loadFunnelPref, pickFunnelPipeline, saveFunnelPref } from '../lib/funnelData';
import { activePipelines } from '../../workflow/lib/stages';
import type { Period } from '../lib/salesMetrics';
import { addCustom, addItem, addItemsAfter, clearLayout, defaultLayout, isCustomId, layoutKey, limitsOf, loadLayout, normalizeLayout, removeItem, saveLayout, updateCustom } from '../lib/dashboardLayout';
import { MEASURES, canCompare, chartForMeasure, chartTitle, comparableMeasures, normalizeChart, withExtra } from '../lib/chartSpec';
import type { MeasureId } from '../lib/chartSpec';
import { runChart } from '../lib/chartData';
import { MAX_NAME, MAX_VIEWS, addView, loadViews, removeView, saveViews, viewsKey } from '../lib/dashboardViews';
import type { ChartCtx } from '../lib/chartData';
import { PRESETS } from '../lib/dashboardPresets';
import type { Layout } from '../lib/dashboardLayout';
import { GROUPS, WIDGET_BY_ID, WIDGETS } from '../components/widgets';
import ChartBuilder from '../components/ChartBuilder';
import ChartWidget from '../components/ChartWidget';
import DashGrid, { cellAt } from '../components/DashGrid';
import MetricChip from '../components/MetricChip';
import type { MetricDrop } from '../components/MetricChip';
import type { DashData, SiteMetrics, SiteState } from '../components/widgets';
import { EmptyState, ErrorBanner, Page, PageHeader, PopupDialog, SidePanel } from '../../../shared/components/ui';

// A Dashboard é uma grade livre de widgets (components/widgets.tsx, components/DashGrid.tsx). No modo
// "Personalizar" cada pessoa arrasta os blocos para onde quiser, puxa a borda para mudar o tamanho e monta
// gráficos puxando métricas da bandeja; o layout fica no navegador (lib/dashboardLayout.ts).
// Métricas calculadas na hora a partir de /api/leads (as oportunidades reais); valor ganho e ticket médio seguem
// o período escolhido (data de ganho). Contas em lib/salesMetrics.ts, em centavos. Leads e tarefas só têm número
// quando o CRM e o workflow estão na API; os widgets "Exemplo" usam os gráficos da galeria, com números inventados.

/** Blocos que contam o histórico de mudanças. */
const HISTORY_WIDGET = /^(activity-|cpf-)/;
const reloadPipelinesAndTasks = async () => (await Promise.all([reloadPipelines(), reloadTasks()])).every(Boolean);

export default function Dashboard() {
  const { all: opportunities, loading, error, reload: reloadOpps } = useAllOpportunities();
  const { navigate } = useShell();
  const auth = useAuth();
  const key = layoutKey(auth.user?.id);

  const [pipelines] = useStore(pipelinesStore);
  const [period, setPeriod] = useState<Period>('month');
  const crmMode = useCrmMode();
  const syncMode = useSyncMode();
  const [leads] = useStore(leadsStore);
  const [tasks] = useStore(tasksStore);
  const [history] = useStore(historyStore);

  const [layout, setLayout] = useState<Layout>(() => loadLayout(key, WIDGETS));
  const [editing, setEditing] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const vkey = viewsKey(auth.user?.id);
  const [views, setViews] = useState(() => loadViews(vkey, WIDGETS));
  const [saveOpen, setSaveOpen] = useState(false);
  const [viewName, setViewName] = useState('');
  const [viewError, setViewError] = useState<string | null>(null);
  const [builder, setBuilder] = useState<{ id?: string } | null>(null);
  const [applied, setApplied] = useState<{ name: string; before: Layout } | null>(null);
  // Métricas do site (GA4): só busca se a pessoa pode ver e se algum widget do site está na Dashboard.
  const can = useCan();
  const canSite = can.has('analytics:read');
  const [site, setSite] = useState<SiteState>({ status: 'loading' });
  // "Atualizar" relê tudo o que a tela mostra. Antes só as oportunidades voltavam do servidor.
  const [refresh, setRefresh] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const reload = async () => {
    reloadOpps();
    setRefresh((n) => n + 1);
    setRefreshing(true);
    try {
      const done = await Promise.all([crmMode === 'api' ? reloadCrm() : true, syncMode === 'api' ? reloadPipelinesAndTasks() : true]);
      if (done.includes(false)) throw new Error('parcial');
    } catch {
      pushErro('Parte do Dashboard não atualizou', 'Os números anteriores continuam na tela. Confira a conexão e tente de novo.');
    } finally {
      setRefreshing(false);
    }
  };
  const wantsSite = layout.some((i) => i.id.startsWith('site-'));
  useEffect(() => {
    if (!wantsSite) return;
    if (auth.status !== 'in') { setSite({ status: 'offline' }); return; }
    if (!canSite) { setSite({ status: 'forbidden' }); return; }
    let alive = true;
    setSite({ status: 'loading' });
    void (async () => {
      try {
        const res = await apiFetch(`/api/site-metrics?period=${period}`);
        const body = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.status === 404) setSite({ status: 'unconfigured', error: 'Esta API ainda não tem a rota de métricas do site. Atualize a API.' });
        else if (res.status === 403) setSite({ status: 'forbidden' });
        else if (body.configured === false) setSite({ status: 'unconfigured', error: typeof body.error === 'string' ? body.error : undefined });
        else if (!res.ok) setSite({ status: 'error', error: typeof body.error === 'string' ? body.error : `A API respondeu ${res.status}.` });
        else setSite({ status: 'ok', data: body as SiteMetrics });
      } catch {
        if (alive) setSite({ status: 'offline' });
      }
    })();
    return () => { alive = false; };
  }, [period, wantsSite, canSite, auth.status, refresh]);
  // Recarrega layout/visões sempre que troca a chave do usuário ANTES de aplicar a migração única dos widgets do site.
  useEffect(() => { setLayout(loadLayout(key, WIDGETS)); }, [key]);
  useEffect(() => { setViews(loadViews(vkey, WIDGETS)); }, [vkey]);

  // Uma vez por pessoa: quem já tinha um layout salvo ganha os widgets do site logo depois do resumo de vendas.
  // Lê o layout salvo da própria pessoa (loadLayout(key)) em vez de fechar sobre `layout` antes da troca de chave.
  useEffect(() => {
    if (auth.status !== 'in' || !auth.user?.id) return;
    const flag = `kalidash.dashboard.site-added.v1.${auth.user.id}`;
    try {
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, '1');
    } catch { return; }
    const current = loadLayout(key, WIDGETS);
    if (current.some((i) => i.id.startsWith('site-'))) return;
    const next = addItemsAfter(current, 'hero-today', WIDGETS.filter((w) => w.group === 'Site' && w.inDefault).map((w) => w.id), WIDGETS);
    setLayout(next);
    saveLayout(key, next);
  }, [auth.status, auth.user?.id, key]);

  const fkey = funnelPrefKey(auth.user?.id);
  const [funnelPref, setFunnelPref] = useState<string | null>(() => loadFunnelPref(fkey));
  useEffect(() => { setFunnelPref(loadFunnelPref(fkey)); }, [fkey]);
  const funnelPipe = pickFunnelPipeline(pipelines, funnelPref);
  const chooseFunnel = (id: string) => { setFunnelPref(id); saveFunnelPref(fkey, id); };

  // Os widgets de atividade contam o histórico de mudanças: baixa todas as páginas do período (e pelo menos 12 semanas,
  // que é a janela dos gráficos). Antes vinham só as 500 últimas ações e as contagens paravam aí, sem aviso.
  const [historyPartial, setHistoryPartial] = useState(false);
  useEffect(() => {
    if (crmMode !== 'api') return;
    let live = true;
    const start = periodStart(period, new Date());
    void loadHistorySince(start === null ? null : Math.min(start, Date.now() - 84 * 86_400_000)).then((r) => { if (live) setHistoryPartial(!r.complete); });
    return () => { live = false; };
  }, [crmMode, period, refresh]);

  const update = (next: Layout) => { setLayout(next); saveLayout(key, next); };
  const commitViews = (next: typeof views) => { setViews(next); saveViews(vkey, next); };
  const submitView = () => {
    const r = addView(views, viewName, layout);
    if (r.error) { setViewError(r.error); return; }
    commitViews(r.views);
    setSaveOpen(false);
    setViewName('');
    setViewError(null);
  };
  // Aplica um modelo pronto e guarda o layout anterior para o "Desfazer".
  const applyPreset = (name: string, items: unknown) => { setApplied({ name, before: layout }); update(normalizeLayout(items, WIDGETS)); };

  const stats = useMemo(() => {
    const m = salesMetrics(opportunities, pipelines, period);
    const isKind = (stage: string, kind: string) => stageInfo(stage, pipelines)?.kind === kind;
    // Registro ainda na fase de lead não é oportunidade: fica fora do total e da conversão, como nas outras contas.
    const deals = opportunities.filter((o) => !o.isLead);
    const won = deals.filter((o) => isKind(o.stage, 'WON'));
    const open = opportunities.filter((o) => !o.isLead && isKind(o.stage, 'OPEN'));
    return {
      ...m,
      total: deals.length,
      conversion: deals.length ? won.length / deals.length : 0,
      // Funil escolhido no widget (ou o primeiro ativo): etapas de lead contam leads; as demais, oportunidades.
      byStage: funnelRows(funnelPipe, opportunities, leads, pipelines).map((r) => ({ id: r.id, label: r.label, color: r.color, count: r.count, value: r.cents / 100, isLead: r.isLeadStage })),
      biggest: [...open].sort((a, b) => (b.value || 0) - (a.value || 0)).slice(0, 5),
    };
  }, [opportunities, pipelines, period, leads, funnelPipe]);

  // "Tudo" não tem janela: os leads do site contam só desde que o Analytics começou a medir as sessões.
  const siteSince = site.status === 'ok' ? firstMeasuredDay(site.data.daily) : null;

  const data: DashData = {
    period, loading, stats, navigate, site,
    funnel: { pipelineId: funnelPipe?.id, name: funnelPipe?.name ?? '', options: activePipelines(pipelines).map((p) => ({ id: p.id, name: p.name })), choose: chooseFunnel },
    realLeads: crmMode === 'api',
    realTasks: syncMode === 'api',
    lm: useMemo(() => leadMetrics(leads, period), [leads, period]),
    origins: useMemo(() => leadOrigins(leads, period), [leads, period]),
    tm: useMemo(() => taskMetrics(tasks, period), [tasks, period]),
    late: useMemo(() => overdueTasks(tasks), [tasks]),
    realHistory: crmMode === 'api',
    hero: useMemo(() => {
      const w = periodWindows(period);
      // Mini gráficos: ritmo semanal das últimas 12 semanas (independe do período escolhido).
      const weekly = (measure: 'won-value' | 'leads-created') => {
        const cfg = normalizeChart({ visual: 'line', measure, granularity: 'week' });
        const res = cfg ? runChart(cfg, { opps: opportunities, pipelines, leads, tasks, history, period }) : null;
        return res?.kind === 'series' ? res.points.map((p) => p.value) : [];
      };
      const sparks = { wonSpark: weekly('won-value'), leadsSpark: weekly('leads-created') };
      if (!w) {
        const live = leads.filter((l) => !l.archivedAt);
        return { wonCents: stats.wonCents, wonCount: stats.wonCount, wonDelta: null, newLeads: live.length, siteLeads: leadsBetween(leads.filter(isSiteLead), siteSince ?? 0, Date.now()), leadsDelta: null, hasPrevious: false, ...sparks };
      }
      const cur = wonBetween(opportunities, pipelines, w.from, w.to);
      const prev = wonBetween(opportunities, pipelines, w.prevFrom, w.prevTo);
      const nl = leadsBetween(leads, w.from, w.to);
      // "Visita → lead" divide só os leads do site pelas sessões: outbound e projetos conectados não passam pelo site.
      const siteLeads = leadsBetween(leads.filter(isSiteLead), w.from, w.to);
      return { wonCents: cur.cents, wonCount: cur.count, wonDelta: changeRatio(cur.cents, prev.cents), newLeads: nl, siteLeads, leadsDelta: changeRatio(nl, leadsBetween(leads, w.prevFrom, w.prevTo)), hasPrevious: true, ...sparks };
    }, [opportunities, pipelines, period, leads, tasks, history, siteSince, stats.wonCents, stats.wonCount]),
    c: useMemo(() => ({
      owners: wonByOwner(opportunities, pipelines, period),
      lost: lostReasons(opportunities, pipelines),
      lostCents: lostCents(opportunities, pipelines),
      cycle: salesCycle(opportunities, pipelines, period),
      winRate: winRate(opportunities, pipelines),
      trend: weeklyTrend(opportunities, pipelines, 8),
      byPipeline: openByPipeline(opportunities, pipelines),
      firstContact: firstContact(leads, period),
      discard: discardReasons(leads),
      campaigns: leadCampaigns(leads, period),
      actPerson: activityByPerson(history, period),
      actKinds: activityKinds(history, period),
      actDays: activityByDay(history, 14),
      reveals: cpfReveals(history, period),
      tasksByAssignee: openTasksByAssignee(tasks),
    }), [opportunities, pipelines, period, leads, history, tasks]),
  };

  // Dados que os gráficos configuráveis leem (o mesmo CRM de sempre; a janela de tempo vem de cada gráfico).
  const chartCtx: ChartCtx = useMemo(() => ({ opps: opportunities, pipelines, leads, tasks, history, period, funnelPipelineId: funnelPipe?.id }), [opportunities, pipelines, leads, tasks, history, period, funnelPipe?.id]);

  // Métrica solta na grade: em cima de um gráfico compatível entra na comparação; em qualquer outro ponto vira um
  // gráfico novo naquela célula.
  const dropMetric = (id: MeasureId, d: MetricDrop) => {
    if (d.target === 'grid') {
      const cfg = chartForMeasure(id);
      if (cfg) update(addCustom(layout, cfg, cellAt(d.element, d.clientX, d.clientY)).layout);
      return;
    }
    const item = layout.find((i) => i.id === d.target);
    if (item?.config && canCompare(item.config, id)) update(updateCustom(layout, item.id, withExtra(item.config, id)));
  };
  const pickMetric = (id: MeasureId) => {
    const cfg = chartForMeasure(id);
    if (cfg) update(addCustom(layout, cfg).layout);
  };

  const hiddenCount = WIDGETS.filter((w) => !layout.some((i) => i.id === w.id)).length;

  return (
    <Page>
      <PageHeader
        title="Dashboard"
        subtitle={editing ? 'Arraste os blocos para onde quiser, puxe a borda ou o canto para mudar o tamanho e solte métricas na grade para montar gráficos.' : 'Visão geral do funil, dos leads e das tarefas. Personalize para ver só o que importa.'}
        actions={editing ? (
          <>
            <button type="button" className="btn" onClick={() => { setCatalogOpen(false); setBuilder({}); }}><BarChart3 size={14} /> Adicionar gráfico</button>
            <button type="button" className="btn" onClick={() => { setBuilder(null); setCatalogOpen(true); }}><Plus size={14} /> Adicionar widget{hiddenCount ? ` (${hiddenCount})` : ''}</button>
            <button type="button" className="btn" onClick={() => setResetOpen(true)}><RotateCcw size={14} /> Restaurar padrão</button>
            <button type="button" className="btn btn-solid" onClick={() => { setEditing(false); setCatalogOpen(false); setApplied(null); }}><Check size={14} /> Concluir</button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => void reload()} disabled={loading || refreshing}><RefreshCw size={14} /> Atualizar</button>
            <button type="button" className="btn" onClick={() => setEditing(true)}><SlidersHorizontal size={14} /> Personalizar</button>
          </>
        )}
      />

      {error && <ErrorBanner title={error} onRetry={() => void reload()}>Os números abaixo ficam zerados até carregar.</ErrorBanner>}
      {historyPartial && layout.some((i) => HISTORY_WIDGET.test(i.id) || i.config?.measure === 'actions') && (
        <p className="tr-hint" role="status">Os blocos de atividade da equipe contam só parte do histórico deste período. Escolha um período menor para ver tudo.</p>
      )}

      <div className="chip-row" role="group" aria-label="Período do valor ganho">
        {PERIODS.map((p) => (
          <button key={p.id} type="button" className={`chip ${period === p.id ? 'active' : ''}`} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      {stats.wonWithoutDate > 0 && period !== 'all' && (
        <p className="text-xs text-muted" style={{ margin: '0 0 16px' }}>
          {stats.wonWithoutDate} {stats.wonWithoutDate === 1 ? 'oportunidade ganha não tem' : 'oportunidades ganhas não têm'} data de fechamento e só {stats.wonWithoutDate === 1 ? 'entra' : 'entram'} em "Tudo".
        </p>
      )}

      {editing && (
        <div className="dash-presets" role="group" aria-label="Modelos prontos">
          <span className="dash-presets-label">Modelos prontos</span>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="chip" title={p.description} onClick={() => applyPreset(p.name, p.items)}>{p.name}</button>
          ))}
          <button type="button" className="chip" title="O layout de fábrica da Dashboard" onClick={() => applyPreset('Padrão', defaultLayout(WIDGETS))}>Padrão</button>
          {views.map((v) => (
            <span key={v.id} className="dash-view">
              <button type="button" className="chip" title="Visão salva por você" onClick={() => applyPreset(v.name, v.items)}>{v.name}</button>
              <button type="button" className="dash-view-x" aria-label={`Apagar a visão ${v.name}`} title="Apagar visão" onClick={() => commitViews(removeView(views, v.id))}><X size={12} /></button>
            </span>
          ))}
          <button type="button" className="chip chip-dashed" disabled={views.length >= MAX_VIEWS} title={views.length >= MAX_VIEWS ? `O limite é de ${MAX_VIEWS} visões` : 'Guardar a Dashboard como está, com um nome'} onClick={() => { setViewError(null); setSaveOpen(true); }}><Save size={12} /> Salvar visão atual</button>
        </div>
      )}
      {editing && (
        <div className="dash-metrics" role="group" aria-label="Métricas para montar gráficos">
          <span className="dash-presets-label" title="Arraste para um espaço da grade para criar um gráfico, ou para cima de um gráfico seu para comparar as duas métricas. Clicar cria o gráfico no fim da Dashboard.">Métricas</span>
          {MEASURES.filter((m) => chartForMeasure(m.id)).map((m) => (
            <MetricChip key={m.id} measure={m} title={`${m.group} · ${m.label}: arraste para a grade (gráfico novo) ou para um gráfico (comparar)`} onDrop={(d) => dropMetric(m.id, d)} onPick={() => pickMetric(m.id)} />
          ))}
        </div>
      )}
      {editing && applied && (
        <div className="notice" role="status">
          <span><strong>{applied.name}</strong> aplicado. Ajuste o que quiser abaixo.</span>
          <button type="button" className="btn btn-sm" onClick={() => { update(applied.before); setApplied(null); }}>Desfazer</button>
        </div>
      )}

      {layout.length === 0 ? (
        <EmptyState title="Nenhum widget na Dashboard">
          <button type="button" className="btn btn-solid" onClick={() => { setEditing(true); setCatalogOpen(true); }}><Plus size={14} /> Adicionar widget</button>
        </EmptyState>
      ) : (
        <div className="dash-wrap">
          <DashGrid
            layout={layout}
            editing={editing}
            limits={(id) => limitsOf(id, WIDGETS)}
            onChange={update}
            render={(item) => {
              const base = WIDGET_BY_ID.get(item.id);
              const chart = isCustomId(item.id) ? item.config : undefined;
              if (!base && !chart) return null;
              const title = base?.title ?? chartTitle(chart!);
              return {
                title,
                body: base ? base.render(data) : <ChartWidget cfg={chart!} ctx={chartCtx} />,
                accepts: chart ? comparableMeasures(chart).filter((m) => canCompare(chart, m.id)).map((m) => m.id) : undefined,
                tools: (
                  <>
                    {chart && <button type="button" className="icon-btn bare" onClick={() => setBuilder({ id: item.id })} aria-label={`Editar ${title}`} title="Editar gráfico"><Pencil size={14} /></button>}
                    <button type="button" className="icon-btn bare" onClick={() => update(removeItem(layout, item.id))} aria-label={`Tirar ${title}`} title="Tirar da Dashboard"><X size={15} /></button>
                  </>
                ),
              };
            }}
          />
        </div>
      )}

      {builder && (
        <ChartBuilder
          initial={builder.id ? layout.find((i) => i.id === builder.id)?.config : undefined}
          ctx={chartCtx}
          onClose={() => setBuilder(null)}
          onSave={(cfg) => { update(builder.id ? updateCustom(layout, builder.id, cfg) : addCustom(layout, cfg).layout); setBuilder(null); }}
        />
      )}

      {catalogOpen && (
        <SidePanel
          title="Adicionar widget"
          subtitle="Escolha o que passa a aparecer na sua Dashboard. Só você vê este layout."
          onClose={() => setCatalogOpen(false)}
          footer={<button type="button" className="btn btn-solid" onClick={() => setCatalogOpen(false)}>Fechar</button>}
        >
          {GROUPS.map((group) => (
            <section key={group} className="dash-catalog-group">
              <h3 className="section-title">{group}</h3>
              <ul className="row-list">
                {WIDGETS.filter((w) => w.group === group).map((w) => {
                  const added = layout.some((i) => i.id === w.id);
                  return (
                    <li key={w.id} className="row-item">
                      <w.Icon size={16} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
                      <div className="cell-stack">
                        <span className="cell-primary">{w.title}</span>
                        <span className="text-xs text-muted">{w.description}</span>
                      </div>
                      {added
                        ? <button type="button" className="btn btn-sm" onClick={() => update(removeItem(layout, w.id))}>Tirar</button>
                        : <button type="button" className="btn btn-sm btn-solid" onClick={() => update(addItem(layout, w.id, WIDGETS))}><Plus size={12} /> Adicionar</button>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </SidePanel>
      )}

      {saveOpen && (
        <PopupDialog
          title="Salvar esta visão"
          description="Guarda a Dashboard como está agora (widgets, posições, tamanhos e gráficos) com um nome, para voltar a ela com um clique."
          onClose={() => setSaveOpen(false)}
          footer={(
            <>
              <button type="button" className="btn" onClick={() => setSaveOpen(false)}>Cancelar</button>
              <button type="button" className="btn btn-solid" onClick={submitView}>Salvar visão</button>
            </>
          )}
        >
          <label className="field">
            <span className="field-label">Nome da visão</span>
            <input className="input" autoFocus value={viewName} maxLength={MAX_NAME} placeholder="Ex.: Reunião de segunda" onChange={(e) => { setViewName(e.target.value); setViewError(null); }} onKeyDown={(e) => { if (e.key === 'Enter') submitView(); }} />
            {viewError && <span className="field-error">{viewError}</span>}
          </label>
        </PopupDialog>
      )}

      {resetOpen && (
        <PopupDialog
          title="Restaurar o layout padrão?"
          description="Os widgets voltam para a posição e o tamanho de fábrica. O layout que você montou é descartado."
          tone="warning"
          onClose={() => setResetOpen(false)}
          footer={(
            <>
              <button type="button" className="btn" onClick={() => setResetOpen(false)}>Cancelar</button>
              <button type="button" className="btn btn-solid" onClick={() => { clearLayout(key); setLayout(defaultLayout(WIDGETS)); setResetOpen(false); }}>Restaurar</button>
            </>
          )}
        />
      )}
    </Page>
  );
}

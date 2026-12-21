import { useState } from 'react';
import { AlignHorizontalSpaceAround, AreaChart, BarChart3, BarChartHorizontal, Filter, Grid3x3, Layers, LayoutGrid, LineChart, PieChart, ScatterChart, Sun, Target, TrendingUp, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { CATEGORIES, COMPARE_VISUALS, MAX_EXTRAS, MEASURE_BY_ID, SERIES_COLORS, TOP_N_OPTIONS, VISUALS, VISUAL_BY_ID, canCompare, chartTitle, comparableMeasures, compatibleMeasures, normalizeChart, withExtra, withVisual, withoutMeasure } from '../lib/chartSpec';
import type { ChartConfig, DimId, Granularity, MeasureId, VisualId } from '../lib/chartSpec';
import type { ChartCtx } from '../lib/chartData';
import { CustomSelect, Field, SidePanel, Switch } from '../../../shared/components/ui';
import { ChartBody, chartScope } from './ChartWidget';
import MetricChip from './MetricChip';

// Interface padrão para criar e editar gráficos da Dashboard. O visual vem primeiro; os campos que aparecem são
// os que aquele visual pede (lib/chartSpec.ts), e a lista de medidas só traz o que ele sabe mostrar. A prévia fica
// no topo, ao vivo, e é onde se soltam as métricas puxadas para comparar (linha, área, colunas e barras).

const ICON: Record<VisualId, LucideIcon> = {
  line: LineChart, area: AreaChart, columns: BarChart3, stacked: Layers, donut: PieChart, bars: BarChartHorizontal, pareto: TrendingUp, funnel: Filter,
  treemap: LayoutGrid, sunburst: Sun, heatmap: Grid3x3, scatter: ScatterChart, boxplot: AlignHorizontalSpaceAround, radial: Target,
};

const DEFAULT: ChartConfig = normalizeChart({ visual: 'bars', measure: 'won-value', dimension: 'owner' })!;

const TOP_LABEL: Record<string, string> = { donut: 'Quantas fatias', bars: 'Quantas barras', pareto: 'Quantas barras', stacked: 'Quantos grupos', treemap: 'Quantos grupos', sunburst: 'Quantos grupos' };
const TOP_HINT = 'O que passar disso é somado em "Outros".';

export default function ChartBuilder({ initial, ctx, onSave, onClose }: { initial?: ChartConfig; ctx: ChartCtx; onSave: (cfg: ChartConfig) => void; onClose: () => void }) {
  const [cfg, setCfg] = useState<ChartConfig>(initial ?? DEFAULT);
  const [goalDraft, setGoalDraft] = useState<string | null>(null);
  const visual = VISUAL_BY_ID.get(cfg.visual)!;
  const measure = MEASURE_BY_ID.get(cfg.measure)!;
  const has = (slot: (typeof visual.slots)[number]) => visual.slots.includes(slot);
  const patch = (p: Partial<ChartConfig>) => {
    if ('measure' in p || 'visual' in p) setGoalDraft(null);
    setCfg((c) => normalizeChart({ ...c, ...p }) ?? c);
  };
  const measures = compatibleMeasures(cfg.visual);
  // Prévia sem o título digitado, para o título automático acompanhar as escolhas.
  const auto = chartTitle({ ...cfg, title: undefined });
  const series = [cfg.measure, ...(cfg.extras ?? [])];
  const comparable = COMPARE_VISUALS.includes(cfg.visual);
  const candidates = comparableMeasures(cfg).filter((m) => !cfg.extras?.includes(m.id));
  const full = (cfg.extras?.length ?? 0) >= MAX_EXTRAS;

  return (
    <SidePanel
      title={initial ? 'Editar gráfico' : 'Adicionar gráfico'}
      subtitle="Escolha como ver, depois o que medir. A prévia usa os seus dados de agora."
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-solid" onClick={() => onSave(cfg)}>{initial ? 'Salvar' : 'Adicionar à Dashboard'}</button>
        </>
      )}
    >
      <div className="form-stack">
        <section aria-label="Prévia" className="cb-preview" data-metric-drop="builder" data-metric-accepts={candidates.filter((m) => canCompare(cfg, m.id)).map((m) => m.id).join(' ')}>
          <div className="cb-preview-head"><strong>{chartTitle(cfg)}</strong><span className="text-xs text-muted">{chartScope(cfg, ctx)}</span></div>
          {comparable && (
            <ul className="cb-series" aria-label="Métricas no gráfico">
              {series.map((id, i) => (
                <li key={id} className="cb-series-pill">
                  <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                  {MEASURE_BY_ID.get(id)?.label}
                  {series.length > 1 && <button type="button" aria-label={`Tirar ${MEASURE_BY_ID.get(id)?.label} do gráfico`} title="Tirar do gráfico" onClick={() => setCfg((c) => withoutMeasure(c, id))}><X size={12} /></button>}
                </li>
              ))}
            </ul>
          )}
          <ChartBody cfg={cfg} ctx={ctx} height={200} />
          <div className="cb-drop-hint" aria-hidden="true">Solte aqui para comparar</div>
        </section>

        <section aria-label="Comparar métricas" className="cb-compare">
          <h3 className="section-title">Comparar métricas</h3>
          {!comparable ? (
            <p className="text-xs text-muted">Linha, área, colunas e barras aceitam mais de uma métrica no mesmo gráfico. Escolha um desses em "Como ver".</p>
          ) : full ? (
            <p className="text-xs text-muted">Este gráfico já tem {MAX_EXTRAS + 1} métricas. Tire uma para pôr outra.</p>
          ) : candidates.length === 0 ? (
            <p className="text-xs text-muted">Nenhuma outra métrica combina com este gráfico{visual.shape === 'ranking' ? ` dividido por ${measure.dims.find((d) => d.id === cfg.dimension)?.label.toLowerCase() ?? 'este corte'}` : ''}.</p>
          ) : (
            <>
              <p className="text-xs text-muted">Arraste uma métrica para o gráfico acima, ou clique nela. Valores em R$ e quantidades ganham um eixo de cada lado.</p>
              <div className="metric-chips">
                {candidates.map((m) => <MetricChip key={m.id} measure={m} title={`${m.group} · ${m.label}`} onPick={() => setCfg((c) => withExtra(c, m.id))} onDrop={() => setCfg((c) => withExtra(c, m.id))} />)}
              </div>
            </>
          )}
        </section>

        <section aria-label="Como ver">
          <h3 className="section-title">Como ver</h3>
          {CATEGORIES.map((cat) => (
            <div key={cat.id} className="cb-cat">
              <div className="cb-cat-head"><strong>{cat.label}</strong><span className="text-xs text-muted">{cat.hint}</span></div>
              <div className="cb-visuals">
                {VISUALS.filter((v) => v.category === cat.id).map((v) => {
                  const Icon = ICON[v.id];
                  return (
                    <button key={v.id} type="button" className="cb-visual" aria-pressed={cfg.visual === v.id} onClick={() => setCfg((c) => withVisual(c, v.id))}>
                      <Icon size={16} aria-hidden="true" />
                      <span>{v.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-xs text-muted cb-visual-note">{visual.description}</p>
        </section>

        <Field label="O que medir" hint={series.length > 1 ? 'A métrica principal. As outras ficam ao lado dela no gráfico.' : 'Só aparecem as medidas que este gráfico sabe mostrar.'}>
          <CustomSelect className="select" value={cfg.measure} onChange={(e) => patch({ measure: e.target.value as MeasureId })} aria-label="O que medir">
            {measures.map((m) => <option key={m.id} value={m.id}>{m.group} · {m.label}</option>)}
          </CustomSelect>
        </Field>

        {has('dimension') && (
          <Field label="Dividir por" hint="Cada valor vira uma parte do gráfico.">
            <CustomSelect className="select" value={cfg.dimension ?? ''} onChange={(e) => patch({ dimension: e.target.value as DimId })} aria-label="Dividir por">
              {measure.dims.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </CustomSelect>
          </Field>
        )}

        {has('dimension2') && (
          <Field label="Depois por" hint="O segundo nível, dentro de cada grupo.">
            <CustomSelect className="select" value={cfg.dimension2 ?? ''} onChange={(e) => patch({ dimension2: e.target.value as DimId })} aria-label="Depois por">
              {measure.dims.filter((d) => d.id !== cfg.dimension).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </CustomSelect>
          </Field>
        )}

        {has('goal') && (
          <Field label={`Meta (${measure.unit === 'money' ? 'R$' : 'unidades'})`} hint="O gráfico mostra quanto da meta já foi atingido no período escolhido no topo da Dashboard.">
            <input
              className="input"
              type="number"
              min={1}
              step={measure.unit === 'money' ? 100 : 1}
              value={goalDraft !== null ? goalDraft : (cfg.goal ?? '')}
              onChange={(e) => {
                const raw = e.target.value;
                setGoalDraft(raw);
                const n = Number(raw);
                if (raw.trim() !== '' && Number.isFinite(n) && n > 0) patch({ goal: n });
              }}
              onBlur={() => setGoalDraft(null)}
              aria-label="Meta"
            />
          </Field>
        )}

        {has('stackBy') && (
          <Field label="Empilhar por" hint="Cada coluna é dividida por este corte.">
            <CustomSelect className="select" value={cfg.stackBy ?? ''} onChange={(e) => patch({ stackBy: e.target.value as DimId })} aria-label="Empilhar por">
              {measure.dims.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </CustomSelect>
          </Field>
        )}

        {has('granularity') && (
          <Field label="Agrupar por tempo" hint={cfg.granularity === 'day' ? 'Os últimos 30 dias, um ponto por dia.' : 'As últimas 12 semanas, um ponto por semana.'}>
            <div className="chip-row" role="group" aria-label="Agrupar por tempo" style={{ marginBottom: 0 }}>
              {([['day', 'Por dia'], ['week', 'Por semana']] as [Granularity, string][]).map(([id, label]) => (
                <button key={id} type="button" className={`chip ${cfg.granularity === id ? 'active' : ''}`} aria-pressed={cfg.granularity === id} onClick={() => patch({ granularity: id })}>{label}</button>
              ))}
            </div>
          </Field>
        )}

        {has('compare') && series.length === 1 && (
          <div className="cb-switch">
            <div className="cell-stack"><span className="cell-primary">Comparar com o período anterior</span><span className="text-xs text-muted">Mostra uma segunda linha, do mesmo tamanho, logo antes.</span></div>
            <Switch checked={cfg.compare} onChange={(v) => patch({ compare: v })} label="Comparar com o período anterior" />
          </div>
        )}

        {has('topN') && (
          <Field label={TOP_LABEL[cfg.visual] ?? 'Quantos itens'} hint={TOP_HINT}>
            <CustomSelect className="select" value={String(cfg.topN)} onChange={(e) => patch({ topN: Number(e.target.value) })} aria-label={TOP_LABEL[cfg.visual] ?? 'Quantos itens'}>
              {TOP_N_OPTIONS.map((n) => <option key={n} value={String(n)}>{n}</option>)}
            </CustomSelect>
          </Field>
        )}

        <Field label="Título" hint="Deixe vazio para usar o automático.">
          <input className="input" value={cfg.title ?? ''} maxLength={60} placeholder={auto} onChange={(e) => setCfg((c) => ({ ...c, title: e.target.value || undefined }))} aria-label="Título" />
        </Field>

      </div>
    </SidePanel>
  );
}

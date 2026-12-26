import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, Globe, Plus } from 'lucide-react';
import { pipelineStats } from '../../dashboard/lib/pipelineStats';
import { sourcesKnown, useProjectsLoad } from '../../projects/lib/projectSources';
import { useShell } from '../../../shared/lib/shell';
import { useStore } from '../../../shared/lib/store';
import { isDefaultPipeline } from '../lib/workflowDiff';
import { useSyncMode } from '../lib/workflowSync';
import { pipelinesStore } from '../mocks/pipelines';
import { CustomSelect, EmptyState, SearchBox } from '../../../shared/components/ui';
import { LabelBadge, StatusBadge } from '../../../shared/components/badges';

export default function FunnelWorkflowGallery() {
  const { navigate } = useShell();
  const [pipelines] = useStore(pipelinesStore);
  const syncMode = useSyncMode();
  const known = sourcesKnown(syncMode === 'api', useProjectsLoad().status);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');

  const activePipelines = useMemo(() => pipelines.filter((p) => !p.archivedAt), [pipelines]);
  const tags = useMemo(() => [...new Set(activePipelines.flatMap((p) => p.taskTags))].sort(), [activePipelines]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activePipelines.filter((p) => (!tag || p.taskTags.includes(tag)) && (!q || `${p.name} ${p.offer}`.toLowerCase().includes(q)));
  }, [activePipelines, search, tag]);

  return (
    <>
      <div className="pane-head">
        <p className="section-sub" style={{ margin: 0 }}>
          Cada funil desenhado de ponta a ponta: fontes, etapas, tarefas, automações e webhooks.
        </p>
        <button type="button" className="btn btn-solid" onClick={() => navigate('/oportunidades/pipelines/nova')}>
          <Plus size={14} /> Novo funil
        </button>
      </div>

      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar funil ou oferta…" />
        <CustomSelect className="select select-sm" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filtrar por tag de tarefa">
          <option value="">Todas as tags de tarefa</option>
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </CustomSelect>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={activePipelines.length === 0 ? 'Nenhum funil ainda. Crie o primeiro' : 'Nenhum funil encontrado'}
          action={
            <div style={{ marginTop: '12px' }}>
              <button type="button" className="btn btn-solid" onClick={() => navigate('/oportunidades/pipelines/nova')}>
                <Plus size={14} /> {activePipelines.length === 0 ? 'Criar o primeiro funil' : 'Criar novo funil'}
              </button>
            </div>
          }
        >
          {activePipelines.length === 0 ? 'Um funil organiza as etapas e os requisitos de cada venda. Comece por um modelo.' : 'Ajuste a busca ou crie uma nova pipeline de vendas.'}
        </EmptyState>
      ) : (
        <div className="funnel-grid">
          {filtered.map((p) => {
            const st = pipelineStats(p);
            return (
              <button key={p.id} type="button" className="funnel-card" onClick={() => navigate(`/automacoes/workflow/${p.id}`)}>
                <div className="bento-content">
                  <div className="bento-left">
                    <div className="funnel-card-head">
                      <div className="cell-stack">
                        <span className="funnel-card-title">{p.name}</span>
                        <span className="text-sm text-muted">{p.offer}</span>
                      </div>
                      {isDefaultPipeline(p) ? (
                        <LabelBadge tone="accent" icon={<Globe size={11} />} title="Recebe os envios diretos do site Kalidash (/api/public/leads)">
                          Site · Default
                        </LabelBadge>
                      ) : (
                        p.sources.length === 0 && known && (
                          <StatusBadge tone="warning" title="Nenhuma fonte alimenta este funil">
                            <AlertTriangle size={11} /> Sem fonte
                          </StatusBadge>
                        )
                      )}
                    </div>
                    <div className="funnel-card-stats">
                      <div><strong>{st.records}</strong><span>registros</span></div>
                      <div><strong>{st.tasks}</strong><span>requisitos</span></div>
                      <div><strong>{p.steps.length}</strong><span>{p.steps.length === 1 ? 'automação' : 'automações'}</span></div>
                      {st.overdue > 0 && <div className="is-warn"><strong>{st.overdue}</strong><span>atrasadas</span></div>}
                      {st.blocked > 0 && <div className="is-danger"><strong>{st.blocked}</strong><span>bloqueados</span></div>}
                    </div>
                  </div>
                  <div className="bento-right">
                    <div className="bento-cta">
                      Abrir workflow <ChevronRight size={14} />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

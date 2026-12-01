import { useEffect, useMemo, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { apiFetch } from '../../../shared/api/http';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { formatDate } from '../../../shared/lib/format';
import { useStore } from '../../../shared/lib/store';
import type { Note, Opportunity } from '../../../shared/types';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { loadHistoryFor } from '../lib/historySync';
import { historyStore } from '../lib/history';
import { buildPipelineHistoryGroups, resolveRelatedRecords } from '../lib/pipelineHistory';
import type { HistoryScope, PipelineHistoryItem } from '../lib/pipelineHistory';
import { leadsStore } from '../mocks/leads';
import { sampleOppsStore } from '../mocks/opportunities';
import { companiesStore, peopleStore } from '../mocks/people';

type Props = {
  scope: HistoryScope;
  opportunities?: Opportunity[];
  liveNotes?: { opportunityId: string; notes: Note[] };
  focusPipelineId?: string;
  createdAt?: string;
  createdLabel?: string;
};

const formatWhen = (iso: string) => {
  if (!iso) return 'Criação';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return formatDate(iso) ?? iso;
  return new Date(parsed).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};

export default function PipelineHistoryTimeline({
  scope,
  opportunities,
  liveNotes,
  focusPipelineId,
  createdAt,
  createdLabel = 'Cadastro criado',
}: Props) {
  const crmMode = useCrmMode();
  const [history] = useStore(historyStore);
  const [leads] = useStore(leadsStore);
  const [people] = useStore(peopleStore);
  const [companies] = useStore(companiesStore);
  const [pipelines] = useStore(pipelinesStore);
  const [samples] = useStore(sampleOppsStore);
  const [fetchedOpps, setFetchedOpps] = useState<Opportunity[]>([]);
  const [notesByOppId, setNotesByOppId] = useState<Record<string, Note[]>>({});
  const [toggles, setToggles] = useState<Record<string, boolean>>({});

  // Se o pai não passou as oportunidades (ex.: ficha de Lead), busca uma vez quando estiver no modo API.
  useEffect(() => {
    if (opportunities !== undefined || crmMode !== 'api') return;
    let cancelled = false;
    apiFetch('/api/leads')
      .then((res) => (res.ok ? res.json() : []))
      .then((data: Opportunity[] | null) => {
        if (!cancelled) setFetchedOpps(Array.isArray(data) ? data : []);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [opportunities, crmMode]);

  const effectiveOpps = useMemo(() => {
    const base = opportunities ?? fetchedOpps;
    return crmMode === 'api' ? base : [...base, ...samples];
  }, [opportunities, fetchedOpps, crmMode, samples]);

  const related = useMemo(
    () => resolveRelatedRecords({ scope, people, companies, leads, opportunities: effectiveOpps }),
    [scope, people, companies, leads, effectiveOpps],
  );

  // Carrega o histórico completo do servidor para todas as entidades relacionadas (sem duplicar chamadas já feitas).
  const relatedEntityKey = useMemo(() => {
    const ids = [
      ...Array.from(related.personIds).map((id) => `person:${id}`),
      ...Array.from(related.companyIds).map((id) => `company:${id}`),
      ...related.leads.map((l) => `lead:${l.id}`),
      ...related.opportunities.map((o) => `opportunity:${o.id}`),
    ];
    return ids.sort().join('|');
  }, [related]);

  useEffect(() => {
    if (crmMode !== 'api') return;
    for (const pid of related.personIds) loadHistoryFor('person', pid);
    for (const cid of related.companyIds) loadHistoryFor('company', cid);
    for (const l of related.leads) loadHistoryFor('lead', l.id);
    for (const o of related.opportunities) loadHistoryFor('opportunity', o.id);
  }, [crmMode, relatedEntityKey, related]);

  // Busca as anotações de todas as oportunidades relacionadas em outras pipelines.
  const oppNoteTargetsKey = useMemo(
    () =>
      related.opportunities
        .filter((o) => !o.isSample && o.id !== liveNotes?.opportunityId)
        .map((o) => o.id)
        .sort()
        .join('|'),
    [related.opportunities, liveNotes?.opportunityId],
  );

  useEffect(() => {
    if (!oppNoteTargetsKey) return;
    let cancelled = false;
    const ids = oppNoteTargetsKey.split('|').filter(Boolean);
    Promise.all(
      ids.map(async (id) => {
        try {
          const res = await apiFetch(`/api/leads/notes?opportunityId=${encodeURIComponent(id)}`);
          if (!res.ok) return [id, []] as [string, Note[]];
          const data = (await res.json().catch(() => [])) as Note[] | null;
          return [id, Array.isArray(data) ? data : []] as [string, Note[]];
        } catch {
          return [id, []] as [string, Note[]];
        }
      }),
    ).then((pairs) => {
      if (cancelled) return;
      setNotesByOppId((prev) => {
        const next = { ...prev };
        for (const [id, list] of pairs) next[id] = list;
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [oppNoteTargetsKey]);

  const mergedNotes = useMemo(() => {
    if (!liveNotes) return notesByOppId;
    return { ...notesByOppId, [liveNotes.opportunityId]: liveNotes.notes };
  }, [notesByOppId, liveNotes]);

  const groups = useMemo(
    () =>
      buildPipelineHistoryGroups({
        history,
        notesByOppId: mergedNotes,
        related,
        pipelines,
        focusPipelineId,
        createdFallback: {
          at: createdAt,
          label: createdLabel,
          pipelineId: focusPipelineId,
        },
      }),
    [history, mergedNotes, related, pipelines, focusPipelineId, createdAt, createdLabel],
  );

  const isGroupExpanded = (pipelineId: string, idx: number) => {
    if (pipelineId in toggles) return toggles[pipelineId];
    if (groups.length <= 1) return true;
    if (focusPipelineId) return pipelineId === focusPipelineId;
    return idx < 3;
  };

  const toggleGroup = (pipelineId: string, current: boolean) => {
    setToggles((prev) => ({ ...prev, [pipelineId]: !current }));
  };

  const setAllExpanded = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.pipelineId] = open;
    setToggles(next);
  };

  const totalItems = useMemo(() => groups.reduce((acc, g) => acc + g.items.length, 0), [groups]);
  const allOpen = groups.every((g, i) => isGroupExpanded(g.pipelineId, i));
  const multipleOpps = related.opportunities.length > 1;

  const renderItem = (item: PipelineHistoryItem) => (
    <div key={item.id} className="peek-tl-item">
      <div className="peek-tl-dot" data-type={item.dotType === 'DEFAULT' ? undefined : item.dotType} />
      <div className="text-xs text-muted">
        {formatWhen(item.at)}
        {item.actor && ` • ${item.actor}`}
        {(multipleOpps || scope.kind === 'person' || scope.kind === 'company') && item.recordLabel && ` • ${item.recordLabel}`}
      </div>
      <div className="font-medium text-sm">{item.title}</div>
      {item.detail && (
        <div className="text-sm text-muted" style={{ whiteSpace: 'pre-wrap' }}>
          {item.detail}
        </div>
      )}
    </div>
  );

  if (groups.length === 0) {
    return <p className="text-sm text-muted">Nenhuma alteração ou anotação registrada ainda.</p>;
  }

  return (
    <div className="pipe-hist-root">
      {groups.length > 1 && (
        <div className="pipe-hist-bar">
          <span className="pipe-hist-summary">
            {totalItems} {totalItems === 1 ? 'registro' : 'registros'} em {groups.length} {groups.length === 1 ? 'categoria' : 'categorias'}
          </span>
          <button
            type="button"
            className="pipe-hist-toggle"
            onClick={() => setAllExpanded(!allOpen)}
          >
            {allOpen ? <><Minimize2 size={12} /> Reduzir tudo</> : <><Maximize2 size={12} /> Aumentar tudo</>}
          </button>
        </div>
      )}

      <div className="pipe-hist-groups">
        {groups.map((group, idx) => {
          const open = isGroupExpanded(group.pipelineId, idx);
          const isFocus = Boolean(focusPipelineId && group.pipelineId === focusPipelineId);
          return (
            <section key={group.pipelineId} className={`pipe-hist-group ${open ? 'is-open' : 'is-collapsed'}`}>
              <header className="pipe-hist-head">
                <div className="pipe-hist-title">
                  <span
                    className="pipe-hist-dot"
                    style={{ backgroundColor: group.pipelineColor ?? 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <strong>{group.pipelineName}</strong>
                  {isFocus && <span className="pipe-hist-focus">Atual</span>}
                  <span className="pipe-hist-count">
                    {group.items.length} {group.items.length === 1 ? 'registro' : 'registros'}
                  </span>
                </div>
                <button
                  type="button"
                  className="pipe-hist-toggle"
                  aria-expanded={open}
                  onClick={() => toggleGroup(group.pipelineId, open)}
                >
                  {open ? <><Minimize2 size={12} /> Reduzir</> : <><Maximize2 size={12} /> Aumentar</>}
                </button>
              </header>

              {open && (
                <div className="pipe-hist-body">
                  <div className="peek-tl">{group.items.map(renderItem)}</div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

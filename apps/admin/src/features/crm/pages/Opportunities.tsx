import TagChip from '../../tags/components/TagChip';
import SourceName from '../components/SourceName';
import { shortSource } from '../lib/sourceName';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleDashed, CircleDot, Filter, FolderGit2, Globe, Kanban, LayoutList,
  Menu, MoreHorizontal, Paperclip, PhoneCall, Plus, Settings, Trash2, User, Users, X,
} from 'lucide-react';
import type { Lead } from '../../../shared/domain';
import type { Opportunity } from '../../../shared/types';
import { apiFetch } from '../../../shared/api/http';
import { formatCurrency } from '../../../shared/lib/format';
import { SYSTEM_COLUMNS, customColumnsFrom, resolveColumns } from '../../../shared/lib/columns';
import { useViewSettings } from '../../../shared/lib/viewSettings';
import { useAllOpportunities } from '../lib/useAllOpportunities';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { apiErrorText, asCreatedOpportunity, canEditOpportunity } from '../lib/opportunityApi';
import { useCan } from '../../access/lib/permissions';
import { useAuth } from '../../access/lib/auth';
import { usePaged } from '../../../shared/lib/usePaged';
import { useShell } from '../../../shared/lib/shell';
import { newId, useStore } from '../../../shared/lib/store';
import { leadsStore } from '../mocks/leads';
import { sampleOppsStore } from '../mocks/opportunities';
import { companiesStore, peopleStore } from '../mocks/people';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { tasksStore } from '../../workflow/mocks/tasks';
import { stageInfo } from '../../dashboard/lib/salesMetrics';
import { activePipelines, boardStages, closingStages, firstOpenStageId, oppStages, resolveStage, stageLabel } from '../../workflow/lib/stages';
import type { Pipeline, Stage, StageKind } from '../../../shared/domain';
import { avisoForLabels, pushAviso, pushErro, pushNotificacao } from '../../../shared/lib/notify';
import { reloadPipelines, reloadTasks } from '../../workflow/lib/workflowSync';
import { gateBlockers } from '../../workflow/lib/gate';
import { findSatisfiedFieldTaskIds } from '../../workflow/lib/fieldAutoComplete';
import { logChange } from '../lib/history';
import ColumnPicker from '../../../shared/components/ColumnPicker';
import GateBlockedDialog from '../../workflow/components/GateBlockedDialog';
import { LostReasonPanel } from '../components/LeadPanels';
import { lostReasonsFor } from '../lib/lostReasons';
import OpportunityDetail from '../components/OpportunityDetail';
import Peek from '../../../shared/components/Peek';
import ViewSettingsPopover from '../../../shared/components/ViewSettingsPopover';
import { EmptyState, ErrorBanner, Pagination, PopupDialog, SearchBox } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import './opportunities.css';
import { TagManagerButton } from '../../tags/components/TagsAdmin';
import { LabelBadge } from '../../../shared/components/badges';

const ALL = 'Visão Geral';

// Colunas do Kanban = as etapas ABERTAS do funil selecionado. As de lead têm o próprio quadro e Ganho/Perdido são a
// conclusão do negócio (a faixa "Fechar negócio" no fim do quadro), não uma coluna onde o card fica parado.
const KIND_ICON: Record<StageKind, typeof CircleDot> = { LEAD: CircleDashed, OPEN: CircleDot, WON: CheckCircle2, LOST: X };
const KIND_HINT: Record<StageKind, string> = { LEAD: 'Lead', OPEN: 'Em andamento', WON: 'Contratos assinados', LOST: 'Não avançou' };
type KanbanColumn = { id: string; title: string; hint: string; Icon: typeof CircleDot; color: string };
const columnFor = (s: Stage): KanbanColumn => ({
  id: s.id, title: s.name, Icon: KIND_ICON[s.kind], color: s.color,
  hint: s.kind === 'OPEN' && s.probability != null ? `${s.probability}% de chance` : KIND_HINT[s.kind],
});

const LEAD_COLUMNS = [
  { key: 'novos', title: 'Novos', hint: 'Ainda sem contato' },
  { key: 'contato', title: 'Em contato', hint: 'Sendo qualificados' },
];


/** Controle horizontal do quadro Kanban no desktop: arrastar no fundo + botões de rolagem. */
function useBoardPan(ref: React.RefObject<HTMLDivElement | null>, deps: unknown[]) {
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [grabbing, setGrabbing] = useState(false);

  const syncScroll = useCallback(() => {
    const el = ref.current;
    if (!el) {
      setCanLeft(false);
      setCanRight(false);
      return;
    }
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, [ref]);

  useEffect(() => {
    syncScroll();
    const el = ref.current;
    if (!el) return;
    el.addEventListener('scroll', syncScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncScroll) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', syncScroll);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncScroll, ref, ...deps]);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (!target || target.closest('.card, button, a, input, select, textarea, [draggable="true"]')) return;
    const el = ref.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;
    e.preventDefault();
    const startX = e.clientX;
    const startScroll = el.scrollLeft;
    setGrabbing(true);

    const onMove = (ev: MouseEvent) => {
      el.scrollLeft = startScroll - (ev.clientX - startX);
    };
    const onUp = () => {
      setGrabbing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const scrollByColumn = (dir: -1 | 1) => {
    ref.current?.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  return { canLeft, canRight, grabbing, onMouseDown, scrollByColumn, scrollable: canLeft || canRight };
}

function BoardPanNav({ canLeft, canRight, onScroll }: { canLeft: boolean; canRight: boolean; onScroll: (dir: -1 | 1) => void }) {
  if (!canLeft && !canRight) return null;
  return (
    <div className="opp-board-nav" role="group" aria-label="Navegar colunas do Kanban">
      <button type="button" className="icon-btn" disabled={!canLeft} onClick={() => onScroll(-1)} aria-label="Rolar quadro para a esquerda" title="Rolar para a esquerda">
        <ChevronLeft size={16} />
      </button>
      <button type="button" className="icon-btn" disabled={!canRight} onClick={() => onScroll(1)} aria-label="Rolar quadro para a direita" title="Rolar para a direita">
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

function PipelineKanbanSection({ title, count, deps, children }: { title: string; count: number; deps: unknown[]; children: React.ReactNode }) {
  const boardRef = useRef<HTMLDivElement>(null);
  const pan = useBoardPan(boardRef, deps);
  return (
    <section className="opp-pipe-section" aria-label={`Pipeline ${title}`}>
      <div className="opp-pipe-heading">
        <span className="text-sm font-semibold">{title}</span>
        <span className="tab-count">{count}</span>
        <BoardPanNav canLeft={pan.canLeft} canRight={pan.canRight} onScroll={pan.scrollByColumn} />
      </div>
      <div
        ref={boardRef}
        className={`board ${pan.scrollable ? 'is-scrollable' : ''}`}
        data-grabbing={pan.grabbing || undefined}
        onMouseDown={pan.onMouseDown}
      >
        {children}
      </div>
    </section>
  );
}

/** Lead exibido como uma linha da lista, ao lado das oportunidades. */
const leadAsRow = (l: Lead, stageName: string, sample: boolean): Opportunity => ({
  id: l.id, title: l.name, value: 0, stage: stageName, priority: '', tags: l.tags, isLead: true, isSample: sample,
  contactName: l.origin === 'INBOUND' ? shortSource(l.sourceName) : `Trouxe: ${l.sourceName}`,
});

export default function Opportunities() {
  const { openMenu, navigate } = useShell();
  const crmMode = useCrmMode();
  const { all: opportunities, setOpportunities, loading, error, reload } = useAllOpportunities();
  const [pipelines] = useStore(pipelinesStore);
  const [leads] = useStore(leadsStore);
  const defaultPipeline = activePipelines(pipelines)[0]?.name ?? '';
  const stageOf = (o: Opportunity) => resolveStage(o, pipelines);

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [selectedContext, setSelectedContext] = useState(ALL);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const [selectedOpp, setSelectedOpp] = useState<Opportunity | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'tasks'>('overview');
  const [search, setSearch] = useState('');
  const [showLeads, setShowLeads] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [stageFilter, setStageFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');

  // Em "Visão Geral", mostra todos os funis ativos para nunca esconder leads recém-qualificados em outros funis.
  const activePipeline = useMemo(
    () => (selectedContext === ALL ? activePipelines(pipelines)[0] : pipelines.find((p) => p.name === selectedContext)),
    [pipelines, selectedContext],
  );
  const visiblePipelines = useMemo(
    () => (selectedContext === ALL ? activePipelines(pipelines) : activePipeline ? [activePipeline] : []),
    [selectedContext, pipelines, activePipeline],
  );
  const stageFilters = useMemo(() => {
    const items = visiblePipelines.flatMap((p) => oppStages(p).map((s) => ({
      id: s.id,
      label: visiblePipelines.length > 1 ? `${p.name} · ${s.name}` : s.name,
      closing: s.kind === 'WON' || s.kind === 'LOST',
    })));
    return [{ id: '', label: 'Todos os estágios', closing: false }, ...items];
  }, [visiblePipelines]);

  const { settings, update: updateSettings, reset: resetSettings } = useViewSettings();
  const [editColumns, setEditColumns] = useState(false);

  // Ir para uma etapa Perdida pede o motivo antes (D28); o servidor recusa sem ele.
  const [lostAsk, setLostAsk] = useState<{ oppId: string; stageId: string } | null>(null);
  const [gateBlocked, setGateBlocked] = useState<{ oppId: string; title: string; subtitle: string; blockers: string[] } | null>(null);

  // Excluir oportunidade (lixeira no card e na ficha): confirma antes, a API apaga com as notas e as tarefas dela.
  const can = useCan();
  const auth = useAuth();
  const me = auth.status === 'in' ? auth.user?.id : undefined;
  const canDelete = (o: Opportunity) => !o.isLead && (o.isSample || canEditOpportunity(can.has, o, me));
  const [removing, setRemoving] = useState<Opportunity | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const deleteOpportunity = async (opp: Opportunity) => {
    if (removeBusy) return;
    const drop = () => {
      setOpportunities((prev) => prev.filter((o) => o.id !== opp.id));
      setSelectedOpp((prev) => (prev?.id === opp.id ? null : prev));
    };
    if (opp.isSample) { // exemplo do protótipo: não existe na API
      sampleOppsStore.set((prev) => prev.filter((o) => o.id !== opp.id));
      drop();
      setRemoving(null);
      return;
    }
    setRemoveBusy(true);
    try {
      const res = await apiFetch(`/api/leads?id=${encodeURIComponent(opp.id)}`, { method: 'DELETE', credentials: 'include' });
      if (!res.ok && res.status !== 404) throw new Error(await apiErrorText(res));
      drop();
      setRemoving(null);
      if (res.ok) {
        logChange({ entity: 'opportunity', entityId: opp.id, entityName: opp.title, kind: 'delete', note: 'Excluída pelo pipeline, com as anotações e as tarefas dela.' });
        pushNotificacao('Oportunidade excluída', `"${opp.title}" saiu do pipeline.`);
        void reloadTasks();
        void reloadPipelines();
      } else {
        pushNotificacao('Oportunidade já não existia', `"${opp.title}" já tinha sido excluída. A lista foi atualizada.`);
      }
    } catch (err) {
      pushErro('Não consegui excluir a oportunidade', err instanceof Error ? err.message : 'Tente de novo.');
    } finally {
      setRemoveBusy(false);
    }
  };

  const openOppDetail = (opp: Opportunity, initialTab: 'overview' | 'tasks' = 'overview') => {
    setDetailTab(initialTab);
    setSelectedOpp(opp);
  };

  const primaryBoardRef = useRef<HTMLDivElement>(null);
  const primaryPan = useBoardPan(primaryBoardRef, [viewMode, selectedContext, visiblePipelines.length, showLeads, stageFilter, tagFilter, search, opportunities.length]);

  const moveOpportunity = (oppId: string, stageId: string, lost?: { reason: string; note: string }) => {
    const kind = stageInfo(stageId, pipelines)?.kind;
    const original = opportunities.find((o) => o.id === oppId);
    if (kind === 'LOST' && !lost && original && !original.isLead && original.stage !== stageId) {
      setLostAsk({ oppId, stageId });
      return;
    }
    const fromName = original ? (stageOf(original).stage?.name ?? original.stage) : undefined;
    const toName = stageLabel(stageId, pipelines, original);
    // Ir para Ganho grava a data do fechamento (valor ganho por período); sair de Ganho limpa.
    const won = kind === 'WON';
    const wonAt = won ? new Date().toISOString() : null;
    // Só oportunidades da API podem falhar de verdade: exemplos do protótipo e leads não existem lá.
    const remote = !!original && !original.isSample && !original.isLead;
    const apply = (o: Opportunity): Opportunity => ({
      ...o, stage: stageId, wonAt: won ? (o.wonAt ?? wonAt) : null,
      ...(kind === 'LOST' ? (lost ? { lostReason: lost.reason, lostReasonNote: lost.note || null } : {}) : { lostReason: null, lostReasonNote: null }),
    });
    if (original?.isSample) {
      const pipe = stageOf(original).pipeline;
      if (pipe && original.stage !== stageId) {
        const blockers = gateBlockers(pipe, { kind: 'opportunity', id: original.id, name: original.title }, original.stage, stageId, {
          companies: companiesStore.get(), people: peopleStore.get(), leads, opportunities: sampleOppsStore.get(),
        });
        if (blockers.length > 0) {
          const labels = blockers.map((b) => b.requirement.label);
          const a = avisoForLabels(original.title, labels);
          pushAviso(a.title, a.detail, { kind: 'opportunity', id: oppId });
          setGateBlocked({
            oppId,
            title: a.title,
            subtitle: `Para avançar para "${toName}", conclua as tarefas obrigatórias abaixo.`,
            blockers: labels.length > 0 ? labels : [a.detail],
          });
          return;
        }
      }
      sampleOppsStore.set((prev) => prev.map((o) => (o.id === oppId ? apply(o) : o)));
      setSelectedOpp((prev) => (prev && prev.id === oppId ? apply(prev) : prev));
      if (original.stage !== stageId) {
        logChange({ entity: 'opportunity', entityId: oppId, entityName: original.title, kind: 'edit', field: 'Etapa', from: fromName, to: toName });
      }
      return;
    }
    const revert = () => {
      if (!original) return;
      setOpportunities((prev) => prev.map((o) => (o.id === oppId ? original : o)));
      setSelectedOpp((prev) => (prev && prev.id === oppId ? original : prev));
    };
    setOpportunities((prev) => prev.map((o) => (o.id === oppId ? apply(o) : o)));
    setSelectedOpp((prev) => (prev && prev.id === oppId ? apply(prev) : prev));
    apiFetch(`/api/leads/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: oppId, column_id: stageId, won, ...(lost ? { lostReason: lost.reason, lostReasonNote: lost.note } : {}) }),
    })
      .then(async (res) => {
        if (res.ok || !remote) {
          if (original && original.stage !== stageId) {
            logChange({ entity: 'opportunity', entityId: oppId, entityName: original.title, kind: 'edit', field: 'Etapa', from: fromName, to: toName });
            // Fechar o negócio é uma conclusão: avisa em vez de só mudar o card de lugar.
            if (won) pushNotificacao('Negócio ganho', `"${original.title}" · ${formatCurrency(original.value)} entrou em ${toName}.`);
          }
          if (remote) void reloadPipelines();
          return;
        }
        revert();
        if (res.status === 422) {
          // Regra do servidor (motivo fora da lista, etapa que não existe…): mostra o que ele disse.
          const text = await res.text().catch(() => '');
          let detail = text.trim();
          try { detail = (JSON.parse(text) as { error?: string }).error ?? detail; } catch { /* texto puro */ }
          pushErro('Não consegui mover a oportunidade', `${detail || 'O servidor recusou a mudança.'} O card voltou para a etapa anterior.`);
        } else if (res.status === 409) {
          // Gate no servidor: há tarefas de requisito abertas nesta fronteira de etapa.
          const body = (await res.json().catch(() => ({}))) as { blockers?: { label: string }[] };
          const labels = (body.blockers ?? []).map((b) => b.label).filter(Boolean);
          const a = avisoForLabels(original?.title ?? 'A oportunidade', labels);
          pushAviso(a.title, a.detail, { kind: 'opportunity', id: oppId });
          setGateBlocked({
            oppId,
            title: a.title,
            subtitle: `Para avançar para "${toName}", conclua as tarefas obrigatórias abaixo.`,
            blockers: labels.length > 0 ? labels : [a.detail],
          });
          void reloadTasks();
          void reloadPipelines();
        } else {
          pushErro('Não consegui mover a oportunidade', `A API respondeu ${res.status}. O card voltou para a etapa anterior.`);
        }
      })
      .catch((err) => {
        console.error('Falha ao mover oportunidade:', err);
        if (!remote) return;
        revert();
        pushErro('Sem conexão com a API', 'A oportunidade voltou para a etapa anterior.');
      });
  };

  const handleOpportunityChange = (updated: Opportunity) => {
    if (updated.isSample) {
      sampleOppsStore.set((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } else {
      setOpportunities((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    }
    setSelectedOpp(updated);
    if (crmMode !== 'api') {
      const doneIds = findSatisfiedFieldTaskIds(tasksStore.get(), pipelines, {
        companies: companiesStore.get(),
        people: peopleStore.get(),
        leads,
        opportunities: sampleOppsStore.get(),
      });
      if (doneIds.length > 0) {
        const doneSet = new Set(doneIds);
        const now = new Date().toISOString();
        tasksStore.set((prev) => prev.map((t) => (doneSet.has(t.id) ? { ...t, done: true, status: 'DONE', doneAt: t.doneAt ?? now } : t)));
      }
    }
  };

  const closePeek = useCallback(() => setSelectedOpp(null), []);

  const createOpportunity = async () => {
    if (crmMode !== 'api') {
      const targetPipe = selectedContext === ALL ? activePipeline : (pipelines.find((p) => p.name === selectedContext) ?? activePipeline);
      const created: Opportunity = {
        id: newId('opp'),
        title: 'Nova Oportunidade',
        value: 1500,
        stage: firstOpenStageId(targetPipe) ?? 'q4:qualificacao',
        priority: 'MEDIUM',
        tags: ['Novo'],
        pipeline: selectedContext === ALL ? defaultPipeline : selectedContext,
        created_at: new Date().toISOString(),
        isSample: true,
      };
      sampleOppsStore.set((prev) => [created, ...prev]);
      return;
    }
    try {
      const res = await apiFetch(`/api/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Nova Oportunidade', value: 1500, stage: firstOpenStageId(activePipeline) ?? 'INBOUND', tags: ['Novo'],
          pipeline: selectedContext === ALL ? defaultPipeline : selectedContext,
        }),
      });
      if (!res.ok) {
        pushErro('Não consegui criar a oportunidade', res.status === 401 || res.status === 403 ? 'Seu perfil ou sua sessão não permite criar.' : `A API respondeu ${res.status}. Nada foi criado.`);
        return;
      }
      // só entra na lista algo que tenha cara de oportunidade: nunca um corpo de erro
      const created = asCreatedOpportunity(await res.json().catch(() => null));
      if (!created) {
        pushErro('Não consegui criar a oportunidade', 'A resposta da API veio em formato inesperado. Recarregue a página para conferir.');
        return;
      }
      setOpportunities((prev) => [created, ...prev]);
    } catch (err) {
      console.error('Falha ao criar oportunidade:', err);
      pushErro('Sem conexão com a API', 'A oportunidade não foi criada.');
    }
  };

  // Arrastar e soltar (Kanban)
  const handleDragStart = (e: React.DragEvent, oppId: string) => {
    e.dataTransfer.setData('oppId', oppId);
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const handleDrop = (e: React.DragEvent, stageId: string) => {
    e.preventDefault();
    const oppId = e.dataTransfer.getData('oppId');
    if (oppId) moveOpportunity(oppId, stageId);
  };

  const inContext = useCallback(
    (name: string | undefined) => selectedContext === ALL || (name || defaultPipeline) === selectedContext,
    [selectedContext, defaultPipeline],
  );

  const contextOpportunities = useMemo(() => opportunities.filter((o) => inContext(resolveStage(o, pipelines).pipeline?.name)), [opportunities, inContext, pipelines]);

  const contextLeads = useMemo(
    () => leads.filter((l) => l.status === 'ACTIVE' && inContext(pipelines.find((p) => p.id === l.pipelineId)?.name)),
    [leads, pipelines, inContext],
  );

  // Em andamento x fechadas: o fim do funil é conclusão, então o cabeçalho conta os dois separados.
  const closedCount = useMemo(
    () => contextOpportunities.filter((o) => { const k = stageOf(o).stage?.kind; return k === 'WON' || k === 'LOST'; }).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextOpportunities, pipelines],
  );
  const openCount = contextOpportunities.length - closedCount;

  const availableTags = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of contextOpportunities) {
      for (const t of o.tags ?? []) {
        const k = t.trim().toLowerCase();
        if (k && !map.has(k)) map.set(k, t.trim());
      }
    }
    if (showLeads) {
      for (const l of contextLeads) {
        for (const t of l.tags) {
          const k = t.trim().toLowerCase();
          if (k && !map.has(k)) map.set(k, t.trim());
        }
      }
    }
    return [...map.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [contextOpportunities, contextLeads, showLeads]);

  const matchesOppFilters = useCallback((o: Opportunity) => {
    if (tagFilter) {
      const target = tagFilter.toLowerCase();
      if (!(o.tags ?? []).some((t) => t.trim().toLowerCase() === target)) return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [o.title, o.contactName, o.companyName, ...(o.tags ?? [])].some((v) => v?.toLowerCase().includes(q));
  }, [search, tagFilter]);

  // Busca e filtro valem para a Lista e para o Kanban
  const visibleOpportunities = useMemo(() => (
    contextOpportunities.filter((o) => (!stageFilter || resolveStage(o, pipelines).stage?.id === stageFilter) && matchesOppFilters(o))
  ), [contextOpportunities, stageFilter, pipelines, matchesOppFilters]);

  const leadRows = useMemo(() => {
    if (!showLeads || stageFilter) return [];
    const q = search.trim().toLowerCase();
    const targetTag = tagFilter.toLowerCase();
    return contextLeads
      .filter((l) => (!targetTag || l.tags.some((t) => t.trim().toLowerCase() === targetTag)) && (!q || [l.name, l.sourceName, ...l.tags].some((v) => v.toLowerCase().includes(q))))
      .map((l) => {
        const pipe = pipelines.find((p) => p.id === l.pipelineId);
        const stageName = pipe?.stages.find((s) => s.id === l.stageId)?.name ?? (l.stageId.endsWith(':contato') ? 'Em contato' : 'Novos');
        return leadAsRow(l, stageName, crmMode !== 'api');
      });
  }, [showLeads, contextLeads, pipelines, search, stageFilter, tagFilter, crmMode]);

  const tableRows = useMemo(() => [...leadRows, ...visibleOpportunities], [leadRows, visibleOpportunities]);
  const paged = usePaged(tableRows, 20);

  const allColumns = useMemo(() => [...SYSTEM_COLUMNS, ...customColumnsFrom(opportunities)], [opportunities]);
  const visibleColumns = useMemo(() => resolveColumns(allColumns, settings.columns), [allColumns, settings.columns]);
  const hiddenColumns = useMemo(() => {
    const visible = new Set(visibleColumns.map((c) => c.id));
    return allColumns.filter((c) => !visible.has(c.id));
  }, [allColumns, visibleColumns]);
  const detailProperties = useMemo(() => visibleColumns.filter((c) => c.id !== 'title' && c.id !== 'value'), [visibleColumns]);

  const addColumn = (id: string) => updateSettings({ columns: [...settings.columns.filter((c) => c !== id), id] });
  const removeColumn = (id: string) => updateSettings({ columns: settings.columns.filter((c) => c !== id) });

  const renderCard = (opp: Opportunity) => {
    const tags = opp.tags ?? [];
    const visibleTags = tags.slice(0, 3);
    const extraTags = tags.length - visibleTags.length;

    return (
      <div key={opp.id} className="card" style={{ boxShadow: 'var(--shadow-sm)' }} draggable onDragStart={(e) => handleDragStart(e, opp.id)} onClick={() => openOppDetail(opp)}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', gap: '8px' }}>
          <span className="text-sm font-semibold">{opp.title}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            {opp.stage === 'INBOUND' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}>
                <PhoneCall size={12} />
                <span className="text-xs">Novo</span>
              </div>
            )}
            {canDelete(opp) && (
              <button
                type="button"
                className="opp-card-trash"
                title="Excluir oportunidade"
                aria-label={`Excluir a oportunidade ${opp.title}`}
                draggable={false}
                onClick={(e) => { e.stopPropagation(); setRemoving(opp); }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: tags.length > 0 ? '10px' : '12px' }}>
          {opp.contactAvatar ? (
            <img src={opp.contactAvatar} alt={opp.contactName} style={{ width: '24px', height: '24px', borderRadius: '50%', objectFit: 'cover' }} />
          ) : (
            <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--bg-surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><User size={12} color="var(--text-muted)" /></div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span className="text-xs font-medium">{opp.contactName || 'Sem contato'}</span>
            {opp.companyName && <span className="text-xs text-muted" style={{ fontSize: '10px' }}>{opp.companyName}</span>}
          </div>
        </div>
        {tags.length > 0 && (
          <div className="opp-card-tags">
            {visibleTags.map((t) => <TagChip key={t} name={t} />)}
            {extraTags > 0 && <LabelBadge title={tags.slice(3).join(' · ')}>+{extraTags}</LabelBadge>}
          </div>
        )}
        <div className="opp-card-foot">
          <span className="text-sm font-semibold text-muted opp-card-value">
            {formatCurrency(opp.value)}
            {opp.proposalUrl && <Paperclip size={12} className="opp-card-clip" aria-label="Proposta em PDF anexada" />}
          </span>
          <div className="avatar-stack">
            {opp.ownerAvatar ? (
              <img src={opp.ownerAvatar} alt={opp.ownerName} title={opp.ownerName} />
            ) : (
              <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--bg-surface)', border: '2px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><User size={12} color="var(--text-muted)" /></div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderLeadCard = (l: Lead) => (
    <div key={l.id} className="card lead-card" onClick={() => navigate('/leads')} title="Abrir na página Leads">
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', gap: '8px' }}>
        <span className="text-sm font-semibold">{l.name}</span>
        <LabelBadge tone="accent">Lead</LabelBadge>
      </div>
      <div className="text-xs text-muted" style={{ marginBottom: '8px' }}>
        <SourceName name={l.sourceName} origin={l.origin} />
      </div>
      <div className="tag-row">{l.tags.map((t) => <TagChip key={t} name={t} />)}</div>
    </div>
  );

  /** Colunas do quadro: as etapas abertas. A etapa de conclusão só vira coluna quando alguém filtra por ela. */
  const columnsOf = (pipe: Pipeline | undefined): KanbanColumn[] => {
    const picked = closingStages(pipe).find((s) => s.id === stageFilter);
    return [...boardStages(pipe), ...(picked ? [picked] : [])].map(columnFor);
  };

  /**
   * Fim do funil: Ganho e Perdido viram uma faixa de conclusão, não colunas (pedido da Carol, 13/12/2026). Arrastar
   * o card para cá encerra o negócio (Perdido ainda pede o motivo); clicar abre a lista com os fechados daquele lado.
   */
  const renderClosing = (pipe: Pipeline | undefined) => {
    const closing = closingStages(pipe);
    if (!pipe || closing.length === 0 || stageFilter) return null;
    return (
      <div className="column opp-closing" aria-label={`Fechar negócio em ${pipe.name}`}>
        <div className="column-header">
          <div className="opp-closing-title">
            <span className="text-sm font-semibold">Fechar negócio</span>
          </div>
          <div className="text-xs text-muted" style={{ marginTop: '4px' }}>Arraste o card para encerrar. Fechado sai do quadro.</div>
        </div>
        {closing.map((s) => {
          const done = contextOpportunities.filter((o) => stageOf(o).stage?.id === s.id && stageOf(o).pipeline?.id === pipe.id);
          const total = done.reduce((acc, o) => acc + (o.value || 0), 0);
          const Icon = KIND_ICON[s.kind];
          return (
            <button
              key={s.id}
              type="button"
              className="opp-closing-drop"
              style={{ '--closing-color': s.color } as React.CSSProperties}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, s.id)}
              onClick={() => { setStageFilter(s.id); setViewMode('table'); }}
              title={`Ver ${done.length === 1 ? 'a oportunidade' : 'as oportunidades'} em ${s.name} na lista`}
            >
              <span className="opp-closing-head">
                <Icon size={15} aria-hidden />
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="tab-count">{done.length}</span>
              </span>
              <span className="opp-closing-foot">
                <span className="text-xs text-muted">{s.kind === 'WON' ? 'Contratos assinados' : 'Não avançou'}</span>
                <span className="text-xs font-semibold tabular-nums">{formatCurrency(total)}</span>
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderPipelineColumns = (pipelineId: string, columns: KanbanColumn[], boardLeads: Lead[]) => (
    <>
      {showLeads && !stageFilter && LEAD_COLUMNS.map((col) => {
        const pipe = pipelines.find((p) => p.id === pipelineId);
        const firstLeadStageId = pipe?.stages.find((s) => s.kind === 'LEAD')?.id;
        const targetTag = tagFilter.toLowerCase();
        const q = search.trim().toLowerCase();
        const items = boardLeads.filter((l) => {
          const isFirst = firstLeadStageId ? l.stageId === firstLeadStageId : l.stageId.endsWith(':novos');
          const matchesCol = col.key === 'novos' ? isFirst : !isFirst;
          return (
            matchesCol &&
            (!targetTag || l.tags.some((t) => t.trim().toLowerCase() === targetTag)) &&
            (!q || [l.name, l.sourceName, ...l.tags].some((v) => v.toLowerCase().includes(q)))
          );
        });
        return (
          <div key={col.key} className="column lead-column">
            <div className="column-header" style={{ '--pipe-color': 'var(--border-focus)' } as React.CSSProperties}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={16} className="text-muted" />
                <span className="text-sm font-semibold">{col.title}</span>
                <span className="tab-count" style={{ marginLeft: '4px' }}>{items.length}</span>
              </div>
              <div className="text-xs text-muted" style={{ marginTop: '4px' }}>{col.hint} · leads não entram no valor</div>
            </div>
            {items.map(renderLeadCard)}
          </div>
        );
      })}
      {columns.filter((c) => !stageFilter || c.id === stageFilter).map((col) => {
        const items = visibleOpportunities.filter((o) => stageOf(o).stage?.id === col.id && stageOf(o).pipeline?.id === pipelineId);
        const colValue = items.reduce((acc, curr) => acc + (curr.value || 0), 0);
        return (
          <div key={col.id} className="column" onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, col.id)}>
            <div className="column-header">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="col-stage-dot" style={{ background: col.color }} aria-hidden />
                  <span className="text-sm font-semibold">{col.title}</span>
                  <span className="tab-count">{items.length}</span>
                </div>
                <MoreHorizontal size={15} className="text-muted" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                <span className="text-xs text-muted">{col.hint}</span>
                <span className="text-xs font-semibold tabular-nums">{formatCurrency(colValue)}</span>
              </div>
            </div>
            {items.map(renderCard)}
          </div>
        );
      })}
      {renderClosing(pipelines.find((p) => p.id === pipelineId))}
    </>
  );

  const activeFilterCount = (stageFilter ? 1 : 0) + (tagFilter ? 1 : 0);

  const toolbar = (
    <div className="table-toolbar opp-toolbar">
      <SearchBox value={search} onChange={setSearch} placeholder="Pesquisar por nome, contato, tag…" />
      <div className="colpicker">
        <button type="button" className={`btn ${activeFilterCount > 0 ? 'btn-active' : ''}`} onClick={() => setFilterOpen((v) => !v)} aria-expanded={filterOpen}>
          <Filter size={14} /> Filtro{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </button>
        {filterOpen && (
          <>
            <div className="click-catcher" onClick={() => setFilterOpen(false)} />
            <div className="colpicker-menu filter-menu" role="menu">
              <div className="colpicker-group">Estágio</div>
              {stageFilters.filter((s) => !s.closing).map((s) => (
                <button key={s.id} type="button" role="menuitemradio" aria-checked={stageFilter === s.id} className="colpicker-item filter-item" onClick={() => { setStageFilter(s.id); setFilterOpen(false); }}>
                  {s.label}
                  {stageFilter === s.id && <Check size={14} />}
                </button>
              ))}
              {stageFilters.some((s) => s.closing) && (
                <>
                  <div className="colpicker-group">Fechadas</div>
                  {stageFilters.filter((s) => s.closing).map((s) => (
                    <button key={s.id} type="button" role="menuitemradio" aria-checked={stageFilter === s.id} className="colpicker-item filter-item" onClick={() => { setStageFilter(s.id); setFilterOpen(false); }}>
                      {s.label}
                      {stageFilter === s.id && <Check size={14} />}
                    </button>
                  ))}
                </>
              )}
              {availableTags.length > 0 && (
                <>
                  <div className="context-menu-divider" />
                  <div className="colpicker-group">Tag</div>
                  <button type="button" role="menuitemradio" aria-checked={tagFilter === ''} className="colpicker-item filter-item" onClick={() => { setTagFilter(''); setFilterOpen(false); }}>
                    Todas as tags
                    {tagFilter === '' && <Check size={14} />}
                  </button>
                  {availableTags.map((t) => {
                    const checked = tagFilter.toLowerCase() === t.toLowerCase();
                    return (
                      <button key={t} type="button" role="menuitemradio" aria-checked={checked} className="colpicker-item filter-item" onClick={() => { setTagFilter(t); setFilterOpen(false); }}>
                        <TagChip name={t} />
                        {checked && <Check size={14} />}
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          </>
        )}
      </div>
      <button type="button" className={`btn ${showLeads ? 'btn-active' : ''}`} onClick={() => setShowLeads((v) => !v)} aria-pressed={showLeads} title={crmMode === 'api' ? 'Mostrar os leads junto das oportunidades' : 'Mostrar os leads de EXEMPLO (o CRM não está ligado nesta API)'}>
        <Users size={14} /> Ver leads{crmMode !== 'api' && ' (exemplo)'}
        <span className="tab-count">{contextLeads.length}</span>
      </button>
      <TagManagerButton className="btn" />
      {viewMode === 'kanban' && visiblePipelines.length <= 1 && (
        <BoardPanNav canLeft={primaryPan.canLeft} canRight={primaryPan.canRight} onScroll={primaryPan.scrollByColumn} />
      )}
      {viewMode === 'table' && editColumns && (
        <>
          <ColumnPicker hidden={hiddenColumns} onAdd={addColumn} />
          <button type="button" className="colpicker-done" onClick={() => setEditColumns(false)}>Concluir</button>
        </>
      )}
    </div>
  );

  return (
    <div className={`crm-scope crm-fs-${settings.fontSize} opp-page`}>
      <header
        className="header animate-header"
        style={{ padding: '32px 40px 16px', borderBottom: 'none', position: 'relative', zIndex: 50 }}
        // A animação de entrada fica presa no elemento pra sempre (fill: forwards), e isso por si
        // só cria um contexto de empilhamento — combinado com position:relative + z-index, o
        // cabeçalho passava por cima do overlay de um popup central (Peek), mesmo perdendo o
        // clique pra ele: z-index "vence" no acerto de clique, mas não na pintura. Tirando a
        // classe quando a animação termina, o cabeçalho volta a ser um z-index normal.
        onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-header')}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
          <button className="mobile-menu-btn" onClick={openMenu} aria-label="Abrir menu"><Menu size={24} /></button>

          <button
            onClick={() => setIsContextOpen(!isContextOpen)}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 8px', marginLeft: '-8px', borderRadius: '6px' }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-surface-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <FolderGit2 size={18} className="text-muted" />
            <span className="text-base font-bold">{selectedContext}</span>
            <ChevronDown size={16} className="text-muted" />
          </button>

          {can.managePipelines && (
            <button type="button" className="icon-btn bare" onClick={() => navigate('/oportunidades/pipelines')} title="Configurações das pipelines" aria-label="Configurações das pipelines">
              <Settings size={16} />
            </button>
          )}

          <span className="text-xs text-muted hide-on-mobile">
            {openCount} em andamento
            {closedCount > 0 && ` · ${closedCount} ${closedCount === 1 ? 'fechada' : 'fechadas'}`}
            {showLeads && ` · ${contextLeads.length} ${contextLeads.length === 1 ? 'lead' : 'leads'}${crmMode !== 'api' ? ' de exemplo' : ''}`}
          </span>

          {isContextOpen && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 100 }} onClick={() => setIsContextOpen(false)} />
              <div className="context-menu">
                <div className="context-menu-heading">Exibir oportunidades de</div>
                <button className="ctx-item" onClick={() => { setSelectedContext(ALL); setStageFilter(''); setIsContextOpen(false); }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Globe size={16} className="text-muted" />
                    <span className="font-medium text-sm">Visão Geral (Todas)</span>
                  </div>
                  {selectedContext === ALL && <Check size={14} />}
                </button>
                <div className="context-menu-divider" />
                <div className="context-menu-group">Suas pipelines</div>
                {activePipelines(pipelines).map((p) => (
                  <button key={p.id} className="ctx-item" onClick={() => { setSelectedContext(p.name); setStageFilter(''); setIsContextOpen(false); }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                      <span className="font-medium text-sm">{p.name}</span>
                      <span className="text-xs text-muted">{p.offer}</span>
                    </div>
                    {selectedContext === p.name && <Check size={14} />}
                  </button>
                ))}
                {can.managePipelines && (
                  <>
                    <div className="context-menu-divider" />
                    <button className="ctx-item" onClick={() => navigate('/oportunidades/pipelines')}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Settings size={16} className="text-muted" />
                        <span className="font-medium text-sm">Configurações das pipelines</span>
                      </div>
                    </button>
                    <button className="ctx-item" onClick={() => navigate('/oportunidades/pipelines/nova')}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Plus size={16} className="text-muted" />
                        <span className="font-medium text-sm">Criar nova Pipeline</span>
                      </div>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <ViewSettingsPopover
            settings={settings}
            onChange={updateSettings}
            onReset={() => { resetSettings(); setEditColumns(false); }}
            columnsSection={{ view: viewMode, editColumns, onToggleEditColumns: () => setEditColumns((v) => !v) }}
          />
          <div className="view-toggle" style={{ display: 'flex' }}>
            <button className={`view-toggle-btn ${viewMode === 'kanban' ? 'active' : ''}`} onClick={() => { setViewMode('kanban'); setEditColumns(false); }}>
              <Kanban size={14} /> <span className="hide-on-mobile">Kanban</span>
            </button>
            <button className={`view-toggle-btn ${viewMode === 'table' ? 'active' : ''}`} onClick={() => setViewMode('table')}>
              <LayoutList size={14} /> <span className="hide-on-mobile">Lista</span>
            </button>
          </div>
          <button className="btn-primary" onClick={createOpportunity}>
            <Plus size={16} strokeWidth={3} /> <span className="hide-on-mobile" style={{ marginLeft: '4px' }}>Nova Oportunidade</span>
          </button>
        </div>
      </header>

      {error && <div className="opp-error-wrap"><ErrorBanner title={error} onRetry={reload} /></div>}
      {loading && opportunities.length === 0 && (
        <div className="opp-error-wrap"><LoadingState compact items={['as oportunidades', 'os funis']} /></div>
      )}

      {viewMode === 'kanban' ? (
        <div className="animate-board opp-board-wrap">
          <div className="opp-toolbar-wrap">{toolbar}</div>
          {visiblePipelines.length <= 1 ? (
            <div
              ref={primaryBoardRef}
              className={`board ${primaryPan.scrollable ? 'is-scrollable' : ''}`}
              data-grabbing={primaryPan.grabbing || undefined}
              onMouseDown={primaryPan.onMouseDown}
            >
              {visiblePipelines[0] && renderPipelineColumns(
                visiblePipelines[0].id,
                columnsOf(visiblePipelines[0]),
                contextLeads,
              )}
            </div>
          ) : (
            visiblePipelines.map((pipe) => {
              const pipeCols = columnsOf(pipe);
              const pipeCount = visibleOpportunities.filter((o) => stageOf(o).pipeline?.id === pipe.id).length;
              const pipeLeads = contextLeads.filter((l) => l.pipelineId === pipe.id);
              return (
                <PipelineKanbanSection
                  key={pipe.id}
                  title={pipe.name}
                  count={pipeCount}
                  deps={[pipe.id, pipeCols.length, pipeCount, pipeLeads.length, showLeads, stageFilter, tagFilter, search]}
                >
                  {renderPipelineColumns(pipe.id, pipeCols, pipeLeads)}
                </PipelineKanbanSection>
              );
            })
          )}
        </div>
      ) : (
        <div className="table-container animate-board" style={{ padding: '0 32px 32px 32px' }}>
          <div className={`data-table-wrapper ${editColumns ? 'editing' : ''}`} style={{ background: 'var(--bg-surface)' }}>
            <div style={{ padding: '16px 16px 0 16px' }}>
              {toolbar}
              {editColumns && (
                <div className="table-edit-banner">
                  Modo de edição de colunas: remova com o × do cabeçalho e adicione em "Adicionar coluna". A escolha fica salva neste navegador.
                </div>
              )}
            </div>

            <div className="table-scroll">
              <table className="data-table data-table-cards">
                <thead>
                  <tr>
                    {visibleColumns.map((col) => (
                      <th key={col.id}>
                        {col.label}
                        {editColumns && col.removable && (
                          <button type="button" className="th-remove" onClick={() => removeColumn(col.id)} title={`Remover a coluna ${col.label}`} aria-label={`Remover a coluna ${col.label}`}>
                            <X size={12} />
                          </button>
                        )}
                      </th>
                    ))}
                    <th style={{ width: '48px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {paged.rows.map((opp) => (
                    <tr
                      key={opp.id}
                      onClick={() => (opp.isLead ? navigate('/leads') : openOppDetail(opp))}
                      className={`${opp.isLead ? 'lead-row' : ''} ${selectedOpp?.id === opp.id ? 'selected' : ''}`}
                      style={{ cursor: 'pointer' }}
                    >
                      {visibleColumns.map((col) => (
                        <td key={col.id} className={col.id === 'title' ? 'cell-block' : undefined} data-label={col.label}>{col.render(opp)}</td>
                      ))}
                      <td>
                        <button style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px', borderRadius: '4px' }} aria-label="Mais ações">
                          <MoreHorizontal size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && tableRows.length === 0 && (
                    <tr>
                      <td colSpan={visibleColumns.length + 1}>
                        <EmptyState title="Nenhuma oportunidade encontrada">
                          {search || stageFilter ? 'Ajuste a busca ou o filtro.' : 'Clique em "Nova Oportunidade" para começar.'}
                        </EmptyState>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />
          </div>
        </div>
      )}

      {selectedOpp && (
        <Peek mode={settings.openMode} fontSize={settings.fontSize} onClose={closePeek}>
          <OpportunityDetail
            key={`${selectedOpp.id}:${detailTab}`}
            opp={selectedOpp}
            allOpportunities={opportunities}
            variant={settings.openMode}
            initialTab={detailTab}
            onClose={closePeek}
            onChange={handleOpportunityChange}
            onMove={moveOpportunity}
            onDelete={setRemoving}
            onSwitchMode={() => updateSettings({ openMode: settings.openMode === 'side' ? 'center' : 'side' })}
            properties={detailProperties}
            hiddenColumns={hiddenColumns}
            editColumns={editColumns}
            onHideColumn={removeColumn}
            onAddColumn={addColumn}
            onToggleEditColumns={() => setEditColumns((v) => !v)}
          />
        </Peek>
      )}

      {removing && (
        <PopupDialog
          title={`Excluir a oportunidade ${removing.title}?`}
          tone="danger"
          description={<>Não dá para desfazer. A oportunidade sai do pipeline junto com as anotações e as tarefas dela.</>}
          onClose={() => { if (!removeBusy) setRemoving(null); }}
          footer={<><button type="button" className="btn" disabled={removeBusy} onClick={() => setRemoving(null)}>Cancelar</button><button type="button" className="btn btn-solid material-danger-btn" disabled={removeBusy} onClick={() => void deleteOpportunity(removing)}>{removeBusy ? 'Excluindo…' : 'Excluir'}</button></>}
        />
      )}

      {gateBlocked && (
        <GateBlockedDialog
          title={gateBlocked.title}
          subtitle={gateBlocked.subtitle}
          blockers={gateBlocked.blockers}
          onClose={() => setGateBlocked(null)}
          onViewTasks={() => {
            const target = opportunities.find((o) => o.id === gateBlocked.oppId);
            setGateBlocked(null);
            if (target) openOppDetail(target, 'tasks');
            else navigate('/tarefas');
          }}
          viewTasksLabel="Ver tarefas"
        />
      )}

      {lostAsk && (() => {
        const opp = opportunities.find((o) => o.id === lostAsk.oppId);
        const pipe = pipelines.find((p) => p.stages.some((s) => s.id === lostAsk.stageId));
        const stageName = pipe?.stages.find((s) => s.id === lostAsk.stageId)?.name ?? 'Perdida';
        return (
          <LostReasonPanel
            title={`Marcar ${opp?.title ?? 'a oportunidade'} como perdida`}
            subtitle={`Vai para a etapa ${stageName}. O motivo fica registrado na oportunidade e sai se ela voltar a uma etapa aberta.`}
            reasons={lostReasonsFor(pipe)}
            confirmLabel="Marcar como perdida"
            onClose={() => setLostAsk(null)}
            onConfirm={(reason, note) => { moveOpportunity(lostAsk.oppId, lostAsk.stageId, { reason, note }); setLostAsk(null); }}
          />
        );
      })()}
    </div>
  );
}

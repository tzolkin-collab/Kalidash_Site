import { useEffect, useRef, useState } from 'react';
import { Activity, AppWindow, Building2, CheckSquare, Columns3, EyeOff, FileText, Mail, MessageSquare, PanelRight, Paperclip, Pencil, Phone, Plus, Send, Trash2, Upload, X } from 'lucide-react';
import type { Note, Opportunity } from '../../../shared/types';
import type { Company } from '../../../shared/domain';
import { apiFetch } from '../../../shared/api/http';
import { formatCurrency, moneyToInput, parseMoney } from '../../../shared/lib/format';
import type { ColumnDef } from '../../../shared/lib/columns';
import ColumnPicker from '../../../shared/components/ColumnPicker';
import { boardStages, firstOpenStageId, lostStageId, resolveStage, wonStageId } from '../../workflow/lib/stages';
import { newId, useStore } from '../../../shared/lib/store';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { logChange } from '../lib/history';
import PipelineHistoryTimeline from './PipelineHistoryTimeline';
import { TasksTab } from './RecordTabs';
import { ReadOnlyField, SelectField, TagsField, TextField, fieldIconFor } from '../../../shared/components/fields';
import { MAX_PROPOSAL_MB, PRIORITY_OPTIONS, apiErrorText, canEditOpportunity, changeNote, mergeSaved, proposalFileError, updateBody } from '../lib/opportunityApi';
import { formAnswersOf, reusedForm } from '../lib/formAnswers';
import { extractAttributionRows, extractMaterialOrigin } from '../lib/opportunityOrigin';
import SourceName from './SourceName';
import { LabelBadge } from '../../../shared/components/badges';
import { leadsStore } from '../mocks/leads';
import { fileSize } from '../../materials/lib/materials';
import { PopupDialog } from '../../../shared/components/ui';
import type { OpportunityChanges } from '../lib/opportunityApi';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { useAuth } from '../../access/lib/auth';
import { useCan } from '../../access/lib/permissions';
import { emit } from '../../../shared/lib/events';
import { createCompanyImmediate } from '../lib/crmSync';
import { reloadTasks } from '../../workflow/lib/workflowSync';
import { tasksStore } from '../../workflow/mocks/tasks';
import { formatCnpj, isValidCnpj, stripDoc } from '../lib/documents';
import { companiesStore, peopleStore } from '../mocks/people';
import { teamStore } from '../../access/mocks/team';
import { pushErro, pushNotificacao } from '../../../shared/lib/notify';

type Tab = 'overview' | 'notes' | 'tasks' | 'emails';
type Field = 'title' | 'value';

type Props = {
  opp: Opportunity;
  allOpportunities?: Opportunity[];
  variant: 'side' | 'center';
  initialTab?: Tab;
  onClose: () => void;
  /** Chamado depois que o título ou o valor foram salvos. */
  onChange: (updated: Opportunity) => void;
  onMove: (id: string, stage: string) => void;
  /** Pede para excluir a oportunidade (a tela confirma e chama a API). Sem ele, não há lixeira. */
  onDelete?: (opp: Opportunity) => void;
  onSwitchMode: () => void;
  /** Propriedades exibidas: as colunas visíveis da Lista, sem o título. */
  properties: ColumnDef[];
  hiddenColumns: ColumnDef[];
  editColumns: boolean;
  onHideColumn: (id: string) => void;
  onAddColumn: (id: string) => void;
  onToggleEditColumns: () => void;
};

/** Mantém o valor atual na lista mesmo que a pessoa/empresa tenha sido arquivada depois. */
const withCurrent = (options: { value: string; label: string }[], id?: string, name?: string) =>
  id && !options.some((o) => o.value === id) ? [{ value: id, label: name ?? id }, ...options] : options;

const JSON_HEADERS = { 'Content-Type': 'application/json' };

const NOTE_LABELS: Record<string, string> = {
  NOTE: 'Anotação',
  CALL: 'Ligação registrada',
  MEETING: 'Reunião',
  EMAIL: 'E-mail (registro)',
};

const TABS: { id: Tab; label: string; Icon: typeof Activity }[] = [
  { id: 'overview', label: 'Visão Geral', Icon: Activity },
  { id: 'notes', label: 'Anotações', Icon: FileText },
  { id: 'tasks', label: 'Tarefas', Icon: CheckSquare },
  { id: 'emails', label: 'E-mails', Icon: MessageSquare },
];

export default function OpportunityDetail({
  opp, allOpportunities, variant, initialTab, onClose, onChange, onMove, onDelete, onSwitchMode, properties, hiddenColumns, editColumns, onHideColumn, onAddColumn, onToggleEditColumns,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'overview');
  const [pipelines] = useStore(pipelinesStore);
  const [people] = useStore(peopleStore);
  const [companies] = useStore(companiesStore);
  const [leads] = useStore(leadsStore);
  const [team] = useStore(teamStore);
  const linkedLead = opp.leadId ? leads.find((l) => l.id === opp.leadId) : leads.find((l) => l.convertedOpportunityId === opp.id);
  const effectiveSourceName = opp.sourceName || linkedLead?.sourceName;
  const effectiveOrigin = opp.origin ?? linkedLead?.origin;
  const effectiveCustomData = opp.customData ?? linkedLead?.customData;
  const formAnswers = formAnswersOf(effectiveCustomData);
  const formReused = reusedForm(effectiveCustomData);
  const attrRows = extractAttributionRows(effectiveCustomData);
  const materialOrigin = extractMaterialOrigin(effectiveCustomData);
  const crmMode = useCrmMode();
  const auth = useAuth();
  const can = useCan();
  // Ganho e perdido são a conclusão do negócio, não etapa do dia a dia: ficam nos botões do rodapé, e a lista de
  // etapas só tem as abertas (a atual entra pelo withCurrent quando a oportunidade já está fechada).
  const { pipeline: oppPipeline, stage: oppStage } = resolveStage(opp, pipelines);
  const stageOptions = boardStages(oppPipeline).map((s) => ({ value: s.id, label: s.name }));
  const wonId = wonStageId(oppPipeline) ?? 'WON';
  const lostId = lostStageId(oppPipeline);
  const closedAs = oppStage?.kind === 'WON' ? 'won' : oppStage?.kind === 'LOST' ? 'lost' : null;
  const reopenId = firstOpenStageId(oppPipeline);
  const [notes, setNotes] = useState<Note[]>([]);
  const [newNote, setNewNote] = useState('');
  const [noteType, setNoteType] = useState('NOTE');

  // Edição de título e valor. O rascunho nasce quando se clica no campo e morre ao sair dele:
  // nunca sobra texto de uma edição anterior para ser gravado por engano.
  const [editing, setEditing] = useState<Field | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(true); // evita salvar duas vezes (Enter + blur)

  const [addingCompany, setAddingCompany] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompCnpj, setNewCompCnpj] = useState('');
  const [compBusy, setCompBusy] = useState(false);
  const [compErr, setCompErr] = useState('');

  // PDF da proposta: enviar, trocar e tirar (POST/DELETE /api/leads/proposal).
  const proposalInput = useRef<HTMLInputElement>(null);
  const [proposalBusy, setProposalBusy] = useState<'upload' | 'remove' | null>(null);
  const [proposalErr, setProposalErr] = useState('');
  const [confirmRemoveProposal, setConfirmRemoveProposal] = useState(false);

  // O pai renderiza esta ficha com key={opp.id}, então o estado reinicia a cada oportunidade.
  useEffect(() => {
    if (opp.isSample) { setNotes([]); return; }
    let cancelled = false;
    apiFetch(`/api/leads/notes?opportunityId=${encodeURIComponent(opp.id)}`)
      .then(async (res) => {
        if (!res.ok) return [];
        const data: unknown = await res.json().catch(() => []);
        return Array.isArray(data) ? (data as Note[]) : [];
      })
      .then((data) => { if (!cancelled) setNotes(data); })
      .catch(console.error);
    return () => { cancelled = true; };
  }, [opp.id, opp.isSample]);

  const startEdit = (field: Field) => {
    finished.current = false;
    setError(null);
    setDraft(field === 'title' ? opp.title : opp.value ? moneyToInput(opp.value) : '');
    setEditing(field);
  };

  const finishEdit = () => {
    finished.current = true;
    setEditing(null);
    setError(null);
  };

  const addSystemNote = (content: string) => {
    if (opp.isSample) return;
    apiFetch(`/api/leads/notes`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ content, type: 'NOTE', opportunityId: opp.id }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const saved = (await res.json().catch(() => null)) as Note | null;
        if (saved && typeof saved.id === 'string') setNotes((prev) => [saved, ...prev]);
      })
      .catch(console.error);
  };

  /** Envia id, título e valor com SOMENTE o que mudou; a API devolve a oportunidade com os nomes dos vínculos. */
  const save = async (changes: OpportunityChanges, names: { contact?: string; company?: string; owner?: string } = {}) => {
    if (opp.isSample) {
      onChange({
        ...opp,
        ...(changes.title !== undefined ? { title: changes.title } : {}),
        ...(changes.value !== undefined ? { value: changes.value } : {}),
        ...(changes.priority !== undefined ? { priority: changes.priority } : {}),
        ...(changes.tags !== undefined ? { tags: changes.tags } : {}),
        ...(changes.contactId !== undefined ? { contactId: changes.contactId ?? undefined, contactName: names.contact } : {}),
        ...(changes.companyId !== undefined ? { companyId: changes.companyId ?? undefined, companyName: names.company } : {}),
        ...(changes.ownerMemberId !== undefined ? { ownerMemberId: changes.ownerMemberId ?? undefined, ownerName: names.owner } : {}),
      });
      return;
    }
    try {
      const res = await apiFetch(`/api/leads`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(updateBody(opp, changes)) });
      if (!res.ok) {
        const msg = res.status === 422 || res.status === 403 ? ((await res.json().catch(() => ({}))) as { error?: string }).error : undefined;
        throw new Error(msg ?? String(res.status));
      }
      const saved = (await res.json().catch(() => null)) as Partial<Opportunity> | null;
      onChange({ ...mergeSaved({ ...opp, ...(changes.title !== undefined ? { title: changes.title } : {}), ...(changes.value !== undefined ? { value: changes.value } : {}) }, saved) });
      if ((changes.companyId !== undefined || changes.contactId !== undefined) && tasksStore.get().some((t) => !t.done && t.requirementId)) {
        void reloadTasks();
      }
      if (changes.title !== undefined) addSystemNote(`O título foi alterado para: "${changes.title}"`);
      if (changes.value !== undefined) addSystemNote(`O valor foi alterado para: ${formatCurrency(changes.value)}`);
      changeNote(changes, names).forEach(addSystemNote);
    } catch (err) {
      const detail = err instanceof Error && !/^\d+$/.test(err.message) ? err.message : 'Nada foi alterado.';
      setError(`Não foi possível salvar. ${detail}`);
      pushErro('Não consegui salvar a oportunidade', detail);
    }
  };

  const commitEdit = () => {
    if (finished.current || !editing) return;
    if (editing === 'title') {
      const title = draft.trim();
      finishEdit();
      if (title && title !== opp.title) void save({ title });
      return;
    }
    const value = draft.trim() === '' ? 0 : parseMoney(draft);
    if (value === null) {
      setError('Valor inválido. Use, por exemplo, 5000 ou 5.000,50.');
      return; // continua editando: nada é gravado
    }
    finishEdit();
    if (value !== opp.value) void save({ value });
  };

  const handleCreateCompany = async () => {
    const cleanName = newCompName.trim();
    if (!cleanName || compBusy) return;
    if (newCompCnpj && !isValidCnpj(newCompCnpj)) {
      setCompErr('CNPJ inválido.');
      return;
    }
    const dup = newCompCnpj
      ? companies.find((c) => !c.archivedAt && c.document && stripDoc(c.document) === stripDoc(newCompCnpj))
      : undefined;
    if (dup) {
      setCompErr(`Já existe uma empresa com este CNPJ: ${dup.name}.`);
      return;
    }
    setCompBusy(true);
    setCompErr('');
    const hasCnpj = Boolean(newCompCnpj && isValidCnpj(newCompCnpj));
    const draftCompany: Company = {
      id: newId('c'),
      name: cleanName,
      document: hasCnpj ? newCompCnpj : undefined,
      status: hasCnpj ? 'ACTIVE' : 'REVIEW',
      defaultContactId: opp.contactId || undefined,
      stakeholders: opp.contactId ? [{ personId: opp.contactId, description: 'Contato padrão', tag: 'Contato padrão' }] : [],
      lifecycle: 'LEAD',
      segment: '—',
      createdAt: new Date().toISOString(),
    };
    const res = await createCompanyImmediate(draftCompany);
    setCompBusy(false);
    if (!res.ok) {
      setCompErr(res.error);
      return;
    }
    logChange({ entity: 'company', entityId: res.company.id, entityName: res.company.name, kind: 'create', note: `Criada pela oportunidade "${opp.title}"` });
    emit('empresa.criada', { entity: 'company', entityId: res.company.id, entityName: res.company.name, companyId: res.company.id, personId: opp.contactId });
    await save({ companyId: res.company.id }, { company: res.company.name });
    pushNotificacao('Empresa criada e vinculada', `"${res.company.name}" associada a "${opp.title}".`);
    setNewCompName('');
    setNewCompCnpj('');
    setAddingCompany(false);
  };

  const onEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
    if (e.key === 'Escape') { e.stopPropagation(); finishEdit(); }
  };

  const addNote = () => {
    if (!newNote.trim()) return;
    apiFetch(`/api/leads/notes`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ content: newNote, type: noteType, opportunityId: opp.id }),
    })
      .then(async (res) => {
        if (!res.ok) {
          pushErro('Não foi possível salvar a nota', await apiErrorText(res));
          return;
        }
        const saved = (await res.json().catch(() => null)) as Note | null;
        if (saved && typeof saved.id === 'string') {
          setNotes((prev) => [saved, ...prev]);
          setNewNote('');
        }
      })
      .catch(() => pushErro('Não foi possível salvar a nota', 'Verifique a conexão e tente de novo.'));
  };

  const uploadProposal = async (file: File | undefined) => {
    if (!file || proposalBusy) return;
    const bad = proposalFileError(file);
    if (bad) {
      setProposalErr(bad);
      return;
    }
    setProposalErr('');
    setProposalBusy('upload');
    const before = opp.proposalName;
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch(`/api/leads/proposal?id=${encodeURIComponent(opp.id)}`, { method: 'POST', credentials: 'include', body: form });
      if (!res.ok) throw new Error(await apiErrorText(res));
      const saved = (await res.json().catch(() => null)) as Partial<Opportunity> | null;
      const updated = mergeSaved(opp, saved);
      onChange(updated);
      const name = updated.proposalName ?? file.name;
      logChange({ entity: 'opportunity', entityId: opp.id, entityName: opp.title, kind: 'edit', field: 'Proposta (PDF)', from: before ?? '(vazio)', to: name });
      addSystemNote(before ? `A proposta foi trocada: "${before}" por "${name}"` : `A proposta "${name}" foi anexada`);
      pushNotificacao(before ? 'Proposta trocada' : 'Proposta anexada', `"${name}" em "${opp.title}".`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Tente de novo.';
      setProposalErr(`Não consegui anexar. ${detail}`);
      pushErro('Não consegui anexar a proposta', detail);
    } finally {
      setProposalBusy(null);
    }
  };

  const removeProposal = async () => {
    setConfirmRemoveProposal(false);
    if (proposalBusy || !opp.proposalUrl) return;
    setProposalErr('');
    setProposalBusy('remove');
    const before = opp.proposalName ?? 'proposta.pdf';
    try {
      const res = await apiFetch(`/api/leads/proposal?id=${encodeURIComponent(opp.id)}`, { method: 'DELETE', credentials: 'include' });
      if (!res.ok) throw new Error(await apiErrorText(res));
      const saved = (await res.json().catch(() => null)) as Partial<Opportunity> | null;
      onChange(mergeSaved(opp, saved ?? { ...opp, proposalUrl: undefined, proposalName: undefined, proposalSize: undefined, proposalAt: undefined }));
      logChange({ entity: 'opportunity', entityId: opp.id, entityName: opp.title, kind: 'edit', field: 'Proposta (PDF)', from: before, to: '(vazio)' });
      addSystemNote(`A proposta "${before}" foi removida`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Tente de novo.';
      setProposalErr(`Não consegui remover. ${detail}`);
      pushErro('Não consegui remover a proposta', detail);
    } finally {
      setProposalBusy(null);
    }
  };

  const canEdit = canEditOpportunity(can.has, opp, auth.status === 'in' ? auth.user?.id : undefined);
  const linksLive = crmMode === 'api' && !opp.isSample;
  const ownerLive = linksLive && auth.status === 'in';
  const humanNotes = notes.filter((n) => n.type === 'NOTE' || n.type === 'CALL' || n.type === 'MEETING');
  const emailNotes = notes.filter((n) => n.type === 'EMAIL');

  const renderNote = (note: Note) => (
    <div key={`note:${note.id}`} className="peek-tl-item">
      <div className="peek-tl-dot" data-type={note.type} />
      <div className="text-xs text-muted">
        {new Date(note.created_at).toLocaleString('pt-BR')}
        {note.authorName && ` • por ${note.authorName}`}
      </div>
      <div className="font-medium text-sm">{NOTE_LABELS[note.type] ?? 'Anotação'}</div>
      <div className="text-sm text-muted" style={{ whiteSpace: 'pre-wrap' }}>{note.content}</div>
    </div>
  );

  return (
    <div className="peek-detail">
      <div className="peek-topbar">
        <button type="button" className={`peek-icon-btn ${editColumns ? 'active' : ''}`} onClick={onToggleEditColumns} aria-pressed={editColumns} title={editColumns ? 'Concluir edição de propriedades' : 'Editar propriedades'}>
          <Columns3 size={16} />
        </button>
        {onDelete && !opp.isLead && (opp.isSample || canEdit) && (
          <button type="button" className="peek-icon-btn peek-icon-danger" onClick={() => onDelete(opp)} title="Excluir oportunidade" aria-label={`Excluir a oportunidade ${opp.title}`}>
            <Trash2 size={16} />
          </button>
        )}
        <button type="button" className="peek-icon-btn" onClick={onSwitchMode} title={variant === 'side' ? 'Abrir como popup central' : 'Abrir como painel lateral'}>
          {variant === 'side' ? <AppWindow size={16} /> : <PanelRight size={16} />}
        </button>
        <button type="button" className="peek-icon-btn" onClick={onClose} title="Fechar (Esc)">
          <X size={18} />
        </button>
      </div>

      <div className="peek-scroll">
        <header className="peek-header">
          {editing === 'title' ? (
            <input
              autoFocus
              className="peek-input peek-input-title"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={onEditKeyDown}
              aria-label="Título da oportunidade"
            />
          ) : (
            <h2 className="peek-title" onClick={() => startEdit('title')} title="Clique para editar">{opp.title}</h2>
          )}

          {editing === 'value' ? (
            <input
              autoFocus
              className="peek-input peek-input-value"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={commitEdit}
              onKeyDown={onEditKeyDown}
              placeholder="Ex: 5000,00"
              inputMode="decimal"
              aria-label="Valor da oportunidade"
            />
          ) : (
            <button type="button" className="peek-value" onClick={() => startEdit('value')} title="Clique para editar o valor">
              <span>{formatCurrency(opp.value)}</span>
              <Pencil size={13} className="peek-value-edit" aria-hidden="true" />
            </button>
          )}
          {error && <div className="peek-error" role="alert">{error}</div>}
        </header>

        <section className="peek-props" aria-label="Propriedades">
          {(opp.isSample || editColumns
            ? properties
            : properties.filter((col) => col.id !== 'tags' && col.id !== 'priority' && col.id !== 'value' && !(stageOptions.length > 0 && col.id === 'stage'))
          ).map((col) => (
            <div className="peek-prop" key={col.id}>
              <div className="peek-prop-label">
                <span className="prop-label-icon" aria-hidden="true">{fieldIconFor(col.label)}</span>
                <span className="prop-label-text">{col.label}</span>
              </div>
              <div className="peek-prop-value">{col.render(opp)}</div>
              {editColumns && (
                <button type="button" className="peek-icon-btn" onClick={() => onHideColumn(col.id)} title="Ocultar propriedade">
                  <EyeOff size={14} />
                </button>
              )}
            </div>
          ))}

          {!opp.isSample && (
            <>
              <TextField
                label="Valor"
                value={opp.value ? moneyToInput(opp.value) : ''}
                display={formatCurrency(opp.value)}
                placeholder="Ex.: 5000,00"
                validate={(v) => (v.trim() === '' || parseMoney(v) !== null ? null : 'Valor inválido. Use, por exemplo, 5000 ou 5.000,50.')}
                onCommit={(v) => {
                  const n = v.trim() === '' ? 0 : (parseMoney(v) ?? 0);
                  if (n !== opp.value) void save({ value: n });
                }}
              />
              {stageOptions.length > 0 && (
                <SelectField
                  label="Etapa"
                  icon={oppStage?.color ? <span className="prop-stage-dot" style={{ background: oppStage.color }} /> : undefined}
                  value={oppStage?.id ?? opp.stage}
                  options={withCurrent(stageOptions, oppStage?.id ?? opp.stage, oppStage?.name)}
                  onCommit={(v) => {
                    if (v && v !== (oppStage?.id ?? opp.stage)) onMove(opp.id, v);
                  }}
                />
              )}
              <SelectField label="Prioridade" value={opp.priority || 'MEDIUM'} options={PRIORITY_OPTIONS} onCommit={(v) => { if (v !== opp.priority) void save({ priority: v }); }} />
              <TagsField label="Tags" value={opp.tags ?? []} options={[]} allowCreate onCommit={(v) => void save({ tags: v })} />
              {linksLive && (
                <>
                  <SelectField
                    label="Contato"
                    value={opp.contactId ?? ''}
                    empty="Nenhum"
                    options={withCurrent(people.filter((p) => !p.archivedAt).map((p) => ({ value: p.id, label: p.name })), opp.contactId, opp.contactName)}
                    onCommit={(v) => { if (v !== (opp.contactId ?? '')) void save({ contactId: v || null }, { contact: people.find((p) => p.id === v)?.name }); }}
                  />
                  <SelectField
                    label="Empresa"
                    value={opp.companyId ?? ''}
                    empty="Nenhuma"
                    options={withCurrent(companies.filter((c) => !c.archivedAt).map((c) => ({ value: c.id, label: c.name })), opp.companyId, opp.companyName)}
                    onCommit={(v) => { if (v !== (opp.companyId ?? '')) void save({ companyId: v || null }, { company: companies.find((c) => c.id === v)?.name }); }}
                  />
                  {!addingCompany ? (
                    <div className="peek-prop">
                      <div className="peek-prop-label" />
                      <div className="peek-prop-value">
                        <button type="button" className="btn btn-sm btn-ghost" style={{ paddingLeft: 0 }} onClick={() => { setCompErr(''); setAddingCompany(true); }}>
                          <Plus size={12} /> Nova empresa
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="inline-create-box">
                      <div className="inline-create-head">
                        <Building2 size={14} aria-hidden="true" />
                        <strong>Cadastrar nova empresa</strong>
                      </div>
                      <input
                        autoFocus
                        className="input"
                        value={newCompName}
                        onChange={(e) => setNewCompName(e.target.value)}
                        placeholder="Nome da empresa"
                        aria-label="Nome da nova empresa"
                      />
                      <input
                        className="input mono"
                        value={newCompCnpj}
                        onChange={(e) => setNewCompCnpj(formatCnpj(e.target.value))}
                        placeholder="CNPJ (opcional)"
                        aria-label="CNPJ da nova empresa"
                      />
                      {compErr && <div className="field-error" role="alert">{compErr}</div>}
                      <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                        <button type="button" className="btn btn-sm btn-solid" disabled={!newCompName.trim() || compBusy} onClick={() => void handleCreateCompany()}>
                          {compBusy ? 'Salvando…' : 'Criar e vincular'}
                        </button>
                        <button type="button" className="btn btn-sm" disabled={compBusy} onClick={() => { setAddingCompany(false); setCompErr(''); }}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
              {ownerLive && (
                <SelectField
                  label="Responsável"
                  value={opp.ownerMemberId ?? ''}
                  empty="Sem responsável"
                  readOnly={!can.has('leads:write')}
                  hint={can.has('leads:write') ? undefined : 'Sem permissão para alterar o responsável.'}
                  options={withCurrent(team.filter((m) => m.status !== 'DISABLED').map((m) => ({ value: m.id, label: m.name })), opp.ownerMemberId, opp.ownerName)}
                  onCommit={(v) => { if (v !== (opp.ownerMemberId ?? '')) void save({ ownerMemberId: v || null }, { owner: team.find((m) => m.id === v)?.name }); }}
                />
              )}
            </>
          )}

          {(effectiveSourceName || effectiveOrigin || materialOrigin) && (
            <div className="peek-prop">
              <div className="peek-prop-label">
                <span className="prop-label-icon" aria-hidden="true">{fieldIconFor('Origem')}</span>
                <span className="prop-label-text">Origem</span>
              </div>
              <div className="peek-prop-value" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                <SourceName name={effectiveSourceName || 'Cadastro manual'} origin={effectiveOrigin ?? 'INBOUND'} />
                {materialOrigin?.code && <LabelBadge tone="info">Código {materialOrigin.code}</LabelBadge>}
                {materialOrigin?.slug && !materialOrigin.code && <LabelBadge tone="neutral">{materialOrigin.slug}</LabelBadge>}
              </div>
            </div>
          )}

          {!opp.isSample && (
            <div className="peek-prop peek-proposal">
              <div className="peek-prop-label">
                <span className="prop-label-icon" aria-hidden="true">{fieldIconFor('Proposta')}</span>
                <span className="prop-label-text">Proposta</span>
              </div>
              <div className="peek-prop-value">
                <input ref={proposalInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { void uploadProposal(e.target.files?.[0]); e.target.value = ''; }} />
                {opp.proposalUrl ? (
                  <div className="proposal-file">
                    <a className="proposal-link" href={opp.proposalUrl} target="_blank" rel="noreferrer" title="Abrir o PDF em outra aba">
                      <FileText size={14} aria-hidden="true" />
                      <span className="proposal-name">{opp.proposalName ?? 'proposta.pdf'}</span>
                    </a>
                    <span className="text-xs text-muted">
                      {[fileSize(opp.proposalSize ?? 0), opp.proposalAt ? `enviada em ${new Date(opp.proposalAt).toLocaleDateString('pt-BR')}` : ''].filter(Boolean).join(' · ')}
                    </span>
                    {canEdit && (
                      <div className="proposal-actions">
                        <button type="button" className="btn btn-sm btn-ghost" disabled={!!proposalBusy} onClick={() => proposalInput.current?.click()}>
                          <Upload size={12} /> {proposalBusy === 'upload' ? 'Enviando…' : 'Trocar'}
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={!!proposalBusy} onClick={() => setConfirmRemoveProposal(true)}>
                          <Trash2 size={12} /> {proposalBusy === 'remove' ? 'Removendo…' : 'Remover'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : canEdit ? (
                  <div className="proposal-file">
                    <button type="button" className="btn btn-sm" disabled={!!proposalBusy} onClick={() => proposalInput.current?.click()}>
                      <Paperclip size={12} /> {proposalBusy === 'upload' ? 'Enviando…' : 'Anexar PDF'}
                    </button>
                    <span className="text-xs text-muted">PDF de até {MAX_PROPOSAL_MB} MB.</span>
                  </div>
                ) : (
                  <span className="text-sm text-muted">Nenhuma proposta anexada.</span>
                )}
                {proposalErr && <div className="field-error" role="alert">{proposalErr}</div>}
              </div>
            </div>
          )}

          {editColumns && <ColumnPicker hidden={hiddenColumns} onAdd={onAddColumn} label="Adicionar propriedade" />}
          {opp.isSample && (
            <p className="text-xs text-muted" style={{ margin: '8px 0 0' }}>
              Oportunidade de exemplo (somente visualização).
            </p>
          )}
        </section>

        <nav className="peek-tabs" role="tablist">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={`peek-tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </nav>

        <div className="peek-tabpanel" role="tabpanel">
          {tab === 'overview' && (
            <>
              {(formAnswers.length > 0 || formReused || attrRows.length > 0) && (
                <div className="sheet-section" style={{ marginBottom: '16px' }}>
                  {(formAnswers.length > 0 || formReused) && (
                    <>
                      <h3 className="sheet-section-title">Respostas do formulário</h3>
                      {formReused && (
                        <p className="text-sm text-muted">
                          Abriu o material com os dados que já tinha deixado em outro formulário do site, sem preencher de novo.
                        </p>
                      )}
                      {formAnswers.map((a, i) => (
                        <ReadOnlyField key={`${a.key ?? a.label}-${i}`} label={a.label}>{a.value}</ReadOnlyField>
                      ))}
                    </>
                  )}
                  {attrRows.length > 0 && (
                    <>
                      <h3 className="sheet-section-title" style={{ marginTop: formAnswers.length > 0 || formReused ? '14px' : 0 }}>
                        Atribuição &amp; Campanha (UTMs)
                      </h3>
                      {attrRows.map((row) => (
                        <ReadOnlyField key={row.key} label={row.label}>{row.value}</ReadOnlyField>
                      ))}
                    </>
                  )}
                </div>
              )}

              <div className="peek-composer">
                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder={noteType === 'EMAIL' ? 'Registro de e-mail...' : noteType === 'CALL' ? 'Resumo da ligação...' : 'Adicione uma anotação sobre a negociação...'}
                />
                <div className="peek-composer-bar">
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button type="button" className={`peek-chip ${noteType === 'NOTE' ? 'active' : ''}`} onClick={() => setNoteType('NOTE')}><FileText size={14} /> Anotação</button>
                    <button type="button" className={`peek-chip ${noteType === 'CALL' ? 'active' : ''}`} onClick={() => setNoteType('CALL')}><Phone size={14} /> Ligação</button>
                    <button type="button" className={`peek-chip ${noteType === 'EMAIL' ? 'active' : ''}`} onClick={() => setNoteType('EMAIL')}><Mail size={14} /> E-mail</button>
                  </div>
                  <button type="button" className="btn-primary" onClick={addNote} disabled={!newNote.trim()}>Salvar <Send size={14} /></button>
                </div>
              </div>

              <PipelineHistoryTimeline
                scope={{ kind: 'opportunity', opp }}
                opportunities={allOpportunities}
                liveNotes={{ opportunityId: opp.id, notes }}
                focusPipelineId={oppPipeline?.id}
                createdAt={opp.created_at}
                createdLabel="Oportunidade criada"
              />
            </>
          )}

          {tab === 'notes' && (
            <div className="peek-tl">
              {humanNotes.length === 0 && <p className="text-muted text-sm">Nenhuma anotação ainda. Escreva a primeira na Visão Geral.</p>}
              {humanNotes.map(renderNote)}
            </div>
          )}

          {tab === 'tasks' && (
            <TasksTab
              entity="opportunity"
              id={opp.id}
              name={opp.title}
              ctx={{ entity: 'opportunity', entityId: opp.id, entityName: opp.title, pipelineId: oppPipeline?.id, stageId: opp.stage, companyId: opp.companyId, personId: opp.contactId }}
            />
          )}

          {tab === 'emails' && (
            <div className="peek-tl">
              <p className="text-muted text-sm" style={{ marginBottom: '16px' }}>
                O envio de e-mail pelo CRM será ligado a esta aba. Por enquanto ela mostra os registros de e-mail desta oportunidade.
              </p>
              {emailNotes.length === 0 && <p className="text-muted text-sm">Nenhum registro de e-mail ainda.</p>}
              {emailNotes.map(renderNote)}
            </div>
          )}
        </div>
      </div>

      <footer className="peek-footer">
        {closedAs ? (
          <>
            <span className="opp-closed-state">
              <LabelBadge tone={closedAs === 'won' ? 'success' : 'danger'}>{closedAs === 'won' ? 'Negócio ganho' : 'Negócio perdido'}</LabelBadge>
              {closedAs === 'won' && opp.wonAt && <span className="text-xs text-muted">fechado em {new Date(opp.wonAt).toLocaleDateString('pt-BR')}</span>}
              {closedAs === 'lost' && opp.lostReason && <span className="text-xs text-muted">motivo: {opp.lostReason}</span>}
            </span>
            <button
              type="button" className="btn" disabled={!reopenId}
              title={reopenId ? 'Volta para a primeira etapa aberta do funil' : 'Este funil não tem etapa aberta'}
              onClick={() => { if (reopenId) { onMove(opp.id, reopenId); onClose(); } }}
            >
              Reabrir negócio
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn-won" onClick={() => { onMove(opp.id, wonId); onClose(); }}>Marcar como ganho</button>
            <button type="button" className="btn-lost" disabled={!lostId} title={lostId ? undefined : 'Este funil não tem uma etapa Perdida'} onClick={() => { if (lostId) { onMove(opp.id, lostId); onClose(); } }}>Marcar como perdido</button>
          </>
        )}
      </footer>

      {confirmRemoveProposal && (
        <PopupDialog
          title="Remover a proposta?"
          tone="danger"
          description={<>"{opp.proposalName ?? 'proposta.pdf'}" deixa de aparecer em "{opp.title}". Dá para anexar outra depois.</>}
          onClose={() => setConfirmRemoveProposal(false)}
          footer={<><button type="button" className="btn" onClick={() => setConfirmRemoveProposal(false)}>Cancelar</button><button type="button" className="btn btn-solid material-danger-btn" onClick={() => void removeProposal()}>Remover</button></>}
        />
      )}
    </div>
  );
}

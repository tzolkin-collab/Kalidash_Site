import { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, ArrowRightCircle, ArrowUpRight, Building2, Plus, RotateCcw, XCircle } from 'lucide-react';
import type { Company, Lead, LeadOrigin } from '../../../shared/domain';
import { editRecord, setArchived } from '../../../shared/lib/edit';
import { emit } from '../../../shared/lib/events';
import { formatCurrency, formatDate, formatDateTime, moneyToInput, parseMoney } from '../../../shared/lib/format';
import { formatCnpj, isValidCnpj, stripDoc } from '../lib/documents';
import { createCompanyImmediate } from '../lib/crmSync';
import { logChange } from '../lib/history';
import { leadCtx, moveLeadStage, restoreLead } from '../lib/leadFlow';
import { avisoForBlockers, pushAviso, pushErro, pushNotificacao } from '../../../shared/lib/notify';
import { useShell } from '../../../shared/lib/shell';
import { useAuth } from '../../access/lib/auth';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { useCan } from '../../access/lib/permissions';
import { newId, useStore } from '../../../shared/lib/store';
import { useLeadActions } from '../lib/useLeadActions';
import { useViewSettings } from '../../../shared/lib/viewSettings';
import GateBlockedDialog from '../../workflow/components/GateBlockedDialog';
import { leadsStore } from '../mocks/leads';
import { lostReasonLabel } from '../lib/lostReasons';
import { companiesOf, companiesStore, peopleStore } from '../mocks/people';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { teamStore } from '../../access/mocks/team';
import CustomFieldsSection from './CustomFieldsSection';
import { ReadOnlyField, SelectField, TagsField, TextField } from '../../../shared/components/fields';
import { formAnswersOf, reusedForm } from '../lib/formAnswers';
import type { PartyRef } from './PartySheets';
import PipelineHistoryTimeline from './PipelineHistoryTimeline';
import { TasksTab } from './RecordTabs';
import RecordSheet from './RecordSheet';
import { StatusBadge, LeadStatusBadge } from '../../../shared/components/badges';

type Props = {
  leadId: string;
  onClose: () => void;
  onOpenParty: (ref: PartyRef) => void;
  onNotice: (message: string) => void;
};

const ORIGINS: { value: LeadOrigin; label: string }[] = [{ value: 'INBOUND', label: 'Inbound (fonte)' }, { value: 'OUTBOUND', label: 'Outbound (equipe)' }];

/** Ficha do lead, com edição por campo. Qualificar e descartar pedem só o que a pipeline exige. */
export default function LeadSheet({ leadId, onClose, onOpenParty, onNotice }: Props) {
  const { navigate } = useShell();
  const [leads] = useStore(leadsStore);
  const [pipelines] = useStore(pipelinesStore);
  const [people] = useStore(peopleStore);
  const [companies] = useStore(companiesStore);
  const [team] = useStore(teamStore);
  const { settings, update } = useViewSettings();
  const can = useCan();
  const crmMode = useCrmMode();
  const auth = useAuth();
  const [tab, setTab] = useState('overview');
  const [stageDenied, setStageDenied] = useState(false);
  const [gateBlocked, setGateBlocked] = useState<{ title: string; subtitle: string; blockers: string[] } | null>(null);
  const [addingCompany, setAddingCompany] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompCnpj, setNewCompCnpj] = useState('');
  const [compBusy, setCompBusy] = useState(false);
  const [compErr, setCompErr] = useState('');
  const actions = useLeadActions(onNotice, onClose, () => setTab('tasks'));

  const lead = leads.find((l) => l.id === leadId);

  // Abrir a ficha marca o lead como visto
  useEffect(() => {
    leadsStore.set((prev) => prev.map((l) => (l.id === leadId && !l.wasSeen ? { ...l, wasSeen: true } : l)));
  }, [leadId]);

  const pipe = pipelines.find((p) => p.id === lead?.pipelineId);
  const allTags = useMemo(() => [...new Set(leads.flatMap((l) => l.tags))].sort(), [leads]);
  if (!lead) return null;
  const answers = formAnswersOf(lead.customData);

  const save = (patch: Partial<Lead>, field: string, from: unknown, to: unknown, fieldKey?: string) =>
    editRecord(leadsStore, lead.id, patch, { entity: 'lead', entityName: lead.name, field, from, to, fieldKey, ctx: leadCtx(lead) });

  const stageOptions = (pipe?.stages ?? []).filter((s) => s.kind === 'LEAD').map((s) => ({ value: s.id, label: s.name }));
  const sourceOptions = lead.origin === 'INBOUND' ? (pipe?.sources ?? []).map((s) => s.name) : team.map((m) => m.name);
  const sourceValues = sourceOptions.includes(lead.sourceName) ? sourceOptions : [lead.sourceName, ...sourceOptions];
  const person = people.find((p) => p.id === lead.personId);
  const company = companies.find((c) => c.id === lead.companyId) ?? (lead.personId ? companiesOf(companies, lead.personId)[0] : undefined);
  const active = lead.status === 'ACTIVE';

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
    const draft: Company = {
      id: newId('c'),
      name: cleanName,
      document: hasCnpj ? newCompCnpj : undefined,
      status: hasCnpj ? 'ACTIVE' : 'REVIEW',
      defaultContactId: lead.personId,
      stakeholders: lead.personId ? [{ personId: lead.personId, description: 'Contato padrão', tag: 'Contato padrão' }] : [],
      lifecycle: 'LEAD',
      segment: '—',
      createdAt: new Date().toISOString(),
    };
    const res = await createCompanyImmediate(draft);
    setCompBusy(false);
    if (!res.ok) {
      setCompErr(res.error);
      pushErro('Não foi possível criar a empresa', res.error);
      return;
    }
    logChange({ entity: 'company', entityId: res.company.id, entityName: res.company.name, kind: 'create', note: `Criada pelo lead "${lead.name}"` });
    emit('empresa.criada', { entity: 'company', entityId: res.company.id, entityName: res.company.name, companyId: res.company.id, personId: lead.personId });
    save({ companyId: res.company.id }, 'Empresa', company?.name, res.company.name);
    pushNotificacao('Empresa criada e vinculada', `"${res.company.name}" associada ao lead.`);
    setNewCompName('');
    setNewCompCnpj('');
    setAddingCompany(false);
  };

  const changePipeline = (id: string) => {
    const next = pipelines.find((p) => p.id === id);
    if (!next || next.id === lead.pipelineId) return;
    const currentStage = pipe?.stages.find((s) => s.id === lead.stageId);
    const target = next.stages.find((s) => s.kind === 'LEAD' && s.name === currentStage?.name) ?? next.stages.find((s) => s.kind === 'LEAD');
    if (!target) {
      pushAviso('Este funil não tem etapa de Lead', `Adicione uma etapa do tipo Lead em "${next.name}" antes de mover o lead para lá.`);
      return;
    }
    save({ pipelineId: next.id, stageId: target.id }, 'Pipeline', pipe?.name, next.name);
  };

  const changeOrigin = (origin: LeadOrigin) => {
    if (origin === lead.origin) return;
    const first = origin === 'INBOUND' ? pipe?.sources[0]?.name : team[0]?.name;
    save({ origin, sourceName: first ?? '' }, 'Origem', lead.origin, origin);
  };

  const setCustom = (key: string, label: string, from: unknown, to: unknown) => {
    const next = { ...(lead.customData ?? {}) };
    if (to === undefined) delete next[key]; else next[key] = to;
    save({ customData: next }, label, from, to);
  };

  return (
    <>
      <RecordSheet
        mode={settings.openMode}
        fontSize={settings.fontSize}
        onClose={onClose}
        onSwitchMode={() => update({ openMode: settings.openMode === 'side' ? 'center' : 'side' })}
        title={lead.name}
        onTitle={(v) => save({ name: v }, 'Nome', lead.name, v)}
        badges={
          <>
            <LeadStatusBadge status={lead.status} label={active ? 'Lead' : undefined} />
            {lead.returningClient && <StatusBadge tone="info" title="Já é cliente e preencheu de novo">Cliente retornando</StatusBadge>}
            {!lead.wasSeen && <StatusBadge tone="warning">Novo</StatusBadge>}
            {lead.archivedAt && <StatusBadge tone="danger">Arquivado</StatusBadge>}
          </>
        }
        subtitle={[company?.name, pipe?.name].filter(Boolean).join(' · ')}
        tabs={[{ id: 'overview', label: 'Visão geral' }, { id: 'tasks', label: 'Tarefas' }, { id: 'history', label: 'Histórico' }]}
        tab={tab}
        onTab={setTab}
        footer={
          <>
            {active && (
              <>
                <button type="button" className="btn btn-solid" onClick={() => actions.qualify(lead)}><ArrowRightCircle size={14} /> Qualificar</button>
                <button type="button" className="btn btn-danger" onClick={() => actions.discard(lead)}><XCircle size={14} /> Descartar</button>
              </>
            )}
            {lead.status === 'DISCARDED' && <button type="button" className="btn" onClick={() => restoreLead(lead)}><RotateCcw size={14} /> Restaurar</button>}
            <button type="button" className="btn" style={{ marginLeft: 'auto' }} onClick={() => setArchived(leadsStore, 'lead', lead.id, lead.name, !lead.archivedAt)}>
              {lead.archivedAt ? <><ArchiveRestore size={14} /> Desarquivar</> : <><Archive size={14} /> Arquivar</>}
            </button>
          </>
        }
      >
        {tab === 'overview' && (
          <>
            {lead.status === 'DISCARDED' && lead.discardReason && <div className="task-callout" role="note" style={{ marginBottom: '16px' }}><span>Descartado. Motivo: {lostReasonLabel(lead.discardReason, lead.discardNote)}.</span></div>}
            {lead.status === 'QUALIFIED' && (
              <div className="task-callout" role="note" style={{ marginBottom: '16px', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <span>Este lead foi qualificado e agora é uma oportunidade em <strong>{pipe?.name ?? 'Oportunidades'}</strong>.</span>
                <button type="button" className="btn btn-sm" onClick={() => { onClose(); navigate('/oportunidades'); }}>
                  Abrir em Oportunidades
                </button>
              </div>
            )}

            <div className="sheet-section">
              <h3 className="sheet-section-title">Contato</h3>
              <TextField label="E-mail" type="email" required value={lead.email} validate={(v) => (/^\S+@\S+\.\S+$/.test(v) ? null : 'Informe um e-mail válido.')} onCommit={(v) => save({ email: v }, 'E-mail', lead.email, v, 'email')} />
              <TextField label="Telefone" type="tel" value={lead.phone ?? ''} onCommit={(v) => save({ phone: v || undefined }, 'Telefone', lead.phone, v, 'telefone')} />
              <SelectField label="Pessoa" value={lead.personId ?? ''} empty="Nenhuma" options={people.filter((p) => !p.archivedAt).map((p) => ({ value: p.id, label: p.name }))} onCommit={(v) => save({ personId: v || undefined }, 'Pessoa', person?.name, people.find((p) => p.id === v)?.name)} />
              {person && <div className="sheet-actions-row"><button type="button" className="link-inline" onClick={() => onOpenParty({ kind: 'person', id: person.id })}>Abrir a ficha de {person.name} <ArrowUpRight size={12} aria-hidden="true" /></button></div>}
              <SelectField label="Empresa" value={lead.companyId ?? ''} empty="Nenhuma" options={companies.filter((c) => !c.archivedAt).map((c) => ({ value: c.id, label: c.name }))} onCommit={(v) => save({ companyId: v || undefined }, 'Empresa', company?.name, companies.find((c) => c.id === v)?.name)} />
              {company && <div className="sheet-actions-row"><button type="button" className="link-inline" onClick={() => onOpenParty({ kind: 'company', id: company.id })}>Abrir a ficha de {company.name} <ArrowUpRight size={12} aria-hidden="true" /></button></div>}
              {!addingCompany ? (
                <div className="sheet-actions-row">
                  <button type="button" className="btn btn-sm btn-ghost" style={{ paddingLeft: 0 }} onClick={() => { setCompErr(''); setAddingCompany(true); }}>
                    <Plus size={12} /> Nova empresa
                  </button>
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
            </div>

            <div className="sheet-section">
              <h3 className="sheet-section-title">Funil</h3>
              <SelectField
                label="Pipeline"
                value={lead.pipelineId}
                readOnly={!active}
                options={pipelines
                  .filter((p) => p.id === lead.pipelineId || (!p.archivedAt && p.stages.some((s) => s.kind === 'LEAD')))
                  .map((p) => ({ value: p.id, label: p.name }))}
                onCommit={changePipeline}
              />
              <div className={stageDenied ? 'deny-shake' : undefined} onAnimationEnd={() => setStageDenied(false)}>
                <SelectField
                  label="Etapa"
                  icon={pipe?.stages.find((s) => s.id === lead.stageId)?.color ? <span className="prop-stage-dot" style={{ background: pipe?.stages.find((s) => s.id === lead.stageId)?.color }} /> : undefined}
                  value={lead.stageId}
                  options={stageOptions}
                  readOnly={!active}
                  onCommit={(v) => {
                    const result = moveLeadStage(lead, v);
                    if (!result.ok) {
                      setStageDenied(true);
                      const { title, detail } = avisoForBlockers(lead.name, result.blockers);
                      pushAviso(title, detail, { kind: 'lead', id: lead.id });
                      setGateBlocked({
                        title,
                        subtitle: 'Esta etapa possui requisitos obrigatórios que ainda estão pendentes.',
                        blockers: result.blockers.map((b) => b.requirement.label),
                      });
                    }
                  }}
                  hint="Ir para Em contato registra o primeiro contato. Etapas travadas por tarefa pendente não deixam mover."
                />
              </div>
              <SelectField label="Origem" value={lead.origin} options={ORIGINS} readOnly={!can.editOrigin} hint="Só Admin e Gerente trocam a origem." onCommit={(v) => changeOrigin(v as LeadOrigin)} />
              <SelectField label={lead.origin === 'INBOUND' ? 'Fonte' : 'Quem trouxe'} value={lead.sourceName} options={sourceValues.map((s) => ({ value: s, label: s }))} readOnly={!can.editOrigin} hint="Todo lead precisa de origem." onCommit={(v) => save({ sourceName: v }, lead.origin === 'INBOUND' ? 'Fonte' : 'Quem trouxe', lead.sourceName, v)} />
              {crmMode === 'api' && auth.status === 'in' ? (
                <SelectField
                  label="Responsável"
                  value={lead.ownerId ?? ''}
                  empty="Sem responsável"
                  readOnly={!can.has('leads:write')}
                  hint={can.has('leads:write') ? 'Pessoa da equipe. Quem só vê os próprios leads vê só os dele.' : 'Só quem tem a permissão leads:write troca o responsável.'}
                  options={team.filter((m) => m.status !== 'DISABLED' || m.id === lead.ownerId).map((m) => ({ value: m.id, label: m.name }))}
                  onCommit={(v) => save({ ownerId: v }, 'Responsável', team.find((m) => m.id === lead.ownerId)?.name, team.find((m) => m.id === v)?.name)}
                />
              ) : (
                <SelectField label="Dono" value={lead.owner ?? ''} empty="Sem dono" options={team.map((m) => ({ value: m.name, label: m.name }))} onCommit={(v) => save({ owner: v || undefined }, 'Dono', lead.owner, v)} />
              )}
              <TextField
                label="Valor estimado"
                value={lead.estimatedValue ? moneyToInput(lead.estimatedValue) : ''}
                display={lead.estimatedValue ? formatCurrency(lead.estimatedValue) : undefined}
                placeholder="Ex.: 5000,00"
                validate={(v) => (parseMoney(v) === null ? 'Valor inválido. Use, por exemplo, 5000 ou 5.000,50.' : null)}
                onCommit={(v) => { const n = v === '' ? undefined : parseMoney(v) ?? undefined; save({ estimatedValue: n }, 'Valor estimado', lead.estimatedValue, n); }}
              />
              <TextField label="Previsão de fechamento" type="date" value={lead.expectedCloseAt ?? ''} display={lead.expectedCloseAt ? formatDateTime(lead.expectedCloseAt) : undefined} onCommit={(v) => save({ expectedCloseAt: v || undefined }, 'Previsão', lead.expectedCloseAt, v)} />
              <TextField
                label="Primeiro contato"
                type="date"
                readOnly={Boolean(lead.firstContactAt)}
                value={lead.firstContactAt ?? ''}
                display={lead.firstContactAt ? formatDateTime(lead.firstContactAt) : undefined}
                onCommit={(v) => { const iso = v ? (/T\d{2}:\d{2}/.test(v) ? new Date(v).toISOString() : new Date(`${v}T12:00:00`).toISOString()) : undefined; save({ firstContactAt: iso }, 'Primeiro contato', lead.firstContactAt, v); }}
                hint={lead.firstContactAt ? 'O primeiro contato fica registrado para o cálculo do SLA.' : 'Alimenta o tempo até o primeiro contato no dashboard.'}
              />
              <TagsField label="Tags" value={lead.tags} options={allTags} allowCreate onCommit={(v) => save({ tags: v }, 'Tags', lead.tags, v)} />
            </div>

            {(answers.length > 0 || reusedForm(lead.customData)) && (
              <div className="sheet-section">
                <h3 className="sheet-section-title">Respostas do formulário</h3>
                {reusedForm(lead.customData) && <p className="text-sm text-muted">Abriu o material com os dados que já tinha deixado em outro formulário do site, sem preencher de novo.</p>}
                {answers.map((a, i) => <ReadOnlyField key={`${a.key ?? a.label}-${i}`} label={a.label}>{a.value}</ReadOnlyField>)}
              </div>
            )}

            <div className="sheet-section">
              <h3 className="sheet-section-title">Mensagem</h3>
              <TextField label="Do formulário" multiline value={lead.message ?? ''} placeholder="Sem mensagem" onCommit={(v) => save({ message: v || undefined }, 'Mensagem', lead.message, v)} />
              <ReadOnlyField label="Entrou em">{formatDate(lead.createdAt)}</ReadOnlyField>
            </div>

            <CustomFieldsSection entity="lead" values={lead.customData} onChange={(f, from, to) => setCustom(f.key, f.label, from, to)} extra={pipe?.customFields} />
          </>
        )}
        {tab === 'tasks' && <TasksTab entity="lead" id={lead.id} name={lead.name} ctx={leadCtx(lead)} />}
        {tab === 'history' && (
          <PipelineHistoryTimeline
            scope={{ kind: 'lead', lead }}
            focusPipelineId={lead.pipelineId}
            createdAt={lead.createdAt}
            createdLabel="Lead criado"
          />
        )}
      </RecordSheet>
      {actions.panels}
      {gateBlocked && (
        <GateBlockedDialog
          title={gateBlocked.title}
          subtitle={gateBlocked.subtitle}
          blockers={gateBlocked.blockers}
          onClose={() => setGateBlocked(null)}
          onViewTasks={() => { setGateBlocked(null); setTab('tasks'); }}
          viewTasksLabel="Ver tarefas deste lead"
        />
      )}
    </>
  );
}

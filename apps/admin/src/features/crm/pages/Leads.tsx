import { TagManagerButton } from '../../tags/components/TagsAdmin';
import TagChip from '../../tags/components/TagChip';
import SourceName from '../components/SourceName';
import { useMemo, useState } from 'react';
import { ArrowRightCircle, Building2, Plus, User, XCircle } from 'lucide-react';
import type { Lead, LeadOrigin } from '../../../shared/domain';
import { formatCnpj, formatCpf, isValidCnpj, isValidCpf, stripDoc } from '../lib/documents';
import { formatCurrency, formatDate, parseMoney } from '../../../shared/lib/format';
import { createLead } from '../lib/leadFlow';
import { useStore } from '../../../shared/lib/store';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { useAuth } from '../../access/lib/auth';
import { useCan } from '../../access/lib/permissions';
import { NO_OWNER, leadOwnerRef, matchesOwner, ownerOptions } from '../../workflow/lib/assignment';
import { useLeadActions } from '../lib/useLeadActions';
import { usePaged } from '../../../shared/lib/usePaged';
import { leadsStore } from '../mocks/leads';
import { companiesOf, companiesStore, peopleStore } from '../mocks/people';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { teamStore } from '../../access/mocks/team';
import LeadSheet from '../components/LeadSheet';
import PartySheets from '../components/PartySheets';
import type { PartyRef } from '../components/PartySheets';
import { CustomSelect, EmptyState, Field, Page, PageHeader, Pagination, SearchBox, SidePanel, Tabs } from '../../../shared/components/ui';
import { CrmModeBanner } from '../components/CrmModeBanner';
import { lostReasonLabel } from '../lib/lostReasons';
import { EmptyBadge, StageBadge, StatusBadge } from '../../../shared/components/badges';

type Status = Lead['status'];

const STATUS_TABS: { id: Status; label: string }[] = [
  { id: 'ACTIVE', label: 'Ativos' },
  { id: 'QUALIFIED', label: 'Qualificados' },
  { id: 'DISCARDED', label: 'Descartados' },
];

export default function Leads() {
  const [leads] = useStore(leadsStore);
  const [pipelines] = useStore(pipelinesStore);
  const [companies] = useStore(companiesStore);
  const [team] = useStore(teamStore);
  const can = useCan();

  const [status, setStatus] = useState<Status>('ACTIVE');
  const [search, setSearch] = useState('');
  const [pipelineFilter, setPipelineFilter] = useState('');
  const [originFilter, setOriginFilter] = useState<'' | LeadOrigin>('');
  const [tagFilter, setTagFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [openLead, setOpenLead] = useState<string | null>(null);
  const [openParty, setOpenParty] = useState<PartyRef>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const actions = useLeadActions(setNotice);

  // O responsável é pessoa da equipe (ownerId); o texto `owner` é o de antes (e o de quem trouxe, no outbound).
  const ownerLabel = (l: Lead) => team.find((m) => m.id === l.ownerId)?.name ?? l.owner;
  const pipelineName = (id: string) => pipelines.find((p) => p.id === id)?.name ?? id;
  const visible = useMemo(() => leads.filter((l) => showArchived || !l.archivedAt), [leads, showArchived]);
  // Filtrar por responsável é do Gerente e do Admin (D19). O Vendedor tem leads:own e o servidor já lhe manda só os
  // dele, então para ele o filtro não existe (esconder, não desabilitar).
  const canFilterByOwner = can.has('leads:read');
  const memberName = (id: string) => team.find((m) => m.id === id)?.name;
  const owners = useMemo(() => ownerOptions(team, visible.map(leadOwnerRef)), [team, visible]);
  const allTags = useMemo(() => [...new Set(leads.flatMap((l) => l.tags))].sort(), [leads]);

  const counts = useMemo(() => ({
    ACTIVE: visible.filter((l) => l.status === 'ACTIVE').length,
    QUALIFIED: visible.filter((l) => l.status === 'QUALIFIED').length,
    DISCARDED: visible.filter((l) => l.status === 'DISCARDED').length,
  }), [visible]);

  const companyOfLead = (l: Lead) =>
    companies.find((c) => c.id === l.companyId) ?? (l.personId ? companiesOf(companies, l.personId)[0] : undefined);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visible.filter((l) => {
      if (l.status !== status) return false;
      if (pipelineFilter && l.pipelineId !== pipelineFilter) return false;
      if (originFilter && l.origin !== originFilter) return false;
      if (tagFilter && !l.tags.includes(tagFilter)) return false;
      if (canFilterByOwner && !matchesOwner(ownerFilter, leadOwnerRef(l), memberName)) return false;
      const comp = companyOfLead(l)?.name ?? '';
      return !q || [l.name, comp, l.email, l.sourceName, ownerLabel(l) ?? ''].some((v) => v.toLowerCase().includes(q));
    });
  }, [visible, status, search, pipelineFilter, originFilter, tagFilter, ownerFilter, canFilterByOwner, team, companies]); // eslint-disable-line react-hooks/exhaustive-deps

  const paged = usePaged(filtered, 10);

  const openParties = (ref: PartyRef) => { setOpenLead(null); setOpenParty(ref); };

  return (
    <Page>
      <PageHeader
        title="Leads"
        subtitle="Quem ainda não virou oportunidade. Todo lead nasce de uma fonte (inbound) ou de alguém da equipe (outbound). Clique em um lead para abrir a ficha e editar campo a campo."
        actions={<button type="button" className="btn btn-solid" onClick={() => setAdding(true)}><Plus size={14} /> Adicionar lead</button>}
      />
      <CrmModeBanner />
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button type="button" className="icon-btn bare" onClick={() => setNotice(null)} aria-label="Dispensar">×</button>
        </div>
      )}

      <Tabs tabs={STATUS_TABS.map((t) => ({ ...t, count: counts[t.id] }))} value={status} onChange={setStatus} />

      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por nome, e-mail, fonte ou dono…" />
        <CustomSelect className="select select-sm" value={pipelineFilter} onChange={(e) => setPipelineFilter(e.target.value)} aria-label="Filtrar por pipeline">
          <option value="">Todas as pipelines</option>
          {pipelines.filter((p) => !p.archivedAt).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </CustomSelect>
        <CustomSelect className="select select-sm" value={originFilter} onChange={(e) => setOriginFilter(e.target.value as '' | LeadOrigin)} aria-label="Filtrar por origem">
          <option value="">Inbound e outbound</option>
          <option value="INBOUND">Inbound (fonte)</option>
          <option value="OUTBOUND">Outbound (equipe)</option>
        </CustomSelect>
        <CustomSelect className="select select-sm" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="Filtrar por tag">
          <option value="">Todas as tags</option>
          {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
        </CustomSelect>
        {canFilterByOwner && (
          <CustomSelect className="select select-sm" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} aria-label="Filtrar por responsável">
            <option value="">Todos os responsáveis</option>
            <option value={NO_OWNER}>Sem responsável</option>
            {owners.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </CustomSelect>
        )}
        <label className="check-inline"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar arquivados</label>
        <span className="toolbar-end"><TagManagerButton /></span>
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table data-table-cards">
            <thead>
              <tr><th>Lead</th><th>Etapa</th><th>Origem</th><th>Dono</th><th>Valor est.</th><th>Tags</th><th>Entrou em</th><th style={{ width: '150px' }}></th></tr>
            </thead>
            <tbody>
              {paged.rows.map((l) => {
                const leadCompany = companyOfLead(l);
                return (
                <tr key={l.id} className={`clickable ${l.archivedAt ? 'is-archived' : ''}`} onClick={() => setOpenLead(l.id)}>
                  <td className="cell-block" data-label="Lead">
                    <div className="cell-stack">
                      <span className="cell-primary">{!l.wasSeen && <span className="unseen-dot" title="Ainda não foi aberto" />}{l.name}</span>
                      {leadCompany && (
                        <span className="text-xs text-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
                          <Building2 size={11} aria-hidden="true" /> {leadCompany.name}
                        </span>
                      )}
                      <span className="text-xs text-muted">{l.email}</span>
                      {(l.returningClient || l.archivedAt) && <span className="tag-row" style={{ marginTop: '2px' }}>{l.returningClient && <StatusBadge tone="info">Cliente retornando</StatusBadge>}{l.archivedAt && <StatusBadge tone="danger">Arquivado</StatusBadge>}</span>}
                    </div>
                  </td>
                  <td data-label="Etapa">
                    <div className="cell-stack">
                      <span><StageBadge stage={l.stageId} opp={{ stage: l.stageId, pipeline: pipelineName(l.pipelineId) }} /></span>
                      <span className="text-xs text-muted" style={{ marginTop: '2px' }}>{pipelineName(l.pipelineId)}</span>
                    </div>
                  </td>
                  <td data-label="Origem"><SourceName name={l.sourceName} origin={l.origin} /></td>
                  <td data-label="Dono">
                    {ownerLabel(l)
                      ? <span className="owner-inline" title={ownerLabel(l)}><User size={14} aria-hidden="true" /><span>{ownerLabel(l)}</span></span>
                      : <EmptyBadge>Sem dono</EmptyBadge>}
                  </td>
                  <td data-label="Valor est." className="cell-num">{l.estimatedValue ? formatCurrency(l.estimatedValue) : <span className="text-muted">—</span>}</td>
                  <td data-label="Tags">{l.tags.length > 0 ? <div className="tag-row">{l.tags.map((t) => <TagChip key={t} name={t} />)}</div> : <span className="text-muted">—</span>}</td>
                  <td data-label="Entrou em" className="text-muted cell-num">{formatDate(l.createdAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="row-actions">
                      {l.status === 'ACTIVE' && (
                        <>
                          <button type="button" className="btn btn-sm" onClick={() => actions.qualify(l)}><ArrowRightCircle size={13} /> Qualificar</button>
                          <button type="button" className="icon-btn" onClick={() => actions.discard(l)} title="Descartar" aria-label={`Descartar ${l.name}`}><XCircle size={15} /></button>
                        </>
                      )}
                      {l.status === 'DISCARDED' && <span className="text-xs text-muted" title={lostReasonLabel(l.discardReason, l.discardNote)}>{l.discardReason}</span>}
                    </div>
                  </td>
                </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={8}><EmptyState title="Nenhum lead aqui">Ajuste os filtros ou clique em "Adicionar lead".</EmptyState></td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />
      </div>

      {openLead && <LeadSheet key={openLead} leadId={openLead} onClose={() => setOpenLead(null)} onOpenParty={openParties} onNotice={setNotice} />}
      <PartySheets open={openParty} onOpen={setOpenParty} />
      {actions.panels}
      {adding && <AddLeadPanel onClose={() => setAdding(false)} onCreated={(lead, notes) => { setAdding(false); setStatus('ACTIVE'); setNotice(`${lead.name} foi adicionado.${notes.length ? ` ${notes.join(' ')}` : ''}`); setOpenLead(lead.id); }} />}
    </Page>
  );
}

/* ------------------------------ cadastro de lead ------------------------------ */

function AddLeadPanel({ onClose, onCreated }: { onClose: () => void; onCreated: (lead: Lead, notes: string[]) => void }) {
  const [pipelines] = useStore(pipelinesStore);
  const [team] = useStore(teamStore);
  const [people] = useStore(peopleStore);
  const [companies] = useStore(companiesStore);
  const active = pipelines.filter((p) => !p.archivedAt);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [companyMode, setCompanyMode] = useState<'none' | 'existing' | 'new'>('none');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [compCnpj, setCompCnpj] = useState('');
  const [pipelineId, setPipelineId] = useState(active[0]?.id ?? '');
  const [origin, setOrigin] = useState<LeadOrigin>('OUTBOUND');
  const [sourceName, setSourceName] = useState('');
  const [owner, setOwner] = useState('');
  const crmMode = useCrmMode();
  const auth = useAuth();
  const ownerLive = crmMode === 'api' && auth.status === 'in'; // responsável = pessoa da equipe (id)
  const [value, setValue] = useState('');
  const [tags, setTags] = useState('');
  const [message, setMessage] = useState('');

  const pipeline = active.find((p) => p.id === pipelineId);
  const options = origin === 'INBOUND' ? (pipeline?.sources ?? []).map((s) => s.name) : team.map((m) => m.name);
  const effectiveSource = options.includes(sourceName) ? sourceName : '';
  const activeCompanies = companies.filter((c) => !c.archivedAt);

  const emailOk = /^\S+@\S+\.\S+$/.test(email);
  const existingPerson = emailOk ? people.find((p) => !p.archivedAt && [p.email, ...p.extraEmails.map((e) => e.value)].some((e) => e.toLowerCase() === email.trim().toLowerCase())) : undefined;
  const cpfError = cpf && !isValidCpf(cpf) ? 'CPF inválido.' : null;
  const cnpjError = companyMode === 'new' && compCnpj && !isValidCnpj(compCnpj) ? 'CNPJ inválido.' : null;
  const existingCompany = companyMode === 'new' && compCnpj && isValidCnpj(compCnpj) ? activeCompanies.find((c) => c.document && stripDoc(c.document) === stripDoc(compCnpj)) : undefined;
  const companyReady = companyMode === 'none' || (companyMode === 'existing' ? selectedCompanyId !== '' : companyName.trim() !== '');
  const parsedValue = value.trim() === '' ? undefined : parseMoney(value);
  const valueError = value.trim() !== '' && parsedValue === null ? 'Valor inválido.' : null;
  const valid = name.trim() !== '' && emailOk && effectiveSource !== '' && Boolean(pipeline) && companyReady && !cpfError && !cnpjError && !valueError;

  const save = () => {
    if (!valid) return;
    const hasCnpj = companyMode === 'new' && Boolean(compCnpj && isValidCnpj(compCnpj));
    const docKind = hasCnpj ? 'CNPJ' : cpf ? 'CPF' : 'NONE';
    const docVal = hasCnpj ? compCnpj : cpf || undefined;
    const { lead, notes } = createLead({
      name: name.trim(), email: email.trim(), phone: phone.trim() || undefined, pipelineId, origin, sourceName: effectiveSource,
      owner: ownerLive ? undefined : owner || undefined, ownerId: ownerLive ? owner || undefined : undefined, estimatedValue: parsedValue ?? undefined, tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
      message: message.trim() || undefined, docKind, document: docVal,
      personDocument: cpf && isValidCpf(cpf) ? cpf : undefined,
      companyId: companyMode === 'existing' ? selectedCompanyId : undefined,
      companyName: companyMode === 'new' ? companyName.trim() || undefined : undefined,
    });
    onCreated(lead, notes);
  };

  return (
    <SidePanel
      title="Adicionar lead"
      subtitle="Cadastro curto. O sistema acha ou cria a pessoa e vincula ou cria a empresa sem duplicar."
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={!valid} onClick={save}>Adicionar</button></>}
    >
      <div className="form-stack">
        <Field label="Nome"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <div className="form-grid">
          <Field label="E-mail" hint={email && !emailOk ? 'Informe um e-mail válido.' : undefined}><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Telefone"><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        </div>
        {existingPerson && <div className="task-callout" role="status"><span>Já existe <strong>{existingPerson.name}</strong> com este e-mail. O lead será vinculado a ela, sem duplicar.</span></div>}

        <div className="form-grid">
          <Field label="CPF" hint={cpfError ?? 'Opcional.'}>
            <input className="input mono" value={cpf} onChange={(e) => setCpf(formatCpf(e.target.value))} placeholder="000.000.000-00" />
          </Field>
          <Field label="Empresa">
            <CustomSelect
              className="select"
              value={companyMode === 'existing' ? `existing:${selectedCompanyId}` : companyMode}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'none') {
                  setCompanyMode('none');
                  setSelectedCompanyId('');
                } else if (v === 'new') {
                  setCompanyMode('new');
                  setSelectedCompanyId('');
                } else if (v.startsWith('existing:')) {
                  setCompanyMode('existing');
                  setSelectedCompanyId(v.slice('existing:'.length));
                }
              }}
            >
              <option value="none">Nenhuma (pessoa física)</option>
              {activeCompanies.map((c) => <option key={c.id} value={`existing:${c.id}`}>{c.name}</option>)}
              <option value="new">+ Criar nova empresa…</option>
            </CustomSelect>
          </Field>
        </div>
        {companyMode === 'new' && (
          <div className="form-grid">
            <Field label="Nome da empresa"><input className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Ex.: Acme Ltda" /></Field>
            <Field label="CNPJ" hint={cnpjError ?? (existingCompany ? `Já existe ${existingCompany.name} com este CNPJ. O lead será vinculado a ela.` : 'Opcional. Sem CNPJ a empresa fica em análise.')}>
              <input className="input mono" value={compCnpj} onChange={(e) => setCompCnpj(formatCnpj(e.target.value))} placeholder="00.000.000/0000-00" />
            </Field>
          </div>
        )}

        <Field label="Pipeline">
          <CustomSelect className="select" value={pipelineId} onChange={(e) => { setPipelineId(e.target.value); setSourceName(''); }}>{active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</CustomSelect>
        </Field>
        <Field label="Origem">
          <CustomSelect className="select" value={origin} onChange={(e) => { setOrigin(e.target.value as LeadOrigin); setSourceName(''); }}>
            <option value="OUTBOUND">Outbound: alguém da equipe trouxe</option>
            <option value="INBOUND">Inbound: veio de uma fonte da pipeline</option>
          </CustomSelect>
        </Field>
        <Field label={origin === 'INBOUND' ? 'Fonte' : 'Quem trouxe'} hint={origin === 'INBOUND' && options.length === 0 ? 'Esta pipeline não tem fonte. Conecte uma em Configurações das pipelines.' : 'Sem origem o lead não pode ser criado.'}>
          <CustomSelect className="select" value={effectiveSource} onChange={(e) => setSourceName(e.target.value)} disabled={options.length === 0}>
            <option value="">Selecione…</option>
            {options.map((o) => <option key={o} value={o}>{o}</option>)}
          </CustomSelect>
        </Field>
        <div className="form-grid">
          <Field label={ownerLive ? 'Responsável' : 'Dono'}><CustomSelect className="select" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">{ownerLive ? 'Sem responsável' : 'Sem dono'}</option>{team.map((m) => <option key={m.id} value={ownerLive ? m.id : m.name}>{m.name}</option>)}</CustomSelect></Field>
          <Field label="Valor estimado" hint={valueError ?? undefined}><input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Opcional" /></Field>
        </div>
        <Field label="Tags" hint="Separe por vírgula."><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
        <Field label="Mensagem ou observação"><textarea className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
      </div>
    </SidePanel>
  );
}

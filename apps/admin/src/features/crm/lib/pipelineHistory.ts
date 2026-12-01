import type { ChangeEntry, Company, Lead, Person, Pipeline } from '../../../shared/domain';
import type { Note, Opportunity } from '../../../shared/types';
import { resolveStage } from '../../workflow/lib/stages.ts';
import { describeChange } from './historyText.ts';

const companiesOfPerson = (companies: Company[], personId: string) =>
  companies.filter((c) => c.defaultContactId === personId || c.stakeholders.some((s) => s.personId === personId));

export type HistoryScope =
  | { kind: 'person'; id: string }
  | { kind: 'company'; id: string }
  | { kind: 'opportunity'; opp: Opportunity }
  | { kind: 'lead'; lead: Lead };

export type RelatedRecords = {
  personIds: Set<string>;
  companyIds: Set<string>;
  leads: Lead[];
  opportunities: Opportunity[];
};

export type HistoryDotType = 'NOTE' | 'CALL' | 'EMAIL' | 'MEETING' | 'DEFAULT';

export type PipelineHistoryItem = {
  id: string;
  at: string;
  atMs: number;
  actor?: string;
  dotType: HistoryDotType;
  title: string;
  detail?: string;
  recordLabel?: string;
  pipelineId: string;
  pipelineName: string;
  pipelineColor?: string;
};

export type PipelineHistoryGroup = {
  pipelineId: string;
  pipelineName: string;
  pipelineColor?: string;
  items: PipelineHistoryItem[];
};

export const GENERAL_PIPELINE_ID = '__general__';

const NOTE_LABELS: Record<string, string> = {
  NOTE: 'Anotação',
  CALL: 'Ligação registrada',
  MEETING: 'Reunião',
  EMAIL: 'E-mail (registro)',
};

const norm = (value?: string | null) =>
  (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export function resolveRelatedRecords(input: {
  scope: HistoryScope;
  people: Person[];
  companies: Company[];
  leads: Lead[];
  opportunities: Opportunity[];
}): RelatedRecords {
  const { scope, people, companies, leads, opportunities } = input;
  const personIds = new Set<string>();
  const companyIds = new Set<string>();

  if (scope.kind === 'person') {
    personIds.add(scope.id);
    for (const c of companiesOfPerson(companies, scope.id)) companyIds.add(c.id);
  } else if (scope.kind === 'company') {
    companyIds.add(scope.id);
    const comp = companies.find((c) => c.id === scope.id);
    if (comp) {
      if (comp.defaultContactId) personIds.add(comp.defaultContactId);
      for (const s of comp.stakeholders) personIds.add(s.personId);
    }
  } else if (scope.kind === 'opportunity') {
    const opp = scope.opp;
    if (opp.contactId) {
      personIds.add(opp.contactId);
    } else if (opp.contactName) {
      const target = norm(opp.contactName);
      for (const p of people) {
        if (norm(p.name) === target) personIds.add(p.id);
      }
    }
    if (opp.companyId) {
      companyIds.add(opp.companyId);
    } else if (opp.companyName) {
      const target = norm(opp.companyName);
      for (const c of companies) {
        if (norm(c.name) === target) companyIds.add(c.id);
      }
    }
    for (const pid of personIds) {
      for (const c of companiesOfPerson(companies, pid)) companyIds.add(c.id);
    }
  } else {
    const lead = scope.lead;
    if (lead.personId) {
      personIds.add(lead.personId);
    } else if (lead.email) {
      const emailTarget = norm(lead.email);
      for (const p of people) {
        if (norm(p.email) === emailTarget || p.extraEmails.some((e) => norm(e.value) === emailTarget)) {
          personIds.add(p.id);
        }
      }
    }
    if (lead.companyId) companyIds.add(lead.companyId);
    for (const pid of personIds) {
      for (const c of companiesOfPerson(companies, pid)) companyIds.add(c.id);
    }
  }

  const knownEmails = new Set<string>();
  for (const pid of personIds) {
    const p = people.find((x) => x.id === pid);
    if (!p) continue;
    if (p.email) knownEmails.add(norm(p.email));
    for (const e of p.extraEmails) {
      if (e.value) knownEmails.add(norm(e.value));
    }
  }
  const knownPersonNames = new Set<string>(
    people.filter((p) => personIds.has(p.id)).map((p) => norm(p.name)).filter(Boolean),
  );
  const knownCompanyNames = new Set<string>(
    companies.filter((c) => companyIds.has(c.id)).map((c) => norm(c.name)).filter(Boolean),
  );
  if (scope.kind === 'opportunity') {
    if (scope.opp.contactName) knownPersonNames.add(norm(scope.opp.contactName));
    if (scope.opp.companyName) knownCompanyNames.add(norm(scope.opp.companyName));
  }
  if (scope.kind === 'lead' && scope.lead.email) {
    knownEmails.add(norm(scope.lead.email));
  }

  const leadMap = new Map<string, Lead>();
  if (scope.kind === 'lead') leadMap.set(scope.lead.id, scope.lead);
  for (const l of leads) {
    const match =
      (scope.kind === 'opportunity' && (l.id === scope.opp.leadId || l.convertedOpportunityId === scope.opp.id)) ||
      (l.personId !== undefined && personIds.has(l.personId)) ||
      (l.companyId !== undefined && companyIds.has(l.companyId)) ||
      (l.email !== '' && knownEmails.has(norm(l.email)));
    if (match) leadMap.set(l.id, l);
  }

  const relatedLeadIds = new Set(leadMap.keys());
  const convertedOppIds = new Set(
    Array.from(leadMap.values())
      .map((l) => l.convertedOpportunityId)
      .filter((v): v is string => Boolean(v)),
  );

  const oppMap = new Map<string, Opportunity>();
  if (scope.kind === 'opportunity') oppMap.set(scope.opp.id, scope.opp);
  for (const o of opportunities) {
    const match =
      (o.contactId !== undefined && personIds.has(o.contactId)) ||
      (o.companyId !== undefined && companyIds.has(o.companyId)) ||
      (o.leadId !== undefined && relatedLeadIds.has(o.leadId)) ||
      convertedOppIds.has(o.id) ||
      (o.contactName !== undefined && knownPersonNames.has(norm(o.contactName))) ||
      (o.companyName !== undefined && knownCompanyNames.has(norm(o.companyName)));
    if (match) oppMap.set(o.id, o);
  }

  // Enrich leads via any discovered opportunity.leadId
  for (const o of oppMap.values()) {
    if (!o.leadId) continue;
    const matchedLead = leads.find((l) => l.id === o.leadId);
    if (matchedLead) leadMap.set(matchedLead.id, matchedLead);
  }

  return {
    personIds,
    companyIds,
    leads: Array.from(leadMap.values()),
    opportunities: Array.from(oppMap.values()),
  };
}

function pipelineMeta(pipelineId: string | undefined, pipelines: Pipeline[]): { id: string; name: string; color?: string } {
  if (!pipelineId) return { id: GENERAL_PIPELINE_ID, name: 'Cadastro geral' };
  const p = pipelines.find((item) => item.id === pipelineId || item.name === pipelineId);
  if (!p) return { id: pipelineId, name: pipelineId };
  return {
    id: p.id,
    name: p.name,
    color: p.stages.find((s) => s.kind === 'OPEN')?.color ?? p.stages[0]?.color,
  };
}

function dotForChange(kind: ChangeEntry['kind']): HistoryDotType {
  if (kind === 'create') return 'CALL';
  if (kind === 'edit') return 'NOTE';
  if (kind === 'qualify') return 'CALL';
  if (kind === 'lifecycle') return 'CALL';
  return 'EMAIL';
}

function dotForNote(type: string): HistoryDotType {
  if (type === 'CALL') return 'CALL';
  if (type === 'MEETING') return 'MEETING';
  if (type === 'EMAIL') return 'EMAIL';
  if (type === 'NOTE') return 'NOTE';
  return 'DEFAULT';
}

export function buildPipelineHistoryGroups(input: {
  history: ChangeEntry[];
  notesByOppId: Record<string, Note[]>;
  related: RelatedRecords;
  pipelines: Pipeline[];
  focusPipelineId?: string;
  createdFallback?: { at?: string; label: string; pipelineId?: string; recordLabel?: string };
}): PipelineHistoryGroup[] {
  const { history, notesByOppId, related, pipelines, focusPipelineId, createdFallback } = input;
  const leadById = new Map(related.leads.map((l) => [l.id, l]));
  const oppById = new Map(related.opportunities.map((o) => [o.id, o]));
  const seen = new Set<string>();
  const items: PipelineHistoryItem[] = [];
  let hasCreateEntry = false;

  const pushItem = (item: PipelineHistoryItem) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };

  for (const h of history) {
    let meta: { id: string; name: string; color?: string } | null = null;
    let recordLabel: string | undefined;

    if (h.entity === 'opportunity') {
      const opp = oppById.get(h.entityId);
      if (!opp) continue;
      const resolved = resolveStage(opp, pipelines).pipeline;
      meta = pipelineMeta(resolved?.id ?? opp.pipeline, pipelines);
      recordLabel = `Oportunidade · ${opp.title || h.entityName}`;
    } else if (h.entity === 'lead') {
      const lead = leadById.get(h.entityId);
      if (!lead) continue;
      meta = pipelineMeta(lead.pipelineId, pipelines);
      recordLabel = `Lead · ${lead.name || h.entityName}`;
    } else if (h.entity === 'person') {
      if (!related.personIds.has(h.entityId)) continue;
      meta = { id: GENERAL_PIPELINE_ID, name: 'Cadastro geral' };
      recordLabel = `Pessoa · ${h.entityName}`;
    } else if (h.entity === 'company') {
      if (!related.companyIds.has(h.entityId)) continue;
      meta = { id: GENERAL_PIPELINE_ID, name: 'Cadastro geral' };
      recordLabel = `Empresa · ${h.entityName}`;
    }

    if (!meta) continue;
    if (h.kind === 'create') hasCreateEntry = true;
    const d = describeChange(h);
    pushItem({
      id: `hist:${h.id}`,
      at: h.at,
      atMs: Date.parse(h.at) || 0,
      actor: h.actor,
      dotType: dotForChange(h.kind),
      title: d.title,
      detail: d.detail,
      recordLabel,
      pipelineId: meta.id,
      pipelineName: meta.name,
      pipelineColor: meta.color,
    });
  }

  for (const opp of related.opportunities) {
    const oppNotes = notesByOppId[opp.id] ?? [];
    if (oppNotes.length === 0) continue;
    const resolved = resolveStage(opp, pipelines).pipeline;
    const meta = pipelineMeta(resolved?.id ?? opp.pipeline, pipelines);
    const recordLabel = `Oportunidade · ${opp.title}`;
    for (const note of oppNotes) {
      pushItem({
        id: `note:${opp.id}:${note.id}`,
        at: note.created_at,
        atMs: Date.parse(note.created_at) || 0,
        actor: note.authorName,
        dotType: dotForNote(note.type),
        title: NOTE_LABELS[note.type] ?? 'Anotação',
        detail: note.content,
        recordLabel,
        pipelineId: meta.id,
        pipelineName: meta.name,
        pipelineColor: meta.color,
      });
    }
  }

  if (createdFallback && !hasCreateEntry) {
    const targetPid = createdFallback.pipelineId ?? focusPipelineId;
    const meta = pipelineMeta(targetPid, pipelines);
    const at = createdFallback.at ?? '';
    pushItem({
      id: `fallback:create:${meta.id}`,
      at,
      atMs: at ? Date.parse(at) || 0 : 0,
      dotType: 'DEFAULT',
      title: createdFallback.label,
      recordLabel: createdFallback.recordLabel,
      pipelineId: meta.id,
      pipelineName: meta.name,
      pipelineColor: meta.color,
    });
  }

  const groupMap = new Map<string, PipelineHistoryGroup>();
  for (const item of items) {
    let group = groupMap.get(item.pipelineId);
    if (!group) {
      group = {
        pipelineId: item.pipelineId,
        pipelineName: item.pipelineName,
        pipelineColor: item.pipelineColor,
        items: [],
      };
      groupMap.set(item.pipelineId, group);
    }
    group.items.push(item);
  }

  const groups = Array.from(groupMap.values());
  for (const g of groups) {
    g.items.sort((a, b) => b.atMs - a.atMs);
  }

  groups.sort((a, b) => {
    if (focusPipelineId) {
      if (a.pipelineId === focusPipelineId && b.pipelineId !== focusPipelineId) return -1;
      if (b.pipelineId === focusPipelineId && a.pipelineId !== focusPipelineId) return 1;
    }
    if (a.pipelineId === GENERAL_PIPELINE_ID && b.pipelineId !== GENERAL_PIPELINE_ID) return 1;
    if (b.pipelineId === GENERAL_PIPELINE_ID && a.pipelineId !== GENERAL_PIPELINE_ID) return -1;
    const latestA = a.items[0]?.atMs ?? 0;
    const latestB = b.items[0]?.atMs ?? 0;
    return latestB - latestA;
  });

  return groups;
}

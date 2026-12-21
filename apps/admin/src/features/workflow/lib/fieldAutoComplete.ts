import type { Company, EntityKind, Lead, Person, Pipeline, TaskItem } from '../../../shared/domain.ts';
import type { Opportunity } from '../../../shared/types.ts';

export type CheckedFieldKey = 'cnpj' | 'cpf' | 'cpf_or_cnpj' | 'email' | 'phone';

function fieldKeyFromTitle(label: string): CheckedFieldKey | null {
  const l = label.toLowerCase();
  const hasCnpj = l.includes('cnpj');
  const hasCpf = l.includes('cpf');
  if (hasCnpj && hasCpf) return 'cpf_or_cnpj';
  if (hasCnpj) return 'cnpj';
  if (hasCpf) return 'cpf';
  if (l.includes('e-mail') || l.includes('email')) return 'email';
  if (l.includes('telefone') || l.includes('celular') || l.includes('whatsapp')) return 'phone';
  return null;
}

/** Mesma regra do backend (`resolveCheckedFieldKey` em `workflow_field_autocomplete.go`): só conclui requisitos `FIELD` conhecidos. */
export function resolveCheckedFieldKey(req: { kind: string; label: string; fieldKey?: string }): CheckedFieldKey | null {
  if (req.kind !== 'FIELD') return null;
  const raw = (req.fieldKey ?? '').trim().toLowerCase();
  const key = raw || fieldKeyFromTitle(req.label) || '';
  if (key === 'cnpj' || key === 'cpf' || key === 'cpf_or_cnpj' || key === 'email' || key === 'phone') return key;
  if (key === 'document') return 'cpf_or_cnpj';
  return null;
}

export type EntityLookup = {
  companies: Company[];
  people: Person[];
  leads: Lead[];
  opportunities?: Opportunity[];
};

function findPersonId(entity: EntityKind, entityId: string, ctx: EntityLookup): string | undefined {
  if (entity === 'person') return entityId;
  if (entity === 'lead') return ctx.leads.find((l) => l.id === entityId)?.personId;
  if (entity === 'opportunity') return ctx.opportunities?.find((o) => o.id === entityId)?.contactId;
  return undefined;
}

function findCompanyId(entity: EntityKind, entityId: string, ctx: EntityLookup): string | undefined {
  if (entity === 'company') return entityId;
  if (entity === 'lead') return ctx.leads.find((l) => l.id === entityId)?.companyId;
  if (entity === 'opportunity') return ctx.opportunities?.find((o) => o.id === entityId)?.companyId;
  if (entity === 'person') {
    const company = ctx.companies.find((c) => !c.archivedAt && c.stakeholders.some((s) => s.personId === entityId));
    return company?.id;
  }
  return undefined;
}

function isFieldSatisfied(key: CheckedFieldKey, entity: EntityKind, entityId: string, ctx: EntityLookup): boolean {
  if (key === 'cpf_or_cnpj') {
    return isFieldSatisfied('cnpj', entity, entityId, ctx) || isFieldSatisfied('cpf', entity, entityId, ctx);
  }
  if (key === 'cnpj') {
    const companyId = findCompanyId(entity, entityId, ctx);
    if (!companyId) return false;
    const company = ctx.companies.find((c) => c.id === companyId);
    return Boolean(company?.document?.trim());
  }
  if (entity !== 'person' && entity !== 'lead' && entity !== 'opportunity') return false;
  if (key === 'cpf') {
    const personId = findPersonId(entity, entityId, ctx);
    if (!personId) return false;
    const person = ctx.people.find((p) => p.id === personId);
    return Boolean(person?.document?.trim());
  }
  if (entity === 'lead') {
    const lead = ctx.leads.find((l) => l.id === entityId);
    const direct = key === 'email' ? lead?.email : lead?.phone;
    if (direct?.trim()) return true;
  }
  const personId = findPersonId(entity, entityId, ctx);
  if (!personId) return false;
  const person = ctx.people.find((p) => p.id === personId);
  const val = key === 'email' ? person?.email : person?.phone;
  return Boolean(val?.trim());
}

/**
 * O requisito já está cumprido pelo dado do registro? Vale para o gate: campo preenchido é a conclusão do requisito,
 * então ele não trava a etapa nem precisa de tarefa (mesma regra do servidor, `gateFieldAlreadyFilled` em
 * `workflow_field_autocomplete.go`). Requisito `ACTION` ou campo que não sabemos conferir devolve false.
 */
export function isFieldRequirementSatisfied(
  req: { kind: string; label: string; fieldKey?: string },
  entity: EntityKind,
  entityId: string,
  ctx: EntityLookup,
): boolean {
  const key = resolveCheckedFieldKey(req);
  return key ? isFieldSatisfied(key, entity, entityId, ctx) : false;
}

/** Devolve os IDs das tarefas abertas de requisito `FIELD` conhecido que já estão satisfeitas pelos registros em memória. */
export function findSatisfiedFieldTaskIds(tasks: TaskItem[], pipelines: Pipeline[], ctx: EntityLookup): string[] {
  const reqById = new Map<string, { kind: string; label: string; fieldKey?: string }>();
  for (const p of pipelines) {
    for (const r of p.requirements) reqById.set(r.id, r as { kind: string; label: string; fieldKey?: string });
  }
  const ids: string[] = [];
  for (const t of tasks) {
    if (t.done || !t.requirementId) continue;
    const req = reqById.get(t.requirementId);
    if (!req) continue;
    const key = resolveCheckedFieldKey(req);
    if (!key) continue;
    if (isFieldSatisfied(key, t.entity, t.entityId, ctx)) ids.push(t.id);
  }
  return ids;
}

import type { Step, StepCondition } from '../../../shared/domain.ts';
import { formatDelayShort, type StepServerCapabilities } from './stepExecution.ts';

// Simulador local (dry-run) espelhando apps/api/automations_dryrun.go e automations_rules.go.
// Mantido sem dependências de navegador para o `node --test` carregar direto.

export type DryRunConditionResult = {
  field: string;
  op: string;
  value?: string;
  actual: string;
  passed: boolean;
};

export type DryRunActionResult = {
  actionId: string;
  label: string;
  status: 'WOULD_RUN' | 'SKIPPED' | 'WARNING';
  delay: string;
  renderedDetail: string;
  note?: string;
};

export type DryRunResult = {
  willRun: boolean;
  triggerSupported: boolean;
  stageMatched: boolean;
  conditionsMatched: boolean;
  reason?: string;
  entityName: string;
  conditions: DryRunConditionResult[];
  actions: DryRunActionResult[];
};

export type DryRunEntityContext = {
  kind: 'lead' | 'opportunity';
  id: string;
  name: string;
  email?: string;
  phone?: string;
  origin?: string;
  sourceName?: string;
  pipelineId?: string;
  pipelineName?: string;
  stageId?: string;
  stageName?: string;
  ownerName?: string;
  priority?: string;
  companyName?: string;
  contactName?: string;
  value?: number;
  tags?: string[];
  customData?: Record<string, unknown>;
};

const OPP_ONLY = new Set(['oportunidade.mover', 'oportunidade.abrir', 'prioridade.definir']);

const ACTION_LABELS: Record<string, string> = {
  'email.enviar': 'Enviar e-mail com um modelo',
  'webhook.chamar': 'Chamar webhook',
  'tarefa.criar': 'Criar tarefa',
  'tarefa.concluir': 'Concluir tarefa',
  'oportunidade.mover': 'Mover de etapa',
  'oportunidade.abrir': 'Abrir oportunidade em outro funil',
  'tag.adicionar': 'Adicionar tag',
  'tag.remover': 'Remover tag',
  'responsavel.atribuir': 'Atribuir responsável',
  'ciclo.definir': 'Definir ciclo de vida',
  'notificar.equipe': 'Notificar alguém da equipe',
  'nota.criar': 'Registrar nota no histórico',
  'prioridade.definir': 'Definir prioridade',
  'campo.definir': 'Definir campo personalizado',
};

const RESERVED_CUSTOM_KEYS = new Set([
  'attribution',
  'formanswers',
  'answers',
  'utms',
  'firsttouch',
  'lastsubmission',
  'lastsubmissionat',
  'submissions',
]);

function anyToString(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return '';
  }
}

function lookupCaseInsensitive(obj: Record<string, unknown> | undefined, key: string): string {
  if (!obj || !key) return '';
  const direct = obj[key];
  if (direct !== undefined && direct !== null) return anyToString(direct);
  const target = key.toLowerCase();
  for (const [k, v] of Object.entries(obj)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null) return anyToString(v);
  }
  return '';
}

function lookupFormAnswersArray(items: unknown[], key: string): string {
  const target = key.toLowerCase();
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const k = anyToString(rec.key).trim().toLowerCase();
    const lbl = anyToString(rec.label).trim().toLowerCase();
    if ((k && k === target) || (lbl && lbl === target)) {
      const val = anyToString(rec.value);
      if (val) return val;
    }
  }
  return '';
}

function lookupCustomValue(custom: Record<string, unknown> | undefined, key: string): string {
  if (!custom || !key) return '';
  const top = lookupCaseInsensitive(custom, key);
  if (top) return top;
  for (const nested of ['attribution', 'utms', 'firstTouch', 'formAnswers', 'answers']) {
    const sub = custom[nested];
    if (!sub || typeof sub !== 'object') continue;
    if (Array.isArray(sub)) {
      const hit = lookupFormAnswersArray(sub, key);
      if (hit) return hit;
    } else {
      const hit = lookupCaseInsensitive(sub as Record<string, unknown>, key);
      if (hit) return hit;
    }
  }
  return '';
}

function ctxStringField(field: string, ctx: DryRunEntityContext): string {
  switch (field.toLowerCase()) {
    case 'sourcename':
    case 'fonte':
      return ctx.sourceName ?? '';
    case 'origin':
    case 'origem':
      return ctx.origin ?? '';
    case 'value':
    case 'valor':
    case 'estimatedvalue':
      return ctx.value !== undefined ? ctx.value.toFixed(2) : '';
    case 'email':
      return ctx.email ?? '';
    case 'priority':
    case 'prioridade':
      return ctx.priority ?? '';
    case 'owner':
    case 'responsavel':
      return ctx.ownerName ?? '';
    case 'company':
    case 'empresa':
      return ctx.companyName ?? '';
    case 'stage':
    case 'etapa':
      return ctx.stageName || ctx.stageId || '';
    case 'pipeline':
    case 'funil':
      return ctx.pipelineName || ctx.pipelineId || '';
    case 'utm_source':
    case 'utm_campaign':
    case 'utm_medium':
    case 'utm_content':
    case 'utm_term':
      return lookupCustomValue(ctx.customData, field.toLowerCase());
    default: {
      const k = field.toLowerCase().startsWith('custom.') ? field.slice(7) : field;
      return lookupCustomValue(ctx.customData, k);
    }
  }
}

function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(/^(R\$|BRL)\s*/i, '').replace(/\s+/g, '');
  if (!s) return null;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

function evalOneCondition(c: StepCondition, ctx: DryRunEntityContext): boolean {
  const field = c.field.trim();
  const op = c.op.trim().toLowerCase();
  const want = (c.value ?? '').trim();
  const tags = ctx.tags ?? [];

  if (field === 'tag' || op === 'has_tag') {
    const has = want !== '' && tags.some((t) => t.trim().toLowerCase() === want.toLowerCase());
    if (op === 'not_equals' || op === 'not_contains') return !has;
    if (op === 'empty') return tags.length === 0;
    if (op === 'not_empty') return tags.length > 0;
    return has;
  }

  if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') {
    const gotNum = field.toLowerCase() === 'value' || field.toLowerCase() === 'valor' || field.toLowerCase() === 'estimatedvalue'
      ? (ctx.value ?? null)
      : parseNumber(ctxStringField(field, ctx));
    const wantNum = parseNumber(want);
    if (gotNum === null || wantNum === null) return false;
    if (op === 'gt') return gotNum > wantNum;
    if (op === 'gte') return gotNum >= wantNum;
    if (op === 'lt') return gotNum < wantNum;
    return gotNum <= wantNum;
  }

  const got = ctxStringField(field, ctx).trim();
  const gotLow = got.toLowerCase();
  const wantLow = want.toLowerCase();
  switch (op) {
    case '':
    case 'equals':
      return gotLow === wantLow;
    case 'not_equals':
      return gotLow !== wantLow;
    case 'contains':
      return wantLow !== '' && gotLow.includes(wantLow);
    case 'not_contains':
      return wantLow === '' || !gotLow.includes(wantLow);
    case 'empty':
      return got === '';
    case 'not_empty':
      return got !== '';
    default:
      return false;
  }
}

export function renderAutoTemplateLocal(tmpl: string, ctx: DryRunEntityContext): string {
  if (!tmpl.includes('{{')) return tmpl;
  return tmpl.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, rawName: string) => {
    const name = rawName.trim().toLowerCase();
    switch (name) {
      case 'lead.nome':
      case 'oportunidade.nome':
      case 'nome':
        return ctx.name || ctx.contactName || '';
      case 'contato':
      case 'contato.nome':
        return ctx.contactName || ctx.name || '';
      case 'email':
      case 'lead.email':
        return ctx.email ?? '';
      case 'telefone':
      case 'lead.telefone':
      case 'phone':
        return ctx.phone ?? '';
      case 'empresa':
      case 'empresa.nome':
        return ctx.companyName ?? '';
      case 'origem':
        return ctx.origin ?? '';
      case 'fonte':
      case 'lead.fonte':
        return ctx.sourceName ?? '';
      case 'valor':
        return ctx.value !== undefined ? `R$ ${ctx.value.toFixed(2)}` : '';
      case 'etapa':
        return ctx.stageName || ctx.stageId || '';
      case 'funil':
      case 'pipeline':
        return ctx.pipelineName || ctx.pipelineId || '';
      case 'responsavel':
        return ctx.ownerName ?? '';
      case 'prioridade':
        return ctx.priority ?? '';
      case 'utm_source':
      case 'utm_campaign':
      case 'utm_medium':
      case 'utm_content':
      case 'utm_term':
        return lookupCustomValue(ctx.customData, name);
      default:
        return name.startsWith('custom.') ? lookupCustomValue(ctx.customData, rawName.trim().slice(7)) : '';
    }
  });
}

export type DryRunPipelineRef = {
  id: string;
  name: string;
  stages: { id: string; name: string }[];
};

export function simulateStepLocal(
  step: Step,
  ctx: DryRunEntityContext,
  status: StepServerCapabilities | null,
  pipelines: DryRunPipelineRef[] = [],
): DryRunResult {
  const knownEvents = status?.serverEvents ?? [
    'lead.criado',
    'lead.novo_envio',
    'lead.qualificado',
    'lead.descartado',
    'lead.sem_contato',
    'oportunidade.criada',
    'oportunidade.mudou_de_etapa',
    'oportunidade.parada',
    'oportunidade.ganha',
    'oportunidade.perdida',
    'webhook.recebido',
  ];
  const knownActions = status?.serverActions ?? Object.keys(ACTION_LABELS);
  const triggerSupported = knownEvents.includes(step.triggerId);
  const stageMatched = !step.stageId || step.stageId === ctx.stageId;

  const condList = step.conditions ?? [];
  const condResults: DryRunConditionResult[] = condList.map((c) => ({
    field: c.field,
    op: c.op,
    value: c.value,
    actual: c.field === 'tag' || c.op === 'has_tag' ? (ctx.tags ?? []).join(', ') : ctxStringField(c.field, ctx),
    passed: evalOneCondition(c, ctx),
  }));

  const conditionsMatched =
    condResults.length === 0
      ? true
      : step.conditionMatch === 'any'
        ? condResults.some((r) => r.passed)
        : condResults.every((r) => r.passed);

  let runnable = 0;
  const actions: DryRunActionResult[] = step.actions.map((a) => {
    const label = ACTION_LABELS[a.actionId] ?? a.actionId;
    const delay = formatDelayShort(a) || 'Imediato';
    const renderedDetail = renderAutoTemplateLocal(a.detail, ctx);
    if (!knownActions.includes(a.actionId)) {
      return {
        actionId: a.actionId,
        label,
        status: 'SKIPPED',
        delay,
        renderedDetail,
        note: 'Ação ainda não suportada no servidor.',
      };
    }
    if (OPP_ONLY.has(a.actionId) && ctx.kind !== 'opportunity') {
      return {
        actionId: a.actionId,
        label,
        status: 'SKIPPED',
        delay,
        renderedDetail,
        note: 'Ação vale apenas para oportunidades.',
      };
    }
    if (a.actionId === 'responsavel.atribuir' && ['__round_robin__', 'rodizio', 'rodízio'].includes(renderedDetail.trim().toLowerCase())) {
      runnable++;
      return { actionId: a.actionId, label, status: 'WOULD_RUN', delay, renderedDetail: 'Rodízio do funil (próximo vendedor ativo)' };
    }
    if (a.actionId === 'campo.definir') {
      const sep = renderedDetail.indexOf('|');
      const key = sep >= 0 ? renderedDetail.slice(0, sep).trim() : '';
      const val = sep >= 0 ? renderedDetail.slice(sep + 1).trim() : '';
      if (!key) {
        return { actionId: a.actionId, label, status: 'WARNING', delay, renderedDetail: '', note: 'Informe a chave e o valor do campo personalizado.' };
      }
      if (RESERVED_CUSTOM_KEYS.has(key.toLowerCase())) {
        return { actionId: a.actionId, label, status: 'WARNING', delay, renderedDetail: `${key} = ${val}`, note: 'Chave reservada pelo sistema.' };
      }
      runnable++;
      return { actionId: a.actionId, label, status: 'WOULD_RUN', delay, renderedDetail: `${key} = ${val}` };
    }
    if (a.actionId === 'webhook.chamar' && (renderedDetail.trim().startsWith('wh:') || renderedDetail.trim().startsWith('wh_'))) {
      runnable++;
      return { actionId: a.actionId, label, status: 'WOULD_RUN', delay, renderedDetail: 'Destino cadastrado (headers cifrados + HMAC)' };
    }
    if (a.actionId === 'oportunidade.abrir') {
      const [destPipe = '', destStage = ''] = renderedDetail.split('|').map((x) => x.trim());
      if (!destPipe) {
        return {
          actionId: a.actionId,
          label,
          status: 'WARNING',
          delay,
          renderedDetail: '',
          note: 'Escolha o funil de destino nesta ação (ex.: Pós-venda).',
        };
      }
      if (ctx.pipelineId && destPipe === ctx.pipelineId) {
        return {
          actionId: a.actionId,
          label,
          status: 'WARNING',
          delay,
          renderedDetail,
          note: 'O funil de destino é o mesmo desta regra; escolha outro funil.',
        };
      }
      runnable++;
      const destPl = pipelines.find((p) => p.id === destPipe);
      const destSt = destStage ? destPl?.stages.find((s) => s.id === destStage) : undefined;
      const prettyDest = destPl
        ? destSt
          ? `${destPl.name} → ${destSt.name}`
          : `${destPl.name} (primeira etapa aberta)`
        : renderedDetail;
      return { actionId: a.actionId, label, status: 'WOULD_RUN', delay, renderedDetail: prettyDest };
    }
    runnable++;
    if (a.actionId === 'email.enviar' && status?.email === false) {
      return {
        actionId: a.actionId,
        label,
        status: 'WARNING',
        delay,
        renderedDetail,
        note: 'Envio automático de e-mail desligado neste servidor.',
      };
    }
    return { actionId: a.actionId, label, status: 'WOULD_RUN', delay, renderedDetail };
  });

  const fieldBlocked = Boolean(step.fieldKey || step.onlyIfEmpty) && status?.fieldConditions === false;
  let reason: string | undefined;
  if (!step.enabled) reason = 'A regra está pausada.';
  else if (!triggerSupported) reason = `O gatilho "${step.triggerId}" não roda no servidor.`;
  else if (fieldBlocked) reason = 'Condições de campo antigas ainda não rodam no servidor.';
  else if (!stageMatched) reason = 'O registro está em outra etapa.';
  else if (!conditionsMatched) reason = 'As condições configuradas não bateram com este registro.';
  else if (step.actions.length === 0) reason = 'Nenhuma ação configurada.';
  else if (runnable === 0) reason = 'Nenhuma das ações executa para este tipo de registro.';

  return {
    willRun: !reason,
    triggerSupported,
    stageMatched,
    conditionsMatched,
    reason,
    entityName: ctx.name || ctx.id || 'Registro',
    conditions: condResults,
    actions,
  };
}

import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Bell,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  CircleAlert,
  Clock,
  Copy,
  FileText,
  Flag,
  FolderPlus,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  UserX,
  Webhook,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  CustomField,
  Lifecycle,
  Pipeline,
  Step,
  StepAction,
  StepCondition,
  StepConditionOperator,
  StepPhase,
} from '../../../shared/domain';
import { LIFECYCLE_LABEL, actionText, formatDelayShort, setDetailNames } from '../lib/steps';
import { newId, useStore } from '../../../shared/lib/store';
import { ACTIONS, CATEGORIES, EVENTS } from '../../email/mocks/automations';
import { teamStore } from '../../access/mocks/team';
import { pipelinesStore } from '../mocks/pipelines';
import { emailStore, useEmailBoot } from '../../email/lib/emailApi';
import { automationStore, classifyStepExecution, useAutomationServerBoot, type AutomationStatus } from '../../email/lib/automationsApi';
import { CustomSelect, EmptyState, Field, SidePanel, Switch } from '../../../shared/components/ui';
import { SampleBadge, StatusBadge } from '../../../shared/components/badges';
import { SOM_OPCOES, buildNotifyDetail, parseNotifyDetail, type SomAcao } from '../../../shared/lib/notifySound';
import '../../email/pages/automations.css';

// Editor e linhas tabulares de regras automáticas do funil (padrão Stripe Radar + Linear).
// Mantém compatibilidade 100% com o contrato da API (Pipeline.config.steps).

const PHASE_LABEL: Record<StepPhase, string> = { sale: 'Venda', 'post-sale': 'Pós-venda' };
export const FIELD_OPTIONS = [
  { value: 'cnpj', label: 'CNPJ' },
  { value: 'cpf', label: 'CPF' },
  { value: 'email', label: 'E-mail' },
  { value: 'telefone', label: 'Telefone' },
  { value: 'segmento', label: 'Segmento' },
  { value: 'valor', label: 'Valor' },
];
export const EMAIL_TEMPLATES = ['Boas-vindas (Inbound)', 'Follow-up Reunião', 'Boas-vindas ao cliente'];
export const CREATED_EVENTS = ['empresa.criada', 'pessoa.criada'];

export const CONDITION_FIELDS = [
  { value: 'sourceName', label: 'Fonte' },
  { value: 'origin', label: 'Origem' },
  { value: 'value', label: 'Valor estimado' },
  { value: 'tag', label: 'Tag' },
  { value: 'utm_source', label: 'UTM Source' },
  { value: 'utm_campaign', label: 'UTM Campaign' },
  { value: 'utm_medium', label: 'UTM Medium' },
  { value: 'utm_content', label: 'UTM Content' },
  { value: 'priority', label: 'Prioridade' },
  { value: 'email', label: 'E-mail' },
  { value: 'company', label: 'Empresa' },
];

export const CONDITION_OPS: { value: StepConditionOperator; label: string; unary?: boolean }[] = [
  { value: 'equals', label: 'é igual a' },
  { value: 'not_equals', label: 'é diferente de' },
  { value: 'contains', label: 'contém' },
  { value: 'not_contains', label: 'não contém' },
  { value: 'gt', label: 'maior que' },
  { value: 'gte', label: 'maior ou igual' },
  { value: 'lt', label: 'menor que' },
  { value: 'lte', label: 'menor ou igual' },
  { value: 'has_tag', label: 'tem a tag' },
  { value: 'empty', label: 'está vazio', unary: true },
  { value: 'not_empty', label: 'não está vazio', unary: true },
];

const QUICK_VARS = ['{{lead.nome}}', '{{empresa}}', '{{origem}}', '{{valor}}', '{{etapa}}'];
const PRIORITY_LABEL: Record<string, string> = { HIGH: 'Alta', MEDIUM: 'Média', LOW: 'Baixa' };
export const OPP_ONLY_ACTIONS = new Set(['oportunidade.mover', 'oportunidade.abrir', 'prioridade.definir']);

// Traduz ids guardados no detalhe (modelo de e-mail, etapa e funil|etapa) para nomes legíveis.
setDetailNames((a) => {
  if (a.actionId === 'email.enviar') return emailStore.get().templates.find((t) => t.id === a.detail)?.name;
  const pipelines = pipelinesStore.get();
  if (a.actionId === 'oportunidade.mover') {
    for (const p of pipelines) {
      const s = p.stages.find((x) => x.id === a.detail);
      if (s) return s.name;
    }
    return undefined;
  }
  if (a.actionId === 'oportunidade.abrir') {
    const [pid, sid] = a.detail.split('|');
    const p = pipelines.find((x) => x.id === pid);
    if (!p) return undefined;
    const s = sid ? p.stages.find((x) => x.id === sid) : undefined;
    return s ? `${p.name} → ${s.name}` : p.name;
  }
  if (a.actionId === 'prioridade.definir') return PRIORITY_LABEL[a.detail] ?? a.detail;
  if (a.actionId === 'responsavel.atribuir' && ['__round_robin__', 'rodizio', 'rodízio'].includes(a.detail.trim().toLowerCase())) {
    return 'Rodízio do funil';
  }
  if (a.actionId === 'campo.definir') {
    const [k = '', v = ''] = a.detail.split('|');
    return k.trim() ? `${k.trim()} = ${v.trim()}` : undefined;
  }
  if (a.actionId === 'webhook.chamar' && (a.detail.startsWith('wh:') || a.detail.startsWith('wh_'))) {
    const hid = a.detail.replace(/^wh:/, '');
    const hit = automationStore.get().outboundHooks.find((h) => h.id === hid);
    return hit ? hit.name : 'Destino cadastrado';
  }
  return undefined;
});

export type TriggerMeta = {
  id: string;
  title: string;
  desc: string;
  icon: ReactNode;
};

export const TRIGGER_META: TriggerMeta[] = [
  {
    id: 'lead.criado',
    title: 'Novo lead entrou',
    desc: 'Assim que um lead chega pelo site, LP ou cadastro.',
    icon: <UserPlus size={14} />,
  },
  {
    id: 'lead.novo_envio',
    title: 'Lead enviou outro formulário',
    desc: 'Re-engajamento: lead ativo preencheu outro formulário ou material.',
    icon: <RefreshCw size={14} />,
  },
  {
    id: 'lead.qualificado',
    title: 'Lead qualificado',
    desc: 'Quando o lead é aprovado e convertido em oportunidade.',
    icon: <UserCheck size={14} />,
  },
  {
    id: 'lead.descartado',
    title: 'Lead descartado',
    desc: 'Quando o lead é marcado como descartado no funil.',
    icon: <UserX size={14} />,
  },
  {
    id: 'lead.sem_contato',
    title: 'Lead sem contato (SLA)',
    desc: 'Quando estoura o prazo de primeiro contato configurado no funil.',
    icon: <Clock size={14} />,
  },
  {
    id: 'oportunidade.criada',
    title: 'Oportunidade criada',
    desc: 'Quando um lead é qualificado ou um negócio nasce.',
    icon: <Briefcase size={14} />,
  },
  {
    id: 'oportunidade.mudou_de_etapa',
    title: 'Mudou de etapa',
    desc: 'Quando o card avança ou entra numa etapa escolhida.',
    icon: <ArrowRightLeft size={14} />,
  },
  {
    id: 'oportunidade.parada',
    title: 'Oportunidade parada na etapa',
    desc: 'Quando o negócio passa dos dias de alerta da etapa.',
    icon: <Clock size={14} />,
  },
  {
    id: 'oportunidade.ganha',
    title: 'Oportunidade ganha',
    desc: 'Quando o negócio fecha em uma etapa de Ganho.',
    icon: <Trophy size={14} />,
  },
  {
    id: 'oportunidade.perdida',
    title: 'Oportunidade perdida',
    desc: 'Quando o negócio é marcado como Perdido.',
    icon: <XCircle size={14} />,
  },
];

export type ActionVisual = {
  verb: string;
  icon: ReactNode;
};

const ACTION_VISUAL: Record<string, ActionVisual> = {
  'tarefa.criar': { verb: 'Criar tarefa', icon: <CheckSquare size={13} /> },
  'tarefa.concluir': { verb: 'Concluir tarefa', icon: <CheckCircle2 size={13} /> },
  'email.enviar': { verb: 'Enviar e-mail', icon: <Mail size={13} /> },
  'webhook.chamar': { verb: 'Chamar webhook', icon: <Webhook size={13} /> },
  'oportunidade.mover': { verb: 'Mover de etapa', icon: <ArrowRightLeft size={13} /> },
  'oportunidade.abrir': { verb: 'Abrir em outro funil', icon: <FolderPlus size={13} /> },
  'tag.adicionar': { verb: 'Adicionar tag', icon: <Tag size={13} /> },
  'tag.remover': { verb: 'Remover tag', icon: <Tag size={13} /> },
  'responsavel.atribuir': { verb: 'Atribuir responsável', icon: <UserCheck size={13} /> },
  'ciclo.definir': { verb: 'Definir ciclo de vida', icon: <RefreshCw size={13} /> },
  'notificar.equipe': { verb: 'Notificar equipe', icon: <Bell size={13} /> },
  'nota.criar': { verb: 'Registrar nota', icon: <FileText size={13} /> },
  'prioridade.definir': { verb: 'Definir prioridade', icon: <Flag size={13} /> },
  'campo.definir': { verb: 'Definir campo', icon: <Pencil size={13} /> },
};

export function triggerTitle(triggerId: string): string {
  return TRIGGER_META.find((t) => t.id === triggerId)?.title ?? EVENTS.find((e) => e.id === triggerId)?.label ?? triggerId;
}

export function triggerIcon(triggerId: string): ReactNode {
  return TRIGGER_META.find((t) => t.id === triggerId)?.icon ?? <Zap size={14} />;
}

export function formatActionParts(
  a: StepAction,
  pipelines: Pipeline[],
  emailTemplates: { id: string; name: string }[],
): {
  verb: string;
  main: string;
  pill?: string;
  icon: ReactNode;
} {
  const meta = ACTION_VISUAL[a.actionId] ?? { verb: a.actionId, icon: <Zap size={13} /> };
  if (a.actionId === 'tarefa.criar') {
    const [title = '', tag = ''] = a.detail.split('|');
    return { ...meta, main: title.trim() || 'Tarefa sem título', pill: tag.trim() || undefined };
  }
  if (a.actionId === 'notificar.equipe') {
    const [target = '', msg = ''] = a.detail.split('|');
    if (msg.trim()) return { ...meta, main: msg.trim(), pill: target.trim() || 'Equipe' };
    return { ...meta, main: target.trim() || 'Toda a equipe' };
  }
  if (a.actionId === 'ciclo.definir') {
    return { ...meta, main: LIFECYCLE_LABEL[a.detail] ?? (a.detail || 'Lead') };
  }
  if (a.actionId === 'prioridade.definir') {
    return { ...meta, main: PRIORITY_LABEL[a.detail] ?? (a.detail || 'Média') };
  }
  if (a.actionId === 'responsavel.atribuir') {
    const isRR = ['__round_robin__', 'rodizio', 'rodízio'].includes(a.detail.trim().toLowerCase());
    return { ...meta, main: isRR ? 'Rodízio do funil' : a.detail || 'Escolher responsável' };
  }
  if (a.actionId === 'campo.definir') {
    const [k = '', v = ''] = a.detail.split('|');
    return { ...meta, main: k.trim() ? `${k.trim()} = ${v.trim()}` : 'Escolher campo' };
  }
  if (a.actionId === 'webhook.chamar' && (a.detail.startsWith('wh:') || a.detail.startsWith('wh_'))) {
    const hid = a.detail.replace(/^wh:/, '');
    const hit = automationStore.get().outboundHooks.find((h) => h.id === hid);
    return { ...meta, main: hit ? hit.name : 'Destino cadastrado', pill: 'Headers cifrados' };
  }
  if (a.actionId === 'email.enviar') {
    const tpl = emailTemplates.find((t) => t.id === a.detail)?.name;
    const legacy = a.detail.startsWith('Modelo: ') ? a.detail.slice(8) : '';
    return { ...meta, main: tpl ?? (legacy || a.detail || 'Escolher modelo') };
  }
  if (a.actionId === 'oportunidade.mover') {
    for (const p of pipelines) {
      const s = p.stages.find((x) => x.id === a.detail);
      if (s) return { ...meta, main: s.name };
    }
    return { ...meta, main: a.detail || 'Escolher etapa' };
  }
  if (a.actionId === 'oportunidade.abrir') {
    const [pid, sid] = a.detail.split('|');
    const p = pipelines.find((x) => x.id === pid);
    const s = sid && p ? p.stages.find((x) => x.id === sid) : undefined;
    return { ...meta, main: p ? (s ? `${p.name} → ${s.name}` : p.name) : a.detail || 'Escolher funil' };
  }
  return { ...meta, main: a.detail || 'Configurar detalhe' };
}

export function formatConditionFieldLabel(field: string, customFields?: CustomField[]): string {
  const std = CONDITION_FIELDS.find((x) => x.value === field);
  if (std) return std.label;
  if (field.toLowerCase().startsWith('custom.')) {
    const key = field.slice(7);
    const hit = customFields?.find((f) => f.key.toLowerCase() === key.toLowerCase());
    return hit ? hit.label : key;
  }
  return field;
}

export function renderConditionFieldOptions(customFields?: CustomField[], currentField?: string) {
  const stdValues = new Set(CONDITION_FIELDS.map((f) => f.value));
  const customValues = new Set((customFields ?? []).map((f) => `custom.${f.key}`));
  const hasUnlisted = Boolean(currentField && !stdValues.has(currentField) && !customValues.has(currentField));
  return (
    <>
      {CONDITION_FIELDS.map((f) => (
        <option key={f.value} value={f.value}>{f.label}</option>
      ))}
      {customFields && customFields.length > 0 && (
        <optgroup label="Campos do funil">
          {customFields.map((f) => (
            <option key={f.id} value={`custom.${f.key}`}>{f.label} (campo do funil)</option>
          ))}
        </optgroup>
      )}
      {hasUnlisted && currentField && (
        <option value={currentField}>{formatConditionFieldLabel(currentField, customFields)} (campo personalizado)</option>
      )}
    </>
  );
}

export function summarizeConditions(step: Step, customFields?: CustomField[]): string {
  const list = step.conditions ?? [];
  if (list.length === 0) return '';
  if (list.length === 1) {
    const c = list[0];
    const f = formatConditionFieldLabel(c.field, customFields);
    const o = CONDITION_OPS.find((x) => x.value === c.op)?.label ?? c.op;
    return c.op === 'empty' || c.op === 'not_empty' ? `SE ${f} ${o}` : `SE ${f} ${o} "${c.value ?? ''}"`;
  }
  return `${list.length} condições (${step.conditionMatch === 'any' ? 'OU' : 'E'})`;
}

export type RuleRecipe = {
  id: string;
  title: string;
  desc: string;
  flowSummary: string;
  icon: ReactNode;
  build: (ctx?: { otherPipelineId?: string }) => Step;
};

export const RULE_RECIPES: RuleRecipe[] = [
  {
    id: 'diagnostico-sla',
    title: 'Resposta rápida para Diagnóstico (30 min)',
    desc: 'Quando entrar lead vindo do Diagnóstico, cria tarefa com prazo de 30 min e avisa o responsável.',
    flowSummary: 'Novo lead (SE Fonte ~ diagnostico) → Tarefa (+30min) + Notificar',
    icon: <Clock size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Contato rápido — Diagnóstico',
      triggerId: 'lead.criado',
      conditionMatch: 'all',
      conditions: [{ field: 'sourceName', op: 'contains', value: 'diagnostico' }],
      actions: [
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Ligar para {{lead.nome}}|Diagnóstico', delayDays: 0, delayMinutes: 30 },
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Responsável do registro|Novo diagnóstico de {{lead.nome}} ({{empresa}})', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'reengagement-alert',
    title: 'Alerta de re-engajamento (lead voltou)',
    desc: 'Quando um lead ativo envia outro formulário (ex.: baixou material antes e agora pediu Diagnóstico), cria tarefa em 30 min e avisa o responsável.',
    flowSummary: 'Lead enviou outro formulário → Tarefa (+30min) + Notificar',
    icon: <RefreshCw size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Lead retornou com novo formulário',
      triggerId: 'lead.novo_envio',
      actions: [
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Retornar contato de {{lead.nome}} (novo envio: {{fonte}})|Re-engajamento', delayDays: 0, delayMinutes: 30 },
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Responsável do registro|{{lead.nome}} voltou e enviou outro formulário ({{fonte}})', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'first-contact',
    title: 'Primeiro contato com novo lead',
    desc: 'Cria uma tarefa para a equipe comercial assim que o lead entra e define o ciclo como Lead.',
    flowSummary: 'Novo lead → Criar tarefa (+1d) + Ciclo Lead',
    icon: <CheckSquare size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Primeiro contato com novo lead',
      triggerId: 'lead.criado',
      actions: [
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Fazer primeiro contato com {{lead.nome}}|Comercial', delayDays: 1 },
        { id: newId('sa'), actionId: 'ciclo.definir', detail: 'LEAD', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'stale-opp-alert',
    title: 'Escalar oportunidade parada na etapa',
    desc: 'Sobe a prioridade para Alta e notifica o responsável quando o negócio passar dos dias de alerta.',
    flowSummary: 'Oportunidade parada → Prioridade Alta + Notificar',
    icon: <Flag size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Alerta de oportunidade parada',
      triggerId: 'oportunidade.parada',
      actions: [
        { id: newId('sa'), actionId: 'prioridade.definir', detail: 'HIGH', delayDays: 0 },
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Responsável do registro|{{nome}} parada em {{etapa}}', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'onboarding-win',
    title: 'Checklist de onboarding ao ganhar',
    desc: 'Abre a tarefa de reunião de onboarding quando o negócio fecha e promove o ciclo para Cliente.',
    flowSummary: 'Oportunidade ganha → Onboarding (+2d) + Cliente',
    icon: <Trophy size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'post-sale',
      name: 'Onboarding do cliente',
      triggerId: 'oportunidade.ganha',
      actions: [
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Reunião de onboarding — {{empresa}}|Pós-venda', delayDays: 2 },
        { id: newId('sa'), actionId: 'ciclo.definir', detail: 'CLIENT', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'post-sale-handoff',
    title: 'Encadear pós-venda ao ganhar',
    desc: 'Quando a venda fecha, abre automaticamente uma oportunidade no funil de pós-venda (herdando origem e respostas do formulário), cria tarefa de onboarding e promove o contato para Cliente.',
    flowSummary: 'Oportunidade ganha → Abrir em outro funil + Onboarding (+1d) + Cliente',
    icon: <FolderPlus size={15} />,
    build: (ctx) => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'post-sale',
      name: 'Passar venda para pós-venda',
      triggerId: 'oportunidade.ganha',
      actions: [
        { id: newId('sa'), actionId: 'oportunidade.abrir', detail: ctx?.otherPipelineId ?? '', delayDays: 0 },
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Iniciar onboarding — {{empresa}}|Pós-venda', delayDays: 1 },
        { id: newId('sa'), actionId: 'ciclo.definir', detail: 'CLIENT', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'vip-routing',
    title: 'Classificar VIP e parar fluxo (evita rodízio)',
    desc: 'Quando o valor estimado for maior ou igual a R$ 20.000, marca o campo tier como Enterprise e impede que regras de rodízio abaixo rodem junto.',
    flowSummary: 'Novo lead (SE Valor >= 20000) → Campo tier=Enterprise · Para fluxo',
    icon: <Flag size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Roteamento VIP (Enterprise)',
      triggerId: 'lead.criado',
      conditionMatch: 'all',
      conditions: [{ field: 'value', op: 'gte', value: '20000' }],
      stopAfterMatch: true,
      actions: [
        { id: newId('sa'), actionId: 'campo.definir', detail: 'tier|Enterprise', delayDays: 0 },
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Responsável do registro|Lead VIP {{lead.nome}} ({{valor}})', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'webhook-win',
    title: 'Avisar sistema externo por webhook',
    desc: 'Dispara um POST com retry automático quando uma oportunidade é marcada como ganha.',
    flowSummary: 'Oportunidade ganha → Chamar webhook',
    icon: <Webhook size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'post-sale',
      name: 'Notificar sistema externo no ganho',
      triggerId: 'oportunidade.ganha',
      actions: [{ id: newId('sa'), actionId: 'webhook.chamar', detail: '', delayDays: 0 }],
      enabled: true,
    }),
  },
];

/* ------------------------------ Linha tabular de regra (Stripe Radar + Linear) ------------------------------ */

export type RuleRowProps = {
  step: Step;
  pipelineName?: string;
  stageName?: string;
  customFields?: CustomField[];
  pipelines: Pipeline[];
  emailTemplates: { id: string; name: string }[];
  serverStatus: AutomationStatus | null;
  readOnly?: boolean;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
};

export function RuleRow({
  step,
  pipelineName,
  stageName,
  customFields,
  pipelines,
  emailTemplates,
  serverStatus,
  readOnly,
  onToggle,
  onEdit,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: RuleRowProps) {
  const exec = classifyStepExecution(step, serverStatus);
  const fieldLabel = step.fieldKey
    ? `${FIELD_OPTIONS.find((f) => f.value === step.fieldKey)?.label ?? step.fieldKey}${step.onlyIfEmpty ? ' vazio' : ''}`
    : '';
  const condSummary = summarizeConditions(step, customFields);

  return (
    <tr className={`clickable ${!step.enabled ? 'is-paused' : ''}`} onClick={onEdit}>
      <td className="cell-block" data-label="Regra">
        <div className="cell-stack">
          <span className="cell-primary">{step.name || 'Regra sem nome'}</span>
          {pipelineName && <span className="text-xs text-muted">{pipelineName}</span>}
        </div>
      </td>

      <td data-label="Quando">
        <div className="cell-stack" style={{ gap: '4px', alignItems: 'flex-start' }}>
          <span className="auto-token">
            {triggerIcon(step.triggerId)}
            <span>{triggerTitle(step.triggerId)}</span>
          </span>
          {(stageName || fieldLabel) && (
            <span className="text-xs text-muted">
              {stageName ? `Etapa: ${stageName}` : ''}
              {stageName && fieldLabel ? ' · ' : ''}
              {fieldLabel ? `Campo: ${fieldLabel}` : ''}
            </span>
          )}
          {condSummary && <span className="text-xs text-muted">{condSummary}{step.stopAfterMatch ? ' · Para fluxo' : ''}</span>}
          {!condSummary && step.stopAfterMatch && <span className="text-xs text-muted">Para fluxo após disparar</span>}
        </div>
      </td>

      <td data-label="Então faz">
        {step.actions.length > 0 ? (
          <ul className="auto-action-list">
            {step.actions.map((a) => {
              const parts = formatActionParts(a, pipelines, emailTemplates);
              const delayShort = formatDelayShort(a);
              return (
                <li key={a.id} className="auto-action-line">
                  {parts.icon}
                  <span className="auto-action-copy">
                    <span className="auto-action-verb">{parts.verb}: </span>
                    <span className="auto-action-main">{parts.main}</span>
                    {parts.pill && <span className="auto-action-meta">· {parts.pill}</span>}
                    {delayShort && <span className="auto-action-meta">{delayShort}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <span className="text-xs text-muted">Nenhuma ação configurada</span>
        )}
      </td>

      <td data-label="Execução">
        <div className="cell-stack" style={{ gap: '4px', alignItems: 'flex-start' }}>
          {!step.enabled ? (
            <StatusBadge tone="neutral">Pausada</StatusBadge>
          ) : exec.mode === 'server' ? (
            <StatusBadge tone="success" title="Roda automaticamente no servidor, mesmo com o admin fechado.">
              No servidor
            </StatusBadge>
          ) : exec.mode === 'browser' && exec.partial ? (
            <StatusBadge tone="warning" title={exec.reason ?? 'Parte das ações roda no servidor e parte fica ignorada.'}>
              Roda parcialmente
            </StatusBadge>
          ) : exec.mode === 'browser' ? (
            <SampleBadge title={exec.reason ?? 'Esta regra só roda enquanto o admin estiver aberto.'}>
              Só no navegador
            </SampleBadge>
          ) : (
            <StatusBadge tone="neutral">Sem conexão</StatusBadge>
          )}
          {exec.emailOff && (
            <StatusBadge tone="warning" title="O envio automático de e-mail está desligado neste servidor.">
              E-mail desligado
            </StatusBadge>
          )}
          {step.enabled && exec.mode === 'browser' && exec.reason && (
            <span className="text-xs text-muted">{exec.reason}</span>
          )}
        </div>
      </td>

      <td data-label="" onClick={(e) => e.stopPropagation()}>
        <div className="auto-row-actions">
          {!readOnly && (
            <div className="auto-row-btns">
              {onMoveUp && (
                <button type="button" className="icon-btn bare" onClick={onMoveUp} aria-label="Subir" title="Subir">
                  <ArrowUp size={13} />
                </button>
              )}
              {onMoveDown && (
                <button type="button" className="icon-btn bare" onClick={onMoveDown} aria-label="Descer" title="Descer">
                  <ArrowDown size={13} />
                </button>
              )}
              <button type="button" className="icon-btn bare" onClick={onDuplicate} aria-label="Duplicar" title="Duplicar">
                <Copy size={13} />
              </button>
              <button type="button" className="icon-btn bare" onClick={onEdit} aria-label="Editar" title="Editar regra">
                <Pencil size={13} />
              </button>
              <button type="button" className="icon-btn bare" onClick={onDelete} aria-label="Excluir" title="Excluir regra">
                <Trash2 size={13} />
              </button>
            </div>
          )}
          <Switch checked={step.enabled} onChange={onToggle} label={`Ativar regra ${step.name}`} />
        </div>
      </td>
    </tr>
  );
}

/* ------------------------------ Editor embutido (StepsEditor legado/pipeline) ------------------------------ */

type Props = {
  steps: Step[];
  onChange: (steps: Step[]) => void;
  stageOptions: { value: string; label: string }[];
  phases: StepPhase[];
  customFields?: CustomField[];
  currentPipelineId?: string;
  existingCount?: (step: Step) => number;
  onApplyExisting?: (step: Step, count: number) => void;
  readOnly?: boolean;
};

export default function StepsEditor({ steps, onChange, stageOptions, phases, customFields, currentPipelineId, existingCount, onApplyExisting, readOnly }: Props) {
  const [pipelines] = useStore(pipelinesStore);
  const email = useEmailBoot();
  const [editing, setEditing] = useState<{ step: Step; isNew: boolean } | null>(null);
  const [pending, setPending] = useState<{ step: Step; count: number } | null>(null);
  const serverState = useAutomationServerBoot();
  const serverStatus = serverState.status ?? null;
  const stageName = (id?: string) => stageOptions.find((o) => o.value === id)?.label ?? id;

  const blank = (phase: StepPhase): Step => ({
    id: newId('step'),
    key: newId('key'),
    phase,
    name: '',
    triggerId: phase === 'post-sale' ? 'oportunidade.ganha' : 'lead.criado',
    actions: [{ id: newId('sa'), actionId: 'tarefa.criar', detail: '', delayDays: 0 }],
    enabled: true,
  });

  const move = (id: string, delta: number) => {
    const i = steps.findIndex((s) => s.id === id);
    const target = i + delta;
    if (i < 0 || target < 0 || target >= steps.length) return;
    const next = [...steps];
    [next[i], next[target]] = [next[target], next[i]];
    onChange(next);
  };

  const duplicate = (s: Step) =>
    onChange([
      ...steps,
      { ...s, id: newId('step'), key: newId('key'), name: `${s.name} (cópia)`, actions: s.actions.map((a) => ({ ...a, id: newId('sa') })) },
    ]);

  const save = (step: Step, isNew: boolean) => {
    onChange(isNew ? [...steps, step] : steps.map((s) => (s.id === step.id ? step : s)));
    setEditing(null);
    const count = existingCount?.(step) ?? 0;
    if (count > 0 && step.enabled) setPending({ step, count });
  };

  return (
    <div>
      {phases.map((phase) => {
        const list = steps.filter((s) => s.phase === phase);
        return (
          <section key={phase} className="steps-phase">
            <div className="pane-head" style={{ marginBottom: '8px' }}>
              <h3 className="section-title" style={{ margin: 0 }}>
                {PHASE_LABEL[phase]} <span className="tab-count">{list.length}</span>
              </h3>
              {!readOnly && (
                <button type="button" className="btn btn-sm" onClick={() => setEditing({ step: blank(phase), isNew: true })}>
                  <Plus size={12} /> Adicionar regra
                </button>
              )}
            </div>
            {list.length === 0 ? (
              <EmptyState title="Nenhuma regra">
                {phase === 'sale' ? 'Sem regras de venda configuradas ainda.' : 'Sem pós-venda encadeado ao ganho.'}
              </EmptyState>
            ) : (
              <div className="table-card" style={{ marginTop: 0 }}>
                <div className="table-scroll">
                  <table className="data-table data-table-cards auto-rules-table">
                    <thead>
                      <tr>
                        <th>Regra</th>
                        <th>Quando</th>
                        <th>Então faz</th>
                        <th>Execução</th>
                        <th style={{ width: '164px' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((s) => (
                        <RuleRow
                          key={s.id}
                          step={s}
                          stageName={stageName(s.stageId)}
                          customFields={customFields}
                          pipelines={pipelines}
                          emailTemplates={email.templates}
                          serverStatus={serverStatus}
                          readOnly={readOnly}
                          onToggle={(v) => onChange(steps.map((x) => (x.id === s.id ? { ...x, enabled: v } : x)))}
                          onEdit={() => setEditing({ step: s, isNew: false })}
                          onDuplicate={() => duplicate(s)}
                          onDelete={() => onChange(steps.filter((x) => x.id !== s.id))}
                          onMoveUp={() => move(s.id, -1)}
                          onMoveDown={() => move(s.id, 1)}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        );
      })}

      {editing && (
        <StepPanel
          key={editing.step.id}
          initial={editing.step}
          isNew={editing.isNew}
          pipelineId={currentPipelineId}
          stageOptions={stageOptions}
          taskTags={[]}
          customFields={customFields}
          serverStatus={serverStatus}
          onClose={() => setEditing(null)}
          onSave={(s) => save(s, editing.isNew)}
        />
      )}

      {pending && (
        <SidePanel
          title="Aplicar aos registros que já existem?"
          subtitle={`A regra "${pending.step.name}" alcança ${pending.count} ${pending.count === 1 ? 'registro' : 'registros'} que já estão no funil.`}
          onClose={() => setPending(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setPending(null)}>Só para os novos</button>
              <button type="button" className="btn btn-solid" onClick={() => { onApplyExisting?.(pending.step, pending.count); setPending(null); }}>
                Aplicar aos {pending.count}
              </button>
            </>
          }
        >
          <p className="text-sm">Sem isto, a regra só vale para o que entrar de agora em diante.</p>
        </SidePanel>
      )}
    </div>
  );
}

/* ------------------------------ Campos de cada ação (zero sintaxe técnica) ------------------------------ */

export function VariableChips({
  onInsert,
  customFields,
}: {
  onInsert: (token: string) => void;
  customFields?: CustomField[];
}) {
  const customVars = (customFields ?? []).slice(0, 6).map((f) => ({
    token: `{{custom.${f.key}}}`,
    title: `Campo do funil: ${f.label}`,
  }));
  return (
    <div className="auto-var-row" aria-label="Inserir variável">
      {QUICK_VARS.map((token) => (
        <button key={token} type="button" className="auto-var-chip" onClick={() => onInsert(token)} title="Inserir variável dinâmica">
          {token}
        </button>
      ))}
      {customVars.map((v) => (
        <button key={v.token} type="button" className="auto-var-chip" onClick={() => onInsert(v.token)} title={v.title}>
          {v.token}
        </button>
      ))}
    </div>
  );
}

export function ActionDetail({
  action,
  onChange,
  stageOptions,
  taskTags,
  customFields,
  currentPipelineId,
}: {
  action: StepAction;
  onChange: (detail: string) => void;
  stageOptions: { value: string; label: string }[];
  taskTags: string[];
  customFields?: CustomField[];
  currentPipelineId?: string;
}) {
  const [team] = useStore(teamStore);
  const [pipelines] = useStore(pipelinesStore);
  const [autoServer] = useStore(automationStore);
  const email = useEmailBoot();

  switch (action.actionId) {
    case 'tarefa.criar': {
      const [title = '', tag = ''] = action.detail.split('|');
      const datalistId = `task-tags-${action.id}`;
      const emit = (nextTitle: string, nextTag: string) => {
        const cleanTag = nextTag.replace(/\|/g, '');
        onChange(cleanTag.trim() ? `${nextTitle}|${cleanTag}` : nextTitle);
      };
      return (
        <>
          <div className="auto-split">
            <Field label="Título da tarefa" hint="Atribuída automaticamente ao responsável do registro.">
              <input
                className="input"
                value={title}
                onChange={(e) => emit(e.target.value, tag)}
                placeholder="Ex.: Ligar para {{lead.nome}}"
                aria-label="Título da tarefa"
              />
            </Field>
            <Field label="Tag (opcional)">
              <input
                className="input"
                list={datalistId}
                value={tag}
                onChange={(e) => emit(title, e.target.value)}
                placeholder="Ex.: Comercial"
                aria-label="Tag da tarefa"
              />
              {taskTags.length > 0 && (
                <datalist id={datalistId}>
                  {taskTags.map((tg) => <option key={tg} value={tg} />)}
                </datalist>
              )}
            </Field>
          </div>
          <VariableChips onInsert={(token) => emit(title ? `${title} ${token}` : token, tag)} customFields={customFields} />
        </>
      );
    }
    case 'ciclo.definir':
      return (
        <Field label="Novo estágio do contato">
          <CustomSelect className="select" value={action.detail || 'LEAD'} onChange={(e) => onChange(e.target.value)} aria-label="Ciclo de vida">
            {(Object.keys(LIFECYCLE_LABEL) as Lifecycle[]).map((k) => <option key={k} value={k}>{LIFECYCLE_LABEL[k]}</option>)}
          </CustomSelect>
        </Field>
      );
    case 'prioridade.definir':
      return (
        <Field label="Nova prioridade">
          <CustomSelect className="select" value={action.detail || 'HIGH'} onChange={(e) => onChange(e.target.value)} aria-label="Prioridade">
            <option value="HIGH">Alta</option>
            <option value="MEDIUM">Média</option>
            <option value="LOW">Baixa</option>
          </CustomSelect>
        </Field>
      );
    case 'nota.criar':
      return (
        <Field label="Texto da nota automática">
          <textarea
            className="textarea"
            rows={3}
            value={action.detail}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Ex.: Lead {{lead.nome}} ({{empresa}}) veio por {{fonte}}."
            aria-label="Texto da nota"
          />
          <VariableChips onInsert={(token) => onChange(action.detail ? `${action.detail} ${token}` : token)} customFields={customFields} />
        </Field>
      );
    case 'notificar.equipe': {
      const { target, message, sound } = parseNotifyDetail(action.detail);
      const emit = (nextTarget: string, nextMsg: string, nextSound: SomAcao = sound) => {
        onChange(buildNotifyDetail(nextTarget, nextMsg, nextSound));
      };
      return (
        <>
          <div className="auto-split">
            <Field label="Destinatário">
              <CustomSelect
                className="select"
                value={target || 'Responsável do registro'}
                onChange={(e) => emit(e.target.value, message)}
                aria-label="Destinatário da notificação"
              >
                <option value="Responsável do registro">Responsável do registro</option>
                <option value="Toda a equipe">Toda a equipe</option>
                {team.map((m) => (
                  <option key={m.id} value={m.name}>{m.name}</option>
                ))}
              </CustomSelect>
            </Field>
            <Field label="Mensagem (opcional)">
              <input
                className="input"
                value={message}
                onChange={(e) => emit(target || 'Responsável do registro', e.target.value)}
                placeholder="Ex.: {{lead.nome}} entrou por {{fonte}}"
                aria-label="Mensagem da notificação"
              />
            </Field>
          </div>
          <Field label="Som da notificação">
            <CustomSelect
              className="select"
              value={sound}
              onChange={(e) => emit(target || 'Responsável do registro', message, e.target.value as SomAcao)}
              aria-label="Som da notificação"
            >
              {SOM_OPCOES.map((o) => (
                <option key={o.id} value={o.id}>{o.id === 'padrao' ? 'Padrão (preferência das Configurações)' : o.label}</option>
              ))}
            </CustomSelect>
          </Field>
          <VariableChips onInsert={(token) => emit(target || 'Responsável do registro', message ? `${message} ${token}` : token)} customFields={customFields} />
        </>
      );
    }
    case 'email.enviar': {
      const legacy = action.detail.startsWith('Modelo: ') ? action.detail : '';
      return (
        <Field label="Modelo de e-mail">
          {email.mode === 'api' ? (
            <CustomSelect className="select" value={action.detail} onChange={(e) => onChange(e.target.value)} aria-label="Modelo">
              <option value="">{email.templates.length ? 'Escolha um modelo…' : 'Crie um modelo na página E-mails'}</option>
              {legacy && <option value={legacy}>{legacy.slice(8)} (modelo antigo)</option>}
              {email.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </CustomSelect>
          ) : (
            <CustomSelect className="select" value={action.detail} onChange={(e) => onChange(e.target.value)} aria-label="Modelo">
              <option value="">Escolha um modelo…</option>
              {EMAIL_TEMPLATES.map((t) => <option key={t} value={`Modelo: ${t}`}>{t}</option>)}
            </CustomSelect>
          )}
        </Field>
      );
    }
    case 'oportunidade.mover':
      return (
        <Field label="Etapa de destino">
          {stageOptions.length === 0 ? (
            <input className="input" value={action.detail} onChange={(e) => onChange(e.target.value)} placeholder="Nome da etapa de destino" aria-label="Etapa de destino" />
          ) : (
            <CustomSelect className="select" value={action.detail} onChange={(e) => onChange(e.target.value)} aria-label="Etapa de destino">
              <option value="">Escolha a etapa…</option>
              {stageOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </CustomSelect>
          )}
        </Field>
      );
    case 'oportunidade.abrir': {
      const [pid = '', sid = ''] = action.detail.split('|');
      const target = pipelines.find((p) => p.id === pid);
      const otherPipes = pipelines.filter((p) => !p.archivedAt);
      return (
        <div className="auto-split">
          <Field label="Funil de destino" hint="A oportunidade de pós-venda herda contato, empresa, origem, UTMs e respostas do formulário.">
            <CustomSelect className="select" value={pid} onChange={(e) => onChange(e.target.value)} aria-label="Funil de destino">
              <option value="">Escolha o funil…</option>
              {otherPipes.map((p) => (
                <option key={p.id} value={p.id} disabled={Boolean(currentPipelineId && p.id === currentPipelineId)}>
                  {p.name}{currentPipelineId && p.id === currentPipelineId ? ' (funil atual — escolha outro)' : ''}
                </option>
              ))}
            </CustomSelect>
          </Field>
          {target && (
            <Field label="Etapa inicial">
              <CustomSelect className="select" value={sid} onChange={(e) => onChange(e.target.value ? `${pid}|${e.target.value}` : pid)} aria-label="Etapa de destino">
                <option value="">Primeira etapa aberta</option>
                {target.stages.filter((s) => s.kind !== 'LEAD').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </CustomSelect>
            </Field>
          )}
        </div>
      );
    }
    case 'webhook.chamar': {
      const hooks = autoServer.outboundHooks.filter((h) => h.active);
      const isSavedRef = action.detail.startsWith('wh:') || action.detail.startsWith('wh_');
      const selectedHookId = isSavedRef ? action.detail.replace(/^wh:/, '') : '';
      return (
        <div className="form-stack" style={{ gap: 8 }}>
          {hooks.length > 0 && (
            <Field
              label="Destino cadastrado (recomendado para WhatsApp, Slack, n8n)"
              hint="Usa cabeçalhos secretos cifrados com DATA_KEY, assinatura HMAC e corpo JSON configurados na aba Webhooks."
            >
              <CustomSelect
                className="select"
                value={isSavedRef ? `wh:${selectedHookId}` : ''}
                onChange={(e) => onChange(e.target.value)}
                aria-label="Destino de webhook"
              >
                <option value="">Usar URL direta (sem cabeçalhos secretos)…</option>
                {hooks.map((h) => (
                  <option key={h.id} value={`wh:${h.id}`}>
                    {h.name}{h.headerNames?.length ? ` · ${h.headerNames.length} header(s)` : ''}{h.bodyTemplate ? ' · JSON' : ''}
                  </option>
                ))}
              </CustomSelect>
            </Field>
          )}
          {!isSavedRef && (
            <Field
              label="URL do webhook"
              hint="Para enviar Authorization / API key com segurança, cadastre o destino na aba Webhooks."
            >
              <input className="input mono" value={action.detail} onChange={(e) => onChange(e.target.value)} placeholder="https://seu-sistema.com/webhook" aria-label="Endereço do webhook" />
            </Field>
          )}
        </div>
      );
    }
    case 'campo.definir': {
      const sep = action.detail.indexOf('|');
      const key = sep >= 0 ? action.detail.slice(0, sep) : action.detail;
      const val = sep >= 0 ? action.detail.slice(sep + 1) : '';
      const emit = (nextKey: string, nextVal: string) => {
        const cleanKey = nextKey.replace(/\|/g, '');
        onChange(`${cleanKey}|${nextVal}`);
      };
      const datalistId = `custom-keys-${action.id}`;
      return (
        <>
          <div className="auto-split">
            <Field label="Chave do campo">
              <input
                className="input mono"
                list={datalistId}
                value={key}
                onChange={(e) => emit(e.target.value, val)}
                placeholder="Ex.: tier, segmento, porte"
                aria-label="Chave do campo personalizado"
              />
              {customFields && customFields.length > 0 && (
                <datalist id={datalistId}>
                  {customFields.map((f) => <option key={f.id} value={f.key}>{f.label}</option>)}
                </datalist>
              )}
            </Field>
            <Field label="Valor">
              <input
                className="input"
                value={val}
                onChange={(e) => emit(key, e.target.value)}
                placeholder="Ex.: Enterprise ou {{custom.porte}}"
                aria-label="Valor do campo personalizado"
              />
            </Field>
          </div>
          <p className="field-hint" style={{ margin: '2px 0 0' }}>Grava no campo personalizado preservando UTMs e respostas do formulário.</p>
          <VariableChips onInsert={(token) => emit(key, val ? `${val} ${token}` : token)} customFields={customFields} />
        </>
      );
    }
    case 'responsavel.atribuir':
      return (
        <Field label="Pessoa responsável">
          <CustomSelect className="select" value={action.detail} onChange={(e) => onChange(e.target.value)} aria-label="Responsável">
            <option value="">Escolha…</option>
            <option value="__round_robin__">Rodízio do funil (vendedores ativos)</option>
            {team.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
          </CustomSelect>
        </Field>
      );
    case 'tag.adicionar':
    case 'tag.remover':
      return (
        <Field label="Nome da tag">
          <input className="input" value={action.detail} onChange={(e) => onChange(e.target.value)} placeholder="Ex.: VIP, Pós-venda, Urgente" aria-label="Nome da tag" />
        </Field>
      );
    case 'tarefa.concluir':
      return (
        <Field label="Título exato da tarefa aberta">
          <input className="input" value={action.detail} onChange={(e) => onChange(e.target.value)} placeholder="Ex.: Informar CNPJ" aria-label="Tarefa" />
        </Field>
      );
    default:
      return (
        <Field label="Detalhe">
          <input className="input" value={action.detail} onChange={(e) => onChange(e.target.value)} placeholder="Configuração da ação…" aria-label="Detalhe" />
        </Field>
      );
  }
}

export type DelayUnit = 'min' | 'h' | 'd';

export function readDelay(a: StepAction): { amount: number; unit: DelayUnit } {
  const mins = a.delayMinutes ?? 0;
  if (mins > 0) {
    if (mins % 60 === 0) return { amount: mins / 60, unit: 'h' };
    return { amount: mins, unit: 'min' };
  }
  return { amount: a.delayDays, unit: 'd' };
}

export function writeDelay(amount: number, unit: DelayUnit): Pick<StepAction, 'delayDays' | 'delayMinutes'> {
  const n = Math.max(0, Math.floor(amount || 0));
  if (n === 0) return { delayDays: 0, delayMinutes: 0 };
  if (unit === 'min') return { delayDays: 0, delayMinutes: n };
  if (unit === 'h') return { delayDays: 0, delayMinutes: n * 60 };
  return { delayDays: n, delayMinutes: 0 };
}

/* ------------------------------ Construtor no SidePanel (usado em Automações) ------------------------------ */

export function RuleBuilderPanel({
  pipelines,
  initialPipelineId,
  initial,
  isNew,
  serverStatus,
  onClose,
  onSave,
}: {
  pipelines: Pipeline[];
  initialPipelineId: string;
  initial: Step;
  isNew: boolean;
  serverStatus: AutomationStatus | null;
  onClose: () => void;
  onSave: (pipelineId: string, step: Step) => void;
}) {
  const [pipelineId, setPipelineId] = useState(initialPipelineId);
  const currentPipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0];
  const stageOptions = (currentPipeline?.stages ?? []).map((s) => ({ value: s.id, label: s.name }));
  const taskTags = currentPipeline?.taskTags ?? [];

  return (
    <StepPanel
      initial={initial}
      isNew={isNew}
      pipelines={pipelines}
      pipelineId={pipelineId}
      onChangePipeline={(nextId) => {
        setPipelineId(nextId);
      }}
      stageOptions={stageOptions}
      taskTags={taskTags}
      customFields={currentPipeline?.customFields}
      serverStatus={serverStatus}
      onClose={onClose}
      onSave={(step) => onSave(pipelineId, step)}
    />
  );
}

function StepPanel({
  initial,
  isNew,
  pipelines,
  pipelineId,
  onChangePipeline,
  stageOptions,
  taskTags,
  customFields,
  serverStatus,
  onClose,
  onSave,
}: {
  initial: Step;
  isNew: boolean;
  pipelines?: Pipeline[];
  pipelineId?: string;
  onChangePipeline?: (id: string) => void;
  stageOptions: { value: string; label: string }[];
  taskTags: string[];
  customFields?: CustomField[];
  serverStatus: AutomationStatus | null;
  onClose: () => void;
  onSave: (s: Step) => void;
}) {
  const [step, setStep] = useState<Step>(initial);
  const email = useEmailBoot();
  const patch = (p: Partial<Step>) => setStep((prev) => ({ ...prev, ...p }));
  const setAction = (id: string, change: Partial<StepAction>) =>
    patch({ actions: step.actions.map((a) => (a.id === id ? { ...a, ...change } : a)) });
  const moveAction = (i: number, d: number) => {
    const t = i + d;
    if (t < 0 || t >= step.actions.length) return;
    const next = [...step.actions];
    [next[i], next[t]] = [next[t], next[i]];
    patch({ actions: next });
  };

  const conditions = step.conditions ?? [];
  const updateCondition = (index: number, change: Partial<StepCondition>) => {
    const next = conditions.map((c, idx) => (idx === index ? { ...c, ...change } : c));
    patch({ conditions: next });
  };
  const removeCondition = (index: number) => {
    const next = conditions.filter((_, idx) => idx !== index);
    patch({ conditions: next.length > 0 ? next : undefined });
  };

  const serverEventSet = serverStatus?.serverEvents?.length ? new Set(serverStatus.serverEvents) : null;
  const serverActionSet = serverStatus?.serverActions?.length ? new Set(serverStatus.serverActions) : null;
  const availableTriggers = serverEventSet ? TRIGGER_META.filter((t) => serverEventSet.has(t.id)) : TRIGGER_META;
  const isLegacyTrigger = !TRIGGER_META.some((t) => t.id === step.triggerId);
  const isLeadTrigger = step.triggerId.startsWith('lead.');

  const selectableActions = (currentId: string) =>
    (serverActionSet ? ACTIONS.filter((x) => serverActionSet.has(x.id) || x.id === currentId) : ACTIONS)
      .filter((x) => !isLeadTrigger || x.id === currentId || !OPP_ONLY_ACTIONS.has(x.id));

  const supportsFields = serverStatus?.fieldConditions !== false || Boolean(step.fieldKey);
  const needsField = supportsFields && (step.triggerId === 'campo.mudou' || CREATED_EVENTS.includes(step.triggerId));
  const missingDetail = step.actions.some((a) => {
    if (a.actionId === 'tarefa.criar') return (a.detail.split('|')[0] ?? '').trim() === '';
    if (a.actionId === 'campo.definir') return (a.detail.split('|')[0] ?? '').trim() === '';
    return a.actionId !== 'notificar.equipe' && a.detail.trim() === '';
  });
  const valid = step.name.trim() !== '' && step.actions.length > 0 && (step.triggerId !== 'campo.mudou' || Boolean(step.fieldKey));
  const exec = classifyStepExecution(
    {
      triggerId: step.triggerId,
      actions: step.actions,
      fieldKey: needsField ? step.fieldKey : undefined,
      onlyIfEmpty: needsField && step.triggerId !== 'campo.mudou' ? step.onlyIfEmpty : undefined,
    },
    serverStatus,
  );

  const stageLabel = stageOptions.find((o) => o.value === step.stageId)?.label;
  const condLabel = summarizeConditions(step, customFields);
  const actionsSummary = step.actions.map((a) => actionText(a)).join(' e ');
  const derivedPhase: StepPhase = step.triggerId === 'oportunidade.ganha' ? 'post-sale' : 'sale';

  return (
    <SidePanel
      title={isNew ? 'Nova regra automática' : 'Editar regra'}
      subtitle="Defina o gatilho, as condições opcionais e o que o Kalidash executa em seguida."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button
            type="button"
            className="btn btn-solid"
            disabled={!valid || missingDetail}
            onClick={() =>
              onSave({
                ...step,
                phase: derivedPhase,
                name: step.name.trim(),
                fieldKey: needsField ? step.fieldKey : undefined,
                onlyIfEmpty: needsField && step.triggerId !== 'campo.mudou' ? step.onlyIfEmpty : undefined,
                conditions: conditions.length > 0 ? conditions : undefined,
                conditionMatch: conditions.length > 1 ? step.conditionMatch ?? 'all' : undefined,
              })
            }
          >
            Salvar regra
          </button>
        </>
      }
    >
      <div className="form-stack">
        <p className="auto-preview" role="status">
          Quando <strong>{triggerTitle(step.triggerId).toLowerCase()}</strong>
          {stageLabel ? <> na etapa <strong>{stageLabel}</strong></> : null}
          {condLabel ? <> ({condLabel})</> : null}, o Kalidash vai{' '}
          <strong>{actionsSummary || 'executar as ações abaixo'}</strong>.
        </p>

        {pipelines && pipelines.length > 0 && onChangePipeline && (
          <Field label="Funil">
            <CustomSelect
              className="select"
              value={pipelineId ?? ''}
              disabled={!isNew}
              onChange={(e) => {
                onChangePipeline(e.target.value);
                patch({ stageId: undefined });
              }}
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </CustomSelect>
          </Field>
        )}

        <Field label="Nome da regra">
          <input
            className="input"
            value={step.name}
            onChange={(e) => patch({ name: e.target.value })}
            autoFocus
            placeholder="Ex.: Follow-up depois da proposta"
          />
        </Field>

        <Field label="Se acontecer (gatilho)">
          <div className="auto-trigger-list" role="radiogroup" aria-label="Gatilho da regra">
            {availableTriggers.map((t) => {
              const selected = step.triggerId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`auto-trigger-option ${selected ? 'is-selected' : ''}`}
                  onClick={() => patch({ triggerId: t.id })}
                >
                  {t.icon}
                  <div className="auto-trigger-copy">
                    <strong>{t.title}</strong>
                    <span>{t.desc}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </Field>

        {isLegacyTrigger && (
          <div className="task-callout" role="note">
            <CircleAlert size={15} />
            <div className="text-xs">
              Esta regra usa um gatilho antigo (<code className="mono">{step.triggerId}</code>) que só dispara com o admin aberto. Escolha um dos gatilhos acima para rodar automaticamente no servidor.
            </div>
          </div>
        )}

        {stageOptions.length > 0 && (
          <Field label="Filtrar por etapa (opcional)" hint="Deixe em branco para valer em qualquer etapa do funil.">
            <CustomSelect className="select" value={step.stageId ?? ''} onChange={(e) => patch({ stageId: e.target.value || undefined })}>
              <option value="">Qualquer etapa</option>
              {stageOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </CustomSelect>
          </Field>
        )}

        <div>
          <div className="pane-head" style={{ marginBottom: '8px' }}>
            <span className="field-label">Se atender às condições (opcional)</span>
            <div className="row-actions">
              {conditions.length > 1 && (
                <CustomSelect
                  className="select select-sm"
                  value={step.conditionMatch ?? 'all'}
                  onChange={(e) => patch({ conditionMatch: e.target.value as 'all' | 'any' })}
                  aria-label="Modo das condições"
                >
                  <option value="all">Todas (E)</option>
                  <option value="any">Qualquer uma (OU)</option>
                </CustomSelect>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => patch({ conditions: [...conditions, { field: 'sourceName', op: 'contains', value: '' }] })}
              >
                <Plus size={12} /> Condição
              </button>
            </div>
          </div>
          {conditions.length === 0 ? (
            <p className="field-hint" style={{ margin: 0 }}>Sem filtros extras: dispara para todos os registros do gatilho.</p>
          ) : (
            <div className="auto-cond-list">
              {conditions.map((c, idx) => {
                const isUnary = c.op === 'empty' || c.op === 'not_empty';
                return (
                  <div key={idx} className={`auto-cond-row ${isUnary ? 'is-unary' : ''}`}>
                    <CustomSelect
                      className="select select-sm"
                      value={c.field}
                      onChange={(e) => updateCondition(idx, { field: e.target.value })}
                      aria-label="Campo da condição"
                    >
                      {renderConditionFieldOptions(customFields, c.field)}
                    </CustomSelect>
                    <CustomSelect
                      className="select select-sm"
                      value={c.op}
                      onChange={(e) => updateCondition(idx, { op: e.target.value as StepConditionOperator })}
                      aria-label="Operador da condição"
                    >
                      {CONDITION_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </CustomSelect>
                    {!isUnary && (
                      <input
                        className="input"
                        style={{ padding: '5px 8px', fontSize: '12.5px' }}
                        value={c.value ?? ''}
                        onChange={(e) => updateCondition(idx, { value: e.target.value })}
                        placeholder="Valor…"
                        aria-label="Valor da condição"
                      />
                    )}
                    <button type="button" className="icon-btn bare" onClick={() => removeCondition(idx)} aria-label="Remover condição">
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {needsField && (
          <>
            <Field label="Campo">
              <CustomSelect className="select" value={step.fieldKey ?? ''} onChange={(e) => patch({ fieldKey: e.target.value || undefined })}>
                <option value="">{step.triggerId === 'campo.mudou' ? 'Escolha o campo…' : 'Qualquer'}</option>
                {FIELD_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </CustomSelect>
            </Field>
            {step.triggerId !== 'campo.mudou' && step.fieldKey && (
              <label className="check-row">
                <input type="checkbox" checked={Boolean(step.onlyIfEmpty)} onChange={(e) => patch({ onlyIfEmpty: e.target.checked })} />
                <span>Só se o campo estiver vazio na criação</span>
              </label>
            )}
          </>
        )}

        <div>
          <div className="pane-head" style={{ marginBottom: '8px' }}>
            <span className="field-label">Então faça (em ordem)</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => patch({ actions: [...step.actions, { id: newId('sa'), actionId: 'tarefa.criar', detail: '', delayDays: 0 }] })}
            >
              <Plus size={12} /> Adicionar ação
            </button>
          </div>
          <ul className="action-editor">
            {step.actions.map((a, i) => {
              const delay = readDelay(a);
              return (
                <li key={a.id} className="action-row">
                  <div className="action-row-head">
                    <span className="action-index">Ação {i + 1}</span>
                    <div className="row-actions">
                      <button type="button" className="icon-btn bare" disabled={i === 0} onClick={() => moveAction(i, -1)} aria-label="Subir ação"><ArrowUp size={13} /></button>
                      <button type="button" className="icon-btn bare" disabled={i === step.actions.length - 1} onClick={() => moveAction(i, 1)} aria-label="Descer ação"><ArrowDown size={13} /></button>
                      <button type="button" className="icon-btn bare" onClick={() => patch({ actions: step.actions.filter((x) => x.id !== a.id) })} aria-label="Remover ação"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  <Field label="O que fazer">
                    <CustomSelect
                      className="select"
                      value={a.actionId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const def = nextId === 'ciclo.definir' ? 'LEAD' : nextId === 'prioridade.definir' ? 'HIGH' : nextId === 'notificar.equipe' ? 'Responsável do registro' : '';
                        setAction(a.id, { actionId: nextId, detail: def });
                      }}
                      aria-label="Ação"
                    >
                      {CATEGORIES.map((c) => {
                        const items = selectableActions(a.actionId).filter((x) => x.category === c);
                        return items.length ? (
                          <optgroup key={c} label={c}>
                            {items.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.label}{serverActionSet && !serverActionSet.has(x.id) ? ' (só no navegador)' : ''}
                              </option>
                            ))}
                          </optgroup>
                        ) : null;
                      })}
                    </CustomSelect>
                  </Field>
                  <ActionDetail action={a} stageOptions={stageOptions} taskTags={taskTags} customFields={customFields} currentPipelineId={pipelineId} onChange={(detail) => setAction(a.id, { detail })} />
                  {a.actionId === 'email.enviar' && (!email.configured || exec.emailOff) && (
                    <div className="task-callout" role="note">
                      <CircleAlert size={15} />
                      <span className="text-xs">
                        O disparo automático de e-mail está desligado neste servidor no momento; configure a conta de envio para esta ação sair.
                      </span>
                    </div>
                  )}
                  <div className="action-delay" title={a.actionId === 'tarefa.criar' ? 'Prazo da tarefa' : 'Espera antes de executar'}>
                    <span className="text-xs text-muted">{a.actionId === 'tarefa.criar' ? 'Prazo da tarefa' : 'Atraso antes de rodar'}</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      value={delay.amount}
                      onChange={(e) => setAction(a.id, writeDelay(Number(e.target.value), delay.unit))}
                      aria-label="Tempo de atraso"
                    />
                    <CustomSelect
                      className="select select-sm"
                      value={delay.unit}
                      onChange={(e) => setAction(a.id, writeDelay(delay.amount, e.target.value as DelayUnit))}
                      aria-label="Unidade de atraso"
                    >
                      <option value="min">min</option>
                      <option value="h">horas</option>
                      <option value="d">dias</option>
                    </CustomSelect>
                  </div>
                </li>
              );
            })}
          </ul>
          {step.actions.length === 0 && <p className="text-xs text-muted">Inclua ao menos uma ação.</p>}
          {missingDetail && <p className="text-xs" style={{ color: 'var(--tc-warning)' }}>Preencha o detalhe de cada ação para salvar.</p>}
        </div>
      </div>
    </SidePanel>
  );
}

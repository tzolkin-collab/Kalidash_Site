import type { ReactNode } from 'react';
import {
  ArrowRightLeft,
  Bell,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  Flag,
  FolderPlus,
  Mail,
  Pencil,
  RefreshCw,
  Tag,
  Trophy,
  UserCheck,
  UserPlus,
  UserX,
  Webhook,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  CustomField,
  Lifecycle,
  Pipeline,
  Step,
  StepAction,
  StepConditionOperator,
} from '../../../shared/domain';
import { LIFECYCLE_LABEL, setDetailNames } from '../lib/steps';
import { newId, useStore } from '../../../shared/lib/store';
import { EVENTS } from '../../email/mocks/automations';
import { teamStore } from '../../access/mocks/team';
import { pipelinesStore } from '../mocks/pipelines';
import { emailStore, useEmailBoot } from '../../email/lib/emailApi';
import { automationStore } from '../../email/lib/automationsApi';
import { CustomSelect, Field } from '../../../shared/components/ui';
import { SOM_OPCOES, buildNotifyDetail, parseNotifyDetail, type SomAcao } from '../../../shared/lib/notifySound';
import { varName } from '../lib/ruleSentence';
import { OutboundPicker } from './WebhookPickers';
import '../../email/pages/automations.css';

// Editor e linhas tabulares de regras automáticas do funil (padrão Stripe Radar + Linear).
// Mantém compatibilidade 100% com o contrato da API (Pipeline.config.steps).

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
  {
    id: 'webhook.recebido',
    title: 'Webhook recebido',
    desc: 'Quando uma ferramenta de fora chama um webhook de entrada deste funil (checkout, Simpla, n8n).',
    icon: <Webhook size={14} />,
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
  if (a.actionId === 'webhook.chamar') return { ...meta, main: a.detail.trim() || 'escolher o destino' };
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
  icon: ReactNode;
  build: (ctx?: { otherPipelineId?: string }) => Step;
};

/** Assuntos da galeria de "Nova regra". Um modelo pode estar em mais de um. */
export const RECIPE_TOPICS: { id: string; label: string; recipes: string[] }[] = [
  { id: 'leads', label: 'Chegada de leads', recipes: ['diagnostico-sla', 'first-contact', 'no-contact', 'reengagement-alert', 'vip-routing'] },
  { id: 'negociacao', label: 'Negociação', recipes: ['stage-followup', 'stale-opp-alert', 'lost-notice'] },
  { id: 'venda', label: 'Depois da venda', recipes: ['onboarding-win', 'post-sale-handoff', 'webhook-win'] },
  { id: 'ferramentas', label: 'Outras ferramentas', recipes: ['webhook-in', 'webhook-win'] },
];

export const RULE_RECIPES: RuleRecipe[] = [
  {
    id: 'diagnostico-sla',
    title: 'Responder rápido a quem pediu diagnóstico',
    desc: 'Quando entrar lead vindo do Diagnóstico, cria tarefa com prazo de 30 min e avisa o responsável.',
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
    title: 'Avisar quando um lead volta',
    desc: 'Quando um lead ativo envia outro formulário (ex.: baixou material antes e agora pediu Diagnóstico), cria tarefa em 30 min e avisa o responsável.',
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
    title: 'Fazer o primeiro contato',
    desc: 'Cria uma tarefa para a equipe comercial assim que o lead entra e define o ciclo como Lead.',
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
    id: 'no-contact',
    title: 'Cobrar lead sem contato',
    desc: 'Quando o lead passa do prazo sem contato, avisa o responsável e cria uma tarefa.',
    icon: <Clock size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Lead sem contato',
      triggerId: 'lead.sem_contato',
      actions: [
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Responsável do registro|{{lead.nome}} está sem contato', delayDays: 0 },
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Falar com {{lead.nome}}|Comercial', delayDays: 1 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'stage-followup',
    title: 'Criar tarefa quando o negócio muda de etapa',
    desc: 'Escolha a etapa, como Proposta, e a tarefa que a equipe deve fazer.',
    icon: <CheckSquare size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Tarefa ao mudar de etapa',
      triggerId: 'oportunidade.mudou_de_etapa',
      actions: [
        { id: newId('sa'), actionId: 'tarefa.criar', detail: 'Cobrar retorno de {{contato.nome}}|Comercial', delayDays: 2 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'lost-notice',
    title: 'Avisar quando um negócio é perdido',
    desc: 'Avisa toda a equipe quando uma oportunidade é perdida.',
    icon: <Flag size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: 'Negócio perdido',
      triggerId: 'oportunidade.perdida',
      actions: [
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Toda a equipe|{{nome}} foi perdido', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'stale-opp-alert',
    title: 'Cobrar negócio parado',
    desc: 'Sobe a prioridade para Alta e notifica o responsável quando o negócio passar dos dias de alerta.',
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
    title: 'Marcar a reunião de início ao vender',
    desc: 'Abre a tarefa de reunião de onboarding quando o negócio fecha e promove o ciclo para Cliente.',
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
    title: 'Abrir o pós-venda ao vender',
    desc: 'Quando a venda fecha, abre automaticamente uma oportunidade no funil de pós-venda (herdando origem e respostas do formulário), cria tarefa de onboarding e promove o contato para Cliente.',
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
    title: 'Marcar lead de valor alto',
    desc: 'Quando o valor estimado for maior ou igual a R$ 20.000, marca o campo tier como Enterprise e impede que regras de rodízio abaixo rodem junto.',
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
    id: 'webhook-in',
    title: 'Compra ou inscrição que chega de fora',
    desc: 'Quando o checkout, a Simpla ou o n8n chama um webhook de entrada do funil, avisa o responsável e marca o registro.',
    icon: <Webhook size={15} />,
    build: () => ({
      id: newId('step'),
      key: newId('key'),
      phase: 'sale',
      name: '',
      triggerId: 'webhook.recebido',
      actions: [
        { id: newId('sa'), actionId: 'notificar.equipe', detail: 'Responsável do registro', delayDays: 0 },
        { id: newId('sa'), actionId: 'tag.adicionar', detail: 'Compra recebida', delayDays: 0 },
      ],
      enabled: true,
    }),
  },
  {
    id: 'webhook-win',
    title: 'Avisar outra ferramenta ao vender',
    desc: 'Dispara um POST com retry automático quando uma oportunidade é marcada como ganha.',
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
        <button key={token} type="button" className="auto-var-chip" onClick={() => onInsert(token)} title={`Inserir ${varName(token)} do registro no texto`}>
          + {varName(token)}
        </button>
      ))}
      {customVars.map((v) => (
        <button key={v.token} type="button" className="auto-var-chip" onClick={() => onInsert(v.token)} title={v.title}>
          + {varName(v.token)}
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
  mainInSentence = false,
}: {
  action: StepAction;
  onChange: (detail: string) => void;
  stageOptions: { value: string; label: string }[];
  taskTags: string[];
  customFields?: CustomField[];
  currentPipelineId?: string;
  /** O título da tarefa e o destinatário do aviso já estão na frase da regra (RuleForm). */
  mainInSentence?: boolean;
}) {
  const [team] = useStore(teamStore);
  const [pipelines] = useStore(pipelinesStore);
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
            {!mainInSentence && <Field label="Título da tarefa" hint="Atribuída automaticamente ao responsável do registro.">
              <input
                className="input"
                value={title}
                onChange={(e) => emit(e.target.value, tag)}
                placeholder="Ex.: Ligar para o lead"
                aria-label="Título da tarefa"
              />
            </Field>}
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
            {!mainInSentence && <Field label="Destinatário">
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
            </Field>}
            <Field label="Mensagem (opcional)">
              <input
                className="input"
                value={message}
                onChange={(e) => emit(target || 'Responsável do registro', e.target.value)}
                placeholder="Ex.: Lead novo para atender"
                aria-label="Mensagem da notificação"
              />
            </Field>
          </div>
          <details className="rule-extra" open={sound !== 'padrao'}>
          <summary><Bell size={13} /> Som do aviso</summary>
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
          </details>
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
    case 'webhook.chamar':
      return <OutboundPicker key={action.id} detail={action.detail} onChange={onChange} />;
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

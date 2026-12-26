import { useEffect } from 'react';
import type { Step } from '../../../shared/domain';
import { apiFetch, request, type ApiInit } from '../../../shared/api/http';
import { createStore, useStore } from '../../../shared/lib/store';
import type { DryRunResult } from './dryRunLocal';

// Automações de funil no servidor (apps/api/funnel_automations.go) e webhooks de entrada e saída
// (webhooks_in.go, webhooks_out.go). As rotas só existem com WORKFLOW_API=1 e CRM_API=1 (e sem
// FUNNEL_AUTOMATIONS=0): sem elas a API responde 404 e a tela fica em modo 'off'.

export type ServerMode = 'loading' | 'api' | 'off';

export type AutomationCatalogItem = { id: string; label: string; opportunityOnly?: boolean };

export type AutomationStatus = {
  funnel: boolean;
  email: boolean;
  webhooks: boolean;
  /** Ações dos passos que o servidor executa (as outras ficam registradas como "não roda no servidor"). */
  serverActions: string[];
  /** Gatilhos que o servidor escuta: lead.criado, oportunidade.criada, mudou_de_etapa, ganha, perdida... */
  serverEvents: string[];
  offlineConversions: boolean;
  /**
   * O servidor executa passos com condição de campo (`campo.mudou`, "só se vazio")? Hoje não: `matchingSteps` em
   * apps/api/funnel_automations.go os ignora. Opcional porque API anterior a 10/12/2026 não manda o campo.
   */
  fieldConditions?: boolean;
  events?: AutomationCatalogItem[];
  actions?: AutomationCatalogItem[];
  runs?: Record<string, number>;
  conditions?: boolean;
  delayMinutes?: boolean;
  variables?: boolean;
};

export type RunStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED' | 'CANCELED';

export type AutomationRun = {
  id: string;
  pipelineId: string;
  pipelineName: string;
  stepId: string;
  stepName: string;
  actionId: string;
  action: string;
  detail: string;
  event: string;
  entityKind: string;
  entityId: string;
  entityName: string;
  status: RunStatus;
  attempts: number;
  result?: string;
  lastError?: string;
  runAt: string;
  createdAt: string;
  doneAt?: string;
};

type AutomationState = { mode: ServerMode; status?: AutomationStatus; runs: AutomationRun[]; outboundHooks: OutboundWebhook[]; /** Eventos que disparam um webhook de saída sozinho: id → nome. */ outboundEvents: Record<string, string>; inboundHooks: InboundWebhook[]; error?: string };

export const automationStore = createStore<AutomationState>({ mode: 'loading', runs: [], outboundHooks: [], outboundEvents: {}, inboundHooks: [] });
export const useAutomationServer = () => useStore(automationStore)[0];

const failure = (res: Response) => (res.status === 403 ? 'Você não tem permissão para isso (gerenciar automações).' : `A API respondeu ${res.status}.`);
export const call = <T>(path: string, init?: ApiInit) => request<T>(path, init, failure);

/** Lê o status e as últimas execuções. 404 (rotas desligadas) ou API fora do ar: modo 'off'. */
export async function loadAutomationServer(): Promise<void> {
  try {
    const res = await apiFetch('/api/automations/status');
    if (!res.ok) {
      automationStore.set({ mode: 'off', runs: [], outboundHooks: [], outboundEvents: {}, inboundHooks: [], error: res.status === 404 ? undefined : failure(res) });
      return;
    }
    const status = (await res.json()) as AutomationStatus;
    const [runs, out, inbound] = await Promise.all([
      call<AutomationRun[]>('/api/automations/runs?limit=200'),
      listOutbound().catch(() => ({ webhooks: [] as OutboundWebhook[], events: {} })),
      listInbound().catch(() => [] as InboundWebhook[]),
    ]);
    automationStore.set({ mode: 'api', status, runs, outboundHooks: out.webhooks, outboundEvents: out.events, inboundHooks: inbound });
  } catch {
    automationStore.set({ mode: 'off', runs: [], outboundHooks: [], outboundEvents: {}, inboundHooks: [] });
  }
}

export function useAutomationServerBoot() {
  const state = useAutomationServer();
  useEffect(() => {
    if (state.mode === 'loading') void loadAutomationServer();
  }, [state.mode]);
  return state;
}

/** Relê os webhooks cadastrados (depois de criar ou editar um, para as regras e o funil visual verem na hora). */
export async function refreshHooks(): Promise<void> {
  const [out, inbound] = await Promise.all([listOutbound(), listInbound()]);
  automationStore.set((s) => ({ ...s, outboundHooks: out.webhooks, outboundEvents: out.events, inboundHooks: inbound }));
}

export async function refreshRuns(): Promise<void> {
  const runs = await call<AutomationRun[]>('/api/automations/runs?limit=200');
  automationStore.set((s) => ({ ...s, runs }));
}

export async function retryRun(id: string): Promise<void> {
  await call(`/api/automations/runs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
  await refreshRuns();
}

/** Simula uma regra contra um registro real no servidor (POST /api/automations/dry-run). Devolve null se offline/404. */
export async function dryRunAutomation(input: {
  pipelineId: string;
  step: Step;
  entityKind: 'lead' | 'opportunity';
  entityId: string;
}): Promise<DryRunResult | null> {
  try {
    const res = await apiFetch('/api/automations/dry-run', { method: 'POST', json: input });
    if (!res.ok) return null;
    return (await res.json()) as DryRunResult;
  } catch {
    return null;
  }
}

/** true quando o servidor executa esta ação de passo (o navegador não deve repetir). */
export function runsOnServer(actionId: string): boolean {
  const s = automationStore.get();
  return s.mode === 'api' && !!s.status?.funnel && s.status.serverActions.includes(actionId);
}

export const RUN_STATUS: Record<RunStatus, { label: string; tone: 'success' | 'danger' | 'warning' | 'info' | 'neutral' }> = {
  QUEUED: { label: 'Na fila', tone: 'info' },
  RUNNING: { label: 'Rodando', tone: 'info' },
  DONE: { label: 'Feito', tone: 'success' },
  FAILED: { label: 'Falhou', tone: 'danger' },
  SKIPPED: { label: 'Não roda no servidor', tone: 'neutral' },
  CANCELED: { label: 'Cancelado', tone: 'neutral' },
};

// ---------------------------------------------------------------- webhooks de saída

export type OutboundWebhook = {
  id: string;
  name: string;
  url: string;
  /** Só vem na criação e no GET por id (para copiar e verificar a assinatura do outro lado). */
  secret?: string;
  events: string[];
  /** Vazio: todos os funis. */
  pipelineId: string;
  active: boolean;
  /** Apenas os nomes dos cabeçalhos cifrados no servidor (valores nunca voltam para o navegador). */
  headerNames?: string[];
  /** Template JSON opcional com variáveis {{...}} escapadas com segurança. */
  bodyTemplate?: string;
  updatedAt?: string;
  updatedBy?: string;
  sent: number;
  failed: number;
  queued: number;
  lastSentAt?: string;
};

export type DeliveryStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED' | 'CANCELED';

export type WebhookDelivery = {
  id: string;
  webhookId?: string;
  url: string;
  event: string;
  entityId?: string;
  status: DeliveryStatus;
  attempts: number;
  responseCode?: number;
  lastError?: string;
  runAt: string;
  createdAt: string;
  sentAt?: string;
};

export type OutboundInput = {
  name: string;
  url: string;
  events: string[];
  pipelineId: string;
  active: boolean;
  headers?: Record<string, string>;
  clearHeaders?: boolean;
  bodyTemplate?: string;
};

export const listOutbound = () => call<{ webhooks: OutboundWebhook[]; events: Record<string, string> }>('/api/webhooks/outbound');
export const getOutbound = (id: string) => call<OutboundWebhook>(`/api/webhooks/outbound/${encodeURIComponent(id)}`);
export const createOutbound = (input: OutboundInput) => call<OutboundWebhook>('/api/webhooks/outbound', { method: 'POST', json: input });
export const updateOutbound = (id: string, input: OutboundInput) => call<OutboundWebhook>(`/api/webhooks/outbound/${encodeURIComponent(id)}`, { method: 'PUT', json: input });
export const deleteOutbound = (id: string) => call<void>(`/api/webhooks/outbound/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const testOutbound = (id: string) =>
  call<{ status: string; responseCode: number; error: string }>(`/api/webhooks/outbound/${encodeURIComponent(id)}/test`, { method: 'POST' });
export const listDeliveries = (webhookId?: string) =>
  call<WebhookDelivery[]>(`/api/webhooks/deliveries?limit=50${webhookId ? `&webhookId=${encodeURIComponent(webhookId)}` : ''}`);
export const retryDelivery = (id: string) => call(`/api/webhooks/deliveries/${encodeURIComponent(id)}/retry`, { method: 'POST' });

export const DELIVERY_STATUS: Record<DeliveryStatus, { label: string; tone: 'success' | 'danger' | 'warning' | 'info' | 'neutral' }> = {
  QUEUED: { label: 'Na fila', tone: 'info' },
  SENDING: { label: 'Enviando', tone: 'info' },
  SENT: { label: 'Entregue', tone: 'success' },
  FAILED: { label: 'Falhou', tone: 'danger' },
  CANCELED: { label: 'Cancelado', tone: 'neutral' },
};

// ---------------------------------------------------------------- webhooks de entrada

export type InboundMapping = {
  email: string;
  name: string;
  phone: string;
  value: string;
  status: string;
  statusValues: string[];
  valueInCents: boolean;
};

export type InboundWebhook = {
  id: string;
  name: string;
  pipelineId: string;
  /** Etapa para onde a oportunidade vai a cada envio aceito (uma etapa de ganho marca a venda). */
  stageId: string;
  token?: string;
  secret?: string;
  requireSignature: boolean;
  mapping: InboundMapping;
  active: boolean;
  received: number;
  lastReceivedAt?: string;
  updatedAt?: string;
  /** Caminho público (POST) que a ferramenta de fora chama. */
  path?: string;
};

export type InboundInput = Pick<InboundWebhook, 'name' | 'pipelineId' | 'stageId' | 'requireSignature' | 'mapping' | 'active'>;

export type InboundResult = { status: 'OK' | 'IGNORED' | 'FAILED'; note: string; opportunityId?: string; created?: boolean };

export type InboundEvent = { id: string; receivedAt: string; status: InboundResult['status']; note: string; email?: string; opportunityId?: string; payload?: string };

export const EMPTY_MAPPING: InboundMapping = { email: '', name: '', phone: '', value: '', status: '', statusValues: [], valueInCents: false };

export const listInbound = () => call<InboundWebhook[]>('/api/webhooks/inbound');
export const createInbound = (input: InboundInput) => call<InboundWebhook>('/api/webhooks/inbound', { method: 'POST', json: input });
export const updateInbound = (id: string, input: InboundInput) => call<InboundWebhook>(`/api/webhooks/inbound/${encodeURIComponent(id)}`, { method: 'PUT', json: input });
export const deleteInbound = (id: string) => call<void>(`/api/webhooks/inbound/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const rotateInbound = (id: string) => call<InboundWebhook>(`/api/webhooks/inbound/${encodeURIComponent(id)}/rotate`, { method: 'POST' });
export const listInboundEvents = (id: string) => call<InboundEvent[]>(`/api/webhooks/inbound/${encodeURIComponent(id)}/events`);
/** Sem corpo: a API usa um exemplo de compra no formato do mapeamento do webhook. */
export const testInbound = (id: string, body?: unknown) =>
  call<{ result: InboundResult; body: unknown }>(`/api/webhooks/inbound/${encodeURIComponent(id)}/test`, body === undefined ? { method: 'POST' } : { method: 'POST', json: body });

export const INBOUND_STATUS: Record<InboundResult['status'], { label: string; tone: 'success' | 'danger' | 'neutral' }> = {
  OK: { label: 'Processado', tone: 'success' },
  IGNORED: { label: 'Ignorado', tone: 'neutral' },
  FAILED: { label: 'Falhou', tone: 'danger' },
};

// ---- onde cada passo do funil roda ----
// A regra vive em stepExecution.ts (módulo sem dependências, para o `node --test` conseguir carregar);
// aqui fica só a reexportação, que é por onde as telas do funil consomem.
export { classifyStepExecution, type StepExecutionStatus, type StepLike } from './stepExecution.ts';

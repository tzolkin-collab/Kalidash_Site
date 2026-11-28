import { useEffect } from 'react';
import { API_URL } from './api';
import { createStore, useStore } from './store';

// HubSpot como motor das automações de e-mail e da newsletter (apps/api/hubspot.go). O Kalidash manda cada lead,
// inscrição e mudança de etapa para o contato no HubSpot; os fluxos de e-mail são montados lá.

export type HubspotProp = { name: string; label: string; type: 'string' | 'datetime'; trigger: string; event: string };
export type HubspotJobStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED';
export type HubspotJob = { id: string; event: string; email: string; status: HubspotJobStatus; attempts: number; lastError: string; createdAt: string; sentAt?: string | null };
export type HubspotStatus = {
  configured: boolean;
  properties: HubspotProp[];
  counts?: Record<HubspotJobStatus, number>;
  recent?: HubspotJob[];
  propertiesReady?: boolean;
  error?: string;
  portalId?: number;
  uiDomain?: string;
  newsletterSubscription?: boolean;
  sync?: { running: boolean; queued: number; finishedAt?: string | null; error?: string };
};

export type HubspotState =
  | { mode: 'loading' }
  | { mode: 'off'; error?: string } // API sem a rota ou fora do ar
  | { mode: 'api'; status: HubspotStatus };

export const hubspotStore = createStore<HubspotState>({ mode: 'loading' });

export const EVENT_PT: Record<string, string> = {
  'lead.criado': 'Lead criado',
  'newsletter.inscrito': 'Inscrição na newsletter',
  'oportunidade.ganha': 'Oportunidade ganha',
  'etapa.mudou': 'Mudou de etapa',
};

export async function loadHubspot(): Promise<void> {
  try {
    const res = await fetch(`${API_URL}/api/hubspot/status`);
    if (!res.ok) {
      hubspotStore.set({ mode: 'off', error: res.status === 404 ? undefined : res.status === 403 ? 'Sem permissão para ver a integração.' : `A API respondeu ${res.status}.` });
      return;
    }
    hubspotStore.set({ mode: 'api', status: (await res.json()) as HubspotStatus });
  } catch {
    hubspotStore.set({ mode: 'off', error: 'Sem conexão com a API.' });
  }
}

/** O estado da integração, carregando na primeira tela que o usa. */
export function useHubspot() {
  const [state] = useStore(hubspotStore);
  useEffect(() => {
    if (state.mode === 'loading') void loadHubspot();
  }, [state.mode]);
  return state;
}

/** true quando o HubSpot está conectado: os e-mails automáticos e a newsletter saem por lá. */
export function useHubspotOn(): boolean {
  const s = useHubspot();
  return s.mode === 'api' && s.status.configured;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof out.error === 'string' ? out.error : res.status === 403 ? 'Você não tem permissão para isso (gerenciar automações).' : `A API respondeu ${res.status}.`);
  return out as T;
}

export async function syncHubspot(): Promise<number> {
  const out = await post<{ queued: number }>('/api/hubspot/sync');
  await loadHubspot();
  return out.queued;
}

export async function retryHubspot(id?: string): Promise<number> {
  const out = await post<{ requeued: number }>('/api/hubspot/retry', id ? { id } : undefined);
  await loadHubspot();
  return out.requeued;
}

/** Links para o HubSpot (fluxos, e-mails de marketing, contatos com a propriedade). */
export function hubspotLinks(s: HubspotStatus) {
  if (!s.portalId) return null;
  const base = `https://${s.uiDomain || 'app.hubspot.com'}`;
  return {
    workflows: `${base}/workflows/${s.portalId}`,
    emails: `${base}/email/${s.portalId}/manage/state/all`,
    subscriptions: `${base}/settings/${s.portalId}/marketing/email/subscriptions`,
    contacts: `${base}/contacts/${s.portalId}/objects/0-1/views/all/list`,
  };
}

// ---- e-mails do HubSpot para escolher como modelo de um fluxo (GET /api/hubspot/emails) ----

export type HubspotEmail = { id: string; name: string; subject: string; state: string; type: string; published: boolean };
export type HubspotEmailsState = { status: 'idle' | 'loading' | 'ok' | 'error'; emails: HubspotEmail[]; error?: string };

export const HUBSPOT_PREFIX = 'hs:';
export const hubspotEmailsStore = createStore<HubspotEmailsState>({ status: 'idle', emails: [] });

export async function loadHubspotEmails(): Promise<void> {
  hubspotEmailsStore.set((s) => ({ ...s, status: 'loading', error: undefined }));
  try {
    const res = await fetch(`${API_URL}/api/hubspot/emails`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `A API respondeu ${res.status}.`);
    hubspotEmailsStore.set({ status: 'ok', emails: body as HubspotEmail[] });
  } catch (e) {
    hubspotEmailsStore.set((s) => ({ ...s, status: 'error', error: (e as Error).message }));
  }
}

/** Os e-mails do HubSpot, carregados uma vez quando o HubSpot está conectado. */
export function useHubspotEmails(enabled: boolean) {
  const [state] = useStore(hubspotEmailsStore);
  useEffect(() => {
    if (enabled && state.status === 'idle') void loadHubspotEmails();
  }, [enabled, state.status]);
  return state;
}

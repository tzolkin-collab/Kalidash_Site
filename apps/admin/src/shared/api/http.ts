// Cliente HTTP único do admin para a API em Go. Toda chamada passa por aqui: a URL base, o corpo em JSON e a
// leitura do erro ({"error": "..."}) ficam num lugar só. O cookie da sessão e a volta ao login no 401 são do
// fetch instalado em features/access/auth.ts (vale para tudo que começa com API_URL).
import { apiBase } from '../lib/adminHost';

/** URL da API em Go. Sobrescreva com VITE_API_URL (ex.: no .env.local) fora do ambiente local. */
export const API_URL: string = apiBase(globalThis.location?.hostname, import.meta.env.VITE_API_URL);

export type ApiInit = Omit<RequestInit, 'body'> & {
  /** Corpo que vira JSON (com Content-Type: application/json). */
  json?: unknown;
  /** Corpo cru (FormData, texto...). */
  body?: BodyInit | null;
  /** Limite de espera (leituras de plataforma: Meta, GA4). Sem ele, uma conexão presa deixa a tela carregando para sempre. */
  timeoutMs?: number;
  /** Mensagem quando o limite de espera passa (padrão: "A leitura passou de N segundos. Tente de novo."). */
  timeoutMessage?: string;
};

/** fetch na API: `path` começa com "/" (ex.: "/api/tags"). */
export function apiFetch(path: string, init: ApiInit = {}): Promise<Response> {
  const { json, headers, timeoutMs, timeoutMessage, ...rest } = init;
  const signal = timeoutMs ? AbortSignal.timeout(timeoutMs) : rest.signal;
  const call = json === undefined
    ? fetch(`${API_URL}${path}`, { ...rest, headers, signal })
    : fetch(`${API_URL}${path}`, {
      ...rest,
      signal,
      headers: { 'Content-Type': 'application/json', ...(headers as Record<string, string> | undefined) },
      body: JSON.stringify(json),
    });
  if (!timeoutMs) return call;
  return call.catch((e: unknown) => {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new Error(timeoutMessage ?? `A leitura passou de ${Math.round(timeoutMs / 1000)} segundos. Tente de novo.`);
    }
    throw new Error('A API não respondeu.');
  });
}

/** A mensagem de erro da API ({"error": "..."}), ou `fallback` (padrão "Erro <status>"). */
export async function errorOf(res: Response, fallback?: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  if (body && typeof body.error === 'string' && body.error) return body.error;
  return fallback ?? `Erro ${res.status}`;
}

/** Chama a API e devolve o JSON; resposta de erro vira Error com a mensagem da API. 204 devolve undefined. */
export async function request<T>(path: string, init: ApiInit = {}, fallback?: (res: Response) => string): Promise<T> {
  const res = await apiFetch(path, init);
  if (!res.ok) throw new Error(await errorOf(res, fallback?.(res)));
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Lê uma lista paginada da API inteira (páginas de `pageSize`, total no cabeçalho X-Total-Count). `query` vai junto
 * em toda página ("archived=1"). Antes cada tela (CRM, Tempo real) tinha o próprio laço.
 */
export async function fetchAllPages<T>(path: string, { query = '', pageSize = 500 }: { query?: string; pageSize?: number } = {}): Promise<T[]> {
  const out: T[] = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let offset = 0; ; offset += pageSize) {
    const res = await apiFetch(`${path}${sep}${query ? `${query}&` : ''}limit=${pageSize}&offset=${offset}`);
    if (!res.ok) throw new ApiError(await errorOf(res), res.status);
    const page = (await res.json()) as T[];
    out.push(...page);
    const total = Number(res.headers.get('X-Total-Count') ?? out.length);
    if (page.length === 0 || out.length >= total) return out;
  }
}

/** Como request, mas devolve a mensagem de erro em vez de lançar (null = deu certo). Sem conexão: "A API não respondeu.". */
export async function attempt(path: string, init: ApiInit = {}): Promise<string | null> {
  try {
    const res = await apiFetch(path, init);
    return res.ok ? null : await errorOf(res);
  } catch {
    return 'A API não respondeu.';
  }
}

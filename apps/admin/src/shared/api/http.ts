// Cliente HTTP único do admin para a API em Go. Toda chamada passa por aqui: a URL base, o corpo em JSON e a
// leitura do erro ({"error": "..."}) ficam num lugar só. O cookie da sessão e a volta ao login no 401 são do
// fetch instalado em features/access/auth.ts (vale para tudo que começa com API_URL).

/** URL da API em Go. Sobrescreva com VITE_API_URL (ex.: no .env.local) fora do ambiente local. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';

export type ApiInit = Omit<RequestInit, 'body'> & {
  /** Corpo que vira JSON (com Content-Type: application/json). */
  json?: unknown;
  /** Corpo cru (FormData, texto...). */
  body?: BodyInit | null;
};

/** fetch na API: `path` começa com "/" (ex.: "/api/tags"). */
export function apiFetch(path: string, init: ApiInit = {}): Promise<Response> {
  const { json, headers, ...rest } = init;
  if (json === undefined) return fetch(`${API_URL}${path}`, { ...rest, headers });
  return fetch(`${API_URL}${path}`, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...(headers as Record<string, string> | undefined) },
    body: JSON.stringify(json),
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

/** Como request, mas devolve a mensagem de erro em vez de lançar (null = deu certo). Sem conexão: "A API não respondeu.". */
export async function attempt(path: string, init: ApiInit = {}): Promise<string | null> {
  try {
    const res = await apiFetch(path, init);
    return res.ok ? null : await errorOf(res);
  } catch {
    return 'A API não respondeu.';
  }
}

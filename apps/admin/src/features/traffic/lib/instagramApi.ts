import { API_URL } from '../../../shared/api/http';
import type { IgComment, IgReport } from './instagram';

// Leitura do Instagram pela API (GET /api/analytics/instagram). Separado de instagram.ts para os testes em Node.

async function getJSON<T>(path: string, timeoutMs: number): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { credentials: 'include', signal: AbortSignal.timeout(timeoutMs) }).catch((e: unknown) => {
    throw new Error(e instanceof DOMException && e.name === 'TimeoutError' ? 'A leitura demorou demais. Tente de novo.' : 'A API não respondeu.');
  });
  if (!res.ok) {
    let msg = `erro ${res.status}`;
    try { msg = (await res.json())?.error || msg; } catch { /* sem corpo */ }
    throw new Error(msg);
  }
  return res.json();
}

const query = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return q ? `?${q}` : '';
};

/** `account` vazio = a conta padrão da API (META_INSTAGRAM_USER_ID ou a primeira que o token alcança). `period` é o
 *  período do resumo da conta (datas AAAA-MM-DD, `to` entra; sem ele, 28 dias). A API devolve também o anterior. */
export const loadInstagram = (account = '', fresh = false, period?: { from: string; to: string }) =>
  getJSON<IgReport>(`/api/analytics/instagram${query({ account, fresh: fresh ? '1' : undefined, from: period?.from, to: period?.to })}`, 75_000);

export const loadInstagramComments = (mediaId: string, account = '') =>
  getJSON<{ comments: IgComment[] }>(`/api/analytics/instagram/comments${query({ media: mediaId, account })}`, 25_000).then((r) => r.comments);

// Conta escolhida na tela, lembrada neste navegador (Orgânico > Instagram e Geral). Vazia = a padrão da API.
const ACCOUNT_KEY = 'kalidash.instagram.account';
export const savedIgAccount = (): string => { try { return localStorage.getItem(ACCOUNT_KEY) ?? ''; } catch { return ''; } };
export const saveIgAccount = (id: string): void => { try { localStorage.setItem(ACCOUNT_KEY, id); } catch { /* navegador sem armazenamento */ } };

import { request } from '../../../shared/api/http';
import type { IgComment, IgOverview, IgReport } from './instagram';

// Leitura do Instagram pela API (GET /api/analytics/instagram), pelo cliente único (shared/api/http.ts). Separado de
// instagram.ts para os testes em Node.

const getJSON = <T,>(path: string, timeoutMs: number) => request<T>(path, { timeoutMs });

const query = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return q ? `?${q}` : '';
};

/** `account` vazio = a conta padrão da API (META_INSTAGRAM_USER_ID ou a primeira que o token alcança). `period` é o
 *  período do resumo da conta (datas AAAA-MM-DD, `to` entra; sem ele, 28 dias). A API devolve também o anterior. */
export const loadInstagram = (account = '', fresh = false, period?: { from: string; to: string }) =>
  getJSON<IgReport>(`/api/analytics/instagram${query({ account, fresh: fresh ? '1' : undefined, from: period?.from, to: period?.to })}`, 75_000);

/** Visão geral: perfil e resumo de cada conta que o token alcança, sem os posts. `period` como em loadInstagram. */
export const loadInstagramOverview = (fresh = false, period?: { from: string; to: string }) =>
  getJSON<IgOverview>(`/api/analytics/instagram/overview${query({ fresh: fresh ? '1' : undefined, from: period?.from, to: period?.to })}`, 95_000);

export const loadInstagramComments = (mediaId: string, account = '') =>
  getJSON<{ comments: IgComment[] }>(`/api/analytics/instagram/comments${query({ media: mediaId, account })}`, 25_000).then((r) => r.comments);

// Conta escolhida na tela, lembrada neste navegador (Orgânico > Instagram e Geral). Vazia = a padrão da API.
const ACCOUNT_KEY = 'kalidash.instagram.account';
export const savedIgAccount = (): string => { try { return localStorage.getItem(ACCOUNT_KEY) ?? ''; } catch { return ''; } };
export const saveIgAccount = (id: string): void => { try { localStorage.setItem(ACCOUNT_KEY, id); } catch { /* navegador sem armazenamento */ } };

// O que Orgânico > Instagram abre: a visão geral de todos os perfis ou um perfil (o de savedIgAccount). Fica numa
// chave própria para a conta lembrada continuar sendo um perfil de verdade (a Geral usa).
const VIEW_KEY = 'kalidash.instagram.view';
export type IgView = 'todos' | 'perfil' | '';
export const savedIgView = (): IgView => { try { const v = localStorage.getItem(VIEW_KEY); return v === 'todos' || v === 'perfil' ? v : ''; } catch { return ''; } };
export const saveIgView = (v: Exclude<IgView, ''>): void => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* navegador sem armazenamento */ } };

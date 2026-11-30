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

export const loadInstagram = (fresh = false) => getJSON<IgReport>(`/api/analytics/instagram${fresh ? '?fresh=1' : ''}`, 75_000);

export const loadInstagramComments = (mediaId: string) =>
  getJSON<{ comments: IgComment[] }>(`/api/analytics/instagram/comments?media=${encodeURIComponent(mediaId)}`, 25_000).then((r) => r.comments);

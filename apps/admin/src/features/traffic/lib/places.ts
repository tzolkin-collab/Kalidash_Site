import { useCallback, useEffect, useMemo, useState } from 'react';
import { API_URL } from '../../../shared/api/http.ts';
import { CHANNELS } from './campaignLinks.ts';
import type { ChannelPreset } from './campaignLinks.ts';
import { mergeChannels } from './placeRules.ts';
import type { OrganicPlace } from './placeRules.ts';

// Lugares cadastrados pela equipe (GET/POST /api/blog/places). Regras em placeRules.ts.

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${API_URL}${path}`, { credentials: 'include', ...init, headers: init?.body ? { 'Content-Type': 'application/json' } : undefined });
  if (!res.ok) {
    let msg = `erro ${res.status}`;
    try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch { /* sem corpo */ }
    throw new Error(msg);
  }
  return res;
}

export const listPlaces = async (): Promise<OrganicPlace[]> => (await request('/api/blog/places')).json();
export const createPlace = async (input: Omit<OrganicPlace, 'id'>): Promise<OrganicPlace> =>
  (await request('/api/blog/places', { method: 'POST', body: JSON.stringify(input) })).json();

/** Lugares fixos + os da equipe. Se a lista da API falhar, ficam só os fixos. `add` inclui um recém-cadastrado. */
export function useChannels(): { channels: ChannelPreset[]; add: (p: OrganicPlace) => void } {
  const [places, setPlaces] = useState<OrganicPlace[]>([]);
  useEffect(() => {
    let live = true;
    listPlaces().then((p) => { if (live) setPlaces(p); }).catch(() => { /* só os fixos */ });
    return () => { live = false; };
  }, []);
  const add = useCallback((p: OrganicPlace) => setPlaces((cur) => [...cur.filter((x) => x.id !== p.id), p]), []);
  const channels = useMemo(() => mergeChannels(CHANNELS, places), [places]);
  return { channels, add };
}

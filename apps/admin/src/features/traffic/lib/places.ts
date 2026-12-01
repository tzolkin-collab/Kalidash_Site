import { useCallback, useEffect, useMemo, useState } from 'react';
import { request } from '../../../shared/api/http.ts';
import { CHANNELS, mergeChannels } from './placeRules.ts';
import type { ChannelPreset, OrganicPlace } from './placeRules.ts';

// Lugares cadastrados pela equipe (GET/POST /api/blog/places). Regras em placeRules.ts.

export const listPlaces = (): Promise<OrganicPlace[]> => request<OrganicPlace[]>('/api/blog/places');
export const createPlace = (input: Omit<OrganicPlace, 'id'>): Promise<OrganicPlace> => request<OrganicPlace>('/api/blog/places', { method: 'POST', json: input });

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

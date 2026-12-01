import { request } from '../../../shared/api/http.ts';
import type { CreativeFormat } from './creativeRules.ts';

// Criativos orgânicos (apps/api/creatives.go). O ID do criativo é o fim do utm_content dos links dele
// ("stories_cr7k2m9q"), e é por aí que os links voltam para a peça; cliques e leads de cada link vêm contados da API
// (campaign_link_leads.go). Regras puras em creativeRules.ts.

export type Creative = {
  id: string;
  title: string;
  caption: string;
  format: CreativeFormat;
  campaign: string;
  destination: string;
  mediaUrl: string;
  postUrls: string[];
  createdBy: string;
  createdAt?: string;
};

export type CreativeInput = Pick<Creative, 'title' | 'caption' | 'format' | 'campaign' | 'destination' | 'mediaUrl' | 'postUrls'>;

export { FORMATS, belongsTo, captionWithLink, formatLabel, placementTip } from './creativeRules.ts';
export type { CreativeFormat } from './creativeRules.ts';

export const listCreatives = (): Promise<Creative[]> => request<Creative[]>('/api/blog/creatives');
export const createCreative = (input: CreativeInput): Promise<Creative> => request<Creative>('/api/blog/creatives', { method: 'POST', json: input });
export const savePostUrls = async (id: string, postUrls: string[]): Promise<void> => { await request(`/api/blog/creatives/${encodeURIComponent(id)}`, { method: 'PATCH', json: { postUrls } }); };
export const archiveCreative = async (id: string): Promise<void> => { await request(`/api/blog/creatives/${encodeURIComponent(id)}`, { method: 'DELETE' }); };

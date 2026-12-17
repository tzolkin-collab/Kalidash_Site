// Destinos externos de um link de divulgação: os projetos conectados (LP de evento, outro site com o connect.js).
// Tudo que é página do site já é rastreado pelo próprio site; o que falta é o link para fora, que a API aceita só
// quando o domínio é de um projeto conectado (apps/api/campaign_links.go, normalizeDestination). Regras puras, sem o
// cliente HTTP (tests/linkDestinations.test.ts).

import { normalizeUTM } from '../../../shared/lib/utm.ts';

export type ProjectLike = { id: string; name: string; url: string; pipelineId?: string | null };
/** noFunnel: a fonte do projeto está desconectada do funil; o clique conta, mas o lead da LP é recusado. */
export type ProjectDestination = { id: string; name: string; value: string; host: string; campaign: string; noFunnel: boolean };

/** Endereço do projeto como a API vai gravar: com esquema, domínio em minúsculas e sem UTMs antigas. '' se inválido. */
export function projectDestination(raw: string): string {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    for (const k of [...u.searchParams.keys()]) if (k.toLowerCase().startsWith('utm_')) u.searchParams.delete(k);
    u.searchParams.sort(); // a API grava a query em ordem alfabética: assim o aviso de link repetido compara igual
    return u.toString();
  } catch {
    return '';
  }
}

/** Os projetos conectados que viram destino de link, na ordem em que vieram (sem os de endereço inválido). */
export function projectDestinations(projects: ProjectLike[]): ProjectDestination[] {
  const seen = new Set<string>();
  const out: ProjectDestination[] = [];
  for (const p of projects) {
    const value = projectDestination(p.url);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push({ id: p.id, name: p.name, value, host: new URL(value).host, campaign: normalizeUTM(p.name), noFunnel: p.pipelineId === null });
  }
  return out;
}

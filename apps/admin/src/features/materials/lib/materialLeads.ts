import type { Lead } from '../../../shared/domain.ts';

const normCode = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '').trim();

const normSlug = (s: string) => s.trim().toLowerCase().replace(/^\/+|\/+$/g, '');

/** Extrai o slug do material de um lead (gravado em customData.materialSlug / formSource / sourceName). */
export function leadMaterialSlug(lead: Pick<Lead, 'sourceName' | 'customData'>): string | null {
  const custom = lead.customData;
  if (custom && typeof custom.materialSlug === 'string' && custom.materialSlug.trim()) {
    return normSlug(custom.materialSlug);
  }
  const formSource = custom && typeof custom.formSource === 'string' ? custom.formSource.trim() : '';
  const fromForm = formSource.match(/^site-material-([a-z0-9-]+)$/i) ?? formSource.match(/^material-([a-z0-9-]+)$/i);
  if (fromForm?.[1]) return normSlug(fromForm[1]);

  const src = (lead.sourceName ?? '').trim();
  const fromSrc = src.match(/(?:site-)?material-([a-z0-9-]+)/i);
  if (fromSrc?.[1]) return normSlug(fromSrc[1]);
  return null;
}

/** Extrai o código de rastreio (?codigo=agente7) de um lead de material. */
export function leadMaterialCode(lead: Pick<Lead, 'tags' | 'customData'>): string | null {
  const custom = lead.customData;
  if (custom && typeof custom.materialCode === 'string' && custom.materialCode.trim()) {
    return normCode(custom.materialCode);
  }
  for (const tag of lead.tags ?? []) {
    const m = tag.trim().match(/^c[oó]digo\s+(.+)$/i);
    if (m?.[1]) return normCode(m[1]);
  }
  return null;
}

/** Leads ativos/não arquivados que solicitaram um material específico, do mais recente para o mais antigo. */
export function leadsForMaterial(leads: Lead[], materialSlug: string): Lead[] {
  const wanted = normSlug(materialSlug);
  if (!wanted) return [];
  return leads
    .filter((l) => !l.archivedAt && leadMaterialSlug(l) === wanted)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export type MaterialCodeBucket = { code: string; count: number; configured: boolean };

/** Contagem de leads por código dentro de um material (mantendo os códigos configurados na frente). */
export function countsByMaterialCode(
  materialLeads: Lead[],
  configuredCodes: string[] = [],
): { codes: MaterialCodeBucket[]; withoutCode: number } {
  const counts = new Map<string, number>();
  let withoutCode = 0;
  for (const l of materialLeads) {
    const c = leadMaterialCode(l);
    if (!c) {
      withoutCode += 1;
    } else {
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }
  const seen = new Set<string>();
  const codes: MaterialCodeBucket[] = [];
  for (const raw of configuredCodes) {
    const c = normCode(raw);
    if (!c || seen.has(c)) continue;
    seen.add(c);
    codes.push({ code: c, count: counts.get(c) ?? 0, configured: true });
  }
  for (const [c, count] of counts.entries()) {
    if (seen.has(c)) continue;
    codes.push({ code: c, count, configured: false });
  }
  return { codes, withoutCode };
}

/** Lista única de e-mails para copiar em um clique (ex.: campanha específica daquele material/código). */
export function formatEmailsList(leads: Pick<Lead, 'email'>[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of leads) {
    const e = (l.email ?? '').trim();
    if (!e) continue;
    const key = e.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out.join(', ');
}

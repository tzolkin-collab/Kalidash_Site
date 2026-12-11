export type AttributionRow = { key: string; label: string; value: string };

const ATTR_FIELDS: readonly { key: string; label: string }[] = [
  { key: 'utm_campaign', label: 'Campanha' },
  { key: 'utm_source', label: 'Origem (UTM)' },
  { key: 'utm_medium', label: 'Mídia' },
  { key: 'utm_content', label: 'Conteúdo' },
  { key: 'utm_term', label: 'Termo' },
  { key: 'landing_page', label: 'Página de entrada' },
  { key: 'referrer', label: 'Referência' },
  { key: 'device', label: 'Dispositivo' },
  { key: 'interest', label: 'Interesse' },
];

/** Extrai UTMs e contexto de campanha legíveis de customData.attribution (ignora cookies/match internos). */
export function extractAttributionRows(customData: Record<string, unknown> | undefined): AttributionRow[] {
  const raw = customData?.attribution;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const attr = raw as Record<string, unknown>;
  const out: AttributionRow[] = [];
  for (const f of ATTR_FIELDS) {
    const v = attr[f.key];
    if (typeof v === 'string' && v.trim()) {
      out.push({ key: f.key, label: f.label, value: v.trim() });
    }
  }
  return out;
}

/** Extrai material/código associado quando a oportunidade veio de um material rico. */
export function extractMaterialOrigin(customData: Record<string, unknown> | undefined): { slug?: string; code?: string } | null {
  if (!customData) return null;
  const slug = typeof customData.materialSlug === 'string' && customData.materialSlug.trim() ? customData.materialSlug.trim() : undefined;
  const code = typeof customData.materialCode === 'string' && customData.materialCode.trim() ? customData.materialCode.trim() : undefined;
  if (!slug && !code) return null;
  return { slug, code };
}

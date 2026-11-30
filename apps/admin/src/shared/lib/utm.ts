// Convenção de UTMs (docs/tracking.md), a mesma da API (apps/api/internal/platform/text: Fold, NormalizeUTM e
// CampaignKey). tests/utm.test.ts confere as duas pelos mesmos casos (testdata/utm_vectors.json). Antes o admin tinha
// três regras: a dos links (que tirava acento e a API não), a do investimento (cópia da dos links) e a do Tráfego >
// Pago (que apagava todo separador, "black_friday" = "blackfriday").

// Mesma tabela do slugReplacer da API: tira acento e troca letras sem decomposição (ß, æ, ł...).
const FOLD: Record<string, string> = {};
for (const [from, to] of [
  ['áàãâäåāăą', 'a'], ['éèêëēĕėęě', 'e'], ['íìîïĩīĭį', 'i'], ['óòõôöøōŏő', 'o'], ['úùûüũūŭůűų', 'u'],
  ['çćčĉċ', 'c'], ['ñńňņ', 'n'], ['ýÿŷ', 'y'], ['śšşŝș', 's'], ['źžż', 'z'], ['ğĝġģ', 'g'],
  ['řŕ', 'r'], ['ťţț', 't'], ['ď', 'd'], ['ľĺ', 'l'], ['ķ', 'k'], ['ĵ', 'j'], ['ĥ', 'h'],
  ['łı', 'l'], ['đð', 'd'],
] as const) for (const ch of from) FOLD[ch] = to;
Object.assign(FOLD, { ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th', ı: 'i' });

/** Minúsculas e sem acento ("Promoção" → "promocao"). */
export function fold(s: string): string {
  let out = '';
  for (const ch of s.toLowerCase()) out += FOLD[ch] ?? ch;
  return out;
}

// O \s do Go (RE2) é só ASCII; aqui a mesma classe, para as duas pontas darem o mesmo resultado.
const SEPARATORS = /[\t\n\f\r +]+/g;
const INVALID = /[^a-z0-9_-]+/g;

/** Valor de UTM como é gravado: "Guia de IA" → "guia_de_ia"; "Promoção!" → "promocao". */
export function normalizeUTM(v: string): string {
  return fold(v.trim()).replace(SEPARATORS, '_').replace(INVALID, '');
}

/**
 * Identidade de uma campanha para comparar nomes de lugares diferentes (a campanha na Meta ou no Google com o
 * utm_campaign dos leads): "Black-Friday", "black friday" e "black_friday" → "black_friday".
 */
export function campaignKey(v: string): string {
  return normalizeUTM(v).replace(/[_-]+/g, '_').replace(/^_+|_+$/g, '');
}

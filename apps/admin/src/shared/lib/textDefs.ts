// Textos editáveis do site que a API descreve sozinha (apps/api/internal/platform/textconf): cada um tem chave, rótulo,
// grupo, tipo, limite e padrão. O admin monta a tela a partir da lista (TextDefsEditor), então um texto novo na API
// aparece aqui sem mudar o admin.

export type TextKind = 'text' | 'long' | 'bool' | 'int' | 'href';

export type TextDef = {
  key: string;
  label: string;
  hint?: string;
  group?: string;
  kind: TextKind;
  max?: number;
  min?: number;
  default: string | number | boolean;
};

export type TextValues = Record<string, string | number | boolean>;

/** Só o que difere do padrão: o resto segue o padrão do código (se o padrão mudar, muda aqui também). */
export function changedFrom(values: TextValues, defaults: TextValues): TextValues {
  const out: TextValues = {};
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === 'string' && v.trim() === '') continue;
    if (String(v) !== String(defaults[k])) out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

/** Grupos na ordem em que aparecem na lista. */
export function groupDefs(defs: TextDef[]): { group: string; defs: TextDef[] }[] {
  const out: { group: string; defs: TextDef[] }[] = [];
  for (const d of defs) {
    const g = d.group ?? '';
    const last = out.find((x) => x.group === g);
    if (last) last.defs.push(d);
    else out.push({ group: g, defs: [d] });
  }
  return out;
}

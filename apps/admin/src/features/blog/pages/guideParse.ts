/* Contas das peças dos guias que não dependem do navegador nem do React: ficam aqui para ter teste
 * (apps/admin/tests/guideParse.test.ts). Quem desenha os blocos é guideBlocks.tsx. */

/** HTML que o editor de blocos não mantém inteiro (calculadora, bloco de material, autor, negrito e link dentro das
 * peças). Um artigo sem bodyJson cujo corpo casa aqui só é regravado se a pessoa mexer no texto (keepBody, em Blog.tsx
 * e Materials.tsx). Os `\b` são limite de palavra: sem eles a proteção nunca liga. */
export const RICH_HTML_RE = /<(section|nav|dl|form|input|select|label)\b|class=["'][^"']*\b(answer|warn|formula|cards|steps|checklist|check-result|prompt|calc|gate|error-card|compare|faq|table-scroll|toc)\b/i;

// Mesma conta do site (apps/site/src/app/blog/ArticleToc.tsx), que põe estes ids nos títulos ao abrir a página.
export const slugify = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'secao';

type Inline = { type?: string; text?: string; content?: unknown };
const inlineText = (content: unknown): string =>
  Array.isArray(content) ? (content as Inline[]).map((c) => (typeof c.text === 'string' ? c.text : inlineText(c.content))).join('') : '';

export type DocBlock = { type: string; props: Record<string, unknown>; content?: unknown };
/** Os títulos grandes (nível 2) do texto, na ordem, com o id que o site dá a cada um. */
export function tocEntries(doc: DocBlock[]): { id: string; text: string }[] {
  const used = new Set<string>();
  const out: { id: string; text: string }[] = [];
  for (const b of doc) {
    if (b.type !== 'heading') continue;
    const text = inlineText(b.content).trim();
    if (!text) continue;
    // o site numera os ids repetidos contando também os subtítulos (nível 3)
    const base = slugify(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    if (Number(b.props.level) === 2) out.push({ id, text });
  }
  return out;
}

/** Um ponto de alerta a partir do texto da linha e do trecho em negrito. O negrito só vira título se abrir a linha
 * (um emoji antes dele entra no título); negrito no meio da frase fica como texto, para nada mudar de lugar. */
export function splitLead(all: string, bold: string): { title: string; text: string } {
  const at = bold ? all.indexOf(bold) : -1;
  const before = at > 0 ? all.slice(0, at).trim() : '';
  if (at < 0 || /[\p{L}\p{N}]/u.test(before)) return { title: '', text: all };
  return { title: `${before} ${bold}`.trim(), text: all.slice(at + bold.length).trim() };
}

/** As partes de um erro numerado: a primeira é como aparece, a marcada (`fixAt`) ou, sem marca, a última é como
 * evitar, e o que fica no meio é o custo. Nada do original fica de fora. */
export function errorPartsFrom(labels: string[], texts: string[], marked: number) {
  const fixAt = marked >= 0 ? marked : texts.length > 1 ? texts.length - 1 : -1;
  const mid = texts.map((_, i) => i).filter((i) => i > 0 && i !== fixAt);
  return {
    symptomLabel: labels[0] || 'Como aparece', symptom: texts[0] ?? '',
    costLabel: (mid.length ? labels[mid[0]] : '') || 'O que custa', cost: mid.map((i) => texts[i]).filter(Boolean).join('\n\n'),
    fixLabel: (fixAt >= 0 ? labels[fixAt] : '') || 'Como evitar', fix: fixAt >= 0 ? texts[fixAt] ?? '' : '',
  };
}

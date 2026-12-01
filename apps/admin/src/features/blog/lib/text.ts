// Texto dos editores do blog (01/12). Funções puras, testadas em tests/blog_text.test.ts.

/** Título e resumo do artigo são uma linha só: quebra de linha (Enter, texto colado) vira espaço. Não apara as pontas,
 *  para não comer o espaço que a pessoa acabou de digitar no fim. */
export function oneLine(s: string): string {
  return s.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** HTML do topo da Galeria principal (/blog): chamada, título (cada linha do campo vira uma linha no site) e
 *  descrição. O texto é escapado: "P&D" ou "<" no campo aparecem como digitados e não quebram a página. */
export function galleryHeroHtml(hero: { eyebrow: string; title: string; description: string }): string {
  const title = hero.title.trim().split('\n').map((line) => escapeHtml(line.trim())).join('<br>');
  return `<p>${escapeHtml(hero.eyebrow.trim())}</p><h1>${title}</h1><div>${escapeHtml(hero.description.trim())}</div>`;
}

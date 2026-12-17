/* Assinatura do autor no fim do artigo (pedido da Carol, 17/12: "uma fotinha do Iago, como se fosse a assinatura").
 *
 * O editor de blocos não tem bloco de autor: a pessoa monta a assinatura com uma foto e, logo abaixo, o nome em
 * negrito e a bio, e o editor grava as peças soltas. Um `div.author` escrito à mão também vira isso na primeira
 * gravação pelo editor. Aqui a sequência volta a ser um `div.author`, que article.module.css desenha com a foto
 * pequena e redonda ao lado do nome e da bio.
 *
 * Formas aceitas (conferidas no HTML que o editor exporta, blocksToHTMLLossy):
 *   - nome sozinho em negrito numa linha e a bio na linha seguinte, ou o nome em negrito abrindo a frase da bio
 *     ("**Iago Braz** é COO da Kalidash...");
 *   - linhas em branco entre as peças (o editor grava <p>￼</p>, que o sanitizeArticleHtml deixa como <p></p>);
 *   - foto com legenda (<figure> com <figcaption>): a legenda sai, a foto fica.
 *
 * Para não transformar uma imagem qualquer do artigo seguida de um negrito (o logo de um cliente num case, por
 * exemplo), a foto precisa ter como nome o mesmo nome do negrito ou, se não tiver, ser pequena (largura de até
 * 160 px no editor) e estar no fim do texto, sem título nem imagem depois. Corpo que já tem `div.author` fica como
 * está.
 * Roda no HTML já filtrado (site) ou no rascunho cru do editor (prévia do admin). */

const MAX_PHOTO_WIDTH = 160;
const EMPTY_LINES = String.raw`(?:\s*<p\b[^>]*>(?:\s|&nbsp;|<br\s*/?>|￼)*</p>)*\s*`;
const PHOTO = String.raw`(?:<figure\b[^>]*>\s*)?(<img\b[^>]*>)(?:\s*<figcaption\b[^>]*>[\s\S]*?</figcaption>)?(?:\s*</figure>)?`;
const PARAGRAPH = String.raw`<p\b[^>]*>((?:(?!</p>)[\s\S])*)</p>`;
const SIGNATURE = new RegExp(PHOTO + EMPTY_LINES + PARAGRAPH + `(?:${EMPTY_LINES}${PARAGRAPH})?`, "g");
const NAME_ONLY = /^\s*<strong>([^<]+)<\/strong>\s*$/;
const NAME_FIRST = /^\s*<strong>([^<]+)<\/strong>(?=[\s\S]*\S)/;

const plain = (s: string) => s.replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().toLowerCase();
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "";
const isEmpty = (inner: string) => !inner.replace(/\s|&nbsp;|<br\s*\/?>|￼/g, "");

function isPortrait(img: string, name: string, after: string): boolean {
  if (plain(attr(img, "alt")) === plain(name)) return true;
  const width = Number(attr(img, "width"));
  return width > 0 && width <= MAX_PHOTO_WIDTH && !/<(h[1-6]|img|figure)\b/i.test(after);
}

export function withAuthorSignature(html: string): string {
  if (!html || /class="[^"]*\bauthor\b/.test(html)) return html;
  return html.replace(SIGNATURE, (all: string, img: string, first: string, second: string | undefined, at: number) => {
    const after = html.slice(at + all.length);
    const nameOnly = first.match(NAME_ONLY);
    if (nameOnly && second !== undefined && !isEmpty(second) && isPortrait(img, nameOnly[1], after)) {
      return `<div class="author"><div>${img}<strong>${nameOnly[1].trim()}</strong><p>${second}</p></div></div>`;
    }
    const nameFirst = first.match(NAME_FIRST);
    if (nameFirst && isPortrait(img, nameFirst[1], after)) {
      // a bio vem na mesma frase do nome; um parágrafo que veio junto na busca volta como estava
      const rest = all.slice(all.indexOf(first) + first.length + "</p>".length);
      return `<div class="author"><div>${img}<p>${first}</p></div></div>${rest}`;
    }
    return all;
  });
}

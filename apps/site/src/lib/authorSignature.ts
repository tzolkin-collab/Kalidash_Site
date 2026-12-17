/* Assinatura do autor no fim do artigo (pedido da Carol, 17/12: "uma fotinha do Iago, como se fosse a assinatura").
 *
 * O editor de blocos não tem bloco de autor: a pessoa monta a assinatura com uma imagem (a foto, com o nome na
 * descrição), o nome em negrito numa linha e a bio na linha de baixo, e o editor grava as três soltas. Um bloco
 * `div.author` escrito à mão vira isso mesmo na primeira gravação pelo editor. Aqui a sequência volta a ser um
 * `div.author`, que article.module.css desenha com a foto pequena e redonda ao lado do nome e da bio.
 *
 * Só junta quando a descrição da foto é igual ao nome em negrito: uma imagem qualquer do artigo seguida de um
 * negrito não vira assinatura. Corpo que já tem `div.author` fica como está. Roda depois do sanitizeArticleHtml,
 * com o HTML já normalizado (aspas duplas, entidades escapadas igual na descrição e no texto). */

const PHOTO = String.raw`(?:<figure\b[^>]*>\s*)?(<img\b[^>]*\balt="([^"]+)"[^>]*>)(?:\s*</figure>)?`;
const NAME = String.raw`\s*<p\b[^>]*>\s*<strong>\s*\2\s*</strong>\s*</p>`;
const BIO = String.raw`\s*<p\b[^>]*>((?:(?!</p>)[\s\S])*)</p>`;
const SIGNATURE = new RegExp(PHOTO + NAME + BIO, "g");

export function withAuthorSignature(html: string): string {
  if (!html || /class="[^"]*\bauthor\b/.test(html)) return html;
  return html.replace(SIGNATURE, (_all, img: string, name: string, bio: string) =>
    `<div class="author"><div>${img}<strong>${name}</strong><p>${bio}</p></div></div>`,
  );
}

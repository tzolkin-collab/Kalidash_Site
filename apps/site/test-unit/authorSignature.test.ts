import test from "node:test";
import assert from "node:assert/strict";
import { withAuthorSignature } from "../src/lib/authorSignature.ts";
import { sanitizeArticleHtml } from "../src/lib/sanitizeHtml.ts";

/* As entradas são o HTML que o editor do admin exporta (blocksToHTMLLossy do BlockNote, gerado no navegador em
 * 17/12) para cada jeito de montar a assinatura. No site ele passa antes pelo sanitizeArticleHtml. */

const site = (html: string) => withAuthorSignature(sanitizeArticleHtml(html));
const editorImg = (name: string, width?: number) =>
  `<img src="https://cdn.x/iago.jpg" alt="${name}"${width ? ` width="${width}"` : ""} data-name="${name}" data-url="https://cdn.x/iago.jpg"${width ? ` data-preview-width="${width}"` : ""}>`;
const sanitizedImg = (name: string, width?: number) => `<img src="https://cdn.x/iago.jpg" alt="${name}"${width ? ` width="${width}"` : ""} data-name="${name}" data-url="https://cdn.x/iago.jpg"${width ? ` data-preview-width="${width}"` : ""} />`;
const bio = "COO da Kalidash, professor e palestrante.";

test("foto com o nome, nome em negrito e bio viram a assinatura", () => {
  const out = site(`<p>Fim.</p>${editorImg("Iago Braz", 88)}<p><strong>Iago Braz</strong></p><p>${bio}</p><p><em>Aviso.</em></p>`);
  assert.equal(out, `<p>Fim.</p><div class="author"><div>${sanitizedImg("Iago Braz", 88)}<strong>Iago Braz</strong><p>${bio}</p></div></div><p><em>Aviso.</em></p>`);
});

test("foto trocada (nome do arquivo) e linhas em branco no meio: vale pelo tamanho da foto", () => {
  const out = site(`${editorImg("iago-2027.jpg", 96)}<p>\uFFFC</p><p><strong>Iago Braz</strong></p><p>\uFFFC</p><p>${bio}</p>`);
  assert.equal(out, `<div class="author"><div>${sanitizedImg("iago-2027.jpg", 96)}<strong>Iago Braz</strong><p>${bio}</p></div></div>`);
});

test("foto com legenda e o nome abrindo a frase da bio", () => {
  const html = `<figure data-name="foto" data-caption="Iago" data-preview-width="80"><img src="https://cdn.x/iago.jpg" alt="foto" width="80"><figcaption>Iago</figcaption></figure><p><strong>Iago Braz</strong> é COO da Kalidash.</p>`;
  assert.equal(site(html), `<div class="author"><div><img src="https://cdn.x/iago.jpg" alt="foto" width="80" /><p><strong>Iago Braz</strong> é COO da Kalidash.</p></div></div>`);
});

test("a prévia do admin, com o HTML cru do editor, sai igual", () => {
  const out = withAuthorSignature(`${editorImg("iago.jpg", 88)}<p>\uFFFC</p><p><strong>Iago Braz</strong></p><p>${bio}</p>`);
  assert.equal(out, `<div class="author"><div>${editorImg("iago.jpg", 88)}<strong>Iago Braz</strong><p>${bio}</p></div></div>`);
});

test("imagem grande com outro nome não vira assinatura", () => {
  const html = sanitizeArticleHtml(`${editorImg("grafico.png")}<p><strong>Resumo</strong></p><p>Texto.</p>`);
  assert.equal(withAuthorSignature(html), html);
});

test("logo pequeno no meio do artigo, com título depois, não vira assinatura", () => {
  const html = sanitizeArticleHtml(`${editorImg("logo-cliente.png", 120)}<p><strong>ArcelorMittal</strong></p><p>O desafio.</p><h2>Resultado</h2><p>x</p>`);
  assert.equal(withAuthorSignature(html), html);
});

test("nome sem bio, ou só a foto, ficam como estão", () => {
  for (const raw of [`${editorImg("Iago Braz", 88)}<p><strong>Iago Braz</strong></p>`, `${editorImg("Iago Braz", 88)}<p>\uFFFC</p>`]) {
    const html = sanitizeArticleHtml(raw);
    assert.equal(withAuthorSignature(html), html);
  }
});

test("corpo que já tem div.author fica como está", () => {
  const html = `<div class="author"><div>${sanitizedImg("Iago Braz", 76)}<strong>Iago Braz</strong><p>${bio}</p></div></div>`;
  assert.equal(withAuthorSignature(html), html);
});

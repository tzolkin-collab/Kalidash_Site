import test from "node:test";
import assert from "node:assert/strict";
import { closeDetails } from "../src/app/preview/closedDetails.ts";
import { sanitizeArticleHtml } from "../src/lib/sanitizeHtml.ts";

/* A pré-visualização do admin recebe o HTML cru do editor, que não passa pelo filtro do servidor. Como o editor de
 * blocos sempre exporta `<details open>`, sem isto a prévia mostrava as perguntas abertas e o site, fechadas. */

test("fecha o <details open> que o editor de blocos exporta", () => {
  assert.equal(
    closeDetails("<details open><summary>P</summary><p>R</p></details>"),
    "<details><summary>P</summary><p>R</p></details>",
  );
});

test("fecha também open=\"\" e open='true', com outros atributos no lugar", () => {
  assert.equal(closeDetails('<details open=""><summary>P</summary></details>'), "<details><summary>P</summary></details>");
  assert.equal(closeDetails("<details open='true'><summary>P</summary></details>"), "<details><summary>P</summary></details>");
  assert.equal(
    closeDetails('<details class="x" open data-k="1"><summary>P</summary></details>'),
    '<details class="x" data-k="1"><summary>P</summary></details>',
  );
});

test("não mexe no que já está fechado nem em texto que só parece um atributo", () => {
  assert.equal(closeDetails("<details><summary>P</summary></details>"), "<details><summary>P</summary></details>");
  assert.equal(closeDetails("<p>o quadro fica open até fechar</p>"), "<p>o quadro fica open até fechar</p>");
  assert.equal(
    closeDetails('<div class="faq"><details><summary>P</summary><p>open</p></details></div>'),
    '<div class="faq"><details><summary>P</summary><p>open</p></details></div>',
  );
});

test("prévia e site fecham os mesmos itens", () => {
  const html = '<div class="faq"><details open><summary>P</summary><p>R</p></details></div>';
  assert.equal(closeDetails(html), sanitizeArticleHtml(html));
});

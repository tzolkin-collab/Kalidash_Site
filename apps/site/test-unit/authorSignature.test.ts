import test from "node:test";
import assert from "node:assert/strict";
import { withAuthorSignature } from "../src/lib/authorSignature.ts";
import { sanitizeArticleHtml } from "../src/lib/sanitizeHtml.ts";

const img = '<img src="https://cdn.example/iago.jpg" alt="Iago Braz" width="88" />';
const bio = "COO da Kalidash, professor e palestrante.";

test("foto com o nome na descrição, nome em negrito e bio viram a assinatura", () => {
  const out = withAuthorSignature(sanitizeArticleHtml(`<p>Fim do texto.</p>${img}<p><strong>Iago Braz</strong></p><p>${bio}</p><p><em>Aviso.</em></p>`));
  assert.equal(
    out,
    `<p>Fim do texto.</p><div class="author"><div>${img}<strong>Iago Braz</strong><p>${bio}</p></div></div><p><em>Aviso.</em></p>`,
  );
});

test("a foto dentro de <figure>, como o editor grava com alinhamento, também entra", () => {
  const html = sanitizeArticleHtml(`<figure data-text-alignment="left">${img}</figure>\n<p><strong>Iago Braz</strong></p>\n<p>${bio}</p>`);
  assert.equal(withAuthorSignature(html), `<div class="author"><div>${img}<strong>Iago Braz</strong><p>${bio}</p></div></div>`);
});

test("imagem qualquer seguida de outro negrito não vira assinatura", () => {
  const html = sanitizeArticleHtml(`${img.replace("Iago Braz", "Gráfico do mês")}<p><strong>Resumo</strong></p><p>Texto.</p>`);
  assert.equal(withAuthorSignature(html), html);
});

test("corpo que já tem div.author fica como está", () => {
  const html = `<div class="author"><div>${img}<strong>Iago Braz</strong><p>${bio}</p></div></div>`;
  assert.equal(withAuthorSignature(html), html);
});

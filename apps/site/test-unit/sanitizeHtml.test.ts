import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeArticleHtml } from "../src/lib/sanitizeHtml.ts";

test("tira o marcador de parágrafo vazio que o editor exporta", () => {
  assert.equal(sanitizeArticleHtml("<p>\uFFFC</p><p>a\uFFFCb</p>"), "<p></p><p>ab</p>");
});

test("mantém as peças dos guias que o editor de blocos exporta", () => {
  const html =
    '<div class="answer" data-block="answer"><p>x</p></div>' +
    '<div class="warn" data-block="warn"><p><strong>t</strong> y</p></div>' +
    '<div class="error-card" data-block="error-card"><span class="num">1</span><h3>e</h3><dl><dt>a</dt><dd>b</dd><dt>c</dt><dd class="fix">d</dd></dl></div>' +
    '<ol class="steps" data-block="steps"><li><strong>p</strong><span>q</span></li></ol>' +
    '<nav class="toc" data-block="toc"><p class="toc-title">Neste guia</p><ol><li><a href="#a">A</a></li></ol></nav>';
  const out = sanitizeArticleHtml(html);
  for (const piece of ['class="answer"', 'class="warn"', 'class="error-card"', 'class="num"', 'class="fix"', 'class="steps"', 'class="toc"', 'href="#a"']) {
    assert.ok(out.includes(piece), piece);
  }
});

test("tira script e atributo de evento", () => {
  const out = sanitizeArticleHtml('<p onclick="x()">a</p><script>alert(1)</script>');
  assert.equal(out.includes("script"), false);
  assert.equal(out.includes("onclick"), false);
});

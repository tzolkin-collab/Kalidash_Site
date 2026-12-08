import { test } from "node:test";
import assert from "node:assert/strict";
import { ctaOf, originSearch, randomId, scrollMarks, sessionToUse, SESSION_IDLE_MS } from "../src/lib/sessionCore.ts";

const origin = "https://kalidash.com.br";

test("sessão continua até 30 minutos parada", () => {
  const now = 1_000_000_000;
  assert.equal(sessionToUse(null, now), "new");
  assert.equal(sessionToUse({ id: "s_abcdefgh12345678", at: now - 60_000 }, now), "keep");
  assert.equal(sessionToUse({ id: "s_abcdefgh12345678", at: now - SESSION_IDLE_MS - 1 }, now), "new");
  assert.equal(sessionToUse({ id: "curto", at: now }, now), "new");
  assert.equal(sessionToUse({ id: "s_abcdefgh12345678", at: now + 10 * 60_000 }, now), "new"); // relógio voltou
});

test("id aleatório no formato que a API aceita", () => {
  assert.match(randomId("s_"), /^s_[a-z0-9]{16}$/);
});

test("o que conta como CTA", () => {
  assert.deepEqual(ctaOf({ href: "/diagnostico", text: " Quero meu  diagnóstico ", origin }), { label: "Quero meu diagnóstico", href: "/diagnostico", kind: "diagnostico" });
  assert.equal(ctaOf({ href: "/#diagnostico", text: "Agendar", origin })?.kind, "diagnostico");
  assert.deepEqual(ctaOf({ href: "https://wa.me/5511999999999?text=oi", text: "", origin }), { label: "", href: "wa.me", kind: "whatsapp" });
  assert.deepEqual(ctaOf({ href: "https://wa.link/v9grih", text: "Conversar no WhatsApp", origin }), { label: "Conversar no WhatsApp", href: "wa.link", kind: "whatsapp" });
  // botão de compartilhar no WhatsApp não é CTA
  assert.equal(ctaOf({ href: "https://api.whatsapp.com/send?text=artigo", text: "WhatsApp", origin }), null);
  assert.equal(ctaOf({ href: "mailto:contato@kalidash.com.br", text: "E-mail", origin })?.href, "mailto");
  assert.equal(ctaOf({ href: "https://cdn.exemplo.com/guia.pdf?token=x", text: "Baixar", download: true, origin })?.href, "cdn.exemplo.com");
  assert.equal(ctaOf({ href: "/blog", text: "Blog", origin }), null);
  assert.equal(ctaOf({ href: "", text: "Ver planos", marked: "Planos do topo", origin })?.label, "Planos do topo");
  // a busca do link interno não vai junto
  assert.equal(ctaOf({ href: "/diagnostico?email=a@b.com", text: "x", origin })?.href, "/diagnostico");
});

test("marcos de rolagem contam uma vez", () => {
  const done = new Set([25]);
  assert.deepEqual(scrollMarks(80, done), [50, 75]);
  assert.deepEqual(scrollMarks(10, new Set()), []);
});

test("busca da sessão: só UTMs e ids de clique", () => {
  assert.equal(originSearch("?utm_source=meta&email=ana%40x.com&fbclid=abc&token=1"), "?utm_source=meta&fbclid=abc");
  assert.equal(originSearch("?interesse=ia&email=ana%40x.com"), "");
  assert.equal(originSearch(""), "");
});

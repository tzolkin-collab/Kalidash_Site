import { test } from "node:test";
import assert from "node:assert/strict";
import { hasInternalCookie, internalCookie, internalFlagFrom, trackingScope } from "../src/lib/trackingScope.ts";

test("endereço da Vercel fica fora do rastreio, mesmo com a marca da equipe", () => {
  assert.equal(trackingScope("kalidash-site-one.vercel.app", ""), "off");
  assert.equal(trackingScope("KALIDASH-SITE-X.VERCEL.APP", "kld_internal=1"), "off");
  assert.equal(trackingScope("vercel.app", ""), "off");
});

test("domínio do site: público, ou interno com a marca", () => {
  assert.equal(trackingScope("www.kalidash.com", ""), "public");
  assert.equal(trackingScope("kalidash.com", "_ga=GA1.1.1; kld_internal=1"), "internal");
  assert.equal(trackingScope("www.kalidash.com", "kld_internal=0"), "public");
  // Parecido não vale: só o nome exato com valor 1.
  assert.equal(trackingScope("www.kalidash.com", "xkld_internal=1"), "public");
  assert.equal(trackingScope("vercel.app.evil.com", ""), "public");
});

test("?interno na própria visita vale antes do cookie", () => {
  assert.equal(trackingScope("www.kalidash.com", "", "?interno=1"), "internal");
  assert.equal(trackingScope("www.kalidash.com", "kld_internal=1", "?interno=0"), "public");
  assert.equal(trackingScope("kalidash-site-one.vercel.app", "", "?interno=1"), "off");
});

test("?interno=1 marca, ?interno=0 desmarca, o resto não mexe", () => {
  assert.equal(internalFlagFrom("?interno=1"), true);
  assert.equal(internalFlagFrom("?utm_source=x&interno=0"), false);
  assert.equal(internalFlagFrom("?interno=sim"), null);
  assert.equal(internalFlagFrom(""), null);
});

test("cookie da marca: grava por um ano e apaga com Max-Age=0", () => {
  const on = internalCookie(true, true);
  assert.match(on, /^kld_internal=1; Max-Age=31536000; Path=\/; SameSite=Lax; Secure$/);
  assert.match(internalCookie(false, false), /^kld_internal=; Max-Age=0; Path=\/; SameSite=Lax$/);
  assert.equal(hasInternalCookie(on.split(";")[0]), true);
});

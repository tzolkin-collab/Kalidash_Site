import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { campaignForSlug, cookieValue, gaClientIdFrom, gaSessionIdFrom, nextLastTouch, normalizeUTM, shareUrl, type LastTouch } from "../src/lib/trackingCore.ts";

// Testes de unidade do rastreio do site (node --test). Ficam fora de tests/, que é do Playwright.

const vectors = JSON.parse(
  readFileSync(new URL("../../api/internal/platform/text/testdata/utm_vectors.json", import.meta.url), "utf8"),
) as { cases: { in: string; utm: string }[] };

test("UTM do site: mesmos casos da API e do admin", () => {
  assert.ok(vectors.cases.length > 0);
  for (const c of vectors.cases) assert.equal(normalizeUTM(c.in), c.utm, `utm de ${JSON.stringify(c.in)}`);
});

test("UTM do connect.js (ES5, servido pela API): mesmos casos", () => {
  const source = readFileSync(new URL("../../api/connect_script.js", import.meta.url), "utf8");
  const block = source.match(/\/\* utm:begin[\s\S]*?\/\* utm:end \*\//);
  assert.ok(block, "o connect.js precisa do trecho utm:begin … utm:end");
  const normalize = new Function(`${block[0]}\nreturn normalizeUTM;`)() as (v: string) => string;
  for (const c of vectors.cases) assert.equal(normalize(c.in), c.utm, `connect.js: utm de ${JSON.stringify(c.in)}`);
});

test("cookies do GA4: client id e session id nos dois formatos", () => {
  const cookies = "_fbp=fb.1.1.2; _ga=GA1.1.123456.1700000000; _ga_ABC123=GS2.1.s1732900000$o3$g1$t1732900100; outro=1";
  assert.equal(cookieValue(cookies, "_fbp"), "fb.1.1.2");
  assert.equal(gaClientIdFrom(cookies), "123456.1700000000");
  // Sem o id da propriedade (GA4 pelo GTM): o primeiro _ga_<ID> válido.
  assert.equal(gaSessionIdFrom(cookies), "1732900000");
  assert.equal(gaSessionIdFrom(cookies, "G-ABC123"), "1732900000");
  // Formato antigo (GS1) e cookie de outra propriedade quando o id é conhecido.
  const two = "_ga_OUTRA=GS1.1.1111111111.1.0.0; _ga_MINHA=GS1.1.2222222222.4.1.0";
  assert.equal(gaSessionIdFrom(two, "G-MINHA"), "2222222222");
  assert.equal(gaSessionIdFrom(two), "1111111111");
  assert.equal(gaSessionIdFrom("_ga_X=lixo"), "");
  assert.equal(gaClientIdFrom(""), "");
});

test("compartilhar: UTM por rede, campanha pelo slug e o link copiado como indicação", () => {
  const url = "https://kalidash.com.br/blog/agentes-de-ia";
  const wa = new URL(shareUrl(url, "whatsapp", "agentes-de-ia"));
  assert.equal(wa.searchParams.get("utm_source"), "whatsapp");
  assert.equal(wa.searchParams.get("utm_medium"), "messaging");
  assert.equal(wa.searchParams.get("utm_campaign"), campaignForSlug("agentes-de-ia"));
  assert.equal(wa.searchParams.get("utm_campaign"), "agentes_de_ia");
  assert.equal(wa.searchParams.get("utm_content"), "compartilhar");
  const copy = new URL(shareUrl(url, "copiar", "agentes-de-ia"));
  assert.equal(copy.searchParams.get("utm_medium"), "referral");
  assert.equal(copy.searchParams.get("utm_content"), "copiar_link");
  // Sem slug (pré-visualização) não manda campanha vazia; URL relativa volta como veio.
  assert.equal(new URL(shareUrl(url, "x", "")).searchParams.has("utm_campaign"), false);
  assert.equal(shareUrl("/blog/x", "linkedin", "x"), "/blog/x");
});

/* Último toque (auditoria de 05/12, F4): os mesmos casos no site e no connect.js. */
type NextLastTouch = (prev: LastTouch | undefined, urlTouch: LastTouch, referrer: string, landing: boolean, now: number) => LastTouch | undefined;
const ad: LastTouch = { utm_source: "meta", utm_medium: "paid_social", utm_campaign: "promo", at: 1000 };
const lastTouchCases: { name: string; args: Parameters<NextLastTouch>; want: LastTouch | undefined }[] = [
  { name: "campanha na URL vira o último toque", args: [undefined, { utm_source: "meta", utm_campaign: "promo" }, "", true, 5000], want: { utm_source: "meta", utm_campaign: "promo", at: 5000 } },
  { name: "volta pela busca: o último toque vira a busca", args: [ad, {}, "https://www.google.com/", true, 9000], want: { referrer: "https://www.google.com/", at: 9000 } },
  { name: "volta direto: mantém a campanha", args: [ad, {}, "", true, 9000], want: ad },
  { name: "segunda página da visita (referrer da entrada): mantém a campanha", args: [ad, {}, "https://www.google.com/", false, 9000], want: ad },
  { name: "campanha na URL vence o site de origem", args: [ad, { utm_source: "instagram" }, "https://l.instagram.com/", true, 9000], want: { utm_source: "instagram", at: 9000 } },
  { name: "mesmo fbclid guarda a hora do clique", args: [{ fbclid: "abc", fbclid_at: 1000, at: 1000 }, { fbclid: "abc" }, "", true, 9000], want: { fbclid: "abc", at: 9000, fbclid_at: 1000 } },
  { name: "fbclid novo ganha a hora de agora", args: [{ fbclid: "abc", fbclid_at: 1000, at: 1000 }, { fbclid: "xyz" }, "", true, 9000], want: { fbclid: "xyz", at: 9000, fbclid_at: 9000 } },
  { name: "sem nada guardado e visita direta: continua sem último toque", args: [undefined, {}, "", true, 9000], want: undefined },
];

test("último toque do site: busca e indicação trocam a campanha antiga", () => {
  for (const c of lastTouchCases) assert.deepEqual(nextLastTouch(...c.args), c.want, c.name);
});

test("último toque do connect.js (ES5): mesmos casos", () => {
  const source = readFileSync(new URL("../../api/connect_script.js", import.meta.url), "utf8");
  const block = source.match(/\/\* lasttouch:begin[\s\S]*?\/\* lasttouch:end \*\//);
  assert.ok(block, "o connect.js precisa do trecho lasttouch:begin … lasttouch:end");
  const fn = new Function(`${block[0]}\nreturn nextLastTouch;`)() as NextLastTouch;
  for (const c of lastTouchCases) assert.deepEqual(fn(...c.args), c.want, `connect.js: ${c.name}`);
});

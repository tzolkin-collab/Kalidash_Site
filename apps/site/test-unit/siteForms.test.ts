import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_FORMS, answersMessage, fieldError, normalizeForm, type FormField, type SiteFormId } from "../src/lib/siteFormsCore.ts";
import { DEFAULT_BLOG_TEXTS, fillText, mergeBlogTexts } from "../src/lib/blogTextsCore.ts";

// Os padrões do site (para quando a API não responde) são os mesmos da API: os arquivos abaixo são gerados e
// conferidos pelos testes do Go (internal/siteforms e internal/blog).
const golden = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const shape = (f: FormField) => ({
  key: f.key, type: f.type, label: f.label, placeholder: f.placeholder ?? "", error: f.error ?? "", short: f.short ?? "",
  required: f.required, options: f.options ?? [], step: f.step ?? 0, core: f.core ?? false,
});

test("formulários: padrões do site iguais aos da API", () => {
  const api = golden("../../api/internal/siteforms/testdata/defaults.json") as Record<string, { steps: number; fields: FormField[]; texts: Record<string, string> }>;
  assert.deepEqual(Object.keys(api).sort(), Object.keys(DEFAULT_FORMS).sort());
  for (const id of Object.keys(api) as SiteFormId[]) {
    assert.equal(DEFAULT_FORMS[id].steps, api[id].steps, id);
    assert.deepEqual(DEFAULT_FORMS[id].fields.map(shape), api[id].fields.map(shape), id);
    assert.deepEqual(DEFAULT_FORMS[id].texts, api[id].texts, id);
  }
});

test("textos do blog: padrões do site iguais aos da API", () => {
  assert.deepEqual(DEFAULT_BLOG_TEXTS, golden("../../api/internal/blog/testdata/texts.json"));
});

test("fieldError: obrigatório, nome com sobrenome, e-mail, WhatsApp e caixas", () => {
  const [name, email, phone] = DEFAULT_FORMS.diagnostico.fields;
  assert.equal(fieldError(name, "Ana"), name.error);
  assert.equal(fieldError(name, "Ana Souza"), "");
  assert.equal(fieldError(email, "ana@"), email.error);
  assert.equal(fieldError(phone, "(11) 9999"), phone.error);
  assert.equal(fieldError(phone, "(11) 99999-0000"), "");
  const goals = DEFAULT_FORMS.diagnostico.fields.find((f) => f.key === "goals")!;
  assert.equal(fieldError(goals, []), goals.error);
  assert.equal(fieldError({ key: "q_x", type: "text", label: "Setor", required: true }, " "), "Responda esta pergunta.");
  assert.equal(fieldError({ key: "q_x", type: "text", label: "Setor", required: false }, ""), "");
});

test("answersMessage: mesmo texto que o CRM recebia antes, com as perguntas novas no fim", () => {
  const fields = [...DEFAULT_FORMS.diagnostico.fields, { key: "q_ab12", type: "radio" as const, label: "Já usa IA?", required: false, options: ["Sim", "Não"] }];
  const msg = answersMessage(fields, {
    name: "Ana Souza", email: "a@b.co", phone: "11999990000", company: "Kalidash", role: "CEO", teamSize: "50",
    goals: ["Conhecer a Kalidash", "Capacitar meu time em IA"], challenge: "Muito retrabalho", q_ab12: "Sim",
  });
  assert.equal(
    msg,
    "Empresa: Kalidash\n\nCargo: CEO\n\nColaboradores na operação: 50\n\nObjetivos:\n- Conhecer a Kalidash\n- Capacitar meu time em IA\n\nDesafio informado:\nMuito retrabalho\n\nJá usa IA: Sim",
  );
});

test("normalizeForm: campo do envio que faltar volta; texto em branco fica com o padrão; lixo cai", () => {
  const f = normalizeForm("newsletter", { fields: [{ key: "email", type: "email", label: "Seu e-mail", required: true }, { key: "x", type: "file" }], texts: { error: " ", sending: "Indo…" } });
  assert.deepEqual(f.fields.map((x) => x.key), ["email", "name"]);
  assert.equal(f.fields[0].label, "Seu e-mail");
  assert.equal(f.texts.error, DEFAULT_FORMS.newsletter.texts.error);
  assert.equal(f.texts.sending, "Indo…");
  assert.equal(normalizeForm("diagnostico", null), DEFAULT_FORMS.diagnostico);
});

test("textos do blog: tipo errado volta ao padrão; marcadores", () => {
  const t = mergeBlogTexts({ relatedCount: 9, showShare: "não", conversionTitle: "Fale com a gente", backLabel: "" });
  assert.equal(t.relatedCount, 4);
  assert.equal(t.showShare, true);
  assert.equal(t.conversionTitle, "Fale com a gente");
  assert.equal(t.backLabel, DEFAULT_BLOG_TEXTS.backLabel);
  assert.equal(fillText("{min} min de leitura", { min: 7 }), "7 min de leitura");
  assert.equal(fillText("Abrir {x}", {}), "Abrir {x}");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_FORMS, answersList, answersMessage, fieldError, normalizeForm, type FormField, type SiteFormId } from "../src/lib/siteFormsCore.ts";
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

test("formulário criado no admin: parte do Material, guarda a regra de pular e as perguntas novas", () => {
  const f = normalizeForm("mf_ab12cd34", { skip: "contact", fields: [{ key: "q_setor", type: "select", label: "Setor", required: true, options: ["Indústria", "Serviços"], custom: true }] });
  assert.equal(f.id, "mf_ab12cd34");
  assert.equal(f.skip, "contact");
  assert.deepEqual(f.fields.map((x) => x.key), ["q_setor", "name", "email", "phone"]);
  assert.equal(f.texts.submit, DEFAULT_FORMS.material.texts.submit);
  assert.equal(normalizeForm("material", { skip: "qualquer" }).skip, undefined);
});

test("answersList: uma resposta por pergunta, sem nome, e-mail e WhatsApp", () => {
  const fields: FormField[] = [
    { key: "name", type: "text", label: "Nome", required: true },
    { key: "company", type: "text", label: "Nome da empresa", short: "Empresa", required: true },
    { key: "goals", type: "checkboxes", label: "", short: "Objetivos", required: true, options: ["A", "B"] },
    { key: "q_x", type: "text", label: "Qual o seu setor?", required: false },
    { key: "q_y", type: "text", label: "Site", required: false },
  ];
  assert.deepEqual(answersList(fields, { name: "Ana Souza", company: " Kalidash ", goals: ["A", "B"], q_x: "Indústria", q_y: " " }), [
    { key: "company", label: "Empresa", value: "Kalidash" },
    { key: "goals", label: "Objetivos", value: "A; B" },
    { key: "q_x", label: "Qual o seu setor", value: "Indústria" },
  ]);
});

test("a quantidade de etapas e os textos das etapas novas vêm do admin", () => {
  const four = normalizeForm("diagnostico", { steps: 4, texts: { step4Title: "Orçamento", step4Text: "", step9Title: "x" } });
  assert.equal(four.steps, 4);
  assert.equal(four.texts.step4Title, "Orçamento");
  assert.equal(four.texts.step4Text, undefined);
  assert.equal(four.texts.step9Title, undefined);
  assert.equal(normalizeForm("diagnostico", { steps: 1 }).steps, 1);
  // fora da faixa, ou em formulário de uma tela só, vale o padrão
  assert.equal(normalizeForm("diagnostico", { steps: 9 }).steps, 3);
  assert.equal(normalizeForm("material", { steps: 3, texts: { step1Title: "x" } }).steps, 0);
  assert.equal(normalizeForm("material", { steps: 3, texts: { step1Title: "x" } }).texts.step1Title, undefined);
});

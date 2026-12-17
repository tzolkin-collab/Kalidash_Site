import test from "node:test";
import assert from "node:assert/strict";
import { coverFit, materialCardMeta, materialGateTexts } from "../src/lib/materialsCore.ts";
import { DEFAULT_FORMS } from "../src/lib/siteFormsCore.ts";

const fromForm = {
  title: DEFAULT_FORMS.material.texts.title,
  text: DEFAULT_FORMS.material.texts.text,
  button: DEFAULT_FORMS.material.texts.submit,
};

test("sem textos próprios, a tela usa os do formulário", () => {
  assert.deepEqual(materialGateTexts({}, fromForm), fromForm);
  assert.deepEqual(materialGateTexts({ gateTitle: "   ", gateText: "", buttonLabel: null }, fromForm), fromForm);
});

test("os textos do material ganham dos do formulário, um a um", () => {
  assert.deepEqual(materialGateTexts({ gateTitle: " Baixe o guia de agentes " }, fromForm), {
    title: "Baixe o guia de agentes",
    text: fromForm.text,
    button: fromForm.button,
  });
  assert.deepEqual(
    materialGateTexts({ gateTitle: "A", gateText: "B", buttonLabel: "C" }, fromForm),
    { title: "A", text: "B", button: "C" },
  );
});

test("capa sem fundo aparece inteira; a normal continua recortada", () => {
  assert.equal(coverFit({ coverTransparent: true }), "contain");
  assert.equal(coverFit({ coverTransparent: false }), "cover");
  assert.equal(coverFit({}), "cover");
});

test("metadados do card da galeria indicam bloqueio por cadastro e contagem de arquivos", () => {
  assert.equal(materialCardMeta({ requireForm: true, fileCount: 3 }), "Acesso mediante cadastro · 3 arquivos");
  assert.equal(materialCardMeta({ requireForm: true, fileCount: 1 }), "Acesso mediante cadastro · 1 arquivo");
  assert.equal(materialCardMeta({ requireForm: true, fileCount: 0 }), "Acesso mediante cadastro");
  assert.equal(materialCardMeta({ requireForm: false, fileCount: 2 }), "Acesso direto · 2 arquivos");
});

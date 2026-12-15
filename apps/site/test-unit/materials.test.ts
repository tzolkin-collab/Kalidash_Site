import test from "node:test";
import assert from "node:assert/strict";
import { coverFit, materialGateTexts } from "../src/lib/materialsCore.ts";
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

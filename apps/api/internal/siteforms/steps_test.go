package siteforms

import "testing"

func TestWithStepsMudaAsEtapasEOsTextos(t *testing.T) {
	def, _ := Find("diagnostico")
	keys := func(d Definition) map[string]bool {
		out := map[string]bool{}
		for _, x := range d.TextDefs {
			out[x.Key] = true
		}
		return out
	}

	more := withSteps(def, 5)
	if more.Steps != 5 || !keys(more)["step5Title"] || !keys(more)["step4Text"] {
		t.Fatalf("5 etapas: steps=%d, textos de etapa faltando", more.Steps)
	}
	if len(more.TextDefs) != len(def.TextDefs)+4 {
		t.Fatalf("5 etapas: esperava 4 textos a mais, veio %d", len(more.TextDefs)-len(def.TextDefs))
	}

	less := withSteps(more, 2)
	if less.Steps != 2 || keys(less)["step3Title"] || !keys(less)["step2Title"] || !keys(less)["successTitle"] {
		t.Fatalf("2 etapas: sobrou texto da etapa 3 ou sumiu texto que não é de etapa")
	}
	if len(def.TextDefs) == len(less.TextDefs) {
		t.Fatal("o catálogo não pode mudar junto")
	}

	for _, n := range []int{0, 7, -1} {
		if got := withSteps(def, n); got.Steps != def.Steps {
			t.Fatalf("%d etapas não vale: devia ficar com %d, ficou com %d", n, def.Steps, got.Steps)
		}
	}
	material, _ := Find("material")
	if got := withSteps(material, 3); got.Steps != material.Steps {
		t.Fatal("formulário de uma tela só não ganha etapas")
	}

	// Etapa nova vazia não passa; com uma pergunta nela, passa.
	fields := mergeFields(more, nil)
	if emptyStep(more, fields) != 4 {
		t.Fatalf("esperava a etapa 4 vazia, veio %d", emptyStep(more, fields))
	}
}

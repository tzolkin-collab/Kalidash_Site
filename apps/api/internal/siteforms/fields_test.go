package siteforms

import (
	"strings"
	"testing"
)

func diag(t *testing.T) Definition {
	t.Helper()
	d, ok := Find("diagnostico")
	if !ok {
		t.Fatal("diagnostico fora do catálogo")
	}
	return d
}

func byKey(fields []Field) map[string]Field {
	m := map[string]Field{}
	for _, f := range fields {
		m[f.Key] = f
	}
	return m
}

// Sem nada salvo: o padrão, com os campos do envio marcados.
func TestMergeSemNadaSalvo(t *testing.T) {
	d := diag(t)
	got := mergeFields(d, nil)
	if len(got) != len(d.Fields) {
		t.Fatalf("campos: %d", len(got))
	}
	m := byKey(got)
	if !m["name"].Core || !m["phone"].Core || m["company"].Core {
		t.Errorf("core: %+v", m)
	}
}

// Campo do envio escondido, opcional ou com outro tipo volta à regra; campo do catálogo que sumiu entra no fim;
// chave estranha cai; pergunta nova fica, na ordem salva.
func TestMergeRegras(t *testing.T) {
	d := diag(t)
	got := mergeFields(d, []Field{
		{Key: "q_abcd1234", Type: TypeRadio, Label: "Já usa IA?", Options: []string{"Sim", "Não"}, Step: 3},
		{Key: "email", Type: TypeText, Hidden: true, Required: false, Label: "", Step: 9},
		{Key: "hack", Type: TypeText, Label: "x"},
		{Key: "company", Type: TypeTextarea, Hidden: true, Step: 2, Options: []string{"lixo"}},
	})
	if got[0].Key != "q_abcd1234" || !got[0].Custom {
		t.Fatalf("pergunta nova fora do lugar: %+v", got[0])
	}
	m := byKey(got)
	if e := m["email"]; e.Type != TypeEmail || e.Hidden || !e.Required || e.Label != "E-mail corporativo" || e.Step != 1 || e.Error == "" {
		t.Errorf("email: %+v", e)
	}
	if _, ok := m["hack"]; ok {
		t.Error("chave estranha ficou")
	}
	if c := m["company"]; !c.Hidden || c.Type != TypeTextarea || c.Options != nil {
		t.Errorf("company: %+v", c)
	}
	if _, ok := m["goals"]; !ok || len(got) != len(d.Fields)+1 {
		t.Errorf("campos do catálogo que faltavam não entraram: %d", len(got))
	}
}

// Formulário sem perguntas novas descarta as que estiverem salvas (ex.: catálogo mudou).
func TestMergeSemPerguntasNovas(t *testing.T) {
	n, _ := Find("material-codigo")
	got := mergeFields(n, []Field{{Key: "q_abcd1234", Type: TypeText, Label: "Empresa"}})
	if len(got) != 1 {
		t.Fatalf("código do material: %+v", got)
	}
}

func TestCleanFields(t *testing.T) {
	d := diag(t)
	out, msg := cleanFields(d, []Field{
		{Key: "", Type: TypeCheckboxes, Label: "  Áreas ", Options: []string{" RH ", "rh", "", "TI"}, Step: 2},
		{Key: "name", Type: TypeText, Label: "Nome", Step: 1, Options: []string{"x"}},
	})
	if msg != "" {
		t.Fatal(msg)
	}
	if !customKeyRe.MatchString(out[0].Key) || out[0].Label != "Áreas" || strings.Join(out[0].Options, "|") != "RH|TI" {
		t.Errorf("pergunta nova: %+v", out[0])
	}
	if out[1].Options != nil {
		t.Errorf("texto curto com opções: %+v", out[1])
	}

	n, _ := Find("material-codigo")
	for name, c := range map[string]struct {
		def Definition
		in  []Field
	}{
		"tipo inválido":   {d, []Field{{Key: "name", Type: "file", Step: 1}}},
		"sem opções":      {d, []Field{{Key: "goals", Type: TypeSelect, Step: 3}}},
		"etapa fora":      {d, []Field{{Key: "name", Type: TypeText, Step: 4}}},
		"repetido":        {d, []Field{{Key: "name", Type: TypeText, Step: 1}, {Key: "name", Type: TypeText, Step: 1}}},
		"nova sem texto":  {d, []Field{{Type: TypeText, Step: 1}}},
		"chave inventada": {d, []Field{{Key: "cpf", Type: TypeText, Label: "CPF", Step: 1}}},
		"código + nova":   {n, []Field{{Type: TypeText, Label: "Empresa"}}},
		"texto longo":     {d, []Field{{Key: "name", Type: TypeText, Step: 1, Label: strings.Repeat("a", 201)}}},
	} {
		if _, msg := cleanFields(c.def, c.in); msg == "" {
			t.Errorf("%s: deveria recusar", name)
		}
	}
}

func TestEmptyStep(t *testing.T) {
	d := diag(t)
	fields := mergeFields(d, nil)
	if s := emptyStep(d, fields); s != 0 {
		t.Fatalf("padrão com etapa vazia: %d", s)
	}
	for i := range fields {
		if fields[i].Step == 2 {
			fields[i].Hidden = true
		}
	}
	if s := emptyStep(d, fields); s != 2 {
		t.Fatalf("etapa 2 vazia não foi achada: %d", s)
	}
}

// Os campos do envio de cada formulário existem no padrão (senão o site quebraria).
func TestCatalogoCoerente(t *testing.T) {
	seen := map[string]bool{}
	for _, def := range Catalog {
		if seen[def.ID] {
			t.Errorf("id repetido: %s", def.ID)
		}
		seen[def.ID] = true
		m := byKey(def.Fields)
		for _, k := range def.Core {
			if _, ok := m[k]; !ok {
				t.Errorf("%s: campo do envio %q fora do padrão", def.ID, k)
			}
		}
		if _, msg := cleanFields(def, def.Fields); msg != "" {
			t.Errorf("%s: o padrão não passa na validação: %s", def.ID, msg)
		}
	}
}

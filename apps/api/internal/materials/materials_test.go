package materials

import (
	"strings"
	"testing"
)

func TestNormalizeCode(t *testing.T) {
	for in, want := range map[string]string{"138 DR": "138dr", " Ação-01 ": "acao-01", "ÉPICO_2": "epico_2", "": ""} {
		if got := normalizeCode(in); got != want {
			t.Errorf("%q → %q, quero %q", in, got, want)
		}
	}
}

func TestValidateMaterial(t *testing.T) {
	in := materialInput{Title: "  Guia de Agentes de IA ", Access: "code", Codes: []string{"138 DR", "138dr", "Bônus"},
		Files: []MaterialFile{{URL: "https://cdn.ex.com/materiais/a/guia.pdf"}, {URL: ""}}, Links: []MaterialLink{{URL: "https://notion.so/x"}}}
	if msg := validateMaterial(&in); msg != "" {
		t.Fatal(msg)
	}
	if in.Slug != "guia-de-agentes-de-ia" || in.Access != "CODE" {
		t.Errorf("slug=%q access=%q", in.Slug, in.Access)
	}
	if strings.Join(in.Codes, ",") != "138dr,bonus" {
		t.Errorf("códigos: %v", in.Codes)
	}
	if len(in.Files) != 1 || in.Files[0].Name != "guia.pdf" || in.Links[0].Label != "https://notion.so/x" {
		t.Errorf("arquivos/links: %+v %+v", in.Files, in.Links)
	}

	bad := []materialInput{
		{Title: ""},
		{Title: "X", Access: "CODE"},
		{Title: "X", Access: "VIP"},
		{Title: "X", Codes: []string{"a"}},
		{Title: "X", Codes: []string{"tem/barra"}},
		{Title: "X", Files: []MaterialFile{{URL: "javascript:alert(1)"}}},
		{Title: "X", Links: []MaterialLink{{URL: "ftp://x"}}},
	}
	for i, b := range bad {
		if msg := validateMaterial(&b); msg == "" {
			t.Errorf("caso %d deveria ser recusado: %+v", i, b)
		}
	}
}

func TestPublicViewEscondeConteudoSemCodigo(t *testing.T) {
	j := `{"x":1}`
	m := Material{Access: "CODE", Body: "<p>segredo</p>", BodyJSON: &j, Codes: []string{"138dr"},
		Files: []MaterialFile{{URL: "https://x/a.pdf"}}, Links: []MaterialLink{{URL: "https://x"}}, UpdatedBy: "Ana"}
	locked := publicView(m, false)
	if !locked.Locked || locked.Body != "" || len(locked.Files) != 0 || len(locked.Links) != 0 || locked.Codes != nil || locked.BodyJSON != nil || locked.UpdatedBy != "" {
		t.Fatalf("vazou conteúdo: %+v", locked)
	}
	open := publicView(m, true)
	if open.Locked || open.Body == "" || len(open.Files) != 1 || open.Codes != nil {
		t.Fatalf("liberado: %+v", open)
	}
	free := publicView(Material{Access: "FREE", Body: "<p>oi</p>"}, false)
	if free.Locked || free.Body == "" {
		t.Fatal("material livre não pode vir trancado")
	}
}

func TestFileNameSafe(t *testing.T) {
	for in, want := range map[string]string{"Guia Completo (v2).pdf": "guia-completo-v2", "../../etc/passwd": "passwd", "Ação!!.xlsx": "acao", "???.zip": "arquivo"} {
		if got := fileNameSafe(in); got != want {
			t.Errorf("%q → %q, quero %q", in, got, want)
		}
	}
}

func TestMaterialSettingsDefaults(t *testing.T) {
	s := withMaterialDefaults(MaterialSettings{GateTitle: "  Seu código  "})
	if s.GateTitle != "Seu código" || s.GateText != defaultMaterialSettings.GateText || s.ButtonLabel != defaultMaterialSettings.ButtonLabel {
		t.Fatalf("padrões errados: %+v", s)
	}
	long := MaterialSettings{ButtonLabel: strings.Repeat("a", 81)}
	if validateMaterialSettings(&long) == "" {
		t.Fatal("botão longo deveria falhar")
	}
}

func TestMaterialSlugFromTitle(t *testing.T) {
	in := materialInput{Title: "Guia de Agentes 2026", Slug: "outro-endereco", Access: "FREE"}
	if msg := validateMaterial(&in); msg != "" || in.Slug != "guia-de-agentes-2026" {
		t.Fatalf("endereço deveria vir do título: %q, %q", in.Slug, msg)
	}
}

package textconf

import "testing"

var defs = []Def{
	{Key: "title", Label: "Título", Kind: Text, Max: 10, Default: "Padrão"},
	{Key: "on", Label: "Ligado", Kind: Bool, Default: true},
	{Key: "count", Label: "Quantos", Kind: Int, Min: 1, Max: 4, Default: 2},
	{Key: "href", Label: "Link", Kind: Href, Max: 50, Default: "/diagnostico"},
}

// Em branco volta ao padrão; tipo errado (versão antiga) também; número fora da faixa fica no limite.
func TestMerge(t *testing.T) {
	got := Merge(defs, Values{"title": "  ", "on": false, "count": 9.0, "href": 3.0, "velho": "x"})
	if got["title"] != "Padrão" || got["on"] != false || got["count"] != 4 || got["href"] != "/diagnostico" {
		t.Fatalf("merge: %+v", got)
	}
	if _, ok := got["velho"]; ok {
		t.Fatal("chave que não existe mais ficou")
	}
}

func TestClean(t *testing.T) {
	out, msg := Clean(defs, Values{"title": "  Oi   você ", "on": false, "count": 3.0, "href": "https://kalidash.com.br/x"})
	if msg != "" || out["title"] != "Oi você" || out["count"] != 3 {
		t.Fatalf("clean: %q %+v", msg, out)
	}
	for name, in := range map[string]Values{
		"desconhecido":  {"nada": "x"},
		"longo":         {"title": "12345678901"},
		"bool errado":   {"on": "sim"},
		"fora da faixa": {"count": 0.0},
		"quebrado":      {"count": 1.5},
		"link de fora":  {"href": "//outro.com"},
		"javascript":    {"href": "javascript:alert(1)"},
	} {
		if _, msg := Clean(defs, in); msg == "" {
			t.Errorf("%s: deveria recusar", name)
		}
	}
}

func TestValidHref(t *testing.T) {
	for s, want := range map[string]bool{
		"/diagnostico": true, "/": true, "https://wa.me/55": true, "http://x.com": true,
		"//x.com": false, "https://": false, "https:///x": false, "mailto:a@b.c": false, "/a b": false,
	} {
		if ValidHref(s) != want {
			t.Errorf("%q: esperado %v", s, want)
		}
	}
}

package text

import "testing"

func TestSlugify(t *testing.T) {
	for in, want := range map[string]string{"Éxito na Operação": "exito-na-operacao", "  Öffnung!! ": "offnung", "O dia que o Claude": "o-dia-que-o-claude"} {
		if got := Slugify(in); got != want {
			t.Errorf("%q → %q, quero %q", in, got, want)
		}
	}
	if got := Slugify("???"); len(got) != len("artigo-")+8 {
		t.Errorf("só símbolos: %q", got)
	}
}

func TestTruncAndURL(t *testing.T) {
	if Trunc("ação", 2) != "aç" || Trunc("ab", 5) != "ab" {
		t.Fatal("Trunc")
	}
	if !IsHTTPURL("https://x.com/a") || IsHTTPURL("javascript:alert(1)") || IsHTTPURL("https://x.com/<a>") {
		t.Fatal("IsHTTPURL")
	}
	if FirstNonEmpty("", "b", "c") != "b" {
		t.Fatal("FirstNonEmpty")
	}
}

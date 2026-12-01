package text

import (
	"encoding/json"
	"os"
	"testing"
)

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

func TestRenderPreservaMarcadoresDoResend(t *testing.T) {
	got := Render(`<a href="{{{RESEND_UNSUBSCRIBE_URL}}}">sair</a> {{nome}} {{{FIRST_NAME|}}}`, map[string]string{"nome": "Ana"}, true)
	if got != `<a href="{{{RESEND_UNSUBSCRIBE_URL}}}">sair</a> Ana {{{FIRST_NAME|}}}` {
		t.Errorf("Render = %s", got)
	}
}

func TestRender(t *testing.T) {
	vars := map[string]string{"nome": "Ana <b>", "linha": "a\nb"}
	if got := Render("Oi {{ Nome }}{{x}}!", vars, true); got != "Oi Ana &lt;b&gt;!" {
		t.Errorf("html: %q", got)
	}
	if got := Render("{{linha}} {{", vars, false); got != "a b {{" {
		t.Errorf("texto: %q", got)
	}
}

// Os mesmos casos rodam no admin e no site (apps/admin/tests/utm.test.ts): as três camadas gravam e comparam
// UTMs igual.
func TestUTMVectors(t *testing.T) {
	raw, err := os.ReadFile("testdata/utm_vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		Cases []struct{ In, UTM, Key string }
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	if len(v.Cases) < 10 {
		t.Fatalf("poucos casos: %d", len(v.Cases))
	}
	for _, c := range v.Cases {
		if got := NormalizeUTM(c.In); got != c.UTM {
			t.Errorf("NormalizeUTM(%q) = %q, quero %q", c.In, got, c.UTM)
		}
		if got := CampaignKey(c.In); got != c.Key {
			t.Errorf("CampaignKey(%q) = %q, quero %q", c.In, got, c.Key)
		}
	}
}

func TestSplitName(t *testing.T) {
	for in, want := range map[string][2]string{"Ana Maria Souza": {"Ana", "Maria Souza"}, "  Bia ": {"Bia", ""}, "": {"", ""}} {
		if f, r := SplitName(in); f != want[0] || r != want[1] {
			t.Errorf("SplitName(%q) = %q, %q", in, f, r)
		}
	}
}

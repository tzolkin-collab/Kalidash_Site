package newsletter

import (
	"strings"
	"testing"
)

// O salvo vai por cima dos padrões; texto vazio volta ao padrão; lugar sem nada salvo fica igual ao padrão; o banner
// de material nunca desliga.
func TestMergeCTAs(t *testing.T) {
	got := mergeCTAs(map[string]CTA{
		"topo":     {Enabled: false, Title: "Assine a newsletter", Button: " "},
		"material": {Enabled: false, Button: "Baixar agora"},
	})
	def := DefaultCTAs()
	if got["topo"].Enabled || got["topo"].Title != "Assine a newsletter" || got["topo"].Button != def["topo"].Button || got["topo"].Text != def["topo"].Text {
		t.Errorf("topo: %+v", got["topo"])
	}
	if got["artigo"] != def["artigo"] || got["blog"] != def["blog"] {
		t.Errorf("lugares sem nada salvo mudaram: %+v %+v", got["artigo"], got["blog"])
	}
	if !got["material"].Enabled || got["material"].Button != "Baixar agora" {
		t.Errorf("material: %+v", got["material"])
	}
	if len(got) != len(CTAPlacements) {
		t.Errorf("lugares: %d", len(got))
	}
}

func TestValidateCTAs(t *testing.T) {
	clean, msg := validateCTAs(map[string]CTA{"artigo": {Enabled: true, Title: "  Receba  ", Button: "Quero"}})
	if msg != "" || clean["artigo"].Title != "Receba" {
		t.Fatalf("%q %+v", msg, clean)
	}
	if _, msg := validateCTAs(map[string]CTA{"rodape": {}}); msg == "" {
		t.Error("lugar desconhecido deveria ser recusado")
	}
	if _, msg := validateCTAs(map[string]CTA{"topo": {Button: strings.Repeat("a", 41)}}); !strings.Contains(msg, "botão") {
		t.Errorf("botão longo: %q", msg)
	}
	// limite em caracteres, não em bytes: 120 letras acentuadas cabem no título
	if _, msg := validateCTAs(map[string]CTA{"topo": {Title: strings.Repeat("ç", 120)}}); msg != "" {
		t.Errorf("título com acento: %q", msg)
	}
}

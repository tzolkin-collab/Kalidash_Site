package materials

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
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
		{Title: "X", Codes: []string{"abc"}}, // menos de minCodeLen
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
	// O código é a senha: sem ele vem trancado; com ele ainda falta o formulário. Nos dois casos, nada do conteúdo.
	for _, codeOK := range []bool{false, true} {
		locked := publicView(m, codeOK, false)
		if locked.Locked == codeOK || !locked.NeedsForm || locked.Body != "" || len(locked.Files) != 0 || len(locked.Links) != 0 || locked.Codes != nil || locked.BodyJSON != nil || locked.UpdatedBy != "" {
			t.Fatalf("vazou conteúdo ou trava errada (codeOK=%v): %+v", codeOK, locked)
		}
	}
	open := publicView(m, true, true)
	if open.Locked || open.NeedsForm || open.Body == "" || len(open.Files) != 1 || open.Codes != nil {
		t.Fatalf("liberado: %+v", open)
	}
	free := publicView(Material{Access: "FREE", Body: "<p>oi</p>"}, false, false)
	if free.Locked || !free.NeedsForm || free.Body != "" {
		t.Fatal("material livre não vem trancado, mas pede os dados antes")
	}
}

func TestPublicViewPedeOsDadosAntes(t *testing.T) {
	m := Material{Access: "FREE", RequireForm: true, Body: "<p>guia</p>", Files: []MaterialFile{{URL: "https://x/a.pdf"}}, Links: []MaterialLink{{URL: "https://x"}}}
	v := publicView(m, false, false)
	if !v.NeedsForm || v.Locked || v.Body != "" || len(v.Files) != 0 || len(v.Links) != 0 {
		t.Fatalf("sem o formulário, nada do conteúdo: %+v", v)
	}
	if v := publicView(m, true, true); v.NeedsForm || v.Body == "" || len(v.Files) != 1 {
		t.Fatalf("com o comprovante, abre: %+v", v)
	}
	// Por código: o código certo ainda não basta, falta o formulário.
	m.Access, m.Codes = "CODE", []string{"agente7"}
	if v := publicView(m, true, false); v.Locked || !v.NeedsForm || v.Body != "" {
		t.Fatalf("código certo, formulário pendente: %+v", v)
	}
	// Todo material pede os dados (call de 16/12/2026): o requireForm desligado não abre mais direto.
	m.Access, m.RequireForm = "FREE", false
	if v := publicView(m, false, false); !v.NeedsForm || v.Body != "" {
		t.Fatalf("todo material pede os dados: %+v", v)
	}
}

// A tela que pede os dados é por material desde 04/12/2026: título, texto e botão dele, e a capa sem fundo, precisam
// chegar ao site antes de o material abrir (é o que o site desenha no formulário).
func TestPublicViewLevaOsTextosDaTelaEACapaSemFundo(t *testing.T) {
	m := Material{Access: "CODE", Body: "<p>segredo</p>", Codes: []string{"138dr"}, CoverTransparent: true,
		GateTitle: "Baixe o guia de agentes", GateText: "Dois minutos e o guia abre aqui.", ButtonLabel: "Quero o guia"}
	got := publicView(m, false, false)
	if !got.NeedsForm || got.Body != "" {
		t.Fatalf("material por código precisa pedir os dados e esconder o corpo: %+v", got)
	}
	if got.GateTitle != m.GateTitle || got.GateText != m.GateText || got.ButtonLabel != m.ButtonLabel {
		t.Errorf("textos da tela de acesso não chegaram: %q / %q / %q", got.GateTitle, got.GateText, got.ButtonLabel)
	}
	if !got.CoverTransparent {
		t.Error("capa sem fundo não chegou ao site")
	}
}

func TestValidateMaterialLimpaOsTextosDaTela(t *testing.T) {
	in := materialInput{Title: "Guia", GateTitle: "  Baixe o guia  ", GateText: "  Dois minutos.  ", ButtonLabel: "  Quero  "}
	if msg := validateMaterial(&in); msg != "" {
		t.Fatal(msg)
	}
	if in.GateTitle != "Baixe o guia" || in.GateText != "Dois minutos." || in.ButtonLabel != "Quero" {
		t.Errorf("sem os espaços das pontas: %q / %q / %q", in.GateTitle, in.GateText, in.ButtonLabel)
	}
	long := materialInput{Title: "Guia", GateTitle: strings.Repeat("a", 300), GateText: strings.Repeat("b", 700), ButtonLabel: strings.Repeat("c", 90)}
	if msg := validateMaterial(&long); msg != "" {
		t.Fatal(msg)
	}
	// Os limites são os das colunas (gateTitle 255, gateText 600, buttonLabel 80): texto maior é cortado, não recusado.
	if len(long.GateTitle) != 255 || len(long.GateText) != 600 || len(long.ButtonLabel) != 80 {
		t.Errorf("tamanhos: %d / %d / %d", len(long.GateTitle), len(long.GateText), len(long.ButtonLabel))
	}
}

func TestSlugFromSource(t *testing.T) {
	for in, want := range map[string]string{"site-material-guia-ia": "guia-ia", " site-material-x ": "x", "site-material-": "", "site-pagina-diagnostico": "", "blog-newsletter-material-guia": ""} {
		got, ok := SlugFromSource(in)
		if got != want || ok != (want != "") {
			t.Errorf("%q → %q %v, quero %q", in, got, ok, want)
		}
	}
}

func TestRequireFormLigadoPorPadrao(t *testing.T) {
	var in materialInput
	if err := json.Unmarshal([]byte(`{"title":"Guia"}`), &in); err != nil {
		t.Fatal(err)
	}
	if in.RequireForm != nil {
		t.Fatal("sem o campo, fica nil (o save grava ligado)")
	}
	if err := json.Unmarshal([]byte(`{"title":"Guia","requireForm":false}`), &in); err != nil || in.RequireForm == nil || *in.RequireForm {
		t.Fatalf("false explícito desliga: %v %v", in.RequireForm, err)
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

func TestFirstPublishedAtNaoVoltaAVazio(t *testing.T) {
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	first := now.Add(-48 * time.Hour)
	if got := firstPublishedAt(nil, false, now); got != nil {
		t.Errorf("rascunho novo: %v", got)
	}
	if got := firstPublishedAt(nil, true, now); got != now {
		t.Errorf("primeira publicação: %v", got)
	}
	if got := firstPublishedAt(&Material{}, true, now); got != now {
		t.Errorf("rascunho publicado agora: %v", got)
	}
	published := &Material{PublishedAt: &first}
	// Despublicar não apaga a data: é ela que trava o endereço.
	if got := firstPublishedAt(published, false, now); got != first {
		t.Errorf("despublicado: %v", got)
	}
	if got := firstPublishedAt(published, true, now); got != first {
		t.Errorf("republicado: %v", got)
	}
}

func TestUnlockPorLinkDoBannerNaoGastaOTeto(t *testing.T) {
	mod := New(nil, Deps{})
	r := httptest.NewRequest(http.MethodPost, "/api/public/materials/unlock", strings.NewReader(`{"token":"abc"}`))
	w := httptest.NewRecorder()
	mod.handleMaterialUnlock(w, r) // sem slug: recusa sem ir ao banco
	if w.Code != http.StatusNotFound {
		t.Fatalf("link sem material: %d", w.Code)
	}
	if mod.unlockFails.Full("", 1, mod.now()) {
		t.Fatal("link de acesso inválido não conta como código errado")
	}
}

func TestUnlockTetoDeErrosNaoDependeDoIP(t *testing.T) {
	mod := New(nil, Deps{}) // Allow libera tudo: só o teto global segura
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	mod.now = func() time.Time { return now }
	try := func(ip, code string) int {
		r := httptest.NewRequest(http.MethodPost, "/api/public/materials/unlock", strings.NewReader(`{"code":"`+code+`"}`))
		r.Header.Set("X-Forwarded-For", ip)
		w := httptest.NewRecorder()
		mod.handleMaterialUnlock(w, r)
		return w.Code
	}
	// Código curto demais é erro sem ir ao banco, e conta no teto.
	for i := 0; i < unlockFailuresPerMinute; i++ {
		if c := try(fmt.Sprintf("10.0.0.%d", i), "ab"); c != http.StatusNotFound {
			t.Fatalf("tentativa %d: %d", i, c)
		}
	}
	if c := try("10.9.9.9", "ab"); c != http.StatusTooManyRequests {
		t.Fatalf("passado o teto, outro IP deveria levar 429, levou %d", c)
	}
	now = now.Add(61 * time.Second)
	if c := try("10.9.9.9", "ab"); c != http.StatusNotFound {
		t.Fatalf("depois de um minuto a conferência volta, deu %d", c)
	}
}

func TestGaleriaPublicaSoResponeAGet(t *testing.T) {
	// A rota da galeria entra no mesmo mux das outras e recusa escrita antes de tocar no banco (db nil aqui).
	mux := http.NewServeMux()
	New(nil, Deps{}).Register(mux)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/public/materials", nil))
	if w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST na galeria deveria dar 405, deu %d", w.Code)
	}
}

func TestMaterialCardNaoLevaConteudo(t *testing.T) {
	// O card é a vitrine: nada de corpo, arquivo, link ou código, que só saem depois do formulário.
	b, err := json.Marshal(MaterialCard{Title: "Guia", Slug: "guia", Excerpt: "resumo", FileCount: 3, RequireForm: true})
	if err != nil {
		t.Fatal(err)
	}
	for _, proibido := range []string{"body", "bodyJson", "files", "links", "codes", "gateText", "updatedBy"} {
		if strings.Contains(string(b), `"`+proibido+`"`) {
			t.Errorf("o card da galeria não pode levar %q: %s", proibido, b)
		}
	}
	if !strings.Contains(string(b), `"fileCount":3`) {
		t.Errorf("o card precisa dizer quantos arquivos o material entrega: %s", b)
	}
}

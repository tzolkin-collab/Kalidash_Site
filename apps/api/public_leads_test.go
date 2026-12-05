package main

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestValidateLead(t *testing.T) {
	ok := leadInput{Name: "  Ana Souza ", Email: "ANA@Empresa.com", Phone: "(11) 99999-9999"}
	got, msg := validateLead(ok)
	if msg != "" || got.Email != "ana@empresa.com" || got.Name != "Ana Souza" || got.Source != "site" {
		t.Fatalf("válido rejeitado/normalizado errado: %+v %q", got, msg)
	}
	bad := map[string]leadInput{
		"sobrenome": {Name: "Ana", Email: "a@b.co", Phone: "11999999999"},
		"email":     {Name: "Ana Souza", Email: "ana@", Phone: "11999999999"},
		"telefone":  {Name: "Ana Souza", Email: "a@b.co", Phone: "123"},
		"sem tel":   {Name: "Ana Souza", Email: "a@b.co"},
		"news ruim": {Name: "Ana Souza", Email: "a@b.co", Phone: "123", Source: "blog-newsletter"},
	}
	if _, msg := validateLead(leadInput{Name: "Ana Souza", Email: "a@b.co", Source: "blog-newsletter"}); msg != "" {
		t.Errorf("newsletter sem WhatsApp deveria valer: %q", msg)
	}
	for name, in := range bad {
		if _, msg := validateLead(in); msg == "" {
			t.Errorf("%s: deveria falhar", name)
		}
	}
}

func TestCleanLimitsAndControl(t *testing.T) {
	if got := clean("a\x00b\x07c", 10); got != "abc" {
		t.Errorf("controle não removido: %q", got)
	}
	if got := clean("ççççç", 3); got != "ççç" {
		t.Errorf("corte em runes errado: %q", got)
	}
}

func TestAllowRate(t *testing.T) {
	now := time.Now()
	for i := 0; i < leadRatePerMin; i++ {
		if !allowRate("1.2.3.4", now) {
			t.Fatalf("tentativa %d deveria passar", i+1)
		}
	}
	if allowRate("1.2.3.4", now) {
		t.Error("excedeu o limite e passou")
	}
	if !allowRate("5.6.7.8", now) {
		t.Error("outro IP não deveria ser afetado")
	}
	if !allowRate("1.2.3.4", now.Add(61*time.Second)) {
		t.Error("janela deveria ter liberado")
	}
}

func TestOriginAllowed(t *testing.T) {
	list := []string{"https://kalidash.com.br", "https://*.vercel.app"}
	cases := map[string]bool{
		"https://kalidash.com.br":            true,
		"https://kalidash-site-x.vercel.app": true,
		"https://evil.com":                   false,
		"https://vercel.app.evil.com":        false,
		"http://kalidash-site-x.vercel.app":  false,
		"https://evilvercel.app":             false,
	}
	for o, want := range cases {
		if got := originAllowed(o, list); got != want {
			t.Errorf("%s: got %v want %v", o, got, want)
		}
	}
	if !originAllowed("https://qualquer.com", nil) {
		t.Error("sem configuração deve aceitar (dev)")
	}
}

// Caminhos do handler que não tocam o banco (validação, honeypot, origem, método).
func TestHandlePublicLeadNoDB(t *testing.T) {
	t.Setenv("ALLOWED_ORIGINS", "https://kalidash.com.br")
	t.Setenv("SITE_URL", "")
	do := func(method, origin, ip, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "/api/public/leads", strings.NewReader(body))
		req.Header.Set("X-Forwarded-For", ip)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		rec := httptest.NewRecorder()
		handlePublicLead(rec, req)
		return rec
	}
	if c := do("POST", "https://evil.com", "9.0.0.1", `{}`).Code; c != 403 {
		t.Errorf("origem ruim: %d", c)
	}
	if c := do("GET", "https://kalidash.com.br", "9.0.0.2", ``).Code; c != 405 {
		t.Errorf("método: %d", c)
	}
	if c := do("POST", "https://kalidash.com.br", "9.0.0.3", `{"name":"Ana","email":"x","phone":"1"}`).Code; c != 422 {
		t.Errorf("validação: %d", c)
	}
	if rec := do("POST", "https://kalidash.com.br", "9.0.0.4", `{"website":"http://spam"}`); rec.Code != 201 {
		t.Errorf("honeypot deve responder 201 sem gravar: %d", rec.Code)
	} else if !strings.Contains(rec.Body.String(), `"ignored":true`) {
		t.Errorf("honeypot deve avisar o site para não disparar conversão: %s", rec.Body.String())
	}
	big := `{"challenge":"` + strings.Repeat("x", leadBodyLimit) + `"}`
	if c := do("POST", "https://kalidash.com.br", "9.0.0.5", big).Code; c != 400 {
		t.Errorf("corpo grande: %d", c)
	}
	var last int
	for i := 0; i < leadRatePerMin+1; i++ {
		last = do("POST", "https://kalidash.com.br", "9.0.0.6", `{}`).Code
	}
	if last != 429 {
		t.Errorf("limite de taxa: %d", last)
	}
	if c := do("OPTIONS", "https://kalidash.com.br", "9.0.0.7", ``).Code; c != 204 {
		t.Errorf("preflight: %d", c)
	}
}

// A origem do material leva o slug do artigo; guia com slug longo não pode perder o material na validação.
func TestValidateLeadMantemSlugLongoDoMaterial(t *testing.T) {
	slug := "como-implementar-agentes-de-ia-na-operacao-comercial-sem-perder-o-controle"
	in, msg := validateLead(leadInput{Name: "Ana Souza", Email: "a@b.co", Source: "blog-newsletter-material-" + slug})
	if msg != "" {
		t.Fatal(msg)
	}
	if !in.Signup.IsMaterial() || in.Signup.Material != slug {
		t.Errorf("signup = %+v", in.Signup)
	}
}

// Passe do visitante: só completa o envio quando a regra do formulário do material deixa.
func TestReuseVisitorSegueARegraDoFormulario(t *testing.T) {
	oldLoad, oldRule := visitorPassLoad, skipRuleOf
	defer func() { visitorPassLoad, skipRuleOf = oldLoad, oldRule }()
	passes := map[string]visitorPass{
		"completo": {Name: "Ana Souza", Email: "ana@x.com", Phone: "11999999999"},
		"blog":     {Name: "Bia Lima", Email: "bia@x.com"},
	}
	visitorPassLoad = func(token string) (visitorPass, bool, error) { p, ok := passes[token]; return p, ok, nil }
	rule := ""
	skipRuleOf = func(string) (string, error) { return rule, nil }

	cases := []struct {
		rule, token string
		ok          bool
		source      string
	}{
		{"", "completo", false, ""},
		{"full", "completo", true, "site-material-guia"},
		{"full", "blog", false, ""},
		{"contact", "blog", true, "blog-newsletter-material-guia"},
		{"contact", "completo", true, "site-material-guia"},
		{"contact", "vencido", false, ""},
	}
	for _, c := range cases {
		rule = c.rule
		in := leadInput{Visitor: c.token, Source: "site-material-guia", Challenge: "x", Answers: []leadAnswer{{Label: "a", Value: "b"}}}
		ok, err := reuseVisitor(&in, "guia")
		if err != nil || ok != c.ok {
			t.Errorf("regra %q, passe %q: ok = %v, err = %v", c.rule, c.token, ok, err)
			continue
		}
		if !ok {
			continue
		}
		if in.Source != c.source || in.Email != passes[c.token].Email || !in.Reused || in.Challenge != "" || in.Answers != nil {
			t.Errorf("regra %q, passe %q: envio = %+v", c.rule, c.token, in)
		}
		if _, msg := validateLead(in); msg != "" {
			t.Errorf("regra %q, passe %q: o envio completado não passa na validação: %s", c.rule, c.token, msg)
		}
	}
}

func TestCleanAnswersTiraVaziasELimita(t *testing.T) {
	in := []leadAnswer{{Label: " Empresa ", Value: " Kalidash "}, {Label: "", Value: "x"}, {Label: "Cargo", Value: " "}}
	for i := 0; i < leadMaxAnswers+5; i++ {
		in = append(in, leadAnswer{Label: "p", Value: "r"})
	}
	out := cleanAnswers(in)
	if len(out) != leadMaxAnswers || out[0].Label != "Empresa" || out[0].Value != "Kalidash" {
		t.Errorf("respostas = %d, primeira = %+v", len(out), out[0])
	}
}

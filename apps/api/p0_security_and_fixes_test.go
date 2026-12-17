package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/text"
)

func TestOwnScopeNaoEscalaParaTagsENewsletter(t *testing.T) {
	seller := presetScopes(roleSeller)
	// Vendedor continua acessando os próprios leads e oportunidades.
	if !scopeSatisfied(seller, "leads:read", "/api/crm/leads") {
		t.Fatal("vendedor com leads:own deve acessar /api/crm/leads")
	}
	if !scopeSatisfied(seller, "leads:write", "/api/leads/opp-1") {
		t.Fatal("vendedor com opportunities:own deve acessar /api/leads/{id}")
	}
	// NUNCA pode escalar via opportunities:own para Tags ou Newsletter.
	for _, tc := range []struct{ scope, path string }{
		{"leads:read", "/api/tags"},
		{"leads:write", "/api/tags"},
		{"leads:write", "/api/tag-categories"},
		{"leads:read", "/api/email/newsletter/subscribers"},
	} {
		if scopeSatisfied(seller, tc.scope, tc.path) {
			t.Errorf("escalação de privilégio: Vendedor passou em %s %s", tc.scope, tc.path)
		}
	}
}

func TestPostJSONRedigeGA4APISecretEmErroDeRede(t *testing.T) {
	oldClient := trackingHTTP
	defer func() { trackingHTTP = oldClient }()
	trackingHTTP = &http.Client{
		Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
			return nil, &net.DNSError{Err: "no such host", Name: "www.google-analytics.com"}
		}),
	}
	secret := "SUPER_SECRET_GA4_TOKEN_12345"
	_, err := postJSON("https://www.google-analytics.com/mp/collect?measurement_id=G-TEST&api_secret="+secret, map[string]any{"ok": true})
	if err == nil {
		t.Fatal("esperava erro de rede")
	}
	if strings.Contains(err.Error(), secret) || strings.Contains(err.Error(), "api_secret") {
		t.Fatalf("GA4_API_SECRET vazou na mensagem de erro: %q", err.Error())
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestTextRenderBloqueiaJavascriptEmHref(t *testing.T) {
	out := text.Render(`<a href="{{link}}">Abrir</a> <p>{{nome}}</p>`, map[string]string{
		"link": "javascript:alert(1)",
		"nome": "<b>Carol</b>",
	}, true)
	if strings.Contains(strings.ToLower(out), "javascript:") {
		t.Fatalf("javascript: passou em href: %q", out)
	}
	if !strings.Contains(out, `&lt;b&gt;Carol&lt;/b&gt;`) {
		t.Fatalf("escape HTML padrão quebrou: %q", out)
	}
	okLink := text.Render(`<a href="{{link}}">Abrir</a>`, map[string]string{"link": "https://www.kalidash.com/a?b=1&c=2"}, true)
	if !strings.Contains(okLink, `href="https://www.kalidash.com/a?b=1&amp;c=2"`) {
		t.Fatalf("link https legítimo foi quebrado: %q", okLink)
	}
}

func TestParseMoneyAceitaFormatoUS_BR(t *testing.T) {
	cases := []struct {
		in   string
		want float64
	}{
		{"1,234.50", 1234.50},
		{"1.234,50", 1234.50},
		{"R$ 12.500,00", 12500.00},
		{"1234.5", 1234.50},
		{"12,50", 12.50},
		{"1,234", 1234.00},
	}
	for _, tc := range cases {
		got, ok := parseMoney(tc.in, false)
		if !ok || got == nil || *got != tc.want {
			t.Errorf("parseMoney(%q) = %v, %v; quer %.2f", tc.in, got, ok, tc.want)
		}
	}
}

func TestPrivateIPBloqueiaCGNATEReservados(t *testing.T) {
	for _, raw := range []string{"100.64.0.1", "100.127.255.254", "0.0.0.1", "198.18.0.1", "240.0.0.1", "127.0.0.1", "169.254.169.254"} {
		if !privateIP(net.ParseIP(raw)) {
			t.Errorf("privateIP(%s) deveria ser true", raw)
		}
	}
	if privateIP(net.ParseIP("8.8.8.8")) {
		t.Error("8.8.8.8 não é IP privado")
	}
}

func TestEvaluateJobStillWantedReavaliaCondicoesMesmoSemCancelOnAdvance(t *testing.T) {
	f := false
	step := funnelStep{
		ID:              "s1",
		Enabled:         true,
		CancelOnAdvance: &f,
		Conditions:      []stepCondition{{Field: "tag", Op: "has_tag", Value: "VIP"}},
	}
	now := time.Now()
	j := autoJob{CreatedAt: now, RunAt: now.Add(time.Hour), EntityKind: "lead"}
	ctx := autoEntityContext{Kind: "lead", Status: "ACTIVE", Tags: []string{"Comum"}}
	if reason := evaluateJobStillWanted(j, step, true, ctx); reason == "" {
		t.Fatal("esperava cancelamento quando condição deixou de bater após delay, mesmo com cancelOnAdvance=false")
	}
}

func TestMergeSubmissionPreservaUTMsDeAttribution(t *testing.T) {
	in := inboundLead{
		Custom: map[string]any{
			"via":         "formulário do site",
			"formSource":  "site-material-guia",
			"attribution": map[string]string{"utm_source": "instagram", "utm_campaign": "lancamento"},
		},
	}
	merged := mergeSubmission(map[string]any{}, in, time.Now())
	last, _ := merged["lastSubmission"].(map[string]any)
	if last["utm_source"] != "instagram" || last["utm_campaign"] != "lancamento" {
		t.Fatalf("UTMs perdidas em lastSubmission: %#v", last)
	}
}

func TestSpreadMaterialSettingsPreservaCamposNaoEnviados(t *testing.T) {
	cur := map[string]any{
		"settings": map[string]any{"gateTitle": "Antigo", "gateText": "Texto salvo", "buttonLabel": "Abrir"},
		"defaults": map[string]any{"gateTitle": "Padrão"},
	}
	spreadMaterialSettings(cur, map[string]any{"campos": map[string]any{"gateTitle": "Novo"}})
	if cur["gateTitle"] != "Novo" || cur["gateText"] != "Texto salvo" || cur["buttonLabel"] != "Abrir" {
		t.Fatalf("campos não enviados foram apagados: %#v", cur)
	}
	if _, has := cur["settings"]; has {
		t.Fatalf("wrapper settings não deveria sobrar no PUT: %#v", cur)
	}
}

func TestNewIDZeroPaddingMonotonico(t *testing.T) {
	prev := dbx.NewID("t")
	for i := 0; i < 20; i++ {
		cur := dbx.NewID("t")
		if len(cur) != len(prev) || cur <= prev {
			t.Fatalf("IDs não-monotônicos: prev=%q cur=%q", prev, cur)
		}
		prev = cur
	}
}

func TestTrustedInternalProxyExigeSegredoQuandoConfigurado(t *testing.T) {
	t.Setenv("REVALIDATE_SECRET", "segredo-prod-xyz")
	reqBad := httptest.NewRequest(http.MethodGet, "/api/public/links/abc123", nil)
	reqBad.Header.Set("X-Client-IP", "1.2.3.4")
	if trustedInternalProxy(reqBad) {
		t.Fatal("não deveria confiar em X-Client-IP sem X-Internal-Proxy-Secret")
	}
	reqOK := httptest.NewRequest(http.MethodGet, "/api/public/links/abc123", nil)
	reqOK.Header.Set("X-Internal-Proxy-Secret", "segredo-prod-xyz")
	if !trustedInternalProxy(reqOK) {
		t.Fatal("deveria confiar quando X-Internal-Proxy-Secret confere")
	}
}

package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"
)

// Sessões do site (site_sessions.go) sem banco: a junção dos eventos na sessão, o relógio, a origem e as regras da
// rota pública. A gravação com a linha travada fica para o teste com TEST_DSN.

func newTestSession(at time.Time) *siteSession {
	return &siteSession{ID: "sess_12345678", VisitorID: "vis_12345678", StartedAt: at, LastSeenAt: at, Origin: map[string]string{}, Step: "visita"}
}

func TestSessaoJuntaPaginasEventosEFunil(t *testing.T) {
	t0 := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	s := newTestSession(t0)
	ms := func(d time.Duration) int64 { return t0.Add(d).UnixMilli() }
	in := trackInput{Now: ms(2 * time.Minute), Events: []trackEvent{
		{Name: "page_view", T: ms(0), URL: "/blog/agentes?utm_source=Instagram&utm_medium=social&utm_campaign=Lançamento&email=a@b.com", Title: "Agentes | Kalidash", Referrer: "https://l.instagram.com/?u=x"},
		{Name: "scroll", T: ms(20 * time.Second), URL: "/blog/agentes", Data: map[string]any{"depth": 50}},
		{Name: "cta_click", T: ms(40 * time.Second), URL: "/blog/agentes", Data: map[string]any{"label": "Diagnóstico", "href": "/#diagnostico", "nome": "Fulano"}},
		{Name: "page_view", T: ms(60 * time.Second), URL: "/", Title: "Kalidash"},
		{Name: "form_start", T: ms(70 * time.Second), URL: "/", Data: map[string]any{"form": "diagnostico"}},
		{Name: "form_step", T: ms(90 * time.Second), URL: "/", Data: map[string]any{"form": "diagnostico", "step": "contato"}},
		{Name: "ping", T: ms(2 * time.Minute), URL: "/"},
		{Name: "evento_inventado", T: ms(2 * time.Minute), URL: "/"},
	}}
	if !s.apply(in, t0.Add(2*time.Minute)) {
		t.Fatal("apply deveria mudar a sessão")
	}
	if len(s.Pages) != 2 || s.Pages[0].Path != "/blog/agentes" || s.Pages[0].Title != "Agentes" || s.Pages[1].Path != "/" {
		t.Fatalf("páginas: %+v", s.Pages)
	}
	if s.Pages[0].Secs != 60 || s.Pages[1].Secs != 60 {
		t.Errorf("tempo nas páginas: %d e %d, quero 60 e 60", s.Pages[0].Secs, s.Pages[1].Secs)
	}
	if s.LandingPath != "/blog/agentes" || s.Referrer != "https://l.instagram.com/" {
		t.Errorf("entrada %q, referrer %q", s.LandingPath, s.Referrer)
	}
	if s.Origin["utm_source"] != "instagram" || s.Origin["utm_campaign"] != "lancamento" || s.Origin["email"] != "" {
		t.Errorf("origem: %v", s.Origin)
	}
	if s.Step != "formulario" || s.FormName != "diagnostico" || s.FormStep != "contato" || s.Converted != "" {
		t.Errorf("funil: passo %q, formulário %q/%q, conversão %q", s.Step, s.FormName, s.FormStep, s.Converted)
	}
	// page_view e ping não viram evento; o inventado é descartado; campo fora da lista (nome) não é gravado
	if len(s.Events) != 4 {
		t.Fatalf("eventos: %+v", s.Events)
	}
	if s.Events[1].Name != "cta_click" || s.Events[1].Data["nome"] != "" || s.Events[1].Data["label"] != "Diagnóstico" {
		t.Errorf("cta: %+v", s.Events[1])
	}
	if !s.LastSeenAt.Equal(t0.Add(2 * time.Minute)) {
		t.Errorf("última atividade %v", s.LastSeenAt)
	}

	// envio: o funil fecha e o lead fica ligado à sessão
	s.apply(trackInput{Events: []trackEvent{{Name: "lead", URL: "/", Data: map[string]any{"form": "diagnostico", "event_id": "evt_abc12345"}}}}, t0.Add(3*time.Minute))
	if s.Step != "enviou" || s.Converted != "lead" || s.LeadEventID != "evt_abc12345" {
		t.Errorf("depois do envio: %q %q %q", s.Step, s.Converted, s.LeadEventID)
	}
	// um CTA depois não faz o passo voltar
	s.apply(trackInput{Events: []trackEvent{{Name: "cta_click", URL: "/"}}}, t0.Add(4*time.Minute))
	if s.Step != "enviou" {
		t.Errorf("passo voltou para %q", s.Step)
	}
}

func TestSessaoOrigemDaPrimeiraCampanha(t *testing.T) {
	t0 := time.Now().UTC()
	s := newTestSession(t0)
	s.apply(trackInput{Events: []trackEvent{{Name: "page_view", URL: "/"}}}, t0)
	if hasCampaign(s.Origin) {
		t.Fatalf("sem campanha ainda: %v", s.Origin)
	}
	s.apply(trackInput{Events: []trackEvent{{Name: "page_view", URL: "/blog?gclid=abc"}}}, t0.Add(time.Second))
	if s.Origin["gclid"] != "1" {
		t.Fatalf("o clique de anúncio vira a origem: %v", s.Origin)
	}
	s.apply(trackInput{Events: []trackEvent{{Name: "page_view", URL: "/?utm_source=newsletter&utm_medium=email"}}}, t0.Add(2*time.Second))
	if s.Origin["utm_source"] != "" {
		t.Errorf("a primeira campanha fica: %v", s.Origin)
	}
}

func TestSessaoLimites(t *testing.T) {
	t0 := time.Now().UTC()
	s := newTestSession(t0)
	for i := 0; i < sessionMaxPages+20; i++ {
		s.apply(trackInput{Events: []trackEvent{
			{Name: "page_view", URL: "/p/" + string(rune('a'+i%26)) + string(rune('a'+i/26))},
			{Name: "cta_click", URL: "/"},
			{Name: "scroll", URL: "/"},
		}}, t0.Add(time.Duration(i)*time.Second))
	}
	if len(s.Pages) != sessionMaxPages || len(s.Events) != sessionMaxEvents {
		t.Errorf("limites: %d páginas, %d eventos", len(s.Pages), len(s.Events))
	}
	// tempo de aba esquecida para em 30 minutos
	s2 := newTestSession(t0)
	s2.apply(trackInput{Events: []trackEvent{{Name: "page_view", URL: "/"}}}, t0)
	s2.apply(trackInput{Events: []trackEvent{{Name: "ping", URL: "/"}}}, t0.Add(3*time.Hour))
	if s2.Pages[0].Secs != sessionMaxPageSec {
		t.Errorf("tempo na página %d", s2.Pages[0].Secs)
	}
}

func TestEventTime(t *testing.T) {
	arrived := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	now := int64(10_000_000)
	cases := []struct {
		t, now int64
		want   time.Time
	}{
		{now - 5000, now, arrived.Add(-5 * time.Second)},
		{now + 5000, now, arrived},                             // evento "no futuro": vale a chegada
		{now - 3_600_000, now, arrived.Add(-10 * time.Minute)}, // muito antigo: no máximo 10 min antes
		{0, now, arrived},
		{now, 0, arrived},
	}
	for _, c := range cases {
		if got := eventTime(c.t, c.now, arrived); !got.Equal(c.want) {
			t.Errorf("eventTime(%d, %d) = %v, quero %v", c.t, c.now, got, c.want)
		}
	}
}

func TestUserAgent(t *testing.T) {
	iphoneIG := "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0"
	if deviceOf(iphoneIG) != "celular" || browserOf(iphoneIG) != "Instagram (app)" {
		t.Errorf("iPhone no Instagram: %s / %s", deviceOf(iphoneIG), browserOf(iphoneIG))
	}
	win := "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"
	if deviceOf(win) != "computador" || browserOf(win) != "Edge" {
		t.Errorf("Windows Edge: %s / %s", deviceOf(win), browserOf(win))
	}
	for _, ua := range []string{"", "Googlebot/2.1", "facebookexternalhit/1.1", "WhatsApp/2.23", "Mozilla/5.0 HeadlessChrome/120"} {
		if !isBotUA(ua) {
			t.Errorf("%q deveria ser robô", ua)
		}
	}
	if isBotUA(win) || isBotUA(iphoneIG) {
		t.Error("navegador de gente marcado como robô")
	}
}

func TestOrigemEReferrer(t *testing.T) {
	u, _ := url.Parse("/?utm_source=Google&utm_medium=CPC&fbclid=xyz&outra=1")
	o := originOfURL(u)
	if o["utm_source"] != "google" || o["utm_medium"] != "cpc" || o["fbclid"] != "1" || len(o) != 3 {
		t.Errorf("origem: %v", o)
	}
	if got := cleanReferrer("https://www.google.com/search?q=meu+nome"); got != "https://www.google.com/search" {
		t.Errorf("referrer sem a busca: %q", got)
	}
	if cleanReferrer("javascript:alert(1)") != "" || cleanReferrer("não é url") != "" {
		t.Error("referrer inválido deveria sumir")
	}
}

func TestRotaPublicaDeSessoes(t *testing.T) {
	if sc, pub := routeScope(httptest.NewRequest("POST", "/api/public/track", nil)); !pub || sc != "" {
		t.Errorf("/api/public/track: %q %v", sc, pub)
	}
	for _, p := range []string{"/api/analytics/sessions", "/api/analytics/sessions/sess_12345678"} {
		if sc, pub := routeScope(httptest.NewRequest("GET", p, nil)); pub || sc != "analytics:read" {
			t.Errorf("%s: %q %v", p, sc, pub)
		}
	}

	post := func(body, ua string) int {
		r := httptest.NewRequest("POST", "/api/public/track", bytes.NewBufferString(body))
		r.RemoteAddr = "203.0.113.9:1234"
		if ua != "" {
			r.Header.Set("X-Client-User-Agent", ua)
		}
		w := httptest.NewRecorder()
		handlePublicTrack(w, r)
		return w.Code
	}
	chrome := "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
	if c := post(`{"sid":"curto","events":[{"name":"page_view","url":"/"}]}`, chrome); c != http.StatusBadRequest {
		t.Errorf("id de sessão inválido: %d", c)
	}
	if c := post(`{"sid":"sess_12345678","events":[{"name":"page_view","url":"/"}]}`, "Googlebot/2.1"); c != http.StatusNoContent {
		t.Errorf("robô: %d", c)
	}
	if c := post(`não é json`, chrome); c != http.StatusBadRequest {
		t.Errorf("corpo inválido: %d", c)
	}
	r := httptest.NewRequest("POST", "/api/public/track", bytes.NewBufferString(`{}`))
	r.Header.Set("Origin", "https://site-estranho.com")
	t.Setenv("ALLOWED_ORIGINS", "https://kalidash.com.br")
	w := httptest.NewRecorder()
	handlePublicTrack(w, r)
	if w.Code != http.StatusForbidden {
		t.Errorf("origem de fora: %d", w.Code)
	}
}

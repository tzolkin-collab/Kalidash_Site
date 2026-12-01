package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"testing"
	"time"
)

// Sessões do site contra um MySQL de verdade (TEST_DSN, só localhost; ver workflow_integration_test.go): cria a
// sessão no primeiro lote, junta o segundo, ignora presença de sessão desconhecida, lista e abre a ficha.
//
//	TEST_DSN='root:@tcp(127.0.0.1:3307)/kalidash_test' go test -run IntegrationSiteSessions -v .
func TestIntegrationSiteSessions(t *testing.T) {
	if os.Getenv("TEST_DSN") == "" {
		t.Skip("TEST_DSN não definido: teste de integração ignorado")
	}
	bothDSN(t, func(t *testing.T) {
		db.Exec("DROP TABLE IF EXISTS SiteSession")
		ensureSiteSessionSchema()
		ua := "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1"
		now := time.Now().UTC()

		if err := recordTrack(trackInput{SessionID: "sess_fantasma1", Events: []trackEvent{{Name: "ping", URL: "/"}}}, ua, now); err != nil {
			t.Fatal(err)
		}
		first := trackInput{SessionID: "sess_integra01", VisitorID: "vis_integra01", NewVisitor: true, Events: []trackEvent{
			{Name: "page_view", URL: "/?utm_source=instagram&utm_medium=social", Title: "Kalidash"},
			{Name: "form_start", URL: "/", Data: map[string]any{"form": "diagnostico"}},
		}}
		if err := recordTrack(first, ua, now); err != nil {
			t.Fatal(err)
		}
		second := trackInput{SessionID: "sess_integra01", VisitorID: "vis_integra01", Events: []trackEvent{
			{Name: "form_step", URL: "/", Data: map[string]any{"form": "diagnostico", "step": "contato"}},
			{Name: "ping", URL: "/"},
		}}
		if err := recordTrack(second, ua, now.Add(time.Minute)); err != nil {
			t.Fatal(err)
		}

		w := httptest.NewRecorder()
		handleSiteSessions(w, httptest.NewRequest("GET", "/api/analytics/sessions", nil))
		var list struct {
			Sessions []sessionSummary `json:"sessions"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || w.Code != 200 {
			t.Fatalf("lista: %d %s", w.Code, w.Body.String())
		}
		if len(list.Sessions) != 1 {
			t.Fatalf("a presença sem sessão não cria visita: %s", w.Body.String())
		}
		s := list.Sessions[0]
		if s.Device != "celular" || s.Origin["utm_source"] != "instagram" || s.Step != "formulario" || s.FormStep != "contato" ||
			!s.Live || s.DurationSecs < 59 || !s.NewVisitor {
			t.Errorf("sessão: %+v", s)
		}

		w = httptest.NewRecorder()
		handleSiteSession(w, httptest.NewRequest("GET", "/api/analytics/sessions/sess_integra01", nil))
		if w.Code != 200 {
			t.Fatalf("ficha: %d %s", w.Code, w.Body.String())
		}
		w = httptest.NewRecorder()
		handleSiteSession(w, httptest.NewRequest("GET", "/api/analytics/sessions/sess_naoexiste", nil))
		if w.Code != 404 {
			t.Errorf("ficha inexistente: %d", w.Code)
		}
	})
}

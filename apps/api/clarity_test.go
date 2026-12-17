package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"kalidash-logs/internal/platform/period"
)

func TestClarityTargetDay(t *testing.T) {
	at := func(s string) time.Time {
		v, err := time.ParseInLocation("2006-01-02 15:04", s, period.BRT)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	if _, ok := clarityTargetDay(at("2026-12-01 00:05")); ok {
		t.Fatal("logo depois da meia-noite espera: a janela de 24 h ainda pega o dia anterior")
	}
	// No meio do dia a janela de 24 h já cobre metade de hoje: não grava como ontem.
	if _, ok := clarityTargetDay(at("2026-12-01 14:00")); ok {
		t.Fatal("à tarde a foto de 24 h não é mais o dia de ontem")
	}
	for _, c := range []struct{ now, want string }{
		{"2026-12-01 00:10", "2026-11-30"},
		{"2026-01-01 03:00", "2025-12-31"},
		{"2026-01-01 03:59", "2025-12-31"},
	} {
		got, ok := clarityTargetDay(at(c.now))
		if !ok || got != c.want {
			t.Fatalf("%s: got %q %v, want %q", c.now, got, ok, c.want)
		}
	}
}

func TestClarityStatusError(t *testing.T) {
	for _, s := range []int{401, 403, 429, 500} {
		if clarityStatusError(s, []byte("x")) == nil {
			t.Fatalf("%d sem erro", s)
		}
	}
}

func TestHandleClarityUnconfigured(t *testing.T) {
	t.Setenv("CLARITY_API_TOKEN", "")
	rec := httptest.NewRecorder()
	handleClarity(rec, httptest.NewRequest(http.MethodGet, "/api/analytics/clarity", nil))
	if rec.Code != 200 || rec.Body.String() == "" || !strings.Contains(rec.Body.String(), `"configured":false`) {
		t.Fatalf("got %d %s", rec.Code, rec.Body.String())
	}
}

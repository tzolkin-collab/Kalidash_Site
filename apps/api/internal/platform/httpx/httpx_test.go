package httpx

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-sql-driver/mysql"
)

func TestErr(t *testing.T) {
	for _, c := range []struct {
		err    error
		status int
	}{
		{&mysql.MySQLError{Number: 1062}, http.StatusConflict},
		{fmt.Errorf("funil: %w", ErrNotFound), http.StatusNotFound},
		{fmt.Errorf("versão antiga: %w", ErrConflict), http.StatusConflict},
		{errors.New("qualquer"), http.StatusInternalServerError},
	} {
		rec := httptest.NewRecorder()
		Err(rec, c.err)
		if rec.Code != c.status {
			t.Errorf("%v: status %d, queria %d", c.err, rec.Code, c.status)
		}
		var body map[string]string
		if json.Unmarshal(rec.Body.Bytes(), &body) != nil || body["error"] == "" {
			t.Errorf("%v: corpo sem error: %s", c.err, rec.Body.String())
		}
	}
}

func TestIsDuplicateKey(t *testing.T) {
	if !IsDuplicateKey(errors.New("Error 1062: Duplicate entry 'x' for key 'slug'")) || IsDuplicateKey(nil) || IsDuplicateKey(errors.New("outro")) {
		t.Fatal("IsDuplicateKey errado")
	}
}

func TestClientIPTrustedProxyHops(t *testing.T) {
	req := func(xff, remote string) *http.Request {
		r := httptest.NewRequest(http.MethodPost, "/api/public/leads", nil)
		if xff != "" {
			r.Header.Set("X-Forwarded-For", xff)
		}
		r.RemoteAddr = remote
		return r
	}

	// Padrão (1 proxy confiável): ignora IP forjado à esquerda e usa o IP acrescentado pelo proxy.
	t.Setenv("TRUSTED_PROXY_HOPS", "")
	if got := ClientIP(req("1.2.3.4, 198.51.100.7", "10.0.0.2:1234")); got != "198.51.100.7" {
		t.Errorf("default hops=1 com spoofing: got %q, want 198.51.100.7", got)
	}
	if got := ClientIP(req("198.51.100.7", "10.0.0.2:1234")); got != "198.51.100.7" {
		t.Errorf("default hops=1 único IP: got %q, want 198.51.100.7", got)
	}

	// 2 proxies confiáveis (ex.: Cloudflare + Traefik).
	t.Setenv("TRUSTED_PROXY_HOPS", "2")
	if got := ClientIP(req("9.9.9.9, 198.51.100.7, 172.16.0.1", "10.0.0.2:1234")); got != "198.51.100.7" {
		t.Errorf("hops=2: got %q, want 198.51.100.7", got)
	}

	// 0 proxies confiáveis: ignora X-Forwarded-For completamente.
	t.Setenv("TRUSTED_PROXY_HOPS", "0")
	if got := ClientIP(req("1.2.3.4, 198.51.100.7", "203.0.113.9:54321")); got != "203.0.113.9" {
		t.Errorf("hops=0: got %q, want 203.0.113.9", got)
	}
}

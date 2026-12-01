package meta

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestGetClassificaOErro(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" || r.URL.Query().Get("access_token") != "" {
			t.Errorf("token fora do cabeçalho: %s", r.URL.RawQuery)
		}
		w.WriteHeader(400)
		_, _ = w.Write([]byte(`{"error":{"message":"Error validating access token","code":190,"error_subcode":463}}`))
	}))
	defer srv.Close()
	c := &Client{Base: srv.URL, Version: "v26.0", Token: "tok"}
	var out any
	err := c.Get(context.Background(), "me", url.Values{"fields": {"id"}}, &out)
	if !IsKind(err, KindAuth) || !strings.Contains(err.Error(), "Meta (190)") || !strings.Contains(err.Error(), "venceu") {
		t.Fatalf("erro: %v", err)
	}
	for code, want := range map[int]Kind{17: KindRateLimit, 10: KindPermission, 200: KindPermission, 100: KindInvalid, 2635: KindVersion, 1: KindOther} {
		if got := KindOf(code, 0); got != want {
			t.Errorf("código %d: %s, esperado %s", code, got, want)
		}
	}
}

func TestPagesSegueOProximoSemTokenELimita(t *testing.T) {
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("access_token") != "" {
			t.Errorf("token na query: %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{"data":[{"id":"1"}],"paging":{"next":"` + srv.URL + `/v26.0/x?access_token=segredo&after=y"}}`))
	}))
	defer srv.Close()
	c := &Client{Base: srv.URL, Version: "v26.0", Token: "tok", MaxPages: 3}
	n := 0
	err := c.Pages(context.Background(), "x", nil, func(json.RawMessage) error { n++; return nil })
	if err == nil || !strings.Contains(err.Error(), "incompleta") || n != 3 {
		t.Fatalf("limite: %v (%d itens)", err, n)
	}
}

func TestVersionFromEnv(t *testing.T) {
	t.Setenv("META_GRAPH_VERSION", "")
	t.Setenv("META_ADS_GRAPH_VERSION", "")
	if v, legacy := VersionFromEnv(); v != DefaultVersion || legacy {
		t.Errorf("padrão: %s %v", v, legacy)
	}
	t.Setenv("META_ADS_GRAPH_VERSION", "v27.0")
	if v, legacy := VersionFromEnv(); v != "v27.0" || !legacy {
		t.Errorf("nome antigo ainda vale, com aviso: %s %v", v, legacy)
	}
	t.Setenv("META_GRAPH_VERSION", "v28.0")
	if v, legacy := VersionFromEnv(); v != "v28.0" || legacy {
		t.Errorf("META_GRAPH_VERSION manda: %s %v", v, legacy)
	}
}

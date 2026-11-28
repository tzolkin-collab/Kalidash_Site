package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// O upload em si é testado nos módulos (internal/blog, internal/materials); aqui só a configuração do R2.
func TestConfigureStorage(t *testing.T) {
	t.Cleanup(func() { uploader = nil })
	if !configureStorage(storageConfig{Endpoint: "http://127.0.0.1:9", AccessKey: "AKTESTE", SecretKey: "segredo", Bucket: "kalidash-blog", PublicURL: "https://cdn.exemplo.com/"}) || uploader == nil {
		t.Fatal("configureStorage deveria aceitar o endpoint de teste")
	}
	if configureStorage(storageConfig{AccessKey: "a", SecretKey: "b", Bucket: "c", PublicURL: "d"}) || uploader != nil {
		t.Error("sem conta nem endpoint deve ficar desligado")
	}
}

func TestSlugAvailableExigeEscopoDoBlog(t *testing.T) {
	// slug-available cai na regra geral de /api/blog/: leitura -> blog:read, nunca pública.
	r := httptest.NewRequest(http.MethodGet, "/api/blog/slug-available?slug=x", nil)
	scope, public := routeScope(r)
	if scope != "blog:read" || public {
		t.Errorf("slug-available: scope=%q public=%v", scope, public)
	}
}

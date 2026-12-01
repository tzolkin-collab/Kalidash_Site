package blog

import (
	"bytes"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func postSource(t *testing.T, mod *Module, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/blog/image-source", strings.NewReader(body))
	rec := httptest.NewRecorder()
	mod.handleBlogImageSource(rec, req)
	return rec
}

// allowLoopback deixa o teste falar com o httptest (127.0.0.1), que a regra de verdade barra.
func allowLoopback(t *testing.T) {
	t.Helper()
	orig := publicIP
	publicIP = func(ip net.IP) bool { return ip.IsLoopback() || orig(ip) }
	t.Cleanup(func() { publicIP = orig })
}

func TestImageSourceBarraEnderecoInterno(t *testing.T) {
	// Sem a liberação do teste: o servidor local (o mesmo caso de 169.254.169.254, metadados da nuvem) é recusado.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(jpegBytes(10, 10)) }))
	defer srv.Close()
	mod := New(nil, Deps{})
	rec := postSource(t, mod, `{"url":"`+srv.URL+`/x.jpg"}`)
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "não pode ser aberto") {
		t.Fatalf("endereço interno deveria ser recusado: %d %q", rec.Code, rec.Body.String())
	}
	for _, ip := range []string{"127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fc00::1"} {
		if publicIP(net.ParseIP(ip)) {
			t.Errorf("%s deveria ser interno", ip)
		}
	}
	for _, ip := range []string{"104.16.0.1", "151.101.1.1", "2606:4700::1"} {
		if !publicIP(net.ParseIP(ip)) {
			t.Errorf("%s deveria ser público", ip)
		}
	}
}

func TestImageSourceDevolveImagem(t *testing.T) {
	allowLoopback(t)
	img := jpegBytes(40, 30)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/foto.jpg":
			w.Header().Set("Content-Type", "application/octet-stream") // o tipo vem do conteúdo, não do cabeçalho
			_, _ = w.Write(img)
		case "/redireciona":
			http.Redirect(w, r, "/foto.jpg", http.StatusFound)
		case "/pagina":
			_, _ = w.Write([]byte("<html><script>alert(1)</script></html>"))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	mod := New(nil, Deps{})

	for _, path := range []string{"/foto.jpg", "/redireciona"} {
		rec := postSource(t, mod, `{"url":"`+srv.URL+path+`"}`)
		if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/jpeg" || !bytes.Equal(rec.Body.Bytes(), img) {
			t.Errorf("%s: %d %q (%d bytes)", path, rec.Code, rec.Header().Get("Content-Type"), rec.Body.Len())
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s: a resposta não deve ficar em cache", path)
		}
	}
	if rec := postSource(t, mod, `{"url":"`+srv.URL+`/pagina"}`); rec.Code != http.StatusUnsupportedMediaType {
		t.Errorf("HTML não é imagem: %d", rec.Code)
	}
	if rec := postSource(t, mod, `{"url":"`+srv.URL+`/sumiu.jpg"}`); rec.Code != http.StatusBadGateway {
		t.Errorf("404 do outro lado: %d", rec.Code)
	}
}

func TestImageSourceRecusaPedidoRuim(t *testing.T) {
	mod := New(nil, Deps{})
	for _, body := range []string{`nada`, `{"url":"file:///etc/passwd"}`, `{"url":"ftp://x/y.jpg"}`, `{"url":"/relativo.jpg"}`, `{"url":"https://user:senha@exemplo.com/a.jpg"}`} {
		if rec := postSource(t, mod, body); rec.Code != http.StatusBadRequest {
			t.Errorf("%s: %d", body, rec.Code)
		}
	}
	req := httptest.NewRequest(http.MethodGet, "/api/blog/image-source?url=x", nil)
	rec := httptest.NewRecorder()
	mod.handleBlogImageSource(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("GET: %d", rec.Code)
	}
	limited := New(nil, Deps{Allow: func(string, int) bool { return false }})
	if rec := postSource(t, limited, `{"url":"https://exemplo.com/a.jpg"}`); rec.Code != http.StatusTooManyRequests {
		t.Errorf("limite por IP: %d", rec.Code)
	}
}

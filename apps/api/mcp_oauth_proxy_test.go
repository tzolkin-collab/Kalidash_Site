package main

import (
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Em produção o admin (Vercel) repassa a API no próprio endereço, e é esse endereço que a aba MCP mostra. Em 01/12 o
// claude.ai não conseguia registrar o conector: o 401 do /api/mcp apontava os metadados para o host do admin, mas o
// vercel.json só repassava /api e /auth, então /.well-known e /oauth davam 404 e o registro caía no /register padrão.

const proxyAdminHost = "admin.kalidash.test"

// viaAdmin simula a requisição repassada pela Vercel: o host público chega em X-Forwarded-Host.
func viaAdmin(r *http.Request) *http.Request {
	r.Host = "api.interna:8080"
	r.Header.Set("X-Forwarded-Host", proxyAdminHost)
	r.Header.Set("X-Forwarded-Proto", "https")
	return r
}

// pathOf devolve caminho e query de um endereço absoluto que a API anunciou, conferindo que é do host do admin.
func pathOf(t *testing.T, raw string) string {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host != proxyAdminHost {
		t.Fatalf("a API anunciou %q; devia ser https no host do admin (%s)", raw, proxyAdminHost)
	}
	return u.RequestURI()
}

// O caminho inteiro que o claude.ai percorre, partindo só do endereço copiado da aba MCP e sem PUBLIC_API_URL
// (como está em produção): cada endereço seguinte sai da resposta anterior e precisa continuar no host do admin.
func TestOAuthPeloProxyDoAdmin(t *testing.T) {
	e := setupOAuth(t)
	t.Setenv("PUBLIC_API_URL", "")

	// 1. a aba MCP mostra o endereço que a própria API calcula
	info := jsonBody(t, e.do(viaAdmin(e.asPerson(httptest.NewRequest(http.MethodGet, "/api/mcp/info", nil)))))
	server, _ := info["url"].(string)
	if server != "https://"+proxyAdminHost+"/api/mcp" {
		t.Fatalf("a aba MCP devia mostrar o endereço público do admin, mostrou %q", server)
	}

	// 2. sem credencial, o 401 diz onde estão os metadados do recurso
	w := e.do(viaAdmin(httptest.NewRequest(http.MethodPost, pathOf(t, server), strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize"}`))))
	m := regexp.MustCompile(`resource_metadata="([^"]+)"`).FindStringSubmatch(w.Header().Get("WWW-Authenticate"))
	if w.Code != http.StatusUnauthorized || m == nil {
		t.Fatalf("401 sem resource_metadata: %d %q", w.Code, w.Header().Get("WWW-Authenticate"))
	}

	// 3. metadados do recurso: o resource tem de ser o endereço usado (o SDK do MCP recusa outro host)
	pr := jsonBody(t, e.do(viaAdmin(httptest.NewRequest(http.MethodGet, pathOf(t, m[1]), nil))))
	if pr["resource"] != server {
		t.Fatalf("resource %v ≠ endereço do servidor %q", pr["resource"], server)
	}
	issuer := pr["authorization_servers"].([]any)[0].(string)

	// 4. metadados do servidor de autorização (RFC 8414): issuer igual ao anunciado
	as := jsonBody(t, e.do(viaAdmin(httptest.NewRequest(http.MethodGet, pathOf(t, issuer)+".well-known/oauth-authorization-server", nil))))
	if as["issuer"] != issuer {
		t.Fatalf("issuer %v ≠ servidor anunciado %q", as["issuer"], issuer)
	}
	if doc, _ := as["service_documentation"].(string); !strings.Contains(doc, "/#/") {
		t.Errorf("a documentação devia usar a rota por hash do admin (sem ela é 404 na Vercel): %q", doc)
	}

	// 5. registro dinâmico como o claude.ai faz (com segredo no corpo)
	redirect := "https://claude.ai/api/mcp/auth_callback"
	reg := `{"client_name":"Claude","redirect_uris":["` + redirect + `"],"grant_types":["authorization_code","refresh_token"],"response_types":["code"],"token_endpoint_auth_method":"client_secret_post"}`
	w = e.do(viaAdmin(httptest.NewRequest(http.MethodPost, pathOf(t, as["registration_endpoint"].(string)), strings.NewReader(reg))))
	if w.Code != http.StatusCreated {
		t.Fatalf("registro: %d %s", w.Code, w.Body.String())
	}
	client := jsonBody(t, w)
	clientID, secret := client["client_id"].(string), client["client_secret"].(string)

	// 6. autorização → consentimento no admin → código com iss igual ao issuer
	verifier := strings.Repeat("k", 64)
	q := url.Values{"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {redirect}, "state": {"st"},
		"code_challenge": {challengeOf(verifier)}, "code_challenge_method": {"S256"}, "resource": {server}, "scope": {"mcp"}}
	w = e.do(viaAdmin(httptest.NewRequest(http.MethodGet, pathOf(t, as["authorization_endpoint"].(string))+"?"+q.Encode(), nil)))
	if loc := w.Header().Get("Location"); w.Code != http.StatusFound || !strings.HasPrefix(loc, testAdminOrigin+"/autorizar-agente?") {
		t.Fatalf("authorize devia levar ao consentimento: %d %q", w.Code, loc)
	}
	params := map[string]string{}
	for k := range q {
		params[k] = q.Get(k)
	}
	body, _ := json.Marshal(map[string]any{"params": params, "approve": true})
	w = e.do(viaAdmin(e.asPerson(httptest.NewRequest(http.MethodPost, "/api/oauth/consent", strings.NewReader(string(body))))))
	if w.Code != http.StatusOK {
		t.Fatalf("consentimento: %d %s", w.Code, w.Body.String())
	}
	back, _ := url.Parse(jsonBody(t, w)["redirect"].(string))
	if back.Query().Get("iss") != issuer {
		t.Fatalf("iss %q ≠ issuer %q: o cliente recusaria o código (RFC 9207)", back.Query().Get("iss"), issuer)
	}

	// 7. token com client_secret_post e chamada MCP com o token
	form := url.Values{"grant_type": {"authorization_code"}, "code": {back.Query().Get("code")}, "client_id": {clientID},
		"client_secret": {secret}, "redirect_uri": {redirect}, "code_verifier": {verifier}, "resource": {server}}
	r := viaAdmin(httptest.NewRequest(http.MethodPost, pathOf(t, as["token_endpoint"].(string)), strings.NewReader(form.Encode())))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	w = e.do(r)
	if w.Code != http.StatusOK {
		t.Fatalf("token: %d %s", w.Code, w.Body.String())
	}
	r = viaAdmin(httptest.NewRequest(http.MethodPost, pathOf(t, server), strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","clientInfo":{"name":"claude-ai","version":"1"}}}`)))
	r.Header.Set("Authorization", "Bearer "+jsonBody(t, w)["access_token"].(string))
	if w = e.do(r); w.Code != http.StatusOK {
		t.Fatalf("initialize com o token: %d %s", w.Code, w.Body.String())
	}
}

// ---- vercel.json do admin ----

type vercelRewrite struct{ Source, Destination string }

// rewriteFor: a regra que atende o caminho (só as formas usadas no arquivo: exata ou "/prefixo/:path*").
func rewriteFor(rules []vercelRewrite, path string) (vercelRewrite, bool) {
	for _, rw := range rules {
		if prefix, ok := strings.CutSuffix(rw.Source, "/:path*"); ok {
			if path == prefix || strings.HasPrefix(path, prefix+"/") {
				return rw, true
			}
		} else if rw.Source == path {
			return rw, true
		}
	}
	return vercelRewrite{}, false
}

var routePattern = regexp.MustCompile(`HandleFunc\("(?:[A-Z]+ )?(/[^"]*)"`)

// Toda rota da API fora de /api e /auth (descoberta do OAuth, /oauth/*, /connect.js…) é chamada no endereço do admin,
// que é o que a aba MCP e o snippet do connect.js mostram. Sem rewrite ela dá 404 na Vercel, como o registro do MCP
// deu em 01/12. Este teste lê as rotas do código e exige uma regra para cada uma, apontando para o mesmo host da API.
func TestAdminVercelRepassaRotasDaAPI(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "admin", "vercel.json"))
	if os.IsNotExist(err) {
		t.Skip("sem apps/admin ao lado (API copiada sozinha, como no build do Docker)")
	}
	if err != nil {
		t.Fatal(err)
	}
	var cfg struct{ Rewrites []vercelRewrite }
	if err := json.Unmarshal(raw, &cfg); err != nil {
		t.Fatal(err)
	}
	apiRule, ok := rewriteFor(cfg.Rewrites, "/api/mcp")
	if !ok {
		t.Fatal("o vercel.json do admin não repassa /api")
	}
	apiHost := func(dest string) string { u, _ := url.Parse(dest); return u.Host }

	routes := map[string]bool{}
	err = filepath.WalkDir(".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && d.Name() == "node_modules" {
			return filepath.SkipDir
		}
		if d.IsDir() || !strings.HasSuffix(p, ".go") || strings.HasSuffix(p, "_test.go") {
			return nil
		}
		src, err := os.ReadFile(p)
		for _, m := range routePattern.FindAllStringSubmatch(string(src), -1) {
			routes[regexp.MustCompile(`\{[^}]*\}`).ReplaceAllString(m[1], "x")] = true
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if !routes["/oauth/register"] || !routes["/connect.js"] {
		t.Fatalf("a leitura das rotas falhou (achou %d)", len(routes))
	}
	for path := range routes {
		if strings.HasPrefix(path, "/api/") || strings.HasPrefix(path, "/auth/") {
			continue
		}
		rw, ok := rewriteFor(cfg.Rewrites, path)
		if !ok {
			t.Errorf("a rota %s da API não tem rewrite no apps/admin/vercel.json: no endereço do admin ela dá 404", path)
			continue
		}
		if apiHost(rw.Destination) != apiHost(apiRule.Destination) {
			t.Errorf("a rota %s vai para %s, mas /api vai para %s", path, rw.Destination, apiRule.Destination)
		}
	}
	// a tela de consentimento é uma rota de verdade (o OAuth redireciona para ela), não um hash
	if rw, ok := rewriteFor(cfg.Rewrites, "/autorizar-agente"); !ok || rw.Destination != "/index.html" {
		t.Error("/autorizar-agente precisa servir o index.html do admin")
	}
}

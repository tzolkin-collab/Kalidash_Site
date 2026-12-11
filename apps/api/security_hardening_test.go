package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestAntiCSRFSemOriginBloqueiaCrossSiteERefererEstranho(t *testing.T) {
	e := setupAuth(t)
	ck := e.login(e.member("a@kalidash.test", roleAdmin))

	// Sec-Fetch-Site: cross-site deve ser bloqueado mesmo sem Origin.
	if rec := e.do("POST", "/api/leads", ck, map[string]string{"Sec-Fetch-Site": "cross-site"}, ""); rec.Code != http.StatusForbidden {
		t.Errorf("POST com Sec-Fetch-Site cross-site: got %d, want 403", rec.Code)
	}

	// Referer de domínio externo sem Origin deve ser bloqueado.
	if rec := e.do("POST", "/api/leads", ck, map[string]string{"Referer": "https://malvado.test/pagina"}, ""); rec.Code != http.StatusForbidden {
		t.Errorf("POST com Referer estranho sem Origin: got %d, want 403", rec.Code)
	}

	// Referer do próprio admin sem Origin continua funcionando.
	if rec := e.do("POST", "/api/leads", ck, map[string]string{"Referer": testAdminOrigin + "/#/leads"}, ""); rec.Code != http.StatusOK {
		t.Errorf("POST com Referer do admin: got %d, want 200", rec.Code)
	}
}

func TestSecurityHeadersMiddleware(t *testing.T) {
	h := withSecurityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("X-Content-Type-Options: %q", rec.Header().Get("X-Content-Type-Options"))
	}
	if rec.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Errorf("Referrer-Policy: %q", rec.Header().Get("Referrer-Policy"))
	}
	if rec.Header().Get("X-Frame-Options") != "DENY" {
		t.Errorf("X-Frame-Options: %q", rec.Header().Get("X-Frame-Options"))
	}
}

func TestSellerBloqueadoEmRunsEEmailJobs(t *testing.T) {
	e := setupAuth(t)
	mux := http.NewServeMux()
	ok200 := enableCORS(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	mux.HandleFunc("/api/automations/status", ok200)
	mux.HandleFunc("/api/automations/runs", ok200)
	mux.HandleFunc("/api/email/jobs", ok200)
	mux.HandleFunc("/api/emails/test", ok200)
	h := withAuth(mux)

	call := func(method, path string, ck *http.Cookie) int {
		r := httptest.NewRequest(method, path, nil)
		r.Header.Set("Origin", testAdminOrigin)
		if ck != nil {
			r.AddCookie(ck)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		return rec.Code
	}

	seller := e.login(e.member("vend@kalidash.test", roleSeller))
	manager := e.login(e.member("ger@kalidash.test", roleManager))

	if code := call("GET", "/api/automations/runs", seller); code != http.StatusForbidden {
		t.Errorf("SELLER em GET /api/automations/runs: got %d, want 403", code)
	}
	if code := call("GET", "/api/email/jobs", seller); code != http.StatusForbidden {
		t.Errorf("SELLER em GET /api/email/jobs: got %d, want 403", code)
	}
	if code := call("GET", "/api/automations/status", seller); code != http.StatusOK {
		t.Errorf("SELLER em GET /api/automations/status: got %d, want 200", code)
	}
	if code := call("POST", "/api/emails/test", seller); code != http.StatusOK {
		t.Errorf("SELLER em POST /api/emails/test: got %d, want 200", code)
	}

	if code := call("GET", "/api/automations/runs", manager); code != http.StatusOK {
		t.Errorf("MANAGER em GET /api/automations/runs: got %d, want 200", code)
	}
	if code := call("GET", "/api/email/jobs", manager); code != http.StatusOK {
		t.Errorf("MANAGER em GET /api/email/jobs: got %d, want 200", code)
	}
}

func TestResolveNotifyRecipientsIsolamento(t *testing.T) {
	e := setupAuth(t)
	adm := e.member("adm@kalidash.test", roleAdmin)
	ger := e.member("ger@kalidash.test", roleManager)
	s1 := e.member("s1@kalidash.test", roleSeller)
	s2 := e.member("s2@kalidash.test", roleSeller)

	// Responsável do registro sem dono -> vai só para ADMIN/MANAGER, nunca para SELLER nem broadcast "".
	recs, _, err := resolveNotifyRecipients("Responsável do registro", autoEntityContext{})
	if err != nil {
		t.Fatalf("sem dono: %v", err)
	}
	got := map[string]bool{}
	for _, id := range recs {
		got[id] = true
	}
	if !got[adm.ID] || !got[ger.ID] || got[s1.ID] || got[s2.ID] || got[""] {
		t.Errorf("sem dono vazou para seller ou broadcast: %v", recs)
	}

	// Toda a equipe em lead do s1 -> vai para ADMIN/MANAGER + s1, nunca para s2 nem "".
	recs, _, err = resolveNotifyRecipients("Toda a equipe", autoEntityContext{OwnerID: s1.ID, OwnerName: s1.Name})
	if err != nil {
		t.Fatalf("equipe: %v", err)
	}
	got = map[string]bool{}
	for _, id := range recs {
		got[id] = true
	}
	if !got[adm.ID] || !got[ger.ID] || !got[s1.ID] || got[s2.ID] || got[""] {
		t.Errorf("equipe deveria isolar s2: %v", recs)
	}

	// Membro inexistente -> erro permanente em vez de virar broadcast global.
	if _, _, err := resolveNotifyRecipients("nao-existe@kalidash.test", autoEntityContext{}); err == nil {
		t.Error("membro inexistente deveria retornar erro em vez de broadcast")
	}
}

func TestInboundSecretCifradoEOmitidoNaListagem(t *testing.T) {
	t.Setenv("DATA_KEY", strings.Repeat("a", 64))
	plain := newSecret()
	plainCol, encCol := encryptInboundSecret(plain)
	if plainCol != "" {
		t.Fatalf("com DATA_KEY, coluna plain deve ficar vazia; got %q", plainCol)
	}
	encStr, ok := encCol.(string)
	if !ok || encStr == "" || encStr == plain {
		t.Fatalf("esperava segredo cifrado; got %v", encCol)
	}
	dec, err := decryptDoc(encStr)
	if err != nil || dec != plain {
		t.Fatalf("decryptDoc falhou: %v (got %q)", err, dec)
	}
	red := redactedInbound(inboundWebhook{ID: "ih_1", Token: "in_abc", Secret: plain})
	if red.Secret != "" {
		t.Errorf("redactedInbound deveria limpar Secret; got %q", red.Secret)
	}
}

func TestMCPConnectionsFiltraPorMembro(t *testing.T) {
	e := setupAuth(t)
	origOAuth := oauthDB
	mem := newMemOAuth()
	oauthDB = mem
	t.Cleanup(func() { oauthDB = origOAuth })

	m1 := e.member("m1@kalidash.test", roleSeller)
	m1.Scopes = append(m1.Scopes, "mcp:use")
	m2 := e.member("m2@kalidash.test", roleManager) // tem keys:manage
	now := time.Now()
	_ = mem.CreateClient(oauthClient{ID: "c1", Name: "Claude", RedirectURIs: []string{"https://claude.ai/cb"}, CreatedAt: now})
	_ = mem.CreateGrant(oauthGrant{ID: "g1", ClientID: "c1", MemberID: m1.ID, AccessHash: "a1", RefreshHash: "r1", AccessExpiresAt: now.Add(time.Hour), RefreshExpiresAt: now.Add(24 * time.Hour), CreatedAt: now})
	_ = mem.CreateGrant(oauthGrant{ID: "g2", ClientID: "c1", MemberID: m2.ID, AccessHash: "a2", RefreshHash: "r2", AccessExpiresAt: now.Add(time.Hour), RefreshExpiresAt: now.Add(24 * time.Hour), CreatedAt: now})

	// Usuário sem keys:manage vê só a própria conexão.
	req1 := httptest.NewRequest(http.MethodGet, "/api/mcp/connections", nil)
	req1 = req1.WithContext(withPrincipal(req1.Context(), m1))
	rec1 := httptest.NewRecorder()
	handleMCPConnections(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("m1 status %d: %s", rec1.Code, rec1.Body.String())
	}
	var got1 []oauthGrant
	_ = json.Unmarshal(rec1.Body.Bytes(), &got1)
	if len(got1) != 1 || got1[0].ID != "g1" {
		t.Errorf("m1 deveria ver só g1; got %+v", got1)
	}

	// Usuário com keys:manage vê todas.
	req2 := httptest.NewRequest(http.MethodGet, "/api/mcp/connections", nil)
	req2 = req2.WithContext(withPrincipal(req2.Context(), m2))
	rec2 := httptest.NewRecorder()
	handleMCPConnections(rec2, req2)
	var got2 []oauthGrant
	_ = json.Unmarshal(rec2.Body.Bytes(), &got2)
	if len(got2) != 2 {
		t.Errorf("m2 (keys:manage) deveria ver 2 conexões; got %d", len(got2))
	}
}

func TestHandleNotesValidacaoELimite(t *testing.T) {
	t.Setenv("AUTH_API", "")

	// Corpo acima de 64 KB -> 400.
	big := `{"opportunityId":"opp1","content":"` + strings.Repeat("x", 70<<10) + `"}`
	rec := httptest.NewRecorder()
	handleNotes(rec, httptest.NewRequest(http.MethodPost, "/api/leads/notes?opportunityId=opp1", strings.NewReader(big)))
	if rec.Code != http.StatusBadRequest {
		t.Errorf("nota > 64KB: got %d, want 400", rec.Code)
	}

	// Conteúdo vazio -> 422.
	rec = httptest.NewRecorder()
	handleNotes(rec, httptest.NewRequest(http.MethodPost, "/api/leads/notes?opportunityId=opp1", strings.NewReader(`{"content":"   "}`)))
	if rec.Code != http.StatusUnprocessableEntity {
		t.Errorf("nota vazia: got %d, want 422", rec.Code)
	}

	// Tipo inválido -> 422.
	rec = httptest.NewRecorder()
	handleNotes(rec, httptest.NewRequest(http.MethodPost, "/api/leads/notes?opportunityId=opp1", strings.NewReader(`{"content":"ok","type":"DROP_TABLE"}`)))
	if rec.Code != http.StatusUnprocessableEntity {
		t.Errorf("tipo inválido: got %d, want 422", rec.Code)
	}
}

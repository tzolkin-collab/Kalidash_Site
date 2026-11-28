package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// stubHubspot troca o cliente HTTP do HubSpot pelo handler dado e devolve as chamadas feitas.
func stubHubspot(t *testing.T, h func(method, path string, body map[string]any) (int, string)) *[]string {
	t.Helper()
	t.Setenv("HUBSPOT_TOKEN", "pat-teste")
	calls := []string{}
	old := hubspotDo
	hubspotDo = func(method, path string, body any) (int, []byte, error) {
		calls = append(calls, method+" "+path)
		var m map[string]any
		if body != nil {
			raw, _ := json.Marshal(body)
			_ = json.Unmarshal(raw, &m)
		}
		st, out := h(method, path, m)
		return st, []byte(out), nil
	}
	t.Cleanup(func() {
		hubspotDo = old
		hubspotPropsOnce.Lock()
		hubspotPropsOnce.done, hubspotPropsOnce.err = false, ""
		hubspotPropsOnce.Unlock()
	})
	return &calls
}

func TestLeadHubspotProps(t *testing.T) {
	now := time.Date(2026, 11, 28, 15, 4, 5, 0, time.UTC)
	in := inboundLead{Name: "  Ana Maria Souza ", Phone: "11 99999-0000", Custom: map[string]any{
		"formSource":  "blog-newsletter-material-guia-crm",
		"attribution": map[string]any{"utm_source": "instagram", "utm_campaign": "black"},
	}, EmailEvent: "newsletter.inscrito"}
	p := leadHubspotProps(in, "l_1", "Vendas", "Novo", now)
	want := map[string]string{
		"firstname": "Ana", "lastname": "Maria Souza", "phone": "11 99999-0000", "kalidash_lead_id": "l_1",
		"kalidash_funil": "Vendas", "kalidash_etapa": "Novo", "kalidash_origem": "blog-newsletter-material-guia-crm",
		"kalidash_material": "guia-crm", "kalidash_utm_source": "instagram", "kalidash_utm_campaign": "black",
		"kalidash_newsletter_em": "2026-11-28T15:04:05.000Z",
	}
	for k, v := range want {
		if p[k] != v {
			t.Errorf("%s = %q, quero %q", k, p[k], v)
		}
	}
	if _, ok := p["kalidash_lead_em"]; ok {
		t.Error("inscrição na newsletter não deve preencher kalidash_lead_em")
	}
	if _, ok := p["kalidash_utm_medium"]; ok {
		t.Error("valor vazio não deve ir (apagaria o que está no HubSpot)")
	}

	lead := leadHubspotProps(inboundLead{Name: "Bruno", Project: Project{SourceName: "Site"}}, "l_2", "", "", now)
	if lead["kalidash_lead_em"] == "" || lead["kalidash_origem"] != "Site" || lead["lastname"] != "" {
		t.Errorf("lead do site: %v", lead)
	}
}

func TestEnsureHubspotPropertiesCriaSoAsQueFaltam(t *testing.T) {
	created := []string{}
	calls := stubHubspot(t, func(method, path string, body map[string]any) (int, string) {
		switch {
		case method == "GET":
			return 200, `{"results":[{"name":"email"},{"name":"kalidash_lead_em"}]}`
		case strings.HasSuffix(path, "/groups"):
			return 409, `{"message":"exists"}`
		default:
			created = append(created, body["name"].(string))
			return 201, `{}`
		}
	})
	if err := ensureHubspotProperties(); err != nil {
		t.Fatal(err)
	}
	if len(created) != len(hubspotProps)-1 {
		t.Fatalf("criou %d propriedades, quero %d", len(created), len(hubspotProps)-1)
	}
	for _, n := range created {
		if n == "kalidash_lead_em" {
			t.Fatal("recriou uma propriedade que já existia")
		}
	}
	before := len(*calls)
	if err := ensureHubspotProperties(); err != nil || len(*calls) != before {
		t.Fatal("a segunda chamada não deve falar com o HubSpot")
	}
}

func TestUpsertHubspotContactSemCicloDeVida(t *testing.T) {
	bodies := []map[string]any{}
	stubHubspot(t, func(method, path string, body map[string]any) (int, string) {
		bodies = append(bodies, body)
		props := body["inputs"].([]any)[0].(map[string]any)["properties"].(map[string]any)
		if _, ok := props["lifecyclestage"]; ok {
			return 400, `{"message":"Property values were not valid: lifecyclestage cannot move backwards"}`
		}
		return 200, `{"results":[{"id":"901"}]}`
	})
	id, err := upsertHubspotContact("ana@ex.com", map[string]string{"lifecyclestage": "customer", "kalidash_cliente_em": "x"})
	if err != nil || id != "901" {
		t.Fatalf("id=%q err=%v", id, err)
	}
	if len(bodies) != 2 {
		t.Fatalf("quero 2 tentativas, foram %d", len(bodies))
	}
	in := bodies[0]["inputs"].([]any)[0].(map[string]any)
	if in["idProperty"] != "email" || in["id"] != "ana@ex.com" {
		t.Fatalf("upsert precisa ser por e-mail: %v", in)
	}
}

func TestHubspotErr(t *testing.T) {
	if e := hubspotErr("x", 401, nil); e.Retryable || !strings.Contains(e.Msg, "pat-") {
		t.Errorf("401: %+v", e)
	}
	if e := hubspotErr("x", 403, []byte(`{"category":"MISSING_SCOPES","message":"needs crm.schemas.contacts.write"}`)); e.Retryable || !strings.Contains(e.Msg, "escopo") {
		t.Errorf("403: %+v", e)
	}
	if e := hubspotErr("x", 429, nil); !e.Retryable {
		t.Error("429 deve tentar de novo")
	}
	if e := hubspotErr("x", 400, []byte(`{"message":"Invalid email"}`)); e.Retryable || !strings.Contains(e.Msg, "Invalid email") {
		t.Errorf("400: %+v", e)
	}
}

func TestHubspotStatusSemToken(t *testing.T) {
	t.Setenv("HUBSPOT_TOKEN", "")
	rec := httptest.NewRecorder()
	handleHubspotStatus(rec, httptest.NewRequest(http.MethodGet, "/api/hubspot/status", nil))
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if rec.Code != 200 || out["configured"] != false {
		t.Fatalf("%d %v", rec.Code, out)
	}
	if props, _ := out["properties"].([]any); len(props) != len(hubspotProps) {
		t.Fatal("a tela precisa da lista de propriedades mesmo sem token")
	}
}

func TestEnqueueHubspotSemTokenNaoGrava(t *testing.T) {
	t.Setenv("HUBSPOT_TOKEN", "")
	if err := enqueueHubspot(nil, "lead.criado", "a@b.com", nil, false, time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestHubspotEmailRef(t *testing.T) {
	for in, want := range map[string]bool{"hs:12345": true, "hs:": false, "hs:abc": false, "tpl_1": false, "": false} {
		if _, ok := hubspotEmailRef(in); ok != want {
			t.Errorf("%q: %v", in, ok)
		}
	}
}

func TestHubspotSendJob(t *testing.T) {
	var got map[string]any
	var path string
	stubHubspot(t, func(method, p string, body map[string]any) (int, string) {
		path, got = p, body
		return 200, `{"statusId":"st-1","status":"PENDING"}`
	})
	id, err := hubspotSendJob("777", "ana@ex.com", map[string]string{"email": "ana@ex.com", "nome": "Ana Souza", "primeiro_nome": "Ana", "oportunidade": ""})
	if err != nil || id != "st-1" {
		t.Fatalf("id=%q err=%v", id, err)
	}
	if path != "/marketing/v3/transactional/single-email/send" || got["emailId"] != float64(777) {
		t.Fatalf("%s %v", path, got)
	}
	custom := got["customProperties"].(map[string]any)
	if custom["primeiro_nome"] != "Ana" || custom["email"] != nil || custom["oportunidade"] != nil {
		t.Fatalf("customProperties: %v", custom)
	}
	if got["contactProperties"].(map[string]any)["lastname"] != "Souza" {
		t.Fatalf("contactProperties: %v", got["contactProperties"])
	}
}

func TestHubspotSendJobSemComplemento(t *testing.T) {
	stubHubspot(t, func(string, string, map[string]any) (int, string) {
		return 403, `{"category":"MISSING_SCOPES","message":"requires transactional-email"}`
	})
	_, err := hubspotSendJob("777", "ana@ex.com", nil)
	se, ok := err.(*sendError)
	if !ok || se.Retryable || !strings.Contains(se.Msg, "transacional") {
		t.Fatalf("%v", err)
	}
}

func TestHubspotEmailsLista(t *testing.T) {
	stubHubspot(t, func(method, p string, _ map[string]any) (int, string) {
		if !strings.HasPrefix(p, "/marketing/v3/emails?") {
			t.Errorf("caminho %s", p)
		}
		return 200, `{"results":[{"id":"55","name":"Boas-vindas","subject":"Oi {{ custom.primeiro_nome }}","state":"PUBLISHED","subcategory":"transactional"}]}`
	})
	rec := httptest.NewRecorder()
	handleHubspotEmails(rec, httptest.NewRequest(http.MethodGet, "/api/hubspot/emails", nil))
	var out []hubspotEmailDTO
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	if rec.Code != 200 || len(out) != 1 || out[0].ID != "55" || out[0].Type != "transactional" || !out[0].Published {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
}

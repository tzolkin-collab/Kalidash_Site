package hubspot

import (
	"context"
	"encoding/json"
	"errors"
	"kalidash-logs/internal/platform/mail"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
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
	mod.handleHubspotStatus(rec, httptest.NewRequest(http.MethodGet, "/api/hubspot/status", nil))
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
	if err := Enqueue(nil, "lead.criado", "a@b.com", nil, false, time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestHubspotEmailRef(t *testing.T) {
	for in, want := range map[string]bool{"hs:12345": true, "hs:": false, "hs:abc": false, "tpl_1": false, "": false} {
		if _, ok := EmailRef(in); ok != want {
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
	id, err := SendJob("777", "ana@ex.com", map[string]string{"email": "ana@ex.com", "nome": "Ana Souza", "primeiro_nome": "Ana", "oportunidade": ""})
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
	_, err := SendJob("777", "ana@ex.com", nil)
	se, ok := err.(*mail.SendError)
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

func TestHubspotSendJobSemRespostaNaoRepete(t *testing.T) {
	t.Setenv("HUBSPOT_TOKEN", "pat-teste")
	old := hubspotDo
	t.Cleanup(func() { hubspotDo = old })
	for _, tc := range []struct {
		name      string
		err       error
		retryable bool
	}{
		{"timeout depois de o pedido sair", &transportError{mayHaveArrived: true}, false},
		{"conexão nem abriu", &transportError{mayHaveArrived: false}, true},
	} {
		hubspotDo = func(string, string, any) (int, []byte, error) { return 0, nil, tc.err }
		_, err := SendJob("777", "ana@ex.com", nil)
		if mail.Retryable(err) != tc.retryable {
			t.Errorf("%s: retryable=%v, quero %v (%v)", tc.name, mail.Retryable(err), tc.retryable, err)
		}
	}
}

func TestIsDialError(t *testing.T) {
	dial := &url.Error{Op: "Post", URL: "https://api.hubapi.com", Err: &net.OpError{Op: "dial", Net: "tcp", Err: errors.New("connection refused")}}
	read := &url.Error{Op: "Post", URL: "https://api.hubapi.com", Err: &net.OpError{Op: "read", Net: "tcp", Err: errors.New("i/o timeout")}}
	if !isDialError(dial) || isDialError(read) || isDialError(context.DeadlineExceeded) {
		t.Fatalf("dial=%v read=%v deadline=%v", isDialError(dial), isDialError(read), isDialError(context.DeadlineExceeded))
	}
}

func TestWithoutNewerKeys(t *testing.T) {
	props := map[string]string{"kalidash_etapa": "Novo", "kalidash_funil": "Vendas", "kalidash_origem": "site"}
	newer := []map[string]string{{"kalidash_etapa": "Ganho", "lifecyclestage": "customer"}, {"kalidash_funil": "Vendas"}}
	got := withoutNewerKeys(props, newer)
	if len(got) != 1 || got["kalidash_origem"] != "site" {
		t.Fatalf("%v", got)
	}
	if props["kalidash_etapa"] != "Novo" {
		t.Fatal("não pode mexer no mapa original")
	}
	if same := withoutNewerKeys(props, nil); len(same) != 3 {
		t.Fatalf("sem jobs mais novos: %v", same)
	}
}

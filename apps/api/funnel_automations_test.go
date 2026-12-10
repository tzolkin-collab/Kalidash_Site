package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"kalidash-logs/internal/automations"
)

// Partes puras das automações de funil e dos webhooks (sem banco). O fluxo inteiro, com MySQL, fica em
// funnel_automations_integration_test.go (TEST_DSN).

func TestMatchingSteps(t *testing.T) {
	act := []stepAction{{ID: "a1", ActionID: "email.enviar", Detail: "et_1"}}
	steps := []funnelStep{
		{ID: "s1", Key: "k1", Phase: "sale", Name: "Ganho", TriggerID: "oportunidade.ganha", Actions: act, Enabled: true},
		{ID: "s2", Key: "k2", Phase: "sale", Name: "Desligado", TriggerID: "oportunidade.ganha", Actions: act},
		{ID: "s3", Key: "k3", Phase: "sale", Name: "Só em Negociação", TriggerID: "oportunidade.mudou_de_etapa", StageID: "q4:neg", Actions: act, Enabled: true},
		{ID: "s4", Key: "k1", Phase: "sale", Name: "Cópia do mesmo passo", TriggerID: "oportunidade.ganha", Actions: act, Enabled: true},
		{ID: "s5", Key: "k5", Phase: "post-sale", Name: "Campo", TriggerID: "oportunidade.ganha", FieldKey: "cnpj", OnlyIfEmpty: true, Actions: act, Enabled: true},
		{ID: "s6", Key: "k1", Phase: "post-sale", Name: "Mesma chave, outra fase", TriggerID: "oportunidade.ganha", Actions: act, Enabled: true},
	}
	names := func(ss []funnelStep) string {
		var out []string
		for _, s := range ss {
			out = append(out, s.ID)
		}
		return strings.Join(out, ",")
	}
	if got := names(matchingSteps(steps, funnelEvent{Event: "oportunidade.ganha", StageID: "q4:ganho"})); got != "s1,s6" {
		t.Errorf("ganho: %s", got)
	}
	if got := names(matchingSteps(steps, funnelEvent{Event: "oportunidade.mudou_de_etapa", StageID: "q4:neg"})); got != "s3" {
		t.Errorf("etapa certa: %s", got)
	}
	if got := names(matchingSteps(steps, funnelEvent{Event: "oportunidade.mudou_de_etapa", StageID: "q4:ass"})); got != "" {
		t.Errorf("outra etapa: %s", got)
	}
}

func TestJobKeyUmaVezPorEtapa(t *testing.T) {
	s := funnelStep{ID: "s1"}
	a := stepAction{ID: "a1"}
	k1 := jobKey("q4", s, a, funnelEvent{Event: "oportunidade.mudou_de_etapa", StageID: "q4:neg", EntityKind: "opportunity", EntityID: "opp1"})
	k2 := jobKey("q4", s, a, funnelEvent{Event: "oportunidade.mudou_de_etapa", StageID: "q4:neg", EntityKind: "opportunity", EntityID: "opp1"})
	k3 := jobKey("q4", s, a, funnelEvent{Event: "oportunidade.mudou_de_etapa", StageID: "q4:ass", EntityKind: "opportunity", EntityID: "opp1"})
	if k1 != k2 || k1 == k3 {
		t.Errorf("chaves: %q %q %q", k1, k2, k3)
	}
	if len(jobKey(strings.Repeat("p", 300), s, a, funnelEvent{})) > 255 {
		t.Error("a chave passa da coluna")
	}
}

func TestTemplateRef(t *testing.T) {
	cases := []struct{ in, id, name string }{
		{"et_abc123", "et_abc123", ""},
		{"hs:12345", "hs:12345", ""},
		{"Modelo: Boas-vindas ao cliente", "", "Boas-vindas ao cliente"},
		{"Follow-up Reunião", "", "Follow-up Reunião"},
	}
	for _, c := range cases {
		id, name := templateRef(c.in)
		if id != c.id || name != c.name {
			t.Errorf("%q → %q %q", c.in, id, name)
		}
	}
}

func TestServerActionsCobremOCatalogoDoAdmin(t *testing.T) {
	// As ações que mexem no registro e o pós-venda precisam rodar no servidor; as de "Fontes" (criar lead etc.)
	// são o papel do webhook de entrada.
	for _, id := range []string{"email.enviar", "webhook.chamar", "tarefa.criar", "oportunidade.mover", "oportunidade.abrir"} {
		if serverActions[id] == "" {
			t.Errorf("%s deveria rodar no servidor", id)
		}
	}
}

func TestLookupPath(t *testing.T) {
	var data any
	_ = json.Unmarshal([]byte(`{"data":{"buyer":{"Email":"Ana@X.com","name":"Ana"},"items":[{"price":10.5},{"price":"20"}]},"ok":true,"n":null}`), &data)
	cases := map[string]string{
		"data.buyer.email":   "Ana@X.com", // sem diferença de maiúsculas
		"data.buyer.name":    "Ana",
		"data.items.0.price": "10.5",
		"data.items.1.price": "20",
		"data.items.9.price": "",
		"ok":                 "true",
		"n":                  "",
		"data.buyer":         "",
		"":                   "",
	}
	for path, want := range cases {
		if got := lookupPath(data, path); got != want {
			t.Errorf("%q → %q, queria %q", path, got, want)
		}
	}
}

func TestParseMoney(t *testing.T) {
	cases := []struct {
		in    string
		cents bool
		want  float64
		ok    bool
		null  bool
	}{
		{"1234.5", false, 1234.5, true, false},
		{"1.234,50", false, 1234.5, true, false},
		{"R$ 197,00", false, 197, true, false},
		{"19700", true, 197, true, false},
		{"", false, 0, true, true},
		{"abc", false, 0, false, true},
		{"-5", false, 0, false, true},
	}
	for _, c := range cases {
		v, ok := parseMoney(c.in, c.cents)
		if ok != c.ok || (v == nil) != c.null || (v != nil && *v != c.want) {
			t.Errorf("%q → %v %v", c.in, v, ok)
		}
	}
}

func TestExtractInbound(t *testing.T) {
	var simpla any
	_ = json.Unmarshal([]byte(`{"event":"order.paid","data":{"customer":{"email":"Comprador@Exemplo.com","name":"Carla Souza","phone":"+5511999990000"},"amount":49700,"status":"paid"}}`), &simpla)
	m := inboundMapping{Value: "data.amount", ValueInCents: true, Status: "data.status", StatusValues: []string{"paid", "approved"}}
	f, err := extractInbound(simpla, m)
	if err != nil {
		t.Fatal(err)
	}
	if f.Email != "comprador@exemplo.com" || f.Name != "Carla Souza" || f.Phone != "+5511999990000" || f.Value == nil || *f.Value != 497 || f.Status != "paid" {
		t.Errorf("campos: %+v (valor %v)", f, f.Value)
	}
	if !statusAccepted(m, "PAID") || statusAccepted(m, "refused") || !statusAccepted(inboundMapping{}, "qualquer") {
		t.Error("filtro de status")
	}

	var semEmail any
	_ = json.Unmarshal([]byte(`{"name":"Sem e-mail"}`), &semEmail)
	if _, err := extractInbound(semEmail, defaultMapping()); err == nil {
		t.Error("sem e-mail deveria falhar")
	}
	var semNome any
	_ = json.Unmarshal([]byte(`{"email":"joao@x.com","value":"abc"}`), &semNome)
	if _, err := extractInbound(semNome, defaultMapping()); err == nil {
		t.Error("valor que não é número deveria falhar")
	}
	_ = json.Unmarshal([]byte(`{"email":"joao@x.com"}`), &semNome)
	f, err = extractInbound(semNome, defaultMapping())
	if err != nil || f.Name != "joao" || f.Value != nil {
		t.Errorf("nome pelo e-mail: %+v %v", f, err)
	}
}

func TestDecodeInboundBodyFormulario(t *testing.T) {
	data, err := decodeInboundBody("application/x-www-form-urlencoded; charset=utf-8", []byte("email=a%40b.com&valor=10"))
	if err != nil || lookupPath(data, "email") != "a@b.com" || lookupPath(data, "valor") != "10" {
		t.Errorf("formulário: %v %v", data, err)
	}
	if _, err := decodeInboundBody("application/json", []byte("{quebrado")); err == nil {
		t.Error("JSON quebrado deveria falhar")
	}
}

func TestInboundSignature(t *testing.T) {
	body := []byte(`{"email":"a@b.com"}`)
	mac := hmac.New(sha256.New, []byte("seg"))
	mac.Write(body)
	sig := hex.EncodeToString(mac.Sum(nil))
	if !validInboundSignature("seg", body, "sha256="+sig) || !validInboundSignature("seg", body, sig) {
		t.Error("assinatura certa recusada")
	}
	if validInboundSignature("outro", body, "sha256="+sig) || validInboundSignature("seg", body, "") || validInboundSignature("seg", []byte("x"), sig) {
		t.Error("assinatura errada aceita")
	}
}

func TestSampleInboundBodyRespeitaOMapeamento(t *testing.T) {
	m := inboundMapping{Email: "data.customer.email", Value: "data.amount", ValueInCents: true, Status: "data.status", StatusValues: []string{"paid"}}
	var data any
	_ = json.Unmarshal(sampleInboundBody(m), &data)
	f, err := extractInbound(data, m)
	if err != nil || !strings.HasSuffix(f.Email, "@exemplo.com") || f.Value == nil || *f.Value != 197 || !statusAccepted(m, f.Status) {
		t.Errorf("exemplo: %+v %v", f, err)
	}
}

func TestValidWebhookURL(t *testing.T) {
	t.Setenv("WEBHOOK_ALLOW_PRIVATE", "")
	for _, ok := range []string{"https://hooks.zapier.com/hooks/catch/1/abc", "https://api.hubapi.com/x?y=1"} {
		if err := validWebhookURL(ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	for _, bad := range []string{"http://exemplo.com", "ftp://x.com", "https://user:pass@x.com", "nada", ""} {
		if validWebhookURL(bad) == nil {
			t.Errorf("%s deveria ser recusado", bad)
		}
	}
	t.Setenv("WEBHOOK_ALLOW_PRIVATE", "1")
	if err := validWebhookURL("http://127.0.0.1:9999/x"); err != nil {
		t.Errorf("http local nos testes: %v", err)
	}
}

func TestPrivateIPBloqueiaRedeInterna(t *testing.T) {
	t.Setenv("WEBHOOK_ALLOW_PRIVATE", "")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) }))
	defer srv.Close()
	// https é exigido; mesmo com https, 127.0.0.1 não pode ser alcançado
	_, err := sendWebhook(strings.Replace(srv.URL, "http://", "https://", 1), "", "x", "d1", []byte(`{}`), time.Now())
	if err == nil || !strings.Contains(err.Error(), "rede interna") {
		t.Errorf("rede interna: %v", err)
	}
}

func TestSendWebhookAssinaERespeitaOCodigo(t *testing.T) {
	t.Setenv("WEBHOOK_ALLOW_PRIVATE", "1")
	var got *http.Request
	var gotBody []byte
	code := 200
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r
		gotBody, _ = io.ReadAll(r.Body)
		w.WriteHeader(code)
	}))
	defer srv.Close()
	body := []byte(`{"event":"oportunidade.ganha"}`)
	now := time.Unix(1733350000, 0)
	if c, err := sendWebhook(srv.URL, "whsec_x", "oportunidade.ganha", "wd_1", body, now); err != nil || c != 200 {
		t.Fatalf("envio: %d %v", c, err)
	}
	if got.Header.Get("X-Kalidash-Event") != "oportunidade.ganha" || got.Header.Get("X-Kalidash-Delivery") != "wd_1" || string(gotBody) != string(body) {
		t.Errorf("cabeçalhos/corpo: %v %s", got.Header, gotBody)
	}
	// o destino confere a assinatura com o segredo
	mac := hmac.New(sha256.New, []byte("whsec_x"))
	fmt.Fprintf(mac, "%d.%s", now.Unix(), body)
	if want := fmt.Sprintf("t=%d,v1=%s", now.Unix(), hex.EncodeToString(mac.Sum(nil))); got.Header.Get("X-Kalidash-Signature") != want {
		t.Errorf("assinatura %q, queria %q", got.Header.Get("X-Kalidash-Signature"), want)
	}

	code = 410
	_, err := sendWebhook(srv.URL, "", "x", "wd_2", body, now)
	var de deliveryError
	if !errors.As(err, &de) || de.retry || de.code != 410 {
		t.Errorf("4xx não tenta de novo: %+v", err)
	}
	code = 503
	_, err = sendWebhook(srv.URL, "", "x", "wd_3", body, now)
	if !errors.As(err, &de) || !de.retry {
		t.Errorf("5xx tenta de novo: %+v", err)
	}
	code = 429
	_, err = sendWebhook(srv.URL, "", "x", "wd_4", body, now)
	if !errors.As(err, &de) || !de.retry {
		t.Errorf("429 tenta de novo: %+v", err)
	}
}

func TestRotasNovasTemEscopo(t *testing.T) {
	cases := []struct {
		method, path, scope string
		public              bool
	}{
		{"POST", "/api/webhooks/in/in_abc", "", true},
		{"GET", "/api/webhooks/outbound", "automations:manage", false},
		{"POST", "/api/webhooks/inbound", "automations:manage", false},
		{"GET", "/api/automations/runs", "pipelines:read", false},
		{"POST", "/api/automations/runs/aj_1/retry", "automations:manage", false},
	}
	for _, c := range cases {
		scope, public := routeScope(httptest.NewRequest(c.method, c.path, nil))
		if scope != c.scope || public != c.public {
			t.Errorf("%s %s → %q %v", c.method, c.path, scope, public)
		}
	}
}

func TestEnqueueDirectComFilaDesligada(t *testing.T) {
	t.Setenv("EMAIL_AUTOMATIONS", "")
	if _, err := automations.EnqueueDirect(nil, automations.Direct{To: "a@b.com", TemplateID: "et_1"}, time.Now()); !errors.Is(err, automations.ErrDisabled) {
		t.Errorf("fila desligada: %v", err)
	}
}

func TestOppPayloadD32(t *testing.T) {
	old := leadForOpportunity
	t.Cleanup(func() { leadForOpportunity = old })
	leadForOpportunity = func(string) (LeadDTO, error) {
		return LeadDTO{ID: "l1", Origin: "INBOUND", SourceName: "Simpla", Name: "Ana", Email: "ana@x.com", CustomData: map[string]any{"attribution": map[string]any{"utm_source": "meta", "fbclid": "x"}}}, nil
	}
	v := 497.0
	won := time.Now()
	p := oppPayload("oportunidade.ganha", oppInfo{ID: "opp1", Title: "Ana", Stage: "q4:ganho", StageName: "Ganho", StageKind: "WON", PipelineID: "q4", PipelineName: "Q4", Value: &v, WonAt: &won, CompanyID: "c1", CompanyName: "Acme"}, "")
	b, _ := json.Marshal(p)
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	opp := m["opportunity"].(map[string]any)
	if m["event"] != "oportunidade.ganha" || opp["value"] != 497.0 || opp["currency"] != "BRL" || opp["stage"].(map[string]any)["kind"] != "WON" {
		t.Errorf("oportunidade: %s", b)
	}
	if c := m["contact"].(map[string]any); c["email"] != "ana@x.com" {
		t.Errorf("contato vem do lead quando a oportunidade não tem: %v", c)
	}
	o := m["origin"].(map[string]any)
	if o["source"] != "Simpla" || o["utm"].(map[string]any)["utm_source"] != "meta" || o["utm"].(map[string]any)["fbclid"] != nil {
		t.Errorf("origem/UTM: %v", o)
	}
	if m["company"].(map[string]any)["name"] != "Acme" {
		t.Errorf("empresa: %v", m["company"])
	}
}

// O admin lê /api/automations/status para dizer, em cada passo do funil, se ele roda no servidor ou só com o admin
// aberto (automationsApi.ts). Este teste trava esse contrato: se alguém mexer nas listas ou tirar um campo, a tela
// passaria a mentir para quem monta a automação.
func TestAutomationStatusPayload(t *testing.T) {
	rec := httptest.NewRecorder()
	handleAutomationStatus(rec, httptest.NewRequest(http.MethodGet, "/api/automations/status", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	var m map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
		t.Fatalf("json inválido: %v", err)
	}
	for _, k := range []string{"funnel", "email", "webhooks", "serverActions", "serverEvents", "fieldConditions"} {
		if _, ok := m[k]; !ok {
			t.Errorf("falta o campo %q no payload que a tela consome", k)
		}
	}
	if m["fieldConditions"] != false {
		t.Errorf("fieldConditions precisa ser false enquanto matchingSteps ignorar campo.mudou e OnlyIfEmpty")
	}
	events := m["serverEvents"].([]any)
	if len(events) != len(serverEvents) {
		t.Errorf("serverEvents: %d no payload, %d no motor", len(events), len(serverEvents))
	}
	// Ordem estável, senão a tela reordena os selos a cada carga.
	for i := 1; i < len(events); i++ {
		if events[i-1].(string) > events[i].(string) {
			t.Errorf("serverEvents fora de ordem: %v", events)
			break
		}
	}
	// Gatilhos que a Carol usa no funil de evento e que o servidor NÃO executa: se algum dia entrarem, este teste
	// avisa para atualizar a tela e a documentação.
	for _, faltante := range []string{"lead.sem_contato", "lead.qualificado", "lead.descartado", "oportunidade.parada", "empresa.criada", "campo.mudou"} {
		if serverEvents[faltante] {
			t.Errorf("%q passou a rodar no servidor: atualize a tela e os docs", faltante)
		}
	}
}

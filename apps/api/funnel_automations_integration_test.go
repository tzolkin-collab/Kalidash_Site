package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"kalidash-logs/internal/automations"
)

// O "pronto" da entrega de 07/12 contra um MySQL de verdade (TEST_DSN, só localhost; ver workflow_integration_test.go):
// um webhook de teste cria a oportunidade, as etapas andam até Ganho, o ganho aparece no dashboard (wonAt e valor no
// funil) e gera a conversão offline, um e-mail de automação sai pela fila, o pós-venda abre a oportunidade no outro
// funil e o webhook de saída é entregue com assinatura.

func funnelDB(t *testing.T) {
	t.Helper()
	emailDB(t) // crmDB + EMAIL_AUTOMATIONS=1 + tabelas de e-mail
	t.Setenv("CRM_API", "1")
	t.Setenv("FUNNEL_AUTOMATIONS", "")
	t.Setenv("WEBHOOK_ALLOW_PRIVATE", "1")
	for _, tbl := range []string{"AutomationJob", "OutboundWebhook", "WebhookDelivery", "InboundWebhook", "InboundWebhookEvent"} {
		db.Exec("DROP TABLE IF EXISTS " + tbl)
	}
	ensureFunnelAutomationSchema()
	ensureWebhookSchema()
	ensureFunnelAutomationSchema() // idempotente
	ensureWebhookSchema()
}

// drain roda os workers até a fila esvaziar (cada volta pode gerar trabalho para a seguinte).
func drain(t *testing.T) {
	t.Helper()
	for i := 0; i < 10; i++ {
		n := runAutomationsOnce(time.Now()) + runDeliveriesOnce(time.Now()) + automationsModule().RunOnce(time.Now())
		if n == 0 {
			return
		}
	}
	t.Fatal("a fila não esvaziou em 10 voltas")
}

func TestIntegrationFunilDoWebhookAteOGanho(t *testing.T) {
	funnelDB(t)
	sent := fakeResend(t, nil)

	// Conversão offline: Meta ligada, envio síncrono e capturado.
	t.Setenv("META_PIXEL_ID", "1")
	t.Setenv("META_CAPI_ACCESS_TOKEN", "t")
	t.Setenv("OFFLINE_CONVERSIONS", "")
	oldStore, oldMeta, oldDispatch := tracking, metaEndpoint, dispatchOffline
	t.Cleanup(func() { tracking, metaEndpoint, dispatchOffline = oldStore, oldMeta, oldDispatch })
	tracking = newMemTracking()
	var convMu sync.Mutex
	var conversions []string
	dispatchOffline = func(ev conversionEvent) {
		convMu.Lock()
		conversions = append(conversions, ev.Name+":"+ev.EventID)
		convMu.Unlock()
	}

	// Webhook de saída: um destino falso que guarda o que recebeu.
	var hookMu sync.Mutex
	var received []map[string]any
	var sigs []string
	dest := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		var m map[string]any
		_ = json.Unmarshal(b, &m)
		hookMu.Lock()
		received = append(received, m)
		sigs = append(sigs, r.Header.Get("X-Kalidash-Signature"))
		hookMu.Unlock()
	}))
	defer dest.Close()

	// Modelo de e-mail para o passo do funil.
	var tpl automations.EmailTemplateDTO
	res := call(automationsModule().HandleTemplates, "POST", "/api/email/templates", "", map[string]any{
		"name": "Boas-vindas ao cliente", "subject": "Bem-vinda, {{primeiro_nome}}", "html": "<p>Obrigada pela compra, {{nome}}: {{oportunidade}}</p>",
	})
	if res.code != http.StatusCreated {
		t.Fatalf("modelo: %d %s", res.code, res.body)
	}
	_ = json.Unmarshal(res.body, &tpl)

	// Passos do funil q4: no ganho, e-mail com o modelo + pós-venda no funil b2b; ao entrar em Assinatura, uma tarefa.
	pipes, err := loadPipelines("q4", false)
	if err != nil || len(pipes) != 1 {
		t.Fatalf("funil q4: %v", err)
	}
	q4 := pipes[0]
	q4.Steps = mustJSON([]funnelStep{
		{ID: "st-neg", Key: "neg", Phase: "sale", Name: "Proposta", TriggerID: "oportunidade.mudou_de_etapa", StageID: "q4:ass", Enabled: true,
			Actions: []stepAction{{ID: "a-neg", ActionID: "tarefa.criar", Detail: "Enviar proposta|Comercial", DelayDays: 2}}},
		{ID: "st-won", Key: "won", Phase: "post-sale", Name: "Onboarding", TriggerID: "oportunidade.ganha", Enabled: true,
			Actions: []stepAction{
				{ID: "a-mail", ActionID: "email.enviar", Detail: tpl.ID},
				{ID: "a-pos", ActionID: "oportunidade.abrir", Detail: "b2b"},
				{ID: "a-nota", ActionID: "notificar.equipe", Detail: "Carol"}, // só no navegador: fica SKIPPED
			}},
	})
	if err := writePipeline(&q4, true, nil); err != nil {
		t.Fatal(err)
	}

	// Webhook de saída: oportunidade ganha, em qualquer funil.
	var out outboundWebhookDTO
	res = call(handleOutboundWebhooks, "POST", "/api/webhooks/outbound", "", map[string]any{"name": "HubSpot do cliente", "url": dest.URL, "events": []string{"oportunidade.ganha"}})
	if res.code != http.StatusCreated {
		t.Fatalf("webhook de saída: %d %s", res.code, res.body)
	}
	_ = json.Unmarshal(res.body, &out)
	if !strings.HasPrefix(out.Secret, "whsec_") {
		t.Fatalf("segredo: %q", out.Secret)
	}

	// Dois webhooks de entrada da Simpla no q4: checkout → Assinatura; compra aprovada → Ganho (valor em centavos).
	mkInbound := func(name, stage string, m inboundMapping) inboundWebhook {
		var h inboundWebhook
		r := call(handleInboundWebhooks, "POST", "/api/webhooks/inbound", "", map[string]any{"name": name, "pipelineId": "q4", "stageId": stage, "mapping": m})
		if r.code != http.StatusCreated {
			t.Fatalf("webhook de entrada %s: %d %s", name, r.code, r.body)
		}
		_ = json.Unmarshal(r.body, &h)
		return h
	}
	checkout := mkInbound("Simpla — checkout", "q4:ass", inboundMapping{Email: "data.customer.email", Name: "data.customer.name"})
	paid := mkInbound("Simpla — compra", "q4:ganho", inboundMapping{Email: "data.customer.email", Name: "data.customer.name", Value: "data.amount", ValueInCents: true, Status: "data.status", StatusValues: []string{"paid"}})
	if !strings.HasPrefix(checkout.Path, "/api/webhooks/in/in_") {
		t.Fatalf("endereço: %q", checkout.Path)
	}

	post := func(h inboundWebhook, body string) inboundResult {
		t.Helper()
		r := httptest.NewRequest("POST", h.Path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.SetPathValue("token", strings.TrimPrefix(h.Path, "/api/webhooks/in/"))
		rec := httptest.NewRecorder()
		handleInboundWebhook(rec, r)
		var got inboundResult
		_ = json.Unmarshal(rec.Body.Bytes(), &got)
		if rec.Code >= 500 {
			t.Fatalf("webhook: %d %s", rec.Code, rec.Body.String())
		}
		return got
	}

	// 1) checkout: não há lead nem oportunidade → cria o lead (INBOUND, fonte = webhook), qualifica (nasce na primeira
	// etapa Aberta, Negociação) e vai para Assinatura (mudou de etapa: o passo da tarefa dispara)
	r1 := post(checkout, `{"data":{"customer":{"email":"Carla@Exemplo.com","name":"Carla Souza"}}}`)
	if r1.Status != "OK" || !r1.Created || r1.OpportunityID == "" {
		t.Fatalf("checkout: %+v", r1)
	}
	oppID := r1.OpportunityID
	var stage, source, origin string
	if err := db.QueryRow(`SELECT stage FROM Opportunity WHERE id = ?`, oppID).Scan(&stage); err != nil || stage != "q4:ass" {
		t.Fatalf("etapa depois do checkout: %q %v", stage, err)
	}
	if err := db.QueryRow(`SELECT sourceName, origin FROM `+leadTbl+` WHERE convertedOpportunityId = ?`, oppID).Scan(&source, &origin); err != nil || source != "Simpla — checkout" || origin != "INBOUND" {
		t.Fatalf("lead de origem: %q %q %v", source, origin, err)
	}

	// mesmo envio de novo: acha a mesma oportunidade, nada duplica
	if again := post(checkout, `{"data":{"customer":{"email":"carla@exemplo.com"}}}`); again.Status != "OK" || again.Created || again.OpportunityID != oppID {
		t.Fatalf("checkout repetido: %+v", again)
	}

	// 2) status fora da lista: ignorado
	if ign := post(paid, `{"data":{"customer":{"email":"carla@exemplo.com"},"amount":49700,"status":"pending"}}`); ign.Status != "IGNORED" {
		t.Fatalf("pendente: %+v", ign)
	}

	// 3) compra aprovada: valor gravado e Ganho
	r3 := post(paid, `{"data":{"customer":{"email":"carla@exemplo.com"},"amount":49700,"status":"paid"}}`)
	if r3.Status != "OK" || r3.OpportunityID != oppID || !strings.Contains(r3.Note, "venda registrada") {
		t.Fatalf("compra: %+v", r3)
	}
	var value sql.NullFloat64
	var wonAt sql.NullTime
	if err := db.QueryRow(`SELECT stage, value, wonAt FROM Opportunity WHERE id = ?`, oppID).Scan(&stage, &value, &wonAt); err != nil {
		t.Fatal(err)
	}
	if stage != "q4:ganho" || !value.Valid || value.Float64 != 497 || !wonAt.Valid {
		t.Fatalf("ganho: etapa %q valor %v wonAt %v", stage, value, wonAt)
	}
	// dashboard: o funil soma o valor ganho na etapa Ganha
	pipes, err = loadPipelines("q4", false)
	if err != nil || pipes[0].Values["q4:ganho"] != 497 {
		t.Fatalf("valores do funil: %v %v", pipes[0].Values, err)
	}
	// conversão offline: QualifiedLead (qualificou) e Purchase (ganhou), uma vez cada
	convMu.Lock()
	conv := strings.Join(conversions, ",")
	convMu.Unlock()
	if !strings.Contains(conv, "QualifiedLead:qualified-") || !strings.Contains(conv, "Purchase:won-"+oppID) {
		t.Fatalf("conversões: %s", conv)
	}

	// 4) workers: tarefa da Assinatura, e-mail do ganho, pós-venda e webhook de saída
	drain(t)

	var taskTitle string
	var due sql.NullTime
	if err := db.QueryRow(`SELECT title, dueAt FROM Task WHERE entityKind = 'opportunity' AND entityId = ? AND source = 'passo'`, oppID).Scan(&taskTitle, &due); err != nil || taskTitle != "Enviar proposta" || !due.Valid {
		t.Fatalf("tarefa do passo: %q %v %v", taskTitle, due, err)
	}
	if len(*sent) != 1 || (*sent)[0].to != "carla@exemplo.com" || (*sent)[0].subject != "Bem-vinda, Carla" || !strings.HasPrefix((*sent)[0].key, "passo:") {
		t.Fatalf("e-mail pela fila: %+v", *sent)
	}
	var mailStatus, label string
	if err := db.QueryRow(`SELECT status, label FROM EmailJob WHERE automationId = ? AND entityId = ?`, automations.StepAutomationID, oppID).Scan(&mailStatus, &label); err != nil || mailStatus != "SENT" || label != "Onboarding" {
		t.Fatalf("EmailJob: %q %q %v", mailStatus, label, err)
	}
	var posID, posStage string
	if err := db.QueryRow(`SELECT o.id, o.stage FROM Opportunity o JOIN Note n ON n.opportunityId = o.id WHERE o.pipelineId = 'b2b' AND n.content = ?`, "Pós-venda de "+oppID).Scan(&posID, &posStage); err != nil || posStage != "b2b:novos" {
		t.Fatalf("pós-venda: %q %q %v", posID, posStage, err)
	}
	var skipped string
	if err := db.QueryRow(`SELECT status FROM AutomationJob WHERE actionId = 'notificar.equipe' AND entityId = ?`, oppID).Scan(&skipped); err != nil || skipped != "SKIPPED" {
		t.Fatalf("ação só do navegador: %q %v", skipped, err)
	}
	hookMu.Lock()
	if len(received) != 1 || received[0]["event"] != "oportunidade.ganha" || !strings.HasPrefix(sigs[0], "t=") {
		t.Fatalf("webhook de saída: %v %v", received, sigs)
	}
	opp := received[0]["opportunity"].(map[string]any)
	if opp["id"] != oppID || opp["value"] != 497.0 || received[0]["contact"].(map[string]any)["email"] != "carla@exemplo.com" {
		t.Fatalf("payload: %v", received[0])
	}
	hookMu.Unlock()

	// 5) a compra repetida (a Simpla reenvia): nada novo na fila nem na Meta
	post(paid, `{"data":{"customer":{"email":"carla@exemplo.com"},"amount":49700,"status":"paid"}}`)
	drain(t)
	if len(*sent) != 1 {
		t.Fatalf("e-mail duplicado: %d", len(*sent))
	}
	hookMu.Lock()
	if len(received) != 1 {
		t.Fatalf("webhook duplicado: %d", len(received))
	}
	hookMu.Unlock()

	// 6) a tela de execuções lista o que rodou
	r := call(handleAutomationRuns, "GET", "/api/automations/runs?entityId="+oppID, "", nil)
	var runs []automationRunDTO
	_ = json.Unmarshal(r.body, &runs)
	done := 0
	for _, run := range runs {
		if run.Status == "DONE" {
			done++
		}
	}
	if done != 3 { // tarefa, e-mail, pós-venda
		t.Fatalf("execuções: %d DONE em %+v", done, runs)
	}

	// 7) registro do webhook de entrada
	r = call(handleInboundWebhookEvents, "GET", "/api/webhooks/inbound/"+paid.ID+"/events", paid.ID, nil)
	var evs []inboundEventDTO
	_ = json.Unmarshal(r.body, &evs)
	ok := 0
	for _, e := range evs {
		if e.Status == "OK" {
			ok++
		}
	}
	if len(evs) != 3 || ok != 2 {
		t.Fatalf("registro: %+v", evs)
	}
}

func TestIntegrationWebhookDeEntradaAssinadoEDesligado(t *testing.T) {
	funnelDB(t)
	var h inboundWebhook
	res := call(handleInboundWebhooks, "POST", "/api/webhooks/inbound", "", map[string]any{"name": "Asaas", "pipelineId": "q4", "stageId": "q4:neg", "requireSignature": true})
	if res.code != http.StatusCreated {
		t.Fatalf("%d %s", res.code, res.body)
	}
	_ = json.Unmarshal(res.body, &h)
	token := strings.TrimPrefix(h.Path, "/api/webhooks/in/")
	send := func(body, sig string) int {
		r := httptest.NewRequest("POST", h.Path, strings.NewReader(body))
		r.SetPathValue("token", token)
		if sig != "" {
			r.Header.Set("X-Kalidash-Signature", sig)
		}
		rec := httptest.NewRecorder()
		handleInboundWebhook(rec, r)
		return rec.Code
	}
	body := `{"email":"ze@exemplo.com"}`
	if code := send(body, ""); code != http.StatusUnauthorized {
		t.Fatalf("sem assinatura: %d", code)
	}
	if code := send(body, "sha256="+hmacHex(h.Secret, body)); code != http.StatusOK {
		t.Fatalf("assinado: %d", code)
	}
	// etapa de outro funil é recusada
	if r := call(handleInboundWebhooks, "POST", "/api/webhooks/inbound", "", map[string]any{"name": "X", "pipelineId": "q4", "stageId": "b2b:ganho"}); r.code != http.StatusUnprocessableEntity {
		t.Fatalf("etapa de outro funil: %d", r.code)
	}
	// trocar o endereço: o antigo deixa de existir
	res = call(handleInboundWebhookRotate, "POST", "/api/webhooks/inbound/"+h.ID+"/rotate", h.ID, nil)
	if res.code != http.StatusOK {
		t.Fatalf("trocar: %d", res.code)
	}
	if code := send(body, "sha256="+hmacHex(h.Secret, body)); code != http.StatusNotFound {
		t.Fatalf("endereço antigo: %d", code)
	}
}

func hmacHex(secret, body string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(body))
	return hex.EncodeToString(mac.Sum(nil))
}

// Regra "webhook recebido": roda só para o webhook escolhido, vale mesmo quando o webhook ganha a venda, não repete com
// o mesmo corpo e roda de novo quando chega um envio diferente.
func TestIntegrationRegraDeWebhookRecebido(t *testing.T) {
	funnelDB(t)
	mk := func(name, stage string) inboundWebhook {
		var h inboundWebhook
		res := call(handleInboundWebhooks, "POST", "/api/webhooks/inbound", "", map[string]any{"name": name, "pipelineId": "q4", "stageId": stage})
		if res.code != http.StatusCreated {
			t.Fatalf("webhook %s: %d %s", name, res.code, res.body)
		}
		_ = json.Unmarshal(res.body, &h)
		return h
	}
	pago, outro := mk("Pago", "q4:ganho"), mk("Outro", "q4:neg")
	pipes, err := loadPipelines("q4", false)
	if err != nil || len(pipes) != 1 {
		t.Fatalf("funil q4: %v", err)
	}
	q4 := pipes[0]
	q4.Steps = mustJSON([]funnelStep{{ID: "st-wh", Key: "wh", Phase: "sale", Name: "Pagou", TriggerID: "webhook.recebido", WebhookID: pago.ID, Enabled: true,
		Actions: []stepAction{{ID: "a-wh", ActionID: "nota.criar", Detail: "Pagamento recebido"}}}})
	if err := writePipeline(&q4, true, nil); err != nil {
		t.Fatal(err)
	}
	send := func(h inboundWebhook, body string) {
		t.Helper()
		r := httptest.NewRequest("POST", h.Path, strings.NewReader(body))
		r.SetPathValue("token", strings.TrimPrefix(h.Path, "/api/webhooks/in/"))
		rec := httptest.NewRecorder()
		handleInboundWebhook(rec, r)
		if rec.Code != http.StatusOK {
			t.Fatalf("envio: %d %s", rec.Code, rec.Body.String())
		}
		// DATETIME arredonda para o segundo: dois segundos à frente, a fila de agora já venceu.
		for i := 0; i < 5 && runAutomationsOnce(time.Now().Add(2*time.Second)) > 0; i++ {
		}
	}
	done := func(want int) {
		t.Helper()
		var n, total int
		if err := db.QueryRow(`SELECT COALESCE(SUM(status = 'DONE'), 0), COUNT(*) FROM AutomationJob WHERE stepId = 'st-wh'`).Scan(&n, &total); err != nil {
			t.Fatal(err)
		}
		if n != want || total != want {
			var status, result, lastError string
			_ = db.QueryRow(`SELECT status, result, lastError FROM AutomationJob WHERE stepId = 'st-wh' ORDER BY createdAt DESC LIMIT 1`).Scan(&status, &result, &lastError)
			t.Fatalf("execuções da regra: %d feitas de %d, esperava %d (última: %s %s %s)", n, total, want, status, result, lastError)
		}
	}
	send(outro, `{"email":"lia@exemplo.com","id":1}`)
	done(0)
	send(pago, `{"email":"lia@exemplo.com","id":2}`)
	done(1)
	send(pago, `{"email":"lia@exemplo.com","id":2}`)
	done(1)
	send(pago, `{"email":"lia@exemplo.com","id":3}`)
	done(2)
}

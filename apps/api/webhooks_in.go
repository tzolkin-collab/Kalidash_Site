package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/ratelimit"
	"kalidash-logs/internal/platform/text"
)

// Webhooks de entrada: uma "fonte conectada" que avisa o Kalidash de algo que aconteceu fora dele (a Simpla
// confirmando uma compra, o Asaas um pagamento, um formulário de outra ferramenta). Cada webhook pertence a um funil
// e tem um endereço secreto:
//
//   POST /api/webhooks/in/<token>     corpo JSON (ou formulário), até 256 KB
//
// O que ele faz com o envio:
//   1. Lê os campos pelo mapeamento (caminhos como "buyer.email" ou "items.0.price"). E-mail é obrigatório.
//   2. Se há um filtro de status (ex.: status = "paid", "approved"), ignora o resto.
//   3. Acha a oportunidade aberta deste e-mail no funil. Sem ela, acha o lead ativo do e-mail no funil e o
//      qualifica; sem lead, cria o lead (INBOUND, fonte = nome do webhook) e o qualifica. A oportunidade nasce do
//      lead, então o ganho manda a conversão offline (Purchase) para a Meta como qualquer outro lead do site.
//   4. Grava o valor (se mapeado) e move para a etapa do webhook (o mesmo movimento da tela: gate, wonAt e
//      dashboard, conversão offline, e-mails, passos do funil e webhooks de saída).
//
// Vários webhooks no mesmo funil fazem as etapas andarem: "Checkout iniciado → Negociação", "Compra aprovada →
// Ganho". Repetir o mesmo envio não duplica nada (a oportunidade é achada pelo e-mail e mover para a etapa em que
// já está não é evento). Diferente do que docs/gatilhos-personalizados.md previa em 27/09, aqui o webhook cria o
// registro quando não acha (decisão da call de 04/12: a compra na Simpla precisa abrir a venda sozinha).
//
// Segurança: o token (32 bytes aleatórios) é o segredo do endereço; pode ser trocado na tela. Com "exigir
// assinatura", o envio precisa do cabeçalho X-Kalidash-Signature: sha256=<hex HMAC-SHA256(segredo, corpo)> (ou
// X-Hub-Signature-256, o mesmo formato do GitHub). Limite de 120 envios por minuto por webhook.

const inboundWebhookSchema = `
CREATE TABLE IF NOT EXISTS InboundWebhook (
	id VARCHAR(64) PRIMARY KEY,
	name VARCHAR(120) NOT NULL,
	pipelineId VARCHAR(64) NOT NULL,
	stageId VARCHAR(128) NOT NULL,
	token VARCHAR(80) NOT NULL,
	secret VARCHAR(80) NOT NULL,
	secretEnc TEXT NULL,
	requireSignature TINYINT(1) NOT NULL DEFAULT 0,
	mapping JSON NOT NULL,
	active TINYINT(1) NOT NULL DEFAULT 1,
	received INT NOT NULL DEFAULT 0,
	lastReceivedAt DATETIME NULL,
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	updatedBy VARCHAR(160) NOT NULL DEFAULT '',
	UNIQUE KEY uq_inhook_token (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS InboundWebhookEvent (
	id VARCHAR(64) PRIMARY KEY,
	webhookId VARCHAR(64) NOT NULL,
	receivedAt DATETIME NOT NULL,
	status VARCHAR(12) NOT NULL,
	note VARCHAR(500) NOT NULL DEFAULT '',
	email VARCHAR(255) NOT NULL DEFAULT '',
	opportunityId VARCHAR(64) NULL,
	payload TEXT NULL,
	INDEX idx_inhookev (webhookId, receivedAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

// inboundMapping: de onde tirar cada campo no corpo recebido.
type inboundMapping struct {
	Email string `json:"email"`
	Name  string `json:"name"`
	Phone string `json:"phone"`
	Value string `json:"value"`
	// Status + StatusValues: só age quando o campo de status tem um destes valores (sem lista: sempre).
	Status       string   `json:"status"`
	StatusValues []string `json:"statusValues"`
	// ValueInCents: o valor vem em centavos (comum em gateways de pagamento).
	ValueInCents bool `json:"valueInCents"`
}

// defaultMapping cobre os nomes mais comuns (e-mail, nome, telefone, valor) em português e inglês.
func defaultMapping() inboundMapping {
	return inboundMapping{Email: "email", Name: "name", Phone: "phone", Value: "value"}
}

type inboundWebhook struct {
	ID               string         `json:"id"`
	Name             string         `json:"name"`
	PipelineID       string         `json:"pipelineId"`
	StageID          string         `json:"stageId"`
	Token            string         `json:"token,omitempty"`
	Secret           string         `json:"secret,omitempty"`
	RequireSignature bool           `json:"requireSignature"`
	Mapping          inboundMapping `json:"mapping"`
	Active           bool           `json:"active"`
	Received         int            `json:"received"`
	LastReceivedAt   *time.Time     `json:"lastReceivedAt,omitempty"`
	UpdatedAt        *time.Time     `json:"updatedAt,omitempty"`
	UpdatedBy        string         `json:"updatedBy,omitempty"`
	// Path é o caminho do endereço (a tela monta a URL completa com o endereço da API).
	Path string `json:"path,omitempty"`
}

// ---- leitura do corpo ----

// lookupPath segue "a.b.0.c" num JSON decodificado. Devolve o valor como texto ("" se não achar).
func lookupPath(data any, path string) string {
	path = strings.TrimSpace(path)
	if path == "" {
		return ""
	}
	cur := data
	for _, part := range strings.Split(path, ".") {
		switch v := cur.(type) {
		case map[string]any:
			next, ok := v[part]
			if !ok {
				// nomes sem diferença de maiúsculas (Email, EMAIL)
				for k, val := range v {
					if strings.EqualFold(k, part) {
						next, ok = val, true
						break
					}
				}
			}
			if !ok {
				return ""
			}
			cur = next
		case []any:
			i, err := strconv.Atoi(part)
			if err != nil || i < 0 || i >= len(v) {
				return ""
			}
			cur = v[i]
		default:
			return ""
		}
	}
	switch v := cur.(type) {
	case string:
		return strings.TrimSpace(v)
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	case json.Number:
		return v.String()
	case bool:
		return strconv.FormatBool(v)
	case nil:
		return ""
	}
	return ""
}

// firstPath tenta o caminho do mapeamento e, se vazio, os nomes comuns.
func firstPath(data any, path string, fallbacks ...string) string {
	if v := lookupPath(data, path); v != "" {
		return v
	}
	for _, f := range fallbacks {
		if v := lookupPath(data, f); v != "" {
			return v
		}
	}
	return ""
}

// parseMoney aceita "1234.5", "1,234.50" (US), "1.234,50" (BR), "R$ 1.234,50" e números.
func parseMoney(raw string, cents bool) (*float64, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return nil, true
	}
	s = strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(s, "R$"), "BRL"))
	s = strings.ReplaceAll(s, " ", "")
	lastComma, lastDot := strings.LastIndex(s, ","), strings.LastIndex(s, ".")
	switch {
	case lastComma >= 0 && lastDot >= 0:
		if lastComma > lastDot {
			// Formato BR: "1.234,50"
			s = strings.ReplaceAll(s, ".", "")
			s = strings.ReplaceAll(s, ",", ".")
		} else {
			// Formato US: "1,234.50"
			s = strings.ReplaceAll(s, ",", "")
		}
	case lastComma >= 0:
		// Só vírgula: se houver 1 ou 2 dígitos após a última vírgula ("12,50") é decimal; se 3 ("1,234") é milhar.
		if strings.Count(s, ",") == 1 && len(s)-lastComma-1 <= 2 {
			s = strings.ReplaceAll(s, ",", ".")
		} else {
			s = strings.ReplaceAll(s, ",", "")
		}
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return nil, false
	}
	if cents {
		v /= 100
	}
	return normalizeMoney(&v)
}

// decodeInboundBody lê JSON ou formulário (application/x-www-form-urlencoded) num mapa.
func decodeInboundBody(contentType string, body []byte) (any, error) {
	if strings.HasPrefix(strings.ToLower(contentType), "application/x-www-form-urlencoded") {
		vals, err := url.ParseQuery(string(body))
		if err != nil {
			return nil, err
		}
		m := map[string]any{}
		for k, v := range vals {
			if len(v) > 0 {
				m[k] = v[0]
			}
		}
		return m, nil
	}
	var data any
	if err := json.Unmarshal(body, &data); err != nil {
		return nil, errors.New("o corpo não é JSON válido")
	}
	return data, nil
}

type inboundFields struct {
	Email, Name, Phone, Status string
	Value                      *float64
}

// extractInbound aplica o mapeamento. Erro: falta o e-mail ou o valor não é número.
func extractInbound(data any, m inboundMapping) (inboundFields, error) {
	f := inboundFields{
		Email:  strings.ToLower(firstPath(data, m.Email, "email", "customer.email", "buyer.email", "client.email", "data.email", "data.customer.email", "data.buyer.email", "contact.email")),
		Name:   firstPath(data, m.Name, "name", "nome", "customer.name", "buyer.name", "client.name", "data.name", "data.customer.name", "data.buyer.name", "contact.name"),
		Phone:  firstPath(data, m.Phone, "phone", "telefone", "customer.phone", "buyer.phone", "data.phone", "data.customer.phone", "contact.phone"),
		Status: firstPath(data, m.Status),
	}
	if !emailRe.MatchString(f.Email) {
		return f, errors.New("o envio não traz um e-mail válido (confira o campo de e-mail no mapeamento)")
	}
	if f.Name == "" {
		f.Name, _, _ = strings.Cut(f.Email, "@")
	}
	f.Name, f.Phone = clean(f.Name, 160), clean(f.Phone, 40)
	rawValue := firstPath(data, m.Value, "value", "valor", "amount", "total", "price", "data.value", "data.amount", "data.total", "order.total")
	v, ok := parseMoney(rawValue, m.ValueInCents)
	if !ok {
		return f, fmt.Errorf("o valor %q não é um número", rawValue)
	}
	f.Value = v
	return f, nil
}

// statusAccepted: sem filtro, tudo passa; com filtro, o status precisa estar na lista (sem diferença de maiúsculas).
func statusAccepted(m inboundMapping, status string) bool {
	if strings.TrimSpace(m.Status) == "" || len(m.StatusValues) == 0 {
		return true
	}
	for _, v := range m.StatusValues {
		if strings.EqualFold(strings.TrimSpace(v), strings.TrimSpace(status)) {
			return true
		}
	}
	return false
}

// validInboundSignature confere "sha256=<hex>" contra o HMAC do corpo.
func validInboundSignature(secret string, body []byte, header string) bool {
	sig := strings.TrimSpace(header)
	sig = strings.TrimPrefix(sig, "sha256=")
	got, err := hex.DecodeString(sig)
	if err != nil || len(got) == 0 {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hmac.Equal(got, mac.Sum(nil))
}

// ---- recebimento ----

var inboundLimiter = ratelimit.New(time.Minute)

const inboundMaxBody = 256 << 10

func handleInboundWebhook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	token := r.PathValue("token")
	h, err := inboundByToken(token)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !h.Active) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado ou desligado"})
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if !inboundLimiter.Allow(h.ID, 120, time.Now()) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "muitos envios em pouco tempo"})
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, inboundMaxBody))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "corpo grande demais (até 256 KB)"})
		return
	}
	if h.RequireSignature {
		sig := firstNonEmpty(r.Header.Get("X-Kalidash-Signature"), r.Header.Get("X-Hub-Signature-256"))
		if !validInboundSignature(h.Secret, body, sig) {
			recordInbound(h.ID, "FAILED", "assinatura inválida ou ausente", "", "", body)
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "assinatura inválida"})
			return
		}
	}
	res := processInbound(h, r.Header.Get("Content-Type"), body, clientIP(r))
	afterInboundWebhook(h, res, inboundOccurrence(h.ID, body))
	code := http.StatusOK
	if res.Status == "FAILED" {
		code = http.StatusUnprocessableEntity
		if res.serverErr {
			code = http.StatusInternalServerError
		}
	}
	writeJSON(w, code, res)
}

type inboundResult struct {
	Status        string `json:"status"` // OK | IGNORED | FAILED
	Note          string `json:"note"`
	OpportunityID string `json:"opportunityId,omitempty"`
	Created       bool   `json:"created,omitempty"`
	serverErr     bool
}

// processInbound faz o trabalho e grava o envio no registro do webhook (a tela mostra os últimos).
func processInbound(h inboundWebhook, contentType string, body []byte, ip string) (res inboundResult) {
	var email string
	defer func() {
		recordInbound(h.ID, res.Status, res.Note, email, res.OpportunityID, body)
	}()
	data, err := decodeInboundBody(contentType, body)
	if err != nil {
		return inboundResult{Status: "FAILED", Note: err.Error()}
	}
	f, err := extractInbound(data, h.Mapping)
	email = f.Email
	if err != nil {
		return inboundResult{Status: "FAILED", Note: err.Error()}
	}
	if !statusAccepted(h.Mapping, f.Status) {
		return inboundResult{Status: "IGNORED", Note: "status \"" + f.Status + "\" fora da lista: nada mudou"}
	}
	oppID, created, err := inboundOpportunity(h, f, ip)
	if err != nil {
		var le linkError
		if errors.As(err, &le) {
			return inboundResult{Status: "FAILED", Note: string(le), OpportunityID: oppID}
		}
		log.Printf("⚠️ webhook de entrada %s: %v", h.ID, err)
		return inboundResult{Status: "FAILED", Note: "erro ao gravar: tente de novo", OpportunityID: oppID, serverErr: true}
	}
	out, err := applyOpportunityMove(moveInput{ID: oppID, Stage: h.StageID, Actor: "Webhook " + h.Name, Value: f.Value})
	if err != nil {
		var le linkError
		if errors.As(err, &le) {
			return inboundResult{Status: "FAILED", Note: string(le), OpportunityID: oppID, Created: created}
		}
		log.Printf("⚠️ webhook de entrada %s (mover %s): %v", h.ID, oppID, err)
		return inboundResult{Status: "FAILED", Note: "erro ao mover: tente de novo", OpportunityID: oppID, Created: created, serverErr: true}
	}
	if len(out.Blockers) > 0 {
		return inboundResult{Status: "FAILED", Note: "a etapa pede requisitos antes: " + blockerLabels(out.Blockers) + " (as tarefas foram criadas na oportunidade)", OpportunityID: oppID, Created: created}
	}
	note := "Oportunidade na etapa " + firstNonEmpty(stageName(h.StageID), h.StageID)
	if created {
		note = "Oportunidade criada na etapa " + firstNonEmpty(stageName(h.StageID), h.StageID)
	}
	if out.WonNow {
		note += " (venda registrada"
		if f.Value != nil {
			note += ": " + formatBRL(*f.Value)
		}
		note += ")"
	}
	return inboundResult{Status: "OK", Note: note, OpportunityID: oppID, Created: created}
}

// inboundOpportunity acha ou cria a oportunidade do e-mail no funil do webhook.
func inboundOpportunity(h inboundWebhook, f inboundFields, ip string) (string, bool, error) {
	// 1) oportunidade do contato neste funil que não esteja perdida (a mais nova)
	var oppID string
	err := db.QueryRow(`SELECT o.id FROM Opportunity o
		JOIN Contact c ON c.id = o.contactId
		LEFT JOIN PipelineStage s ON s.id = o.stage
		WHERE LOWER(c.email) = ? AND o.pipelineId = ? AND COALESCE(s.kind, '') <> 'LOST'
		ORDER BY o.createdAt DESC LIMIT 1`, f.Email, h.PipelineID).Scan(&oppID)
	if err == nil {
		return oppID, false, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", false, err
	}
	// 2) lead do e-mail no funil: qualificado (a oportunidade dele) ou ativo (qualifica agora)
	var leadID, status string
	var converted sql.NullString
	err = db.QueryRow(`SELECT id, status, convertedOpportunityId FROM `+leadTbl+` WHERE LOWER(email) = ? AND pipelineId = ? AND status IN ('ACTIVE', 'QUALIFIED') AND archivedAt IS NULL ORDER BY status = 'QUALIFIED' DESC, createdAt DESC LIMIT 1`,
		f.Email, h.PipelineID).Scan(&leadID, &status, &converted)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", false, err
	}
	if err == nil && status == "QUALIFIED" && converted.Valid && converted.String != "" {
		var one int
		lost := db.QueryRow(`SELECT 1 FROM Opportunity o JOIN PipelineStage s ON s.id = o.stage WHERE o.id = ? AND s.kind = 'LOST'`, converted.String).Scan(&one) == nil
		if !lost {
			return converted.String, false, nil
		}
		leadID = "" // a venda anterior foi perdida: nasce um lead novo
	} else if err == nil && status != "ACTIVE" {
		leadID = ""
	}
	stages, err := stagesOf(h.PipelineID)
	if err != nil {
		return "", false, err
	}
	if len(stages) == 0 {
		return "", false, linkError("o funil do webhook não existe mais")
	}
	firstLead, firstOpen := "", ""
	for _, s := range stages {
		if s.Kind == "LEAD" && firstLead == "" {
			firstLead = s.ID
		}
		if s.Kind == "OPEN" && firstOpen == "" {
			firstOpen = s.ID
		}
	}
	if firstOpen == "" {
		firstOpen = h.StageID // funil sem etapa Aberta: a oportunidade nasce direto na etapa do webhook
	}
	// 3) sem lead: cria (INBOUND, com a fonte do webhook)
	if leadID == "" {
		// Sem customData.match: o IP e o navegador seriam os do servidor que chamou, não os da pessoa (a Meta casa
		// pelo e-mail e pelo telefone, com hash).
		custom := map[string]any{"via": "webhook", "webhookId": h.ID, "formSource": h.Name}
		l, err := connectDB.IngestLead(inboundLead{
			Project: Project{PipelineID: nullableID(h.PipelineID), StageID: nullableID(firstNonEmpty(firstLead, stages[0].ID)), SourceName: h.Name},
			Name:    f.Name, Email: f.Email, Phone: f.Phone, Custom: custom, Actor: "Webhook " + h.Name, ClientIP: ip,
		})
		if err != nil {
			return "", false, err
		}
		leadID = l.ID // IngestLead já emitiu "lead.criado"
	}
	lead, err := getLeadRecord(leadID)
	if err != nil {
		return "", false, err
	}
	if f.Value != nil {
		lead.EstimatedValue = f.Value
	}
	oppID, _, err = qualifyTx("Webhook "+h.Name, lead, firstOpen)
	if errors.Is(err, errAlreadyQualified) {
		again, gerr := getLeadRecord(leadID)
		if gerr != nil {
			return "", false, gerr
		}
		return again.ConvertedOpportunityID, false, nil
	}
	if err != nil {
		return "", false, err
	}
	if got, err := getLeadRecord(leadID); err == nil {
		emitLeadQualified(got)
	}
	afterOpportunityCreated(oppID, 0)
	return oppID, true, nil
}

func recordInbound(hookID, status, note, email, oppID string, body []byte) {
	now := time.Now()
	payload := string(body)
	if len(payload) > 8000 {
		payload = payload[:8000] + "…"
	}
	if _, err := db.Exec(`INSERT INTO InboundWebhookEvent (id, webhookId, receivedAt, status, note, email, opportunityId, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		wfID("we"), hookID, now, status, text.Trunc(note, 500), text.Trunc(email, 255), nullStr(oppID), payload); err != nil {
		log.Printf("⚠️ webhook de entrada %s: não gravei o envio: %v", hookID, err)
	}
	_, _ = db.Exec(`UPDATE InboundWebhook SET received = received + 1, lastReceivedAt = ? WHERE id = ?`, now, hookID)
	// guarda os 200 últimos envios de cada webhook
	_, _ = db.Exec(`DELETE FROM InboundWebhookEvent WHERE webhookId = ? AND receivedAt < (SELECT t.r FROM (SELECT receivedAt AS r FROM InboundWebhookEvent WHERE webhookId = ? ORDER BY receivedAt DESC LIMIT 1 OFFSET 199) t)`, hookID, hookID)
}

// ---- cadastro (tela Configurações → Webhooks) ----

const inboundCols = `id, name, pipelineId, stageId, token, secret, secretEnc, requireSignature, mapping, active, received, lastReceivedAt, updatedAt, updatedBy`

// encryptInboundSecret cifra o segredo HMAC com DATA_KEY quando configurada; sem DATA_KEY (dev/testes) grava em
// `secret` para manter compatibilidade.
func encryptInboundSecret(plain string) (plainCol string, encCol any) {
	if enc, err := encryptDoc(plain); err == nil {
		return "", enc
	}
	return plain, nil
}

// redactedInbound omite o segredo HMAC na listagem e na edição (ele só aparece na criação e na rotação).
func redactedInbound(h inboundWebhook) inboundWebhook {
	h.Secret = ""
	return h
}

func scanInbound(sc interface{ Scan(...any) error }) (inboundWebhook, error) {
	var h inboundWebhook
	var mapping string
	var secretEnc sql.NullString
	var last sql.NullTime
	var at time.Time
	err := sc.Scan(&h.ID, &h.Name, &h.PipelineID, &h.StageID, &h.Token, &h.Secret, &secretEnc, &h.RequireSignature, &mapping, &h.Active, &h.Received, &last, &at, &h.UpdatedBy)
	if err != nil {
		return h, err
	}
	if secretEnc.Valid && secretEnc.String != "" {
		if plain, decErr := decryptDoc(secretEnc.String); decErr == nil {
			h.Secret = plain
		}
	}
	h.Mapping = decodeJSON([]byte(mapping), defaultMapping())
	if last.Valid {
		h.LastReceivedAt = &last.Time
	}
	h.UpdatedAt = &at
	h.Path = "/api/webhooks/in/" + h.Token
	return h, nil
}

var inboundByToken = func(token string) (inboundWebhook, error) {
	if len(token) < 20 || len(token) > 80 {
		return inboundWebhook{}, sql.ErrNoRows
	}
	return scanInbound(db.QueryRow(`SELECT `+inboundCols+` FROM InboundWebhook WHERE token = ?`, token))
}

func newInboundToken() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return "in_" + hex.EncodeToString(b)
}

func validateInbound(h *inboundWebhook) error {
	h.Name, h.PipelineID, h.StageID = clean(h.Name, 120), strings.TrimSpace(h.PipelineID), strings.TrimSpace(h.StageID)
	if h.Name == "" {
		return linkError("dê um nome ao webhook (ele vira a fonte dos leads)")
	}
	pid, ok, err := stagePipeline(h.StageID)
	if err != nil {
		return err
	}
	if !ok || pid != h.PipelineID {
		return linkError("escolha uma etapa do funil do webhook")
	}
	m := &h.Mapping
	for _, p := range []*string{&m.Email, &m.Name, &m.Phone, &m.Value, &m.Status} {
		*p = clean(*p, 120)
	}
	var vals []string
	for _, v := range m.StatusValues {
		if v = clean(v, 60); v != "" {
			vals = append(vals, v)
		}
	}
	if len(vals) > 20 {
		return linkError("até 20 valores de status")
	}
	m.StatusValues = vals
	return nil
}

func registerInboundWebhookRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/webhooks/in/{token}", handleInboundWebhook) // público: o token é a credencial
	mux.HandleFunc("/api/webhooks/inbound", enableCORS(handleInboundWebhooks))
	mux.HandleFunc("/api/webhooks/inbound/{id}", enableCORS(handleInboundWebhookByID))
	mux.HandleFunc("/api/webhooks/inbound/{id}/events", enableCORS(handleInboundWebhookEvents))
	mux.HandleFunc("/api/webhooks/inbound/{id}/rotate", enableCORS(handleInboundWebhookRotate))
	mux.HandleFunc("/api/webhooks/inbound/{id}/test", enableCORS(handleInboundWebhookTest))
}

func handleInboundWebhooks(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, err := db.Query(`SELECT ` + inboundCols + ` FROM InboundWebhook ORDER BY createdAt`)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		out := []inboundWebhook{}
		for rows.Next() {
			h, err := scanInbound(rows)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			out = append(out, redactedInbound(h))
		}
		writeJSON(w, http.StatusOK, out)
	case http.MethodPost:
		var h inboundWebhook
		if !readJSONBody(w, r, &h) {
			return
		}
		if err := validateInbound(&h); err != nil {
			writeLinkErr(w, err)
			return
		}
		h.ID, h.Token, h.Secret = wfID("ih"), newInboundToken(), newSecret()
		secretPlain, secretEnc := encryptInboundSecret(h.Secret)
		mapping, _ := json.Marshal(h.Mapping)
		now := time.Now()
		if _, err := db.Exec(`INSERT INTO InboundWebhook (id, name, pipelineId, stageId, token, secret, secretEnc, requireSignature, mapping, active, createdAt, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
			h.ID, h.Name, h.PipelineID, h.StageID, h.Token, secretPlain, secretEnc, h.RequireSignature, string(mapping), now, now, actorName(r)); err != nil {
			httpx.Err(w, err)
			return
		}
		log.Printf("AUTH: %s criou o webhook de entrada %s (funil %s)", actorName(r), h.ID, h.PipelineID)
		got, err := scanInbound(db.QueryRow(`SELECT `+inboundCols+` FROM InboundWebhook WHERE id = ?`, h.ID))
		if err != nil {
			httpx.Err(w, err)
			return
		}
		got.Secret = h.Secret // devolve uma única vez na criação para quem configurou copiar
		writeJSON(w, http.StatusCreated, got)
	default:
		methodNotAllowed(w)
	}
}

func handleInboundWebhookByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	switch r.Method {
	case http.MethodPut:
		var h inboundWebhook
		if !readJSONBody(w, r, &h) {
			return
		}
		if err := validateInbound(&h); err != nil {
			writeLinkErr(w, err)
			return
		}
		mapping, _ := json.Marshal(h.Mapping)
		res, err := db.Exec(`UPDATE InboundWebhook SET name = ?, pipelineId = ?, stageId = ?, requireSignature = ?, mapping = ?, active = ?, updatedAt = ?, updatedBy = ? WHERE id = ?`,
			h.Name, h.PipelineID, h.StageID, h.RequireSignature, string(mapping), h.Active, time.Now(), actorName(r), id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			var one int
			if db.QueryRow(`SELECT 1 FROM InboundWebhook WHERE id = ?`, id).Scan(&one) != nil {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
				return
			}
		}
		log.Printf("AUTH: %s editou o webhook de entrada %s", actorName(r), id)
		got, err := scanInbound(db.QueryRow(`SELECT `+inboundCols+` FROM InboundWebhook WHERE id = ?`, id))
		if err != nil {
			httpx.Err(w, err)
			return
		}
		writeJSON(w, http.StatusOK, redactedInbound(got))
	case http.MethodDelete:
		res, err := db.Exec(`DELETE FROM InboundWebhook WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
			return
		}
		_, _ = db.Exec(`DELETE FROM InboundWebhookEvent WHERE webhookId = ?`, id)
		log.Printf("AUTH: %s apagou o webhook de entrada %s", actorName(r), id)
		w.WriteHeader(http.StatusNoContent)
	default:
		methodNotAllowed(w)
	}
}

// POST /api/webhooks/inbound/{id}/rotate: troca o endereço (e o segredo). O antigo para de funcionar na hora.
func handleInboundWebhookRotate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	id := r.PathValue("id")
	newSec := newSecret()
	secretPlain, secretEnc := encryptInboundSecret(newSec)
	res, err := db.Exec(`UPDATE InboundWebhook SET token = ?, secret = ?, secretEnc = ?, updatedAt = ?, updatedBy = ? WHERE id = ?`, newInboundToken(), secretPlain, secretEnc, time.Now(), actorName(r), id)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
		return
	}
	log.Printf("AUTH: %s trocou o endereço do webhook de entrada %s", actorName(r), id)
	got, err := scanInbound(db.QueryRow(`SELECT `+inboundCols+` FROM InboundWebhook WHERE id = ?`, id))
	if err != nil {
		httpx.Err(w, err)
		return
	}
	got.Secret = newSec // devolve uma única vez na rotação
	writeJSON(w, http.StatusOK, got)
}

// POST /api/webhooks/inbound/{id}/test: processa um corpo de exemplo como se tivesse chegado de fora (de verdade:
// cria ou move a oportunidade). Sem corpo, usa um comprador fictício com e-mail @exemplo.com.
func handleInboundWebhookTest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	h, err := scanInbound(db.QueryRow(`SELECT `+inboundCols+` FROM InboundWebhook WHERE id = ?`, r.PathValue("id")))
	if errors.Is(err, sql.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, inboundMaxBody))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "corpo grande demais"})
		return
	}
	if strings.TrimSpace(string(body)) == "" {
		body = sampleInboundBody(h.Mapping)
	}
	res := processInbound(h, "application/json", body, "")
	afterInboundWebhook(h, res, wfID("teste")) // cada teste conta como um envio novo, mesmo com o corpo igual
	writeJSON(w, http.StatusOK, map[string]any{"result": res, "body": json.RawMessage(body)})
}

// sampleInboundBody monta um corpo que o mapeamento do webhook entende.
func sampleInboundBody(m inboundMapping) []byte {
	data := map[string]any{}
	set := func(path string, v any) {
		if path == "" {
			return
		}
		parts := strings.Split(path, ".")
		cur := data
		for _, p := range parts[:len(parts)-1] {
			next, ok := cur[p].(map[string]any)
			if !ok {
				next = map[string]any{}
				cur[p] = next
			}
			cur = next
		}
		cur[parts[len(parts)-1]] = v
	}
	set(firstNonEmpty(m.Email, "email"), "teste+"+strconv.FormatInt(time.Now().Unix(), 36)+"@exemplo.com")
	set(firstNonEmpty(m.Name, "name"), "Comprador de Teste")
	set(firstNonEmpty(m.Phone, "phone"), "+55 11 90000-0000")
	if m.ValueInCents {
		set(firstNonEmpty(m.Value, "value"), 19700)
	} else {
		set(firstNonEmpty(m.Value, "value"), 197.0)
	}
	if m.Status != "" && len(m.StatusValues) > 0 {
		set(m.Status, m.StatusValues[0])
	}
	b, _ := json.Marshal(data)
	return b
}

type inboundEventDTO struct {
	ID            string    `json:"id"`
	ReceivedAt    time.Time `json:"receivedAt"`
	Status        string    `json:"status"`
	Note          string    `json:"note"`
	Email         string    `json:"email,omitempty"`
	OpportunityID string    `json:"opportunityId,omitempty"`
	Payload       string    `json:"payload,omitempty"`
}

func handleInboundWebhookEvents(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	rows, err := db.Query(`SELECT id, receivedAt, status, note, email, opportunityId, payload FROM InboundWebhookEvent WHERE webhookId = ? ORDER BY receivedAt DESC LIMIT 50`, r.PathValue("id"))
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	out := []inboundEventDTO{}
	for rows.Next() {
		var e inboundEventDTO
		var opp, payload sql.NullString
		if err := rows.Scan(&e.ID, &e.ReceivedAt, &e.Status, &e.Note, &e.Email, &opp, &payload); err != nil {
			httpx.Err(w, err)
			return
		}
		e.OpportunityID, e.Payload = opp.String, payload.String
		out = append(out, e)
	}
	writeJSON(w, http.StatusOK, out)
}

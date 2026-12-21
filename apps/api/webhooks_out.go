package main

import (
	"bytes"
	"context"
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
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/outbox"
	"kalidash-logs/internal/platform/text"
)

// Webhooks de saída (D32). A equipe cadastra um endereço (Zapier, Make, n8n, o HubSpot do cliente...) e escolhe os
// eventos: quando eles acontecem, o servidor manda um POST com JSON. Cada envio é uma linha na fila WebhookDelivery
// (mesmo padrão do outbox dos e-mails): nova tentativa progressiva (1 min, 5 min, 30 min, 2 h), reenvio manual na
// tela e nada se perde se o destino estiver fora do ar. O passo de funil "Chamar webhook" usa a mesma fila.
//
// Assinatura: cada webhook tem um segredo. O cabeçalho X-Kalidash-Signature leva
//   t=<unix>,v1=<hex de HMAC-SHA256(segredo, "<unix>.<corpo>")>
// e o destino confere com o segredo dele (documentado na aba Documentação). X-Kalidash-Event diz o evento e
// X-Kalidash-Delivery o id do envio (o mesmo nas novas tentativas: use para não processar duas vezes).
//
// Segurança: só https (http só para localhost com WEBHOOK_ALLOW_PRIVATE=1, nos testes) e, na hora do envio, o
// endereço não pode resolver para rede interna (127.0.0.1, 10.x, 192.168.x, 169.254.x...): sem isso um webhook
// apontaria para dentro do servidor.

var webhookEvents = map[string]string{
	"oportunidade.criada":         "Oportunidade criada",
	"oportunidade.mudou_de_etapa": "Oportunidade mudou de etapa",
	"oportunidade.ganha":          "Oportunidade ganha",
	"oportunidade.perdida":        "Oportunidade perdida",
}

const webhookSchema = `
CREATE TABLE IF NOT EXISTS OutboundWebhook (
	id VARCHAR(64) PRIMARY KEY,
	name VARCHAR(120) NOT NULL,
	url VARCHAR(500) NOT NULL,
	secret VARCHAR(80) NOT NULL,
	events JSON NOT NULL,
	pipelineId VARCHAR(64) NULL,
	active TINYINT(1) NOT NULL DEFAULT 1,
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	updatedBy VARCHAR(160) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS WebhookDelivery (
	id VARCHAR(64) PRIMARY KEY,
	webhookId VARCHAR(64) NULL,
	url VARCHAR(500) NOT NULL,
	event VARCHAR(64) NOT NULL,
	entityId VARCHAR(64) NOT NULL DEFAULT '',
	payload MEDIUMTEXT NOT NULL,
	status VARCHAR(12) NOT NULL,
	attempts INT NOT NULL DEFAULT 0,
	runAt DATETIME NOT NULL,
	lockedAt DATETIME NULL,
	responseCode INT NOT NULL DEFAULT 0,
	lastError VARCHAR(500) NOT NULL DEFAULT '',
	idempotencyKey VARCHAR(255) NOT NULL,
	createdAt DATETIME NOT NULL,
	sentAt DATETIME NULL,
	UNIQUE KEY uq_whdelivery_idem (idempotencyKey),
	INDEX idx_whdelivery_due (status, runAt),
	INDEX idx_whdelivery_hook (webhookId, createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
` + inboundWebhookSchema

func ensureWebhookSchema() {
	for _, stmt := range splitStatements(webhookSchema) {
		if _, err := db.Exec(stmt); err != nil {
			log.Fatalf("❌ Erro ao criar as tabelas de webhooks: %v", err)
		}
	}
	// Onda 2 (11/12/2026): headers cifrados com DATA_KEY e corpo JSON customizado (WhatsApp, Slack, n8n...).
	if err := migrate.AddColumns(db,
		colSpec{Table: "OutboundWebhook", Name: "headersEnc", DDL: "TEXT NULL"},
		colSpec{Table: "OutboundWebhook", Name: "bodyTemplate", DDL: "MEDIUMTEXT NULL"},
		colSpec{Table: "OutboundWebhook", Name: "secretEnc", DDL: "TEXT NULL"},
		colSpec{Table: "InboundWebhook", Name: "secretEnc", DDL: "TEXT NULL"},
	); err != nil {
		log.Println("⚠️ colunas extras em OutboundWebhook/InboundWebhook:", err)
	}
	log.Println("✅ Webhooks de saída e de entrada prontos")
}

var forbiddenWebhookHeaders = map[string]bool{
	"host":              true,
	"content-length":    true,
	"transfer-encoding": true,
	"connection":        true,
	"user-agent":        true,
}

func validateCustomHeaders(in map[string]string) (map[string]string, error) {
	if len(in) == 0 {
		return nil, nil
	}
	if len(in) > 12 {
		return nil, linkError("use no máximo 12 cabeçalhos por destino")
	}
	out := make(map[string]string, len(in))
	for rawK, rawV := range in {
		k := strings.TrimSpace(rawK)
		v := strings.TrimSpace(rawV)
		if k == "" || v == "" {
			continue
		}
		if len(k) > 80 || len(v) > 2000 || strings.ContainsAny(k, " \t\r\n:") || strings.ContainsAny(v, "\r\n") {
			return nil, linkError("cabeçalho HTTP inválido: " + k)
		}
		low := strings.ToLower(k)
		if forbiddenWebhookHeaders[low] || strings.HasPrefix(low, "x-kalidash-") {
			return nil, linkError("o cabeçalho " + k + " é reservado pelo Kalidash")
		}
		out[k] = v
	}
	return out, nil
}

func encryptWebhookHeaders(headers map[string]string) (string, error) {
	if len(headers) == 0 {
		return "", nil
	}
	raw, err := json.Marshal(headers)
	if err != nil {
		return "", err
	}
	enc, err := encryptDoc(string(raw))
	if err != nil {
		return "", linkError("não é possível salvar cabeçalhos sem DATA_KEY configurada no servidor: " + err.Error())
	}
	return enc, nil
}

func decryptWebhookHeaders(enc string) (map[string]string, error) {
	if strings.TrimSpace(enc) == "" {
		return nil, nil
	}
	plain, err := decryptDoc(enc)
	if err != nil {
		return nil, err
	}
	var out map[string]string
	if err := json.Unmarshal([]byte(plain), &out); err != nil {
		return nil, err
	}
	return out, nil
}

// headerNamesOf devolve apenas os nomes ordenados dos cabeçalhos cifrados (nunca os valores).
func headerNamesOf(enc string) []string {
	if strings.TrimSpace(enc) == "" {
		return nil
	}
	m, err := decryptWebhookHeaders(enc)
	if err != nil {
		return []string{"(cabeçalhos cifrados)"}
	}
	names := make([]string, 0, len(m))
	for k := range m {
		names = append(names, k)
	}
	sort.Strings(names)
	return names
}

// ---- validação ----

func allowPrivateWebhooks() bool { return os.Getenv("WEBHOOK_ALLOW_PRIVATE") == "1" }

func validWebhookURL(raw string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" {
		return errors.New("endereço do webhook inválido")
	}
	if len(raw) > 500 {
		return errors.New("endereço do webhook longo demais (até 500 caracteres)")
	}
	if u.User != nil {
		return errors.New("tire usuário e senha do endereço (use o segredo da assinatura)")
	}
	switch u.Scheme {
	case "https":
		return nil
	case "http":
		if allowPrivateWebhooks() {
			return nil
		}
	}
	return errors.New("o webhook precisa de um endereço https://")
}

var blockedWebhookCIDRs = func() []*net.IPNet {
	cidrs := []string{
		"0.0.0.0/8",      // "esta rede" (RFC 1122)
		"100.64.0.0/10",  // CGNAT / Tailscale / infra interna (RFC 6598)
		"192.0.0.0/24",   // IETF protocol assignments
		"192.0.2.0/24",   // TEST-NET-1
		"198.18.0.0/15",  // benchmark (RFC 2544)
		"198.51.100.0/24", // TEST-NET-2
		"203.0.113.0/24", // TEST-NET-3
		"240.0.0.0/4",    // reservado
	}
	out := make([]*net.IPNet, 0, len(cidrs))
	for _, c := range cidrs {
		if _, n, err := net.ParseCIDR(c); err == nil {
			out = append(out, n)
		}
	}
	return out
}()

// privateIP: endereços que um webhook não pode alcançar (o próprio servidor, CGNAT, reservados e rede interna).
func privateIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	if v4 := ip.To4(); v4 != nil {
		ip = v4
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() || ip.IsMulticast() {
		return true
	}
	for _, n := range blockedWebhookCIDRs {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// webhookClient recusa, na hora de conectar, endereço que resolve para rede interna (mesmo que o DNS mude depois
// do cadastro). Trocável nos testes.
var webhookClient = &http.Client{
	Timeout: 10 * time.Second,
	Transport: &http.Transport{
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil {
				return nil, err
			}
			for _, ip := range ips {
				if privateIP(ip.IP) && !allowPrivateWebhooks() {
					return nil, fmt.Errorf("o endereço %s aponta para uma rede interna", host)
				}
			}
			if len(ips) == 0 {
				return nil, fmt.Errorf("o endereço %s não existe", host)
			}
			var d net.Dialer
			return d.DialContext(ctx, network, net.JoinHostPort(ips[0].IP.String(), port))
		},
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 10 * time.Second,
	},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func newSecret() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return "whsec_" + hex.EncodeToString(b)
}

// signPayload: "t=<unix>,v1=<hex HMAC-SHA256(segredo, "<unix>.<corpo>")>".
func signPayload(secret string, ts int64, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	fmt.Fprintf(mac, "%d.", ts)
	mac.Write(body)
	return fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(mac.Sum(nil)))
}

// ---- payload (D32) ----

type webhookPayload struct {
	Event       string         `json:"event"`
	EventLabel  string         `json:"eventLabel"`
	OccurredAt  time.Time      `json:"occurredAt"`
	Opportunity *payloadOpp    `json:"opportunity,omitempty"`
	Lead        *payloadLead   `json:"lead,omitempty"`
	Contact     payloadContact `json:"contact"`
	Company     *payloadNamed  `json:"company,omitempty"`
	Origin      *payloadOrigin `json:"origin,omitempty"`
	Test        bool           `json:"test,omitempty"`
}

type payloadNamed struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type payloadStage struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind"`
}

type payloadOpp struct {
	ID        string        `json:"id"`
	Title     string        `json:"title"`
	Value     *float64      `json:"value"`
	Currency  string        `json:"currency"`
	Pipeline  payloadNamed  `json:"pipeline"`
	Stage     payloadStage  `json:"stage"`
	FromStage *payloadStage `json:"fromStage,omitempty"`
	WonAt     *time.Time    `json:"wonAt,omitempty"`
	OwnerID   string        `json:"ownerId,omitempty"`
	Tags      []string      `json:"tags"`
	CreatedAt time.Time     `json:"createdAt"`
}

type payloadLead struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
}

type payloadContact struct {
	ID    string `json:"id,omitempty"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Phone string `json:"phone"`
}

type payloadOrigin struct {
	LeadID string            `json:"leadId"`
	Origin string            `json:"origin"` // INBOUND | OUTBOUND
	Source string            `json:"source"`
	UTM    map[string]string `json:"utm,omitempty"`
}

func oppPayload(event string, info oppInfo, from string) webhookPayload {
	p := webhookPayload{
		Event: event, EventLabel: firstNonEmpty(webhookEvents[event], event), OccurredAt: time.Now().UTC(),
		Opportunity: &payloadOpp{
			ID: info.ID, Title: info.Title, Value: info.Value, Currency: "BRL",
			Pipeline: payloadNamed{ID: info.PipelineID, Name: info.PipelineName},
			Stage:    payloadStage{ID: info.Stage, Name: info.StageName, Kind: info.StageKind},
			WonAt:    info.WonAt, OwnerID: info.OwnerID, Tags: info.Tags, CreatedAt: info.CreatedAt,
		},
		Contact: payloadContact{ID: info.ContactID, Name: info.ContactName, Email: info.ContactEmail, Phone: info.ContactPhone},
	}
	if p.Opportunity.Tags == nil {
		p.Opportunity.Tags = []string{}
	}
	if from != "" && from != info.Stage {
		fs := payloadStage{ID: from}
		_ = db.QueryRow(`SELECT name, kind FROM PipelineStage WHERE id = ?`, from).Scan(&fs.Name, &fs.Kind)
		p.Opportunity.FromStage = &fs
	}
	if info.CompanyID != "" {
		p.Company = &payloadNamed{ID: info.CompanyID, Name: info.CompanyName}
	}
	if l, err := leadForOpportunity(info.ID); err == nil {
		p.Origin = &payloadOrigin{LeadID: l.ID, Origin: l.Origin, Source: firstNonEmpty(strOf(l.CustomData["formSource"]), l.SourceName), UTM: utmOf(l.CustomData)}
		if p.Contact.Email == "" {
			p.Contact.Name, p.Contact.Email, p.Contact.Phone = l.Name, l.Email, l.Phone
		}
	}
	return p
}

// utmOf: as UTMs guardadas na atribuição do lead.
func utmOf(custom map[string]any) map[string]string {
	attr := stringMap(custom["attribution"])
	out := map[string]string{}
	for k, v := range attr {
		if strings.HasPrefix(k, "utm_") {
			out[k] = v
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// eventPayload monta o JSON de um evento de oportunidade ou de lead (passo "Chamar webhook").
func eventPayload(event, kind, id, from string) ([]byte, error) {
	if kind == "lead" {
		l, err := getLeadRecord(id)
		if err != nil {
			return nil, err
		}
		p := webhookPayload{Event: event, EventLabel: event, OccurredAt: time.Now().UTC(),
			Lead:    &payloadLead{ID: l.ID, Name: l.Name, Status: l.Status},
			Contact: payloadContact{ID: l.PersonID, Name: l.Name, Email: l.Email, Phone: l.Phone},
			Origin:  &payloadOrigin{LeadID: l.ID, Origin: l.Origin, Source: firstNonEmpty(strOf(l.CustomData["formSource"]), l.SourceName), UTM: utmOf(l.CustomData)}}
		return json.Marshal(p)
	}
	info, err := loadOppInfo(id)
	if err != nil {
		return nil, err
	}
	return json.Marshal(oppPayload(event, info, from))
}

// ---- fila ----

type delivery struct {
	Key       string
	WebhookID string // vazio no passo "Chamar webhook" (sem assinatura)
	URL       string
	Event     string
	EntityID  string
	Payload   []byte
}

func enqueueDelivery(x execer, d delivery, now time.Time) (bool, error) {
	res, err := x.Exec(`INSERT IGNORE INTO WebhookDelivery (id, webhookId, url, event, entityId, payload, status, attempts, runAt, idempotencyKey, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?, ?)`,
		wfID("wd"), nullStr(d.WebhookID), d.URL, d.Event, d.EntityID, string(d.Payload), now, text.Trunc(d.Key, 255), now)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// emitOutboundWebhooks: um envio por webhook ativo que assina o evento (e, se tiver funil, só desse funil). Uma vez
// por webhook, evento, oportunidade e etapa.
func emitOutboundWebhooks(event string, info oppInfo, from string) {
	if !funnelAutomationsEnabled() || webhookEvents[event] == "" {
		return
	}
	rows, err := db.Query(`SELECT id, url, events, pipelineId, bodyTemplate FROM OutboundWebhook WHERE active = 1`)
	if err != nil {
		log.Printf("⚠️ webhooks de saída (%s): %v", event, err)
		return
	}
	type hook struct{ id, url, pipeline, bodyTemplate string }
	var hooks []hook
	for rows.Next() {
		var h hook
		var evs string
		var pid, bodyTpl sql.NullString
		if err := rows.Scan(&h.id, &h.url, &evs, &pid, &bodyTpl); err != nil {
			continue
		}
		h.pipeline, h.bodyTemplate = pid.String, strings.TrimSpace(bodyTpl.String)
		if !containsStr(decodeJSON([]byte(evs), []string{}), event) || (h.pipeline != "" && h.pipeline != info.PipelineID) {
			continue
		}
		hooks = append(hooks, h)
	}
	rows.Close()
	if len(hooks) == 0 {
		return
	}
	defaultBody, err := json.Marshal(oppPayload(event, info, from))
	if err != nil {
		return
	}
	var ctx autoEntityContext
	ctxLoaded := false
	now := time.Now()
	for _, h := range hooks {
		body := defaultBody
		if h.bodyTemplate != "" {
			if !ctxLoaded {
				ctx = loadAutoEntityContext("opportunity", info.ID)
				ctxLoaded = true
			}
			if customBody, err := renderAutoJSONTemplate(h.bodyTemplate, ctx); err == nil {
				body = customBody
			} else {
				log.Printf("⚠️ webhook de saída %s (corpo JSON): %v", h.id, err)
				continue
			}
		}
		key := strings.Join([]string{h.id, event, info.ID, info.Stage}, ":")
		if _, err := enqueueDelivery(db, delivery{Key: key, WebhookID: h.id, URL: h.url, Event: event, EntityID: info.ID, Payload: body}, now); err != nil {
			log.Printf("⚠️ webhook de saída %s: %v", h.id, err)
		}
	}
}

func containsStr(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// deliveryError: falha de envio. retry=false quando o destino recusou de vez (4xx que não seja 408/429).
type deliveryError struct {
	msg   string
	code  int
	retry bool
}

func (e deliveryError) Error() string { return e.msg }

// sendWebhook faz o POST sem cabeçalhos extras (compatibilidade com os testes e passos por URL direta).
func sendWebhook(urlStr, secret, event, deliveryID string, body []byte, now time.Time) (int, error) {
	return sendWebhookWithHeaders(urlStr, secret, event, deliveryID, body, nil, now)
}

// sendWebhookWithHeaders faz o POST aplicando cabeçalhos customizados (cifrados no servidor) e sempre garantindo os
// cabeçalhos reservados do Kalidash.
func sendWebhookWithHeaders(urlStr, secret, event, deliveryID string, body []byte, customHeaders map[string]string, now time.Time) (int, error) {
	if err := validWebhookURL(urlStr); err != nil {
		return 0, deliveryError{msg: err.Error()}
	}
	req, err := http.NewRequest(http.MethodPost, urlStr, bytes.NewReader(body))
	if err != nil {
		return 0, deliveryError{msg: err.Error()}
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range customHeaders {
		low := strings.ToLower(strings.TrimSpace(k))
		if low == "" || forbiddenWebhookHeaders[low] || strings.HasPrefix(low, "x-kalidash-") {
			continue
		}
		req.Header.Set(k, v)
	}
	req.Header.Set("User-Agent", "Kalidash-Webhooks/1.0")
	req.Header.Set("X-Kalidash-Event", event)
	req.Header.Set("X-Kalidash-Delivery", deliveryID)
	if secret != "" {
		req.Header.Set("X-Kalidash-Signature", signPayload(secret, now.Unix(), body))
	}
	resp, err := webhookClient.Do(req)
	if err != nil {
		return 0, deliveryError{msg: err.Error(), retry: true}
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return resp.StatusCode, nil
	}
	retry := resp.StatusCode >= 500 || resp.StatusCode == 408 || resp.StatusCode == 429
	return resp.StatusCode, deliveryError{msg: "o destino respondeu " + strconv.Itoa(resp.StatusCode), code: resp.StatusCode, retry: retry}
}

func runDeliveriesOnce(now time.Time) int {
	ids, err := outbox.Queue{DB: db, Table: "WebhookDelivery", OrderBy: "runAt"}.Claim(now, 20)
	if err != nil {
		log.Printf("⚠️ fila de webhooks: %v", err)
	}
	for _, id := range ids {
		processDelivery(id, now)
	}
	return len(ids)
}

func processDelivery(id string, now time.Time) {
	var urlStr, event, payload string
	var hookID sql.NullString
	var attempts int
	if err := db.QueryRow(`SELECT webhookId, url, event, payload, attempts FROM WebhookDelivery WHERE id = ?`, id).Scan(&hookID, &urlStr, &event, &payload, &attempts); err != nil {
		log.Printf("⚠️ fila de webhooks: %v", err)
		return
	}
	var secret string
	var customHeaders map[string]string
	if hookID.Valid {
		var active bool
		var headersEnc, secretEnc sql.NullString
		err := db.QueryRow(`SELECT secret, secretEnc, active, headersEnc FROM OutboundWebhook WHERE id = ?`, hookID.String).Scan(&secret, &secretEnc, &active, &headersEnc)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && !active) {
			finishDelivery(id, "CANCELED", 0, "o webhook foi apagado ou desligado antes do envio", nil, now)
			return
		}
		if err != nil {
			at := now.Add(outbox.RetryDelay(attempts))
			finishDelivery(id, outbox.Queued, 0, err.Error(), &at, now)
			return
		}
		if secretEnc.Valid && strings.TrimSpace(secretEnc.String) != "" {
			plain, decErr := decryptDoc(secretEnc.String)
			if decErr != nil {
				finishDelivery(id, outbox.Failed, 0, "não foi possível decifrar o segredo do webhook (verifique DATA_KEY)", nil, now)
				return
			}
			secret = plain
		}
		if headersEnc.Valid && strings.TrimSpace(headersEnc.String) != "" {
			hdrs, decErr := decryptWebhookHeaders(headersEnc.String)
			if decErr != nil {
				finishDelivery(id, outbox.Failed, 0, "não foi possível decifrar os cabeçalhos (verifique DATA_KEY)", nil, now)
				return
			}
			customHeaders = hdrs
		}
	}
	code, err := sendWebhookWithHeaders(urlStr, secret, event, id, []byte(payload), customHeaders, now)
	if err == nil {
		finishDelivery(id, "SENT", code, "", nil, now)
		return
	}
	var de deliveryError
	if errors.As(err, &de) && de.retry && attempts < outbox.MaxAttempts {
		at := now.Add(outbox.RetryDelay(attempts))
		finishDelivery(id, outbox.Queued, code, err.Error(), &at, now)
		return
	}
	finishDelivery(id, outbox.Failed, code, err.Error(), nil, now)
}

func finishDelivery(id, status string, code int, errMsg string, runAt *time.Time, now time.Time) {
	var sentAt any
	if status == "SENT" {
		sentAt = now
	}
	var at any
	if runAt != nil {
		at = *runAt
	}
	if _, err := db.Exec(`UPDATE WebhookDelivery SET status = ?, responseCode = ?, lastError = ?, lockedAt = NULL, sentAt = COALESCE(?, sentAt), runAt = COALESCE(?, runAt) WHERE id = ? AND status = 'SENDING'`,
		status, code, text.Trunc(errMsg, 500), sentAt, at, id); err != nil {
		log.Printf("⚠️ fila de webhooks: não gravei o resultado de %s: %v", id, err)
	}
}

// ---- rotas ----

type outboundWebhookDTO struct {
	ID           string            `json:"id"`
	Name         string            `json:"name"`
	URL          string            `json:"url"`
	Secret       string            `json:"secret,omitempty"`
	Events       []string          `json:"events"`
	PipelineID   string            `json:"pipelineId"`
	Active       bool              `json:"active"`
	Headers      map[string]string `json:"headers,omitempty"`      // só entrada (cifrado em headersEnc com DATA_KEY)
	ClearHeaders bool              `json:"clearHeaders,omitempty"` // só entrada: limpa headersEnc explicitamente
	HeaderNames  []string          `json:"headerNames,omitempty"`  // só saída: nomes dos cabeçalhos, nunca valores
	BodyTemplate string            `json:"bodyTemplate,omitempty"`
	UpdatedAt    *time.Time        `json:"updatedAt,omitempty"`
	UpdatedBy    string            `json:"updatedBy,omitempty"`
	Sent         int               `json:"sent"`
	Failed       int               `json:"failed"`
	Queued       int               `json:"queued"`
	LastSentAt   *time.Time        `json:"lastSentAt,omitempty"`
}

func registerWebhookRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/webhooks/outbound", enableCORS(handleOutboundWebhooks))
	mux.HandleFunc("/api/webhooks/outbound/{id}", enableCORS(handleOutboundWebhookByID))
	mux.HandleFunc("/api/webhooks/outbound/{id}/test", enableCORS(handleOutboundWebhookTest))
	mux.HandleFunc("/api/webhooks/deliveries", enableCORS(handleWebhookDeliveries))
	mux.HandleFunc("/api/webhooks/deliveries/{id}/retry", enableCORS(handleWebhookDeliveryRetry))
	registerInboundWebhookRoutes(mux)
}

func validateOutbound(h *outboundWebhookDTO) error {
	h.Name, h.URL, h.PipelineID = clean(h.Name, 120), strings.TrimSpace(h.URL), strings.TrimSpace(h.PipelineID)
	if h.Name == "" {
		return linkError("dê um nome ao webhook")
	}
	if err := validWebhookURL(h.URL); err != nil {
		return linkError(err.Error())
	}
	evs := []string{}
	for _, e := range h.Events {
		if webhookEvents[e] == "" {
			return linkError("evento desconhecido: " + e)
		}
		if !containsStr(evs, e) {
			evs = append(evs, e)
		}
	}
	h.Events = evs
	h.BodyTemplate = strings.TrimSpace(h.BodyTemplate)
	if err := validateJSONTemplate(h.BodyTemplate); err != nil {
		return linkError(err.Error())
	}
	if len(h.Headers) > 0 {
		cleanHdrs, err := validateCustomHeaders(h.Headers)
		if err != nil {
			return err
		}
		h.Headers = cleanHdrs
	}
	if h.PipelineID != "" {
		var one int
		if err := db.QueryRow(`SELECT 1 FROM Pipeline WHERE id = ?`, h.PipelineID).Scan(&one); errors.Is(err, sql.ErrNoRows) {
			return linkError("o funil escolhido não existe")
		} else if err != nil {
			return err
		}
	}
	return nil
}

func listOutbound(id string) ([]outboundWebhookDTO, error) {
	q := `SELECT h.id, h.name, h.url, h.events, h.pipelineId, h.active, h.headersEnc, h.bodyTemplate, h.updatedAt, h.updatedBy,
		COALESCE(SUM(d.status = 'SENT'), 0), COALESCE(SUM(d.status = 'FAILED'), 0), COALESCE(SUM(d.status IN ('QUEUED', 'SENDING')), 0), MAX(d.sentAt)
		FROM OutboundWebhook h LEFT JOIN WebhookDelivery d ON d.webhookId = h.id`
	var args []any
	if id != "" {
		q += ` WHERE h.id = ?`
		args = append(args, id)
	}
	q += ` GROUP BY h.id, h.name, h.url, h.events, h.pipelineId, h.active, h.headersEnc, h.bodyTemplate, h.updatedAt, h.updatedBy ORDER BY h.createdAt`
	rows, err := db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []outboundWebhookDTO{}
	for rows.Next() {
		var h outboundWebhookDTO
		var evs string
		var pid, headersEnc, bodyTpl sql.NullString
		var at time.Time
		var last sql.NullTime
		if err := rows.Scan(&h.ID, &h.Name, &h.URL, &evs, &pid, &h.Active, &headersEnc, &bodyTpl, &at, &h.UpdatedBy, &h.Sent, &h.Failed, &h.Queued, &last); err != nil {
			return nil, err
		}
		h.Events, h.PipelineID, h.UpdatedAt = decodeJSON([]byte(evs), []string{}), pid.String, &at
		h.HeaderNames = headerNamesOf(headersEnc.String)
		h.BodyTemplate = bodyTpl.String
		if last.Valid {
			h.LastSentAt = &last.Time
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

func readJSONBody(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return false
	}
	return true
}

func handleOutboundWebhooks(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		list, err := listOutbound("")
		if err != nil {
			httpx.Err(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"webhooks": list, "events": webhookEvents})
	case http.MethodPost:
		var h outboundWebhookDTO
		if !readJSONBody(w, r, &h) {
			return
		}
		if err := validateOutbound(&h); err != nil {
			writeLinkErr(w, err)
			return
		}
		headersEnc, err := encryptWebhookHeaders(h.Headers)
		if err != nil {
			writeLinkErr(w, err)
			return
		}
		h.ID, h.Secret = wfID("wh"), newSecret()
		now := time.Now()
		evs, _ := json.Marshal(h.Events)
		plainSec, encSec := encryptInboundSecret(h.Secret)
		if _, err := db.Exec(`INSERT INTO OutboundWebhook (id, name, url, secret, secretEnc, events, pipelineId, active, headersEnc, bodyTemplate, createdAt, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
			h.ID, h.Name, h.URL, plainSec, encSec, string(evs), nullStr(h.PipelineID), nullStr(headersEnc), nullStr(h.BodyTemplate), now, now, actorName(r)); err != nil {
			httpx.Err(w, err)
			return
		}
		log.Printf("AUTH: %s criou o webhook de saída %s (%s)", actorName(r), h.ID, h.URL)
		list, err := listOutbound(h.ID)
		if err != nil || len(list) == 0 {
			httpx.Err(w, err)
			return
		}
		got := list[0]
		got.Secret = h.Secret // o segredo aparece inteiro só na criação
		writeJSON(w, http.StatusCreated, got)
	default:
		methodNotAllowed(w)
	}
}

func handleOutboundWebhookByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	switch r.Method {
	case http.MethodGet:
		list, err := listOutbound(id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if len(list) == 0 {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
			return
		}
		got := list[0]
		writeJSON(w, http.StatusOK, got)
	case http.MethodPut:
		var h outboundWebhookDTO
		if !readJSONBody(w, r, &h) {
			return
		}
		if err := validateOutbound(&h); err != nil {
			writeLinkErr(w, err)
			return
		}
		evs, _ := json.Marshal(h.Events)
		var res sql.Result
		var err error
		if h.ClearHeaders {
			res, err = db.Exec(`UPDATE OutboundWebhook SET name = ?, url = ?, events = ?, pipelineId = ?, active = ?, headersEnc = NULL, bodyTemplate = ?, updatedAt = ?, updatedBy = ? WHERE id = ?`,
				h.Name, h.URL, string(evs), nullStr(h.PipelineID), h.Active, nullStr(h.BodyTemplate), time.Now(), actorName(r), id)
		} else if len(h.Headers) > 0 {
			enc, encErr := encryptWebhookHeaders(h.Headers)
			if encErr != nil {
				writeLinkErr(w, encErr)
				return
			}
			res, err = db.Exec(`UPDATE OutboundWebhook SET name = ?, url = ?, events = ?, pipelineId = ?, active = ?, headersEnc = ?, bodyTemplate = ?, updatedAt = ?, updatedBy = ? WHERE id = ?`,
				h.Name, h.URL, string(evs), nullStr(h.PipelineID), h.Active, nullStr(enc), nullStr(h.BodyTemplate), time.Now(), actorName(r), id)
		} else {
			res, err = db.Exec(`UPDATE OutboundWebhook SET name = ?, url = ?, events = ?, pipelineId = ?, active = ?, bodyTemplate = ?, updatedAt = ?, updatedBy = ? WHERE id = ?`,
				h.Name, h.URL, string(evs), nullStr(h.PipelineID), h.Active, nullStr(h.BodyTemplate), time.Now(), actorName(r), id)
		}
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			var one int
			if db.QueryRow(`SELECT 1 FROM OutboundWebhook WHERE id = ?`, id).Scan(&one) != nil {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
				return
			}
		}
		log.Printf("AUTH: %s editou o webhook de saída %s", actorName(r), id)
		list, err := listOutbound(id)
		if err != nil || len(list) == 0 {
			httpx.Err(w, err)
			return
		}
		writeJSON(w, http.StatusOK, list[0])
	case http.MethodDelete:
		res, err := db.Exec(`DELETE FROM OutboundWebhook WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
			return
		}
		log.Printf("AUTH: %s apagou o webhook de saída %s", actorName(r), id)
		w.WriteHeader(http.StatusNoContent)
	default:
		methodNotAllowed(w)
	}
}

// POST /api/webhooks/outbound/{id}/test: põe na fila um envio de exemplo (test:true), com a última oportunidade
// ganha se houver, ou dados fictícios. Volta já com o resultado da primeira tentativa.
func handleOutboundWebhookTest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	id := r.PathValue("id")
	var urlStr, secret string
	var secretEnc, headersEnc, bodyTpl sql.NullString
	if err := db.QueryRow(`SELECT url, secret, secretEnc, headersEnc, bodyTemplate FROM OutboundWebhook WHERE id = ?`, id).Scan(&urlStr, &secret, &secretEnc, &headersEnc, &bodyTpl); errors.Is(err, sql.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "webhook não encontrado"})
		return
	} else if err != nil {
		httpx.Err(w, err)
		return
	}
	if secretEnc.Valid && strings.TrimSpace(secretEnc.String) != "" {
		plain, decErr := decryptDoc(secretEnc.String)
		if decErr != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "não foi possível decifrar o segredo do webhook (verifique DATA_KEY)"})
			return
		}
		secret = plain
	}
	var customHeaders map[string]string
	if headersEnc.Valid && strings.TrimSpace(headersEnc.String) != "" {
		hdrs, decErr := decryptWebhookHeaders(headersEnc.String)
		if decErr != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "não foi possível decifrar os cabeçalhos (verifique DATA_KEY)"})
			return
		}
		customHeaders = hdrs
	}
	p := samplePayload()
	body, _ := json.Marshal(p)
	var renderedPreview any = p
	if strings.TrimSpace(bodyTpl.String) != "" {
		val := 4900.0
		sampleCtx := autoEntityContext{
			Kind: "opportunity", ID: "opp_exemplo", Name: "Exemplo — Consultoria",
			ContactName: "Maria Exemplo", Email: "maria@exemplo.com.br", Phone: "+55 11 90000-0000",
			CompanyName: "Empresa Exemplo", Origin: "INBOUND", SourceName: "Site — diagnostico",
			PipelineName: "Q4", StageName: "Ganho", Value: &val,
			CustomData: map[string]any{"attribution": map[string]any{"utm_source": "meta", "utm_medium": "cpc"}},
		}
		customBody, rErr := renderAutoJSONTemplate(bodyTpl.String, sampleCtx)
		if rErr != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": rErr.Error()})
			return
		}
		body = customBody
		_ = json.Unmarshal(customBody, &renderedPreview)
	}
	now := time.Now()
	deliveryID := wfID("wd")
	code, err := sendWebhookWithHeaders(urlStr, secret, p.Event, deliveryID, body, customHeaders, now)
	status, errMsg := "SENT", ""
	if err != nil {
		status, errMsg = outbox.Failed, err.Error()
	}
	var sentAt any
	if status == "SENT" {
		sentAt = now
	}
	_, _ = db.Exec(`INSERT INTO WebhookDelivery (id, webhookId, url, event, entityId, payload, status, attempts, runAt, responseCode, lastError, idempotencyKey, createdAt, sentAt) VALUES (?, ?, ?, ?, '', ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
		deliveryID, id, urlStr, p.Event, string(body), status, now, code, text.Trunc(errMsg, 500), "teste:"+deliveryID, now, sentAt)
	writeJSON(w, http.StatusOK, map[string]any{"status": status, "responseCode": code, "error": errMsg, "payload": renderedPreview})
}

func samplePayload() webhookPayload {
	v := 4900.0
	now := time.Now().UTC()
	return webhookPayload{
		Event: "oportunidade.ganha", EventLabel: webhookEvents["oportunidade.ganha"], OccurredAt: now, Test: true,
		Opportunity: &payloadOpp{ID: "opp_exemplo", Title: "Exemplo — Consultoria", Value: &v, Currency: "BRL",
			Pipeline: payloadNamed{ID: "q4", Name: "Funil de exemplo"}, Stage: payloadStage{ID: "q4:ganho", Name: "Ganho", Kind: "WON"},
			WonAt: &now, Tags: []string{"Exemplo"}, CreatedAt: now.Add(-72 * time.Hour)},
		Contact: payloadContact{Name: "Maria Exemplo", Email: "maria@exemplo.com.br", Phone: "+55 11 90000-0000"},
		Origin:  &payloadOrigin{LeadID: "l_exemplo", Origin: "INBOUND", Source: "Site", UTM: map[string]string{"utm_source": "meta", "utm_medium": "cpc"}},
	}
}

type deliveryDTO struct {
	ID           string     `json:"id"`
	WebhookID    string     `json:"webhookId,omitempty"`
	URL          string     `json:"url"`
	Event        string     `json:"event"`
	EntityID     string     `json:"entityId,omitempty"`
	Status       string     `json:"status"`
	Attempts     int        `json:"attempts"`
	ResponseCode int        `json:"responseCode,omitempty"`
	LastError    string     `json:"lastError,omitempty"`
	RunAt        time.Time  `json:"runAt"`
	CreatedAt    time.Time  `json:"createdAt"`
	SentAt       *time.Time `json:"sentAt,omitempty"`
}

func handleWebhookDeliveries(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	q := `SELECT id, webhookId, url, event, entityId, status, attempts, responseCode, lastError, runAt, createdAt, sentAt FROM WebhookDelivery WHERE 1=1`
	var args []any
	if id := r.URL.Query().Get("webhookId"); id != "" {
		q += ` AND webhookId = ?`
		args = append(args, id)
	}
	if st := r.URL.Query().Get("status"); st != "" {
		q += ` AND status = ?`
		args = append(args, st)
	}
	limit := atoiOr(r.URL.Query().Get("limit"), 50)
	if limit < 1 || limit > 500 {
		limit = 50
	}
	q += ` ORDER BY createdAt DESC LIMIT ?`
	args = append(args, limit)
	rows, err := db.Query(q, args...)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	out := []deliveryDTO{}
	for rows.Next() {
		var d deliveryDTO
		var hook sql.NullString
		var sent sql.NullTime
		if err := rows.Scan(&d.ID, &hook, &d.URL, &d.Event, &d.EntityID, &d.Status, &d.Attempts, &d.ResponseCode, &d.LastError, &d.RunAt, &d.CreatedAt, &sent); err != nil {
			httpx.Err(w, err)
			return
		}
		d.WebhookID = hook.String
		if sent.Valid {
			d.SentAt = &sent.Time
		}
		out = append(out, d)
	}
	writeJSON(w, http.StatusOK, out)
}

func handleWebhookDeliveryRetry(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	res, err := db.Exec(`UPDATE WebhookDelivery SET status = 'QUEUED', attempts = 0, runAt = ?, lastError = '', lockedAt = NULL WHERE id = ? AND status IN ('FAILED', 'CANCELED')`, time.Now(), r.PathValue("id"))
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "só um envio que falhou ou foi cancelado volta para a fila"})
		return
	}
	log.Printf("AUTH: %s reenviou o webhook %s", actorName(r), r.PathValue("id"))
	writeJSON(w, http.StatusOK, map[string]string{"status": "QUEUED"})
}

package automations

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"kalidash-logs/internal/hubspot"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/env"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/mail"
	"kalidash-logs/internal/platform/mail/resend"
	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/outbox"
	"kalidash-logs/internal/platform/text"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

// Automações de e-mail no servidor (D27, D38, D39). Fluxos PRONTOS que se ligam e desligam: cada um tem um
// evento de origem, um modelo de e-mail (EmailTemplate) e um atraso. Quando o evento acontece, o servidor grava um
// EmailJob (a fila, no MySQL); um worker em goroutine envia pelo Resend, com nova tentativa progressiva. Nada
// depende de navegador aberto. Com o HubSpot conectado, o modelo pode ser um e-mail de lá ("hs:<id>"): o worker pede
// ao HubSpot que entregue (hubspot_send.go).
//
// Desligado por padrão: com EMAIL_AUTOMATIONS=1 a API cria EmailTemplate, EmailAutomation e EmailJob na subida
// (CREATE TABLE IF NOT EXISTS, nada é alterado nem apagado), registra /api/email/* e liga o worker.
//
// Eventos emitidos hoje:
//   lead.criado          IngestLead (formulário do site e connect.js), na MESMA transação do lead (outbox)
//   newsletter.inscrito  idem, quando a inscrição vem da newsletter do blog
//   oportunidade.ganha   mover a oportunidade para uma etapa Ganha (/api/leads/move, webhook de entrada, automação)
//   material.pedido      formulário de um material do site (public_leads.go)
//
// Além do catálogo, os passos de funil ("Enviar e-mail com um modelo", funnel_automations.go no main) põem e-mails
// direto na fila com EnqueueDirect: o modelo e o nome do passo vão no job (templateId, label).
//
// Um e-mail por fluxo e por registro: a chave de idempotência (fluxo:entidade:id) é única na fila e vai também
// para o Resend (Idempotency-Key), então clique duplo, nova tentativa ou reenvio do formulário não duplicam.

func Enabled() bool { return os.Getenv("EMAIL_AUTOMATIONS") == "1" }

const emailSchema = `
CREATE TABLE IF NOT EXISTS EmailTemplate (
	id VARCHAR(64) PRIMARY KEY,
	name VARCHAR(160) NOT NULL,
	tag VARCHAR(80) NOT NULL DEFAULT '',
	subject VARCHAR(200) NOT NULL,
	html MEDIUMTEXT NOT NULL,
	design JSON NULL,
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS EmailAutomation (
	id VARCHAR(64) PRIMARY KEY,
	active TINYINT(1) NOT NULL DEFAULT 0,
	templateId VARCHAR(64) NULL,
	delayMinutes INT NOT NULL DEFAULT 0,
	updatedAt DATETIME NOT NULL,
	updatedBy VARCHAR(160) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS EmailJob (
	id VARCHAR(64) PRIMARY KEY,
	automationId VARCHAR(64) NOT NULL,
	event VARCHAR(64) NOT NULL,
	entityKind VARCHAR(16) NOT NULL,
	entityId VARCHAR(64) NOT NULL,
	entityName VARCHAR(255) NOT NULL DEFAULT '',
	toEmail VARCHAR(255) NOT NULL,
	vars JSON NULL,
	subject VARCHAR(200) NOT NULL DEFAULT '',
	status VARCHAR(12) NOT NULL,
	attempts INT NOT NULL DEFAULT 0,
	runAt DATETIME NOT NULL,
	lockedAt DATETIME NULL,
	lastError VARCHAR(500) NOT NULL DEFAULT '',
	providerId VARCHAR(80) NOT NULL DEFAULT '',
	idempotencyKey VARCHAR(200) NOT NULL,
	createdAt DATETIME NOT NULL,
	sentAt DATETIME NULL,
	UNIQUE KEY uq_emailjob_idem (idempotencyKey),
	INDEX idx_emailjob_due (status, runAt),
	INDEX idx_emailjob_created (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func (mod *Module) ensureEmailSchema(extra ...string) {
	for _, stmt := range dbx.SplitStatements(emailSchema + strings.Join(extra, "")) {
		if _, err := mod.db.Exec(stmt); err != nil {
			log.Fatalf("❌ Erro ao criar tabelas de e-mail: %v", err)
		}
	}
	// E-mails de passo de funil (EnqueueDirect): o modelo e o nome do passo ficam no próprio job.
	if err := migrate.AddColumns(mod.db,
		migrate.Column{Table: "EmailJob", Name: "templateId", DDL: "VARCHAR(64) NULL"},
		migrate.Column{Table: "EmailJob", Name: "label", DDL: "VARCHAR(160) NOT NULL DEFAULT ''"},
	); err != nil {
		log.Fatalf("❌ Erro ao atualizar a fila de e-mail: %v", err)
	}
	log.Println("✅ Tabelas de modelos, automações e fila de e-mail prontas (EMAIL_AUTOMATIONS=1)")
}

// ---- catálogo de fluxos prontos (D27) ----

type emailFlow struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Event        string `json:"event"`
	EventLabel   string `json:"eventLabel"`
	Recipient    string `json:"recipient"`
	Detail       string `json:"detail"`
	DefaultDelay int    `json:"defaultDelayMinutes"`
	// StopIfContacted: na hora do envio, desiste se o lead já não está ativo ou já teve o primeiro contato.
	StopIfContacted bool `json:"stopIfContacted"`
}

// Flows é o catálogo de fluxos prontos.
var Flows = []emailFlow{
	{ID: "lead-boas-vindas", Name: "Boas-vindas ao lead", Event: "lead.criado", EventLabel: "Lead criado (formulário)",
		Recipient: "O lead", Detail: "Assim que alguém envia um formulário do site ou de um projeto conectado."},
	{ID: "lead-follow-up", Name: "Follow-up do lead sem contato", Event: "lead.criado", EventLabel: "Lead criado (formulário)",
		Recipient: "O lead", Detail: "Depois do atraso, só se o lead continua ativo e ninguém registrou o primeiro contato.",
		DefaultDelay: 2 * 24 * 60, StopIfContacted: true},
	{ID: "newsletter-boas-vindas", Name: "Boas-vindas à newsletter", Event: "newsletter.inscrito", EventLabel: "Inscrição na newsletter do blog",
		Recipient: "Quem se inscreveu", Detail: "Logo depois da inscrição pelo blog."},
	{ID: "cliente-boas-vindas", Name: "Boas-vindas ao cliente", Event: "oportunidade.ganha", EventLabel: "Oportunidade ganha",
		Recipient: "O contato da oportunidade", Detail: "Quando a oportunidade chega a uma etapa do tipo Ganha."},
	{ID: "material-entrega", Name: "Entrega do material", Event: "material.pedido", EventLabel: "Pedido de material (site)",
		Recipient: "Quem pediu o material", Detail: "Quando alguém preenche o formulário de um material do site. Use {{material}} e {{link_material}} no modelo. Um por pessoa e material."},
}

func flowByID(id string) (emailFlow, bool) {
	for _, f := range Flows {
		if f.ID == id {
			return f, true
		}
	}
	return emailFlow{}, false
}

// ---- eventos → fila ----

// Event é o que aconteceu e a quem escrever. Vars alimenta o modelo ({{nome}}, {{primeiro_nome}}...).
type Event struct {
	Event      string
	EntityKind string // lead, opportunity
	EntityID   string
	EntityName string
	To         string
	Vars       map[string]string
}

// Enqueue grava na fila um job por fluxo ATIVO ligado ao evento. Com tx, entra na mesma transação da
// mudança (outbox: ou os dois, ou nenhum). Devolve quantos jobs novos entraram (repetidos são ignorados).
func Enqueue(x dbx.Execer, ev Event, now time.Time) (int, error) {
	if !Enabled() || strings.TrimSpace(ev.To) == "" {
		return 0, nil
	}
	rows, err := x.Query(`SELECT id, delayMinutes FROM EmailAutomation WHERE active = 1 AND templateId IS NOT NULL`)
	if err != nil {
		return 0, err
	}
	type on struct {
		id    string
		delay int
	}
	var active []on
	for rows.Next() {
		var a on
		if err := rows.Scan(&a.id, &a.delay); err != nil {
			rows.Close()
			return 0, err
		}
		active = append(active, a)
	}
	rows.Close()
	vars := map[string]string{"email": ev.To}
	for k, v := range ev.Vars {
		vars[k] = v
	}
	if _, ok := vars["primeiro_nome"]; !ok {
		if first, _ := text.SplitName(vars["nome"]); first != "" {
			vars["primeiro_nome"] = first
		}
	}
	rawVars, _ := json.Marshal(vars)
	n := 0
	for _, a := range active {
		f, ok := flowByID(a.id)
		if !ok || f.Event != ev.Event {
			continue
		}
		key := fmt.Sprintf("%s:%s:%s", f.ID, ev.EntityKind, ev.EntityID)
		res, err := x.Exec(`INSERT IGNORE INTO EmailJob (id, automationId, event, entityKind, entityId, entityName, toEmail, vars, status, attempts, runAt, idempotencyKey, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?, ?)`,
			dbx.NewID("ej"), f.ID, ev.Event, ev.EntityKind, ev.EntityID, text.Trunc(ev.EntityName, 255), ev.To, string(rawVars),
			now.Add(time.Duration(a.delay)*time.Minute), key, now)
		if err != nil {
			return n, err
		}
		if c, _ := res.RowsAffected(); c > 0 {
			n++
		}
	}
	return n, nil
}

// StepAutomationID é o automationId dos e-mails pedidos por passos de funil (EnqueueDirect).
const StepAutomationID = "passo-de-funil"

// Direct é um e-mail pedido por um passo de funil: o modelo vem no job, não de um fluxo do catálogo.
type Direct struct {
	Key        string // idempotência (única na fila e no Resend)
	TemplateID string // EmailTemplate.id ou "hs:<id>" (HubSpot)
	Label      string // nome do passo, para a fila e o histórico
	Event      string
	EntityKind string
	EntityID   string
	EntityName string
	To         string
	Vars       map[string]string
	RunAt      time.Time
}

// ErrDisabled: a fila de e-mail está desligada (EMAIL_AUTOMATIONS diferente de 1).
var ErrDisabled = errors.New("a fila de e-mail está desligada (EMAIL_AUTOMATIONS=1 liga)")

// EnqueueDirect grava o e-mail na fila. Devolve false se já havia um job com a mesma chave (repetido).
func EnqueueDirect(x dbx.Execer, d Direct, now time.Time) (bool, error) {
	if !Enabled() {
		return false, ErrDisabled
	}
	if strings.TrimSpace(d.To) == "" {
		return false, errors.New("o registro não tem e-mail")
	}
	if strings.TrimSpace(d.TemplateID) == "" {
		return false, errors.New("escolha o modelo de e-mail do passo")
	}
	vars := map[string]string{"email": d.To}
	for k, v := range d.Vars {
		vars[k] = v
	}
	if _, ok := vars["primeiro_nome"]; !ok {
		if first, _ := text.SplitName(vars["nome"]); first != "" {
			vars["primeiro_nome"] = first
		}
	}
	rawVars, _ := json.Marshal(vars)
	runAt := d.RunAt
	if runAt.IsZero() {
		runAt = now
	}
	res, err := x.Exec(`INSERT IGNORE INTO EmailJob (id, automationId, event, entityKind, entityId, entityName, toEmail, vars, status, attempts, runAt, idempotencyKey, createdAt, templateId, label) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?, ?, ?, ?)`,
		dbx.NewID("ej"), StepAutomationID, text.Trunc(d.Event, 64), d.EntityKind, d.EntityID, text.Trunc(d.EntityName, 255), d.To, string(rawVars),
		runAt, text.Trunc(d.Key, 200), now, d.TemplateID, text.Trunc(d.Label, 160))
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ---- worker ----

// Tentativas e intervalos são os do outbox (internal/platform/outbox).
const emailMaxAttempts = outbox.MaxAttempts

var retryDelay = outbox.RetryDelay

type dueJob struct {
	ID, AutomationID, EntityKind, EntityID, To, Key string
	TemplateID, Label                               string
	Vars                                            map[string]string
	Attempts                                        int
}

// mod.claimDueJobs pega até `limit` jobs vencidos. O UPDATE condicional garante que duas instâncias da API não
// peguem o mesmo job. Jobs presos em SENDING há mais de 10 min (API caiu no meio) voltam para a fila.
func (mod *Module) claimDueJobs(now time.Time, limit int) ([]dueJob, error) {
	ids, err := outbox.Queue{DB: mod.db, Table: "EmailJob", OrderBy: "runAt"}.Claim(now, limit)
	if err != nil {
		return nil, err
	}
	var out []dueJob
	for _, id := range ids {
		var j dueJob
		var vars, tpl sql.NullString
		if err := mod.db.QueryRow(`SELECT id, automationId, entityKind, entityId, toEmail, idempotencyKey, vars, attempts, templateId, label FROM EmailJob WHERE id = ?`, id).
			Scan(&j.ID, &j.AutomationID, &j.EntityKind, &j.EntityID, &j.To, &j.Key, &vars, &j.Attempts, &tpl, &j.Label); err != nil {
			return out, err
		}
		j.TemplateID = tpl.String
		j.Vars = dbx.DecodeJSON(nullBytes(vars), map[string]string{})
		out = append(out, j)
	}
	return out, nil
}

func nullBytes(s sql.NullString) []byte {
	if !s.Valid {
		return nil
	}
	return []byte(s.String)
}

// mod.stillWanted: o fluxo continua ligado e, para follow-up, o lead continua ativo e sem primeiro contato.
// Devolve o motivo de cancelar ("" = enviar).
func (mod *Module) stillWanted(j dueJob, f emailFlow) (string, error) {
	var active int
	err := mod.db.QueryRow(`SELECT active FROM EmailAutomation WHERE id = ?`, j.AutomationID).Scan(&active)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && active == 0) {
		return "o fluxo foi desligado antes do envio", nil
	}
	if err != nil {
		return "", err
	}
	if f.StopIfContacted && j.EntityKind == "lead" {
		return mod.deps.LeadStopReason(j.EntityID)
	}
	return "", nil
}

// mod.processJob envia um job já reservado e grava o resultado.
func (mod *Module) processJob(j dueJob, now time.Time) {
	finish := func(status, subject, providerID, errMsg string, runAt *time.Time) {
		var sentAt any
		if status == "SENT" {
			sentAt = now
		}
		q := `UPDATE EmailJob SET status = ?, subject = IF(? = '', subject, ?), providerId = ?, lastError = ?, lockedAt = NULL, sentAt = COALESCE(?, sentAt)`
		args := []any{status, subject, text.Trunc(subject, 200), providerID, text.Trunc(errMsg, 500), sentAt}
		if runAt != nil {
			q += `, runAt = ?`
			args = append(args, *runAt)
		}
		q += ` WHERE id = ?`
		args = append(args, j.ID)
		if _, err := mod.db.Exec(q, args...); err != nil {
			log.Printf("⚠️ fila de e-mail: não gravei o resultado do job %s: %v", j.ID, err)
		}
	}
	if j.AutomationID == StepAutomationID {
		mod.sendDirect(j, now, finish)
		return
	}
	f, ok := flowByID(j.AutomationID)
	if !ok {
		finish("CANCELED", "", "", "fluxo desconhecido", nil)
		return
	}
	reason, err := mod.stillWanted(j, f)
	if err != nil {
		retry := now.Add(retryDelay(j.Attempts))
		finish("QUEUED", "", "", err.Error(), &retry)
		return
	}
	if reason != "" {
		finish("CANCELED", "", "", reason, nil)
		return
	}
	var tplID sql.NullString
	if err := mod.db.QueryRow(`SELECT templateId FROM EmailAutomation WHERE id = ?`, j.AutomationID).Scan(&tplID); err == nil {
		if hsID, ok := hubspot.EmailRef(tplID.String); ok {
			// Modelo do HubSpot: o e-mail é montado e entregue por lá (hubspot_send.go).
			label := "HubSpot · e-mail " + hsID
			statusID, err := mod.deps.HubSpotSend(hsID, j.To, j.Vars)
			if err == nil {
				finish("SENT", label, statusID, "", nil)
				return
			}
			st, at := outbox.AfterFailure(err, j.Attempts, now)
			finish(st, label, "", err.Error(), at)
			return
		}
	}
	var subject, body string
	err = mod.db.QueryRow(`SELECT t.subject, t.html FROM EmailAutomation a JOIN EmailTemplate t ON t.id = a.templateId WHERE a.id = ?`, j.AutomationID).Scan(&subject, &body)
	if errors.Is(err, sql.ErrNoRows) {
		finish("FAILED", "", "", "o fluxo está sem modelo de e-mail", nil)
		return
	}
	if err != nil {
		retry := now.Add(retryDelay(j.Attempts))
		finish("QUEUED", "", "", err.Error(), &retry)
		return
	}
	subject = strings.TrimSpace(text.Render(subject, j.Vars, false))
	body = text.Render(body, j.Vars, true)
	id, err := mod.deps.Mailer.Send(context.Background(), mail.Message{To: []string{j.To}, Subject: subject, HTML: body, IdempotencyKey: j.Key})
	if err == nil {
		finish("SENT", subject, id, "", nil)
		return
	}
	st, at := outbox.AfterFailure(err, j.Attempts, now)
	finish(st, subject, "", err.Error(), at)
}

// sendDirect entrega um e-mail de passo de funil: o modelo é o do job (EmailTemplate ou HubSpot "hs:<id>").
func (mod *Module) sendDirect(j dueJob, now time.Time, finish func(status, subject, providerID, errMsg string, runAt *time.Time)) {
	if hsID, ok := hubspot.EmailRef(j.TemplateID); ok {
		label := "HubSpot · e-mail " + hsID
		statusID, err := mod.deps.HubSpotSend(hsID, j.To, j.Vars)
		if err == nil {
			finish("SENT", label, statusID, "", nil)
			return
		}
		st, at := outbox.AfterFailure(err, j.Attempts, now)
		finish(st, label, "", err.Error(), at)
		return
	}
	var subject, body string
	err := mod.db.QueryRow(`SELECT subject, html FROM EmailTemplate WHERE id = ?`, j.TemplateID).Scan(&subject, &body)
	if errors.Is(err, sql.ErrNoRows) {
		finish("FAILED", "", "", "o modelo de e-mail do passo não existe mais", nil)
		return
	}
	if err != nil {
		retry := now.Add(retryDelay(j.Attempts))
		finish("QUEUED", "", "", err.Error(), &retry)
		return
	}
	subject = strings.TrimSpace(text.Render(subject, j.Vars, false))
	body = text.Render(body, j.Vars, true)
	id, err := mod.deps.Mailer.Send(context.Background(), mail.Message{To: []string{j.To}, Subject: subject, HTML: body, IdempotencyKey: j.Key})
	if err == nil {
		finish("SENT", subject, id, "", nil)
		return
	}
	st, at := outbox.AfterFailure(err, j.Attempts, now)
	finish(st, subject, "", err.Error(), at)
}

// mod.RunOnce processa o que estiver vencido. Exposto para os testes e para o worker.
func (mod *Module) RunOnce(now time.Time) int {
	jobs, err := mod.claimDueJobs(now, 20)
	if err != nil {
		log.Printf("⚠️ fila de e-mail: %v", err)
	}
	for _, j := range jobs {
		mod.processJob(j, now)
	}
	return len(jobs)
}

func (mod *Module) startEmailWorker() {
	every := time.Duration(env.Int("EMAIL_WORKER_SECONDS", 20)) * time.Second
	outbox.Every("Worker da fila de e-mail", every, mod.RunOnce)
}

// ---- rotas: /api/email/* ----

func (mod *Module) registerEmailRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/email/templates", mod.deps.Wrap(mod.HandleTemplates))
	mux.HandleFunc("/api/email/templates/{id}", mod.deps.Wrap(mod.HandleTemplateByID))
	mux.HandleFunc("/api/email/automations", mod.deps.Wrap(mod.HandleAutomations))
	mux.HandleFunc("/api/email/automations/{id}", mod.deps.Wrap(mod.HandleAutomationByID))
	mux.HandleFunc("/api/email/jobs", mod.deps.Wrap(mod.HandleJobs))
	mux.HandleFunc("/api/email/jobs/{id}/retry", mod.deps.Wrap(mod.HandleJobRetry))
}

type EmailTemplateDTO struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Tag       string          `json:"tag"`
	Subject   string          `json:"subject"`
	HTML      string          `json:"html"`
	Design    json.RawMessage `json:"design,omitempty"`
	UpdatedAt time.Time       `json:"updatedAt"`
}

const emailTemplateMaxHTML = 600 << 10

func validateEmailTemplate(t *EmailTemplateDTO) error {
	t.Name = strings.TrimSpace(t.Name)
	t.Tag = strings.TrimSpace(t.Tag)
	t.Subject = strings.TrimSpace(t.Subject)
	switch {
	case t.Name == "" || len([]rune(t.Name)) > 160:
		return errors.New("dê um nome ao modelo (até 160 caracteres)")
	case len([]rune(t.Tag)) > 80:
		return errors.New("etiqueta longa demais")
	case t.Subject == "" || len([]rune(t.Subject)) > 200 || strings.ContainsAny(t.Subject, "\r\n"):
		return errors.New("assunto inválido (até 200 caracteres, sem quebra de linha)")
	case strings.TrimSpace(t.HTML) == "" || len(t.HTML) > emailTemplateMaxHTML:
		return errors.New("o conteúdo do e-mail está vazio ou grande demais")
	}
	if len(t.Design) > 0 && !json.Valid(t.Design) {
		return errors.New("layout inválido")
	}
	return nil
}

func scanTemplate(sc interface{ Scan(...any) error }) (EmailTemplateDTO, error) {
	var t EmailTemplateDTO
	var design sql.NullString
	err := sc.Scan(&t.ID, &t.Name, &t.Tag, &t.Subject, &t.HTML, &design, &t.UpdatedAt)
	if design.Valid && design.String != "" && design.String != "null" {
		t.Design = json.RawMessage(design.String)
	}
	return t, err
}

const templateCols = `id, name, tag, subject, html, design, updatedAt`

func (mod *Module) HandleTemplates(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, err := mod.db.Query(`SELECT ` + templateCols + ` FROM EmailTemplate ORDER BY name`)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		out := []EmailTemplateDTO{}
		for rows.Next() {
			t, err := scanTemplate(rows)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			out = append(out, t)
		}
		httpx.JSON(w, http.StatusOK, out)
	case http.MethodPost:
		var t EmailTemplateDTO
		r.Body = http.MaxBytesReader(w, r.Body, 2*emailTemplateMaxHTML)
		if err := json.NewDecoder(r.Body).Decode(&t); err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido ou grande demais"})
			return
		}
		if err := validateEmailTemplate(&t); err != nil {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		t.ID = dbx.NewID("et")
		now := time.Now()
		if _, err := mod.db.Exec(`INSERT INTO EmailTemplate (id, name, tag, subject, html, design, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			t.ID, t.Name, t.Tag, t.Subject, t.HTML, rawOrNull(t.Design), now, now); err != nil {
			httpx.Err(w, err)
			return
		}
		got, err := scanTemplate(mod.db.QueryRow(`SELECT `+templateCols+` FROM EmailTemplate WHERE id = ?`, t.ID))
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusCreated, got)
	default:
		httpx.MethodNotAllowed(w)
	}
}

func rawOrNull(raw json.RawMessage) any {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	return string(raw)
}

func (mod *Module) HandleTemplateByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	switch r.Method {
	case http.MethodGet:
		t, err := scanTemplate(mod.db.QueryRow(`SELECT `+templateCols+` FROM EmailTemplate WHERE id = ?`, id))
		if errors.Is(err, sql.ErrNoRows) {
			httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "modelo não encontrado"})
			return
		}
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, t)
	case http.MethodPut:
		var t EmailTemplateDTO
		r.Body = http.MaxBytesReader(w, r.Body, 2*emailTemplateMaxHTML)
		if err := json.NewDecoder(r.Body).Decode(&t); err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido ou grande demais"})
			return
		}
		if err := validateEmailTemplate(&t); err != nil {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		res, err := mod.db.Exec(`UPDATE EmailTemplate SET name = ?, tag = ?, subject = ?, html = ?, design = ?, updatedAt = ? WHERE id = ?`,
			t.Name, t.Tag, t.Subject, t.HTML, rawOrNull(t.Design), time.Now(), id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			var one int
			if err := mod.db.QueryRow(`SELECT 1 FROM EmailTemplate WHERE id = ?`, id).Scan(&one); errors.Is(err, sql.ErrNoRows) {
				httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "modelo não encontrado"})
				return
			}
		}
		got, err := scanTemplate(mod.db.QueryRow(`SELECT `+templateCols+` FROM EmailTemplate WHERE id = ?`, id))
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, got)
	case http.MethodDelete:
		var used int
		if err := mod.db.QueryRow(`SELECT COUNT(*) FROM EmailAutomation WHERE templateId = ?`, id).Scan(&used); err != nil {
			httpx.Err(w, err)
			return
		}
		if used > 0 {
			httpx.JSON(w, http.StatusConflict, map[string]string{"error": "este modelo está em uso por uma automação: troque o modelo dela antes de apagar"})
			return
		}
		for _, inUse := range mod.deps.TemplateUsers {
			reason, err := inUse(id)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			if reason != "" {
				httpx.JSON(w, http.StatusConflict, map[string]string{"error": reason})
				return
			}
		}
		res, err := mod.db.Exec(`DELETE FROM EmailTemplate WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "modelo não encontrado"})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		httpx.MethodNotAllowed(w)
	}
}

type EmailAutomationDTO struct {
	emailFlow
	Active       bool       `json:"active"`
	TemplateID   string     `json:"templateId"`
	DelayMinutes int        `json:"delayMinutes"`
	UpdatedAt    *time.Time `json:"updatedAt,omitempty"`
	UpdatedBy    string     `json:"updatedBy,omitempty"`
	Sent         int        `json:"sent"`
	Queued       int        `json:"queued"`
	Failed       int        `json:"failed"`
}

func (mod *Module) listEmailAutomations() ([]EmailAutomationDTO, error) {
	type state struct {
		active    bool
		template  string
		delay     int
		updatedAt time.Time
		updatedBy string
	}
	saved := map[string]state{}
	rows, err := mod.db.Query(`SELECT id, active, templateId, delayMinutes, updatedAt, updatedBy FROM EmailAutomation`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id string
		var s state
		var tpl sql.NullString
		if err := rows.Scan(&id, &s.active, &tpl, &s.delay, &s.updatedAt, &s.updatedBy); err != nil {
			rows.Close()
			return nil, err
		}
		s.template = tpl.String
		saved[id] = s
	}
	rows.Close()
	counts := map[string]map[string]int{}
	rows, err = mod.db.Query(`SELECT automationId, status, COUNT(*) FROM EmailJob GROUP BY automationId, status`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var id, st string
		var n int
		if err := rows.Scan(&id, &st, &n); err != nil {
			rows.Close()
			return nil, err
		}
		if counts[id] == nil {
			counts[id] = map[string]int{}
		}
		counts[id][st] = n
	}
	rows.Close()
	out := make([]EmailAutomationDTO, 0, len(Flows))
	for _, f := range Flows {
		d := EmailAutomationDTO{emailFlow: f, DelayMinutes: f.DefaultDelay}
		if s, ok := saved[f.ID]; ok {
			d.Active, d.TemplateID, d.DelayMinutes, d.UpdatedBy = s.active, s.template, s.delay, s.updatedBy
			at := s.updatedAt
			d.UpdatedAt = &at
		}
		c := counts[f.ID]
		d.Sent, d.Queued, d.Failed = c["SENT"], c["QUEUED"]+c["SENDING"], c["FAILED"]
		out = append(out, d)
	}
	return out, nil
}

func (mod *Module) HandleAutomations(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	list, err := mod.listEmailAutomations()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"flows":      list,
		"configured": resend.FromEnv().CanSend(),
		"from":       os.Getenv("RESEND_FROM_EMAIL"),
		"variables":  []string{"nome", "primeiro_nome", "email", "oportunidade"},
	})
}

const emailMaxDelayMinutes = 60 * 24 * 60 // 60 dias

func (mod *Module) HandleAutomationByID(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		httpx.MethodNotAllowed(w)
		return
	}
	f, ok := flowByID(r.PathValue("id"))
	if !ok {
		httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "fluxo não encontrado"})
		return
	}
	var in struct {
		Active       bool   `json:"active"`
		TemplateID   string `json:"templateId"`
		DelayMinutes *int   `json:"delayMinutes"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	delay := f.DefaultDelay
	if in.DelayMinutes != nil {
		delay = *in.DelayMinutes
	}
	if delay < 0 || delay > emailMaxDelayMinutes {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "o atraso vai de 0 a 60 dias"})
		return
	}
	in.TemplateID = strings.TrimSpace(in.TemplateID)
	if _, isHS := hubspot.EmailRef(in.TemplateID); strings.HasPrefix(in.TemplateID, hubspot.EmailPrefix) && !isHS {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "id de e-mail do HubSpot inválido (só números)"})
		return
	} else if isHS && !mod.deps.HubSpotOn() {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "conecte o HubSpot (HUBSPOT_TOKEN) antes de usar um e-mail de lá"})
		return
	} else if isHS {
		// e-mail do HubSpot: não há EmailTemplate a conferir
	} else if in.TemplateID != "" {
		var one int
		if err := mod.db.QueryRow(`SELECT 1 FROM EmailTemplate WHERE id = ?`, in.TemplateID).Scan(&one); errors.Is(err, sql.ErrNoRows) {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "modelo de e-mail não encontrado"})
			return
		} else if err != nil {
			httpx.Err(w, err)
			return
		}
	}
	if in.Active && in.TemplateID == "" {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "escolha o modelo de e-mail antes de ligar o fluxo"})
		return
	}
	actor := mod.deps.Actor(r)
	if _, err := mod.db.Exec(`INSERT INTO EmailAutomation (id, active, templateId, delayMinutes, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE active = VALUES(active), templateId = VALUES(templateId), delayMinutes = VALUES(delayMinutes), updatedAt = VALUES(updatedAt), updatedBy = VALUES(updatedBy)`,
		f.ID, in.Active, dbx.NullStr(in.TemplateID), delay, time.Now(), actor); err != nil {
		httpx.Err(w, err)
		return
	}
	log.Printf("AUTH: %s %s o fluxo de e-mail %s", actor, map[bool]string{true: "ligou", false: "desligou/ajustou"}[in.Active], f.ID)
	list, err := mod.listEmailAutomations()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	for _, d := range list {
		if d.ID == f.ID {
			httpx.JSON(w, http.StatusOK, d)
			return
		}
	}
}

type EmailJobDTO struct {
	ID           string     `json:"id"`
	AutomationID string     `json:"automationId"`
	Automation   string     `json:"automation"`
	Event        string     `json:"event"`
	EntityKind   string     `json:"entityKind"`
	EntityID     string     `json:"entityId"`
	EntityName   string     `json:"entityName"`
	To           string     `json:"to"`
	Subject      string     `json:"subject"`
	Status       string     `json:"status"`
	Attempts     int        `json:"attempts"`
	RunAt        time.Time  `json:"runAt"`
	LastError    string     `json:"lastError,omitempty"`
	CreatedAt    time.Time  `json:"createdAt"`
	SentAt       *time.Time `json:"sentAt,omitempty"`
}

func (mod *Module) HandleJobs(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	limit := text.Atoi(r.URL.Query().Get("limit"), 100)
	if limit < 1 || limit > 500 {
		limit = 100
	}
	q := `SELECT id, automationId, event, entityKind, entityId, entityName, toEmail, subject, status, attempts, runAt, lastError, createdAt, sentAt, label FROM EmailJob`
	var args []any
	if st := r.URL.Query().Get("status"); st != "" {
		q += ` WHERE status = ?`
		args = append(args, st)
	}
	q += ` ORDER BY createdAt DESC LIMIT ?`
	args = append(args, limit)
	rows, err := mod.db.Query(q, args...)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	out := []EmailJobDTO{}
	for rows.Next() {
		var j EmailJobDTO
		var sent sql.NullTime
		var label string
		if err := rows.Scan(&j.ID, &j.AutomationID, &j.Event, &j.EntityKind, &j.EntityID, &j.EntityName, &j.To, &j.Subject, &j.Status, &j.Attempts, &j.RunAt, &j.LastError, &j.CreatedAt, &sent, &label); err != nil {
			httpx.Err(w, err)
			return
		}
		if sent.Valid {
			j.SentAt = &sent.Time
		}
		if f, ok := flowByID(j.AutomationID); ok {
			j.Automation = f.Name
		} else if j.AutomationID == StepAutomationID {
			j.Automation = firstNonEmpty(label, "Passo de funil")
		}
		out = append(out, j)
	}
	httpx.JSON(w, http.StatusOK, out)
}

// mod.HandleJobRetry devolve para a fila um envio que falhou ou foi cancelado (reenvio manual).
func (mod *Module) HandleJobRetry(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	res, err := mod.db.Exec(`UPDATE EmailJob SET status = 'QUEUED', attempts = 0, runAt = ?, lastError = '', lockedAt = NULL WHERE id = ? AND status IN ('FAILED', 'CANCELED')`, time.Now(), r.PathValue("id"))
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "só um envio que falhou ou foi cancelado volta para a fila"})
		return
	}
	log.Printf("AUTH: %s reenviou o e-mail %s", mod.deps.Actor(r), r.PathValue("id"))
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "QUEUED"})
}

func firstNonEmpty(vals ...string) string { return text.FirstNonEmpty(vals...) }

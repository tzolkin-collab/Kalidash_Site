package newsletter

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/mail"
	"kalidash-logs/internal/platform/mail/resend"
	"kalidash-logs/internal/platform/text"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// Edições da newsletter do blog, enviadas pelo Resend Broadcasts. Uma edição aponta um modelo salvo em E-mails
// (EmailTemplate, o mesmo editor visual), um assunto e um público (segmento do Resend). Ao enviar, o servidor tira
// uma cópia do HTML, troca as variáveis do Kalidash pelas do Resend ({{primeiro_nome}} → {{{FIRST_NAME|}}}), põe o
// rodapé de descadastro se o modelo não tiver um, cria o broadcast e manda (agora ou agendado).
//
// Vem junto com EMAIL_AUTOMATIONS=1 (mesmo esquema e mesmas rotas /api/email/*). Públicos:
//   RESEND_NEWSLETTER_SEGMENT_ID   "Newsletter do blog" (todo inscrito do site entra nele: newsletter_resend.go)
//   RESEND_MATERIAL_SEGMENT_ID     opcional: quem pediu material gratuito
//   RESEND_TEST_SEGMENT_ID         opcional: só a equipe, para ver a edição como broadcast de verdade antes
//
// O envio de teste ("Enviar para mim") vai só para o e-mail de quem está logado, como e-mail avulso.

// Schema cria NewsletterEdition (rodado junto com o schema das automações, que tem EmailTemplate).
const Schema = `
CREATE TABLE IF NOT EXISTS NewsletterEdition (
	id VARCHAR(64) PRIMARY KEY,
	name VARCHAR(160) NOT NULL,
	templateId VARCHAR(64) NULL,
	subject VARCHAR(200) NOT NULL,
	previewText VARCHAR(200) NOT NULL DEFAULT '',
	audience VARCHAR(16) NOT NULL,
	status VARCHAR(12) NOT NULL,
	broadcastId VARCHAR(80) NOT NULL DEFAULT '',
	html MEDIUMTEXT NULL,
	scheduledAt DATETIME NULL,
	sentAt DATETIME NULL,
	lastError VARCHAR(500) NOT NULL DEFAULT '',
	createdBy VARCHAR(160) NOT NULL DEFAULT '',
	sentBy VARCHAR(160) NOT NULL DEFAULT '',
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	INDEX idx_edition_created (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

type newsletterAudience struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Env   string `json:"-"`
}

var newsletterAudiences = []newsletterAudience{
	{ID: "newsletter", Label: "Newsletter do blog", Env: "RESEND_NEWSLETTER_SEGMENT_ID"},
	{ID: "material", Label: "Quem pediu material gratuito", Env: "RESEND_MATERIAL_SEGMENT_ID"},
	{ID: "teste", Label: "Teste (só a equipe)", Env: "RESEND_TEST_SEGMENT_ID"},
}

func audienceSegment(id string) (newsletterAudience, string, bool) {
	for _, a := range newsletterAudiences {
		if a.ID == id {
			return a, strings.TrimSpace(os.Getenv(a.Env)), true
		}
	}
	return newsletterAudience{}, "", false
}

type NewsletterEditionDTO struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	TemplateID  string     `json:"templateId"`
	Template    string     `json:"template"`
	Subject     string     `json:"subject"`
	PreviewText string     `json:"previewText"`
	Audience    string     `json:"audience"`
	Status      string     `json:"status"` // DRAFT, SENDING, SCHEDULED, SENT, FAILED
	BroadcastID string     `json:"broadcastId,omitempty"`
	ScheduledAt *time.Time `json:"scheduledAt,omitempty"`
	SentAt      *time.Time `json:"sentAt,omitempty"`
	LastError   string     `json:"lastError,omitempty"`
	CreatedBy   string     `json:"createdBy"`
	SentBy      string     `json:"sentBy,omitempty"`
	CreatedAt   time.Time  `json:"createdAt"`
	UpdatedAt   time.Time  `json:"updatedAt"`
}

const editionCols = `e.id, e.name, COALESCE(e.templateId, ''), COALESCE(t.name, ''), e.subject, e.previewText, e.audience, e.status,
	e.broadcastId, e.scheduledAt, e.sentAt, e.lastError, e.createdBy, e.sentBy, e.createdAt, e.updatedAt`

const editionFrom = ` FROM NewsletterEdition e LEFT JOIN EmailTemplate t ON t.id = e.templateId`

func scanEdition(sc interface{ Scan(...any) error }) (NewsletterEditionDTO, error) {
	var e NewsletterEditionDTO
	var sched, sent sql.NullTime
	err := sc.Scan(&e.ID, &e.Name, &e.TemplateID, &e.Template, &e.Subject, &e.PreviewText, &e.Audience, &e.Status,
		&e.BroadcastID, &sched, &sent, &e.LastError, &e.CreatedBy, &e.SentBy, &e.CreatedAt, &e.UpdatedAt)
	if sched.Valid {
		e.ScheduledAt = &sched.Time
	}
	if sent.Valid {
		e.SentAt = &sent.Time
	}
	return e, err
}

func (mod *Module) getEdition(id string) (NewsletterEditionDTO, error) {
	return scanEdition(mod.db.QueryRow(`SELECT `+editionCols+editionFrom+` WHERE e.id = ?`, id))
}

func (mod *Module) registerNewsletterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/email/newsletter", mod.deps.Wrap(mod.handleNewsletterOverview))
	mux.HandleFunc("/api/email/newsletter/editions", mod.deps.Wrap(mod.handleNewsletterEditions))
	mux.HandleFunc("/api/email/newsletter/editions/{id}", mod.deps.Wrap(mod.handleNewsletterEditionByID))
	mux.HandleFunc("/api/email/newsletter/editions/{id}/test", mod.deps.Wrap(mod.handleNewsletterEditionTest))
	mux.HandleFunc("/api/email/newsletter/editions/{id}/send", mod.deps.Wrap(mod.handleNewsletterEditionSend))
	mux.HandleFunc("/api/email/newsletter/sync", mod.deps.Wrap(mod.handleNewsletterSync))
}

// ---- visão geral ----

func (mod *Module) handleNewsletterOverview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	type aud struct {
		newsletterAudience
		Configured bool `json:"configured"`
	}
	auds := []aud{}
	for _, a := range newsletterAudiences {
		auds = append(auds, aud{a, strings.TrimSpace(os.Getenv(a.Env)) != ""})
	}
	rows, err := mod.db.Query(`SELECT ` + editionCols + editionFrom + ` ORDER BY e.createdAt DESC LIMIT 200`)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	eds := []NewsletterEditionDTO{}
	for rows.Next() {
		e, err := scanEdition(rows)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		eds = append(eds, e)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"configured": resend.FromEnv().CanSend(),
		"from":       os.Getenv("RESEND_FROM_EMAIL"),
		"audiences":  auds,
		"editions":   eds,
		"sync":       newsletterSyncState(),
	})
}

// ---- criar, editar, apagar ----

type editionInput struct {
	Name        string `json:"name"`
	TemplateID  string `json:"templateId"`
	Subject     string `json:"subject"`
	PreviewText string `json:"previewText"`
	Audience    string `json:"audience"`
}

func (mod *Module) validateEdition(in *editionInput) error {
	in.Name, in.Subject, in.PreviewText = strings.TrimSpace(in.Name), strings.TrimSpace(in.Subject), strings.TrimSpace(in.PreviewText)
	if in.Name == "" {
		in.Name = in.Subject
	}
	switch {
	case in.Subject == "" || len([]rune(in.Subject)) > 200 || strings.ContainsAny(in.Subject, "\r\n"):
		return errors.New("escreva o assunto (uma linha, até 200 caracteres)")
	case len([]rune(in.Name)) > 160:
		return errors.New("nome longo demais (até 160 caracteres)")
	case len([]rune(in.PreviewText)) > 200 || strings.ContainsAny(in.PreviewText, "\r\n"):
		return errors.New("texto de prévia longo demais (até 200 caracteres)")
	}
	if _, _, ok := audienceSegment(in.Audience); !ok {
		return errors.New("escolha o público")
	}
	if in.TemplateID != "" {
		var n int
		if err := mod.db.QueryRow(`SELECT COUNT(*) FROM EmailTemplate WHERE id = ?`, in.TemplateID).Scan(&n); err != nil || n == 0 {
			return errors.New("o modelo escolhido não existe mais")
		}
	}
	return nil
}

func (mod *Module) decodeEdition(w http.ResponseWriter, r *http.Request) (editionInput, bool) {
	var in editionInput
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return in, false
	}
	if err := mod.validateEdition(&in); err != nil {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
		return in, false
	}
	return in, true
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func (mod *Module) handleNewsletterEditions(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		rows, err := mod.db.Query(`SELECT ` + editionCols + editionFrom + ` ORDER BY e.createdAt DESC LIMIT 200`)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		eds := []NewsletterEditionDTO{}
		for rows.Next() {
			e, err := scanEdition(rows)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			eds = append(eds, e)
		}
		if err := rows.Err(); err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, eds)
		return
	}
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	in, ok := mod.decodeEdition(w, r)
	if !ok {
		return
	}
	id, now := dbx.NewID("ne"), time.Now()
	if _, err := mod.db.Exec(`INSERT INTO NewsletterEdition (id, name, templateId, subject, previewText, audience, status, createdBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
		id, in.Name, nullIfEmpty(in.TemplateID), in.Subject, in.PreviewText, in.Audience, mod.deps.Actor(r), now, now); err != nil {
		httpx.Err(w, err)
		return
	}
	e, err := mod.getEdition(id)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, e)
}

func editionNotFound(w http.ResponseWriter) {
	httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "edição não encontrada"})
}

func (mod *Module) handleNewsletterEditionByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	switch r.Method {
	case http.MethodGet:
		e, err := mod.getEdition(id)
		if errors.Is(err, sql.ErrNoRows) {
			editionNotFound(w)
			return
		}
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, e)
	case http.MethodPut:
		in, ok := mod.decodeEdition(w, r)
		if !ok {
			return
		}
		res, err := mod.db.Exec(`UPDATE NewsletterEdition SET name = ?, templateId = ?, subject = ?, previewText = ?, audience = ?, status = 'DRAFT', lastError = '', updatedAt = ? WHERE id = ? AND status IN ('DRAFT', 'FAILED')`,
			in.Name, nullIfEmpty(in.TemplateID), in.Subject, in.PreviewText, in.Audience, time.Now(), id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			if _, err := mod.getEdition(id); errors.Is(err, sql.ErrNoRows) {
				editionNotFound(w)
				return
			}
			// Sem mudança de valor o MySQL também responde 0: só é conflito se a edição já saiu.
			if e, _ := mod.getEdition(id); e.Status != "DRAFT" {
				httpx.JSON(w, http.StatusConflict, map[string]string{"error": "esta edição já foi enviada ou agendada e não pode mais mudar"})
				return
			}
		}
		e, err := mod.getEdition(id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, e)
	case http.MethodDelete:
		res, err := mod.db.Exec(`DELETE FROM NewsletterEdition WHERE id = ? AND status IN ('DRAFT', 'FAILED')`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			if _, err := mod.getEdition(id); errors.Is(err, sql.ErrNoRows) {
				editionNotFound(w)
				return
			}
			httpx.JSON(w, http.StatusConflict, map[string]string{"error": "só rascunhos e edições com falha podem ser apagados"})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		httpx.MethodNotAllowed(w)
	}
}

// ---- conteúdo ----

// TemplateInUse diz por que o modelo não pode ser apagado: há edição que ainda vai lê-lo (rascunho, agendada, enviando
// ou com falha). Edição enviada já guardou o HTML final (coluna html) e não depende mais do modelo. Antes, apagar o
// modelo deixava o rascunho vazio em silêncio e a equipe só descobria ao clicar em Enviar.
func (mod *Module) TemplateInUse(templateID string) (string, error) {
	var n int
	err := mod.db.QueryRow(`SELECT COUNT(*) FROM NewsletterEdition WHERE templateId = ? AND status <> 'SENT'`, templateID).Scan(&n)
	if err != nil || n == 0 {
		return "", err
	}
	if n == 1 {
		return "este modelo está em uso por uma edição da newsletter ainda não enviada: troque o modelo dela antes de apagar", nil
	}
	return fmt.Sprintf("este modelo está em uso por %d edições da newsletter ainda não enviadas: troque o modelo delas antes de apagar", n), nil
}

// editionContent devolve o assunto e o HTML do modelo da edição.
func (mod *Module) editionContent(e NewsletterEditionDTO) (string, error) {
	if e.TemplateID == "" {
		return "", errors.New("escolha o modelo da edição antes de enviar")
	}
	var body string
	err := mod.db.QueryRow(`SELECT html FROM EmailTemplate WHERE id = ?`, e.TemplateID).Scan(&body)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errors.New("o modelo desta edição foi apagado")
	}
	return body, err
}

const unsubscribeToken = "{{{RESEND_UNSUBSCRIBE_URL}}}"

// broadcastVars: variáveis do Kalidash → variáveis de contato do Resend (preenchidas por destinatário).
var broadcastVars = map[string]string{
	"primeiro_nome": "{{{FIRST_NAME|}}}",
	"nome":          "{{{FIRST_NAME|}}} {{{LAST_NAME|}}}",
	"email":         "{{{EMAIL}}}",
	"oportunidade":  "",
}

// toResendVars troca as variáveis do Kalidash pelas do Resend (assunto, prévia e corpo). O que já está no formato
// do Resend ({{{...}}}) fica como está (text.Render não mexe em marcador de três chaves).
func toResendVars(s string) string {
	return text.Render(s, broadcastVars, false)
}

// needsUnsubscribeFooter: o modelo não traz o próprio link de descadastro. A MESMA regra no envio e no teste, para o
// teste mostrar exatamente o rodapé que o envio vai ter (antes o teste ganhava um segundo "Cancelar inscrição").
func needsUnsubscribeFooter(body string) bool { return !strings.Contains(body, unsubscribeToken) }

// toBroadcastHTML troca as variáveis e garante o link de descadastro (o Resend exige um em broadcast).
func toBroadcastHTML(body string) string {
	footer := needsUnsubscribeFooter(body)
	body = toResendVars(body)
	if footer {
		body = withFooter(body, unsubscribeFooter(unsubscribeToken))
	}
	return body
}

// toTestHTML preenche as variáveis com os dados de quem testa; o descadastro vira um link inerte.
func toTestHTML(body string, vars map[string]string) string {
	footer := needsUnsubscribeFooter(body)
	body = text.Render(strings.ReplaceAll(body, unsubscribeToken, "#"), vars, true)
	if footer {
		body = withFooter(body, unsubscribeFooter("#"))
	}
	return body
}

func unsubscribeFooter(href string) string {
	return `<div data-unsubscribe style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#8a8a8a;text-align:center;padding:24px 16px">` +
		`Você recebe este e-mail porque se inscreveu na newsletter do blog. <a href="` + href + `" style="color:#8a8a8a;text-decoration:underline">Cancelar inscrição</a></div>`
}

func withFooter(body, footer string) string {
	if i := strings.LastIndex(strings.ToLower(body), "</body>"); i >= 0 {
		return body[:i] + footer + body[i:]
	}
	return body + footer
}

// ---- envio de teste ----

func (mod *Module) handleNewsletterEditionTest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	name, email, ok := mod.deps.Tester(r)
	if !ok || email == "" {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "o teste vai para o e-mail de quem está logado, e esta API está sem login"})
		return
	}
	e, err := mod.getEdition(r.PathValue("id"))
	if errors.Is(err, sql.ErrNoRows) {
		editionNotFound(w)
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	body, err := mod.editionContent(e)
	if err != nil {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
		return
	}
	vars := map[string]string{"nome": name, "email": email}
	if first, _ := text.SplitName(name); first != "" {
		vars["primeiro_nome"] = first
	}
	subject := "[Teste] " + text.Render(e.Subject, vars, false)
	key := fmt.Sprintf("newsletter-test:%s:%d", e.ID, time.Now().UnixNano())
	if _, err := mod.deps.Mailer.Send(r.Context(), mail.Message{To: []string{email}, Subject: text.Trunc(subject, 200), HTML: toTestHTML(body, vars), IdempotencyKey: key}); err != nil {
		httpx.JSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"to": email})
}

// ---- envio de verdade (broadcast) ----

// resendJSON é trocável nos testes: chama a API do Resend e decodifica a resposta.
var resendJSON = func(method, path string, body, out any) (int, string, error) {
	return resend.FromEnv().Do(context.Background(), method, path, body, out)
}

func resendFail(step string, status int, msg string) error {
	s := fmt.Sprintf("o Resend recusou %s (%d)", step, status)
	if msg != "" {
		s += ": " + text.Trunc(msg, 300)
	}
	return errors.New(s)
}

// sendBroadcast cria o broadcast no segmento e manda (scheduledAt vazio = agora). Devolve o id do broadcast.
func sendBroadcast(segment, name, subject, preview, htmlBody string, scheduledAt *time.Time) (string, error) {
	rc := resend.FromEnv()
	if !rc.CanSend() {
		return "", errors.New("falta RESEND_API_KEY ou RESEND_FROM_EMAIL na API")
	}
	body := map[string]any{"segment_id": segment, "from": rc.From, "subject": subject, "html": htmlBody, "name": name}
	if preview != "" {
		body["preview_text"] = preview
	}
	if rt := strings.TrimSpace(os.Getenv("EMAIL_REPLY_TO")); rt != "" {
		body["reply_to"] = rt
	}
	var created struct {
		ID string `json:"id"`
	}
	st, msg, err := resendJSON(http.MethodPost, "/broadcasts", body, &created)
	if err != nil {
		return "", err
	}
	if st >= 300 || created.ID == "" {
		return "", resendFail("criar a edição", st, msg)
	}
	send := map[string]any{}
	if scheduledAt != nil {
		send["scheduled_at"] = scheduledAt.UTC().Format(time.RFC3339)
	}
	st, msg, err = resendJSON(http.MethodPost, "/broadcasts/"+created.ID+"/send", send, nil)
	if err != nil {
		return created.ID, err
	}
	if st >= 300 {
		return created.ID, resendFail("enviar a edição", st, msg)
	}
	return created.ID, nil
}

func (mod *Module) handleNewsletterEditionSend(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	if mod.deps.HubSpotOn() {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "a newsletter agora é enviada pelo HubSpot"})
		return
	}
	var in struct {
		ScheduledAt string `json:"scheduledAt"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil && !errors.Is(err, io.EOF) {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo JSON inválido; o envio não foi disparado"})
		return
	}
	var when *time.Time
	if s := strings.TrimSpace(in.ScheduledAt); s != "" {
		t, err := time.Parse(time.RFC3339, s)
		if err != nil {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "data de agendamento inválida"})
			return
		}
		if t.Before(time.Now().Add(2*time.Minute)) || t.After(time.Now().Add(30*24*time.Hour)) {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "agende entre alguns minutos e 30 dias a partir de agora"})
			return
		}
		when = &t
	}
	id := r.PathValue("id")
	e, err := mod.getEdition(id)
	if errors.Is(err, sql.ErrNoRows) {
		editionNotFound(w)
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	_, segment, _ := audienceSegment(e.Audience)
	if segment == "" {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "o segmento deste público não está configurado na API"})
		return
	}
	body, err := mod.editionContent(e)
	if err != nil {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
		return
	}
	// Trava: só um envio por edição, mesmo com clique duplo ou duas abas.
	res, err := mod.db.Exec(`UPDATE NewsletterEdition SET status = 'SENDING', updatedAt = ? WHERE id = ? AND status IN ('DRAFT', 'FAILED')`, time.Now(), id)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "esta edição já foi enviada ou está sendo enviada"})
		return
	}
	final := toBroadcastHTML(body)
	bid, sendErr := sendBroadcast(segment, e.Name, toResendVars(e.Subject), toResendVars(e.PreviewText), final, when)
	now := time.Now()
	switch {
	case sendErr != nil:
		_, _ = mod.db.Exec(`UPDATE NewsletterEdition SET status = 'FAILED', broadcastId = ?, lastError = ?, updatedAt = ? WHERE id = ?`, bid, text.Trunc(sendErr.Error(), 500), now, id)
	case when != nil:
		_, _ = mod.db.Exec(`UPDATE NewsletterEdition SET status = 'SCHEDULED', broadcastId = ?, html = ?, scheduledAt = ?, sentBy = ?, lastError = '', updatedAt = ? WHERE id = ?`, bid, final, *when, mod.deps.Actor(r), now, id)
	default:
		_, _ = mod.db.Exec(`UPDATE NewsletterEdition SET status = 'SENT', broadcastId = ?, html = ?, sentAt = ?, sentBy = ?, lastError = '', updatedAt = ? WHERE id = ?`, bid, final, now, mod.deps.Actor(r), now, id)
	}
	got, err := mod.getEdition(id)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if sendErr != nil {
		httpx.JSON(w, http.StatusBadGateway, map[string]any{"error": sendErr.Error(), "edition": got})
		return
	}
	httpx.JSON(w, http.StatusOK, got)
}

// ---- sincronizar inscritos antigos com o segmento ----

type syncState struct {
	Running  bool       `json:"running"`
	Total    int        `json:"total"`
	Done     int        `json:"done"`
	Failed   int        `json:"failed"`
	Finished *time.Time `json:"finishedAt,omitempty"`
	Error    string     `json:"error,omitempty"`
}

var (
	syncMu  sync.Mutex
	syncNow syncState
)

func newsletterSyncState() syncState {
	syncMu.Lock()
	defer syncMu.Unlock()
	return syncNow
}

// syncPause respeita o limite de requisições por segundo do Resend (trocável nos testes).
var syncPause = 600 * time.Millisecond

func (mod *Module) handleNewsletterSync(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	if mod.deps.HubSpotOn() {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "a newsletter agora é enviada pelo HubSpot"})
		return
	}
	if !resend.FromEnv().Configured() || strings.TrimSpace(os.Getenv("RESEND_NEWSLETTER_SEGMENT_ID")) == "" {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "falta RESEND_API_KEY ou RESEND_NEWSLETTER_SEGMENT_ID na API"})
		return
	}
	subs, err := mod.Subscribers()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	syncMu.Lock()
	if syncNow.Running {
		syncMu.Unlock()
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "a sincronização já está rodando"})
		return
	}
	syncNow = syncState{Running: true, Total: len(subs)}
	syncMu.Unlock()
	go runNewsletterSync(subs)
	httpx.JSON(w, http.StatusAccepted, newsletterSyncState())
}

func runNewsletterSync(subs []Subscriber) {
	var lastErr string
	for i, in := range subs {
		c, ok := newsletterContactFor(in)
		failed := false
		if ok {
			if err := syncNewsletterContact(c); err != nil {
				failed, lastErr = true, err.Error()
			}
		}
		syncMu.Lock()
		syncNow.Done++
		if failed {
			syncNow.Failed++
		}
		syncMu.Unlock()
		if i < len(subs)-1 {
			time.Sleep(syncPause)
		}
	}
	now := time.Now()
	syncMu.Lock()
	syncNow.Running, syncNow.Finished, syncNow.Error = false, &now, lastErr
	n, f := syncNow.Done, syncNow.Failed
	syncMu.Unlock()
	log.Printf("📬 newsletter → Resend: %d inscritos sincronizados, %d com falha", n, f)
}

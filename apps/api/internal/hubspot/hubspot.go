package hubspot

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/env"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/mail"
	"kalidash-logs/internal/platform/outbox"
	"kalidash-logs/internal/platform/text"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// HubSpot como motor das automações de e-mail e da newsletter. O Kalidash continua sendo o CRM: cada lead novo,
// inscrição na newsletter e mudança de etapa de oportunidade vira um contato atualizado no HubSpot, com
// propriedades próprias (grupo "Kalidash"). Os fluxos de e-mail são montados e disparados no HubSpot, com gatilho
// nessas propriedades (ex.: "Kalidash · lead criado em" é conhecido). O Kalidash não envia esses e-mails.
//
// Variáveis:
//   HUBSPOT_TOKEN                        token de um app privado (Configurações → Integrações → Apps privados),
//                                        escopos crm.objects.contacts.read/write e crm.schemas.contacts.read/write
//   HUBSPOT_NEWSLETTER_SUBSCRIPTION_ID   opcional: id do tipo de assinatura "Newsletter"; quem se inscreve no blog
//                                        é inscrito nele (escopo communication_preferences.write)
//
// Com HUBSPOT_TOKEN a API cria a tabela HubspotJob (CREATE TABLE IF NOT EXISTS), registra /api/hubspot/*, cria as
// propriedades que faltam no HubSpot e liga um worker. O envio de inscritos ao Resend (newsletter_resend.go) para:
// a newsletter mora no HubSpot. Os fluxos prontos de Automações continuam valendo e podem enviar um e-mail criado
// no HubSpot (hubspot_send.go), além dos fluxos que o próprio HubSpot dispara a partir das propriedades.
//
// A fila é um outbox: o job do lead novo entra na mesma transação do lead. O worker faz upsert por e-mail, com
// nova tentativa progressiva; falha não derruba nada no Kalidash.

func Enabled() bool { return hubspotToken() != "" }

// hubspotToken: o token sem espaços nem aspas em volta (é comum colar "pat-..." com aspas no .env).
func hubspotToken() string { return strings.Trim(strings.TrimSpace(os.Getenv("HUBSPOT_TOKEN")), `"' `) }

// hubspotTokenHint diz, sem mostrar o token, se o formato parece o de um app privado (pat-<região>-...).
func hubspotTokenHint() string {
	t := hubspotToken()
	switch {
	case strings.HasPrefix(t, "pat-"):
		return "O token tem o formato de app privado (pat-…): talvez tenha sido apagado, girado ou copiado incompleto"
	case strings.HasPrefix(t, "CJ") || strings.HasPrefix(t, "CK") || strings.HasPrefix(t, "CN"):
		return "O valor parece uma chave pessoal (Personal Access Key do HubSpot CLI), não o token de um app privado"
	case len(t) == 36 && strings.Count(t, "-") == 4:
		return "O valor parece uma chave de API antiga ou de desenvolvedor (formato UUID), não o token de um app privado (pat-…)"
	default:
		return "O valor não tem o formato do token de um app privado, que começa com pat-"
	}
}

const hubspotAPI = "https://api.hubapi.com"

const Schema = `
CREATE TABLE IF NOT EXISTS HubspotJob (
	id VARCHAR(64) PRIMARY KEY,
	event VARCHAR(40) NOT NULL,
	email VARCHAR(255) NOT NULL,
	props JSON NOT NULL,
	subscribe TINYINT(1) NOT NULL DEFAULT 0,
	status VARCHAR(12) NOT NULL,
	attempts INT NOT NULL DEFAULT 0,
	runAt DATETIME NOT NULL,
	lockedAt DATETIME NULL,
	lastError VARCHAR(500) NOT NULL DEFAULT '',
	hubspotId VARCHAR(40) NOT NULL DEFAULT '',
	createdAt DATETIME NOT NULL,
	sentAt DATETIME NULL,
	INDEX idx_hubspotjob_due (status, runAt),
	INDEX idx_hubspotjob_created (createdAt),
	INDEX idx_hubspotjob_email (email, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func (mod *Module) ensureHubspotSchema() {
	if _, err := mod.db.Exec(Schema); err != nil {
		log.Fatalf("❌ HubSpot: não consegui criar HubspotJob: %v", err)
	}
	log.Println("✅ Fila do HubSpot pronta (HUBSPOT_TOKEN)")
}

// ---- propriedades do contato ----

// hubspotProp é uma propriedade do grupo Kalidash. Trigger diz, na tela de Automações, para que ela serve num
// fluxo do HubSpot.
type hubspotProp struct {
	Name    string `json:"name"`
	Label   string `json:"label"`
	Type    string `json:"type"`    // string | datetime
	Trigger string `json:"trigger"` // como usar como gatilho de fluxo
	Event   string `json:"event"`   // evento do Kalidash que preenche ("" = vários)
}

var hubspotProps = []hubspotProp{
	{Name: "kalidash_lead_em", Label: "Kalidash · lead criado em", Type: "datetime", Event: "lead.criado",
		Trigger: "Boas-vindas e follow-up do lead: entra quando a propriedade fica conhecida."},
	{Name: "kalidash_newsletter_em", Label: "Kalidash · newsletter desde", Type: "datetime", Event: "newsletter.inscrito",
		Trigger: "Boas-vindas à newsletter: entra quando a propriedade fica conhecida."},
	{Name: "kalidash_cliente_em", Label: "Kalidash · cliente desde", Type: "datetime", Event: "oportunidade.ganha",
		Trigger: "Boas-vindas ao cliente: entra quando a propriedade fica conhecida (a fase do ciclo de vida também vira Cliente)."},
	{Name: "kalidash_etapa", Label: "Kalidash · etapa", Type: "string", Event: "etapa.mudou",
		Trigger: "Fluxo por etapa do funil: entra quando a etapa é igual a um valor (permita reinscrição)."},
	{Name: "kalidash_funil", Label: "Kalidash · funil", Type: "string",
		Trigger: "Filtro: limite um fluxo a um funil."},
	{Name: "kalidash_etapa_em", Label: "Kalidash · mudou de etapa em", Type: "datetime", Event: "etapa.mudou",
		Trigger: "Atrasos relativos à última mudança de etapa."},
	{Name: "kalidash_origem", Label: "Kalidash · origem", Type: "string",
		Trigger: "Filtro: formulário ou projeto que trouxe o lead."},
	{Name: "kalidash_material", Label: "Kalidash · material pedido", Type: "string",
		Trigger: "Entrega de material gratuito: entra quando a propriedade fica conhecida."},
	{Name: "kalidash_utm_source", Label: "Kalidash · utm_source", Type: "string", Trigger: "Filtro por campanha."},
	{Name: "kalidash_utm_medium", Label: "Kalidash · utm_medium", Type: "string", Trigger: "Filtro por campanha."},
	{Name: "kalidash_utm_campaign", Label: "Kalidash · utm_campaign", Type: "string", Trigger: "Filtro por campanha."},
	{Name: "kalidash_lead_id", Label: "Kalidash · id do lead", Type: "string", Trigger: "Referência para voltar ao Kalidash."},
}

// hubspotDo é trocável nos testes: nenhum teste fala com o HubSpot de verdade. Devolve status e corpo.
var hubspotDo = func(method, path string, body any) (int, []byte, error) {
	var rd io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		rd = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, hubspotAPI+path, rd)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Authorization", "Bearer "+hubspotToken())
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: 15 * time.Second}).Do(req)
	if err != nil {
		return 0, nil, &transportError{mayHaveArrived: !isDialError(err)}
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	return resp.StatusCode, raw, nil
}

// transportError: o pedido ao HubSpot não teve resposta. mayHaveArrived diz se ele pode ter chegado lá (a conexão
// abriu e a resposta não veio, como num timeout). Se a falha foi ao abrir a conexão (DNS, recusa), nada saiu.
type transportError struct{ mayHaveArrived bool }

func (e *transportError) Error() string {
	if e.mayHaveArrived {
		return "o HubSpot não respondeu a tempo"
	}
	return "sem conexão com o HubSpot"
}

// isDialError: a falha foi ao abrir a conexão, antes de o pedido sair.
func isDialError(err error) bool {
	var op *net.OpError
	return errors.As(err, &op) && op.Op == "dial"
}

// hubspotErr traduz a resposta de erro do HubSpot. retryable: rede, 429 e 5xx.
func hubspotErr(step string, status int, raw []byte) *mail.SendError {
	var e struct {
		Message  string `json:"message"`
		Category string `json:"category"`
	}
	_ = json.Unmarshal(raw, &e)
	switch {
	case status == http.StatusUnauthorized:
		msg := "o HubSpot recusou o token (401). " + hubspotTokenHint()
		if e.Message != "" {
			msg += ". Resposta do HubSpot: " + text.Trunc(e.Message, 200)
		}
		return &mail.SendError{Msg: msg}
	case status == http.StatusForbidden || e.Category == "MISSING_SCOPES":
		return &mail.SendError{Msg: fmt.Sprintf("%s: o app privado do HubSpot não tem o escopo necessário (%d). %s", step, status, text.Trunc(e.Message, 200))}
	}
	msg := fmt.Sprintf("%s: o HubSpot respondeu %d", step, status)
	if e.Message != "" {
		msg += ": " + text.Trunc(e.Message, 300)
	}
	return &mail.SendError{Msg: msg, Retryable: status == http.StatusTooManyRequests || status >= 500}
}

var hubspotPropsOnce struct {
	sync.Mutex
	done bool
	err  string
}

// ensureHubspotProperties cria o grupo e as propriedades que faltam. Idempotente; roda uma vez por processo
// (de novo se falhou). Nunca altera nem apaga uma propriedade que já existe.
func ensureHubspotProperties() error {
	hubspotPropsOnce.Lock()
	defer hubspotPropsOnce.Unlock()
	if hubspotPropsOnce.done {
		return nil
	}
	fail := func(err error) error {
		hubspotPropsOnce.err = err.Error()
		return err
	}
	status, raw, err := hubspotDo(http.MethodGet, "/crm/v3/properties/contacts?archived=false", nil)
	if err != nil {
		return fail(err)
	}
	if status != http.StatusOK {
		return fail(hubspotErr("listar propriedades", status, raw))
	}
	var list struct {
		Results []struct {
			Name string `json:"name"`
		} `json:"results"`
	}
	_ = json.Unmarshal(raw, &list)
	have := map[string]bool{}
	for _, p := range list.Results {
		have[p.Name] = true
	}
	status, raw, err = hubspotDo(http.MethodPost, "/crm/v3/properties/contacts/groups", map[string]any{"name": "kalidash", "label": "Kalidash", "displayOrder": -1})
	if err != nil {
		return fail(err)
	}
	if status >= 300 && status != http.StatusConflict {
		return fail(hubspotErr("criar o grupo Kalidash", status, raw))
	}
	for i, p := range hubspotProps {
		if have[p.Name] {
			continue
		}
		body := map[string]any{"name": p.Name, "label": p.Label, "groupName": "kalidash", "displayOrder": i, "description": p.Trigger}
		if p.Type == "datetime" {
			body["type"], body["fieldType"] = "datetime", "date"
		} else {
			body["type"], body["fieldType"] = "string", "text"
		}
		status, raw, err = hubspotDo(http.MethodPost, "/crm/v3/properties/contacts", body)
		if err != nil {
			return fail(err)
		}
		if status >= 300 && status != http.StatusConflict {
			return fail(hubspotErr("criar a propriedade "+p.Name, status, raw))
		}
	}
	hubspotPropsOnce.done, hubspotPropsOnce.err = true, ""
	return nil
}

// ---- eventos → fila ----

// Time: datetime do HubSpot aceita ISO 8601 em UTC.
func Time(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

// SplitName: primeiro nome e o resto.
func SplitName(name string) (string, string) {
	parts := strings.Fields(name)
	if len(parts) == 0 {
		return "", ""
	}
	return parts[0], strings.Join(parts[1:], " ")
}

// Enqueue grava um job na fila. Com tx, entra na mesma transação da mudança (outbox).
func Enqueue(x dbx.Execer, event, email string, props map[string]string, subscribe bool, now time.Time) error {
	email = strings.ToLower(strings.TrimSpace(email))
	if !Enabled() || email == "" || !strings.Contains(email, "@") {
		return nil
	}
	raw, _ := json.Marshal(props)
	_, err := x.Exec(`INSERT INTO HubspotJob (id, event, email, props, subscribe, status, attempts, runAt, createdAt) VALUES (?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?)`,
		dbx.NewID("hs"), event, email, string(raw), subscribe, now, now)
	return err
}

// ---- worker ----

type hubspotJob struct {
	ID, Event, Email string
	Props            map[string]string
	Subscribe        bool
	Attempts         int
}

func (mod *Module) claimHubspotJobs(now time.Time, limit int) ([]hubspotJob, error) {
	// createdAt tem só segundos (o backfill grava tudo com o mesmo now); o id (dbx.NewID, com nanossegundos)
	// desempata na ordem em que os jobs entraram.
	ids, err := outbox.Queue{DB: mod.db, Table: "HubspotJob", OrderBy: "createdAt, id"}.Claim(now, limit)
	if err != nil {
		return nil, err
	}
	var out []hubspotJob
	for _, id := range ids {
		var j hubspotJob
		var props []byte
		if err := mod.db.QueryRow(`SELECT id, event, email, props, subscribe, attempts FROM HubspotJob WHERE id = ?`, id).
			Scan(&j.ID, &j.Event, &j.Email, &props, &j.Subscribe, &j.Attempts); err != nil {
			return out, err
		}
		j.Props = dbx.DecodeJSON(props, map[string]string{})
		out = append(out, j)
	}
	return out, nil
}

// upsertHubspotContact cria ou atualiza o contato pelo e-mail. Se o HubSpot recusar só a fase do ciclo de vida
// (o contato já está numa fase posterior), tenta de novo sem ela.
func upsertHubspotContact(email string, props map[string]string) (string, error) {
	body := func(p map[string]string) map[string]any {
		pp := map[string]string{"email": email}
		for k, v := range p {
			pp[k] = v
		}
		return map[string]any{"inputs": []map[string]any{{"idProperty": "email", "id": email, "properties": pp}}}
	}
	status, raw, err := hubspotDo(http.MethodPost, "/crm/v3/objects/contacts/batch/upsert", body(props))
	if err != nil {
		return "", &mail.SendError{Msg: err.Error(), Retryable: true}
	}
	if status >= 300 && props["lifecyclestage"] != "" && strings.Contains(strings.ToLower(string(raw)), "lifecyclestage") {
		rest := map[string]string{}
		for k, v := range props {
			if k != "lifecyclestage" {
				rest[k] = v
			}
		}
		status, raw, err = hubspotDo(http.MethodPost, "/crm/v3/objects/contacts/batch/upsert", body(rest))
		if err != nil {
			return "", &mail.SendError{Msg: err.Error(), Retryable: true}
		}
	}
	if status >= 300 {
		return "", hubspotErr("atualizar o contato", status, raw)
	}
	var out struct {
		Results []struct {
			ID string `json:"id"`
		} `json:"results"`
	}
	_ = json.Unmarshal(raw, &out)
	if len(out.Results) == 0 {
		return "", nil
	}
	return out.Results[0].ID, nil
}

// subscribeHubspotNewsletter inscreve o e-mail no tipo de assinatura da newsletter (se configurado). Já inscrito
// não é erro; quem cancelou a inscrição no HubSpot continua de fora (o HubSpot recusa e o job registra).
func subscribeHubspotNewsletter(email string) error {
	sub := strings.TrimSpace(os.Getenv("HUBSPOT_NEWSLETTER_SUBSCRIPTION_ID"))
	if sub == "" {
		return nil
	}
	status, raw, err := hubspotDo(http.MethodPost, "/communication-preferences/v3/subscribe", map[string]any{
		"emailAddress": email, "subscriptionId": sub, "legalBasis": "CONSENT_WITH_NOTICE",
		"legalBasisExplanation": "Inscrição pelo formulário de newsletter do site (Kalidash).",
	})
	if err != nil {
		return &mail.SendError{Msg: err.Error(), Retryable: true}
	}
	if status >= 300 && !strings.Contains(strings.ToLower(string(raw)), "already subscribed") {
		return hubspotErr("inscrever na newsletter", status, raw)
	}
	return nil
}

func (mod *Module) processHubspotJob(j hubspotJob, now time.Time) {
	finish := func(status, hsID, errMsg string, runAt *time.Time) {
		var sentAt any
		if status == "SENT" {
			sentAt = now
		}
		q := `UPDATE HubspotJob SET status = ?, hubspotId = IF(? = '', hubspotId, ?), lastError = ?, lockedAt = NULL, sentAt = COALESCE(?, sentAt)`
		args := []any{status, hsID, hsID, text.Trunc(errMsg, 500), sentAt}
		if runAt != nil {
			q += `, runAt = ?`
			args = append(args, *runAt)
		}
		q += ` WHERE id = ?`
		args = append(args, j.ID)
		if _, err := mod.db.Exec(q, args...); err != nil {
			log.Printf("⚠️ fila do HubSpot: não gravei o resultado do job %s: %v", j.ID, err)
		}
	}
	fail := func(err error) {
		st, at := outbox.AfterFailure(err, j.Attempts, now)
		finish(st, "", err.Error(), at)
	}
	if err := ensureHubspotProperties(); err != nil {
		fail(err)
		return
	}
	newer, err := mod.newerSentProps(j.ID)
	if err != nil {
		fail(err)
		return
	}
	id, err := upsertHubspotContact(j.Email, withoutNewerKeys(j.Props, newer))
	if err != nil {
		fail(err)
		return
	}
	if j.Subscribe {
		if err := subscribeHubspotNewsletter(j.Email); err != nil {
			fail(err)
			return
		}
	}
	finish("SENT", id, "", nil)
}

// newerSentProps devolve as propriedades dos jobs mais novos da mesma pessoa que já chegaram ao HubSpot. Um job
// que falhou e voltou à fila (ou foi reenviado pela tela) roda depois deles e não pode trazer de volta um valor
// antigo, como a etapa de antes da oportunidade ganha.
func (mod *Module) newerSentProps(jobID string) ([]map[string]string, error) {
	rows, err := mod.db.Query(`SELECT o.props FROM HubspotJob o JOIN HubspotJob j ON j.id = ?
		WHERE o.email = j.email AND o.id <> j.id AND o.status = 'SENT'
		  AND (o.createdAt > j.createdAt OR (o.createdAt = j.createdAt AND o.id > j.id))`, jobID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []map[string]string
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		out = append(out, dbx.DecodeJSON(raw, map[string]string{}))
	}
	return out, rows.Err()
}

// withoutNewerKeys tira de props o que um job mais novo já gravou; o resto (origem, UTMs...) continua indo.
func withoutNewerKeys(props map[string]string, newer []map[string]string) map[string]string {
	if len(newer) == 0 {
		return props
	}
	out := make(map[string]string, len(props))
	for k, v := range props {
		out[k] = v
	}
	for _, n := range newer {
		for k := range n {
			delete(out, k)
		}
	}
	return out
}

func (mod *Module) runHubspotWorkerOnce(now time.Time) int {
	jobs, err := mod.claimHubspotJobs(now, 50)
	if err != nil {
		log.Printf("⚠️ fila do HubSpot: %v", err)
	}
	for _, j := range jobs {
		mod.processHubspotJob(j, now)
	}
	return len(jobs)
}

func (mod *Module) startHubspotWorker() {
	every := time.Duration(env.Int("HUBSPOT_WORKER_SECONDS", 15)) * time.Second
	outbox.Every("Worker do HubSpot", every, mod.runHubspotWorkerOnce)
}

// ---- rotas: /api/hubspot/* ----

func (mod *Module) registerHubspotRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/hubspot/status", mod.deps.Wrap(mod.handleHubspotStatus))
	mux.HandleFunc("/api/hubspot/sync", mod.deps.Wrap(mod.handleHubspotSync))
	mux.HandleFunc("/api/hubspot/retry", mod.deps.Wrap(mod.handleHubspotRetry))
	mux.HandleFunc("/api/hubspot/emails", mod.deps.Wrap(handleHubspotEmails)) // e-mails para escolher no fluxo (hubspot_send.go)
}

var hubspotAccount struct {
	sync.Mutex
	portalID int64
	uiDomain string
	at       time.Time
}

// hubspotPortal: número da conta e domínio, para os links da tela (cache de 1 h).
func hubspotPortal() (int64, string) {
	hubspotAccount.Lock()
	defer hubspotAccount.Unlock()
	if hubspotAccount.portalID != 0 && time.Since(hubspotAccount.at) < time.Hour {
		return hubspotAccount.portalID, hubspotAccount.uiDomain
	}
	status, raw, err := hubspotDo(http.MethodGet, "/account-info/v3/details", nil)
	if err != nil || status != http.StatusOK {
		return 0, ""
	}
	var d struct {
		PortalID int64  `json:"portalId"`
		UIDomain string `json:"uiDomain"`
	}
	_ = json.Unmarshal(raw, &d)
	hubspotAccount.portalID, hubspotAccount.uiDomain, hubspotAccount.at = d.PortalID, d.UIDomain, time.Now()
	return d.PortalID, d.UIDomain
}

type hubspotJobDTO struct {
	ID        string     `json:"id"`
	Event     string     `json:"event"`
	Email     string     `json:"email"`
	Status    string     `json:"status"`
	Attempts  int        `json:"attempts"`
	LastError string     `json:"lastError"`
	CreatedAt time.Time  `json:"createdAt"`
	SentAt    *time.Time `json:"sentAt"`
}

func (mod *Module) handleHubspotStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	out := map[string]any{"configured": Enabled(), "properties": hubspotProps}
	if !Enabled() {
		httpx.JSON(w, http.StatusOK, out)
		return
	}
	counts := map[string]int{"QUEUED": 0, "SENDING": 0, "SENT": 0, "FAILED": 0}
	rows, err := mod.db.Query(`SELECT status, COUNT(*) FROM HubspotJob GROUP BY status`)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	for rows.Next() {
		var s string
		var n int
		if rows.Scan(&s, &n) == nil {
			counts[s] = n
		}
	}
	rows.Close()
	recent := []hubspotJobDTO{}
	rows, err = mod.db.Query(`SELECT id, event, email, status, attempts, lastError, createdAt, sentAt FROM HubspotJob ORDER BY createdAt DESC LIMIT 30`)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	for rows.Next() {
		var j hubspotJobDTO
		var sent sql.NullTime
		if rows.Scan(&j.ID, &j.Event, &j.Email, &j.Status, &j.Attempts, &j.LastError, &j.CreatedAt, &sent) == nil {
			if sent.Valid {
				j.SentAt = &sent.Time
			}
			recent = append(recent, j)
		}
	}
	rows.Close()
	// Confere a conexão (e cria as propriedades) na hora: a tela mostra o erro do HubSpot, se houver.
	propsErr := ""
	if err := ensureHubspotProperties(); err != nil {
		propsErr = err.Error()
	}
	portal, domain := hubspotPortal()
	out["counts"] = counts
	out["recent"] = recent
	out["propertiesReady"] = propsErr == ""
	out["error"] = propsErr
	out["portalId"] = portal
	out["uiDomain"] = domain
	out["newsletterSubscription"] = strings.TrimSpace(os.Getenv("HUBSPOT_NEWSLETTER_SUBSCRIPTION_ID")) != ""
	out["sync"] = hubspotSyncState()
	httpx.JSON(w, http.StatusOK, out)
}

// ---- sincronização completa (backfill) ----

var hubspotSync struct {
	sync.Mutex
	running  bool
	queued   int
	finished *time.Time
	err      string
}

func hubspotSyncState() map[string]any {
	hubspotSync.Lock()
	defer hubspotSync.Unlock()
	return map[string]any{"running": hubspotSync.running, "queued": hubspotSync.queued, "finishedAt": hubspotSync.finished, "error": hubspotSync.err}
}

func (mod *Module) handleHubspotSync(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	if !Enabled() {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "HubSpot não conectado (falta HUBSPOT_TOKEN)."})
		return
	}
	hubspotSync.Lock()
	if hubspotSync.running {
		hubspotSync.Unlock()
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "Já existe uma sincronização em andamento."})
		return
	}
	hubspotSync.running, hubspotSync.err = true, ""
	hubspotSync.Unlock()
	n, err := mod.deps.Backfill(time.Now())
	done := time.Now()
	hubspotSync.Lock()
	hubspotSync.running, hubspotSync.queued, hubspotSync.finished = false, n, &done
	if err != nil {
		hubspotSync.err = err.Error()
	}
	hubspotSync.Unlock()
	if err != nil {
		httpx.JSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error(), "queued": n})
		return
	}
	log.Printf("✅ HubSpot: %d contatos na fila de sincronização (por %s)", n, mod.deps.Actor(r))
	httpx.JSON(w, http.StatusAccepted, map[string]any{"queued": n})
}

// mod.handleHubspotRetry devolve à fila os jobs que falharam (todos, ou só o id pedido).
func (mod *Module) handleHubspotRetry(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	if !Enabled() {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "HubSpot não conectado (falta HUBSPOT_TOKEN)."})
		return
	}
	var body struct {
		ID string `json:"id"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 4<<10)).Decode(&body)
	// O erro de propriedades pode ter sido corrigido no HubSpot (escopo novo): tenta de novo na próxima vez.
	hubspotPropsOnce.Lock()
	hubspotPropsOnce.done = false
	hubspotPropsOnce.Unlock()
	q := `UPDATE HubspotJob SET status = 'QUEUED', attempts = 0, runAt = ?, lastError = '' WHERE status = 'FAILED'`
	args := []any{time.Now()}
	if body.ID != "" {
		q += ` AND id = ?`
		args = append(args, body.ID)
	}
	res, err := mod.db.Exec(q, args...)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	n, _ := res.RowsAffected()
	httpx.JSON(w, http.StatusOK, map[string]any{"requeued": n})
}

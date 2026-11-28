package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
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

func hubspotEnabled() bool { return hubspotToken() != "" }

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

const hubspotSchema = `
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
	INDEX idx_hubspotjob_created (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func ensureHubspotSchema() {
	if _, err := db.Exec(hubspotSchema); err != nil {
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
		return 0, nil, errors.New("sem conexão com o HubSpot")
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	return resp.StatusCode, raw, nil
}

// hubspotErr traduz a resposta de erro do HubSpot. retryable: rede, 429 e 5xx.
func hubspotErr(step string, status int, raw []byte) *sendError {
	var e struct {
		Message  string `json:"message"`
		Category string `json:"category"`
	}
	_ = json.Unmarshal(raw, &e)
	switch {
	case status == http.StatusUnauthorized:
		msg := "o HubSpot recusou o token (401). " + hubspotTokenHint()
		if e.Message != "" {
			msg += ". Resposta do HubSpot: " + truncRunes(e.Message, 200)
		}
		return &sendError{msg: msg}
	case status == http.StatusForbidden || e.Category == "MISSING_SCOPES":
		return &sendError{msg: fmt.Sprintf("%s: o app privado do HubSpot não tem o escopo necessário (%d). %s", step, status, truncRunes(e.Message, 200))}
	}
	msg := fmt.Sprintf("%s: o HubSpot respondeu %d", step, status)
	if e.Message != "" {
		msg += ": " + truncRunes(e.Message, 300)
	}
	return &sendError{msg: msg, retryable: status == http.StatusTooManyRequests || status >= 500}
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

// hubspotTime: datetime do HubSpot aceita ISO 8601 em UTC.
func hubspotTime(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

// splitName: primeiro nome e o resto.
func splitName(name string) (string, string) {
	parts := strings.Fields(name)
	if len(parts) == 0 {
		return "", ""
	}
	return parts[0], strings.Join(parts[1:], " ")
}

// leadHubspotProps monta as propriedades de um lead que acabou de entrar. Valores vazios ficam de fora (não apagam
// o que já está no HubSpot).
func leadHubspotProps(in inboundLead, leadID, funnel, stage string, now time.Time) map[string]string {
	p := map[string]string{"kalidash_lead_id": leadID}
	first, last := splitName(in.Name)
	put := func(k, v string) {
		if v = strings.TrimSpace(v); v != "" {
			p[k] = truncRunes(v, 255)
		}
	}
	put("firstname", first)
	put("lastname", last)
	put("phone", in.Phone)
	put("kalidash_funil", funnel)
	put("kalidash_etapa", stage)
	if form, _ := in.Custom["formSource"].(string); form != "" {
		put("kalidash_origem", form)
		if strings.HasPrefix(form, newsletterSource+"-material") {
			put("kalidash_material", strings.TrimPrefix(strings.TrimPrefix(form, newsletterSource+"-material"), "-"))
			if p["kalidash_material"] == "" {
				p["kalidash_material"] = "sim"
			}
		}
	} else {
		put("kalidash_origem", firstNonEmpty(in.Project.SourceName, in.Project.Name))
	}
	if attr, ok := in.Custom["attribution"].(map[string]any); ok {
		for _, k := range []string{"utm_source", "utm_medium", "utm_campaign"} {
			if s, _ := attr[k].(string); s != "" {
				put("kalidash_"+k, s)
			}
		}
	}
	if in.EmailEvent == "newsletter.inscrito" {
		p["kalidash_newsletter_em"] = hubspotTime(now)
	} else {
		p["kalidash_lead_em"] = hubspotTime(now)
	}
	return p
}

// enqueueHubspot grava um job na fila. Com tx, entra na mesma transação da mudança (outbox).
func enqueueHubspot(x execer, event, email string, props map[string]string, subscribe bool, now time.Time) error {
	email = strings.ToLower(strings.TrimSpace(email))
	if !hubspotEnabled() || email == "" || !strings.Contains(email, "@") {
		return nil
	}
	raw, _ := json.Marshal(props)
	_, err := x.Exec(`INSERT INTO HubspotJob (id, event, email, props, subscribe, status, attempts, runAt, createdAt) VALUES (?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?)`,
		wfID("hs"), event, email, string(raw), subscribe, now, now)
	return err
}

// funnelAndStage devolve os nomes do funil e da etapa (vazios se as tabelas de funil não existirem).
func funnelAndStage(q interface {
	QueryRow(string, ...any) *sql.Row
}, stageID string) (string, string) {
	var funnel, stage sql.NullString
	_ = q.QueryRow(`SELECT p.name, s.name FROM PipelineStage s LEFT JOIN Pipeline p ON p.id = s.pipelineId WHERE s.id = ?`, stageID).Scan(&funnel, &stage)
	return funnel.String, stage.String
}

// emitHubspotOpportunityStage: depois de mover uma oportunidade. Melhor esforço (não derruba o movimento).
func emitHubspotOpportunityStage(oppID string, won bool) {
	if !hubspotEnabled() {
		return
	}
	var stageID string
	var email sql.NullString
	err := db.QueryRow(`SELECT o.stage, c.email FROM Opportunity o LEFT JOIN Contact c ON c.id = o.contactId WHERE o.id = ?`, oppID).Scan(&stageID, &email)
	if err != nil {
		log.Printf("⚠️ HubSpot (oportunidade %s): %v", oppID, err)
		return
	}
	if !email.Valid || strings.TrimSpace(email.String) == "" {
		return
	}
	now := time.Now()
	funnel, stage := funnelAndStage(db, stageID)
	props := map[string]string{"kalidash_etapa_em": hubspotTime(now)}
	if stage != "" {
		props["kalidash_etapa"] = stage
	}
	if funnel != "" {
		props["kalidash_funil"] = funnel
	}
	event := "etapa.mudou"
	if won {
		event = "oportunidade.ganha"
		props["kalidash_cliente_em"] = hubspotTime(now)
		props["lifecyclestage"] = "customer"
	}
	if err := enqueueHubspot(db, event, email.String, props, false, now); err != nil {
		log.Printf("⚠️ HubSpot (oportunidade %s): %v", oppID, err)
	}
}

// ---- worker ----

type hubspotJob struct {
	ID, Event, Email string
	Props            map[string]string
	Subscribe        bool
	Attempts         int
}

func claimHubspotJobs(now time.Time, limit int) ([]hubspotJob, error) {
	if _, err := db.Exec(`UPDATE HubspotJob SET status = 'QUEUED', lockedAt = NULL WHERE status = 'SENDING' AND lockedAt < ?`, now.Add(-10*time.Minute)); err != nil {
		return nil, err
	}
	rows, err := db.Query(`SELECT id FROM HubspotJob WHERE status = 'QUEUED' AND runAt <= ? ORDER BY createdAt LIMIT ?`, now, limit)
	if err != nil {
		return nil, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	rows.Close()
	var out []hubspotJob
	for _, id := range ids {
		res, err := db.Exec(`UPDATE HubspotJob SET status = 'SENDING', lockedAt = ?, attempts = attempts + 1 WHERE id = ? AND status = 'QUEUED'`, now, id)
		if err != nil {
			return out, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			continue
		}
		var j hubspotJob
		var props []byte
		if err := db.QueryRow(`SELECT id, event, email, props, subscribe, attempts FROM HubspotJob WHERE id = ?`, id).
			Scan(&j.ID, &j.Event, &j.Email, &props, &j.Subscribe, &j.Attempts); err != nil {
			return out, err
		}
		j.Props = decodeJSON(props, map[string]string{})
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
		return "", &sendError{msg: err.Error(), retryable: true}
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
			return "", &sendError{msg: err.Error(), retryable: true}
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
		return &sendError{msg: err.Error(), retryable: true}
	}
	if status >= 300 && !strings.Contains(strings.ToLower(string(raw)), "already subscribed") {
		return hubspotErr("inscrever na newsletter", status, raw)
	}
	return nil
}

func processHubspotJob(j hubspotJob, now time.Time) {
	finish := func(status, hsID, errMsg string, runAt *time.Time) {
		var sentAt any
		if status == "SENT" {
			sentAt = now
		}
		q := `UPDATE HubspotJob SET status = ?, hubspotId = IF(? = '', hubspotId, ?), lastError = ?, lockedAt = NULL, sentAt = COALESCE(?, sentAt)`
		args := []any{status, hsID, hsID, truncRunes(errMsg, 500), sentAt}
		if runAt != nil {
			q += `, runAt = ?`
			args = append(args, *runAt)
		}
		q += ` WHERE id = ?`
		args = append(args, j.ID)
		if _, err := db.Exec(q, args...); err != nil {
			log.Printf("⚠️ fila do HubSpot: não gravei o resultado do job %s: %v", j.ID, err)
		}
	}
	fail := func(err error) {
		var se *sendError
		retryable := !errors.As(err, &se) || se.retryable
		if retryable && j.Attempts < emailMaxAttempts {
			retry := now.Add(retryDelay(j.Attempts))
			finish("QUEUED", "", err.Error(), &retry)
			return
		}
		finish("FAILED", "", err.Error(), nil)
	}
	if err := ensureHubspotProperties(); err != nil {
		fail(err)
		return
	}
	id, err := upsertHubspotContact(j.Email, j.Props)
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

func runHubspotWorkerOnce(now time.Time) int {
	jobs, err := claimHubspotJobs(now, 50)
	if err != nil {
		log.Printf("⚠️ fila do HubSpot: %v", err)
	}
	for _, j := range jobs {
		processHubspotJob(j, now)
	}
	return len(jobs)
}

func startHubspotWorker() {
	every := time.Duration(envInt("HUBSPOT_WORKER_SECONDS", 15)) * time.Second
	go func() {
		t := time.NewTicker(every)
		defer t.Stop()
		for {
			runHubspotWorkerOnce(time.Now())
			<-t.C
		}
	}()
	log.Printf("✅ Worker do HubSpot ligado (a cada %s)", every)
}

// ---- rotas: /api/hubspot/* ----

func registerHubspotRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/hubspot/status", enableCORS(handleHubspotStatus))
	mux.HandleFunc("/api/hubspot/sync", enableCORS(handleHubspotSync))
	mux.HandleFunc("/api/hubspot/retry", enableCORS(handleHubspotRetry))
	mux.HandleFunc("/api/hubspot/emails", enableCORS(handleHubspotEmails)) // e-mails para escolher no fluxo (hubspot_send.go)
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

func handleHubspotStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	out := map[string]any{"configured": hubspotEnabled(), "properties": hubspotProps}
	if !hubspotEnabled() {
		writeJSON(w, http.StatusOK, out)
		return
	}
	counts := map[string]int{"QUEUED": 0, "SENDING": 0, "SENT": 0, "FAILED": 0}
	rows, err := db.Query(`SELECT status, COUNT(*) FROM HubspotJob GROUP BY status`)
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
	rows, err = db.Query(`SELECT id, event, email, status, attempts, lastError, createdAt, sentAt FROM HubspotJob ORDER BY createdAt DESC LIMIT 30`)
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
	writeJSON(w, http.StatusOK, out)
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

// backfillHubspot põe na fila um job por lead ativo (com e-mail) e por contato de oportunidade ganha. Devolve
// quantos entraram. A fila faz upsert, então rodar de novo só atualiza.
func backfillHubspot(now time.Time) (int, error) {
	n := 0
	rows, err := db.Query(`SELECT l.id, l.name, l.email, COALESCE(l.phone, ''), l.stageId, l.sourceName,
		COALESCE(JSON_UNQUOTE(JSON_EXTRACT(l.customData, '$.formSource')), ''), l.createdAt
		FROM ` + leadTbl + ` l WHERE l.archivedAt IS NULL AND l.email <> '' ORDER BY l.createdAt`)
	if err != nil {
		return 0, err
	}
	type row struct {
		id, name, email, phone, stage, source, form string
		created                                     time.Time
	}
	var leads []row
	for rows.Next() {
		var x row
		if err := rows.Scan(&x.id, &x.name, &x.email, &x.phone, &x.stage, &x.source, &x.form, &x.created); err != nil {
			rows.Close()
			return 0, err
		}
		leads = append(leads, x)
	}
	rows.Close()
	for _, x := range leads {
		funnel, stage := funnelAndStage(db, x.stage)
		in := inboundLead{Name: x.name, Phone: x.phone, Project: Project{SourceName: x.source}, Custom: map[string]any{}}
		if x.form != "" {
			in.Custom["formSource"] = x.form
		}
		news := isNewsletter(x.form)
		if news {
			in.EmailEvent = "newsletter.inscrito"
		}
		props := leadHubspotProps(in, x.id, funnel, stage, x.created)
		event := "lead.criado"
		if news {
			event = "newsletter.inscrito"
		}
		if err := enqueueHubspot(db, event, x.email, props, news, now); err != nil {
			return n, err
		}
		n++
	}
	rows, err = db.Query(`SELECT c.email, o.stage, o.wonAt FROM Opportunity o JOIN Contact c ON c.id = o.contactId
		WHERE o.wonAt IS NOT NULL AND c.email IS NOT NULL AND c.email <> ''`)
	if err != nil {
		return n, nil // sem oportunidades (tabela do Prisma ausente): os leads já entraram
	}
	type won struct {
		email, stage string
		at           time.Time
	}
	var wins []won
	for rows.Next() {
		var x won
		if rows.Scan(&x.email, &x.stage, &x.at) == nil {
			wins = append(wins, x)
		}
	}
	rows.Close()
	for _, x := range wins {
		funnel, stage := funnelAndStage(db, x.stage)
		props := map[string]string{"kalidash_cliente_em": hubspotTime(x.at), "lifecyclestage": "customer"}
		if stage != "" {
			props["kalidash_etapa"] = stage
		}
		if funnel != "" {
			props["kalidash_funil"] = funnel
		}
		if err := enqueueHubspot(db, "oportunidade.ganha", x.email, props, false, now); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

func handleHubspotSync(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	if !hubspotEnabled() {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "HubSpot não conectado (falta HUBSPOT_TOKEN)."})
		return
	}
	hubspotSync.Lock()
	if hubspotSync.running {
		hubspotSync.Unlock()
		writeJSON(w, http.StatusConflict, map[string]string{"error": "Já existe uma sincronização em andamento."})
		return
	}
	hubspotSync.running, hubspotSync.err = true, ""
	hubspotSync.Unlock()
	n, err := backfillHubspot(time.Now())
	done := time.Now()
	hubspotSync.Lock()
	hubspotSync.running, hubspotSync.queued, hubspotSync.finished = false, n, &done
	if err != nil {
		hubspotSync.err = err.Error()
	}
	hubspotSync.Unlock()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error(), "queued": n})
		return
	}
	log.Printf("✅ HubSpot: %d contatos na fila de sincronização (por %s)", n, actorName(r))
	writeJSON(w, http.StatusAccepted, map[string]any{"queued": n})
}

// handleHubspotRetry devolve à fila os jobs que falharam (todos, ou só o id pedido).
func handleHubspotRetry(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	if !hubspotEnabled() {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "HubSpot não conectado (falta HUBSPOT_TOKEN)."})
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
	res, err := db.Exec(q, args...)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	n, _ := res.RowsAffected()
	writeJSON(w, http.StatusOK, map[string]any{"requeued": n})
}

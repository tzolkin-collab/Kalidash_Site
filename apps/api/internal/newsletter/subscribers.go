package newsletter

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"sort"
	"strings"
	"time"

	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/text"
)

// Lista da newsletter (decisão do dono em 30/11): quem se inscreve pelo blog entra aqui, não no funil de vendas.
//   - NewsletterSubscriber: uma linha por e-mail (nome, WhatsApp, situação, primeira e última inscrição).
//   - NewsletterSignup: uma linha por inscrição (de onde, de que campanha, qual material). A mesma pessoa pode se
//     inscrever no topo de um artigo e depois pedir um material: são duas inscrições do mesmo inscrito.
// Antes cada inscrição virava um Lead na etapa de entrada do funil. Essas inscrições antigas (e os leads com a
// etiqueta Newsletter, posta à mão pela equipe) são copiadas para cá por ImportLegacy, sem apagar nem mudar o lead.
//
//   GET /api/email/newsletter/subscribers   a lista, com as inscrições de cada pessoa (tela Newsletter do admin)

// SubscriberSchema cria as duas tabelas. Roda sempre (não depende de EMAIL_AUTOMATIONS): a inscrição do site
// precisa gravar mesmo sem as automações ligadas.
const SubscriberSchema = `
CREATE TABLE IF NOT EXISTS NewsletterSubscriber (
	id VARCHAR(64) PRIMARY KEY,
	email VARCHAR(255) NOT NULL,
	name VARCHAR(160) NOT NULL DEFAULT '',
	phone VARCHAR(40) NOT NULL DEFAULT '',
	status VARCHAR(16) NOT NULL,
	subscribedAt DATETIME NOT NULL,
	lastSignupAt DATETIME NOT NULL,
	unsubscribedAt DATETIME NULL,
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	UNIQUE KEY uq_newsletter_email (email),
	INDEX idx_newsletter_subscribed (subscribedAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS NewsletterSignup (
	id VARCHAR(64) PRIMARY KEY,
	subscriberId VARCHAR(64) NOT NULL,
	source VARCHAR(200) NOT NULL,
	placement VARCHAR(16) NOT NULL DEFAULT '',
	material VARCHAR(191) NOT NULL DEFAULT '',
	attribution JSON NULL,
	eventId VARCHAR(64) NOT NULL DEFAULT '',
	accessToken VARCHAR(64) NULL,
	legacyLeadId VARCHAR(64) NULL,
	createdAt DATETIME NOT NULL,
	UNIQUE KEY uq_signup_token (accessToken),
	UNIQUE KEY uq_signup_lead (legacyLeadId),
	INDEX idx_signup_subscriber (subscriberId),
	INDEX idx_signup_created (createdAt),
	INDEX idx_signup_material (material)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

const (
	StatusActive       = "ACTIVE"
	StatusUnsubscribed = "UNSUBSCRIBED"
	// SourceTagged: lead com a etiqueta Newsletter posta à mão no CRM, copiado para a lista.
	SourceTagged = "crm-etiqueta"
	// PlacementTagged: o lugar dessas inscrições na lista (não é um formulário do site).
	PlacementTagged = "crm"
)

// SignupInput é uma inscrição vinda do site (POST /api/public/leads com a origem "blog-newsletter…").
type SignupInput struct {
	Name, Email, Phone, Source, EventID string
	Attribution                         map[string]string
	// Answers: respostas das perguntas novas do formulário (admin > Formulários > Inscrição na newsletter).
	Answers []Answer
	At      time.Time
}

// Answer é uma resposta além de nome e e-mail: a pergunta e o que a pessoa respondeu.
type Answer struct {
	Key   string `json:"key,omitempty"`
	Label string `json:"label"`
	Value string `json:"value"`
}

// Saved é o que a inscrição gravou.
type Saved struct {
	SubscriberID string
	SignupID     string
	// AccessToken: só no pedido de um material que um banner do blog entrega (Deps.Offered). É o comprovante da
	// inscrição: o link do banner abre o material direto, sem a tela de código (internal/materials, unlock com
	// token). Aleatório, nunca o id.
	AccessToken string
	// New: o e-mail entrou na lista agora (primeira inscrição, ou volta de quem tinha saído).
	New    bool
	Signup Signup
}

// LegacySignup é uma inscrição que entrou como Lead no CRM antes da lista própria, para ImportLegacy.
type LegacySignup struct {
	LeadID, Name, Email, Phone, Source string
	Attribution                        map[string]string
	At                                 time.Time
}

// EnsureSubscriberSchema cria as tabelas da lista (idempotente).
func (mod *Module) EnsureSubscriberSchema() {
	for _, stmt := range dbx.SplitStatements(SubscriberSchema) {
		if _, err := mod.db.Exec(stmt); err != nil {
			log.Fatalf("❌ Erro ao criar as tabelas da newsletter: %v", err)
		}
	}
	// answers: as respostas das perguntas novas do formulário. Aditivo e idempotente.
	if err := migrate.AddColumns(mod.db, migrate.Column{Table: "NewsletterSignup", Name: "answers", DDL: "JSON NULL"}); err != nil {
		log.Fatalf("❌ Newsletter: %v", err)
	}
}

// answersOrNull: o JSON das respostas, ou NULL sem nenhuma.
func answersOrNull(list []Answer) any {
	if len(list) == 0 {
		return nil
	}
	b, err := json.Marshal(list)
	if err != nil {
		return nil
	}
	return string(b)
}

func decodeAnswers(raw sql.NullString) []Answer {
	if !raw.Valid || raw.String == "" {
		return nil
	}
	var list []Answer
	if json.Unmarshal([]byte(raw.String), &list) != nil {
		return nil
	}
	out := list[:0]
	for _, a := range list {
		if a.Label != "" && a.Value != "" {
			out = append(out, a)
		}
	}
	return out
}

func normEmail(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

// placementOf: o lugar gravado na inscrição ("topo", "artigo", "blog", "material", "outro", "crm" ou "").
func placementOf(source string, s Signup) string {
	if source == SourceTagged {
		return PlacementTagged
	}
	return s.Placement
}

func accessToken() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return ""
	}
	return hex.EncodeToString(b)
}

// Subscribe grava a inscrição: cria o inscrito (ou atualiza nome e WhatsApp de quem já está na lista, e devolve à
// lista quem tinha saído e se inscreveu de novo) e a linha da inscrição. Deps.OnSubscribe roda na mesma transação
// (automação de boas-vindas e HubSpot, como outbox): ou entra tudo, ou nada.
func (mod *Module) Subscribe(in SignupInput) (Saved, error) {
	email := normEmail(in.Email)
	if email == "" {
		return Saved{}, errors.New("inscrição sem e-mail")
	}
	at := in.At
	if at.IsZero() {
		at = time.Now()
	}
	name, phone := text.Trunc(strings.TrimSpace(in.Name), 160), text.Trunc(strings.TrimSpace(in.Phone), 40)
	sig := ParseSource(in.Source)
	offered := false
	if sig.IsMaterial() {
		var err error
		if offered, err = mod.deps.Offered(sig.Material); err != nil {
			return Saved{}, err
		}
	}
	tx, err := mod.db.Begin()
	if err != nil {
		return Saved{}, err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`INSERT IGNORE INTO NewsletterSubscriber (id, email, name, phone, status, subscribedAt, lastSignupAt, createdAt, updatedAt)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, dbx.NewID("ns"), email, name, phone, StatusActive, at, at, at, at)
	if err != nil {
		return Saved{}, err
	}
	created, _ := res.RowsAffected()
	var id, status string
	if err := tx.QueryRow(`SELECT id, status FROM NewsletterSubscriber WHERE email = ? FOR UPDATE`, email).Scan(&id, &status); err != nil {
		return Saved{}, err
	}
	if created == 0 {
		// Já estava na lista: o nome e o WhatsApp mais recentes valem (vazio não apaga). Quem tinha saído e se
		// inscreveu de novo pediu para voltar.
		if _, err := tx.Exec(`UPDATE NewsletterSubscriber SET name = IF(? <> '', ?, name), phone = IF(? <> '', ?, phone),
			status = ?, unsubscribedAt = NULL, lastSignupAt = GREATEST(lastSignupAt, ?), updatedAt = ? WHERE id = ?`,
			name, name, phone, phone, StatusActive, at, at, id); err != nil {
			return Saved{}, err
		}
	}
	saved := Saved{SubscriberID: id, SignupID: dbx.NewID("nsu"), New: created > 0 || status == StatusUnsubscribed, Signup: sig}
	if offered {
		saved.AccessToken = accessToken()
	}
	if _, err := tx.Exec(`INSERT INTO NewsletterSignup (id, subscriberId, source, placement, material, attribution, answers, eventId, accessToken, createdAt)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, saved.SignupID, id, text.Trunc(in.Source, 200), placementOf(in.Source, sig),
		text.Trunc(sig.Material, 191), dbx.JSONOrNull(in.Attribution), answersOrNull(in.Answers), text.Trunc(in.EventID, 64), dbx.NullStr(saved.AccessToken), at); err != nil {
		return Saved{}, err
	}
	if err := mod.deps.OnSubscribe(tx, in, saved); err != nil {
		return Saved{}, err
	}
	return saved, tx.Commit()
}

// Granted diz se o comprovante (Saved.AccessToken) é de uma inscrição que pediu este material.
func (mod *Module) Granted(token, material string) (bool, error) {
	token, material = strings.TrimSpace(token), strings.TrimSpace(material)
	if len(token) < 32 || material == "" {
		return false, nil
	}
	var n int
	err := mod.db.QueryRow(`SELECT COUNT(*) FROM NewsletterSignup WHERE accessToken = ? AND material = ?`, token, material).Scan(&n)
	return n > 0, err
}

// ImportLegacy copia para a lista as inscrições que ainda estão só no CRM (Deps.Legacy): as que entraram como Lead
// antes de 30/11 e os leads com a etiqueta Newsletter. Idempotente (cada lead entra uma vez, pelo id): roda na
// subida da API, antes de listar e antes de sincronizar. Não muda a situação de quem já está na lista (quem saiu
// continua fora) e não toca no lead.
func (mod *Module) ImportLegacy() (int, error) {
	list, err := mod.deps.Legacy()
	if err != nil || len(list) == 0 {
		return 0, err
	}
	have := map[string]bool{}
	rows, err := mod.db.Query(`SELECT legacyLeadId FROM NewsletterSignup WHERE legacyLeadId IS NOT NULL`)
	if err != nil {
		return 0, err
	}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		have[id] = true
	}
	rows.Close()
	sort.SliceStable(list, func(i, j int) bool { return list[i].At.Before(list[j].At) })
	n := 0
	for _, l := range list {
		if l.LeadID == "" || have[l.LeadID] || normEmail(l.Email) == "" {
			continue
		}
		if err := mod.importOne(l); err != nil {
			return n, err
		}
		have[l.LeadID] = true
		n++
	}
	return n, nil
}

func (mod *Module) importOne(l LegacySignup) error {
	email := normEmail(l.Email)
	at := l.At
	if at.IsZero() {
		at = time.Now()
	}
	tx, err := mod.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`INSERT IGNORE INTO NewsletterSubscriber (id, email, name, phone, status, subscribedAt, lastSignupAt, createdAt, updatedAt)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, dbx.NewID("ns"), email, text.Trunc(strings.TrimSpace(l.Name), 160),
		text.Trunc(strings.TrimSpace(l.Phone), 40), StatusActive, at, at, time.Now(), time.Now()); err != nil {
		return err
	}
	var id string
	if err := tx.QueryRow(`SELECT id FROM NewsletterSubscriber WHERE email = ?`, email).Scan(&id); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE NewsletterSubscriber SET subscribedAt = LEAST(subscribedAt, ?), lastSignupAt = GREATEST(lastSignupAt, ?) WHERE id = ?`, at, at, id); err != nil {
		return err
	}
	sig := ParseSource(l.Source)
	if _, err := tx.Exec(`INSERT IGNORE INTO NewsletterSignup (id, subscriberId, source, placement, material, attribution, legacyLeadId, createdAt)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, dbx.NewID("nsu"), id, text.Trunc(l.Source, 200), placementOf(l.Source, sig),
		text.Trunc(sig.Material, 191), dbx.JSONOrNull(l.Attribution), l.LeadID, at); err != nil {
		return err
	}
	return tx.Commit()
}

// ImportLegacyOnBoot: a cópia na subida da API. Melhor esforço, como antes de cada leitura: erro fica no log.
func (mod *Module) ImportLegacyOnBoot() { mod.importLegacyQuietly() }

// importLegacyQuietly: melhor esforço antes de ler a lista. Sem o CRM (ou com erro) a lista sai como está.
func (mod *Module) importLegacyQuietly() {
	if n, err := mod.ImportLegacy(); err != nil {
		log.Printf("⚠️ newsletter (cópia das inscrições do CRM): %v", err)
	} else if n > 0 {
		log.Printf("✅ newsletter: %d inscrições antigas do CRM copiadas para a lista", n)
	}
}

// ---- leitura ----

// SignupDTO é uma inscrição na lista.
type SignupDTO struct {
	ID          string            `json:"id"`
	Source      string            `json:"source"`
	Placement   string            `json:"placement"`
	Material    string            `json:"material,omitempty"`
	Attribution map[string]string `json:"attribution,omitempty"`
	// Answers: respostas das perguntas novas do formulário.
	Answers []Answer `json:"answers,omitempty"`
	// LeadID: a inscrição veio de um lead do CRM (cópia de antes da lista própria).
	LeadID    string    `json:"leadId,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}

// SubscriberDTO é uma pessoa da lista, com as inscrições dela (a mais recente primeiro).
type SubscriberDTO struct {
	ID             string      `json:"id"`
	Name           string      `json:"name"`
	Email          string      `json:"email"`
	Phone          string      `json:"phone,omitempty"`
	Status         string      `json:"status"`
	SubscribedAt   time.Time   `json:"subscribedAt"`
	LastSignupAt   time.Time   `json:"lastSignupAt"`
	UnsubscribedAt *time.Time  `json:"unsubscribedAt,omitempty"`
	Signups        []SignupDTO `json:"signups"`
}

// decodeAttribution lê o JSON gravado (só os valores de texto).
func decodeAttribution(raw sql.NullString) map[string]string {
	if !raw.Valid || raw.String == "" {
		return nil
	}
	var m map[string]any
	if json.Unmarshal([]byte(raw.String), &m) != nil {
		return nil
	}
	out := map[string]string{}
	for k, v := range m {
		if s, ok := v.(string); ok && s != "" {
			out[k] = s
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// parseDT lê DATETIME vindo como texto (DSN sem parseTime) ou RFC3339 (DSN com parseTime=true), sempre em UTC.
func parseDT(raw sql.NullString) time.Time {
	if !raw.Valid || raw.String == "" {
		return time.Time{}
	}
	for _, layout := range []string{"2006-01-02 15:04:05.999999", "2006-01-02 15:04:05", time.RFC3339Nano} {
		if t, err := time.ParseInLocation(layout, raw.String, time.UTC); err == nil {
			return t.UTC()
		}
	}
	return time.Time{}
}

// List devolve a lista inteira, a inscrição mais recente primeiro.
func (mod *Module) List() ([]SubscriberDTO, error) {
	rows, err := mod.db.Query(`SELECT id, name, email, phone, status, subscribedAt, lastSignupAt, unsubscribedAt
		FROM NewsletterSubscriber ORDER BY lastSignupAt DESC, id`)
	if err != nil {
		return nil, err
	}
	out := []SubscriberDTO{}
	index := map[string]int{}
	for rows.Next() {
		var s SubscriberDTO
		var subscribedAt, lastSignupAt, unsub sql.NullString
		if err := rows.Scan(&s.ID, &s.Name, &s.Email, &s.Phone, &s.Status, &subscribedAt, &lastSignupAt, &unsub); err != nil {
			rows.Close()
			return nil, err
		}
		s.SubscribedAt = parseDT(subscribedAt)
		s.LastSignupAt = parseDT(lastSignupAt)
		if t := parseDT(unsub); !t.IsZero() {
			s.UnsubscribedAt = &t
		}
		s.Signups = []SignupDTO{}
		index[s.ID] = len(out)
		out = append(out, s)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	srows, err := mod.db.Query(`SELECT id, subscriberId, source, placement, material, attribution, answers, COALESCE(legacyLeadId, ''), createdAt
		FROM NewsletterSignup ORDER BY createdAt DESC, id`)
	if err != nil {
		return nil, err
	}
	defer srows.Close()
	for srows.Next() {
		var g SignupDTO
		var sub string
		var attr, ans, createdAt sql.NullString
		if err := srows.Scan(&g.ID, &sub, &g.Source, &g.Placement, &g.Material, &attr, &ans, &g.LeadID, &createdAt); err != nil {
			return nil, err
		}
		g.CreatedAt = parseDT(createdAt)
		g.Attribution, g.Answers = decodeAttribution(attr), decodeAnswers(ans)
		if i, ok := index[sub]; ok {
			out[i].Signups = append(out[i].Signups, g)
		}
	}
	return out, srows.Err()
}

// Subscribers: quem está ativo na lista, para o Resend e o HubSpot. A origem é a do pedido de material mais
// recente (entra também no segmento de materiais) ou, sem material, a da inscrição mais recente.
func (mod *Module) Subscribers() ([]Subscriber, error) {
	mod.importLegacyQuietly()
	list, err := mod.List()
	if err != nil {
		return nil, err
	}
	out := []Subscriber{}
	for _, s := range list {
		if s.Status != StatusActive {
			continue
		}
		sub := Subscriber{Name: s.Name, Email: s.Email, Phone: s.Phone, At: s.SubscribedAt}
		for _, g := range s.Signups { // mais recente primeiro
			if sub.Source == "" {
				sub.Source, sub.Attribution = g.Source, g.Attribution
			}
			if ParseSource(g.Source).IsMaterial() {
				sub.Source, sub.Attribution = g.Source, g.Attribution
				break
			}
		}
		out = append(out, sub)
	}
	return out, nil
}

// factKeys: o que o Analytics recebe da atribuição de cada inscrição (sem nome, e-mail nem ids de cookie).
var factKeys = map[string]bool{
	"utm_source": true, "utm_medium": true, "utm_campaign": true, "utm_content": true, "utm_term": true,
	"first_utm_source": true, "first_utm_medium": true, "first_utm_campaign": true, "first_utm_content": true, "first_utm_term": true,
	"first_click": true, "first_referrer": true, "referrer": true, "landing_page": true, "page_url": true, "device": true,
	"gclid": true, "fbclid": true, "gbraid": true, "wbraid": true,
}

// SignupFact é uma inscrição sem dado pessoal, para o Analytics (GET /api/analytics/signups, no main).
type SignupFact struct {
	Source      string            `json:"source"`
	Placement   string            `json:"placement"`
	Material    string            `json:"material,omitempty"`
	Attribution map[string]string `json:"attribution,omitempty"`
	CreatedAt   time.Time         `json:"createdAt"`
}

// Facts devolve as inscrições do site (sem as etiquetas do CRM) com createdAt em [from, to). Zerados = sem limite.
func (mod *Module) Facts(from, to time.Time) ([]SignupFact, error) {
	q := `SELECT source, placement, material, attribution, createdAt FROM NewsletterSignup WHERE source LIKE 'blog-newsletter%'`
	var args []any
	if !from.IsZero() {
		q += ` AND createdAt >= ?`
		args = append(args, from.UTC())
	}
	if !to.IsZero() {
		q += ` AND createdAt < ?`
		args = append(args, to.UTC())
	}
	rows, err := mod.db.Query(q+` ORDER BY createdAt`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SignupFact{}
	for rows.Next() {
		var f SignupFact
		var attr, createdAt sql.NullString
		if err := rows.Scan(&f.Source, &f.Placement, &f.Material, &attr, &createdAt); err != nil {
			return nil, err
		}
		f.CreatedAt = parseDT(createdAt)
		for k, v := range decodeAttribution(attr) {
			if factKeys[k] {
				if f.Attribution == nil {
					f.Attribution = map[string]string{}
				}
				f.Attribution[k] = v
			}
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

// RegisterList liga a leitura da lista e o descadastro público (LGPD). Fica de fora de Register porque não depende
// de EMAIL_AUTOMATIONS: a tela Newsletter mostra os inscritos e o opt-out funciona mesmo com as edições desligadas.
func (mod *Module) RegisterList(mux *http.ServeMux) {
	mux.HandleFunc("/api/email/newsletter/subscribers", mod.deps.Wrap(mod.handleSubscribers))
	mux.HandleFunc("/api/public/newsletter/unsubscribe", mod.handlePublicUnsubscribe)
}

func (mod *Module) handleSubscribers(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	list, err := mod.List()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"subscribers": list})
}

// UnsubscribeByToken marca o inscrito dono do token como UNSUBSCRIBED (idempotente). Devolve false se o token não existir.
func (mod *Module) UnsubscribeByToken(token string, now time.Time) (bool, error) {
	token = strings.TrimSpace(token)
	if len(token) < 20 || len(token) > 64 {
		return false, nil
	}
	var subID string
	err := mod.db.QueryRow(`SELECT subscriberId FROM NewsletterSignup WHERE accessToken = ? LIMIT 1`, token).Scan(&subID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	_, err = mod.db.Exec(`UPDATE NewsletterSubscriber SET status = ?, unsubscribedAt = COALESCE(unsubscribedAt, ?), updatedAt = ? WHERE id = ?`,
		StatusUnsubscribed, now, now, subID)
	return err == nil, err
}

// GET/POST /api/public/newsletter/unsubscribe?token=... (LGPD: revogação de consentimento via token do inscrito).
func (mod *Module) handlePublicUnsubscribe(w http.ResponseWriter, r *http.Request) {
	var token string
	switch r.Method {
	case http.MethodGet:
		token = strings.TrimSpace(r.URL.Query().Get("token"))
	case http.MethodPost:
		var body struct {
			Token string `json:"token"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
		_ = json.NewDecoder(r.Body).Decode(&body)
		token = strings.TrimSpace(body.Token)
		if token == "" {
			token = strings.TrimSpace(r.URL.Query().Get("token"))
		}
	default:
		httpx.MethodNotAllowed(w)
		return
	}
	ok, err := mod.UnsubscribeByToken(token, time.Now())
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if !ok {
		httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "link de descadastro inválido ou expirado"})
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodGet && strings.Contains(r.Header.Get("Accept"), "text/html") {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Descadastro confirmado — Kalidash</title><body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem"><h1>Descadastro confirmado</h1><p>Seu e-mail foi removido da lista da newsletter da Kalidash.</p></body>`))
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "status": StatusUnsubscribed})
}

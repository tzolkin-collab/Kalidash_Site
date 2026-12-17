package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/period"
)

// Sessões do site (01/12), no modelo do rastreamento do Natal (Ofertas/natal-2026/api/admin_sessoes.go): cada visita
// ao site vira uma linha com as páginas vistas (e o tempo em cada uma), os eventos (CTAs, formulários, rolagem), a
// origem (UTMs, clique de anúncio, site que mandou) e até onde a pessoa chegou no funil. É o que a aba Sessões do
// Analytics lê: sessões por canal e campanha, a ficha de cada visita, quem está no site agora e os leads parciais
// (quem começou um formulário e não enviou).
//
// Diferenças do Natal:
//   - a sessão é do navegador, não do aparelho: o site gera o id (sessionStorage, novo depois de 30 minutos parado) e o
//     do visitante (localStorage). Nenhum IP é gravado;
//   - formulário só registra até onde a pessoa foi (nome do formulário e da etapa), nunca o que ela digitou;
//   - nada daqui vai à Meta nem ao Google (as conversões continuam em tracking.go).
//
// O site manda os eventos em lotes por /api/track (rota do Next, mesma origem), que repassa para POST /api/public/track
// com o user-agent do navegador em X-Client-User-Agent, como faz com os leads.

const (
	trackBodyLimit    = 16 << 10 // 16 KB por lote
	trackRatePerMin   = 120      // lotes por minuto por IP (o site manda no máximo um a cada poucos segundos)
	trackMaxBatch     = 40       // eventos por lote
	sessionMaxPages   = 100
	sessionMaxEvents  = 200
	sessionMaxPageSec = 1800 // tempo numa página para de contar em 30 minutos (aba esquecida aberta)
	sessionLiveWindow = 5 * time.Minute
	sessionsMaxList   = 3000
)

// Passos do funil da visita, em ordem. Um evento só faz o passo avançar.
var sessionSteps = []string{"visita", "cta", "formulario", "enviou"}

func sessionStepIdx(s string) int {
	for i, p := range sessionSteps {
		if p == s {
			return i
		}
	}
	return 0
}

// Eventos aceitos do site e o passo do funil que cada um marca ("" = não muda o passo).
var trackEvents = map[string]string{
	"page_view":   "visita",
	"cta_click":   "cta",
	"scroll":      "",
	"form_start":  "formulario",
	"form_step":   "formulario",
	"form_error":  "",
	"form_submit": "formulario",
	"lead":        "enviou",
	"signup":      "enviou",
	"ping":        "", // presença: só estende a visita e o tempo na página, não vira evento
}

// Campos aceitos em data. Nenhum guarda o que a pessoa digitou: form e step são nomes fixos do código do site, field
// é o nome do campo com erro, label e href são do botão clicado.
var trackDataKeys = map[string]bool{
	"form": true, "step": true, "field": true, "label": true, "href": true, "placement": true,
	"depth": true, "source": true, "event_id": true,
}

var trackIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

type trackInput struct {
	SessionID string `json:"sid"`
	VisitorID string `json:"vid"`
	// NewVisitor: o id do visitante acabou de ser criado neste navegador (primeira visita).
	NewVisitor bool `json:"new,omitempty"`
	// Now: relógio do navegador no envio (ms). Só serve para converter o "t" de cada evento para o relógio do servidor.
	Now    int64        `json:"now"`
	Events []trackEvent `json:"events"`
}

type trackEvent struct {
	Name string `json:"name"`
	// T: quando aconteceu, no relógio do navegador (ms).
	T int64 `json:"t"`
	// URL: caminho e busca da página (as UTMs e os ids de clique saem daqui; o resto da busca não é gravado).
	URL      string         `json:"url"`
	Title    string         `json:"title,omitempty"`
	Referrer string         `json:"referrer,omitempty"`
	Data     map[string]any `json:"data,omitempty"`
}

type sessionPage struct {
	Path  string `json:"path"`
	Title string `json:"title,omitempty"`
	At    string `json:"at"`
	Secs  int    `json:"secs"`
}

type sessionEvent struct {
	Name string            `json:"name"`
	At   string            `json:"at"`
	Path string            `json:"path,omitempty"`
	Data map[string]string `json:"data,omitempty"`
}

type siteSession struct {
	ID          string            `json:"id"`
	VisitorID   string            `json:"visitorId"`
	NewVisitor  bool              `json:"newVisitor"`
	StartedAt   time.Time         `json:"startedAt"`
	LastSeenAt  time.Time         `json:"lastSeenAt"`
	Device      string            `json:"device"`
	Browser     string            `json:"browser"`
	LandingPath string            `json:"landingPath"`
	Referrer    string            `json:"referrer"`
	Origin      map[string]string `json:"origin"`
	Pages       []sessionPage     `json:"pages"`
	Events      []sessionEvent    `json:"events"`
	Step        string            `json:"step"`
	FormName    string            `json:"formName"`
	FormStep    string            `json:"formStep"`
	Converted   string            `json:"converted"`
	LeadEventID string            `json:"leadEventId"`
}

func ensureSiteSessionSchema() {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS SiteSession (
			id VARCHAR(64) PRIMARY KEY,
			visitorId VARCHAR(64) NOT NULL DEFAULT '',
			newVisitor TINYINT(1) NOT NULL DEFAULT 0,
			startedAt DATETIME(3) NOT NULL,
			lastSeenAt DATETIME(3) NOT NULL,
			device VARCHAR(16) NOT NULL DEFAULT '',
			browser VARCHAR(32) NOT NULL DEFAULT '',
			landingPath VARCHAR(300) NOT NULL DEFAULT '',
			referrer VARCHAR(300) NOT NULL DEFAULT '',
			origin TEXT NULL,
			pages MEDIUMTEXT NULL,
			events MEDIUMTEXT NULL,
			pageCount INT NOT NULL DEFAULT 0,
			step VARCHAR(16) NOT NULL DEFAULT 'visita',
			formName VARCHAR(80) NOT NULL DEFAULT '',
			formStep VARCHAR(80) NOT NULL DEFAULT '',
			converted VARCHAR(16) NOT NULL DEFAULT '',
			leadEventId VARCHAR(64) NOT NULL DEFAULT '',
			INDEX idx_sitesession_started (startedAt),
			INDEX idx_sitesession_seen (lastSeenAt),
			INDEX idx_sitesession_visitor (visitorId)
		)`)
	if err != nil {
		log.Println("⚠️ SiteSession:", err)
		return
	}
	if err := migrate.AddIndexes(db, migrate.Index{Table: "SiteSession", Name: "idx_sitesession_visitor_started", Cols: "visitorId, startedAt"}); err != nil {
		log.Println("⚠️ SiteSession índice:", err)
	}
}

func registerSiteSessionRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/public/track", handlePublicTrack)                    // pública: limites próprios
	mux.HandleFunc("/api/analytics/sessions", enableCORS(handleSiteSessions)) // lista (analytics:read)
	mux.HandleFunc("/api/analytics/sessions/", enableCORS(handleSiteSession)) // ficha (analytics:read)
}

// ---- leitura do user-agent (aproximada: separa celular de computador e os apps que abrem links por dentro) ----

var botUA = regexp.MustCompile(`(?i)bot|crawl|spider|slurp|headless|lighthouse|pingdom|preview|facebookexternalhit|whatsapp/|curl|wget|python-|go-http`)

func isBotUA(ua string) bool { return ua == "" || botUA.MatchString(ua) }

func deviceOf(ua string) string {
	l := strings.ToLower(ua)
	switch {
	case strings.Contains(l, "ipad") || strings.Contains(l, "tablet"):
		return "tablet"
	case strings.Contains(l, "mobi") || strings.Contains(l, "android") || strings.Contains(l, "iphone"):
		return "celular"
	}
	return "computador"
}

func browserOf(ua string) string {
	switch {
	case strings.Contains(ua, "Instagram"):
		return "Instagram (app)"
	case strings.Contains(ua, "FBAN") || strings.Contains(ua, "FBAV") || strings.Contains(ua, "FB_IAB"):
		return "Facebook (app)"
	case strings.Contains(ua, "LinkedInApp"):
		return "LinkedIn (app)"
	case strings.Contains(ua, "SamsungBrowser"):
		return "Samsung Internet"
	case strings.Contains(ua, "Edg/"):
		return "Edge"
	case strings.Contains(ua, "OPR/") || strings.Contains(ua, "Opera"):
		return "Opera"
	case strings.Contains(ua, "Firefox") || strings.Contains(ua, "FxiOS"):
		return "Firefox"
	case strings.Contains(ua, "Chrome") || strings.Contains(ua, "CriOS"):
		return "Chrome"
	case strings.Contains(ua, "Safari"):
		return "Safari"
	}
	return "Outro"
}

// ---- origem da visita ----

// originKeys: o que sai da busca da página de entrada. Os ids de clique viram "1" (só importa se houve clique de
// anúncio; o id em si já vai no lead, quando há).
var originUTMKeys = []string{"utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"}
var originClickKeys = []string{"gclid", "gbraid", "wbraid", "fbclid"}

func originOfURL(u *url.URL) map[string]string {
	q := u.Query()
	out := map[string]string{}
	for _, k := range originUTMKeys {
		if v := normalizeUTM(clean(q.Get(k), 200)); v != "" {
			out[k] = v
		}
	}
	for _, k := range originClickKeys {
		if strings.TrimSpace(q.Get(k)) != "" {
			out[k] = "1"
		}
	}
	return out
}

func hasCampaign(o map[string]string) bool {
	for _, k := range append(originUTMKeys[:2:2], originClickKeys...) {
		if o[k] != "" {
			return true
		}
	}
	return false
}

// cleanReferrer: só esquema, host e caminho do site que mandou (a busca pode ter dados de quem clicou).
func cleanReferrer(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return ""
	}
	return clean(u.Scheme+"://"+u.Host+u.Path, 300)
}

// ---- aplicar um lote numa sessão (sem banco: testado em site_sessions_test.go) ----

// eventTime põe o "t" do navegador no relógio do servidor (pela diferença entre o "now" do lote e a hora da chegada)
// e não deixa sair de [chegada - 10 min, chegada].
func eventTime(t, clientNow int64, arrived time.Time) time.Time {
	if t <= 0 || clientNow <= 0 {
		return arrived
	}
	at := arrived.Add(-time.Duration(clientNow-t) * time.Millisecond)
	if at.After(arrived) {
		return arrived
	}
	if at.Before(arrived.Add(-10 * time.Minute)) {
		return arrived.Add(-10 * time.Minute)
	}
	return at
}

func cleanTrackData(in map[string]any) map[string]string {
	if len(in) == 0 {
		return nil
	}
	out := map[string]string{}
	for k, v := range in {
		if !trackDataKeys[k] {
			continue
		}
		if s := clean(strOf(v), 160); s != "" {
			out[k] = s
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func isoMs(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

// touchPage conta o tempo na página atual até "at" (só se a pessoa ainda está nela).
func (s *siteSession) touchPage(path string, at time.Time) {
	n := len(s.Pages)
	if n == 0 || (path != "" && s.Pages[n-1].Path != path) {
		return
	}
	if ini, err := time.Parse(time.RFC3339Nano, s.Pages[n-1].At); err == nil {
		secs := int(at.Sub(ini).Seconds())
		s.Pages[n-1].Secs = min(sessionMaxPageSec, max(s.Pages[n-1].Secs, secs))
	}
}

// apply junta os eventos do lote à sessão. Devolve false se nada mudou.
func (s *siteSession) apply(in trackInput, arrived time.Time) bool {
	changed := false
	for _, ev := range in.Events {
		step, ok := trackEvents[ev.Name]
		if !ok {
			continue
		}
		at := eventTime(ev.T, in.Now, arrived)
		path := ""
		var u *url.URL
		if ev.URL != "" {
			if parsed, err := url.Parse(ev.URL); err == nil {
				u = parsed
				path = clean(parsed.Path, 200)
			}
		}
		if at.After(s.LastSeenAt) {
			s.LastSeenAt = at
		}
		changed = true
		if ev.Name == "page_view" {
			s.touchPage("", at) // trocou de página: fecha o tempo da anterior
		} else {
			s.touchPage(path, at)
		}
		if ev.Name == "ping" {
			continue
		}

		if ev.Name == "page_view" && path != "" {
			if s.LandingPath == "" {
				s.LandingPath = path
			}
			if ref := cleanReferrer(ev.Referrer); ref != "" && s.Referrer == "" {
				s.Referrer = ref
			}
			// A origem é a da primeira página com campanha (como no Natal): a visita que começou sem UTM e passou por
			// um link com UTM fica com a campanha.
			if u != nil {
				if o := originOfURL(u); hasCampaign(o) && !hasCampaign(s.Origin) {
					s.Origin = o
				}
			}
			if n := len(s.Pages); (n == 0 || s.Pages[n-1].Path != path) && n < sessionMaxPages {
				title := clean(ev.Title, 120)
				title = strings.TrimSpace(strings.TrimSuffix(strings.TrimSuffix(title, "| Kalidash"), "— Kalidash"))
				s.Pages = append(s.Pages, sessionPage{Path: path, Title: title, At: isoMs(at)})
			}
		}

		data := cleanTrackData(ev.Data)
		if len(s.Events) < sessionMaxEvents && ev.Name != "page_view" {
			s.Events = append(s.Events, sessionEvent{Name: ev.Name, At: isoMs(at), Path: path, Data: data})
		}
		switch ev.Name {
		case "form_start", "form_step":
			if f := data["form"]; f != "" {
				if f != s.FormName {
					s.FormStep = ""
				}
				s.FormName = clean(f, 80)
			}
			if st := data["step"]; st != "" {
				s.FormStep = clean(st, 80)
			}
		case "lead", "signup":
			s.Converted = ev.Name
			if f := data["form"]; f != "" {
				s.FormName = clean(f, 80)
			}
			if id := data["event_id"]; id != "" {
				s.LeadEventID = clean(id, 64)
			}
		}
		if step != "" && sessionStepIdx(step) > sessionStepIdx(s.Step) {
			s.Step = step
		}
	}
	return changed
}

// ---- POST /api/public/track ----

func handlePublicTrack(w http.ResponseWriter, r *http.Request) {
	if origin := r.Header.Get("Origin"); origin != "" && !originAllowed(origin, configuredOrigins()) {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "origem não permitida"})
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
		return
	}
	if !allowRateLimit("track:"+clientIP(r), trackRatePerMin, time.Now()) {
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "muitos eventos"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, trackBodyLimit)
	var in trackInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	if !trackIDRe.MatchString(in.SessionID) || (in.VisitorID != "" && !trackIDRe.MatchString(in.VisitorID)) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "sessão inválida"})
		return
	}
	if len(in.Events) > trackMaxBatch {
		in.Events = in.Events[:trackMaxBatch]
	}
	ua := r.Header.Get("X-Client-User-Agent")
	if ua == "" {
		ua = r.Header.Get("User-Agent")
	}
	if isBotUA(ua) || len(in.Events) == 0 {
		w.WriteHeader(http.StatusNoContent) // robô, pré-visualização de link ou lote vazio: nada a gravar
		return
	}
	if db == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if err := recordTrack(in, ua, time.Now().UTC()); err != nil {
		log.Println("⚠️ sessão do site:", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não gravei agora"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// recordTrack cria a sessão na primeira chamada e junta o lote, com a linha travada (dois lotes da mesma aba não se
// atropelam). A sessão só nasce com uma página vista: presença e eventos soltos de uma sessão desconhecida são
// descartados (aba aberta antes do deploy, ou sessão que o site já trocou).
func recordTrack(in trackInput, ua string, now time.Time) error {
	for attempt := 0; attempt < 2; attempt++ {
		retry, err := recordTrackOnce(in, ua, now)
		if !retry {
			return err
		}
	}
	return nil
}

func recordTrackOnce(in trackInput, ua string, now time.Time) (bool, error) {
	tx, err := db.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()

	s, err := loadSession(tx, in.SessionID, true)
	if errors.Is(err, sql.ErrNoRows) {
		hasView := false
		for _, ev := range in.Events {
			hasView = hasView || ev.Name == "page_view"
		}
		if !hasView {
			return false, nil
		}
		start := now
		for _, ev := range in.Events {
			if at := eventTime(ev.T, in.Now, now); at.Before(start) {
				start = at
			}
		}
		s = &siteSession{
			ID: in.SessionID, VisitorID: in.VisitorID, NewVisitor: in.NewVisitor,
			StartedAt: start, LastSeenAt: start, Device: deviceOf(ua), Browser: browserOf(ua),
			Origin: map[string]string{}, Step: "visita",
		}
		if !s.apply(in, now) {
			return false, nil
		}
		if err := insertSession(tx, s); err != nil {
			if isDuplicateKey(err) {
				// Outro lote criou a sessão ao mesmo tempo: refaz a transação já encontrando a linha existente
				// para não perder eventos (ex.: form_start/lead) que chegaram no segundo lote.
				return true, nil
			}
			return false, err
		}
		return false, tx.Commit()
	}
	if err != nil {
		return false, err
	}
	if in.VisitorID != "" && s.VisitorID != "" && in.VisitorID != s.VisitorID {
		return false, nil // id de sessão de outro visitante: não mistura
	}
	if !s.apply(in, now) {
		return false, nil
	}
	if err := updateSession(tx, s); err != nil {
		return false, err
	}
	return false, tx.Commit()
}

const selSession = `SELECT id, visitorId, newVisitor, startedAt, lastSeenAt, device, browser, landingPath, referrer,
	origin, pages, events, step, formName, formStep, converted, leadEventId FROM SiteSession`

type rowScanner interface{ Scan(dest ...any) error }

func scanSession(row rowScanner, withDetail bool) (*siteSession, error) {
	var s siteSession
	var origin, pages, events, started, seen sql.NullString
	if err := row.Scan(&s.ID, &s.VisitorID, &s.NewVisitor, &started, &seen, &s.Device, &s.Browser,
		&s.LandingPath, &s.Referrer, &origin, &pages, &events, &s.Step, &s.FormName, &s.FormStep, &s.Converted, &s.LeadEventID); err != nil {
		return nil, err
	}
	// datas como texto: vale com e sem parseTime no DSN (crm_common.go, parseDT)
	s.StartedAt, s.LastSeenAt = parseDT(started.String).UTC(), parseDT(seen.String).UTC()
	s.Origin = map[string]string{}
	if origin.Valid {
		_ = json.Unmarshal([]byte(origin.String), &s.Origin)
	}
	if pages.Valid {
		_ = json.Unmarshal([]byte(pages.String), &s.Pages)
	}
	if events.Valid && withDetail {
		_ = json.Unmarshal([]byte(events.String), &s.Events)
	} else if events.Valid {
		// na lista só os eventos que contam (CTAs, formulários e conversão), sem a rolagem
		var all []sessionEvent
		_ = json.Unmarshal([]byte(events.String), &all)
		for _, e := range all {
			if e.Name != "scroll" {
				s.Events = append(s.Events, e)
			}
		}
	}
	return &s, nil
}

func loadSession(tx *sql.Tx, id string, lock bool) (*siteSession, error) {
	q := selSession + ` WHERE id = ?`
	if lock {
		q += ` FOR UPDATE`
	}
	return scanSession(tx.QueryRow(q, id), true)
}

func sessionJSON(s *siteSession) (origin, pages, events string) {
	o, _ := json.Marshal(s.Origin)
	p, _ := json.Marshal(s.Pages)
	e, _ := json.Marshal(s.Events)
	return string(o), string(p), string(e)
}

func insertSession(tx *sql.Tx, s *siteSession) error {
	o, p, e := sessionJSON(s)
	_, err := tx.Exec(`INSERT INTO SiteSession (id, visitorId, newVisitor, startedAt, lastSeenAt, device, browser, landingPath,
		referrer, origin, pages, events, pageCount, step, formName, formStep, converted, leadEventId)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		s.ID, s.VisitorID, s.NewVisitor, s.StartedAt, s.LastSeenAt, s.Device, s.Browser, clean(s.LandingPath, 300),
		s.Referrer, o, p, e, len(s.Pages), s.Step, s.FormName, s.FormStep, s.Converted, s.LeadEventID)
	return err
}

func updateSession(tx *sql.Tx, s *siteSession) error {
	o, p, e := sessionJSON(s)
	_, err := tx.Exec(`UPDATE SiteSession SET lastSeenAt = ?, landingPath = ?, referrer = ?, origin = ?, pages = ?, events = ?,
		pageCount = ?, step = ?, formName = ?, formStep = ?, converted = ?, leadEventId = ? WHERE id = ?`,
		s.LastSeenAt, clean(s.LandingPath, 300), s.Referrer, o, p, e, len(s.Pages), s.Step, s.FormName, s.FormStep,
		s.Converted, s.LeadEventID, s.ID)
	return err
}

// ---- leitura (Analytics > Sessões e Tempo real) ----

// sessionSummary: a sessão como a lista mostra. A ficha (sessionDetail) tem também todos os eventos e as outras
// visitas do mesmo navegador.
type sessionSummary struct {
	*siteSession
	DurationSecs int  `json:"durationSecs"`
	Live         bool `json:"live"`
}

func summarize(s *siteSession, now time.Time) sessionSummary {
	return sessionSummary{
		siteSession:  s,
		DurationSecs: max(0, int(s.LastSeenAt.Sub(s.StartedAt).Seconds())),
		Live:         now.Sub(s.LastSeenAt) < sessionLiveWindow,
	}
}

// GET /api/analytics/sessions?from=2026-11-01&to=2026-11-30 — sessões que começaram no período, da mais nova para a
// mais antiga (até 3000; truncated diz se passou). ?live=1: só quem mexeu no site nos últimos 5 minutos.
// Canal, campanha, funil e leads parciais são contados no admin, com a mesma regra de canal dos leads.
func handleSiteSessions(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	now := time.Now().UTC()
	var rows *sql.Rows
	var err error
	if r.URL.Query().Get("live") == "1" {
		rows, err = db.Query(selSession+` WHERE lastSeenAt >= ? ORDER BY lastSeenAt DESC LIMIT ?`, now.Add(-sessionLiveWindow), sessionsMaxList+1)
	} else {
		from, to, perr := period.Parse(r.URL.Query(), now, period.Opts{DefaultDays: defaultStatDays, MaxDays: 366})
		if perr != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": perr.Error()})
			return
		}
		rows, err = db.Query(selSession+` WHERE startedAt >= ? AND startedAt < ? ORDER BY startedAt DESC LIMIT ?`, from, to, sessionsMaxList+1)
	}
	if err != nil {
		log.Printf("❌ sessões do site: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler as sessões"})
		return
	}
	defer rows.Close()
	out := []sessionSummary{}
	truncated := false
	for rows.Next() {
		s, err := scanSession(rows, false)
		if err != nil {
			log.Printf("❌ sessões do site: %v", err)
			continue
		}
		if len(out) == sessionsMaxList {
			truncated = true
			break
		}
		out = append(out, summarize(s, now))
	}
	if err := rows.Err(); err != nil {
		log.Printf("❌ sessões do site: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler as sessões"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": out, "truncated": truncated, "now": isoMs(now)})
}

// GET /api/analytics/sessions/{id} — a ficha: páginas com o tempo em cada uma, todos os eventos e as outras visitas
// do mesmo navegador (até 20).
func handleSiteSession(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/analytics/sessions/")
	if !trackIDRe.MatchString(id) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "sessão não encontrada"})
		return
	}
	now := time.Now().UTC()
	s, err := scanSession(db.QueryRow(selSession+` WHERE id = ?`, id), true)
	if errors.Is(err, sql.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "sessão não encontrada"})
		return
	}
	if err != nil {
		log.Printf("❌ ficha da sessão: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler a sessão"})
		return
	}
	type visit struct {
		ID        string    `json:"id"`
		StartedAt time.Time `json:"startedAt"`
		Pages     int       `json:"pageCount"`
		Step      string    `json:"step"`
		Converted string    `json:"converted"`
	}
	visits := []visit{}
	if s.VisitorID != "" {
		rows, err := db.Query(`SELECT id, startedAt, pageCount, step, converted FROM SiteSession WHERE visitorId = ? AND id <> ?
			ORDER BY startedAt DESC LIMIT 20`, s.VisitorID, s.ID)
		if err == nil {
			for rows.Next() {
				var v visit
				var started sql.NullString
				if rows.Scan(&v.ID, &started, &v.Pages, &v.Step, &v.Converted) == nil {
					v.StartedAt = parseDT(started.String).UTC()
					visits = append(visits, v)
				}
			}
			rows.Close()
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"session": summarize(s, now), "otherVisits": visits})
}

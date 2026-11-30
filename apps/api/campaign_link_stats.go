package main

import (
	"errors"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// Cliques e leads dos links de divulgação por período, para o Orgânico > Geral comparar o período com o anterior.
//
// A tabela CampaignLink só tem o total de cliques. Cada clique contado também soma em CampaignLinkClickDay (um registro
// por link e dia, no horário de Brasília); os cliques de antes dessa tabela existir ficam só no total, e a resposta
// diz desde quando há contagem por dia (clicksSince). Leads contam pela data de criação (dia no Brasil), com as UTMs
// do último toque.
//
//   GET /api/blog/links/stats?from=AAAA-MM-DD&to=AAAA-MM-DD   (blog:read; to entra; sem datas: ?days=7|14|28)
//   → { days, from, to, prevFrom, clicksSince, current: {linkId: {clicks, leads}}, previous: {...}, daily: [...] }
//     from..to é o período (to incluído, até hoje); prevFrom..from é o anterior, do mesmo tamanho. daily traz um dia
//     por posição, de prevFrom até to (2 × days), com os cliques e leads dos links ativos.

const campaignLinkClickDaySchema = `
CREATE TABLE IF NOT EXISTS CampaignLinkClickDay (
	linkId VARCHAR(64) NOT NULL,
	day DATE NOT NULL,
	clicks INT NOT NULL DEFAULT 0,
	PRIMARY KEY (linkId, day),
	INDEX idx_clickday_day (day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func ensureCampaignLinkStatsSchema() {
	if _, err := db.Exec(campaignLinkClickDaySchema); err != nil {
		log.Fatal("❌ Erro ao criar tabela CampaignLinkClickDay:", err)
	}
}

// brt: o dia do clique é o dia no Brasil, não o do servidor.
var brt = time.FixedZone("BRT", -3*60*60)

func brDay(t time.Time) time.Time {
	y, m, d := t.In(brt).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, brt)
}

type linkCount struct {
	Clicks int `json:"clicks"`
	Leads  int `json:"leads"`
}

type dayCount struct {
	Day    string `json:"day"`
	Clicks int    `json:"clicks"`
	Leads  int    `json:"leads"`
}

// clickDay e leadDay: linhas por dia que o banco devolve (dia = "2006-01-02", horário de Brasília).
type clickDay struct {
	LinkID string
	Day    string
	N      int
}

type leadDay struct {
	Key utmKey
	Day string
	N   int
}

type linkStats struct {
	Days        int                  `json:"days"`
	From        string               `json:"from"`
	To          string               `json:"to"`
	PrevFrom    string               `json:"prevFrom"`
	ClicksSince string               `json:"clicksSince,omitempty"` // primeiro dia com contagem diária; vazio = nenhum clique ainda
	Current     map[string]linkCount `json:"current"`
	Previous    map[string]linkCount `json:"previous"`
	Daily       []dayCount           `json:"daily"`
}

var statDays = map[int]bool{7: true, 14: true, 28: true}

// maxStatDays: maior período que o calendário aceita (o anterior tem o mesmo tamanho).
const maxStatDays = 92

// parseStatsPeriod lê o período do pedido: from e to (dias no Brasil, to entra) ou, sem eles, os últimos `days` dias
// (7, 14 ou 28; outro valor vira 28). Devolve o início e o fim exclusivo, à meia-noite de Brasília. Um fim depois de
// hoje vira hoje.
func parseStatsPeriod(q url.Values, now time.Time) (time.Time, time.Time, error) {
	today := brDay(now).AddDate(0, 0, 1)
	f, t := q.Get("from"), q.Get("to")
	if f == "" && t == "" {
		days, _ := strconv.Atoi(q.Get("days"))
		if !statDays[days] {
			days = 28
		}
		return today.AddDate(0, 0, -days), today, nil
	}
	from, err1 := time.ParseInLocation(dateLayout, f, brt)
	to, err2 := time.ParseInLocation(dateLayout, t, brt)
	if err1 != nil || err2 != nil {
		return time.Time{}, time.Time{}, errors.New("datas inválidas: use from e to no formato AAAA-MM-DD")
	}
	to = to.AddDate(0, 0, 1)
	if to.After(today) {
		to = today
	}
	if !from.Before(to) {
		return time.Time{}, time.Time{}, errors.New("o início do período tem de ser antes do fim (e não depois de hoje)")
	}
	if to.Sub(from) > maxStatDays*24*time.Hour {
		return time.Time{}, time.Time{}, errors.New("período longo demais: até 92 dias")
	}
	return from, to, nil
}

// buildLinkStats: os últimos `days` dias, hoje incluído.
func buildLinkStats(days int, now time.Time) (linkStats, error) {
	to := brDay(now).AddDate(0, 0, 1) // fim exclusivo: amanhã à meia-noite, hoje entra
	return buildLinkStatsRange(to.AddDate(0, 0, -days), to)
}

// buildLinkStatsRange: o período [from, to) e o anterior, do mesmo tamanho.
func buildLinkStatsRange(from, to time.Time) (linkStats, error) {
	days := int(to.Sub(from).Hours()/24 + 0.5)
	prev := from.AddDate(0, 0, -days)
	fromS := from.Format(dateLayout)
	st := linkStats{Days: days, From: fromS, To: to.AddDate(0, 0, -1).Format(dateLayout), PrevFrom: prev.Format(dateLayout),
		Current: map[string]linkCount{}, Previous: map[string]linkCount{}}

	links, err := campaignLinks.List()
	if err != nil {
		return st, err
	}
	clicks, err := campaignLinks.ClickDays(prev, to)
	if err != nil {
		return st, err
	}
	leads, err := campaignLinks.LeadDays(prev, to)
	if err != nil {
		leads = nil // sem a tabela Lead: só os cliques
	}

	byKey := map[utmKey][]string{} // UTMs → links ativos com elas (normalmente um)
	active := map[string]bool{}
	for _, l := range links {
		byKey[l.key()] = append(byKey[l.key()], l.ID)
		active[l.ID] = true
	}
	daily := map[string]*dayCount{}
	for d := prev; d.Before(to); d = d.AddDate(0, 0, 1) {
		k := d.Format(dateLayout)
		dc := &dayCount{Day: k}
		daily[k] = dc
		st.Daily = append(st.Daily, dayCount{}) // reservado; preenchido abaixo na ordem
	}
	add := func(id, day string, c linkCount) {
		bucket := st.Previous
		if day >= fromS {
			bucket = st.Current
		}
		cur := bucket[id]
		cur.Clicks += c.Clicks
		cur.Leads += c.Leads
		bucket[id] = cur
		if dc := daily[day]; dc != nil {
			dc.Clicks += c.Clicks
			dc.Leads += c.Leads
		}
	}
	for _, c := range clicks {
		if active[c.LinkID] {
			add(c.LinkID, c.Day, linkCount{Clicks: c.N})
		}
	}
	for _, l := range leads {
		if ids := byKey[l.Key]; len(ids) > 0 {
			add(ids[0], l.Day, linkCount{Leads: l.N}) // mesmas UTMs: o lead conta uma vez, no primeiro link
		}
	}
	i := 0
	for d := prev; d.Before(to); d = d.AddDate(0, 0, 1) {
		st.Daily[i] = *daily[d.Format(dateLayout)]
		i++
	}
	if since, ok, err := campaignLinks.FirstClickDay(); err == nil && ok {
		st.ClicksSince = since.Format(dateLayout)
	}
	return st, nil
}

func handleCampaignLinkStats(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	from, to, err := parseStatsPeriod(r.URL.Query(), time.Now())
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	st, err := buildLinkStatsRange(from, to)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

// ---- MySQL ----

func (sqlLinkStore) CountClickDay(id string, at time.Time) error {
	_, err := db.Exec(`INSERT INTO CampaignLinkClickDay (linkId, day, clicks) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE clicks = clicks + 1`, id, brDay(at).Format(dateLayout))
	return err
}

func (sqlLinkStore) ClickDays(from, to time.Time) ([]clickDay, error) {
	rows, err := db.Query(`SELECT linkId, DATE_FORMAT(day, '%Y-%m-%d'), clicks FROM CampaignLinkClickDay WHERE day >= ? AND day < ?`, from.Format(dateLayout), to.Format(dateLayout))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []clickDay{}
	for rows.Next() {
		var c clickDay
		if err := rows.Scan(&c.LinkID, &c.Day, &c.N); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (sqlLinkStore) FirstClickDay() (time.Time, bool, error) {
	var day *string
	if err := db.QueryRow(`SELECT DATE_FORMAT(MIN(day), '%Y-%m-%d') FROM CampaignLinkClickDay`).Scan(&day); err != nil || day == nil {
		return time.Time{}, false, err
	}
	t, err := time.ParseInLocation(dateLayout, *day, brt)
	return t, err == nil, err
}

// LeadDays: leads criados em [from, to) com UTMs de campanha, por UTMs do último toque e dia no Brasil. createdAt é
// gravado em UTC. Arquivados ficam fora.
func (sqlLinkStore) LeadDays(from, to time.Time) ([]leadDay, error) {
	rows, err := db.Query(`SELECT
		COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.attribution.utm_source')), ''),
		COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.attribution.utm_medium')), ''),
		COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.attribution.utm_campaign')), ''),
		COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.attribution.utm_content')), ''),
		DATE_FORMAT(CONVERT_TZ(createdAt, '+00:00', '-03:00'), '%Y-%m-%d'),
		COUNT(*)
		FROM Lead WHERE archivedAt IS NULL AND JSON_EXTRACT(customData, '$.attribution.utm_campaign') IS NOT NULL AND createdAt >= ? AND createdAt < ?
		GROUP BY 1, 2, 3, 4, 5`, from.UTC(), to.UTC())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []leadDay{}
	for rows.Next() {
		var l leadDay
		if err := rows.Scan(&l.Key.source, &l.Key.medium, &l.Key.campaign, &l.Key.content, &l.Day, &l.N); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

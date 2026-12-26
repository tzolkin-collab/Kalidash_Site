package main

import (
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"kalidash-logs/internal/platform/period"
)

// Cliques e leads dos links de divulgação por período, para o Orgânico > Geral comparar o período com o anterior.
//
// A tabela CampaignLink só tem o total de cliques. Cada clique contado também soma em CampaignLinkClickDay (um registro
// por link e dia, no horário de Brasília); os cliques de antes dessa tabela existir ficam só no total, e a resposta
// diz desde quando há contagem por dia (clicksSince). Leads e inscrições contam pela data de criação (dia no Brasil),
// com a regra única de campaign_link_leads.go (a mesma da lista).
//
//   GET /api/blog/links/stats?from=AAAA-MM-DD&to=AAAA-MM-DD   (blog:read; to entra; sem datas: os últimos 28 dias)
//   → { days, from, to, prevFrom, clicksSince, current: {linkId: {clicks, leads, signups}}, previous: {...}, daily: [...] }
//     from..to é o período (to incluído, até hoje); prevFrom..from é o anterior, do mesmo tamanho. daily traz um dia
//     por posição, de prevFrom até to (2 × days), com os cliques e leads dos links orgânicos (e os cliques dos arquivados).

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

// brt: o dia do clique é o dia no Brasil, não o do servidor (internal/platform/period, a regra de dia da API toda).
var brt = period.BRT

func brDay(t time.Time) time.Time { return period.Day(t) }

// linkCount: Leads é diagnóstico e contato; Signups, inscrição na newsletter e pedido de material.
type linkCount struct {
	Clicks  int `json:"clicks"`
	Leads   int `json:"leads"`
	Signups int `json:"signups"`
}

type dayCount struct {
	Day string `json:"day"`
	linkCount
}

// clickDay: cliques de um link num dia que o banco devolve (dia = "2006-01-02", horário de Brasília).
type clickDay struct {
	LinkID string
	Day    string
	N      int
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

// maxStatDays: maior período que o calendário aceita (o anterior tem o mesmo tamanho).
const maxStatDays = 92

// defaultStatDays: o período sem datas no pedido.
const defaultStatDays = 28

// parseStatsPeriod lê o período do pedido: from e to (dias no Brasil, to entra) ou, sem eles, os últimos 28 dias.
// Devolve o início e o fim exclusivo, à meia-noite de Brasília. Um fim depois de hoje vira hoje. É a regra de
// internal/platform/period, também usada pelo Instagram, pelo investimento e pelos anúncios.
func parseStatsPeriod(q url.Values, now time.Time) (time.Time, time.Time, error) {
	return period.Parse(q, now, period.Opts{DefaultDays: defaultStatDays, MaxDays: maxStatDays})
}

// paidLinkMediums: utm_medium de anúncio (a mesma lista de isPaidLink em organicCompare.ts, no admin).
var paidLinkMediums = map[string]bool{"cpc": true, "ppc": true, "paid": true, "paid_social": true, "paidsocial": true, "cpm": true, "display": true, "sponsored": true}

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
	leads, err := campaignLinks.LeadRows(prev, to)
	if err != nil {
		log.Printf("⚠️ links/stats (leads): %v", err)
		leads = nil // sem a tabela Lead: só os cliques
	}

	owners := linkOwners(links) // UTMs → o link que leva os leads delas (atribuição exclusiva)
	active, paid := map[string]bool{}, map[string]bool{}
	for _, l := range links {
		active[l.ID] = true
		paid[l.ID] = paidLinkMediums[strings.ToLower(strings.TrimSpace(l.UTMMedium))]
	}
	daily := make([]dayCount, 0, 2*days)
	index := map[string]int{}
	for d := prev; d.Before(to); d = d.AddDate(0, 0, 1) {
		index[d.Format(dateLayout)] = len(daily)
		daily = append(daily, dayCount{Day: d.Format(dateLayout)})
	}
	add := func(id, day string, c linkCount) {
		bucket := st.Previous
		if day >= fromS {
			bucket = st.Current
		}
		bucket[id] = bucket[id].plus(c)
		// A série é a do Orgânico: link de anúncio tem os números dele, mas não entra no gráfico (nem nos cartões).
		if i, ok := index[day]; ok && !paid[id] {
			daily[i].linkCount = daily[i].plus(c)
		}
	}
	for _, c := range clicks {
		if active[c.LinkID] {
			add(c.LinkID, c.Day, linkCount{Clicks: c.N})
		} else if i, ok := index[c.Day]; ok {
			// Link arquivado não volta nos cards ativos, mas seus cliques históricos não somem da série diária.
			daily[i].linkCount = daily[i].plus(linkCount{Clicks: c.N})
		}
	}
	for _, r := range leads {
		if id, ok := owners[r.Key]; ok {
			add(id, r.Day, r.count())
		}
	}
	st.Daily = daily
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

package main

import (
	"log"
	"net/http"
	"strconv"
	"time"

	"kalidash-logs/internal/platform/period"
)

// Analytics (página Analytics do admin). Só leitura: nenhuma tabela nova e nada gravado. Os números de canais,
// campanhas e receita são calculados no admin a partir dos leads e oportunidades; aqui fica o que só a API vê.
// Todas as rotas /api/analytics/* pedem analytics:read (auth_scopes.go).
//
//   GET /api/analytics/tracking-health?days=30   entregas para a Meta (CAPI) e o GA4 (Measurement Protocol) por
//                                                 evento e status, a partir de TrackingEvent
//   GET /api/analytics/signups?from=&to=         inscrições na newsletter e pedidos de material, sem dado pessoal

type healthCount struct {
	Name   string `json:"name"`
	Layer  string `json:"layer"` // meta | ga4
	Status string `json:"status"`
	Count  int    `json:"count"`
}

type healthError struct {
	Name   string    `json:"name"`
	Source string    `json:"source"`
	Error  string    `json:"error"`
	At     *FlexTime `json:"at,omitempty"`
}

type healthReport struct {
	Days       int             `json:"days"`
	Configured map[string]bool `json:"configured"` // camadas com credencial na API (meta, ga4)
	Offline    bool            `json:"offline"`    // conversões offline ligadas (OFFLINE_CONVERSIONS)
	Counts     []healthCount   `json:"counts"`
	Errors     []healthError   `json:"errors"`
	// Origins: eventos por API que gravou (TrackingEvent.origin; vazio = antes de 05/12). Mais de uma origem no período
	// = outra API (local, teste) gravando no mesmo banco. Ausente se a leitura falhar: não derruba o resto.
	Origins []healthOrigin `json:"origins,omitempty"`
}

type healthOrigin struct {
	Origin string `json:"origin"`
	Count  int    `json:"count"`
}

// trackingOriginsQuery: eventos por origem desde `since`. Trocável nos testes.
var trackingOriginsQuery = func(since time.Time) ([]healthOrigin, error) {
	rows, err := db.Query(`SELECT origin, COUNT(*) FROM TrackingEvent WHERE createdAt >= ? GROUP BY origin ORDER BY COUNT(*) DESC`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []healthOrigin{}
	for rows.Next() {
		var o healthOrigin
		if err := rows.Scan(&o.Origin, &o.Count); err != nil {
			return out, err
		}
		out = append(out, o)
	}
	return out, rows.Err()
}

// trackingHealthQuery: SELECTs em TrackingEvent desde `since`. Trocável nos testes.
var trackingHealthQuery = func(since time.Time) ([]healthCount, []healthError, error) {
	rows, err := db.Query(`SELECT name, metaStatus, ga4Status, COUNT(*) FROM TrackingEvent WHERE createdAt >= ? GROUP BY name, metaStatus, ga4Status`, since)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	merged := map[[3]string]int{}
	for rows.Next() {
		var name, meta, ga4 string
		var n int
		if err := rows.Scan(&name, &meta, &ga4, &n); err != nil {
			return nil, nil, err
		}
		merged[[3]string{name, "meta", meta}] += n
		merged[[3]string{name, "ga4", ga4}] += n
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	counts := make([]healthCount, 0, len(merged))
	for k, n := range merged {
		counts = append(counts, healthCount{Name: k[0], Layer: k[1], Status: k[2], Count: n})
	}

	erows, err := db.Query(`SELECT name, source, lastError, updatedAt FROM TrackingEvent WHERE createdAt >= ? AND lastError IS NOT NULL AND lastError <> '' ORDER BY updatedAt DESC LIMIT 5`, since)
	if err != nil {
		return counts, nil, err
	}
	defer erows.Close()
	errs := []healthError{}
	for erows.Next() {
		var e healthError
		var at string
		if err := erows.Scan(&e.Name, &e.Source, &e.Error, &at); err != nil {
			return counts, errs, err
		}
		e.At = flexFrom(at)
		errs = append(errs, e)
	}
	return counts, errs, erows.Err()
}

func registerAnalyticsRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/analytics/tracking-health", enableCORS(handleTrackingHealth))
	mux.HandleFunc("/api/analytics/signups", enableCORS(handleAnalyticsSignups))
}

// handleAnalyticsSignups: inscrições na newsletter e pedidos de material do período, sem nome nem e-mail (a origem do
// formulário e a atribuição), para o Analytics contar por artigo e por campanha. Desde 30/11 a inscrição não é lead:
// vem da lista da newsletter (internal/newsletter), que também tem as antigas, copiadas do CRM.
//
//	GET /api/analytics/signups?from=2026-11-01&to=2026-11-30
func handleAnalyticsSignups(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	from, to, err := period.Parse(r.URL.Query(), time.Now(), period.Opts{DefaultDays: defaultStatDays, MaxDays: 732})
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	facts, err := newsletterModule().Facts(from, to)
	if err != nil {
		log.Printf("❌ analytics (inscrições): %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler as inscrições"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"from": from.Format(dateLayout), "to": to.AddDate(0, 0, -1).Format(dateLayout), "signups": facts})
}

func handleTrackingHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	days, _ := strconv.Atoi(r.URL.Query().Get("days"))
	if days <= 0 || days > 365 {
		days = 30
	}
	cfg := loadTrackingConfig()
	since := time.Now().AddDate(0, 0, -days)
	counts, errs, err := trackingHealthQuery(since)
	if err != nil {
		log.Println("❌ analytics (tracking-health):", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler os envios de conversão"})
		return
	}
	if counts == nil {
		counts = []healthCount{}
	}
	if errs == nil {
		errs = []healthError{}
	}
	origins, oerr := trackingOriginsQuery(since)
	if oerr != nil {
		log.Println("⚠️ analytics (tracking-health, origens):", oerr)
		origins = nil
	}
	writeJSON(w, http.StatusOK, healthReport{Days: days, Configured: cfg.serverSide(), Offline: offlineConversionsOn(cfg), Counts: counts, Errors: errs, Origins: origins})
}

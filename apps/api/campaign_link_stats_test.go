package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"
)

func TestLinkStatsPeriods(t *testing.T) {
	s := useMemLinks(t)
	a := CampaignLink{UTMSource: "instagram", UTMMedium: "social", UTMCampaign: "guia", UTMContent: "bio"}
	b := CampaignLink{UTMSource: "linkedin", UTMMedium: "social", UTMCampaign: "guia", UTMContent: "post"}
	if err := s.Create(&a); err != nil {
		t.Fatal(err)
	}
	if err := s.Create(&b); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 30, 15, 0, 0, 0, brt)
	day := func(n int) time.Time { return now.AddDate(0, 0, -n) }
	_ = s.CountClickDay(a.ID, day(0)) // hoje entra no período
	_ = s.CountClickDay(a.ID, day(6))
	_ = s.CountClickDay(a.ID, day(7)) // 7 dias atrás já é o período anterior
	_ = s.CountClickDay(b.ID, day(13))
	_ = s.CountClickDay(b.ID, day(14)) // fora dos dois
	s.dated = []datedLead{{a.key(), day(1), "site"}, {a.key(), day(2), "blog-newsletter-topo"}, {b.key(), day(10), "site"}, {b.key(), day(30), "site"}}

	to := brDay(now).AddDate(0, 0, 1)
	st, err := buildLinkStatsRange(to.AddDate(0, 0, -7), to)
	if err != nil {
		t.Fatal(err)
	}
	if st.From != "2026-11-24" || st.To != "2026-11-30" || st.PrevFrom != "2026-11-17" {
		t.Fatalf("datas: %+v", st)
	}
	if got := st.Current[a.ID]; got != (linkCount{Clicks: 2, Leads: 1, Signups: 1}) {
		t.Fatalf("atual de a: %+v", got)
	}
	if _, ok := st.Current[b.ID]; ok {
		t.Fatalf("b não teve nada no período: %+v", st.Current)
	}
	if got := st.Previous[a.ID]; got != (linkCount{Clicks: 1}) {
		t.Fatalf("anterior de a: %+v", got)
	}
	if got := st.Previous[b.ID]; got != (linkCount{Clicks: 1, Leads: 1}) {
		t.Fatalf("anterior de b: %+v", got)
	}
	if len(st.Daily) != 14 || st.Daily[0].Day != "2026-11-17" || st.Daily[13] != (dayCount{"2026-11-30", linkCount{Clicks: 1}}) ||
		st.Daily[12] != (dayCount{"2026-11-29", linkCount{Leads: 1}}) || st.Daily[11] != (dayCount{"2026-11-28", linkCount{Signups: 1}}) {
		t.Fatalf("série diária: %+v", st.Daily)
	}
	if st.ClicksSince != "2026-11-16" {
		t.Fatalf("clicksSince = %q", st.ClicksSince)
	}
}

func TestLinkStatsRoute(t *testing.T) {
	useMemLinks(t)
	mux := http.NewServeMux()
	registerCampaignLinkRoutes(mux)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/blog/links/stats", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var st linkStats
	if err := json.Unmarshal(rec.Body.Bytes(), &st); err != nil {
		t.Fatal(err)
	}
	if st.Days != 28 || st.Current == nil || st.Previous == nil || st.ClicksSince != "" {
		t.Fatalf("sem datas: os últimos 28 dias, sem cliques: %+v", st)
	}
}

func TestParseStatsPeriod(t *testing.T) {
	now := time.Date(2026, 11, 30, 15, 0, 0, 0, brt)
	q := func(s string) url.Values { v, _ := url.ParseQuery(s); return v }
	from, to, err := parseStatsPeriod(q("from=2026-11-01&to=2026-11-15"), now)
	if err != nil || from.Format(dateLayout) != "2026-11-01" || to.Format(dateLayout) != "2026-11-16" {
		t.Fatalf("intervalo: %v %v %v", from, to, err)
	}
	if _, to, _ := parseStatsPeriod(q("from=2026-11-20&to=2026-12-31"), now); to.Format(dateLayout) != "2026-12-01" {
		t.Fatalf("fim depois de hoje vira hoje: %v", to)
	}
	for _, bad := range []string{"from=2026-11-20&to=2026-11-10", "from=x&to=2026-11-10", "from=2026-01-01&to=2026-11-10", "from=2026-12-05&to=2026-12-09"} {
		if _, _, err := parseStatsPeriod(q(bad), now); err == nil {
			t.Fatalf("%s devia falhar", bad)
		}
	}
	if from, to, _ := parseStatsPeriod(q(""), now); to.Sub(from) != defaultStatDays*24*time.Hour {
		t.Fatalf("sem datas: %v %v", from, to)
	}
}

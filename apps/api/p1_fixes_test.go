package main

import (
	"testing"
	"time"

	"kalidash-logs/internal/platform/period"
	"kalidash-logs/internal/siteforms"
)

func TestP1ClarityNextWaitMidnightWindow(t *testing.T) {
	at := func(s string) time.Time {
		v, err := time.ParseInLocation("2006-01-02 15:04", s, period.BRT)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	if got := clarityNextWait(at("2026-12-16 00:05")); got != 7*time.Minute {
		t.Fatalf("dentro de 00:00–00:10 deve dormir até 00:12 (7m), obteve %v", got)
	}
	if got := clarityNextWait(at("2026-12-16 00:15")); got != time.Hour {
		t.Fatalf("fora da janela deve dormir 1h, obteve %v", got)
	}
}

func TestP1KeepSystemCustomDataClonesAndProtectsNewKeys(t *testing.T) {
	cur := map[string]any{
		"formAnswers":  []string{"resp1"},
		"materialSlug": "guia-ia",
		"submissions":  2,
		"attribution":  map[string]any{"utm_source": "ig"},
	}
	next := map[string]any{
		"cargo":        "CTO",
		"formAnswers":  "tentativa-de-sobrescrever",
		"materialSlug": "hack",
	}
	got := keepSystemCustomData(next, cur)
	if next["formAnswers"] != "tentativa-de-sobrescrever" {
		t.Fatal("keepSystemCustomData não deve mutar o mapa original do chamador")
	}
	if got["cargo"] != "CTO" {
		t.Fatalf("campo do usuário perdido: %v", got)
	}
	if got["materialSlug"] != "guia-ia" || got["submissions"] != 2 {
		t.Fatalf("chaves de sistema não preservadas: %v", got)
	}
}

func TestP1ValidateRequiredCustomAnswers(t *testing.T) {
	fields := []siteforms.Field{
		{Key: "name", Label: "Nome", Required: true, Custom: false},
		{Key: "q_empresa", Label: "Qual sua empresa?", Short: "Empresa", Required: true, Custom: true, Error: "Informe sua empresa."},
		{Key: "q_opcional", Label: "Observação", Required: false, Custom: true},
		{Key: "q_oculta", Label: "Campo oculto", Required: true, Hidden: true, Custom: true},
	}
	if msg := validateRequiredCustomAnswers(fields, nil); msg != "Informe sua empresa." {
		t.Fatalf("esperava recusa de campo custom obrigatório, obteve %q", msg)
	}
	if msg := validateRequiredCustomAnswers(fields, []leadAnswer{{Key: "q_empresa", Label: "Empresa", Value: "Kalidash"}}); msg != "" {
		t.Fatalf("preenchido por key deveria passar, obteve %q", msg)
	}
	if msg := validateRequiredCustomAnswers(fields, []leadAnswer{{Label: "Empresa", Value: "Kalidash"}}); msg != "" {
		t.Fatalf("preenchido por short label deveria passar, obteve %q", msg)
	}
}

func TestP1ArchivedLinkClicksStayInDailyChart(t *testing.T) {
	s := useMemLinks(t)
	a := CampaignLink{UTMSource: "instagram", UTMMedium: "social", UTMCampaign: "ativo", UTMContent: "post1"}
	b := CampaignLink{UTMSource: "linkedin", UTMMedium: "social", UTMCampaign: "arquivado", UTMContent: "post2"}
	if err := s.Create(&a); err != nil {
		t.Fatal(err)
	}
	if err := s.Create(&b); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 16, 15, 0, 0, 0, brt)
	_ = s.CountClickDay(a.ID, now)
	_ = s.CountClickDay(b.ID, now)
	if err := s.Archive(b.ID); err != nil {
		t.Fatal(err)
	}
	to := brDay(now).AddDate(0, 0, 1)
	st, err := buildLinkStatsRange(to.AddDate(0, 0, -7), to)
	if err != nil {
		t.Fatal(err)
	}
	lastDay := st.Daily[len(st.Daily)-1]
	if lastDay.Clicks != 2 {
		t.Fatalf("cliques de link arquivado devem continuar na série diária (esperado 2, obteve %d)", lastDay.Clicks)
	}
	if _, ok := st.Current[b.ID]; ok {
		t.Fatalf("link arquivado não deve voltar em Current: %+v", st.Current)
	}
}

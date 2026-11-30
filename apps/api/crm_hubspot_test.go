package main

import (
	"testing"
	"time"
)

func TestLeadHubspotProps(t *testing.T) {
	now := time.Date(2026, 11, 28, 15, 4, 5, 0, time.UTC)
	in := inboundLead{Name: "  Ana Maria Souza ", Phone: "11 99999-0000", Custom: map[string]any{
		"formSource":  "blog-newsletter-material-guia-crm",
		// o tipo que a entrada grava de verdade (cleanAttribution); o teste antigo usava map[string]any e escondia o bug
		"attribution": map[string]string{"utm_source": "instagram", "utm_campaign": "black"},
	}, EmailEvent: "newsletter.inscrito"}
	p := leadHubspotProps(in, "l_1", "Vendas", "Novo", now)
	want := map[string]string{
		"firstname": "Ana", "lastname": "Maria Souza", "phone": "11 99999-0000", "kalidash_lead_id": "l_1",
		"kalidash_funil": "Vendas", "kalidash_etapa": "Novo", "kalidash_origem": "blog-newsletter-material-guia-crm",
		"kalidash_material": "guia-crm", "kalidash_utm_source": "instagram", "kalidash_utm_campaign": "black",
		"kalidash_newsletter_em": "2026-11-28T15:04:05.000Z",
	}
	for k, v := range want {
		if p[k] != v {
			t.Errorf("%s = %q, quero %q", k, p[k], v)
		}
	}
	if _, ok := p["kalidash_lead_em"]; ok {
		t.Error("inscrição na newsletter não deve preencher kalidash_lead_em")
	}
	if _, ok := p["kalidash_utm_medium"]; ok {
		t.Error("valor vazio não deve ir (apagaria o que está no HubSpot)")
	}

	// lido do banco (backfill): JSON vira map[string]any
	fromDB := leadHubspotProps(inboundLead{Name: "Ana", Custom: map[string]any{"attribution": map[string]any{"utm_medium": "social"}}}, "l_3", "", "", now)
	if fromDB["kalidash_utm_medium"] != "social" {
		t.Errorf("atribuição lida do banco: %v", fromDB)
	}

	lead := leadHubspotProps(inboundLead{Name: "Bruno", Project: Project{SourceName: "Site"}}, "l_2", "", "", now)
	if lead["kalidash_lead_em"] == "" || lead["kalidash_origem"] != "Site" || lead["lastname"] != "" {
		t.Errorf("lead do site: %v", lead)
	}
}

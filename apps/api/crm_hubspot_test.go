package main

import (
	"testing"
	"time"

	"kalidash-logs/internal/newsletter"
)

func TestLeadHubspotProps(t *testing.T) {
	now := time.Date(2026, 11, 28, 15, 4, 5, 0, time.UTC)
	in := inboundLead{Name: "  Ana Maria Souza ", Phone: "11 99999-0000", Custom: map[string]any{
		"formSource": "home-diagnostico",
		// o tipo que a entrada grava de verdade (cleanAttribution); o teste antigo usava map[string]any e escondia o bug
		"attribution": map[string]string{"utm_source": "instagram", "utm_campaign": "black"},
	}}
	p := leadHubspotProps(in, "l_1", "Vendas", "Novo", now)
	want := map[string]string{
		"firstname": "Ana", "lastname": "Maria Souza", "phone": "11 99999-0000", "kalidash_lead_id": "l_1",
		"kalidash_funil": "Vendas", "kalidash_etapa": "Novo", "kalidash_origem": "home-diagnostico",
		"kalidash_utm_source": "instagram", "kalidash_utm_campaign": "black", "kalidash_lead_em": "2026-11-28T15:04:05.000Z",
	}
	for k, v := range want {
		if p[k] != v {
			t.Errorf("%s = %q, quero %q", k, p[k], v)
		}
	}
	if _, ok := p["kalidash_newsletter_em"]; ok {
		t.Error("lead não é inscrição: não deve preencher kalidash_newsletter_em")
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

// A inscrição na newsletter vai ao HubSpot pela lista: sem funil, etapa nem id de lead.
func TestSubscriberHubspotProps(t *testing.T) {
	at := time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC)
	p := subscriberHubspotProps(newsletter.Subscriber{Name: "Ana Maria Souza", Email: "ana@x.com", Source: "blog-newsletter-material-guia-crm",
		Attribution: map[string]string{"utm_source": "instagram", "utm_campaign": "black"}, At: at})
	want := map[string]string{
		"firstname": "Ana", "lastname": "Maria Souza", "kalidash_origem": "blog-newsletter-material-guia-crm", "kalidash_material": "guia-crm",
		"kalidash_utm_source": "instagram", "kalidash_utm_campaign": "black", "kalidash_newsletter_em": "2026-11-30T10:00:00.000Z",
	}
	for k, v := range want {
		if p[k] != v {
			t.Errorf("%s = %q, quero %q", k, p[k], v)
		}
	}
	for _, k := range []string{"kalidash_lead_id", "kalidash_funil", "kalidash_etapa", "kalidash_lead_em", "phone", "kalidash_utm_medium"} {
		if _, ok := p[k]; ok {
			t.Errorf("%s não deveria ir: %v", k, p)
		}
	}
	if subscriberHubspotProps(newsletter.Subscriber{Name: "Bia", Source: "blog-newsletter-topo", At: at})["kalidash_material"] != "" {
		t.Error("inscrição sem material não preenche kalidash_material")
	}
}

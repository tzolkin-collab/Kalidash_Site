package main

import "testing"

// A inscrição na newsletter não é lead desde 30/11: os leads que ainda vieram dela (antes da lista própria) ficam fora
// do backfill do HubSpot e da contagem de leads dos links, que leem a lista (crm_newsletter.go).
func TestLeadDeInscricaoAntiga(t *testing.T) {
	cases := []struct {
		form, sourceName string
		want             bool
	}{
		{"blog-newsletter-topo", "Site — blog-newsletter-topo", true},
		{"blog-newsletter-material-guia-crm", "", true},
		{"", "Site — blog-newsletter-artigo", true}, // lead antigo, sem customData.formSource
		{"home-diagnostico", "Site — home-diagnostico", false},
		{"", "Indicação", false},
		{"blog-newsletterx", "", false},
	}
	for _, c := range cases {
		if got := isSignupLead(c.form, c.sourceName); got != c.want {
			t.Errorf("isSignupLead(%q, %q) = %v, quero %v", c.form, c.sourceName, got, c.want)
		}
	}
}

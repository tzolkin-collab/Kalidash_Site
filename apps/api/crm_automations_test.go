package main

import (
	"testing"

	"kalidash-logs/internal/newsletter"
)

func TestEventoDaCapturaPelaOrigem(t *testing.T) {
	if got := emailEventFor(newsletter.ParseSource(newsletter.Source)); got != "newsletter.inscrito" {
		t.Errorf("newsletter: %s", got)
	}
	if got := emailEventFor(newsletter.ParseSource("home-diagnostico")); got != "lead.criado" {
		t.Errorf("formulário: %s", got)
	}
}

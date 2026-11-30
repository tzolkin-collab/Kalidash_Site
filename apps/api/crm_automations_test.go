package main

import "testing"

func TestEventoDaCapturaPelaOrigem(t *testing.T) {
	if got := emailEventForSource(newsletterSource); got != "newsletter.inscrito" {
		t.Errorf("newsletter: %s", got)
	}
	if got := emailEventForSource("home-diagnostico"); got != "lead.criado" {
		t.Errorf("formulário: %s", got)
	}
}

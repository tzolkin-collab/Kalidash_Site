package main

import "testing"

func TestParseNotifyDetail(t *testing.T) {
	cases := []struct {
		in      string
		target  string
		message string
	}{
		{"Responsável pela pipeline", "Responsável pela pipeline", ""},
		{"dono|Entrar em contato com {{lead.nome}}", "dono", "Entrar em contato com {{lead.nome}}"},
		{"  equipe | Novo negócio de {{valor}}  ", "equipe", "Novo negócio de {{valor}}"},
		{"", "", ""},
	}
	for _, c := range cases {
		gotTarget, gotMsg := parseNotifyDetail(c.in)
		if gotTarget != c.target || gotMsg != c.message {
			t.Errorf("%q → (%q, %q), queria (%q, %q)", c.in, gotTarget, gotMsg, c.target, c.message)
		}
	}
}

package ratelimit

import (
	"testing"
	"time"
)

func TestAllowJanelaDeslizante(t *testing.T) {
	w := New(time.Minute)
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	for i := 0; i < 3; i++ {
		if !w.Allow("a", 3, now.Add(time.Duration(i)*time.Second)) {
			t.Fatalf("uso %d deveria passar", i+1)
		}
	}
	if w.Allow("a", 3, now.Add(10*time.Second)) {
		t.Fatal("4º uso no mesmo minuto deveria barrar")
	}
	if !w.Allow("b", 3, now) {
		t.Fatal("outra chave tem a própria conta")
	}
	if !w.Allow("a", 3, now.Add(61*time.Second)) {
		t.Fatal("depois da janela o 1º uso saiu e abre espaço")
	}
}

// O e-mail de teste é "10 por hora": com a janela de 1 hora o 11º no fim da hora barra (antes, por minuto, passava).
func TestJanelaDeUmaHora(t *testing.T) {
	w := New(time.Hour)
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	for i := 0; i < 10; i++ {
		w.Allow("emailtest:ana", 10, now.Add(time.Duration(i)*5*time.Minute))
	}
	if w.Allow("emailtest:ana", 10, now.Add(55*time.Minute)) {
		t.Fatal("11º teste na mesma hora deveria barrar")
	}
}

func TestFullEAddContamSoFalhas(t *testing.T) {
	w := New(time.Minute)
	now := time.Now()
	for i := 0; i < 2; i++ {
		if w.Full("", 2, now) {
			t.Fatal("ainda não encheu")
		}
		w.Add("", now)
	}
	if !w.Full("", 2, now) {
		t.Fatal("duas falhas enchem a janela de 2")
	}
	w.Reset()
	if w.Full("", 2, now) {
		t.Fatal("Reset esvazia")
	}
}

package main

import (
	"testing"
	"time"
)

func TestIsOpportunityStale(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)

	if isOpportunityStale(now.Add(-48*time.Hour), now, 0) {
		t.Error("alertDays 0 não deve disparar")
	}
	if isOpportunityStale(now.Add(-47*time.Hour), now, 2) {
		t.Error("47h não deve disparar para alerta de 2 dias")
	}
	if !isOpportunityStale(now.Add(-48*time.Hour), now, 2) {
		t.Error("48h exatas deve disparar para alerta de 2 dias")
	}
	if !isOpportunityStale(now.Add(-120*time.Hour), now, 3) {
		t.Error("5 dias deve disparar para alerta de 3 dias")
	}
}

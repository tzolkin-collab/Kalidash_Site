package main

import (
	"testing"
	"time"
)

// O catálogo que a tela de Automações consome (automations_catalog.go). A regra de ouro: só sai daqui o que o
// servidor executa de verdade — foi a falta disso que encheu a tela de gatilhos e ações que nunca rodaram.

func TestCatalogEventsSoTrazOsGatilhosDoServidorEComNome(t *testing.T) {
	got := catalogEvents()
	if len(got) != len(serverEvents) {
		t.Fatalf("o catálogo tem de espelhar serverEvents: %d itens para %d gatilhos", len(got), len(serverEvents))
	}
	for _, e := range got {
		if !serverEvents[e.ID] {
			t.Errorf("gatilho %q não roda no servidor e não pode aparecer na tela", e.ID)
		}
		if e.Label == "" {
			t.Errorf("gatilho %q saiu sem nome", e.ID)
		}
		if e.Label == e.ID {
			t.Errorf("gatilho %q está sem rótulo em pt-BR (caiu no id cru)", e.ID)
		}
	}
	// Ordem estável: a tela não pode trocar a ordem do seletor a cada carregamento.
	for i := 1; i < len(got); i++ {
		if got[i-1].ID > got[i].ID {
			t.Fatalf("catálogo fora de ordem em %d: %q depois de %q", i, got[i].ID, got[i-1].ID)
		}
	}
}

func TestCatalogActionsLevaNomeEEscopo(t *testing.T) {
	got := catalogActions()
	if len(got) != len(serverActions) {
		t.Fatalf("o catálogo tem de espelhar serverActions: %d itens para %d ações", len(got), len(serverActions))
	}
	var viuOpportunityOnly bool
	for _, a := range got {
		if serverActions[a.ID] == "" {
			t.Errorf("ação %q não existe no servidor", a.ID)
		}
		if a.Label != serverActions[a.ID] {
			t.Errorf("ação %q: nome na tela (%q) diferente do servidor (%q)", a.ID, a.Label, serverActions[a.ID])
		}
		if a.OpportunityOnly != opportunityOnly[a.ID] {
			t.Errorf("ação %q: escopo errado (opportunityOnly=%v)", a.ID, a.OpportunityOnly)
		}
		if a.OpportunityOnly {
			viuOpportunityOnly = true
		}
	}
	if !viuOpportunityOnly {
		t.Error("nenhuma ação marcada como só de oportunidade: a tela ofereceria 'mover de etapa' num gatilho de lead")
	}
	for i := 1; i < len(got); i++ {
		if got[i-1].ID > got[i].ID {
			t.Fatalf("catálogo fora de ordem em %d: %q depois de %q", i, got[i].ID, got[i-1].ID)
		}
	}
}

func TestRunsSummarySemBancoNaoQuebra(t *testing.T) {
	antes := db
	t.Cleanup(func() { db = antes })
	db = nil
	if got := runsSummary(time.Now().Add(-24 * time.Hour)); len(got) != 0 {
		t.Errorf("sem banco o resumo é vazio, veio %v", got)
	}
}

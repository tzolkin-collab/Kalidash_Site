package main

import (
	"log"
	"sort"
	"time"
)

// Catálogo das automações para a tela (10/12/2026).
//
// GET /api/automations/status já dizia QUAIS gatilhos e ações o servidor executa, mas só pelos ids
// ("lead.criado", "email.enviar"). Sem rótulo, a tela precisava manter um catálogo próprio em português — foi
// assim que nasceram listas de eventos e ações que o servidor nunca executou. Aqui o servidor passa a declarar
// o nome de cada um, em pt-BR, e a tela só desenha o que vier.
//
// Compatibilidade: `serverActions` e `serverEvents` (listas de id) continuam na resposta. `actions`, `events` e
// `runs` são campos novos.

// serverEventLabels: o nome de cada gatilho que o servidor emite (serverEvents, funnel_automations.go).
var serverEventLabels = map[string]string{
	"lead.criado":                 "Quando entra um lead",
	"lead.novo_envio":             "Quando o lead envia outro formulário (re-engajamento)",
	"lead.qualificado":            "Quando o lead vira oportunidade",
	"lead.descartado":             "Quando o lead é descartado",
	"lead.sem_contato":            "Quando o lead passa do prazo de primeiro contato",
	"oportunidade.criada":         "Quando nasce uma oportunidade",
	"oportunidade.mudou_de_etapa": "Quando a oportunidade muda de etapa",
	"oportunidade.ganha":          "Quando a oportunidade é ganha",
	"oportunidade.perdida":        "Quando a oportunidade é perdida",
	"oportunidade.parada":         "Quando a oportunidade fica parada na etapa",
	"webhook.recebido":            "Quando um webhook de entrada é recebido",
}

// catalogItem: o que a tela precisa para montar um seletor sem inventar texto.
type catalogItem struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	// OpportunityOnly: ação que só faz sentido numa oportunidade (não aparece em gatilho de lead).
	OpportunityOnly bool `json:"opportunityOnly,omitempty"`
}

// catalogActions: as ações que o servidor executa, com nome e escopo, em ordem estável.
func catalogActions() []catalogItem {
	out := make([]catalogItem, 0, len(serverActions))
	for id, label := range serverActions {
		out = append(out, catalogItem{ID: id, Label: label, OpportunityOnly: opportunityOnly[id]})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// catalogEvents: os gatilhos que o servidor emite, com nome, em ordem estável. Gatilho sem rótulo cadastrado
// aparece com o próprio id — some da tela é pior do que aparecer feio.
func catalogEvents() []catalogItem {
	out := make([]catalogItem, 0, len(serverEvents))
	for id := range serverEvents {
		label := serverEventLabels[id]
		if label == "" {
			label = id
		}
		out = append(out, catalogItem{ID: id, Label: label})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// runsSummary: quantas execuções em cada status nas últimas 24 horas, para a tela dizer se o motor está
// trabalhando (e quantas falharam) sem precisar baixar a lista inteira. Erro de leitura devolve mapa vazio: o
// resumo é informativo e não pode derrubar a tela.
func runsSummary(since time.Time) map[string]int {
	out := map[string]int{}
	if db == nil {
		return out
	}
	rows, err := db.Query(`SELECT status, COUNT(*) FROM AutomationJob WHERE createdAt >= ? GROUP BY status`, since)
	if err != nil {
		log.Println("⚠️ resumo das execuções de automação:", err)
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var status string
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			log.Println("⚠️ resumo das execuções de automação:", err)
			return out
		}
		out[status] = n
	}
	return out
}

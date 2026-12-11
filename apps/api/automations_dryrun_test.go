package main

import "testing"

func TestSimulateStep(t *testing.T) {
	val := 12000.0
	leadCtx := autoEntityContext{
		Kind:       "lead",
		ID:         "l1",
		Name:       "Lucas Oliveira",
		Origin:     "INBOUND",
		SourceName: "Site — site-pagina-diagnostico",
		StageID:    "q4:novos",
		StageName:  "Novos",
		Value:      &val,
		Tags:       []string{"Quente"},
	}

	step := funnelStep{
		ID:             "s1",
		Name:           "Diagnóstico rápido",
		TriggerID:      "lead.criado",
		Enabled:        true,
		ConditionMatch: "all",
		Conditions: []stepCondition{
			{Field: "sourceName", Op: "contains", Value: "diagnostico"},
			{Field: "value", Op: "gte", Value: "10000"},
		},
		Actions: []stepAction{
			{ID: "a1", ActionID: "tarefa.criar", Detail: "Ligar para {{lead.nome}}|Diagnóstico", DelayMinutes: 30},
			{ID: "a2", ActionID: "oportunidade.mover", Detail: "q4:proposta"},
			{ID: "a3", ActionID: "email.enviar", Detail: "Boas-vindas"},
		},
	}

	got := simulateStep(step, leadCtx, false)
	if !got.WillRun || !got.TriggerSupported || !got.StageMatched || !got.ConditionsMatched {
		t.Fatalf("esperava WillRun=true: %+v", got)
	}
	if len(got.Conditions) != 2 || !got.Conditions[0].Passed || got.Conditions[0].Actual != leadCtx.SourceName {
		t.Errorf("condições inesperadas: %+v", got.Conditions)
	}
	if got.Actions[0].RenderedDetail != "Ligar para Lucas Oliveira|Diagnóstico" || got.Actions[0].Delay != "+30min" {
		t.Errorf("ação 0 inesperada: %+v", got.Actions[0])
	}
	if got.Actions[1].Status != "SKIPPED" {
		t.Errorf("oportunidade.mover em lead deveria ser SKIPPED, veio %+v", got.Actions[1])
	}
	if got.Actions[2].Status != "WARNING" {
		t.Errorf("email.enviar com fila desligada deveria ser WARNING, veio %+v", got.Actions[2])
	}

	// Bloqueio por condição falhando
	failStep := step
	failStep.Conditions = []stepCondition{{Field: "sourceName", Op: "contains", Value: "sympla"}}
	blocked := simulateStep(failStep, leadCtx, true)
	if blocked.WillRun || blocked.ConditionsMatched {
		t.Errorf("deveria bloquear por condição falhando: %+v", blocked)
	}

	// Bloqueio por etapa diferente
	stageStep := step
	stageStep.StageID = "q4:qualificacao"
	wrongStage := simulateStep(stageStep, leadCtx, true)
	if wrongStage.WillRun || wrongStage.StageMatched {
		t.Errorf("deveria bloquear por etapa diferente: %+v", wrongStage)
	}
}

func TestSimulateStepPostSaleOpenInPipeline(t *testing.T) {
	oppCtx := autoEntityContext{
		Kind:       "opportunity",
		ID:         "opp_1",
		Name:       "Projeto Acme",
		PipelineID: "q4",
		StageID:    "q4:ganho",
	}

	// Destino vazio -> WARNING, não dispara
	emptyDest := funnelStep{
		ID:        "ps1",
		Name:      "Abrir pós-venda",
		TriggerID: "oportunidade.ganha",
		Enabled:   true,
		Actions:   []stepAction{{ID: "a1", ActionID: "oportunidade.abrir", Detail: ""}},
	}
	gotEmpty := simulateStep(emptyDest, oppCtx, true)
	if gotEmpty.WillRun || gotEmpty.Actions[0].Status != "WARNING" {
		t.Errorf("destino vazio deveria avisar WARNING: %+v", gotEmpty)
	}

	// Mesmo funil -> WARNING, não dispara
	sameDest := emptyDest
	sameDest.Actions = []stepAction{{ID: "a1", ActionID: "oportunidade.abrir", Detail: "q4|q4:novos"}}
	gotSame := simulateStep(sameDest, oppCtx, true)
	if gotSame.WillRun || gotSame.Actions[0].Status != "WARNING" {
		t.Errorf("mesmo funil deveria avisar WARNING: %+v", gotSame)
	}

	// Outro funil -> WOULD_RUN
	okDest := emptyDest
	okDest.Actions = []stepAction{{ID: "a1", ActionID: "oportunidade.abrir", Detail: "pos-venda|pv:onboarding"}}
	gotOK := simulateStep(okDest, oppCtx, true)
	if !gotOK.WillRun || gotOK.Actions[0].Status != "WOULD_RUN" {
		t.Errorf("outro funil deveria disparar WOULD_RUN: %+v", gotOK)
	}
}

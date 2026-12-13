package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"kalidash-logs/internal/platform/text"
)

func TestActionDelayDuration(t *testing.T) {
	if got := actionDelayDuration(stepAction{DelayMinutes: 30, DelayDays: 2}); got != 30*time.Minute {
		t.Errorf("DelayMinutes deveria ter prioridade: %v", got)
	}
	if got := actionDelayDuration(stepAction{DelayDays: 3}); got != 72*time.Hour {
		t.Errorf("DelayDays: %v", got)
	}
	if got := actionDelayDuration(stepAction{}); got != 0 {
		t.Errorf("sem atraso: %v", got)
	}
}

func TestEvalStepConditions(t *testing.T) {
	val := 15000.0
	ctx := autoEntityContext{
		Kind:       "lead",
		Name:       "Ana Paula",
		Email:      "ana@empresa.com.br",
		Origin:     "INBOUND",
		SourceName: "Site — site-pagina-diagnostico",
		Priority:   "HIGH",
		Value:      &val,
		Tags:       []string{"VIP", "B2B"},
		CustomData: map[string]any{
			"utms":        map[string]any{"utm_source": "meta_ads", "utm_campaign": "diagnostico-q4"},
			"formAnswers": map[string]any{"porte": "50+ funcionários"},
		},
	}

	if !evalStepConditions(funnelStep{}, ctx) {
		t.Error("passo sem condição deve sempre passar")
	}

	// AND com múltiplas condições (fonte + valor + tag + UTM)
	andStep := funnelStep{
		ConditionMatch: "all",
		Conditions: []stepCondition{
			{Field: "sourceName", Op: "contains", Value: "diagnostico"},
			{Field: "value", Op: "gte", Value: "10000"},
			{Field: "tag", Op: "has_tag", Value: "vip"},
			{Field: "utm_source", Op: "equals", Value: "META_ADS"},
			{Field: "custom.porte", Op: "not_empty"},
		},
	}
	if !evalStepConditions(andStep, ctx) {
		t.Error("AND com todas verdadeiras deveria passar")
	}

	andFail := funnelStep{
		ConditionMatch: "all",
		Conditions: []stepCondition{
			{Field: "sourceName", Op: "contains", Value: "diagnostico"},
			{Field: "value", Op: "gt", Value: "20000"},
		},
	}
	if evalStepConditions(andFail, ctx) {
		t.Error("AND com valor abaixo de 20000 não deveria passar")
	}

	// OR: basta uma condição bater
	orStep := funnelStep{
		ConditionMatch: "any",
		Conditions: []stepCondition{
			{Field: "origin", Op: "equals", Value: "OUTBOUND"},
			{Field: "utm_campaign", Op: "contains", Value: "q4"},
		},
	}
	if !evalStepConditions(orStep, ctx) {
		t.Error("OR deveria passar quando uma das condições bate")
	}

	// Empty check
	emptyEmail := funnelStep{Conditions: []stepCondition{{Field: "email", Op: "empty"}}}
	if evalStepConditions(emptyEmail, ctx) {
		t.Error("email preenchido não deve casar com empty")
	}
}

func TestRenderAutoTemplate(t *testing.T) {
	val := 2500.5
	ctx := autoEntityContext{
		Name:         "Carlos Lima",
		CompanyName:  "Lima Tech",
		Origin:       "INBOUND",
		SourceName:   "LP Consultoria",
		StageName:    "Proposta",
		PipelineName: "Q4",
		OwnerName:    "Iago Braz",
		Value:        &val,
		CustomData: map[string]any{
			"utms":        map[string]any{"utm_source": "google"},
			"formAnswers": map[string]any{"segmento": "Saúde"},
		},
	}

	in := "Ligar para {{lead.nome}} ({{empresa}}) — {{fonte}} / {{valor}} em {{etapa}} [{{utm_source}}] {{custom.segmento}} {{desconhecida}}"
	want := "Ligar para Carlos Lima (Lima Tech) — LP Consultoria / R$ 2.500,50 em Proposta [google] Saúde "
	if got := renderAutoTemplate(in, ctx); got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestLookupCustomValueSiteFormat(t *testing.T) {
	// Formato real gravado por public_leads.go: attribution (mapa) + formAnswers (array de {key,label,value}) + campos diretos do funil.
	ctx := autoEntityContext{
		Kind: "lead",
		Name: "Mariana Costa",
		CustomData: map[string]any{
			"faturamento_mensal": "500000",
			"attribution": map[string]any{
				"utm_source":   "instagram",
				"utm_campaign": "diagnostico-q4",
				"utm_medium":   "cpc",
				"utm_content":  "video-carol",
			},
			"formAnswers": []any{
				map[string]any{"key": "segmento", "label": "Segmento da empresa", "value": "Educação"},
				map[string]any{"key": "equipe", "label": "Tamanho do time", "value": "25"},
			},
		},
	}

	step := funnelStep{
		ConditionMatch: "all",
		Conditions: []stepCondition{
			{Field: "utm_source", Op: "equals", Value: "instagram"},
			{Field: "utm_content", Op: "contains", Value: "carol"},
			{Field: "custom.segmento", Op: "equals", Value: "educação"},
			{Field: "custom.Tamanho do time", Op: "gte", Value: "20"},
			{Field: "custom.faturamento_mensal", Op: "gte", Value: "100000"},
		},
	}
	if !evalStepConditions(step, ctx) {
		t.Fatalf("esperava condições com attribution + formAnswers[] + customField direto passarem")
	}

	rendered := renderAutoTemplate("{{lead.nome}} · {{custom.segmento}} ({{utm_source}}/{{utm_campaign}} · {{utm_content}})", ctx)
	want := "Mariana Costa · Educação (instagram/diagnostico-q4 · video-carol)"
	if rendered != want {
		t.Errorf("renderAutoTemplate site format: got %q, want %q", rendered, want)
	}
}

func TestAutoEmailVarsAndHTMLEscape(t *testing.T) {
	val := 18500.0
	ctx := autoEntityContext{
		Kind:         "opportunity",
		Name:         "Projeto <Acme>",
		ContactName:  "Ana Paula Silva",
		Email:        "ana@acme.com",
		Phone:        "11999990000",
		CompanyName:  "Acme & Filhos",
		Origin:       "INBOUND",
		SourceName:   "Site — site-pagina-diagnostico",
		StageName:    "Proposta",
		PipelineName: "Q4",
		OwnerName:    "Iago Braz",
		Value:        &val,
		CustomData: map[string]any{
			"tier":        "Enterprise",
			"attribution": map[string]any{"utm_source": "meta_ads", "utm_campaign": "q4-diag"},
			"formAnswers": []any{
				map[string]any{"key": "segmento", "label": "Segmento", "value": "Indústria"},
			},
		},
	}

	vars := autoEmailVars(ctx, "Ana Paula Silva", "Projeto <Acme>")
	if vars["primeiro_nome"] != "Ana" || vars["empresa"] != "Acme & Filhos" || vars["utm_source"] != "meta_ads" || vars["custom.segmento"] != "Indústria" || vars["custom.tier"] != "Enterprise" || vars["oportunidade"] != "Projeto <Acme>" {
		t.Fatalf("vars inesperadas: %+v", vars)
	}

	htmlOut := text.Render("<p>Oi {{primeiro_nome}} da {{empresa}} ({{oportunidade}}) — {{custom.segmento}} [{{utm_campaign}}]</p>", vars, true)
	if !strings.Contains(htmlOut, "Acme &amp; Filhos") || !strings.Contains(htmlOut, "Projeto &lt;Acme&gt;") || !strings.Contains(htmlOut, "Indústria [q4-diag]") {
		t.Errorf("escape HTML ou variáveis falharam: %s", htmlOut)
	}
}

func TestEvaluateJobStillWanted(t *testing.T) {
	t0 := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)
	tLater := t0.Add(48 * time.Hour)
	step := funnelStep{
		ID:         "s1",
		TriggerID:  "lead.criado",
		Enabled:    true,
		Conditions: []stepCondition{{Field: "sourceName", Op: "contains", Value: "diagnostico"}},
	}
	baseJob := autoJob{
		ID: "j1", StepID: "s1", Event: "lead.criado", EntityKind: "lead", EntityID: "l1",
		CreatedAt: t0, RunAt: tLater,
	}
	activeLead := autoEntityContext{Kind: "lead", Status: "ACTIVE", SourceName: "Site — diagnostico"}

	if r := evaluateJobStillWanted(baseJob, step, true, activeLead); r != "" {
		t.Errorf("lead ativo com condição válida deveria rodar, veio %q", r)
	}
	if r := evaluateJobStillWanted(baseJob, step, false, activeLead); !strings.Contains(r, "removida") {
		t.Errorf("regra removida deveria cancelar: %q", r)
	}
	paused := step
	paused.Enabled = false
	if r := evaluateJobStillWanted(baseJob, paused, true, activeLead); !strings.Contains(r, "pausada") {
		t.Errorf("regra pausada deveria cancelar: %q", r)
	}

	qualified := activeLead
	qualified.Status = "QUALIFIED"
	if r := evaluateJobStillWanted(baseJob, step, true, qualified); !strings.Contains(r, "qualificado") {
		t.Errorf("lead qualificado deveria cancelar follow-up de lead.criado: %q", r)
	}
	// Gatilho lead.qualificado no próprio lead qualificado DEVE rodar
	qualJob := baseJob
	qualJob.Event = "lead.qualificado"
	qualJob.RunAt = t0
	if r := evaluateJobStillWanted(qualJob, step, true, qualified); r != "" {
		t.Errorf("lead.qualificado no lead qualificado não deve cancelar: %q", r)
	}

	// Oportunidade que já ganhou ou mudou de etapa cancela follow-up da etapa anterior
	oppStep := funnelStep{ID: "s2", TriggerID: "oportunidade.mudou_de_etapa", StageID: "q4:proposta", Enabled: true}
	oppJob := autoJob{ID: "j2", StepID: "s2", Event: "oportunidade.mudou_de_etapa", EntityKind: "opportunity", EntityID: "o1", CreatedAt: t0, RunAt: tLater}
	if r := evaluateJobStillWanted(oppJob, oppStep, true, autoEntityContext{Kind: "opportunity", StageID: "q4:ganho", StageKind: "WON"}); !strings.Contains(r, "ganha") {
		t.Errorf("oportunidade ganha deveria cancelar: %q", r)
	}
	if r := evaluateJobStillWanted(oppJob, oppStep, true, autoEntityContext{Kind: "opportunity", StageID: "q4:neg", StageKind: "OPEN"}); !strings.Contains(r, "saiu da etapa") {
		t.Errorf("oportunidade que saiu da etapa deveria cancelar: %q", r)
	}

	// Ação atrasada cuja condição deixou de valer cancela
	changedLead := activeLead
	changedLead.SourceName = "Outbound"
	if r := evaluateJobStillWanted(baseJob, step, true, changedLead); !strings.Contains(r, "condições") {
		t.Errorf("condição que deixou de bater na ação atrasada deveria cancelar: %q", r)
	}

	// Opt-out explícito: cancelOnAdvance=false permite rodar mesmo após qualificação
	keep := false
	keepStep := step
	keepStep.CancelOnAdvance = &keep
	if r := evaluateJobStillWanted(baseJob, keepStep, true, qualified); r != "" {
		t.Errorf("cancelOnAdvance=false não deveria cancelar: %q", r)
	}
}

func TestRenderAutoJSONTemplateSafeEscape(t *testing.T) {
	ctx := autoEntityContext{
		Kind:        "lead",
		Name:        "João \"VIP\" Silva\nLinha 2",
		Phone:       "+5511999990000",
		CompanyName: `Acme \ Corp`,
		CustomData:  map[string]any{"tier": "Enterprise"},
	}
	tmpl := `{"number":"{{telefone}}","text":"Olá {{lead.nome}} da {{empresa}} ({{custom.tier}})"}`
	if err := validateJSONTemplate(tmpl); err != nil {
		t.Fatalf("template válido deveria passar: %v", err)
	}
	if err := validateJSONTemplate(`{"quebrado": {{lead.nome}}`); err == nil {
		t.Fatal("template JSON inválido deveria falhar")
	}
	out, err := renderAutoJSONTemplate(tmpl, ctx)
	if err != nil {
		t.Fatalf("renderAutoJSONTemplate falhou: %v", err)
	}
	var parsed map[string]string
	if err := json.Unmarshal(out, &parsed); err != nil {
		t.Fatalf("JSON gerado inválido: %v (%s)", err, string(out))
	}
	if parsed["number"] != "+5511999990000" {
		t.Errorf("number: %q", parsed["number"])
	}
	wantText := "Olá João \"VIP\" Silva\nLinha 2 da Acme \\ Corp (Enterprise)"
	if parsed["text"] != wantText {
		t.Errorf("text: got %q, want %q", parsed["text"], wantText)
	}
}

func TestMergeCustomFieldPreservesAttributionAndBlocksReserved(t *testing.T) {
	existing := map[string]any{
		"attribution": map[string]any{"utm_source": "meta_ads"},
		"formAnswers": []any{map[string]any{"key": "segmento", "value": "SaaS"}},
	}
	merged, err := mergeCustomField(existing, "tier", "Enterprise")
	if err != nil {
		t.Fatalf("mergeCustomField falhou: %v", err)
	}
	if merged["tier"] != "Enterprise" {
		t.Errorf("tier não gravado: %+v", merged)
	}
	if _, ok := merged["attribution"]; !ok {
		t.Error("attribution foi perdido no merge")
	}
	if _, ok := merged["formAnswers"]; !ok {
		t.Error("formAnswers foi perdido no merge")
	}
	if _, err := mergeCustomField(existing, "attribution", "hack"); err == nil {
		t.Error("chave reservada attribution deveria ser bloqueada")
	}
}

func TestSelectStepsToEnqueueStopAfterMatch(t *testing.T) {
	vip := funnelStep{
		ID:             "vip",
		Conditions:     []stepCondition{{Field: "value", Op: "gte", Value: "20000"}},
		StopAfterMatch: true,
	}
	fallback := funnelStep{ID: "rodizio"}
	steps := []funnelStep{vip, fallback}

	highVal := 35000.0
	highCtx := autoEntityContext{Value: &highVal}
	gotHigh := selectStepsToEnqueue(steps, func(s funnelStep) bool { return evalStepConditions(s, highCtx) })
	if len(gotHigh) != 1 || gotHigh[0].ID != "vip" {
		t.Fatalf("lead VIP deveria parar na regra 1: %+v", gotHigh)
	}

	lowVal := 5000.0
	lowCtx := autoEntityContext{Value: &lowVal}
	gotLow := selectStepsToEnqueue(steps, func(s funnelStep) bool { return evalStepConditions(s, lowCtx) })
	if len(gotLow) != 1 || gotLow[0].ID != "rodizio" {
		t.Fatalf("lead padrão deveria cair na regra 2 (rodízio): %+v", gotLow)
	}
}

func TestRenderAutoTemplatePrimeiroNomeEOportunidade(t *testing.T) {
	// Regressão do falso buraco em "Fazer 1º contato com {{primeiro_nome}}": a variável é documentada no guia do
	// MCP e na doc do admin, mas resolveAutoVar caía no default e devolvia "" nas ações de funil.
	lead := autoEntityContext{Kind: "lead", Name: "GUSTAVO SALES CALDEIRA", ContactName: "Gustavo Sales Caldeira"}
	if got := renderAutoTemplate("Fazer 1º contato com {{primeiro_nome}}", lead); got != "Fazer 1º contato com GUSTAVO" {
		t.Errorf("lead: got %q", got)
	}
	// Em lead ainda não há negócio: {{oportunidade}} fica vazio de propósito.
	if got := renderAutoTemplate("[{{oportunidade}}]", lead); got != "[]" {
		t.Errorf("lead oportunidade: got %q", got)
	}
	// Em oportunidade, {{nome}} é o título do negócio; a saudação tem de vir do contato, como em autoEmailVars.
	opp := autoEntityContext{Kind: "opportunity", Name: "Projeto Acme", ContactName: "Ana Paula Silva"}
	if got := renderAutoTemplate("Oi {{primeiro_nome}} — {{oportunidade}} ({{nome}})", opp); got != "Oi Ana — Projeto Acme (Projeto Acme)" {
		t.Errorf("oportunidade: got %q", got)
	}
	// Sem contato, cai no próprio nome em vez de sumir.
	semContato := autoEntityContext{Kind: "lead", Name: "Mariana"}
	if got := renderAutoTemplate("{{primeiro_nome}}", semContato); got != "Mariana" {
		t.Errorf("sem contato: got %q", got)
	}
}

func TestFormatBRL(t *testing.T) {
	cases := []struct {
		in   float64
		want string
	}{
		{12000, "R$ 12.000,00"},
		{2500.5, "R$ 2.500,50"},
		{0, "R$ 0,00"},
		{999, "R$ 999,00"},
		{1234567.89, "R$ 1.234.567,89"},
		{-250, "-R$ 250,00"},
	}
	for _, c := range cases {
		if got := formatBRL(c.in); got != c.want {
			t.Errorf("formatBRL(%v) = %q, want %q", c.in, got, c.want)
		}
	}
}

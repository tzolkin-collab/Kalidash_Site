package main

import (
	"encoding/json"
	"strings"
	"testing"
)

// O que a qualificação copia do lead para a oportunidade (opportunity_origin.go), sem banco: só a parte pura.
// O caso que motivou isto é o lead do site — fonte "Site — …", INBOUND e o customData com as respostas do
// formulário e a atribuição de campanha, que antes ficavam presos no Lead.

func TestOppOriginValuesLevaFonteOrigemECustomData(t *testing.T) {
	lead := LeadDTO{
		SourceName: "Site — site-pagina-diagnostico",
		Origin:     "INBOUND",
		CustomData: map[string]any{
			"via":         "formulário do site",
			"formSource":  "site-pagina-diagnostico",
			"attribution": map[string]any{"utm_source": "ig", "utm_medium": "paid_social"},
		},
	}

	cols, vals := oppOriginCols(), oppOriginValues(lead)
	if len(cols) != len(vals) {
		t.Fatalf("colunas (%d) e valores (%d) têm de casar no INSERT", len(cols), len(vals))
	}

	if got, ok := vals[0].(string); !ok || got != lead.SourceName {
		t.Errorf("sourceName: quero %q, veio %#v", lead.SourceName, vals[0])
	}
	if got, ok := vals[1].(string); !ok || got != "INBOUND" {
		t.Errorf("origin: quero INBOUND, veio %#v", vals[1])
	}

	raw, ok := vals[2].([]byte)
	if !ok {
		t.Fatalf("customData devia ir como JSON para a coluna, veio %#v", vals[2])
	}
	var back map[string]any
	if err := json.Unmarshal(raw, &back); err != nil {
		t.Fatalf("customData gravado não é JSON válido: %v", err)
	}
	if back["formSource"] != "site-pagina-diagnostico" {
		t.Errorf("formSource não sobreviveu: %#v", back["formSource"])
	}
	attr, _ := back["attribution"].(map[string]any)
	if attr["utm_source"] != "ig" {
		t.Errorf("a atribuição de campanha não sobreviveu: %#v", back["attribution"])
	}
}

func TestOppOriginValuesLeadManualNaoGravaVazio(t *testing.T) {
	// Oportunidade que nasce de um lead digitado à mão, sem fonte nem formulário: tudo NULL, nada de "{}".
	vals := oppOriginValues(LeadDTO{})
	for i, v := range vals {
		if v != nil {
			t.Errorf("valor %d (%s) devia ser NULL em lead sem origem, veio %#v", i, oppOriginCols()[i], v)
		}
	}
}

func TestOppOriginValuesCustomDataVazioViraNull(t *testing.T) {
	vals := oppOriginValues(LeadDTO{SourceName: "Indicação", Origin: "OUTBOUND", CustomData: map[string]any{}})
	if vals[2] != nil {
		t.Errorf("customData vazio não deve gravar objeto vazio na coluna, veio %#v", vals[2])
	}
	if vals[0] != "Indicação" || vals[1] != "OUTBOUND" {
		t.Errorf("fonte e origem de lead outbound deviam passar: %#v / %#v", vals[0], vals[1])
	}
}

func TestPlaceholdersAcompanhaAsColunas(t *testing.T) {
	base := []string{"id", "title", "value", "stage", "priority", "tags", "createdAt", "updatedAt", "pipelineId", "contactId", "companyId", "ownerMemberId"}
	cols := append(append([]string{}, base...), oppOriginCols()...)
	ph := placeholders(len(cols))
	if n := strings.Count(ph, "?"); n != len(cols) {
		t.Errorf("o INSERT ficaria torto: %d colunas e %d marcas (%q)", len(cols), n, ph)
	}
	if strings.HasSuffix(ph, ", ") {
		t.Errorf("sobrou vírgula no fim: %q", ph)
	}
	if placeholders(0) != "" {
		t.Errorf("sem coluna, sem marca: %q", placeholders(0))
	}
}

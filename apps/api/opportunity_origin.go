package main

import (
	"log"
	"strings"

	"kalidash-logs/internal/platform/migrate"
)

// Fonte, origem e dados do formulário na Oportunidade (10/12/2026).
//
// Até aqui, qualifyTx (lead_lifecycle.go) copiava para Opportunity só título, valor, etapa, prioridade, tags,
// funil, contato, empresa e responsável. Tudo o que diz DE ONDE a pessoa veio — a fonte (sourceName), se foi
// inbound ou outbound (origin) e o customData do lead (respostas do formulário, UTMs, gclid/fbclid, material
// pedido) — ficava preso no Lead, e o vendedor abria a ficha da oportunidade sem saber. Estas três colunas
// viajam na conversão e voltam no GET /api/leads (DTO Opportunity).
//
// Como o resto do CRM, a migração é idempotente e tolerante: se o ALTER falhar, a API sobe sem os campos
// (oppOriginReady = false), a conversão continua gravando o que sempre gravou e a leitura devolve nulo.
var oppOriginColumns = []colSpec{
	{Table: "Opportunity", Name: "sourceName", DDL: "VARCHAR(200) NULL"},
	{Table: "Opportunity", Name: "origin", DDL: "VARCHAR(16) NULL"},
	{Table: "Opportunity", Name: "customData", DDL: "JSON NULL"},
}

// oppOriginReady: as três colunas existem neste banco.
var oppOriginReady bool

func ensureOpportunityOriginColumns() {
	if err := migrate.AddColumns(db, oppOriginColumns...); err != nil {
		log.Println("⚠️ colunas de fonte e origem em Opportunity:", err)
		oppOriginReady = false
		return
	}
	oppOriginReady = true
}

// oppOriginCols: os nomes das colunas na mesma ordem de oppOriginValues.
func oppOriginCols() []string { return []string{"sourceName", "origin", "customData"} }

// oppOriginValues: o que a conversão copia do lead, na ordem de oppOriginCols. Parte pura (testada em
// opportunity_origin_test.go): texto vazio vira NULL e customData sem nada não grava "{}" (jsonOrNull,
// crm_common.go, já trata vazio como NULL).
func oppOriginValues(lead LeadDTO) []any {
	return []any{nullStr(lead.SourceName), nullStr(lead.Origin), jsonOrNull(lead.CustomData)}
}

// placeholders devolve "?, ?, ?" com n marcas, para INSERT com lista de colunas montada em tempo de execução.
func placeholders(n int) string {
	if n <= 0 {
		return ""
	}
	return strings.TrimSuffix(strings.Repeat("?, ", n), ", ")
}

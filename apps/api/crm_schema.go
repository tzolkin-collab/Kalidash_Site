package main

import (
	"kalidash-logs/internal/platform/migrate"
	"log"
	"net/http"
	"os"
)

// API de pessoas, empresas e leads (docs/plano-schema.md §3 e §4, recorte do que o admin usa:
// Person, Company e Lead de apps/admin/src/domain.ts). DESLIGADA por padrão: com CRM_API=1 a API
//   - acrescenta colunas às tabelas Contact (pessoa) e Company, que já existem. Só ADD COLUMN e
//     índice único, nada é alterado nem apagado; linhas antigas continuam valendo;
//   - cria CompanyStakeholder e Lead.
// Também cria ChangeLog, o histórico de mudanças (só-acréscimo; crm_history.go).
// Sem a variável a API não toca no banco nem expõe as rotas. Faça backup antes de ligar.

func crmEnabled() bool { return os.Getenv("CRM_API") == "1" }

// colSpec: uma coluna a garantir na subida (internal/platform/migrate).
type colSpec = migrate.Column

// Colunas novas de Contact (pessoa) e Company, todas com padrão ou NULL.
var crmColumns = []colSpec{
	{Table: "Contact", Name: "role", DDL: "VARCHAR(120) NULL"},
	{Table: "Contact", Name: "lifecycle", DDL: "VARCHAR(12) NOT NULL DEFAULT 'LEAD'"},
	{Table: "Contact", Name: "legacyClient", DDL: "TINYINT(1) NOT NULL DEFAULT 0"},
	{Table: "Contact", Name: "inactiveReason", DDL: "VARCHAR(255) NULL"},
	{Table: "Contact", Name: "firstWonAt", DDL: "DATETIME NULL"},
	{Table: "Contact", Name: "lgpdBasis", DDL: "VARCHAR(120) NULL"},
	{Table: "Contact", Name: "lgpdAt", DDL: "DATETIME NULL"},
	{Table: "Contact", Name: "documentEnc", DDL: "TEXT NULL"},
	{Table: "Contact", Name: "documentHash", DDL: "VARCHAR(64) NULL"},
	{Table: "Contact", Name: "tags", DDL: "JSON NULL"},
	{Table: "Contact", Name: "extra", DDL: "JSON NULL"},
	{Table: "Contact", Name: "archivedAt", DDL: "DATETIME NULL"},
	{Table: "Contact", Name: "createdAt", DDL: "DATETIME NULL"},
	{Table: "Contact", Name: "updatedAt", DDL: "DATETIME NULL"},

	{Table: "Company", Name: "legalName", DDL: "VARCHAR(255) NULL"},
	{Table: "Company", Name: "document", DDL: "VARCHAR(14) NULL"},
	{Table: "Company", Name: "defaultContactId", DDL: "VARCHAR(64) NULL"},
	{Table: "Company", Name: "lifecycle", DDL: "VARCHAR(12) NOT NULL DEFAULT 'LEAD'"},
	{Table: "Company", Name: "segment", DDL: "VARCHAR(120) NOT NULL DEFAULT ''"},
	{Table: "Company", Name: "sizeRange", DDL: "VARCHAR(40) NULL"},
	{Table: "Company", Name: "city", DDL: "VARCHAR(120) NULL"},
	{Table: "Company", Name: "state", DDL: "VARCHAR(2) NULL"},
	{Table: "Company", Name: "legacyClient", DDL: "TINYINT(1) NOT NULL DEFAULT 0"},
	{Table: "Company", Name: "inactiveReason", DDL: "VARCHAR(255) NULL"},
	{Table: "Company", Name: "firstWonAt", DDL: "DATETIME NULL"},
	{Table: "Company", Name: "extra", DDL: "JSON NULL"},
	{Table: "Company", Name: "archivedAt", DDL: "DATETIME NULL"},
	{Table: "Company", Name: "createdAt", DDL: "DATETIME NULL"},
	{Table: "Company", Name: "updatedAt", DDL: "DATETIME NULL"},
}

// Responsável como pessoa da equipe (TeamMember.id), WP3b. A coluna Opportunity.ownerId aponta para a tabela
// User do Prisma (com chave estrangeira), que não é a equipe do login, então o vínculo novo é outra coluna.
var crmOwnerColumns = []colSpec{
	{Table: "Opportunity", Name: "ownerMemberId", DDL: "VARCHAR(64) NULL"},
	{Table: leadTbl, Name: "ownerMemberId", DDL: "VARCHAR(64) NULL"},
	// WP4-2 (D28): motivo de perda da oportunidade (lista do funil + "Outro" com nota) e a nota do descarte do lead.
	{Table: "Opportunity", Name: "lostReason", DDL: "VARCHAR(120) NULL"},
	{Table: "Opportunity", Name: "lostReasonNote", DDL: "VARCHAR(500) NULL"},
	{Table: leadTbl, Name: "discardNote", DDL: "VARCHAR(500) NULL"},
	// WP4-4 (D29): de qual ConnectedProject o lead veio. É o que torna exata a regra "mesmo e-mail no mesmo
	// projeto": antes só havia pipelineId/stageId/sourceName, que dois projetos podem compartilhar. Nulo no lead
	// antigo e na captura pública sem projeto — e nulo nunca casa com nulo na consulta de deduplicação.
	{Table: leadTbl, Name: "projectId", DDL: "VARCHAR(64) NULL"},
}

var crmIndexes = []migrate.Index{
	{Table: "Contact", Name: "uq_contact_dochash", Cols: "documentHash", Unique: true},
	{Table: "Company", Name: "uq_company_document", Cols: "document", Unique: true},
}

// Índices que dependem de coluna acrescentada em crmOwnerColumns: entram depois dela (ensureCRMSchema).
var crmOwnerIndexes = []migrate.Index{
	// D29: a consulta de deduplicação é (projectId, email, status) — o índice evita varrer a tabela a cada envio.
	{Table: leadTbl, Name: "idx_lead_project_email", Cols: "projectId, email, status"},
	// Listagem filtrada por responsável (leads:own / opportunities:own), conversões offline e links/stats por data.
	{Table: leadTbl, Name: "idx_lead_owner", Cols: "ownerMemberId"},
	{Table: "Opportunity", Name: "idx_opp_owner", Cols: "ownerMemberId"},
	{Table: leadTbl, Name: "idx_lead_converted_opp", Cols: "convertedOpportunityId"},
	{Table: leadTbl, Name: "idx_lead_archived_created", Cols: "archivedAt, createdAt"},
}

const crmTables = `
CREATE TABLE IF NOT EXISTS CompanyStakeholder (
	companyId VARCHAR(64) NOT NULL,
	personId VARCHAR(64) NOT NULL,
	description VARCHAR(255) NOT NULL DEFAULT '',
	tag VARCHAR(80) NOT NULL DEFAULT '',
	position INT NOT NULL DEFAULT 0,
	PRIMARY KEY (companyId, personId),
	INDEX idx_stakeholder_person (personId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ` + leadTbl + ` (
	id VARCHAR(64) PRIMARY KEY,
	name VARCHAR(255) NOT NULL,
	email VARCHAR(255) NOT NULL DEFAULT '',
	phone VARCHAR(40) NULL,
	personId VARCHAR(64) NULL,
	companyId VARCHAR(64) NULL,
	pipelineId VARCHAR(64) NOT NULL,
	stageId VARCHAR(128) NOT NULL,
	origin VARCHAR(8) NOT NULL,
	sourceName VARCHAR(255) NOT NULL DEFAULT '',
	owner VARCHAR(120) NULL,
	estimatedValue DECIMAL(14,2) NULL,
	expectedCloseAt DATETIME NULL,
	tags JSON NULL,
	message TEXT NULL,
	status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
	discardReason VARCHAR(255) NULL,
	wasSeen TINYINT(1) NOT NULL DEFAULT 0,
	firstContactAt DATETIME NULL,
	convertedOpportunityId VARCHAR(64) NULL,
	returningClient TINYINT(1) NOT NULL DEFAULT 0,
	customData JSON NULL,
	archivedAt DATETIME NULL,
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	INDEX idx_lead_pipeline (pipelineId, stageId, status),
	INDEX idx_lead_person (personId),
	INDEX idx_lead_company (companyId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ChangeLog (
	id VARCHAR(64) PRIMARY KEY,
	at DATETIME(3) NOT NULL,
	actor VARCHAR(120) NOT NULL,
	entity VARCHAR(16) NOT NULL,
	entityId VARCHAR(64) NOT NULL,
	entityName VARCHAR(255) NOT NULL DEFAULT '',
	kind VARCHAR(12) NOT NULL,
	field VARCHAR(120) NULL,
	fromValue TEXT NULL,
	toValue TEXT NULL,
	note TEXT NULL,
	ip VARCHAR(45) NULL,
	INDEX idx_log_entity (entity, entityId, at),
	INDEX idx_log_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

// ensureCRMSchema é idempotente. Falha alta (Fatal): com CRM_API=1 o operador pediu o recurso.
func ensureCRMSchema() {
	if err := migrate.AddColumns(db, crmColumns...); err != nil {
		log.Fatalf("❌ CRM: %v", err)
	}
	if err := migrate.AddIndexes(db, crmIndexes...); err != nil {
		log.Fatalf("❌ CRM: %v", err)
	}
	for _, stmt := range splitStatements(crmTables) {
		if _, err := db.Exec(stmt); err != nil {
			log.Fatalf("❌ CRM: erro ao criar tabelas: %v", err)
		}
	}
	if err := migrate.AddColumns(db, crmOwnerColumns...); err != nil { // depois das tabelas: Lead nasce acima
		log.Fatalf("❌ CRM: %v", err)
	}
	if err := migrate.AddIndexes(db, crmOwnerIndexes...); err != nil { // depois das colunas que eles indexam
		log.Fatalf("❌ CRM: %v", err)
	}
	if _, err := dataKey(); err != nil {
		log.Println("⚠️ CRM:", err, "— CPF de pessoas será recusado até configurar.")
	}
	log.Println("✅ Tabelas de pessoas, empresas e leads prontas (CRM_API=1)")
}

// registerCRMRoutes só é chamada com CRM_API=1. Prefixo /api/crm: /api/leads segue sendo as
// oportunidades (compatibilidade), então não há colisão.
func registerCRMRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/crm/people", enableCORS(handlePeople))
	mux.HandleFunc("/api/crm/people/{id}", enableCORS(handlePersonByID))
	mux.HandleFunc("/api/crm/people/{id}/document", enableCORS(handlePersonDocument))
	mux.HandleFunc("/api/crm/companies", enableCORS(handleCompanies))
	mux.HandleFunc("/api/crm/companies/{id}", enableCORS(handleCompanyByID))
	mux.HandleFunc("/api/crm/leads", enableCORS(handleCRMLeads))
	mux.HandleFunc("/api/crm/leads/{id}", enableCORS(handleCRMLeadByID))
	mux.HandleFunc("/api/crm/leads/{id}/qualify", enableCORS(handleQualifyLead))
	mux.HandleFunc("/api/crm/history", enableCORS(handleHistory))
}

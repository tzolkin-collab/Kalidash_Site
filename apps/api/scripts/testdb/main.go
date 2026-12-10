// Banco descartável para os testes de integração da API, sem Docker e sem instalar nada.
//
// Sobe um servidor que fala o protocolo do MySQL (dolthub/go-mysql-server) numa porta própria, com os dados só na
// memória: ao encerrar, não sobra nada. Serve para exercitar o SQL de verdade — a suíte deixa de pular com
// `TEST_DSN` vazio — em máquina que não tem MySQL.
//
// Como usar, de `apps/api`:
//
//	go run ./scripts/testdb -port 3391 &
//	TEST_DSN='root:@tcp(127.0.0.1:3391)/kalidash_test' go test ./...
//
// AVISO, e isto importa para o runbook: **go-mysql-server NÃO é MySQL nem MariaDB.** Ele implementa o protocolo e
// boa parte do SQL, mas difere exatamente nos pontos que o WP3a quer validar (JSON e COALESCE sobre JSON, FOR
// UPDATE, ALTER TABLE, chave estrangeira, collation, DATETIME com e sem parseTime). Passar aqui é um degrau, não a
// prova: o bloqueio do WP3a só cai rodando a suíte num MySQL 8 e num MariaDB de verdade.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"

	sqle "github.com/dolthub/go-mysql-server"
	"github.com/dolthub/go-mysql-server/memory"
	"github.com/dolthub/go-mysql-server/server"
	"github.com/dolthub/go-mysql-server/sql"
)

// basePrismaTables: tabelas pré-criadas apenas quando `-init-base` é passada (padrão false):
//   - as 5 tabelas base do Prisma (User, Company, Contact, Opportunity, Note), que a API Go nunca cria sozinha;
//   - Pipeline, PipelineStage e StageRequirement sem as constraints FOREIGN KEY que o go-mysql-server recusa
//     validar dentro da mesma transação de POST /api/pipelines (workflow_pipelines.go);
//   - TrackingEvent já com a coluna origin (evitando ALTER TABLE ... AFTER source de tracking.go:126, não
//     suportado pelo emulador).
//
// Usa CREATE TABLE (sem IF NOT EXISTS) porque o banco em memória nasce vazio e evita falso positivo em
// TestApiTablesCobreTodasAsTabelasCriadas (collation_test.go), que audita tabelas criadas pela própria API.
var basePrismaTables = []struct {
	name string
	ddl  string
}{
	{
		name: "User",
		ddl: `CREATE TABLE User (
			id VARCHAR(64) PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			email VARCHAR(254) NULL,
			avatarUrl VARCHAR(500) NULL,
			role VARCHAR(32) NOT NULL DEFAULT 'MEMBER',
			createdAt DATETIME NULL,
			updatedAt DATETIME NULL
		)`,
	},
	{
		name: "Company",
		ddl: `CREATE TABLE Company (
			id VARCHAR(64) PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			logoUrl VARCHAR(500) NULL,
			website VARCHAR(255) NULL
		)`,
	},
	{
		name: "Contact",
		ddl: `CREATE TABLE Contact (
			id VARCHAR(64) PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			email VARCHAR(255) NULL,
			phone VARCHAR(40) NULL,
			avatarUrl VARCHAR(500) NULL,
			companyId VARCHAR(64) NULL
		)`,
	},
	{
		name: "Opportunity",
		ddl: `CREATE TABLE Opportunity (
			id VARCHAR(64) PRIMARY KEY,
			title VARCHAR(255) NOT NULL,
			value DECIMAL(14,2) NULL,
			stage VARCHAR(128) NOT NULL DEFAULT 'INBOUND',
			priority VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
			tags JSON NULL,
			companyId VARCHAR(64) NULL,
			contactId VARCHAR(64) NULL,
			ownerId VARCHAR(64) NULL,
			createdAt DATETIME NOT NULL,
			updatedAt DATETIME NOT NULL,
			wonAt DATETIME NULL
		)`,
	},
	{
		name: "Note",
		ddl: `CREATE TABLE Note (
			id VARCHAR(64) PRIMARY KEY,
			content TEXT NOT NULL,
			type VARCHAR(16) NOT NULL DEFAULT 'NOTE',
			opportunityId VARCHAR(64) NOT NULL,
			authorId VARCHAR(64) NULL,
			createdAt DATETIME NOT NULL
		)`,
	},
	{
		name: "Pipeline",
		ddl: `CREATE TABLE Pipeline (
			id VARCHAR(64) PRIMARY KEY,
			name VARCHAR(160) NOT NULL,
			offer VARCHAR(160) NOT NULL DEFAULT '',
			position INT NOT NULL DEFAULT 0,
			config JSON NULL,
			archivedAt DATETIME NULL,
			createdAt DATETIME NOT NULL,
			updatedAt DATETIME NOT NULL
		)`,
	},
	{
		name: "PipelineStage",
		ddl: `CREATE TABLE PipelineStage (
			id VARCHAR(128) PRIMARY KEY,
			pipelineId VARCHAR(64) NOT NULL,
			name VARCHAR(120) NOT NULL,
			kind VARCHAR(8) NOT NULL,
			position INT NOT NULL,
			color VARCHAR(16) NOT NULL DEFAULT '',
			probability INT NULL,
			alertDays INT NULL,
			INDEX idx_stage_pipeline (pipelineId, position)
		)`,
	},
	{
		name: "StageRequirement",
		ddl: `CREATE TABLE StageRequirement (
			id VARCHAR(128) PRIMARY KEY,
			pipelineId VARCHAR(64) NOT NULL,
			stageId VARCHAR(128) NOT NULL,
			label VARCHAR(200) NOT NULL,
			tag VARCHAR(80) NOT NULL DEFAULT '',
			kind VARCHAR(8) NOT NULL,
			gate VARCHAR(8) NOT NULL DEFAULT 'NONE',
			assignee VARCHAR(120) NULL,
			dueDays INT NULL,
			notifyAssignee TINYINT(1) NOT NULL DEFAULT 0,
			linkedAutomationId VARCHAR(64) NULL,
			position INT NOT NULL DEFAULT 0,
			INDEX idx_req_pipeline (pipelineId, stageId, position)
		)`,
	},
	{
		name: "TrackingEvent",
		ddl: `CREATE TABLE TrackingEvent (
			eventId VARCHAR(64) PRIMARY KEY,
			name VARCHAR(40) NOT NULL,
			source VARCHAR(60) NOT NULL DEFAULT '',
			origin VARCHAR(80) NOT NULL DEFAULT '',
			leadSaved TINYINT(1) NOT NULL DEFAULT 0,
			metaStatus VARCHAR(16) NOT NULL DEFAULT 'pending',
			metaAttempts INT NOT NULL DEFAULT 0,
			ga4Status VARCHAR(16) NOT NULL DEFAULT 'pending',
			ga4Attempts INT NOT NULL DEFAULT 0,
			lastError VARCHAR(500) NULL,
			createdAt DATETIME(3) NOT NULL,
			updatedAt DATETIME(3) NOT NULL,
			INDEX idx_tracking_created (createdAt)
		)`,
	},
}

func initBaseSchema(engine *sqle.Engine, provider sql.DatabaseProvider, dbName string) error {
	sess := memory.NewSession(sql.NewBaseSession(), provider)
	sess.SetCurrentDatabase(dbName)
	ctx := sql.NewContext(context.Background(), sql.WithSession(sess))

	for _, t := range basePrismaTables {
		_, iter, _, err := engine.Query(ctx, t.ddl)
		if err != nil {
			return fmt.Errorf("criar tabela base %s: %w", t.name, err)
		}
		if _, err := sql.RowIterToRows(ctx, iter); err != nil {
			return fmt.Errorf("finalizar tabela base %s: %w", t.name, err)
		}
	}
	return nil
}

func main() {
	port := flag.Int("port", 3391, "porta onde escutar")
	dbName := flag.String("db", "kalidash_test", "nome do banco a criar")
	initBase := flag.Bool("init-base", false, "pré-cria as 9 tabelas base/contorno (User, Company, Contact, Opportunity, Note, Pipeline, PipelineStage, StageRequirement, TrackingEvent) para subir a API em memória")
	flag.Parse()

	provider := memory.NewDBProvider(memory.NewDatabase(*dbName))
	engine := sqle.NewDefault(provider)

	if *initBase {
		if err := initBaseSchema(engine, provider, *dbName); err != nil {
			log.Fatalf("❌ banco de teste (-init-base): %v", err)
		}
		log.Printf("✅ 9 tabelas criadas em %s (-init-base): User, Company, Contact, Opportunity, Note, Pipeline, PipelineStage, StageRequirement, TrackingEvent", *dbName)
	}

	addr := fmt.Sprintf("127.0.0.1:%d", *port) // só localhost: nunca exposto na rede
	cfg := server.Config{Protocol: "tcp", Address: addr}
	s, err := server.NewServer(cfg, engine, sql.NewContext, memory.NewSessionBuilder(provider), nil)
	if err != nil {
		log.Fatalf("❌ banco de teste: %v", err)
	}
	log.Printf("✅ banco de teste em memória em %s — TEST_DSN='root:@tcp(%s)/%s'", addr, addr, *dbName)
	log.Printf("⚠️  não é MySQL nem MariaDB de verdade: ver o aviso no topo de scripts/testdb/main.go")
	if err := s.Start(); err != nil {
		log.Fatalf("❌ banco de teste: %v", err)
	}
}

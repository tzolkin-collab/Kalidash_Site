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
	"flag"
	"fmt"
	"log"

	sqle "github.com/dolthub/go-mysql-server"
	"github.com/dolthub/go-mysql-server/memory"
	"github.com/dolthub/go-mysql-server/server"
	"github.com/dolthub/go-mysql-server/sql"
)

func main() {
	port := flag.Int("port", 3391, "porta onde escutar")
	dbName := flag.String("db", "kalidash_test", "nome do banco a criar")
	flag.Parse()

	provider := memory.NewDBProvider(memory.NewDatabase(*dbName))
	engine := sqle.NewDefault(provider)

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

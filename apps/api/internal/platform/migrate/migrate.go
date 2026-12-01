// Package migrate é o jeito único de evoluir o esquema na subida: acrescentar coluna ou índice que falta e afrouxar
// NOT NULL. Antes havia cinco versões (laço com information_schema no CRM e nos funis, dois laços inline no login,
// consulta inline nos projetos conectados e "ALTER e ignore Duplicate column" no blog e no valor da oportunidade), e
// os módulos de internal/ não alcançavam o columnExists do main.
//
// Tudo é aditivo e idempotente: confere antes de alterar, nunca apaga coluna nem dado.
package migrate

import (
	"database/sql"
	"fmt"
	"strings"
)

// Column é uma coluna a garantir: DDL é o tipo e o resto da definição ("VARCHAR(64) NULL", "TEXT NULL AFTER body").
type Column struct{ Table, Name, DDL string }

// Index é um índice a garantir; Cols é a lista entre parênteses ("email" ou "pipelineId, stageId").
type Index struct {
	Table, Name, Cols string
	Unique            bool
}

// name tira as crases ("`Lead`" vira "Lead") para consultar o information_schema.
func name(table string) string { return strings.Trim(table, "`") }

// quoted devolve o nome entre crases para o DDL (Lead é palavra reservada em algumas versões).
func quoted(table string) string { return "`" + name(table) + "`" }

// ColumnExists diz se a coluna existe no banco atual.
func ColumnExists(db *sql.DB, table, col string) (bool, error) {
	var n int
	err := db.QueryRow(`SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, name(table), col).Scan(&n)
	return n > 0, err
}

// IndexExists diz se o índice existe na tabela.
func IndexExists(db *sql.DB, table, index string) (bool, error) {
	var n int
	err := db.QueryRow(`SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`, name(table), index).Scan(&n)
	return n > 0, err
}

// AddColumn acrescenta a coluna se ela faltar. added diz se foi criada agora (para um preenchimento inicial, que
// assim roda uma vez só).
func AddColumn(db *sql.DB, c Column) (added bool, err error) {
	ok, err := ColumnExists(db, c.Table, c.Name)
	if err != nil {
		return false, fmt.Errorf("não consegui ler %s.%s: %w", name(c.Table), c.Name, err)
	}
	if ok {
		return false, nil
	}
	if _, err := db.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s %s", quoted(c.Table), c.Name, c.DDL)); err != nil {
		return false, fmt.Errorf("não consegui adicionar %s.%s: %w", name(c.Table), c.Name, err)
	}
	return true, nil
}

// AddColumns garante todas, parando no primeiro erro.
func AddColumns(db *sql.DB, cols ...Column) error {
	for _, c := range cols {
		if _, err := AddColumn(db, c); err != nil {
			return err
		}
	}
	return nil
}

// AddIndexes cria os índices que faltam, parando no primeiro erro.
func AddIndexes(db *sql.DB, idx ...Index) error {
	for _, ix := range idx {
		ok, err := IndexExists(db, ix.Table, ix.Name)
		if err != nil {
			return fmt.Errorf("não consegui ler o índice %s: %w", ix.Name, err)
		}
		if ok {
			continue
		}
		kind := "INDEX"
		if ix.Unique {
			kind = "UNIQUE INDEX"
		}
		if _, err := db.Exec(fmt.Sprintf("CREATE %s %s ON %s (%s)", kind, ix.Name, quoted(ix.Table), ix.Cols)); err != nil {
			return fmt.Errorf("não consegui criar o índice %s: %w", ix.Name, err)
		}
	}
	return nil
}

// MakeNullable troca a definição da coluna (ddl com NULL) só enquanto ela ainda for NOT NULL.
func MakeNullable(db *sql.DB, table, col, ddl string) error {
	var nullable string
	err := db.QueryRow(`SELECT IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, name(table), col).Scan(&nullable)
	if err != nil {
		return fmt.Errorf("não consegui ler %s.%s: %w", name(table), col, err)
	}
	if !strings.EqualFold(nullable, "NO") {
		return nil
	}
	if _, err := db.Exec(fmt.Sprintf("ALTER TABLE %s MODIFY %s %s", quoted(table), col, ddl)); err != nil {
		return fmt.Errorf("não consegui permitir NULL em %s.%s: %w", name(table), col, err)
	}
	return nil
}

// Package settings guarda configurações de linha única (uma tabela com a linha id = 'global' e colunas de
// texto), como os textos do topo do blog e da tela de código dos Materiais. Cada módulo diz a tabela e as
// colunas; ler e salvar (upsert) é igual para todos.
package settings

import (
	"database/sql"
	"errors"
	"strings"
)

// GlobalID é o id da única linha da tabela.
const GlobalID = "global"

// Singleton é uma tabela de configuração. Table e Columns são constantes do código, nunca vêm de fora.
type Singleton struct {
	DB      *sql.DB
	Table   string
	Columns []string
}

// Load lê as colunas, na ordem de Columns, para dst. found=false (sem erro) quando a linha ainda não existe e
// dst fica como estava.
func (s Singleton) Load(dst ...*string) (found bool, err error) {
	args := make([]any, len(dst))
	for i, d := range dst {
		args[i] = d
	}
	err = s.DB.QueryRow(`SELECT `+strings.Join(s.Columns, ", ")+` FROM `+s.Table+` WHERE id = ?`, GlobalID).Scan(args...)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

// Save grava os valores, na ordem de Columns, criando a linha se ela não existir.
func (s Singleton) Save(vals ...string) error {
	_, err := s.DB.Exec(s.upsertSQL(), s.upsertArgs(vals)...)
	return err
}

func (s Singleton) upsertSQL() string {
	marks := strings.TrimSuffix(strings.Repeat("?, ", len(s.Columns)), ", ")
	sets := make([]string, len(s.Columns))
	for i, c := range s.Columns {
		sets[i] = c + " = VALUES(" + c + ")"
	}
	return `INSERT INTO ` + s.Table + ` (id, ` + strings.Join(s.Columns, ", ") + `) VALUES (?, ` + marks + `)
		ON DUPLICATE KEY UPDATE ` + strings.Join(sets, ", ")
}

func (s Singleton) upsertArgs(vals []string) []any {
	args := make([]any, 0, len(vals)+1)
	args = append(args, GlobalID)
	for _, v := range vals {
		args = append(args, v)
	}
	return args
}

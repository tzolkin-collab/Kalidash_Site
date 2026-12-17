// Package dbx tem as ajudas de banco usadas por vários módulos: ids, colunas JSON e texto que vira NULL.
package dbx

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"sync/atomic"
	"time"
)

var idCounter atomic.Uint64

// NewID gera ids únicos e lexicograficamente monotônicos (nanossegundo + contador com zero-padding): "<prefixo>-<número>".
func NewID(prefix string) string {
	return fmt.Sprintf("%s-%d%03d", prefix, time.Now().UnixNano(), idCounter.Add(1)%1000)
}

// JSONOrNull guarda nil/vazio como NULL e o resto como JSON.
func JSONOrNull(v any) any {
	b, err := json.Marshal(v)
	if err != nil || string(b) == "null" || string(b) == "[]" || string(b) == "{}" {
		return nil
	}
	return b
}

// DecodeJSON lê uma coluna JSON; vazia ou inválida devolve def.
func DecodeJSON[T any](raw []byte, def T) T {
	if len(raw) == 0 {
		return def
	}
	var out T
	if err := json.Unmarshal(raw, &out); err != nil {
		return def
	}
	return out
}

// NullStr guarda texto vazio como NULL.
func NullStr(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// Execer é o que *sql.DB e *sql.Tx têm em comum: quem recebe um Execer funciona dentro ou fora de transação.
type Execer interface {
	Exec(query string, args ...any) (sql.Result, error)
	Query(query string, args ...any) (*sql.Rows, error)
}

// SplitStatements quebra um script SQL em comandos (separados por ";" no fim da linha).
func SplitStatements(sqlText string) []string {
	var out []string
	for _, s := range strings.Split(sqlText, ";\n") {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}

// IDRe é o formato aceito para ids vindos de fora (rota ou corpo).
var IDRe = regexp.MustCompile(`^[A-Za-z0-9:_.-]{1,128}$`)

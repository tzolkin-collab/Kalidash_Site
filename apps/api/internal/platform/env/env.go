// Package env lê variáveis de ambiente com valor padrão.
package env

import (
	"os"
	"strconv"
)

// Int devolve a variável como inteiro positivo, ou def se ela faltar ou for inválida.
func Int(name string, def int) int {
	if n, err := strconv.Atoi(os.Getenv(name)); err == nil && n > 0 {
		return n
	}
	return def
}

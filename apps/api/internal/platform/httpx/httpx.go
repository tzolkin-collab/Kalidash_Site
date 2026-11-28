// Package httpx é o jeito único de responder nas rotas da API: JSON, erro no formato {"error": "..."} e a
// tradução dos erros comuns (não encontrado, conflito, chave duplicada) para o status certo.
package httpx

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"strings"

	"github.com/go-sql-driver/mysql"
)

// Erros que qualquer módulo pode devolver; Err traduz para 404 e 409.
var (
	ErrNotFound = errors.New("não encontrado")
	ErrConflict = errors.New("conflito")
)

// JSON escreve body como JSON com o status dado.
func JSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// Error responde {"error": msg}.
func Error(w http.ResponseWriter, status int, msg string) {
	JSON(w, status, map[string]string{"error": msg})
}

// MethodNotAllowed responde 405 no formato padrão.
func MethodNotAllowed(w http.ResponseWriter) {
	Error(w, http.StatusMethodNotAllowed, "método não permitido")
}

// IsDuplicateKey diz se o erro do MySQL é de chave única repetida (1062).
func IsDuplicateKey(err error) bool {
	if err == nil {
		return false
	}
	var my *mysql.MySQLError
	if errors.As(err, &my) {
		return my.Number == 1062
	}
	m := err.Error()
	return strings.Contains(m, "Error 1062") || strings.Contains(m, "Duplicate entry")
}

// Err traduz um erro de serviço para a resposta: chave duplicada e ErrConflict viram 409, ErrNotFound vira 404
// e o resto vira 500 (o detalhe vai só para o log; quem chamou recebe "erro interno").
func Err(w http.ResponseWriter, err error) {
	switch {
	case IsDuplicateKey(err):
		Error(w, http.StatusConflict, "já existe um registro com este id")
	case errors.Is(err, ErrNotFound):
		Error(w, http.StatusNotFound, "não encontrado")
	case errors.Is(err, ErrConflict):
		Error(w, http.StatusConflict, err.Error())
	default:
		log.Println("❌ api:", err)
		Error(w, http.StatusInternalServerError, "erro interno")
	}
}

// ClientIP: atrás do proxy (EasyPanel/Traefik) o IP real vem em X-Forwarded-For.
func ClientIP(r *http.Request) string {
	if xf := r.Header.Get("X-Forwarded-For"); xf != "" {
		return strings.TrimSpace(strings.Split(xf, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

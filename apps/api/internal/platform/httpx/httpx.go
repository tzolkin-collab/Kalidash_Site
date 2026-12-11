// Package httpx é o jeito único de responder nas rotas da API: JSON, erro no formato {"error": "..."} e a
// tradução dos erros comuns (não encontrado, conflito, chave duplicada) para o status certo.
package httpx

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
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

// trustedProxyHops diz quantos proxies reversos confiáveis (ex.: Traefik/EasyPanel = 1) ficam na frente da API.
// Com TRUSTED_PROXY_HOPS=0, ignora X-Forwarded-For e usa apenas RemoteAddr.
func trustedProxyHops() int {
	raw := strings.TrimSpace(os.Getenv("TRUSTED_PROXY_HOPS"))
	if raw == "" {
		return 1
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 0 {
		return 1
	}
	return n
}

// ClientIP devolve o IP do cliente considerando o número de proxies confiáveis (TRUSTED_PROXY_HOPS, padrão 1).
// Lê X-Forwarded-For da direita para a esquerda para impedir que um cliente forje IPs no início do cabeçalho
// e burle os limitadores de taxa.
func ClientIP(r *http.Request) string {
	hops := trustedProxyHops()
	if hops > 0 {
		if xf := r.Header.Get("X-Forwarded-For"); xf != "" {
			var parts []string
			for _, p := range strings.Split(xf, ",") {
				if p = strings.TrimSpace(p); p != "" {
					parts = append(parts, p)
				}
			}
			if len(parts) > 0 {
				idx := len(parts) - hops
				if idx < 0 {
					idx = 0
				}
				return parts[idx]
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

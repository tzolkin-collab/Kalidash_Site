// Package identity é o contrato do login com o resto da API: quem é a pessoa (ou o token) desta requisição e quais
// escopos ela tem. O login (sessão, tokens, OAuth do MCP) grava; os módulos só leem. Assim nenhum módulo depende de
// como o login funciona.
package identity

import (
	"context"
	"net/http"
	"strings"

	"kalidash-logs/internal/platform/dbx"
)

// Member é quem fez a requisição: uma pessoa da equipe ou um token de API (ID "token:...").
type Member struct {
	ID         string        `json:"id"`
	Email      string        `json:"email"`
	Name       string        `json:"name"`
	AvatarURL  string        `json:"avatarUrl,omitempty"`
	Role       string        `json:"role"`
	Active     bool          `json:"active"`
	Status     string        `json:"status"`
	LastAccess *dbx.FlexTime `json:"lastAccess,omitempty"`
	GoogleSub  string        `json:"-"`
	Root       bool          `json:"root,omitempty"`
	// Escopos: extras somam ao preset do perfil, removidos tiram dele; Scopes são os efetivos.
	Extra  []string `json:"scopesExtra"`
	Denied []string `json:"scopesDenied"`
	Scopes []string `json:"scopes"`
	// PersonID: num agente conectado por OAuth (ID "oauth:..."), a pessoa da equipe que autorizou. É ela a dona dos
	// registros nos escopos "só os dele" (leads:own, opportunities:own). Vazio para pessoas e tokens.
	PersonID string `json:"-"`
}

// Self é quem conta como dono dos registros: a pessoa por trás do agente, ou o próprio ID.
func (m Member) Self() string {
	if m.PersonID != "" {
		return m.PersonID
	}
	return m.ID
}

type ctxKey struct{}

// From devolve quem está logado nesta requisição. Sem login (AUTH_API desligado) devolve (_, false).
func From(r *http.Request) (Member, bool) {
	m, ok := r.Context().Value(ctxKey{}).(Member)
	return m, ok
}

// With grava quem está logado no contexto (só o middleware de login chama).
func With(ctx context.Context, m Member) context.Context {
	return context.WithValue(ctx, ctxKey{}, m)
}

// HasScope diz se a lista tem o escopo.
func HasScope(have []string, want string) bool {
	for _, s := range have {
		if s == want {
			return true
		}
	}
	return false
}

// IsToken diz se quem chamou é um token de API (e não uma pessoa).
func IsToken(m Member) bool { return strings.HasPrefix(m.ID, "token:") }

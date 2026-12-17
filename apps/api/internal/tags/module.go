package tags

import (
	"database/sql"
	"net/http"
)

// Deps é o que as tags precisam da aplicação.
type Deps struct {
	// Wrap envolve cada rota (CORS e login do main).
	Wrap func(http.HandlerFunc) http.HandlerFunc
}

// Module é o cadastro de tags (perfil, evento e geral) usadas em leads e oportunidades.
type Module struct {
	db   *sql.DB
	deps Deps
}

// New monta o módulo.
func New(db *sql.DB, deps Deps) *Module {
	if deps.Wrap == nil {
		deps.Wrap = func(h http.HandlerFunc) http.HandlerFunc { return h }
	}
	return &Module{db: db, deps: deps}
}

// EnsureSchema cria a tabela Tag.
func (mod *Module) EnsureSchema() { mod.ensureTagSchema() }

// Register liga /api/tags e /api/tags/{id}.
func (mod *Module) Register(mux *http.ServeMux) { mod.registerTagRoutes(mux) }

// Tables são as tabelas do módulo.
var Tables = []string{"Tag", "TagCategory"}

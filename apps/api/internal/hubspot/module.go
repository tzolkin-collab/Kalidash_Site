package hubspot

import (
	"database/sql"
	"net/http"
	"time"
)

// Deps é o que o módulo precisa da aplicação.
type Deps struct {
	// Wrap envolve cada rota (CORS e login do main).
	Wrap func(http.HandlerFunc) http.HandlerFunc
	// Actor diz quem pediu a sincronização (para o log).
	Actor func(*http.Request) string
	// Backfill põe na fila todos os leads e clientes do CRM (Enqueue) e devolve quantos entraram.
	Backfill func(now time.Time) (int, error)
}

// Module é a integração com o HubSpot: fila de contatos (outbox), worker, status, reenvio e e-mails de marketing.
type Module struct {
	db   *sql.DB
	deps Deps
}

// New monta o módulo. Dependências não informadas viram versões que não fazem nada.
func New(db *sql.DB, deps Deps) *Module {
	if deps.Wrap == nil {
		deps.Wrap = func(h http.HandlerFunc) http.HandlerFunc { return h }
	}
	if deps.Actor == nil {
		deps.Actor = func(*http.Request) string { return "?" }
	}
	if deps.Backfill == nil {
		deps.Backfill = func(time.Time) (int, error) { return 0, nil }
	}
	return &Module{db: db, deps: deps}
}

// EnsureSchema cria a tabela HubspotJob.
func (mod *Module) EnsureSchema() { mod.ensureHubspotSchema() }

// Register liga as rotas /api/hubspot/* (com o HubSpot conectado).
func (mod *Module) Register(mux *http.ServeMux) { mod.registerHubspotRoutes(mux) }

// RegisterStatus liga só o status, que responde {configured:false} quando o HubSpot não está conectado.
func (mod *Module) RegisterStatus(mux *http.ServeMux) {
	mux.HandleFunc("/api/hubspot/status", mod.deps.Wrap(mod.handleHubspotStatus))
}

// StartWorker liga o worker da fila em segundo plano.
func (mod *Module) StartWorker() { mod.startHubspotWorker() }

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"HubspotJob"}

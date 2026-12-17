package materials

import (
	"database/sql"
	"net/http"
	"time"

	"kalidash-logs/internal/platform/ratelimit"
	"kalidash-logs/internal/platform/storage"
)

// Deps é o que o módulo precisa da aplicação. O main monta e passa; os testes passam versões falsas.
type Deps struct {
	// Wrap envolve cada rota (CORS e login do main).
	Wrap func(http.HandlerFunc) http.HandlerFunc
	// Actor diz quem fez a requisição (para o histórico e os logs).
	Actor func(*http.Request) string
	// NotifySite pede ao site para regenerar estas páginas.
	NotifySite func(paths []string)
	// Allow aplica o limite de requisições por chave (ex.: "upload:"+IP) por minuto.
	Allow func(key string, perMinute int) bool
	// Uploader devolve onde subir os arquivos; nil = upload desligado.
	Uploader func() storage.Uploader
	// Granted diz se o comprovante da inscrição no banner de um artigo (lista da newsletter) pediu este material.
	Granted func(token, material string) (bool, error)
	// FormExists diz se o formulário escolhido para um material existe (internal/siteforms).
	FormExists func(id string) (bool, error)
}

// Module são os Materiais: páginas de entrega no site, tela de código e uploads.
type Module struct {
	db   *sql.DB
	deps Deps
	// unlockFails: códigos errados no último minuto, no site inteiro (materials.go, unlockFailuresPerMinute).
	unlockFails *ratelimit.Window
	now         func() time.Time
}

// New monta o módulo. Dependências não informadas viram versões que não fazem nada.
func New(db *sql.DB, deps Deps) *Module {
	if deps.Wrap == nil {
		deps.Wrap = func(h http.HandlerFunc) http.HandlerFunc { return h }
	}
	if deps.Actor == nil {
		deps.Actor = func(*http.Request) string { return "?" }
	}
	if deps.NotifySite == nil {
		deps.NotifySite = func([]string) {}
	}
	if deps.Allow == nil {
		deps.Allow = func(string, int) bool { return true }
	}
	if deps.Uploader == nil {
		deps.Uploader = func() storage.Uploader { return nil }
	}
	if deps.Granted == nil {
		deps.Granted = func(string, string) (bool, error) { return false, nil }
	}
	if deps.FormExists == nil {
		deps.FormExists = func(id string) (bool, error) { return id == "", nil }
	}
	return &Module{db: db, deps: deps, unlockFails: ratelimit.New(time.Minute), now: time.Now}
}

// EnsureSchema cria as tabelas Material, MaterialSettings e MaterialGrant se não existirem.
func (mod *Module) EnsureSchema() { mod.ensureMaterialSchema() }

// Register liga as rotas do admin e as públicas.
func (mod *Module) Register(mux *http.ServeMux) { mod.registerMaterialRoutes(mux) }

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"Material", "MaterialSettings", "MaterialGrant", "MaterialCode"}

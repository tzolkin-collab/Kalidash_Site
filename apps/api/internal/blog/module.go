package blog

import (
	"database/sql"
	"net/http"

	"kalidash-logs/internal/platform/storage"
)

// Deps é o que o blog precisa da aplicação. O main monta e passa; os testes passam versões falsas.
type Deps struct {
	// Wrap envolve cada rota (CORS e login do main).
	Wrap func(http.HandlerFunc) http.HandlerFunc
	// Actor é o nome de quem editou (vai para updatedBy do artigo).
	Actor func(*http.Request) string
	// NotifySite pede ao site para regenerar estas páginas.
	NotifySite func(paths []string)
	// NotifySiteTags pede ao site para buscar de novo os dados com estas tags (ex.: os textos do blog).
	NotifySiteTags func(tags []string)
	// Allow aplica o limite de requisições por chave (ex.: "upload:"+IP) por minuto.
	Allow func(key string, perMinute int) bool
	// Uploader devolve onde subir as imagens; nil = upload desligado.
	Uploader func() storage.Uploader
}

// Module é o blog: artigos, categorias, textos do topo e upload de imagens.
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
		deps.Actor = func(*http.Request) string { return "Equipe" }
	}
	if deps.NotifySite == nil {
		deps.NotifySite = func([]string) {}
	}
	if deps.NotifySiteTags == nil {
		deps.NotifySiteTags = func([]string) {}
	}
	if deps.Allow == nil {
		deps.Allow = func(string, int) bool { return true }
	}
	if deps.Uploader == nil {
		deps.Uploader = func() storage.Uploader { return nil }
	}
	return &Module{db: db, deps: deps}
}

// EnsureSchema cria as tabelas do blog e os padrões (textos do topo, categorias iniciais).
func (mod *Module) EnsureSchema() {
	mod.ensureBlogSchema()
	mod.ensureTextsSchema()
}

// Register liga as rotas do blog.
func (mod *Module) Register(mux *http.ServeMux) {
	mux.HandleFunc("/api/blog/articles", mod.deps.Wrap(mod.handleBlogArticles))
	mux.HandleFunc("/api/blog/article", mod.deps.Wrap(mod.handleBlogArticleBySlug))
	mux.HandleFunc("/api/blog/slug-available", mod.deps.Wrap(mod.handleBlogSlugAvailable))
	mux.HandleFunc("/api/blog/upload", mod.deps.Wrap(mod.handleBlogUpload))
	mux.HandleFunc("/api/blog/image-source", mod.deps.Wrap(mod.handleBlogImageSource))
	mux.HandleFunc("/api/blog/settings", mod.deps.Wrap(mod.handleBlogSettings))
	mux.HandleFunc("/api/blog/categories", mod.deps.Wrap(mod.handleBlogCategories))
	mux.HandleFunc("/api/blog/texts", mod.deps.Wrap(mod.handleBlogTexts))
}

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"Article", "BlogSettings", "BlogCategory", "ArticleSlugHistory", "BlogTextSettings"}

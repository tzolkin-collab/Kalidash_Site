// Package siteforms guarda as perguntas e os textos dos formulários que o site desenha (diagnóstico, inscrição na
// newsletter, código do material, dados antes de abrir um material). O admin edita em Formulários; o site lê a rota pública de cada formulário e cai
// nos padrões do catálogo (catalog.go) quando a API não responde, então um formulário nunca some por falha de
// leitura.
//
// Rotas do admin (conteúdo do site, como o blog: ler = blog:read, gravar = blog:write):
//
//	GET /api/forms · GET/PUT/DELETE /api/forms/{id}   (DELETE = voltar ao padrão)
//
// Rota pública (o site, sem login): GET /api/public/forms/{id}
package siteforms

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/textconf"
)

// CacheTag é a tag do fetch dos formulários no site; salvar avisa o site por ela.
const CacheTag = "site-forms"

// Deps é o que o módulo precisa da aplicação.
type Deps struct {
	Wrap           func(http.HandlerFunc) http.HandlerFunc
	Actor          func(*http.Request) string
	NotifySiteTags func(tags []string)
}

// Module são os formulários do site.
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
	if deps.NotifySiteTags == nil {
		deps.NotifySiteTags = func([]string) {}
	}
	return &Module{db: db, deps: deps}
}

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"SiteFormConfig"}

// EnsureSchema cria a tabela (uma linha por formulário personalizado; sem linha = padrão).
func (mod *Module) EnsureSchema() {
	if _, err := mod.db.Exec(`CREATE TABLE IF NOT EXISTS SiteFormConfig (
		id VARCHAR(40) NOT NULL PRIMARY KEY,
		config MEDIUMTEXT NOT NULL,
		updatedAt DATETIME NOT NULL,
		updatedBy VARCHAR(160) NULL
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`); err != nil {
		log.Fatal("❌ Erro ao criar tabela SiteFormConfig:", err)
	}
}

// Register liga as rotas.
func (mod *Module) Register(mux *http.ServeMux) {
	mux.HandleFunc("/api/forms", mod.deps.Wrap(mod.handleList))
	mux.HandleFunc("/api/forms/{id}", mod.deps.Wrap(mod.handleForm))
	mux.HandleFunc("/api/public/forms/{id}", mod.deps.Wrap(mod.handlePublic))
}

// stored é o que fica na coluna config. nil em Fields = as perguntas padrão.
type stored struct {
	Fields []Field         `json:"fields,omitempty"`
	Texts  textconf.Values `json:"texts,omitempty"`
}

type record struct {
	stored
	found     bool
	UpdatedAt *time.Time
	UpdatedBy string
}

func (mod *Module) load(id string) (record, error) {
	var raw string
	var at time.Time
	var by sql.NullString
	err := mod.db.QueryRow(`SELECT config, updatedAt, updatedBy FROM SiteFormConfig WHERE id = ?`, id).Scan(&raw, &at, &by)
	if errors.Is(err, sql.ErrNoRows) {
		return record{}, nil
	}
	if err != nil {
		return record{}, err
	}
	rec := record{found: true, UpdatedAt: &at, UpdatedBy: by.String}
	if err := json.Unmarshal([]byte(raw), &rec.stored); err != nil {
		log.Printf("⚠️ Formulário %s: configuração ilegível, fica o padrão: %v", id, err)
		rec.stored = stored{}
	}
	return rec, nil
}

// View é um formulário como o admin vê: o que vale, os padrões e as regras.
type View struct {
	Definition
	Fields     []Field         `json:"fields"`
	Texts      textconf.Values `json:"texts"`
	TextDefs   []textconf.Def  `json:"textDefs"`
	FieldTypes any             `json:"fieldTypes"`
	Defaults   struct {
		Fields []Field         `json:"fields"`
		Texts  textconf.Values `json:"texts"`
	} `json:"defaults"`
	Customized bool       `json:"customized"`
	UpdatedAt  *time.Time `json:"updatedAt,omitempty"`
	UpdatedBy  string     `json:"updatedBy,omitempty"`
}

func view(def Definition, rec record) View {
	v := View{Definition: def, Fields: mergeFields(def, rec.Fields), Texts: textconf.Merge(def.TextDefs, rec.Texts),
		TextDefs: def.TextDefs, FieldTypes: FieldTypes, Customized: rec.found, UpdatedAt: rec.UpdatedAt, UpdatedBy: rec.UpdatedBy}
	v.Defaults.Fields = mergeFields(def, nil)
	v.Defaults.Texts = textconf.Defaults(def.TextDefs)
	return v
}

// Public é o que o site recebe.
type Public struct {
	ID     string          `json:"id"`
	Steps  int             `json:"steps"`
	Fields []Field         `json:"fields"`
	Texts  textconf.Values `json:"texts"`
}

// Load devolve o formulário como o site vê (perguntas à mostra e textos com os padrões).
func (mod *Module) Load(id string) (Public, bool, error) {
	def, ok := Find(id)
	if !ok {
		return Public{}, false, nil
	}
	rec, err := mod.load(id)
	if err != nil {
		return Public{}, true, err
	}
	return Public{ID: def.ID, Steps: def.Steps, Fields: visible(mergeFields(def, rec.Fields)), Texts: textconf.Merge(def.TextDefs, rec.Texts)}, true, nil
}

func (mod *Module) handleList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	out := []View{}
	for _, def := range Catalog {
		rec, err := mod.load(def.ID)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		out = append(out, view(def, rec))
	}
	httpx.JSON(w, http.StatusOK, out)
}

func notFound(w http.ResponseWriter) {
	httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "formulário não encontrado"})
}

func (mod *Module) handleForm(w http.ResponseWriter, r *http.Request) {
	def, ok := Find(r.PathValue("id"))
	if !ok {
		notFound(w)
		return
	}
	switch r.Method {
	case http.MethodGet:
		rec, err := mod.load(def.ID)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, view(def, rec))
	case http.MethodPut:
		mod.save(w, r, def)
	case http.MethodDelete:
		if _, err := mod.db.Exec(`DELETE FROM SiteFormConfig WHERE id = ?`, def.ID); err != nil {
			httpx.Err(w, err)
			return
		}
		log.Printf("AUTH: %s voltou o formulário %s ao padrão", mod.deps.Actor(r), def.ID)
		mod.deps.NotifySiteTags([]string{CacheTag})
		httpx.JSON(w, http.StatusOK, view(def, record{}))
	default:
		httpx.MethodNotAllowed(w)
	}
}

// save grava o formulário. Fields ou Texts que não vierem ficam como estavam (o agente pode mandar só os textos).
func (mod *Module) save(w http.ResponseWriter, r *http.Request, def Definition) {
	r.Body = http.MaxBytesReader(w, r.Body, 128<<10)
	var in struct {
		Fields *[]Field         `json:"fields"`
		Texts  *textconf.Values `json:"texts"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "formulário inválido"})
		return
	}
	rec, err := mod.load(def.ID)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	next := rec.stored
	if in.Fields != nil {
		fields, msg := cleanFields(def, *in.Fields)
		if msg != "" {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		next.Fields = fields
	}
	if in.Texts != nil {
		texts, msg := textconf.Clean(def.TextDefs, *in.Texts)
		if msg != "" {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		next.Texts = texts
	}
	merged := mergeFields(def, next.Fields)
	if s := emptyStep(def, merged); s > 0 {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "a etapa " + strconv.Itoa(s) + " ficou sem nenhuma pergunta à mostra"})
		return
	}
	// Guarda a lista inteira já com as regras (ordem, etapas): o que o admin viu é o que fica.
	next.Fields = merged
	raw, _ := json.Marshal(next)
	now := time.Now()
	actor := mod.deps.Actor(r)
	if _, err := mod.db.Exec(`INSERT INTO SiteFormConfig (id, config, updatedAt, updatedBy) VALUES (?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE config = VALUES(config), updatedAt = VALUES(updatedAt), updatedBy = VALUES(updatedBy)`,
		def.ID, string(raw), now, actor); err != nil {
		httpx.Err(w, err)
		return
	}
	log.Printf("AUTH: %s alterou o formulário %s", actor, def.ID)
	mod.deps.NotifySiteTags([]string{CacheTag})
	httpx.JSON(w, http.StatusOK, view(def, record{stored: next, found: true, UpdatedAt: &now, UpdatedBy: actor}))
}

func (mod *Module) handlePublic(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	p, ok, err := mod.Load(r.PathValue("id"))
	if !ok {
		notFound(w)
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

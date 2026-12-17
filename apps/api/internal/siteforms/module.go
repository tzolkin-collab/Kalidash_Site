// Package siteforms guarda as perguntas e os textos dos formulários que o site desenha (diagnóstico, inscrição na
// newsletter, código do material, dados antes de abrir um material). O admin edita em Formulários; o site lê a rota pública de cada formulário e cai
// nos padrões do catálogo (catalog.go) quando a API não responde, então um formulário nunca some por falha de
// leitura.
//
// Rotas do admin (conteúdo do site, como o blog: ler = blog:read, gravar = blog:write):
//
//	GET /api/forms · GET/PUT/DELETE /api/forms/{id}   (DELETE = voltar ao padrão; no formulário criado aqui, excluir)
//	POST /api/forms   cria um formulário de material (nome e, se quiser, de qual copiar)
//
// Formulários criados no admin (03/12): cópias do "Material" com nome próprio (id "mf_" + 8 caracteres), para um
// material pedir perguntas diferentes de outro. O material escolhe o formulário dele (internal/materials, formId);
// formulário excluído: o material volta para o padrão.
//
// Rota pública (o site, sem login): GET /api/public/forms/{id}
package siteforms

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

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
	// Name e CreatedAt: só nos formulários criados no admin.
	Name      string     `json:"name,omitempty"`
	CreatedAt *time.Time `json:"createdAt,omitempty"`
	// Skip: a regra de pular (SkipOff, SkipFull, SkipContact), nos formulários de material.
	Skip string `json:"skip,omitempty"`
	// Steps: quantas etapas valem, nos formulários em etapas (0 = as do catálogo).
	Steps int `json:"steps,omitempty"`
}

// customIDRe é o id de um formulário criado no admin.
var customIDRe = regexp.MustCompile(`^mf_[a-z0-9]{8}$`)

// IsCustomID diz se o id tem o formato de um formulário criado no admin.
func IsCustomID(id string) bool { return customIDRe.MatchString(id) }

const (
	maxCustomForms = 40
	maxFormName    = 80
)

func validSkip(s string) bool { return s == SkipOff || s == SkipFull || s == SkipContact }

// resolve acha o formulário pelo id: do catálogo ou criado no admin (que só existe se tiver linha gravada).
func (mod *Module) resolve(id string) (Definition, record, bool, error) {
	def, ok := Find(id)
	if !ok && !IsCustomID(id) {
		return Definition{}, record{}, false, nil
	}
	rec, err := mod.load(id)
	if err != nil {
		return Definition{}, record{}, true, err
	}
	if !ok {
		if !rec.found {
			return Definition{}, record{}, false, nil
		}
		def = customDef(id, rec.Name)
	}
	return withSteps(def, rec.Steps), rec, true, nil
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
	// SkipAllowed: o formulário abre material e aceita a regra de pular; Skip é a regra que vale.
	SkipAllowed bool   `json:"skipAllowed"`
	Skip        string `json:"skip"`
}

func skipOf(def Definition, rec record) string {
	if !def.materialKind() || !validSkip(rec.Skip) {
		return SkipOff
	}
	return rec.Skip
}

func view(def Definition, rec record) View {
	v := View{Definition: def, Fields: mergeFields(def, rec.Fields), Texts: textconf.Merge(def.TextDefs, rec.Texts),
		TextDefs: def.TextDefs, FieldTypes: FieldTypes, Customized: rec.found, UpdatedAt: rec.UpdatedAt, UpdatedBy: rec.UpdatedBy,
		SkipAllowed: def.materialKind(), Skip: skipOf(def, rec)}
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
	// Skip: nos formulários de material, quem já deixou os dados em outro formulário do site não preenche de novo.
	Skip string `json:"skip,omitempty"`
}

// Load devolve o formulário como o site vê (perguntas à mostra e textos com os padrões). Formulário criado no admin
// que foi excluído: vale o "Material" padrão, para o material que o usava continuar abrindo.
func (mod *Module) Load(id string) (Public, bool, error) {
	def, rec, ok, err := mod.resolve(id)
	if err != nil {
		return Public{}, true, err
	}
	if !ok {
		if !IsCustomID(id) {
			return Public{}, false, nil
		}
		return mod.Load(BaseMaterial)
	}
	return Public{ID: def.ID, Steps: def.Steps, Fields: visible(mergeFields(def, rec.Fields)), Texts: textconf.Merge(def.TextDefs, rec.Texts), Skip: skipOf(def, rec)}, true, nil
}

// Skip devolve a regra de pular do formulário de um material (id vazio ou desconhecido = o "Material" padrão).
func (mod *Module) Skip(id string) (string, error) {
	if id == "" {
		id = BaseMaterial
	}
	p, ok, err := mod.Load(id)
	if err != nil || !ok {
		return SkipOff, err
	}
	return p.Skip, nil
}

// Exists diz se o formulário pode ser escolhido por um material: o padrão ("") ou um criado no admin que ainda existe.
func (mod *Module) Exists(id string) (bool, error) {
	if id == "" || id == BaseMaterial {
		return true, nil
	}
	if !IsCustomID(id) {
		return false, nil
	}
	rec, err := mod.load(id)
	return rec.found, err
}

// customIDs: os formulários criados no admin, do mais antigo para o mais novo.
func (mod *Module) customIDs() ([]string, error) {
	rows, err := mod.db.Query(`SELECT id FROM SiteFormConfig WHERE id LIKE 'mf\\_%'`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		if IsCustomID(id) {
			ids = append(ids, id)
		}
	}
	return ids, rows.Err()
}

// loadAll carrega todas as linhas de SiteFormConfig em uma única consulta (elimina N+1 no handleList).
func (mod *Module) loadAll() (map[string]record, error) {
	rows, err := mod.db.Query(`SELECT id, config, updatedAt, updatedBy FROM SiteFormConfig`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	all := map[string]record{}
	for rows.Next() {
		var id, raw string
		var at time.Time
		var by sql.NullString
		if err := rows.Scan(&id, &raw, &at, &by); err != nil {
			return nil, err
		}
		atCopy := at
		rec := record{found: true, UpdatedAt: &atCopy, UpdatedBy: by.String}
		if err := json.Unmarshal([]byte(raw), &rec.stored); err != nil {
			log.Printf("⚠️ Formulário %s: configuração ilegível, fica o padrão: %v", id, err)
			rec.stored = stored{}
		}
		all[id] = rec
	}
	return all, rows.Err()
}

func (mod *Module) handleList(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		mod.create(w, r)
		return
	}
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	all, err := mod.loadAll()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	out := make([]View, 0, len(Catalog))
	for _, def := range Catalog {
		rec := all[def.ID]
		out = append(out, view(withSteps(def, rec.Steps), rec))
	}
	custom := []View{}
	created := map[string]time.Time{}
	for id, rec := range all {
		if !IsCustomID(id) {
			continue
		}
		def := withSteps(customDef(id, rec.Name), rec.Steps)
		if rec.CreatedAt != nil {
			created[id] = *rec.CreatedAt
		}
		custom = append(custom, view(def, rec))
	}
	sort.SliceStable(custom, func(i, j int) bool { return created[custom[i].ID].Before(created[custom[j].ID]) })
	httpx.JSON(w, http.StatusOK, append(out, custom...))
}

func cleanName(s string) (string, string) {
	s = strings.Join(strings.Fields(s), " ")
	switch {
	case s == "":
		return "", "dê um nome ao formulário"
	case utf8.RuneCountInString(s) > maxFormName:
		return "", "o nome do formulário passa de " + strconv.Itoa(maxFormName) + " caracteres"
	}
	return s, ""
}

func (mod *Module) put(id string, cfg stored, actor string, now time.Time) error {
	raw, _ := json.Marshal(cfg)
	_, err := mod.db.Exec(`INSERT INTO SiteFormConfig (id, config, updatedAt, updatedBy) VALUES (?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE config = VALUES(config), updatedAt = VALUES(updatedAt), updatedBy = VALUES(updatedBy)`,
		id, string(raw), now, actor)
	return err
}

func (mod *Module) insertNew(id string, cfg stored, actor string, now time.Time) error {
	raw, _ := json.Marshal(cfg)
	_, err := mod.db.Exec(`INSERT INTO SiteFormConfig (id, config, updatedAt, updatedBy) VALUES (?, ?, ?, ?)`,
		id, string(raw), now, actor)
	return err
}

// cloneStored copia campos/textos/skip/steps ao clonar um formulário existente.
func cloneStored(name string, now time.Time, from *record) stored {
	cfg := stored{Name: name, CreatedAt: &now}
	if from != nil {
		cfg.Fields = from.Fields
		cfg.Texts = from.Texts
		cfg.Skip = from.Skip
		cfg.Steps = from.Steps
	}
	return cfg
}

// create faz um formulário de material novo: em branco (as perguntas e os textos do "Material" padrão) ou copiando
// outro formulário de material ("from").
func (mod *Module) create(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var in struct {
		Name string `json:"name"`
		From string `json:"from"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "formulário inválido"})
		return
	}
	name, msg := cleanName(in.Name)
	if msg != "" {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
		return
	}
	ids, err := mod.customIDs()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if len(ids) >= maxCustomForms {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "limite de " + strconv.Itoa(maxCustomForms) + " formulários: exclua um que não usa mais"})
		return
	}
	now := time.Now()
	var fromRec *record
	if in.From != "" {
		def, rec, ok, err := mod.resolve(in.From)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if !ok || !def.materialKind() {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "só dá para copiar um formulário de material"})
			return
		}
		fromRec = &rec
	}
	cfg := cloneStored(name, now, fromRec)
	actor := mod.deps.Actor(r)
	var id string
	for attempt := 0; attempt < 5; attempt++ {
		id = "mf_" + newCustomKey()[2:]
		err = mod.insertNew(id, cfg, actor, now)
		if err == nil || !httpx.IsDuplicateKey(err) {
			break
		}
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	log.Printf("AUTH: %s criou o formulário %s (%s)", actor, id, name)
	mod.deps.NotifySiteTags([]string{CacheTag})
	httpx.JSON(w, http.StatusCreated, view(withSteps(customDef(id, name), cfg.Steps), record{stored: cfg, found: true, UpdatedAt: &now, UpdatedBy: actor}))
}

func notFound(w http.ResponseWriter) {
	httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "formulário não encontrado"})
}

func (mod *Module) handleForm(w http.ResponseWriter, r *http.Request) {
	def, rec, ok, err := mod.resolve(r.PathValue("id"))
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if !ok {
		notFound(w)
		return
	}
	switch r.Method {
	case http.MethodGet:
		httpx.JSON(w, http.StatusOK, view(def, rec))
	case http.MethodPut:
		mod.save(w, r, def, rec)
	case http.MethodDelete:
		if _, err := mod.db.Exec(`DELETE FROM SiteFormConfig WHERE id = ?`, def.ID); err != nil {
			httpx.Err(w, err)
			return
		}
		mod.deps.NotifySiteTags([]string{CacheTag})
		if def.Removable {
			// Materiais que usavam este formulário passam a pedir o "Material" padrão (Load).
			log.Printf("AUTH: %s excluiu o formulário %s (%s)", mod.deps.Actor(r), def.ID, def.Name)
			httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
			return
		}
		log.Printf("AUTH: %s voltou o formulário %s ao padrão", mod.deps.Actor(r), def.ID)
		if base, ok := Find(def.ID); ok {
			def = base // as etapas também voltam às do catálogo
		}
		httpx.JSON(w, http.StatusOK, view(def, record{}))
	default:
		httpx.MethodNotAllowed(w)
	}
}

// save grava o formulário. Fields ou Texts que não vierem ficam como estavam (o agente pode mandar só os textos).
func (mod *Module) save(w http.ResponseWriter, r *http.Request, def Definition, rec record) {
	r.Body = http.MaxBytesReader(w, r.Body, 128<<10)
	var in struct {
		Fields *[]Field         `json:"fields"`
		Texts  *textconf.Values `json:"texts"`
		Name   *string          `json:"name"`
		Skip   *string          `json:"skip"`
		Steps  *int             `json:"steps"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "formulário inválido"})
		return
	}
	next := rec.stored
	if in.Steps != nil && *in.Steps != def.Steps {
		if !def.StepsEditable || *in.Steps < 1 || *in.Steps > MaxSteps {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "este formulário aceita de 1 a " + strconv.Itoa(MaxSteps) + " etapas"})
			return
		}
		next.Steps = *in.Steps
		def = withSteps(def, next.Steps)
	}
	if in.Name != nil && def.Removable {
		name, msg := cleanName(*in.Name)
		if msg != "" {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		next.Name, def.Name = name, name
	}
	if in.Skip != nil {
		if !def.materialKind() || !validSkip(*in.Skip) {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "regra de pular inválida para este formulário"})
			return
		}
		next.Skip = *in.Skip
	}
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
	now := time.Now()
	actor := mod.deps.Actor(r)
	if err := mod.put(def.ID, next, actor, now); err != nil {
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

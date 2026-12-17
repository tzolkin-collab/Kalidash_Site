package tags

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/httpx"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Catálogo de tags. A tag em si continua sendo TEXTO nos registros (Opportunity.tags, Lead.tags, Person.tags…): nada
// muda nelas. Esta tabela só CLASSIFICA o texto (nome → categoria), para o admin listar as tags existentes por
// categoria, buscar e desenhar cada categoria de um jeito. Tag que não está no catálogo vale como GENERAL.
// Status (da tarefa), prioridade e origem NÃO são tags: são campos próprios dos registros.
// Apagar uma entrada do catálogo NÃO toca nos registros que usam o texto.

const (
	tagProfile = "PROFILE" // perfil do cliente: B2B, B2C, Enterprise…
	tagEvent   = "EVENT"   // evento: feira, webinar, congresso…
	tagTask    = "TASK"    // tipo de tarefa: Comercial, Dados da empresa… (tags de tarefa dos funis)
	tagRole    = "ROLE"    // função do contato: Decisor, Financeiro… (tags de função dos stakeholders)
	tagGeneral = "GENERAL"

	tagNameMax = 40
)

var (
	tagCategories      = map[string]bool{tagProfile: true, tagEvent: true, tagTask: true, tagRole: true, tagGeneral: true}
	customCategoryIDRe = regexp.MustCompile(`^cat-[a-z0-9_-]{1,50}$`)
	catColorRe         = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	iconNameRe         = regexp.MustCompile(`^[A-Za-z0-9]{0,32}$`)
	validRadii         = map[string]bool{"": true, "sm": true, "md": true, "lg": true, "pill": true}
	validFontSizes     = map[string]bool{"": true, "xs": true, "sm": true, "md": true}
)

const tagSchema = `
CREATE TABLE IF NOT EXISTS Tag (
	id VARCHAR(64) PRIMARY KEY,
	name VARCHAR(80) NOT NULL,
	category VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	UNIQUE KEY uq_tag_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS TagCategory (
	id VARCHAR(64) PRIMARY KEY,
	label VARCHAR(60) NOT NULL,
	color VARCHAR(16) NOT NULL DEFAULT '#635bff',
	style TEXT NULL,
	createdAt DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

type TagDTO struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Category  string    `json:"category"`
	CreatedAt time.Time `json:"createdAt"`
}

type TagCategoryStyle struct {
	BgColor     string `json:"bgColor,omitempty"`
	BorderColor string `json:"borderColor,omitempty"`
	Icon        string `json:"icon,omitempty"`
	Radius      string `json:"radius,omitempty"`
	FontSize    string `json:"fontSize,omitempty"`
}

type TagCategoryDTO struct {
	ID          string    `json:"id"`
	Label       string    `json:"label"`
	Color       string    `json:"color"`
	BgColor     string    `json:"bgColor,omitempty"`
	BorderColor string    `json:"borderColor,omitempty"`
	Icon        string    `json:"icon,omitempty"`
	Radius      string    `json:"radius,omitempty"`
	FontSize    string    `json:"fontSize,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
}

// mod.ensureTagSchema cria as tabelas e garante que Tag.category e TagCategory.style existam.
func (mod *Module) ensureTagSchema() {
	for _, stmt := range dbx.SplitStatements(tagSchema) {
		if _, err := mod.db.Exec(stmt); err != nil {
			// O catálogo é um extra: sem ele as tags seguem funcionando como texto. Não derruba a API.
			fmt.Println("⚠️ Tags: não consegui criar a tabela Tag:", err)
			return
		}
	}
	_, _ = mod.db.Exec(`ALTER TABLE Tag MODIFY COLUMN category VARCHAR(64) NOT NULL DEFAULT 'GENERAL'`)
	_, _ = mod.db.Exec(`ALTER TABLE TagCategory ADD COLUMN style TEXT NULL`)
}

// cleanTagName normaliza o nome: tira espaços das pontas, junta espaços repetidos e recusa vazio, longo demais ou com
// caractere de controle.
func cleanTagName(raw string) (string, error) {
	name := strings.Join(strings.Fields(raw), " ")
	switch {
	case name == "":
		return "", errors.New("dê um nome à tag")
	case utf8.RuneCountInString(name) > tagNameMax:
		return "", fmt.Errorf("a tag pode ter até %d caracteres", tagNameMax)
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", errors.New("nome de tag inválido")
		}
	}
	return name, nil
}

// normalizeCategory: vazio vira GENERAL; aceita os 5 tipos padrão ou ids personalizados `cat-*`.
func normalizeCategory(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return tagGeneral, nil
	}
	upper := strings.ToUpper(trimmed)
	if tagCategories[upper] {
		return upper, nil
	}
	lower := strings.ToLower(trimmed)
	if customCategoryIDRe.MatchString(lower) {
		return lower, nil
	}
	return "", errors.New("categoria inválida")
}

func newTagID() string { return dbx.NewID("tag") }

func (mod *Module) registerTagRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/tags", mod.deps.Wrap(mod.handleTags))
	mux.HandleFunc("/api/tags/{id}", mod.deps.Wrap(mod.handleTagByID))
	mux.HandleFunc("/api/tag-categories", mod.deps.Wrap(mod.handleTagCategories))
	mux.HandleFunc("/api/tag-categories/{id}", mod.deps.Wrap(mod.handleTagCategoryByID))
}

func cleanCategoryColor(raw, fallback string) string {
	v := strings.TrimSpace(raw)
	if v == "transparent" || catColorRe.MatchString(v) {
		return v
	}
	return fallback
}

func sanitizeCategoryStyle(bg, border, icon, radius, fontSize string) TagCategoryStyle {
	s := TagCategoryStyle{
		BgColor:     cleanCategoryColor(bg, ""),
		BorderColor: cleanCategoryColor(border, ""),
	}
	ic := strings.TrimSpace(icon)
	if iconNameRe.MatchString(ic) {
		s.Icon = ic
	}
	r := strings.ToLower(strings.TrimSpace(radius))
	if validRadii[r] {
		s.Radius = r
	}
	fs := strings.ToLower(strings.TrimSpace(fontSize))
	if validFontSizes[fs] {
		s.FontSize = fs
	}
	return s
}

func applyStyleToDTO(c *TagCategoryDTO, st TagCategoryStyle) {
	c.BgColor = st.BgColor
	c.BorderColor = st.BorderColor
	c.Icon = st.Icon
	c.Radius = st.Radius
	c.FontSize = st.FontSize
}

func (mod *Module) handleTagCategories(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, err := mod.db.Query(`SELECT id, label, color, style, createdAt FROM TagCategory ORDER BY label`)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		out := []TagCategoryDTO{}
		for rows.Next() {
			var c TagCategoryDTO
			var styleRaw sql.NullString
			if err := rows.Scan(&c.ID, &c.Label, &c.Color, &styleRaw, &c.CreatedAt); err != nil {
				httpx.Err(w, err)
				return
			}
			if styleRaw.Valid && strings.TrimSpace(styleRaw.String) != "" {
				var st TagCategoryStyle
				if json.Unmarshal([]byte(styleRaw.String), &st) == nil {
					applyStyleToDTO(&c, st)
				}
			}
			out = append(out, c)
		}
		if err := rows.Err(); err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, out)
	case http.MethodPost:
		var in struct {
			ID          string `json:"id"`
			Label       string `json:"label"`
			Color       string `json:"color"`
			BgColor     string `json:"bgColor"`
			BorderColor string `json:"borderColor"`
			Icon        string `json:"icon"`
			Radius      string `json:"radius"`
			FontSize    string `json:"fontSize"`
		}
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<10))
		if err != nil || json.Unmarshal(raw, &in) != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		label, err := cleanTagName(in.Label)
		if err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		id := strings.ToLower(strings.TrimSpace(in.ID))
		if id == "" {
			id = dbx.NewID("cat")
		} else if !customCategoryIDRe.MatchString(id) {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "id de categoria inválido"})
			return
		}
		color := strings.TrimSpace(in.Color)
		if !catColorRe.MatchString(color) {
			color = "#635bff"
		}
		st := sanitizeCategoryStyle(in.BgColor, in.BorderColor, in.Icon, in.Radius, in.FontSize)
		stJSON, _ := json.Marshal(st)
		now := time.Now()
		c := TagCategoryDTO{ID: id, Label: label, Color: color, CreatedAt: now}
		applyStyleToDTO(&c, st)
		if _, err := mod.db.Exec(`INSERT INTO TagCategory (id, label, color, style, createdAt) VALUES (?, ?, ?, ?, ?)`, c.ID, c.Label, c.Color, string(stJSON), now); err != nil {
			if httpx.IsDuplicateKey(err) {
				httpx.JSON(w, http.StatusConflict, map[string]string{"error": "já existe uma categoria com esse identificador"})
				return
			}
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusCreated, c)
	default:
		httpx.JSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

func (mod *Module) handleTagCategoryByID(w http.ResponseWriter, r *http.Request) {
	id := strings.ToLower(strings.TrimSpace(r.PathValue("id")))
	if !customCategoryIDRe.MatchString(id) {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "id inválido"})
		return
	}
	switch r.Method {
	case http.MethodPut:
		var in struct {
			Label       string `json:"label"`
			Color       string `json:"color"`
			BgColor     string `json:"bgColor"`
			BorderColor string `json:"borderColor"`
			Icon        string `json:"icon"`
			Radius      string `json:"radius"`
			FontSize    string `json:"fontSize"`
		}
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<10))
		if err != nil || json.Unmarshal(raw, &in) != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		label, err := cleanTagName(in.Label)
		if err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		color := strings.TrimSpace(in.Color)
		if !catColorRe.MatchString(color) {
			color = "#635bff"
		}
		st := sanitizeCategoryStyle(in.BgColor, in.BorderColor, in.Icon, in.Radius, in.FontSize)
		stJSON, _ := json.Marshal(st)
		res, err := mod.db.Exec(`UPDATE TagCategory SET label = ?, color = ?, style = ? WHERE id = ?`, label, color, string(stJSON), id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			var one int
			if err := mod.db.QueryRow(`SELECT 1 FROM TagCategory WHERE id = ?`, id).Scan(&one); errors.Is(err, sql.ErrNoRows) {
				httpx.Err(w, httpx.ErrNotFound)
				return
			} else if err != nil {
				httpx.Err(w, err)
				return
			}
		}
		var c TagCategoryDTO
		var styleRaw sql.NullString
		if err := mod.db.QueryRow(`SELECT id, label, color, style, createdAt FROM TagCategory WHERE id = ?`, id).Scan(&c.ID, &c.Label, &c.Color, &styleRaw, &c.CreatedAt); err != nil {
			httpx.Err(w, err)
			return
		}
		if styleRaw.Valid && strings.TrimSpace(styleRaw.String) != "" {
			var parsed TagCategoryStyle
			if json.Unmarshal([]byte(styleRaw.String), &parsed) == nil {
				applyStyleToDTO(&c, parsed)
			}
		}
		httpx.JSON(w, http.StatusOK, c)
	case http.MethodDelete:
		tx, err := mod.db.Begin()
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer tx.Rollback()
		res, err := tx.Exec(`DELETE FROM TagCategory WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			httpx.Err(w, httpx.ErrNotFound)
			return
		}
		if _, err := tx.Exec(`UPDATE Tag SET category = ?, updatedAt = ? WHERE category = ?`, tagGeneral, time.Now(), id); err != nil {
			httpx.Err(w, err)
			return
		}
		if err := tx.Commit(); err != nil {
			httpx.Err(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		httpx.JSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

func (mod *Module) handleTags(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, err := mod.db.Query(`SELECT id, name, category, createdAt FROM Tag ORDER BY category, name`)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		out := []TagDTO{}
		for rows.Next() {
			var t TagDTO
			if err := rows.Scan(&t.ID, &t.Name, &t.Category, &t.CreatedAt); err != nil {
				httpx.Err(w, err)
				return
			}
			out = append(out, t)
		}
		if err := rows.Err(); err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, out)
	case http.MethodPost:
		var in struct {
			Name     string `json:"name"`
			Category string `json:"category"`
		}
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<10))
		if err != nil || json.Unmarshal(raw, &in) != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		name, err := cleanTagName(in.Name)
		if err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		cat, err := normalizeCategory(in.Category)
		if err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		now := time.Now()
		t := TagDTO{ID: newTagID(), Name: name, Category: cat, CreatedAt: now}
		if _, err := mod.db.Exec(`INSERT INTO Tag (id, name, category, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)`, t.ID, t.Name, t.Category, now, now); err != nil {
			if httpx.IsDuplicateKey(err) {
				httpx.JSON(w, http.StatusConflict, map[string]string{"error": "já existe uma tag com esse nome"})
				return
			}
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusCreated, t)
	default:
		httpx.JSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

// mod.handleTagByID: PUT troca só a CATEGORIA (renomear descolaria o catálogo dos registros, que guardam o texto);
// DELETE tira a entrada do catálogo sem tocar nos registros.
func (mod *Module) handleTagByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !dbx.IDRe.MatchString(id) {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "id inválido"})
		return
	}
	switch r.Method {
	case http.MethodPut:
		var in struct {
			Category string `json:"category"`
		}
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<10))
		if err != nil || json.Unmarshal(raw, &in) != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		cat, err := normalizeCategory(in.Category)
		if err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		res, err := mod.db.Exec(`UPDATE Tag SET category = ?, updatedAt = ? WHERE id = ?`, cat, time.Now(), id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			// MySQL devolve 0 também quando o valor não mudou: confirma se a tag existe.
			var one int
			if err := mod.db.QueryRow(`SELECT 1 FROM Tag WHERE id = ?`, id).Scan(&one); errors.Is(err, sql.ErrNoRows) {
				httpx.Err(w, httpx.ErrNotFound)
				return
			} else if err != nil {
				httpx.Err(w, err)
				return
			}
		}
		var t TagDTO
		if err := mod.db.QueryRow(`SELECT id, name, category, createdAt FROM Tag WHERE id = ?`, id).Scan(&t.ID, &t.Name, &t.Category, &t.CreatedAt); err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, t)
	case http.MethodDelete:
		res, err := mod.db.Exec(`DELETE FROM Tag WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			httpx.Err(w, httpx.ErrNotFound)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		httpx.JSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

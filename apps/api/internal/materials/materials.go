package materials

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/storage"
	"kalidash-logs/internal/platform/text"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode"
)

// Materiais Kalidash (nível 1): páginas de entrega de materiais (guias, planilhas, templates) no site, em
// /materiais/<slug>. Parecido com o blog, mas feito para entregar: cada material tem conteúdo no mesmo editor do
// blog, arquivos para baixar (no R2), links e um modo de acesso:
//   FREE  qualquer pessoa com o link abre (depois do formulário); aparece na galeria de /materiais
//   CODE  o código é a senha: o material só abre com um dos códigos dele, que vai no link (?codigo=) ou é digitado
//         na página do material ou no campo "Abrir com código" da galeria. Não aparece na galeria. Sem o código a
//         API só devolve título, resumo, capa e os textos da tela (locked)
//
// Pedir dados antes de abrir: todo material pede, livre ou por código (call de 16/12/2026; o campo requireForm ficou
// no banco, mas não desliga mais o formulário). O site mostra o formulário
// "Material" (internal/siteforms) antes do conteúdo; o envio vira lead no CRM (POST /api/public/leads com a origem
// site-material-<slug>, como o Diagnóstico) e a API devolve um comprovante (MaterialGrant) que abre o material. Sem
// o comprovante, a API devolve o material sem corpo, arquivos e links (needsForm), como faz com o código. No material
// por código, o envio do formulário leva o código e só ganha comprovante com um código válido do material (CanGrant).
//
// O blog também entrega materiais: o banner "Material gratuito" de um artigo escolhe um material (internal/blog,
// GateMaterial). Quem se cadastra no banner recebe um link que abre o material direto, mesmo o de código: os dados
// já foram coletados (unlock com token, conferido na lista da newsletter).
//
// Os códigos são únicos entre todos os materiais e comparados sem diferença de maiúsculas, acentos e espaços:
// "138 DR" e "138dr" são o mesmo código. /materiais (sem slug) é a galeria dos livres, com o campo "Abrir com código":
// o código leva ao material dono dele.
//
// Rotas do admin (escopos do blog: ler = blog:read, gravar = blog:write):
//   GET/POST /api/materials · GET/PUT/DELETE /api/materials/{id} · POST /api/materials/upload
// Rotas públicas (o site, sem login): GET /api/public/materials/{slug} · POST /api/public/materials/unlock
// O comprovante do formulário sai em POST /api/public/leads (public_leads.go, CanGrant e Grant).
//
// Limite: os arquivos ficam no R2 com endereço público (nome aleatório, impossível de adivinhar). Quem tiver o
// endereço baixa sem código e sem preencher o formulário. Para o nível 1 isso basta; links com prazo de validade
// ficam para depois.

type MaterialFile struct {
	Name string `json:"name"` // nome mostrado no botão
	URL  string `json:"url"`
	Size int64  `json:"size"`
	Type string `json:"type"` // extensão em minúsculas (pdf, xlsx...)
}

type MaterialLink struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

type Material struct {
	ID            string  `json:"id"`
	Title         string  `json:"title"`
	Slug          string  `json:"slug"`
	Excerpt       string  `json:"excerpt"`
	Body          string  `json:"body,omitempty"`
	BodyJSON      *string `json:"bodyJson,omitempty"`
	CoverImageURL *string `json:"coverImageUrl,omitempty"`
	CoverImagePos int     `json:"coverImagePos"`
	// CoverTransparent: a capa é uma imagem sem fundo (PNG/WebP com transparência). O site mostra ela inteira,
	// sobre um fundo claro, em vez de recortar em 16:9 (pedido da Carol na call de 04/12).
	CoverTransparent bool           `json:"coverTransparent"`
	Published        bool           `json:"published"`
	Access           string         `json:"access"` // FREE | CODE
	Codes            []string       `json:"codes,omitempty"`
	Files            []MaterialFile `json:"files"`
	Links            []MaterialLink `json:"links"`
	GateTitle        string         `json:"gateTitle"`
	GateText         string         `json:"gateText"`
	ButtonLabel      string         `json:"buttonLabel"`
	SeoTitle         *string        `json:"seoTitle,omitempty"`
	SeoDescription   *string        `json:"seoDescription,omitempty"`
	Noindex          bool           `json:"noindex"`
	CreatedAt        time.Time      `json:"createdAt"`
	UpdatedAt        time.Time      `json:"updatedAt"`
	PublishedAt      *time.Time     `json:"publishedAt,omitempty"`
	UpdatedBy        string         `json:"updatedBy,omitempty"`
	// RequireForm: pedir nome, e-mail e WhatsApp (formulário "Material") antes de abrir. Ligado por padrão.
	RequireForm bool `json:"requireForm"`
	// FormID: o formulário que este material pede (admin > Formulários). Vazio = o "Material" padrão.
	FormID string `json:"formId"`
	// Locked: na rota pública, o material pede código e ainda não foi liberado (corpo, arquivos e links vazios).
	Locked bool `json:"locked,omitempty"`
	// NeedsForm: na rota pública, falta enviar o formulário (corpo, arquivos e links vazios).
	NeedsForm bool `json:"needsForm,omitempty"`
}

const materialSchema = `
CREATE TABLE IF NOT EXISTS Material (
	id VARCHAR(64) PRIMARY KEY,
	title VARCHAR(255) NOT NULL,
	slug VARCHAR(255) NOT NULL UNIQUE,
	excerpt TEXT NULL,
	body LONGTEXT NULL,
	bodyJson LONGTEXT NULL,
	coverImageUrl VARCHAR(500) NULL,
	coverImagePos INT NOT NULL DEFAULT 50,
	coverTransparent TINYINT(1) NOT NULL DEFAULT 0,
	published TINYINT(1) NOT NULL DEFAULT 0,
	access VARCHAR(8) NOT NULL DEFAULT 'FREE',
	codes JSON NULL,
	files JSON NULL,
	links JSON NULL,
	gateTitle VARCHAR(255) NOT NULL DEFAULT '',
	gateText VARCHAR(600) NOT NULL DEFAULT '',
	buttonLabel VARCHAR(80) NOT NULL DEFAULT '',
	seoTitle VARCHAR(255) NULL,
	seoDescription VARCHAR(500) NULL,
	noindex TINYINT(1) NOT NULL DEFAULT 0,
	createdAt DATETIME NOT NULL,
	updatedAt DATETIME NOT NULL,
	publishedAt DATETIME NULL,
	updatedBy VARCHAR(160) NULL,
	requireForm TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`

// grantSchema: os comprovantes do formulário "Material". Um por envio; abre só o material dele.
const grantSchema = `
CREATE TABLE IF NOT EXISTS MaterialGrant (
	token VARCHAR(64) NOT NULL PRIMARY KEY,
	slug VARCHAR(255) NOT NULL,
	eventId VARCHAR(64) NULL,
	createdAt DATETIME NOT NULL,
	INDEX idx_material_grant_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`

// codeSchema: tabela normalizada de códigos de acesso de materiais (PK em code) — elimina full scan
// com JSON_CONTAINS(codes, ?) no desbloqueio público e garante unicidade no banco.
const codeSchema = `
CREATE TABLE IF NOT EXISTS MaterialCode (
	code VARCHAR(40) NOT NULL PRIMARY KEY,
	materialId VARCHAR(64) NOT NULL,
	INDEX idx_matcode_mat (materialId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`

func (mod *Module) ensureMaterialSchema() {
	if _, err := mod.db.Exec(materialSchema); err != nil {
		log.Fatal("❌ Erro ao criar tabela Material:", err)
	}
	// Materiais criados antes do formulário também passam a pedir os dados (decisão do dono, 03/12).
	if err := migrate.AddColumns(mod.db, migrate.Column{Table: "Material", Name: "requireForm", DDL: "TINYINT(1) NOT NULL DEFAULT 1"}); err != nil {
		log.Fatal("❌ Erro ao atualizar a tabela Material:", err)
	}
	if err := migrate.AddColumns(mod.db, migrate.Column{Table: "Material", Name: "formId", DDL: "VARCHAR(40) NOT NULL DEFAULT ''"}); err != nil {
		log.Fatal("❌ Erro ao atualizar a tabela Material:", err)
	}
	// Capa sem fundo: mostrada inteira no site, em vez de recortada em 16:9 (call de 04/12).
	if err := migrate.AddColumns(mod.db, migrate.Column{Table: "Material", Name: "coverTransparent", DDL: "TINYINT(1) NOT NULL DEFAULT 0"}); err != nil {
		log.Fatal("❌ Erro ao atualizar a tabela Material:", err)
	}
	if _, err := mod.db.Exec(grantSchema); err != nil {
		log.Fatal("❌ Erro ao criar tabela MaterialGrant:", err)
	}
	if _, err := mod.db.Exec(codeSchema); err != nil {
		log.Fatal("❌ Erro ao criar tabela MaterialCode:", err)
	}
	mod.backfillMaterialCodes()
	mod.ensureMaterialSettingsSchema()
}

// backfillMaterialCodes popula MaterialCode a partir da coluna JSON Material.codes (idempotente no boot).
func (mod *Module) backfillMaterialCodes() {
	rows, err := mod.db.Query(`SELECT id, codes FROM Material WHERE codes IS NOT NULL`)
	if err != nil {
		log.Println("⚠️ MaterialCode backfill:", err)
		return
	}
	type pair struct {
		id    string
		codes []string
	}
	var all []pair
	for rows.Next() {
		var id string
		var raw []byte
		if rows.Scan(&id, &raw) == nil {
			if cs := dbx.DecodeJSON(raw, []string{}); len(cs) > 0 {
				all = append(all, pair{id: id, codes: cs})
			}
		}
	}
	rows.Close()
	for _, p := range all {
		for _, c := range p.codes {
			if nc := normalizeCode(c); nc != "" {
				_, _ = mod.db.Exec(`INSERT IGNORE INTO MaterialCode (code, materialId) VALUES (?, ?)`, nc, p.id)
			}
		}
	}
}

func (mod *Module) registerMaterialRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/materials", mod.deps.Wrap(mod.handleMaterials))
	mux.HandleFunc("/api/materials/upload", mod.deps.Wrap(mod.handleMaterialUpload))
	mux.HandleFunc("/api/materials/settings", mod.deps.Wrap(mod.handleMaterialSettings))
	mux.HandleFunc("/api/materials/{id}", mod.deps.Wrap(mod.handleMaterialByID))
	mux.HandleFunc("/api/public/materials", mod.deps.Wrap(mod.handlePublicMaterials))
	mux.HandleFunc("/api/public/materials/unlock", mod.deps.Wrap(mod.handleMaterialUnlock))
	mux.HandleFunc("/api/public/materials/settings", mod.deps.Wrap(mod.handlePublicMaterialSettings))
	mux.HandleFunc("/api/public/materials/{slug}", mod.deps.Wrap(mod.handlePublicMaterial))
}

// ---- códigos ----

// normalizeCode tira espaços e acentos e põe em minúsculas (text.Fold, a mesma regra do slug e das UTMs):
// "138 DR" == "138dr", "Ação" == "acao".
func normalizeCode(s string) string {
	var b strings.Builder
	for _, r := range text.Fold(strings.TrimSpace(s)) {
		if !unicode.IsSpace(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// Mínimo de 4 caracteres: com o teto de erros por minuto (unlockFailuresPerMinute), um código de 4 leva dias para
// ser adivinhado; um de 2 cairia em minutos.
const minCodeLen = 4

var materialCodeRe = regexp.MustCompile(fmt.Sprintf(`^[a-z0-9_-]{%d,40}$`, minCodeLen))

// ---- leitura ----

const materialCols = `id, title, slug, COALESCE(excerpt, ''), COALESCE(body, ''), bodyJson, coverImageUrl, coverImagePos, coverTransparent, published, access,
	codes, files, links, gateTitle, gateText, buttonLabel, seoTitle, seoDescription, noindex, createdAt, updatedAt, publishedAt, COALESCE(updatedBy, ''), requireForm, formId`

func scanMaterial(sc interface{ Scan(...any) error }) (Material, error) {
	var m Material
	var bodyJSON, cover, seoT, seoD sql.NullString
	var codes, files, links []byte
	var pub sql.NullTime
	err := sc.Scan(&m.ID, &m.Title, &m.Slug, &m.Excerpt, &m.Body, &bodyJSON, &cover, &m.CoverImagePos, &m.CoverTransparent, &m.Published, &m.Access,
		&codes, &files, &links, &m.GateTitle, &m.GateText, &m.ButtonLabel, &seoT, &seoD, &m.Noindex, &m.CreatedAt, &m.UpdatedAt, &pub, &m.UpdatedBy, &m.RequireForm, &m.FormID)
	if err != nil {
		return m, err
	}
	if bodyJSON.Valid {
		m.BodyJSON = &bodyJSON.String
	}
	if cover.Valid && cover.String != "" {
		m.CoverImageURL = &cover.String
	}
	if seoT.Valid && seoT.String != "" {
		m.SeoTitle = &seoT.String
	}
	if seoD.Valid && seoD.String != "" {
		m.SeoDescription = &seoD.String
	}
	if pub.Valid {
		m.PublishedAt = &pub.Time
	}
	m.Codes = dbx.DecodeJSON(codes, []string{})
	m.Files = dbx.DecodeJSON(files, []MaterialFile{})
	m.Links = dbx.DecodeJSON(links, []MaterialLink{})
	return m, nil
}

func (mod *Module) getMaterial(cond string, arg any) (Material, error) {
	return scanMaterial(mod.db.QueryRow(`SELECT `+materialCols+` FROM Material WHERE `+cond, arg))
}

// publicView: o que o site pode ver. codeOK = a pessoa mostrou um código válido do material; formOK = mandou os dados
// (comprovante do formulário, que no material por código só sai com o código certo, ou do banner do blog).
// Material "por código" sem código válido vem trancado (locked); todo material pede os dados antes (needsForm). Sem
// os dois, o material perde corpo, arquivos e links. Os códigos nunca saem na rota pública.
func publicView(m Material, codeOK, formOK bool) Material {
	m.Codes = nil
	m.BodyJSON = nil
	m.UpdatedBy = ""
	m.Locked = m.Access == "CODE" && !codeOK && !formOK
	m.NeedsForm = asksForm(m) && !formOK
	if m.Locked || m.NeedsForm {
		m.Body = ""
		m.Files = []MaterialFile{}
		m.Links = []MaterialLink{}
	}
	return m
}

// ---- validação ----

type materialInput struct {
	Title            string         `json:"title"`
	Slug             string         `json:"slug"`
	Excerpt          string         `json:"excerpt"`
	Body             string         `json:"body"`
	BodyJSON         *string        `json:"bodyJson"`
	CoverImageURL    string         `json:"coverImageUrl"`
	CoverImagePos    *int           `json:"coverImagePos"`
	CoverTransparent bool           `json:"coverTransparent"`
	Published        bool           `json:"published"`
	Access           string         `json:"access"`
	Codes            []string       `json:"codes"`
	Files            []MaterialFile `json:"files"`
	Links            []MaterialLink `json:"links"`
	GateTitle        string         `json:"gateTitle"`
	GateText         string         `json:"gateText"`
	ButtonLabel      string         `json:"buttonLabel"`
	SeoTitle         string         `json:"seoTitle"`
	SeoDescription   string         `json:"seoDescription"`
	Noindex          bool           `json:"noindex"`
	// RequireForm: nil (quem não manda o campo) = ligado, o padrão.
	RequireForm *bool `json:"requireForm"`
	// FormID: nil (quem não manda o campo) = fica como estava; "" = o formulário padrão.
	FormID *string `json:"formId"`
}

// validateMaterial normaliza a entrada e devolve uma mensagem para a pessoa quando algo não serve.
// reservedMaterialSlugs: endereços que são rotas da API ou do site, não materiais (o endereço pula para -2).
var reservedMaterialSlugs = map[string]bool{"unlock": true, "settings": true, "upload": true}

func validateMaterial(in *materialInput) string {
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" {
		return "dê um título ao material"
	}
	if len([]rune(in.Title)) > 255 {
		return "o título passa de 255 caracteres"
	}
	// O endereço é sempre automático, a partir do título (o que vier do admin é ignorado). handleMaterialSave
	// garante que ele não repete e que não muda depois de publicado.
	in.Slug = text.Slugify(in.Title)
	if in.Slug == "" {
		in.Slug = "material"
	}
	in.Access = strings.ToUpper(strings.TrimSpace(in.Access))
	if in.Access == "" {
		in.Access = "FREE"
	}
	if in.Access != "FREE" && in.Access != "CODE" {
		return "acesso inválido (use livre ou por código)"
	}
	seen := map[string]bool{}
	codes := []string{}
	for _, c := range in.Codes {
		n := normalizeCode(c)
		if n == "" || seen[n] {
			continue
		}
		if !materialCodeRe.MatchString(n) {
			return fmt.Sprintf("o código %q não serve: use de %d a 40 letras, números, hífen ou sublinhado", c, minCodeLen)
		}
		seen[n] = true
		codes = append(codes, n)
	}
	if len(codes) > 50 {
		return "no máximo 50 códigos por material"
	}
	in.Codes = codes
	if in.Access == "CODE" && len(codes) == 0 {
		return "material por código precisa de pelo menos um código"
	}
	files := []MaterialFile{}
	for _, f := range in.Files {
		f.Name, f.URL = strings.TrimSpace(f.Name), strings.TrimSpace(f.URL)
		if f.URL == "" {
			continue
		}
		if !text.IsHTTPURL(f.URL) {
			return "endereço de arquivo inválido: " + f.URL
		}
		if f.Name == "" {
			f.Name = filepath.Base(f.URL)
		}
		f.Name = text.Trunc(f.Name, 160)
		files = append(files, f)
	}
	if len(files) > 30 {
		return "no máximo 30 arquivos por material"
	}
	in.Files = files
	links := []MaterialLink{}
	for _, l := range in.Links {
		l.Label, l.URL = strings.TrimSpace(l.Label), strings.TrimSpace(l.URL)
		if l.URL == "" {
			continue
		}
		if !text.IsHTTPURL(l.URL) {
			return "link inválido: " + l.URL
		}
		l.Label = text.Trunc(text.FirstNonEmpty(l.Label, l.URL), 120)
		links = append(links, l)
	}
	if len(links) > 20 {
		return "no máximo 20 links por material"
	}
	in.Links = links
	in.CoverImageURL = strings.TrimSpace(in.CoverImageURL)
	if in.CoverImageURL != "" && !text.IsHTTPURL(in.CoverImageURL) {
		return "endereço da capa inválido"
	}
	in.GateTitle = text.Trunc(strings.TrimSpace(in.GateTitle), 255)
	in.GateText = text.Trunc(strings.TrimSpace(in.GateText), 600)
	in.ButtonLabel = text.Trunc(strings.TrimSpace(in.ButtonLabel), 80)
	in.SeoTitle = text.Trunc(strings.TrimSpace(in.SeoTitle), 255)
	in.SeoDescription = text.Trunc(strings.TrimSpace(in.SeoDescription), 500)
	in.Excerpt = strings.TrimSpace(in.Excerpt)
	return ""
}

// mod.codeTaken devolve o título do outro material que já usa um destes códigos ("" = livre).
// Usa a tabela indexada MaterialCode (PK em code) em vez de varrer todos os materiais.
func (mod *Module) codeTaken(codes []string, exceptID string) (string, string, error) {
	if len(codes) == 0 {
		return "", "", nil
	}
	ph := strings.Repeat("?,", len(codes))
	ph = ph[:len(ph)-1]
	args := make([]any, 0, len(codes)+1)
	args = append(args, exceptID)
	for _, c := range codes {
		args = append(args, c)
	}
	var title, code string
	err := mod.db.QueryRow(
		`SELECT m.title, mc.code FROM MaterialCode mc INNER JOIN Material m ON m.id = mc.materialId WHERE mc.materialId <> ? AND mc.code IN (`+ph+`) LIMIT 1`,
		args...,
	).Scan(&title, &code)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", nil
	}
	if err != nil {
		return "", "", err
	}
	return title, code, nil
}

// mod.uniqueMaterialSlug devolve base, ou base-2, base-3... o primeiro livre (sem contar o próprio material).
func (mod *Module) uniqueMaterialSlug(base, id string) (string, error) {
	for n := 1; n < 1000; n++ {
		slug := base
		if n > 1 {
			slug = fmt.Sprintf("%s-%d", base, n)
		}
		if reservedMaterialSlugs[slug] {
			continue
		}
		var other string
		err := mod.db.QueryRow(`SELECT id FROM Material WHERE slug = ? AND id <> ? LIMIT 1`, slug, id).Scan(&other)
		if errors.Is(err, sql.ErrNoRows) {
			return slug, nil
		}
		if err != nil {
			return "", err
		}
	}
	return "", fmt.Errorf("não achei um endereço livre para %q", base)
}

func materialPaths(slugs ...string) []string {
	paths := []string{"/materiais"}
	for _, s := range slugs {
		if s != "" {
			paths = append(paths, "/materiais/"+s)
		}
	}
	return paths
}

// ---- admin: /api/materials ----

func (mod *Module) handleMaterials(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, err := mod.db.Query(`SELECT ` + materialCols + ` FROM Material ORDER BY updatedAt DESC`)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		out := []Material{}
		for rows.Next() {
			m, err := scanMaterial(rows)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			m.Body, m.BodyJSON = "", nil // a lista não precisa do conteúdo
			out = append(out, m)
		}
		httpx.JSON(w, http.StatusOK, out)
	case http.MethodPost:
		mod.saveMaterial(w, r, "")
	default:
		httpx.MethodNotAllowed(w)
	}
}

func (mod *Module) handleMaterialByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	switch r.Method {
	case http.MethodGet:
		m, err := mod.getMaterial("id = ?", id)
		if errors.Is(err, sql.ErrNoRows) {
			httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
			return
		}
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, m)
	case http.MethodPut:
		mod.saveMaterial(w, r, id)
	case http.MethodDelete:
		var slug string
		if err := mod.db.QueryRow(`SELECT slug FROM Material WHERE id = ?`, id).Scan(&slug); errors.Is(err, sql.ErrNoRows) {
			httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
			return
		} else if err != nil {
			httpx.Err(w, err)
			return
		}
		if _, err := mod.db.Exec(`DELETE FROM MaterialCode WHERE materialId = ?`, id); err != nil {
			httpx.Err(w, err)
			return
		}
		if _, err := mod.db.Exec(`DELETE FROM Material WHERE id = ?`, id); err != nil {
			httpx.Err(w, err)
			return
		}
		log.Printf("AUTH: %s excluiu o material %s (%s)", mod.deps.Actor(r), slug, id)
		mod.deps.NotifySite(materialPaths(slug))
		w.WriteHeader(http.StatusNoContent)
	default:
		httpx.MethodNotAllowed(w)
	}
}

func (mod *Module) saveMaterial(w http.ResponseWriter, r *http.Request, id string) {
	var in materialInput
	r.Body = http.MaxBytesReader(w, r.Body, 8<<20)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	if msg := validateMaterial(&in); msg != "" {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": msg})
		return
	}
	var prev *Material
	if id != "" {
		m, err := mod.getMaterial("id = ?", id)
		if errors.Is(err, sql.ErrNoRows) {
			httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
			return
		}
		if err != nil {
			httpx.Err(w, err)
			return
		}
		prev = &m
	}
	// Já publicado uma vez: o endereço fica fixo, para não quebrar link compartilhado (vídeo, post, QR code).
	if prev != nil && prev.PublishedAt != nil {
		in.Slug = prev.Slug
	} else if slug, err := mod.uniqueMaterialSlug(in.Slug, id); err != nil {
		httpx.Err(w, err)
		return
	} else {
		in.Slug = slug
	}
	if title, code, err := mod.codeTaken(in.Codes, id); err != nil {
		httpx.Err(w, err)
		return
	} else if title != "" {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("o código %q já é do material %q", code, title)})
		return
	}
	now := time.Now()
	pos := 50
	if in.CoverImagePos != nil {
		pos = max(0, min(100, *in.CoverImagePos))
	}
	publishedAt := firstPublishedAt(prev, in.Published, now)
	actor := mod.deps.Actor(r)
	requireForm := in.RequireForm == nil || *in.RequireForm
	formID := ""
	if prev != nil {
		formID = prev.FormID
	}
	if in.FormID != nil {
		formID = strings.TrimSpace(*in.FormID)
		if ok, err := mod.deps.FormExists(formID); err != nil {
			httpx.Err(w, err)
			return
		} else if !ok {
			httpx.JSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "o formulário escolhido não existe mais: escolha outro"})
			return
		}
	}
	args := []any{in.Title, in.Slug, in.Excerpt, in.Body, in.BodyJSON, dbx.NullStr(in.CoverImageURL), pos, in.CoverTransparent, in.Published, in.Access,
		dbx.JSONOrNull(in.Codes), dbx.JSONOrNull(in.Files), dbx.JSONOrNull(in.Links), in.GateTitle, in.GateText, in.ButtonLabel,
		dbx.NullStr(in.SeoTitle), dbx.NullStr(in.SeoDescription), in.Noindex, requireForm, formID, now, publishedAt, actor}
	tx, err := mod.db.Begin()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer tx.Rollback()
	if id == "" {
		id = dbx.NewID("mat")
		_, err = tx.Exec(`INSERT INTO Material (title, slug, excerpt, body, bodyJson, coverImageUrl, coverImagePos, coverTransparent, published, access, codes, files, links,
			gateTitle, gateText, buttonLabel, seoTitle, seoDescription, noindex, requireForm, formId, updatedAt, publishedAt, updatedBy, id, createdAt)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, append(args, id, now)...)
	} else {
		_, err = tx.Exec(`UPDATE Material SET title = ?, slug = ?, excerpt = ?, body = ?, bodyJson = ?, coverImageUrl = ?, coverImagePos = ?, coverTransparent = ?, published = ?,
			access = ?, codes = ?, files = ?, links = ?, gateTitle = ?, gateText = ?, buttonLabel = ?, seoTitle = ?, seoDescription = ?, noindex = ?,
			requireForm = ?, formId = ?, updatedAt = ?, publishedAt = ?, updatedBy = ? WHERE id = ?`, append(args, id)...)
	}
	if httpx.IsDuplicateKey(err) {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("já existe um material no endereço /materiais/%s", in.Slug)})
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if _, err := tx.Exec(`DELETE FROM MaterialCode WHERE materialId = ?`, id); err != nil {
		httpx.Err(w, err)
		return
	}
	for _, c := range in.Codes {
		if _, err := tx.Exec(`INSERT INTO MaterialCode (code, materialId) VALUES (?, ?)`, c, id); err != nil {
			if httpx.IsDuplicateKey(err) {
				httpx.JSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("o código %q já pertence a outro material", c)})
				return
			}
			httpx.Err(w, err)
			return
		}
	}
	if err := tx.Commit(); err != nil {
		httpx.Err(w, err)
		return
	}
	m, err := mod.getMaterial("id = ?", id)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	slugs := []string{m.Slug}
	if prev != nil && prev.Slug != m.Slug {
		slugs = append(slugs, prev.Slug)
	}
	mod.deps.NotifySite(materialPaths(slugs...))
	status := http.StatusOK
	if prev == nil {
		status = http.StatusCreated
	}
	httpx.JSON(w, status, m)
}

// firstPublishedAt: a data da primeira publicação, que nunca volta a ser vazia. Despublicar não a apaga: é ela que
// trava o endereço (saveMaterial), e um material despublicado e republicado com outro título continuaria no
// endereço do link já compartilhado. nil = nunca foi publicado.
func firstPublishedAt(prev *Material, published bool, now time.Time) any {
	if prev != nil && prev.PublishedAt != nil {
		return *prev.PublishedAt
	}
	if published {
		return now
	}
	return nil
}

// ---- público ----

func (mod *Module) handlePublicMaterial(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	m, err := mod.getMaterial("slug = ? AND published = 1", r.PathValue("slug"))
	if errors.Is(err, sql.ErrNoRows) {
		httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, publicView(m, false, false))
}

// MaterialCard é o material visto de fora na galeria de /materiais: só o que o card mostra. Daqui nunca sai corpo,
// arquivo, link nem código — quem quer o material abre /materiais/<slug> e manda os dados no formulário.
type MaterialCard struct {
	Title            string  `json:"title"`
	Slug             string  `json:"slug"`
	Excerpt          string  `json:"excerpt"`
	CoverImageURL    *string `json:"coverImageUrl,omitempty"`
	CoverImagePos    int     `json:"coverImagePos"`
	CoverTransparent bool    `json:"coverTransparent"`
	// RequireForm: o card pode avisar que este material pede os dados antes de abrir.
	RequireForm bool `json:"requireForm"`
	// FileCount: quantos arquivos o material entrega ("3 arquivos" no card), sem o nome nem o endereço de nenhum.
	FileCount   int        `json:"fileCount"`
	PublishedAt *time.Time `json:"publishedAt,omitempty"`
}

// materialCardsLimit: teto de cards da galeria. A Kalidash tem dezenas de materiais, não milhares; o teto existe
// para a rota pública não virar uma cópia da tabela inteira se um dia publicarem em massa.
const materialCardsLimit = 200

// mod.handlePublicMaterials lista os materiais livres publicados para a galeria de /materiais. Os por código ficam de
// fora: abrem só com a senha, pelo link ou pelo campo "Abrir com código" da galeria. Todos pedem os dados antes. A
// página não tem link no site: só chega nela quem recebeu o endereço da Kalidash. Os mais novos primeiro.
func (mod *Module) handlePublicMaterials(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	rows, err := mod.db.Query(`SELECT title, slug, COALESCE(excerpt, ''), coverImageUrl, coverImagePos, coverTransparent, files, publishedAt
		FROM Material WHERE published = 1 AND access <> 'CODE' ORDER BY COALESCE(publishedAt, updatedAt) DESC LIMIT ?`, materialCardsLimit)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	out := []MaterialCard{}
	for rows.Next() {
		var c MaterialCard
		var cover sql.NullString
		var files []byte
		var pub sql.NullTime
		if err := rows.Scan(&c.Title, &c.Slug, &c.Excerpt, &cover, &c.CoverImagePos, &c.CoverTransparent, &files, &pub); err != nil {
			httpx.Err(w, err)
			return
		}
		if cover.Valid && cover.String != "" {
			c.CoverImageURL = &cover.String
		}
		if pub.Valid {
			c.PublishedAt = &pub.Time
		}
		c.RequireForm = true // todo material pede os dados antes de abrir
		c.FileCount = len(dbx.DecodeJSON(files, []MaterialFile{}))
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// unlocksPerMinute limita tentativas de código por IP (evita adivinhar código na força bruta).
const unlocksPerMinute = 20

// unlockFailuresPerMinute: teto de códigos errados por minuto no site inteiro. O limite por IP sozinho não basta:
// o IP vem do X-Forwarded-For, que quem chama a API direto pode inventar a cada pedido. Este teto não depende de IP
// e só conta erros (a página de um material confere o código salvo a cada visita, e isso não pode gastar a cota).
// Passado o teto, a conferência para por até um minuto para todos; com códigos de 4+ caracteres
// (minCodeLen), adivinhar um leva dias.
const unlockFailuresPerMinute = 60

// mod.handleMaterialUnlock confere o código ou o comprovante do banner do blog. Com slug, o código precisa ser
// daquele material; sem slug (a tela geral /materiais), o código leva ao material dono dele. O comprovante (token,
// devolvido por POST /api/public/leads na inscrição do banner) só abre o material pedido. Devolve o material inteiro.
func (mod *Module) handleMaterialUnlock(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	if !mod.deps.Allow("material-unlock:"+httpx.ClientIP(r), unlocksPerMinute) {
		w.Header().Set("Retry-After", "60")
		httpx.JSON(w, http.StatusTooManyRequests, map[string]string{"error": "Muitas tentativas. Espere um minuto e tente de novo."})
		return
	}
	var in struct {
		Code  string `json:"code"`
		Slug  string `json:"slug"`
		Token string `json:"token"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	if in.Token != "" {
		mod.unlockByToken(w, in.Token, in.Slug)
		return
	}
	now := mod.now()
	ipKey := "ip:" + httpx.ClientIP(r)
	const unlockIPFailuresPerMinute = 10
	// Limite por IP vem antes do teto global: um único IP barulhento leva 429 sem travar o site inteiro para os demais.
	if mod.unlockFails.Full(ipKey, unlockIPFailuresPerMinute, now) || mod.unlockFails.Full("", unlockFailuresPerMinute, now) {
		w.Header().Set("Retry-After", "60")
		httpx.JSON(w, http.StatusTooManyRequests, map[string]string{"error": "Muitas tentativas de código agora. Espere um minuto e tente de novo."})
		return
	}
	code := normalizeCode(in.Code)
	wrong := func() {
		mod.unlockFails.Add(ipKey, now)
		mod.unlockFails.Add("", now)
		httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "Código não encontrado. Confira e tente de novo."})
	}
	if !materialCodeRe.MatchString(code) { // vazio, curto demais ou com caractere que nenhum código tem
		wrong()
		return
	}
	// Busca indexada via MaterialCode (PK em code) + PK de Material (sem full scan JSON_CONTAINS).
	m, err := mod.getMaterial("id = (SELECT materialId FROM MaterialCode WHERE code = ? LIMIT 1) AND published = 1", code)
	if errors.Is(err, sql.ErrNoRows) {
		wrong()
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if in.Slug != "" && m.Slug != in.Slug {
		wrong()
		return
	}
	httpx.JSON(w, http.StatusOK, publicView(m, true, false)) // o código abre; o formulário, se pedido, ainda falta
}

// mod.unlockByToken abre o material com um comprovante: o do formulário "Material" (MaterialGrant, só sai com o
// código certo no material por código) ou o do banner de um artigo que o entrega (lista da newsletter). O
// comprovante é aleatório (48 caracteres) e não entra no teto de códigos errados.
func (mod *Module) unlockByToken(w http.ResponseWriter, token, slug string) {
	notFound := func() {
		httpx.JSON(w, http.StatusNotFound, map[string]string{"error": "Link de acesso inválido. Peça o material de novo no artigo."})
	}
	if slug == "" {
		notFound()
		return
	}
	m, err := mod.getMaterial("slug = ? AND published = 1", slug)
	if errors.Is(err, sql.ErrNoRows) {
		notFound()
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	ok, err := mod.granted(token, m.Slug)
	if err == nil && !ok {
		ok, err = mod.deps.Granted(token, m.Slug)
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if !ok {
		notFound()
		return
	}
	httpx.JSON(w, http.StatusOK, publicView(m, true, true))
}

// ---- comprovante do formulário "Material" ----

// GrantError é uma recusa de CanGrant, com a mensagem para a pessoa e o status HTTP.
type GrantError struct {
	Status  int
	Message string
}

func (e *GrantError) Error() string { return e.Message }

// SourcePrefix é o começo da origem do envio do formulário de um material: "site-material-<slug>".
const SourcePrefix = "site-material-"

// SlugFromSource devolve o slug do material quando a origem é a do formulário "Material".
func SlugFromSource(source string) (string, bool) {
	slug, ok := strings.CutPrefix(strings.TrimSpace(source), SourcePrefix)
	if !ok || slug == "" {
		return "", false
	}
	return slug, true
}

// GrantInfo: o que o lead do material guarda dele. Code só vem quando o código do link é deste material.
type GrantInfo struct {
	Title  string
	Code   string
	FormID string
}

// asksForm: o material pede os dados antes de abrir. Todos pedem, livre ou por código (call de 16/12/2026).
func asksForm(Material) bool { return true }

// CanGrant confere, antes de gravar o lead, se o envio pode abrir o material: ele existe, está publicado e, no material
// por código, o código enviado é um dos dele (é a senha). O código válido volta em GrantInfo.Code para ficar no lead.
// No material livre, código estranho é só ignorado.
func (mod *Module) CanGrant(slug, code string) (GrantInfo, error) {
	m, err := mod.getMaterial("slug = ? AND published = 1", slug)
	if errors.Is(err, sql.ErrNoRows) {
		return GrantInfo{}, &GrantError{http.StatusNotFound, "Este material não está mais no ar."}
	}
	if err != nil {
		return GrantInfo{}, err
	}
	info := GrantInfo{Title: m.Title, FormID: m.FormID}
	if n := normalizeCode(code); n != "" {
		for _, c := range m.Codes {
			if c == n {
				info.Code = n
				break
			}
		}
	}
	if m.Access == "CODE" && info.Code == "" {
		return GrantInfo{}, &GrantError{http.StatusForbidden, "Este material abre com um código. Confira o código que veio no link e tente de novo."}
	}
	return info, nil
}

// FormOf devolve o formulário que o material publicado pede ("" = o padrão) e se ele pede formulário.
func (mod *Module) FormOf(slug string) (formID string, requireForm bool, err error) {
	m, err := mod.getMaterial("slug = ? AND published = 1", slug)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	return m.FormID, asksForm(m), err
}

// Grant cria o comprovante que abre o material (chame depois de CanGrant e de gravar o lead).
func (mod *Module) Grant(slug, eventID string) (string, error) {
	token := storage.RandomToken(24)
	if len(token) < 32 {
		return "", errors.New("não consegui gerar o comprovante")
	}
	_, err := mod.db.Exec(`INSERT INTO MaterialGrant (token, slug, eventId, createdAt) VALUES (?, ?, ?, ?)`,
		token, slug, dbx.NullStr(text.Trunc(eventID, 64)), mod.now())
	return token, err
}

// mod.granted diz se o comprovante é de um envio do formulário deste material.
func (mod *Module) granted(token, slug string) (bool, error) {
	if len(token) < 32 {
		return false, nil
	}
	var n int
	err := mod.db.QueryRow(`SELECT COUNT(*) FROM MaterialGrant WHERE token = ? AND slug = ?`, token, slug).Scan(&n)
	return n > 0, err
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

// ---- upload de arquivos ----

const maxMaterialFileBytes = 50 << 20 // 50 MB

// materialFileTypes: extensões aceitas e o tipo servido. Nada que rode no navegador (html, svg, js) nem executável.
var materialFileTypes = map[string]string{
	"pdf": "application/pdf", "zip": "application/zip", "csv": "text/csv; charset=utf-8", "txt": "text/plain; charset=utf-8",
	"md":   "text/markdown; charset=utf-8",
	"xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xls": "application/vnd.ms-excel",
	"docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "doc": "application/msword",
	"pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation", "ppt": "application/vnd.ms-powerpoint",
	"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif",
	"mp3": "audio/mpeg", "mp4": "video/mp4", "json": "application/json",
}

// fileNameSafe deixa só letras, números, ponto, hífen e sublinhado no nome guardado.
func fileNameSafe(name string) string {
	base := strings.TrimSuffix(filepath.Base(name), filepath.Ext(name))
	var b strings.Builder
	for _, r := range normalizeCode(strings.Join(strings.Fields(base), "-")) {
		ok := (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_'
		if ok {
			b.WriteRune(r)
		} else if b.Len() > 0 && !strings.HasSuffix(b.String(), "-") {
			b.WriteRune('-')
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		out = "arquivo"
	}
	return text.Trunc(out, 80)
}

func (mod *Module) handleMaterialUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httpx.MethodNotAllowed(w)
		return
	}
	if mod.deps.Uploader() == nil {
		httpx.JSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Upload não configurado no servidor (faltam as variáveis do R2)."})
		return
	}
	if !mod.deps.Allow("upload:"+httpx.ClientIP(r), storage.UploadsPerMinute) {
		w.Header().Set("Retry-After", "60")
		httpx.JSON(w, http.StatusTooManyRequests, map[string]string{"error": "Muitos envios em pouco tempo. Tente de novo em instantes."})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxMaterialFileBytes+(1<<20))
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		httpx.JSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Arquivo maior que 50 MB ou formulário inválido."})
		return
	}
	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "Envie o arquivo no campo 'file'."})
		return
	}
	defer file.Close()
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(hdr.Filename)), ".")
	ctype, ok := materialFileTypes[ext]
	if !ok {
		httpx.JSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "Formato não aceito. Envie PDF, planilha, documento, apresentação, ZIP, imagem, áudio ou vídeo."})
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, maxMaterialFileBytes+1))
	if err != nil {
		httpx.JSON(w, http.StatusInternalServerError, map[string]string{"error": "Não foi possível ler o arquivo."})
		return
	}
	if len(data) > maxMaterialFileBytes {
		httpx.JSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Arquivo maior que 50 MB."})
		return
	}
	// Conteúdo que o navegador executaria (HTML/SVG/XML disfarçado) ou assinatura incompatível com a extensão não entra.
	if sniff := http.DetectContentType(data); strings.HasPrefix(sniff, "text/html") || strings.HasPrefix(sniff, "text/xml") {
		httpx.JSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "O conteúdo do arquivo parece uma página HTML. Envie o arquivo original."})
		return
	}
	if !validMaterialMagic(ext, data) {
		httpx.JSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "O conteúdo do arquivo não confere com a extensão enviada."})
		return
	}
	name := fileNameSafe(hdr.Filename) + "." + ext
	key := fmt.Sprintf("materiais/%d-%s/%s", time.Now().Unix(), storage.RandomToken(8), name)
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	url, err := mod.deps.Uploader().Put(ctx, storage.Object{
		Key: key, Body: data, ContentType: ctype,
		ContentDisposition: mime.FormatMediaType("attachment", map[string]string{"filename": name}),
	})
	if err != nil {
		log.Println("Erro ao subir arquivo de material pro R2:", err)
		httpx.JSON(w, http.StatusBadGateway, map[string]string{"error": "Não foi possível subir o arquivo pro storage."})
		return
	}
	display := strings.TrimSuffix(filepath.Base(hdr.Filename), filepath.Ext(hdr.Filename))
	httpx.JSON(w, http.StatusOK, MaterialFile{Name: text.Trunc(display, 160), URL: url, Size: int64(len(data)), Type: ext})
}

// validMaterialMagic confere assinatura real para formatos binários/imagem/áudio/vídeo e barra HTML/SVG em texto.
func validMaterialMagic(ext string, data []byte) bool {
	if len(data) == 0 {
		return false
	}
	hasPrefix := func(p ...byte) bool { return len(data) >= len(p) && string(data[:len(p)]) == string(p) }
	switch ext {
	case "pdf":
		head := data
		if len(head) > 1024 {
			head = head[:1024]
		}
		return strings.Contains(string(head), "%PDF-")
	case "zip", "xlsx", "docx", "pptx":
		return hasPrefix('P', 'K', 0x03, 0x04) || hasPrefix('P', 'K', 0x05, 0x06) || hasPrefix('P', 'K', 0x07, 0x08)
	case "xls", "doc", "ppt":
		return hasPrefix(0xD0, 0xCF, 0x11, 0xE0) || hasPrefix('P', 'K', 0x03, 0x04)
	case "png":
		return hasPrefix(0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n')
	case "jpg", "jpeg":
		return hasPrefix(0xFF, 0xD8, 0xFF)
	case "gif":
		return hasPrefix('G', 'I', 'F', '8', '7', 'a') || hasPrefix('G', 'I', 'F', '8', '9', 'a')
	case "webp":
		return len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP"
	case "mp3":
		return hasPrefix('I', 'D', '3') || (len(data) >= 2 && data[0] == 0xFF && (data[1]&0xE0) == 0xE0)
	case "mp4":
		return len(data) >= 12 && string(data[4:8]) == "ftyp"
	case "json":
		return json.Valid(data)
	case "csv", "txt", "md":
		head := data
		if len(head) > 4096 {
			head = head[:4096]
		}
		low := strings.ToLower(string(head))
		return !strings.Contains(low, "<html") && !strings.Contains(low, "<script") && !strings.Contains(low, "<svg") && !strings.Contains(low, "<!doctype html")
	}
	return true
}

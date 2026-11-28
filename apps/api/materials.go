package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

// Materiais Kalidash (nível 1): páginas de entrega de materiais (guias, planilhas, templates) no site, em
// /materiais/<slug>. Parecido com o blog, mas feito para entregar: cada material tem conteúdo no mesmo editor do
// blog, arquivos para baixar (no R2), links e um modo de acesso:
//   FREE  qualquer pessoa com o link vê tudo
//   CODE  a pessoa digita um código (o que aparece no vídeo ou no post) para liberar; sem o código a API só
//         devolve título, resumo, capa e os textos da tela de código
//
// Os códigos são únicos entre todos os materiais e comparados sem diferença de maiúsculas, acentos e espaços:
// "138 DR" e "138dr" são o mesmo código. /materiais (sem slug) é a tela de código geral: o código leva ao material.
//
// Rotas do admin (escopos do blog: ler = blog:read, gravar = blog:write):
//   GET/POST /api/materials · GET/PUT/DELETE /api/materials/{id} · POST /api/materials/upload
// Rotas públicas (o site, sem login): GET /api/public/materials/{slug} · POST /api/public/materials/unlock
//
// Limite: os arquivos ficam no R2 com endereço público (nome aleatório, impossível de adivinhar). Quem tiver o
// endereço baixa sem código. Para o nível 1 isso basta; links com prazo de validade ficam para depois.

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
	ID             string         `json:"id"`
	Title          string         `json:"title"`
	Slug           string         `json:"slug"`
	Excerpt        string         `json:"excerpt"`
	Body           string         `json:"body,omitempty"`
	BodyJSON       *string        `json:"bodyJson,omitempty"`
	CoverImageURL  *string        `json:"coverImageUrl,omitempty"`
	CoverImagePos  int            `json:"coverImagePos"`
	Published      bool           `json:"published"`
	Access         string         `json:"access"` // FREE | CODE
	Codes          []string       `json:"codes,omitempty"`
	Files          []MaterialFile `json:"files"`
	Links          []MaterialLink `json:"links"`
	GateTitle      string         `json:"gateTitle"`
	GateText       string         `json:"gateText"`
	ButtonLabel    string         `json:"buttonLabel"`
	SeoTitle       *string        `json:"seoTitle,omitempty"`
	SeoDescription *string        `json:"seoDescription,omitempty"`
	Noindex        bool           `json:"noindex"`
	CreatedAt      time.Time      `json:"createdAt"`
	UpdatedAt      time.Time      `json:"updatedAt"`
	PublishedAt    *time.Time     `json:"publishedAt,omitempty"`
	UpdatedBy      string         `json:"updatedBy,omitempty"`
	// Locked: na rota pública, o material pede código e ainda não foi liberado (corpo, arquivos e links vazios).
	Locked bool `json:"locked,omitempty"`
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
	updatedBy VARCHAR(160) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`

func ensureMaterialSchema() {
	if _, err := db.Exec(materialSchema); err != nil {
		log.Fatal("❌ Erro ao criar tabela Material:", err)
	}
	ensureMaterialSettingsSchema()
}

func registerMaterialRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/materials", enableCORS(handleMaterials))
	mux.HandleFunc("/api/materials/upload", enableCORS(handleMaterialUpload))
	mux.HandleFunc("/api/materials/settings", enableCORS(handleMaterialSettings))
	mux.HandleFunc("/api/materials/{id}", enableCORS(handleMaterialByID))
	mux.HandleFunc("/api/public/materials/unlock", enableCORS(handleMaterialUnlock))
	mux.HandleFunc("/api/public/materials/settings", enableCORS(handlePublicMaterialSettings))
	mux.HandleFunc("/api/public/materials/{slug}", enableCORS(handlePublicMaterial))
}

// ---- códigos ----

// normalizeCode tira espaços, hífens soltos e acentos e põe em minúsculas: "138 DR" == "138dr".
func normalizeCode(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(strings.TrimSpace(s)) {
		switch {
		case unicode.IsSpace(r):
			continue
		case strings.ContainsRune("áàâãä", r):
			b.WriteRune('a')
		case strings.ContainsRune("éèêë", r):
			b.WriteRune('e')
		case strings.ContainsRune("íìîï", r):
			b.WriteRune('i')
		case strings.ContainsRune("óòôõö", r):
			b.WriteRune('o')
		case strings.ContainsRune("úùûü", r):
			b.WriteRune('u')
		case r == 'ç':
			b.WriteRune('c')
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

var materialCodeRe = regexp.MustCompile(`^[a-z0-9_-]{2,40}$`)

// ---- leitura ----

const materialCols = `id, title, slug, COALESCE(excerpt, ''), COALESCE(body, ''), bodyJson, coverImageUrl, coverImagePos, published, access,
	codes, files, links, gateTitle, gateText, buttonLabel, seoTitle, seoDescription, noindex, createdAt, updatedAt, publishedAt, COALESCE(updatedBy, '')`

func scanMaterial(sc interface{ Scan(...any) error }) (Material, error) {
	var m Material
	var bodyJSON, cover, seoT, seoD sql.NullString
	var codes, files, links []byte
	var pub sql.NullTime
	err := sc.Scan(&m.ID, &m.Title, &m.Slug, &m.Excerpt, &m.Body, &bodyJSON, &cover, &m.CoverImagePos, &m.Published, &m.Access,
		&codes, &files, &links, &m.GateTitle, &m.GateText, &m.ButtonLabel, &seoT, &seoD, &m.Noindex, &m.CreatedAt, &m.UpdatedAt, &pub, &m.UpdatedBy)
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
	m.Codes = decodeJSON(codes, []string{})
	m.Files = decodeJSON(files, []MaterialFile{})
	m.Links = decodeJSON(links, []MaterialLink{})
	return m, nil
}

func getMaterial(cond string, arg any) (Material, error) {
	return scanMaterial(db.QueryRow(`SELECT `+materialCols+` FROM Material WHERE `+cond, arg))
}

// publicView: o que o site pode ver. Material com código e ainda não liberado perde corpo, arquivos e links. Os
// códigos nunca saem na rota pública.
func publicView(m Material, unlocked bool) Material {
	m.Codes = nil
	m.BodyJSON = nil
	m.UpdatedBy = ""
	if m.Access == "CODE" && !unlocked {
		m.Locked = true
		m.Body = ""
		m.Files = []MaterialFile{}
		m.Links = []MaterialLink{}
	}
	return m
}

// ---- validação ----

type materialInput struct {
	Title          string         `json:"title"`
	Slug           string         `json:"slug"`
	Excerpt        string         `json:"excerpt"`
	Body           string         `json:"body"`
	BodyJSON       *string        `json:"bodyJson"`
	CoverImageURL  string         `json:"coverImageUrl"`
	CoverImagePos  *int           `json:"coverImagePos"`
	Published      bool           `json:"published"`
	Access         string         `json:"access"`
	Codes          []string       `json:"codes"`
	Files          []MaterialFile `json:"files"`
	Links          []MaterialLink `json:"links"`
	GateTitle      string         `json:"gateTitle"`
	GateText       string         `json:"gateText"`
	ButtonLabel    string         `json:"buttonLabel"`
	SeoTitle       string         `json:"seoTitle"`
	SeoDescription string         `json:"seoDescription"`
	Noindex        bool           `json:"noindex"`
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
	in.Slug = slugify(in.Title)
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
			return fmt.Sprintf("o código %q não serve: use de 2 a 40 letras, números, hífen ou sublinhado", c)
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
		if !isHTTPURL(f.URL) {
			return "endereço de arquivo inválido: " + f.URL
		}
		if f.Name == "" {
			f.Name = filepath.Base(f.URL)
		}
		f.Name = truncRunes(f.Name, 160)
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
		if !isHTTPURL(l.URL) {
			return "link inválido: " + l.URL
		}
		l.Label = truncRunes(firstNonEmpty(l.Label, l.URL), 120)
		links = append(links, l)
	}
	if len(links) > 20 {
		return "no máximo 20 links por material"
	}
	in.Links = links
	in.CoverImageURL = strings.TrimSpace(in.CoverImageURL)
	if in.CoverImageURL != "" && !isHTTPURL(in.CoverImageURL) {
		return "endereço da capa inválido"
	}
	in.GateTitle = truncRunes(strings.TrimSpace(in.GateTitle), 255)
	in.GateText = truncRunes(strings.TrimSpace(in.GateText), 600)
	in.ButtonLabel = truncRunes(strings.TrimSpace(in.ButtonLabel), 80)
	in.SeoTitle = truncRunes(strings.TrimSpace(in.SeoTitle), 255)
	in.SeoDescription = truncRunes(strings.TrimSpace(in.SeoDescription), 500)
	in.Excerpt = strings.TrimSpace(in.Excerpt)
	return ""
}

// codeTaken devolve o título do outro material que já usa um destes códigos ("" = livre).
func codeTaken(codes []string, exceptID string) (string, string, error) {
	if len(codes) == 0 {
		return "", "", nil
	}
	rows, err := db.Query(`SELECT id, title, codes FROM Material WHERE id <> ? AND codes IS NOT NULL`, exceptID)
	if err != nil {
		return "", "", err
	}
	defer rows.Close()
	want := map[string]bool{}
	for _, c := range codes {
		want[c] = true
	}
	for rows.Next() {
		var id, title string
		var raw []byte
		if err := rows.Scan(&id, &title, &raw); err != nil {
			return "", "", err
		}
		for _, c := range decodeJSON(raw, []string{}) {
			if want[c] {
				return title, c, nil
			}
		}
	}
	return "", "", rows.Err()
}

// uniqueMaterialSlug devolve base, ou base-2, base-3... o primeiro livre (sem contar o próprio material).
func uniqueMaterialSlug(base, id string) (string, error) {
	for n := 1; n < 1000; n++ {
		slug := base
		if n > 1 {
			slug = fmt.Sprintf("%s-%d", base, n)
		}
		if reservedMaterialSlugs[slug] {
			continue
		}
		var other string
		err := db.QueryRow(`SELECT id FROM Material WHERE slug = ? AND id <> ? LIMIT 1`, slug, id).Scan(&other)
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

func handleMaterials(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		rows, err := db.Query(`SELECT ` + materialCols + ` FROM Material ORDER BY updatedAt DESC`)
		if err != nil {
			writeErr(w, err)
			return
		}
		defer rows.Close()
		out := []Material{}
		for rows.Next() {
			m, err := scanMaterial(rows)
			if err != nil {
				writeErr(w, err)
				return
			}
			m.Body, m.BodyJSON = "", nil // a lista não precisa do conteúdo
			out = append(out, m)
		}
		writeJSON(w, http.StatusOK, out)
	case http.MethodPost:
		saveMaterial(w, r, "")
	default:
		methodNotAllowed(w)
	}
}

func handleMaterialByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	switch r.Method {
	case http.MethodGet:
		m, err := getMaterial("id = ?", id)
		if errors.Is(err, sql.ErrNoRows) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
			return
		}
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, m)
	case http.MethodPut:
		saveMaterial(w, r, id)
	case http.MethodDelete:
		var slug string
		if err := db.QueryRow(`SELECT slug FROM Material WHERE id = ?`, id).Scan(&slug); errors.Is(err, sql.ErrNoRows) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
			return
		} else if err != nil {
			writeErr(w, err)
			return
		}
		if _, err := db.Exec(`DELETE FROM Material WHERE id = ?`, id); err != nil {
			writeErr(w, err)
			return
		}
		log.Printf("AUTH: %s excluiu o material %s (%s)", actorName(r), slug, id)
		notifySite(materialPaths(slug))
		w.WriteHeader(http.StatusNoContent)
	default:
		methodNotAllowed(w)
	}
}

func saveMaterial(w http.ResponseWriter, r *http.Request, id string) {
	var in materialInput
	r.Body = http.MaxBytesReader(w, r.Body, 8<<20)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	if msg := validateMaterial(&in); msg != "" {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": msg})
		return
	}
	var prev *Material
	if id != "" {
		m, err := getMaterial("id = ?", id)
		if errors.Is(err, sql.ErrNoRows) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
			return
		}
		if err != nil {
			writeErr(w, err)
			return
		}
		prev = &m
	}
	// Já publicado uma vez: o endereço fica fixo, para não quebrar link compartilhado (vídeo, post, QR code).
	if prev != nil && prev.PublishedAt != nil {
		in.Slug = prev.Slug
	} else if slug, err := uniqueMaterialSlug(in.Slug, id); err != nil {
		writeErr(w, err)
		return
	} else {
		in.Slug = slug
	}
	if title, code, err := codeTaken(in.Codes, id); err != nil {
		writeErr(w, err)
		return
	} else if title != "" {
		writeJSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("o código %q já é do material %q", code, title)})
		return
	}
	now := time.Now()
	pos := 50
	if in.CoverImagePos != nil {
		pos = max(0, min(100, *in.CoverImagePos))
	}
	var publishedAt any
	if in.Published {
		publishedAt = now
		if prev != nil && prev.PublishedAt != nil {
			publishedAt = *prev.PublishedAt
		}
	}
	actor := actorName(r)
	args := []any{in.Title, in.Slug, in.Excerpt, in.Body, in.BodyJSON, nullStr(in.CoverImageURL), pos, in.Published, in.Access,
		jsonOrNull(in.Codes), jsonOrNull(in.Files), jsonOrNull(in.Links), in.GateTitle, in.GateText, in.ButtonLabel,
		nullStr(in.SeoTitle), nullStr(in.SeoDescription), in.Noindex, now, publishedAt, actor}
	var err error
	if id == "" {
		id = wfID("mat")
		_, err = db.Exec(`INSERT INTO Material (title, slug, excerpt, body, bodyJson, coverImageUrl, coverImagePos, published, access, codes, files, links,
			gateTitle, gateText, buttonLabel, seoTitle, seoDescription, noindex, updatedAt, publishedAt, updatedBy, id, createdAt)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, append(args, id, now)...)
	} else {
		_, err = db.Exec(`UPDATE Material SET title = ?, slug = ?, excerpt = ?, body = ?, bodyJson = ?, coverImageUrl = ?, coverImagePos = ?, published = ?,
			access = ?, codes = ?, files = ?, links = ?, gateTitle = ?, gateText = ?, buttonLabel = ?, seoTitle = ?, seoDescription = ?, noindex = ?,
			updatedAt = ?, publishedAt = ?, updatedBy = ? WHERE id = ?`, append(args, id)...)
	}
	if isDuplicateKey(err) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": fmt.Sprintf("já existe um material no endereço /materiais/%s", in.Slug)})
		return
	}
	if err != nil {
		writeErr(w, err)
		return
	}
	m, err := getMaterial("id = ?", id)
	if err != nil {
		writeErr(w, err)
		return
	}
	slugs := []string{m.Slug}
	if prev != nil && prev.Slug != m.Slug {
		slugs = append(slugs, prev.Slug)
	}
	notifySite(materialPaths(slugs...))
	status := http.StatusOK
	if prev == nil {
		status = http.StatusCreated
	}
	writeJSON(w, status, m)
}

// ---- público ----

func handlePublicMaterial(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	m, err := getMaterial("slug = ? AND published = 1", r.PathValue("slug"))
	if errors.Is(err, sql.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "material não encontrado"})
		return
	}
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, publicView(m, false))
}

// unlocksPerMinute limita tentativas de código por IP (evita adivinhar código na força bruta).
const unlocksPerMinute = 20

// handleMaterialUnlock confere o código. Com slug, o código precisa ser daquele material; sem slug (a tela geral
// /materiais), o código leva ao material dono dele. Devolve o material inteiro.
func handleMaterialUnlock(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	if !allowRateLimit("material-unlock:"+clientIP(r), unlocksPerMinute, time.Now()) {
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Muitas tentativas. Espere um minuto e tente de novo."})
		return
	}
	var in struct {
		Code string `json:"code"`
		Slug string `json:"slug"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	code := normalizeCode(in.Code)
	wrong := func() {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Código não encontrado. Confira e tente de novo."})
	}
	if code == "" {
		wrong()
		return
	}
	cond, arg := "published = 1 AND JSON_CONTAINS(codes, ?)", any(string(must(json.Marshal(code))))
	rows, err := db.Query(`SELECT `+materialCols+` FROM Material WHERE `+cond, arg)
	if err != nil {
		writeErr(w, err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		m, err := scanMaterial(rows)
		if err != nil {
			writeErr(w, err)
			return
		}
		if in.Slug != "" && m.Slug != in.Slug {
			continue
		}
		writeJSON(w, http.StatusOK, publicView(m, true))
		return
	}
	wrong()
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
	return truncRunes(out, 80)
}

func handleMaterialUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	if s3Client == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Upload não configurado no servidor (faltam as variáveis do R2)."})
		return
	}
	if !allowRateLimit("upload:"+clientIP(r), uploadsPerMinute, time.Now()) {
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Muitos envios em pouco tempo. Tente de novo em instantes."})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxMaterialFileBytes+(1<<20))
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Arquivo maior que 50 MB ou formulário inválido."})
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Envie o arquivo no campo 'file'."})
		return
	}
	defer file.Close()
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(hdr.Filename)), ".")
	ctype, ok := materialFileTypes[ext]
	if !ok {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "Formato não aceito. Envie PDF, planilha, documento, apresentação, ZIP, imagem, áudio ou vídeo."})
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, maxMaterialFileBytes+1))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Não foi possível ler o arquivo."})
		return
	}
	if len(data) > maxMaterialFileBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Arquivo maior que 50 MB."})
		return
	}
	// Conteúdo que o navegador executaria (HTML disfarçado de .txt, por exemplo) não entra.
	if sniff := http.DetectContentType(data); strings.HasPrefix(sniff, "text/html") || strings.HasPrefix(sniff, "text/xml") {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "O conteúdo do arquivo parece uma página HTML. Envie o arquivo original."})
		return
	}
	rnd := make([]byte, 8)
	_, _ = rand.Read(rnd)
	name := fileNameSafe(hdr.Filename) + "." + ext
	key := fmt.Sprintf("materiais/%d-%s/%s", time.Now().Unix(), hex.EncodeToString(rnd), name)
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	_, err = s3Client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:             aws.String(r2Bucket),
		Key:                aws.String(key),
		Body:               bytes.NewReader(data),
		ContentType:        aws.String(ctype),
		ContentDisposition: aws.String(mime.FormatMediaType("attachment", map[string]string{"filename": name})),
		CacheControl:       aws.String("public, max-age=31536000, immutable"),
	})
	if err != nil {
		log.Println("Erro ao subir arquivo de material pro R2:", err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Não foi possível subir o arquivo pro storage."})
		return
	}
	display := strings.TrimSuffix(filepath.Base(hdr.Filename), filepath.Ext(hdr.Filename))
	writeJSON(w, http.StatusOK, MaterialFile{Name: truncRunes(display, 160), URL: r2PublicURL + "/" + key, Size: int64(len(data)), Type: ext})
}

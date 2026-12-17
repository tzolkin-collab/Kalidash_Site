package blog

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/settings"
	"kalidash-logs/internal/platform/text"
	"log"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Article é o modelo real do blog (Go + MySQL) — substitui o Sanity, que não fica mais no ar.
// Sem "status"/agendamento: isso não existia no schema anterior e não tem uso real ainda; fica
// só "published" (rascunho/publicado). "categories" é JSON solto (como Opportunity.tags já faz),
// sem tabela própria — nada demais, como pedido.
type Article struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Slug    string `json:"slug"`
	Excerpt string `json:"excerpt"`
	Body    string `json:"body"` // HTML gerado pelo BlockNote (blocksToHTMLLossy), é o que o site renderiza
	// BodyJSON: o documento nativo do BlockNote (editor.document), fonte de verdade pra reedição.
	// O editor nunca reimporta o `body` (HTML) de volta pra blocos — evita degradação de ida-e-volta
	// do export "lossy". Nulo pros 4 artigos migrados do mock antigo (nunca passaram pelo BlockNote);
	// o editor detecta isso e abre o body como HTML puro na primeira edição.
	BodyJSON       *string    `json:"bodyJson,omitempty"`
	CoverImageURL  *string    `json:"coverImageUrl,omitempty"`
	CoverImagePos  int        `json:"coverImagePos"` // 0–100, object-position vertical da capa
	Featured       bool       `json:"featured"`
	Published      bool       `json:"published"`
	AuthorName     string     `json:"authorName"`
	Categories     []string   `json:"categories"`
	SeoTitle       *string    `json:"seoTitle,omitempty"`
	SeoDescription *string    `json:"seoDescription,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
	PublishedAt    *time.Time `json:"publishedAt,omitempty"`
	// BC-1 (SEO). OgImageURL: imagem do compartilhamento (vazia: a capa). CanonicalURL: só quando o artigo foi
	// publicado antes em outro endereço (vazia: o próprio /blog/slug). Noindex: publicado, mas fora do Google e
	// do sitemap. ContentUpdatedAt: o "Atualizado em" do site; muda só quando título, resumo ou texto de um
	// artigo já publicado mudam (salvar SEO, capa ou categoria não conta).
	OgImageURL       *string    `json:"ogImageUrl,omitempty"`
	CanonicalURL     *string    `json:"canonicalUrl,omitempty"`
	Noindex          bool       `json:"noindex"`
	UpdatedBy        string     `json:"updatedBy,omitempty"`
	ContentUpdatedAt *time.Time `json:"contentUpdatedAt,omitempty"`
	// GateMaterial: o material (módulo Materiais, pelo endereço) que o banner "Material gratuito" do artigo entrega.
	// Quem deixa nome e e-mail no banner entra na lista da newsletter e recebe um link que abre o material direto,
	// sem a tela de código: os dados já foram coletados. Vazio: o banner avisa que a equipe manda o material.
	GateMaterial *string `json:"gateMaterial,omitempty"`
}

type BlogSettings struct {
	PreTitle    string `json:"preTitle"`
	TitlePrefix string `json:"titlePrefix"`
	TitleSpan   string `json:"titleSpan"`
	Description string `json:"description"`
}

// BlogCategory: cadastro gerenciado no admin (nome, slug, descrição, ordem e visibilidade),
// alimenta a barra de filtros de /blog e as páginas SEO /blog/categoria/[slug].
type BlogCategory struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	Slug           string    `json:"slug"`
	Description    string    `json:"description"`
	SortOrder      int       `json:"sortOrder"`
	Hidden         bool      `json:"hidden"`
	SeoTitle       *string   `json:"seoTitle,omitempty"`
	SeoDescription *string   `json:"seoDescription,omitempty"`
	CreatedAt      time.Time `json:"createdAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

func (mod *Module) ensureBlogSchema() {
	_, err := mod.db.Exec(`
		CREATE TABLE IF NOT EXISTS Article (
			id VARCHAR(64) PRIMARY KEY,
			title VARCHAR(255) NOT NULL,
			slug VARCHAR(255) NOT NULL UNIQUE,
			excerpt TEXT,
			body LONGTEXT,
			coverImageUrl VARCHAR(500) NULL,
			coverImagePos INT NOT NULL DEFAULT 50,
			featured TINYINT(1) NOT NULL DEFAULT 0,
			published TINYINT(1) NOT NULL DEFAULT 0,
			authorName VARCHAR(255) NOT NULL DEFAULT '',
			categories JSON NULL,
			seoTitle VARCHAR(255) NULL,
			seoDescription VARCHAR(500) NULL,
			createdAt DATETIME NOT NULL,
			updatedAt DATETIME NOT NULL,
			publishedAt DATETIME NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`)
	if err != nil {
		log.Fatal("❌ Erro ao criar tabela Article:", err)
	}

	// bodyJson: documento nativo do BlockNote (fonte de verdade do editor); a tabela já existia antes do BlockNote.
	// BC-1: colunas de SEO e "atualizado em". Aditivo e idempotente (internal/platform/migrate).
	if err := migrate.AddColumns(mod.db,
		migrate.Column{Table: "Article", Name: "bodyJson", DDL: "LONGTEXT NULL AFTER body"},
		migrate.Column{Table: "Article", Name: "ogImageUrl", DDL: "VARCHAR(500) NULL"},
		migrate.Column{Table: "Article", Name: "canonicalUrl", DDL: "VARCHAR(500) NULL"},
		migrate.Column{Table: "Article", Name: "noindex", DDL: "TINYINT(1) NOT NULL DEFAULT 0"},
		migrate.Column{Table: "Article", Name: "updatedBy", DDL: "VARCHAR(160) NULL"},
		migrate.Column{Table: "Article", Name: "contentUpdatedAt", DDL: "DATETIME NULL"},
		migrate.Column{Table: "Article", Name: "gateMaterial", DDL: "VARCHAR(191) NULL"},
	); err != nil {
		log.Fatal("❌ Blog: ", err)
	}
	if err := migrate.AddIndexes(mod.db,
		migrate.Index{Table: "Article", Name: "idx_article_pub_gate", Cols: "published, gateMaterial"},
	); err != nil {
		log.Println("⚠️ Blog índice:", err)
	}

	// Slugs antigos: trocar o slug de um artigo guarda o anterior aqui, e /blog/<antigo> responde 301 para o atual.
	_, err = mod.db.Exec(`
		CREATE TABLE IF NOT EXISTS ArticleSlugHistory (
			oldSlug VARCHAR(255) PRIMARY KEY,
			articleId VARCHAR(64) NOT NULL,
			createdAt DATETIME NOT NULL,
			INDEX idx_slughistory_article (articleId)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`)
	if err != nil {
		log.Fatal("❌ Erro ao criar tabela ArticleSlugHistory:", err)
	}

	_, err = mod.db.Exec(`
		CREATE TABLE IF NOT EXISTS BlogSettings (
			id VARCHAR(10) PRIMARY KEY,
			preTitle VARCHAR(255),
			titlePrefix VARCHAR(255),
			titleSpan VARCHAR(255),
			description TEXT
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`)
	if err != nil {
		log.Fatal("❌ Erro ao criar tabela BlogSettings:", err)
	}

	// Insert default settings if empty
	mod.db.Exec(`INSERT IGNORE INTO BlogSettings (id, preTitle, titlePrefix, titleSpan, description) VALUES ('global', '[ inteligência aplicada ao trabalho ]', 'Ideias para a próxima', 'operação.', 'Conteúdo sobre cultura, processos, tecnologia e organizações que trabalham com agentes.')`)

	_, err = mod.db.Exec(`
		CREATE TABLE IF NOT EXISTS BlogCategory (
			id VARCHAR(64) PRIMARY KEY,
			name VARCHAR(120) NOT NULL,
			slug VARCHAR(120) NOT NULL UNIQUE,
			description TEXT,
			sortOrder INT NOT NULL DEFAULT 0,
			hidden TINYINT(1) NOT NULL DEFAULT 0,
			seoTitle VARCHAR(255) NULL,
			seoDescription VARCHAR(500) NULL,
			createdAt DATETIME NOT NULL,
			updatedAt DATETIME NOT NULL
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`)
	if err != nil {
		log.Fatal("❌ Erro ao criar tabela BlogCategory:", err)
	}

	mod.seedDefaultBlogCategories()
}

// defaultReservedSlugs: slugs protegidos que não podem ser usados por artigos normais
var defaultReservedSlugs = map[string]bool{
	"blog-global": true,
	"novo":        true,
	"editar":      true,
	"preview":     true,
	"settings":    true,
	"feed":        true,
	"rss":         true,
	"categoria":   true,
	"tag":         true,
	"api":         true,
}

// isReservedSlug: lista padrão + BLOG_RESERVED_SLUGS (separada por vírgula, acrescenta; não remove).
func isReservedSlug(slug string) bool {
	s := strings.ToLower(strings.TrimSpace(slug))
	if defaultReservedSlugs[s] {
		return true
	}
	for _, extra := range strings.Split(os.Getenv("BLOG_RESERVED_SLUGS"), ",") {
		if e := strings.ToLower(strings.TrimSpace(extra)); e != "" && e == s {
			return true
		}
	}
	return false
}

func scanArticle(rows *sql.Rows) (Article, error) {
	var a Article
	var categoriesJSON []byte
	var coverPos sql.NullInt64
	var publishedAt sql.NullTime
	var bodyJSON sql.NullString
	var updatedBy sql.NullString
	var contentUpdatedAt sql.NullTime
	err := rows.Scan(
		&a.ID, &a.Title, &a.Slug, &a.Excerpt, &a.Body, &bodyJSON, &a.CoverImageURL, &coverPos,
		&a.Featured, &a.Published, &a.AuthorName, &categoriesJSON,
		&a.SeoTitle, &a.SeoDescription, &a.CreatedAt, &a.UpdatedAt, &publishedAt,
		&a.OgImageURL, &a.CanonicalURL, &a.Noindex, &updatedBy, &contentUpdatedAt, &a.GateMaterial,
	)
	if err != nil {
		return a, err
	}
	a.UpdatedBy = updatedBy.String
	if contentUpdatedAt.Valid {
		a.ContentUpdatedAt = &contentUpdatedAt.Time
	}
	if bodyJSON.Valid {
		a.BodyJSON = &bodyJSON.String
	}
	if coverPos.Valid {
		a.CoverImagePos = int(coverPos.Int64)
	} else {
		a.CoverImagePos = 50
	}
	if publishedAt.Valid {
		a.PublishedAt = &publishedAt.Time
	}
	if categoriesJSON != nil {
		json.Unmarshal(categoriesJSON, &a.Categories)
	}
	if a.Categories == nil {
		a.Categories = []string{}
	}
	return a, nil
}

type galleryBlock struct {
	Type  string `json:"type"`
	Props struct {
		ArticleID string `json:"articleId"`
	} `json:"props"`
}

// articleDate: a data que ordena o blog (publicação, ou criação se nunca publicou).
func articleDate(a Article) time.Time {
	if a.PublishedAt != nil {
		return *a.PublishedAt
	}
	return a.CreatedAt
}

// orderGallery aplica a regra Q14 (docs/po/blog-cms.md), função pura:
//  1. os artigos curados (ids dos cartões da Galeria, na ordem dela) vêm primeiro;
//  2. todo artigo publicado fora dessa ordem entra depois, do mais novo para o mais antigo;
//  3. nada é descartado: id curado que não existe/não está publicado é ignorado, e nenhum
//     artigo publicado fica de fora.
//
// A própria Galeria (slug blog-global) não é artigo da grade: vai por último, para o site achá-la
// por slug sem ela ocupar posição.
func orderGallery(published []Article, curatedIDs []string) []Article {
	byID := make(map[string]Article, len(published))
	for _, a := range published {
		byID[a.ID] = a
	}
	result := make([]Article, 0, len(published))
	placed := make(map[string]bool, len(published))
	for _, id := range curatedIDs {
		if a, ok := byID[id]; ok && !placed[id] && a.Slug != "blog-global" {
			placed[id] = true
			result = append(result, a)
		}
	}
	var rest []Article
	var gallery []Article
	for _, a := range published {
		if placed[a.ID] {
			continue
		}
		if a.Slug == "blog-global" {
			gallery = append(gallery, a)
			continue
		}
		rest = append(rest, a)
	}
	sort.SliceStable(rest, func(i, j int) bool { return articleDate(rest[i]).After(articleDate(rest[j])) })
	result = append(result, rest...)
	return append(result, gallery...)
}

// galleryCuratedIDs lê os ids dos cartões (articleCard) salvos no bodyJson da Galeria, na ordem.
func galleryCuratedIDs(bodyJSON string) []string {
	var blocks []galleryBlock
	if err := json.Unmarshal([]byte(bodyJSON), &blocks); err != nil {
		return nil
	}
	var ids []string
	seen := map[string]bool{}
	for _, b := range blocks {
		if b.Type == "articleCard" && b.Props.ArticleID != "" && !seen[b.Props.ArticleID] {
			seen[b.Props.ArticleID] = true
			ids = append(ids, b.Props.ArticleID)
		}
	}
	return ids
}

// mod.applyGalleryHybridOrder: lista pública (?published=true). Sem cartões salvos na Galeria
// (nunca curada) mantém a ordem da consulta (destaque, depois data), como sempre foi.
func (mod *Module) applyGalleryHybridOrder(published []Article) []Article {
	if len(published) == 0 {
		return published
	}
	var bodyJSON sql.NullString
	if err := mod.db.QueryRow(`SELECT bodyJson FROM Article WHERE slug = 'blog-global' LIMIT 1`).Scan(&bodyJSON); err != nil || !bodyJSON.Valid {
		return published
	}
	curated := galleryCuratedIDs(bodyJSON.String)
	if len(curated) == 0 {
		return published
	}
	return orderGallery(published, curated)
}

const articleColumns = `id, title, slug, excerpt, body, bodyJson, coverImageUrl, coverImagePos, featured, published, authorName, categories, seoTitle, seoDescription, createdAt, updatedAt, publishedAt, ogImageUrl, canonicalUrl, noindex, updatedBy, contentUpdatedAt, gateMaterial`

// mod.handleBlogArticles: GET lista (?published=true filtra pro que o site pode mostrar e aplica ordem hibrida Q14),
// POST cria, PUT atualiza (id no corpo), DELETE remove (?id=).
func (mod *Module) handleBlogArticles(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		query := `SELECT ` + articleColumns + ` FROM Article`
		args := []any{}
		isPublishedOnly := r.URL.Query().Get("published") == "true"
		if isPublishedOnly {
			query += ` WHERE published = 1`
		}
		query += ` ORDER BY featured DESC, COALESCE(publishedAt, createdAt) DESC`

		rows, err := mod.db.Query(query, args...)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()

		summaryOnly := r.URL.Query().Get("summary") == "1" || r.URL.Query().Get("summary") == "true"
		articles := []Article{}
		for rows.Next() {
			a, err := scanArticle(rows)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			if summaryOnly {
				a.Body = ""
				a.BodyJSON = nil
			}
			articles = append(articles, a)
		}
		if err := rows.Err(); err != nil {
			httpx.Err(w, err)
			return
		}

		if isPublishedOnly {
			articles = mod.applyGalleryHybridOrder(articles)
		}
		// Paginação opcional (?limit=&offset=): preserva o contrato atual (lista inteira) quando omitida.
		if rawLim := strings.TrimSpace(r.URL.Query().Get("limit")); rawLim != "" {
			if lim, err := strconv.Atoi(rawLim); err == nil && lim > 0 {
				if lim > 200 {
					lim = 200
				}
				off := 0
				if rawOff := strings.TrimSpace(r.URL.Query().Get("offset")); rawOff != "" {
					if v, err := strconv.Atoi(rawOff); err == nil && v > 0 {
						off = v
					}
				}
				w.Header().Set("X-Total-Count", strconv.Itoa(len(articles)))
				if off >= len(articles) {
					articles = []Article{}
				} else {
					end := min(off+lim, len(articles))
					articles = articles[off:end]
				}
			}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(articles)

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 4<<20) // 4 MB
		var a Article
		if err := json.NewDecoder(r.Body).Decode(&a); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		normalizeArticleText(&a)
		if a.Title == "" {
			http.Error(w, "Título é obrigatório", http.StatusBadRequest)
			return
		}
		if err := normalizeArticleSEO(&a); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		a.ID = dbx.NewID("art")
		a.UpdatedBy = mod.deps.Actor(r)
		if strings.TrimSpace(a.Slug) == "" {
			a.Slug = text.Slugify(a.Title)
		} else {
			a.Slug = text.Slugify(a.Slug)
		}
		if isReservedSlug(a.Slug) {
			http.Error(w, "Este endereço (slug) é reservado pelo sistema.", http.StatusConflict)
			return
		}

		now := time.Now()
		a.CreatedAt = now
		a.UpdatedAt = now
		if a.Published && a.PublishedAt == nil {
			a.PublishedAt = &now
		}
		if a.CoverImagePos == 0 {
			a.CoverImagePos = 50
		}
		if a.Categories == nil {
			a.Categories = []string{}
		}
		categoriesJSON, _ := json.Marshal(a.Categories)

		_, err := mod.db.Exec(
			`INSERT INTO Article (`+articleColumns+`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
			a.ID, a.Title, a.Slug, a.Excerpt, a.Body, a.BodyJSON, a.CoverImageURL, a.CoverImagePos,
			a.Featured, a.Published, a.AuthorName, categoriesJSON, a.SeoTitle, a.SeoDescription,
			a.CreatedAt, a.UpdatedAt, a.PublishedAt, a.OgImageURL, a.CanonicalURL, a.Noindex, a.UpdatedBy, a.GateMaterial,
		)
		if err != nil {
			if httpx.IsDuplicateKey(err) {
				http.Error(w, "Já existe um artigo com este endereço (slug).", http.StatusConflict)
				return
			}
			httpx.Err(w, err)
			return
		}
		// Um slug novo que era o antigo de outro artigo passa a ser deste: o redirecionamento antigo sai.
		_, _ = mod.db.Exec(`DELETE FROM ArticleSlugHistory WHERE oldSlug = ?`, a.Slug)
		mod.deps.NotifySite(mod.articleRevalidatePaths([]string{a.Slug}, a.Categories))
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		json.NewEncoder(w).Encode(a)

	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 4<<20) // 4 MB
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		var a Article
		if err := json.Unmarshal(raw, &a); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		// Campos de SEO que não vieram no corpo ficam como estão (tela antiga, ou que salva só parte do artigo).
		var sent map[string]json.RawMessage
		_ = json.Unmarshal(raw, &sent)
		if a.ID == "" {
			http.Error(w, "id é obrigatório", http.StatusBadRequest)
			return
		}

		if err := normalizeArticleSEO(&a); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		var alreadyPublishedAt, prevContentUpdatedAt sql.NullTime
		var previousSlug string
		var prevTitle string
		var prevExcerpt, prevBody sql.NullString
		var prevPublished, prevNoindex bool
		var prevOg, prevCanonical, prevGate *string
		var prevCatsRaw []byte
		err = mod.db.QueryRow(`SELECT publishedAt, slug, title, excerpt, body, published, contentUpdatedAt, noindex, ogImageUrl, canonicalUrl, gateMaterial, categories FROM Article WHERE id = ?`, a.ID).
			Scan(&alreadyPublishedAt, &previousSlug, &prevTitle, &prevExcerpt, &prevBody, &prevPublished, &prevContentUpdatedAt, &prevNoindex, &prevOg, &prevCanonical, &prevGate, &prevCatsRaw)
		if err != nil {
			if err == sql.ErrNoRows {
				http.Error(w, "Artigo não encontrado", http.StatusNotFound)
				return
			}
			httpx.Err(w, err)
			return
		}
		var prevCats []string
		if len(prevCatsRaw) > 0 {
			_ = json.Unmarshal(prevCatsRaw, &prevCats)
		}

		normalizeArticleText(&a)
		// Se o slug estiver vazio, gera a partir do título (como prometido na interface).
		// Se nem título nem slug vierem, preserva o slug existente.
		if strings.TrimSpace(a.Slug) == "" {
			if strings.TrimSpace(a.Title) != "" {
				a.Slug = text.Slugify(a.Title)
			} else {
				a.Slug = previousSlug
			}
		} else {
			a.Slug = text.Slugify(a.Slug)
		}

		// Título vazio não apaga o do artigo: fica o que já estava (depois do slug, que tem a regra própria acima).
		if a.Title == "" {
			a.Title = prevTitle
		}

		// Valida slugs reservados (exceto se for a própria Galeria Principal "blog-global" sendo salva)
		if isReservedSlug(a.Slug) && previousSlug != a.Slug {
			http.Error(w, "Este endereço (slug) é reservado pelo sistema.", http.StatusConflict)
			return
		}

		if _, ok := sent["noindex"]; !ok {
			a.Noindex = prevNoindex
		}
		if _, ok := sent["ogImageUrl"]; !ok {
			a.OgImageURL = prevOg
		}
		if _, ok := sent["canonicalUrl"]; !ok {
			a.CanonicalURL = prevCanonical
		}
		if _, ok := sent["gateMaterial"]; !ok {
			a.GateMaterial = prevGate
		}
		a.UpdatedAt = time.Now()
		a.UpdatedBy = mod.deps.Actor(r)
		if prevContentUpdatedAt.Valid {
			a.ContentUpdatedAt = &prevContentUpdatedAt.Time
		}
		if contentChanged(prevPublished, prevTitle, prevExcerpt.String, prevBody.String, a) {
			a.ContentUpdatedAt = &a.UpdatedAt
		}
		if a.Categories == nil {
			a.Categories = []string{}
		}
		categoriesJSON, _ := json.Marshal(a.Categories)

		// Publicou agora pela primeira vez: registra publishedAt. Já publicado antes, mantém a data original.
		if a.Published && !alreadyPublishedAt.Valid {
			now := time.Now()
			a.PublishedAt = &now
		} else if alreadyPublishedAt.Valid {
			a.PublishedAt = &alreadyPublishedAt.Time
		}

		tx, err := mod.db.Begin()
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer tx.Rollback()
		res, err := tx.Exec(
			`UPDATE Article SET title=?, slug=?, excerpt=?, body=?, bodyJson=?, coverImageUrl=?, coverImagePos=?, featured=?, published=?, authorName=?, categories=?, seoTitle=?, seoDescription=?, updatedAt=?, publishedAt=?, ogImageUrl=?, canonicalUrl=?, noindex=?, updatedBy=?, contentUpdatedAt=?, gateMaterial=? WHERE id=?`,
			a.Title, a.Slug, a.Excerpt, a.Body, a.BodyJSON, a.CoverImageURL, a.CoverImagePos, a.Featured, a.Published,
			a.AuthorName, categoriesJSON, a.SeoTitle, a.SeoDescription, a.UpdatedAt, a.PublishedAt,
			a.OgImageURL, a.CanonicalURL, a.Noindex, a.UpdatedBy, a.ContentUpdatedAt, a.GateMaterial, a.ID,
		)
		if err != nil {
			if httpx.IsDuplicateKey(err) {
				http.Error(w, "Já existe um artigo com este endereço (slug).", http.StatusConflict)
				return
			}
			httpx.Err(w, err)
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			http.Error(w, "Artigo não encontrado", http.StatusNotFound)
			return
		}
		if err := recordSlugChange(tx, a.ID, previousSlug, a.Slug, a.UpdatedAt); err != nil {
			httpx.Err(w, err)
			return
		}
		if err := tx.Commit(); err != nil {
			httpx.Err(w, err)
			return
		}
		// Reconsulta em vez de devolver `a` direto: o corpo do PUT não manda createdAt, então
		// devolver `a` sem mais nada voltava com data de criação zerada (0001-01-01).
		rows, err := mod.db.Query(`SELECT `+articleColumns+` FROM Article WHERE id = ?`, a.ID)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		if !rows.Next() {
			http.Error(w, "Artigo não encontrado", http.StatusNotFound)
			return
		}
		updated, err := scanArticle(rows)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		mod.deps.NotifySite(mod.articleRevalidatePaths([]string{previousSlug, updated.Slug}, append(prevCats, updated.Categories...)))
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(updated)

	case http.MethodDelete:
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "id é obrigatório", http.StatusBadRequest)
			return
		}
		var deletedSlug string
		var deletedCatsRaw []byte
		_ = mod.db.QueryRow(`SELECT slug, categories FROM Article WHERE id = ?`, id).Scan(&deletedSlug, &deletedCatsRaw)
		var deletedCats []string
		if len(deletedCatsRaw) > 0 {
			_ = json.Unmarshal(deletedCatsRaw, &deletedCats)
		}
		res, err := mod.db.Exec(`DELETE FROM Article WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			http.Error(w, "Artigo não encontrado", http.StatusNotFound)
			return
		}
		_, _ = mod.db.Exec(`DELETE FROM ArticleSlugHistory WHERE articleId = ?`, id)
		mod.deps.NotifySite(mod.articleRevalidatePaths([]string{deletedSlug}, deletedCats))
		w.WriteHeader(http.StatusOK)
		fmt.Fprint(w, `{"status":"success"}`)

	default:
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
	}
}

// mod.handleBlogArticleBySlug: GET público por slug (?slug=), só devolve se estiver publicado —
// é o que alimenta /blog/[slug] no site. Rascunho por slug direto continua invisível de fora.
func (mod *Module) handleBlogArticleBySlug(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
		return
	}
	slug := r.URL.Query().Get("slug")
	if slug == "" {
		http.Error(w, "slug é obrigatório", http.StatusBadRequest)
		return
	}
	// Pelo slug atual; se não houver, pelo histórico de slugs (o artigo volta com o slug novo e o site responde
	// 301 de /blog/<antigo> para /blog/<atual>).
	a, err := mod.publishedArticleBy(`a.slug = ?`, slug)
	if errors.Is(err, sql.ErrNoRows) {
		a, err = mod.publishedArticleBy(`a.id = (SELECT articleId FROM ArticleSlugHistory WHERE oldSlug = ?)`, slug)
	}
	if errors.Is(err, sql.ErrNoRows) {
		http.Error(w, "Artigo não encontrado", http.StatusNotFound)
		return
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(a)
}

// mod.handleBlogSlugAvailable: GET /api/blog/slug-available?slug=&exceptId=
// Verifica se um slug é válido, não reservado e não colide com outros artigos.
func (mod *Module) handleBlogSlugAvailable(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
		return
	}
	rawSlug := r.URL.Query().Get("slug")
	clean := text.Slugify(rawSlug)
	w.Header().Set("Content-Type", "application/json")

	if strings.TrimSpace(rawSlug) == "" || clean == "" {
		json.NewEncoder(w).Encode(map[string]any{"available": false, "slug": "", "reason": "empty"})
		return
	}
	if isReservedSlug(clean) {
		json.NewEncoder(w).Encode(map[string]any{"available": false, "slug": clean, "reason": "reserved"})
		return
	}

	query := `SELECT COUNT(*) FROM Article WHERE slug = ?`
	args := []any{clean}
	exceptID := strings.TrimSpace(r.URL.Query().Get("exceptId"))
	if exceptID != "" {
		query += ` AND id != ?`
		args = append(args, exceptID)
	}

	var count int
	if err := mod.db.QueryRow(query, args...).Scan(&count); err != nil {
		httpx.Err(w, err)
		return
	}
	if count > 0 {
		json.NewEncoder(w).Encode(map[string]any{"available": false, "slug": clean, "reason": "taken"})
		return
	}

	json.NewEncoder(w).Encode(map[string]any{"available": true, "slug": clean})
}

// Textos do topo de /blog: linha única em BlogSettings (internal/platform/settings).
func (mod *Module) blogSettingsStore() settings.Singleton {
	return settings.Singleton{DB: mod.db, Table: "BlogSettings", Columns: []string{"preTitle", "titlePrefix", "titleSpan", "description"}}
}

func (mod *Module) handleBlogSettings(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		var s BlogSettings
		if _, err := mod.blogSettingsStore().Load(&s.PreTitle, &s.TitlePrefix, &s.TitleSpan, &s.Description); err != nil {
			httpx.Err(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(s)

	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10) // 64 KB
		var s BlogSettings
		if err := json.NewDecoder(r.Body).Decode(&s); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := mod.blogSettingsStore().Save(s.PreTitle, s.TitlePrefix, s.TitleSpan, s.Description); err != nil {
			httpx.Err(w, err)
			return
		}
		mod.deps.NotifySite([]string{"/blog"})
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(s)

	default:
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
	}
}

const categoryColumns = `id, name, slug, description, sortOrder, hidden, seoTitle, seoDescription, createdAt, updatedAt`

func (mod *Module) seedDefaultBlogCategories() {
	var count int
	if err := mod.db.QueryRow(`SELECT COUNT(*) FROM BlogCategory`).Scan(&count); err != nil || count > 0 {
		return
	}
	now := time.Now()
	defaults := []struct {
		id, name, slug, desc string
		order                int
	}{
		{"cat-cases", "Cases", "cases", "Estudos de caso e resultados reais de implementação de IA e agentes em operações complexas.", 0},
		{"cat-posts", "Posts", "posts", "Artigos, análises práticas e guias sobre cultura, governança e execução com agentes de IA.", 1},
	}
	for _, d := range defaults {
		_, _ = mod.db.Exec(
			`INSERT IGNORE INTO BlogCategory (id, name, slug, description, sortOrder, hidden, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
			d.id, d.name, d.slug, d.desc, d.order, now, now,
		)
	}
}

func scanCategory(rows *sql.Rows) (BlogCategory, error) {
	var c BlogCategory
	var desc sql.NullString
	err := rows.Scan(
		&c.ID, &c.Name, &c.Slug, &desc, &c.SortOrder, &c.Hidden,
		&c.SeoTitle, &c.SeoDescription, &c.CreatedAt, &c.UpdatedAt,
	)
	if desc.Valid {
		c.Description = desc.String
	}
	return c, err
}

func categoryPaths(slugs ...string) []string {
	paths := []string{"/blog", "/sitemap.xml"}
	seen := map[string]bool{}
	for _, s := range slugs {
		s = strings.TrimSpace(s)
		if s == "" || seen[s] {
			continue
		}
		seen[s] = true
		paths = append(paths, "/blog/categoria/"+s)
	}
	return paths
}

// articleRevalidatePaths junta /blog, /sitemap.xml, os /blog/<slug> dos artigos e os /blog/categoria/<slug>
// correspondentes às categorias do artigo (olhando BlogCategory ou text.Slugify como fallback).
func (mod *Module) articleRevalidatePaths(slugs []string, catNames []string) []string {
	paths := articlePaths(slugs...)
	if len(catNames) == 0 {
		return paths
	}
	seen := map[string]bool{}
	for _, p := range paths {
		seen[p] = true
	}
	catSlugByName := map[string]string{}
	if mod != nil && mod.db != nil {
		if rows, err := mod.db.Query(`SELECT name, slug FROM BlogCategory`); err == nil {
			for rows.Next() {
				var name, slug string
				if rows.Scan(&name, &slug) == nil && slug != "" {
					catSlugByName[strings.ToLower(strings.TrimSpace(name))] = slug
				}
			}
			rows.Close()
		}
	}
	for _, cn := range catNames {
		cn = strings.TrimSpace(cn)
		if cn == "" {
			continue
		}
		slug := catSlugByName[strings.ToLower(cn)]
		if slug == "" {
			slug = text.Slugify(cn)
		}
		p := "/blog/categoria/" + slug
		if !seen[p] {
			seen[p] = true
			paths = append(paths, p)
		}
	}
	return paths
}

// mod.handleBlogCategories: GET lista ordenada por sortOrder ASC, name ASC (?visible=true oculta hidden=1),
// POST cria, PUT atualiza (ou reordena em lote quando recebe {"order":["id1","id2"]}), DELETE remove (?id=).
func (mod *Module) handleBlogCategories(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		query := `SELECT ` + categoryColumns + ` FROM BlogCategory`
		if r.URL.Query().Get("visible") == "true" {
			query += ` WHERE hidden = 0`
		}
		query += ` ORDER BY sortOrder ASC, name ASC`
		rows, err := mod.db.Query(query)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()

		cats := []BlogCategory{}
		for rows.Next() {
			c, err := scanCategory(rows)
			if err != nil {
				httpx.Err(w, err)
				return
			}
			cats = append(cats, c)
		}
		if err := rows.Err(); err != nil {
			httpx.Err(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(cats)

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10) // 64 KB
		var c BlogCategory
		if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		c.Name = strings.TrimSpace(c.Name)
		if c.Name == "" {
			http.Error(w, "Nome da categoria é obrigatório", http.StatusBadRequest)
			return
		}
		if strings.TrimSpace(c.Slug) == "" {
			c.Slug = text.Slugify(c.Name)
		} else {
			c.Slug = text.Slugify(c.Slug)
		}
		c.ID = dbx.NewID("cat")
		now := time.Now()
		c.CreatedAt = now
		c.UpdatedAt = now

		if c.SortOrder == 0 {
			var maxOrder sql.NullInt64
			_ = mod.db.QueryRow(`SELECT MAX(sortOrder) FROM BlogCategory`).Scan(&maxOrder)
			if maxOrder.Valid {
				c.SortOrder = int(maxOrder.Int64) + 1
			}
		}

		_, err := mod.db.Exec(
			`INSERT INTO BlogCategory (`+categoryColumns+`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			c.ID, c.Name, c.Slug, c.Description, c.SortOrder, c.Hidden, c.SeoTitle, c.SeoDescription, c.CreatedAt, c.UpdatedAt,
		)
		if err != nil {
			if httpx.IsDuplicateKey(err) {
				http.Error(w, "Já existe uma categoria com este endereço (slug).", http.StatusConflict)
				return
			}
			httpx.Err(w, err)
			return
		}
		mod.deps.NotifySite(categoryPaths(c.Slug))
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		json.NewEncoder(w).Encode(c)

	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10) // 64 KB
		var payload struct {
			BlogCategory
			Order          []string `json:"order,omitempty"`
			RenameArticles *bool    `json:"renameArticles,omitempty"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		// Reordenação rápida em lote: {"order": ["cat-cases", "cat-posts", ...]}
		if len(payload.Order) > 0 && payload.ID == "" {
			now := time.Now()
			for idx, id := range payload.Order {
				_, _ = mod.db.Exec(`UPDATE BlogCategory SET sortOrder = ?, updatedAt = ? WHERE id = ?`, idx, now, id)
			}
			mod.deps.NotifySite([]string{"/blog"})
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"status":"success"}`)
			return
		}

		c := payload.BlogCategory
		if c.ID == "" {
			http.Error(w, "id é obrigatório", http.StatusBadRequest)
			return
		}
		var prevName, prevSlug string
		err := mod.db.QueryRow(`SELECT name, slug FROM BlogCategory WHERE id = ?`, c.ID).Scan(&prevName, &prevSlug)
		if err != nil {
			if err == sql.ErrNoRows {
				http.Error(w, "Categoria não encontrada", http.StatusNotFound)
				return
			}
			httpx.Err(w, err)
			return
		}

		c.Name = strings.TrimSpace(c.Name)
		if c.Name == "" {
			c.Name = prevName
		}
		if strings.TrimSpace(c.Slug) == "" {
			c.Slug = text.Slugify(c.Name)
		} else {
			c.Slug = text.Slugify(c.Slug)
		}
		c.UpdatedAt = time.Now()

		_, err = mod.db.Exec(
			`UPDATE BlogCategory SET name=?, slug=?, description=?, sortOrder=?, hidden=?, seoTitle=?, seoDescription=?, updatedAt=? WHERE id=?`,
			c.Name, c.Slug, c.Description, c.SortOrder, c.Hidden, c.SeoTitle, c.SeoDescription, c.UpdatedAt, c.ID,
		)
		if err != nil {
			if httpx.IsDuplicateKey(err) {
				http.Error(w, "Já existe uma categoria com este endereço (slug).", http.StatusConflict)
				return
			}
			httpx.Err(w, err)
			return
		}

		// Se renomeou a categoria, atualiza os artigos que usavam o nome antigo para manter consistência.
		if prevName != c.Name && (payload.RenameArticles == nil || *payload.RenameArticles) {
			mod.renameCategoryInArticles(prevName, c.Name)
		}

		rows, err := mod.db.Query(`SELECT `+categoryColumns+` FROM BlogCategory WHERE id = ?`, c.ID)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		defer rows.Close()
		if !rows.Next() {
			http.Error(w, "Categoria não encontrada", http.StatusNotFound)
			return
		}
		updated, err := scanCategory(rows)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		mod.deps.NotifySite(categoryPaths(prevSlug, updated.Slug))
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(updated)

	case http.MethodDelete:
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "id é obrigatório", http.StatusBadRequest)
			return
		}
		var deletedSlug string
		_ = mod.db.QueryRow(`SELECT slug FROM BlogCategory WHERE id = ?`, id).Scan(&deletedSlug)
		res, err := mod.db.Exec(`DELETE FROM BlogCategory WHERE id = ?`, id)
		if err != nil {
			httpx.Err(w, err)
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			http.Error(w, "Categoria não encontrada", http.StatusNotFound)
			return
		}
		mod.deps.NotifySite(categoryPaths(deletedSlug))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"status":"success"}`)

	default:
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
	}
}

func (mod *Module) renameCategoryInArticles(oldName, newName string) {
	rows, err := mod.db.Query(`SELECT id, categories FROM Article WHERE categories IS NOT NULL`)
	if err != nil {
		return
	}
	type patch struct {
		id   string
		cats []string
	}
	var patches []patch
	for rows.Next() {
		var id string
		var raw []byte
		if err := rows.Scan(&id, &raw); err != nil || len(raw) == 0 {
			continue
		}
		var cats []string
		if err := json.Unmarshal(raw, &cats); err != nil {
			continue
		}
		changed := false
		for i, c := range cats {
			if strings.EqualFold(strings.TrimSpace(c), oldName) {
				cats[i] = newName
				changed = true
			}
		}
		if changed {
			patches = append(patches, patch{id: id, cats: cats})
		}
	}
	rows.Close()
	for _, p := range patches {
		b, _ := json.Marshal(p.cats)
		_, _ = mod.db.Exec(`UPDATE Article SET categories = ? WHERE id = ?`, b, p.id)
	}
}

// mod.publishedArticleBy devolve o artigo publicado que casa com a condição (sql.ErrNoRows se nenhum).
func (mod *Module) publishedArticleBy(cond string, arg any) (Article, error) {
	rows, err := mod.db.Query(`SELECT `+articleColumnsAs("a")+` FROM Article a WHERE `+cond+` AND a.published = 1 LIMIT 1`, arg)
	if err != nil {
		return Article{}, err
	}
	defer rows.Close()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return Article{}, err
		}
		return Article{}, sql.ErrNoRows
	}
	return scanArticle(rows)
}

// articleColumnsAs prefixa cada coluna com o alias da tabela.
func articleColumnsAs(alias string) string {
	cols := strings.Split(articleColumns, ",")
	for i, c := range cols {
		cols[i] = alias + "." + strings.TrimSpace(c)
	}
	return strings.Join(cols, ", ")
}

// recordSlugChange guarda o slug anterior quando o slug muda, para o 301. Se o artigo volta a um slug que já foi
// dele, esse redirecionamento some (o slug está vivo de novo).
func recordSlugChange(x dbx.Execer, articleID, oldSlug, newSlug string, now time.Time) error {
	if _, err := x.Exec(`DELETE FROM ArticleSlugHistory WHERE oldSlug = ?`, newSlug); err != nil {
		return err
	}
	if oldSlug == "" || oldSlug == newSlug || isReservedSlug(oldSlug) {
		return nil
	}
	_, err := x.Exec(`INSERT INTO ArticleSlugHistory (oldSlug, articleId, createdAt) VALUES (?, ?, ?)
		ON DUPLICATE KEY UPDATE articleId = VALUES(articleId), createdAt = VALUES(createdAt)`, oldSlug, articleID, now)
	return err
}

// contentChanged diz se o "Atualizado em" deve mudar: o artigo já estava publicado e o título, o resumo ou o
// texto mudaram. Rascunho e primeira publicação não contam.
func contentChanged(wasPublished bool, prevTitle, prevExcerpt, prevBody string, a Article) bool {
	if !wasPublished || !a.Published {
		return false
	}
	return strings.TrimSpace(prevTitle) != strings.TrimSpace(a.Title) ||
		strings.TrimSpace(prevExcerpt) != strings.TrimSpace(a.Excerpt) ||
		strings.TrimSpace(prevBody) != strings.TrimSpace(a.Body)
}

// normalizeArticleText deixa título e resumo numa linha só, sem espaços sobrando: são texto corrido no site (título,
// cartão, resultado do Google) e uma quebra de linha colada no admin virava um título partido ou um <title> estranho.
func normalizeArticleText(a *Article) {
	a.Title = strings.Join(strings.Fields(a.Title), " ")
	a.Excerpt = strings.Join(strings.Fields(a.Excerpt), " ")
}

// normalizeArticleSEO limpa e valida os campos de SEO: vazio vira nulo; canônica precisa ser absoluta
// (http/https); imagem pode ser absoluta ou caminho do site ("/...").
func normalizeArticleSEO(a *Article) error {
	clean := func(p **string, max int) {
		if *p == nil {
			return
		}
		v := strings.TrimSpace(**p)
		if v == "" {
			*p = nil
			return
		}
		if len([]rune(v)) > max {
			v = string([]rune(v)[:max])
		}
		*p = &v
	}
	clean(&a.SeoTitle, 255)
	clean(&a.SeoDescription, 500)
	clean(&a.OgImageURL, 500)
	clean(&a.CanonicalURL, 500)
	if a.CanonicalURL != nil && !text.IsHTTPURL(*a.CanonicalURL) {
		return errors.New("o endereço canônico precisa ser um link completo (https://...)")
	}
	if a.OgImageURL != nil && !text.IsHTTPURL(*a.OgImageURL) && !(strings.HasPrefix(*a.OgImageURL, "/") && !strings.HasPrefix(*a.OgImageURL, "//")) {
		return errors.New("a imagem de compartilhamento precisa ser um link (https://...) ou um caminho do site (/...)")
	}
	// O material do banner é o endereço de um material (/materiais/<endereço>), escolhido numa lista no admin.
	clean(&a.GateMaterial, 191)
	if a.GateMaterial != nil {
		v := strings.ToLower(*a.GateMaterial)
		if !materialSlugRe.MatchString(v) {
			return errors.New("o material do banner precisa ser o endereço de um material")
		}
		a.GateMaterial = &v
	}
	return nil
}

// materialSlugRe: o endereço de um material (text.Slugify, com -2, -3... quando repete).
var materialSlugRe = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// OffersMaterial diz se algum artigo publicado entrega este material no banner. Só nesse caso a inscrição no banner
// ganha o link que abre o material direto (internal/newsletter): sem essa conferência, quem chamasse a API com a
// origem de qualquer material levaria o de código sem o código.
func (mod *Module) OffersMaterial(slug string) (bool, error) {
	if slug == "" {
		return false, nil
	}
	var n int
	err := mod.db.QueryRow(`SELECT COUNT(*) FROM Article WHERE published = 1 AND gateMaterial = ?`, slug).Scan(&n)
	return n > 0, err
}

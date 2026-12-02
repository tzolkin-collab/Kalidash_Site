package blog

import (
	"encoding/json"
	"log"
	"net/http"

	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/settings"
	"kalidash-logs/internal/platform/textconf"
)

// Textos e blocos do blog (02/12): o que o site escrevia fixo no código em /blog e nos artigos (rótulos, estados
// vazios, o bloco de conversão do fim do artigo, os artigos relacionados e o banner de material sem material
// escolhido). O admin edita em Blog > Textos e blocos; o site lê a rota pública e cai nos padrões abaixo quando a
// API não responde. Os padrões são os textos que o site já mostrava (apps/site/src/lib/blogTexts.ts repete).
//
// Rotas: GET /api/blog/texts (o site lê sem login; o admin também recebe os padrões e a lista de campos) ·
// PUT /api/blog/texts (blog:write).

// TextsCacheTag é a tag do fetch dos textos no site; salvar avisa o site por ela.
const TextsCacheTag = "blog-texts"

const (
	gGallery    = "Página do blog e categorias"
	gArticle    = "Topo do artigo"
	gConversion = "Bloco de conversão (fim do artigo)"
	gRelated    = "Artigos relacionados"
	gMaterial   = "Banner de material sem material escolhido"
)

// TextDefs são os textos editáveis, na ordem em que o admin mostra.
var TextDefs = []textconf.Def{
	{Key: "filterAll", Group: gGallery, Label: "Filtro de todas as categorias", Kind: textconf.Text, Max: 30, Default: "Todos"},
	{Key: "readMore", Group: gGallery, Label: "Link do cartão", Kind: textconf.Text, Max: 40, Default: "Ler artigo"},
	{Key: "defaultAuthor", Group: gGallery, Label: "Autor quando o artigo não tem", Hint: "Vale também no artigo.", Kind: textconf.Text, Max: 60, Default: "Equipe Kalidash"},
	{Key: "emptyTitle", Group: gGallery, Label: "Blog sem artigos: título", Kind: textconf.Text, Max: 120, Default: "Os primeiros artigos estão a caminho."},
	{Key: "emptyText", Group: gGallery, Label: "Blog sem artigos: texto", Kind: textconf.Long, Max: 240, Default: "Nenhum artigo publicado ainda — volte em breve."},
	{Key: "emptyCategoryTitle", Group: gGallery, Label: "Categoria vazia: título", Kind: textconf.Text, Max: 120, Default: "Ainda não há conteúdo nesta categoria."},
	{Key: "emptyCategoryText", Group: gGallery, Label: "Categoria vazia: texto", Kind: textconf.Long, Max: 240, Default: "Veja todos os conteúdos do blog ou volte em breve."},

	{Key: "backLabel", Group: gArticle, Label: "Botão de voltar", Kind: textconf.Text, Max: 40, Default: "Voltar ao Blog"},
	{Key: "defaultCategory", Group: gArticle, Label: "Categoria quando o artigo não tem", Kind: textconf.Text, Max: 40, Default: "AI Culture"},
	{Key: "authorRole", Group: gArticle, Label: "Linha abaixo do autor", Kind: textconf.Text, Max: 60, Default: "Kalidash"},
	{Key: "readingTime", Group: gArticle, Label: "Tempo de leitura", Hint: "{min} vira o número de minutos.", Kind: textconf.Text, Max: 40, Default: "{min} min de leitura"},
	{Key: "updatedPrefix", Group: gArticle, Label: "Antes da data de atualização", Kind: textconf.Text, Max: 30, Default: "Atualizado em"},
	{Key: "showShare", Group: gArticle, Label: "Botões de compartilhar (topo e fim do artigo)", Kind: textconf.Bool, Default: true},

	{Key: "conversionEnabled", Group: gConversion, Label: "Mostrar o bloco", Kind: textconf.Bool, Default: true},
	{Key: "conversionEyebrow", Group: gConversion, Label: "Texto pequeno de cima", Kind: textconf.Text, Max: 60, Default: "Consultoria e Educação em IA"},
	{Key: "conversionTitle", Group: gConversion, Label: "Título", Kind: textconf.Text, Max: 140, Default: "Prepare sua operação para trabalhar com agentes de IA."},
	{Key: "conversionText", Group: gConversion, Label: "Texto", Kind: textconf.Long, Max: 400, Default: "Conectamos cultura, método e execução técnica à rotina real da sua empresa para gerar produtividade, previsibilidade e escala."},
	{Key: "conversionPrimaryLabel", Group: gConversion, Label: "Botão principal", Kind: textconf.Text, Max: 50, Default: "Fazer diagnóstico gratuito ↗︎"},
	{Key: "conversionPrimaryHref", Group: gConversion, Label: "Link do botão principal", Kind: textconf.Href, Max: 300, Default: "/diagnostico"},
	{Key: "conversionSecondaryEnabled", Group: gConversion, Label: "Mostrar o segundo botão", Kind: textconf.Bool, Default: true},
	{Key: "conversionSecondaryLabel", Group: gConversion, Label: "Segundo botão", Kind: textconf.Text, Max: 50, Default: "Conhecer a Kalidash"},
	{Key: "conversionSecondaryHref", Group: gConversion, Label: "Link do segundo botão", Kind: textconf.Href, Max: 300, Default: "/sobre-nos"},

	{Key: "relatedEnabled", Group: gRelated, Label: "Mostrar os artigos relacionados", Kind: textconf.Bool, Default: true},
	{Key: "relatedEyebrow", Group: gRelated, Label: "Texto pequeno de cima", Kind: textconf.Text, Max: 60, Default: "Leitura complementar"},
	{Key: "relatedTitle", Group: gRelated, Label: "Título", Kind: textconf.Text, Max: 100, Default: "Continue explorando"},
	{Key: "relatedReadMore", Group: gRelated, Label: "Link de cada cartão", Kind: textconf.Text, Max: 40, Default: "Ler artigo ↗︎"},
	{Key: "relatedCount", Group: gRelated, Label: "Quantos artigos", Hint: "Prioriza a mesma categoria e quem tem capa.", Kind: textconf.Int, Min: 1, Max: 4, Default: 2},

	{Key: "materialFallbackButton", Group: gMaterial, Label: "Botão", Hint: "Quando o artigo tem o bloco \"Material gratuito\" mas nenhum material escolhido no editor.", Kind: textconf.Text, Max: 40, Default: "Quero receber o material"},
	{Key: "materialFallbackDone", Group: gMaterial, Label: "Mensagem depois do cadastro", Hint: "{titulo} vira o título do bloco.", Kind: textconf.Long, Max: 240, Default: "Pronto. A equipe da Kalidash vai mandar \"{titulo}\" para o seu e-mail."},
	{Key: "materialOpenLabel", Group: gMaterial, Label: "Link para abrir o material escolhido", Hint: "{material} vira o título do material.", Kind: textconf.Text, Max: 80, Default: "Abrir “{material}”"},
}

func (mod *Module) ensureTextsSchema() {
	if _, err := mod.db.Exec(`CREATE TABLE IF NOT EXISTS BlogTextSettings (
		id VARCHAR(32) NOT NULL PRIMARY KEY,
		texts MEDIUMTEXT NOT NULL
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`); err != nil {
		log.Fatal("❌ Erro ao criar tabela BlogTextSettings:", err)
	}
}

func (mod *Module) textsStore() settings.Singleton {
	return settings.Singleton{DB: mod.db, Table: "BlogTextSettings", Columns: []string{"texts"}}
}

// LoadTexts lê os textos por cima dos padrões.
func (mod *Module) LoadTexts() (textconf.Values, error) {
	var raw string
	if _, err := mod.textsStore().Load(&raw); err != nil {
		return nil, err
	}
	saved := textconf.Values{}
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &saved); err != nil {
			log.Printf("⚠️ Textos do blog: configuração ilegível, ficam os padrões: %v", err)
			saved = textconf.Values{}
		}
	}
	return textconf.Merge(TextDefs, saved), nil
}

func (mod *Module) handleBlogTexts(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		texts, err := mod.LoadTexts()
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"texts": texts, "defaults": textconf.Defaults(TextDefs), "defs": TextDefs})
	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		var body struct {
			Texts textconf.Values `json:"texts"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "textos inválidos"})
			return
		}
		clean, msg := textconf.Clean(TextDefs, body.Texts)
		if msg != "" {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		raw, _ := json.Marshal(clean)
		if err := mod.textsStore().Save(string(raw)); err != nil {
			httpx.Err(w, err)
			return
		}
		log.Printf("AUTH: %s alterou os textos do blog", mod.deps.Actor(r))
		// /blog, as categorias e cada artigo leem os textos com a tag blog-texts (lib/blogTexts.ts no site)
		mod.deps.NotifySiteTags([]string{TextsCacheTag})
		httpx.JSON(w, http.StatusOK, map[string]any{"texts": textconf.Merge(TextDefs, clean), "defaults": textconf.Defaults(TextDefs), "defs": TextDefs})
	default:
		httpx.MethodNotAllowed(w)
	}
}

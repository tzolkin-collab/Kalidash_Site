package main

import (
	"fmt"
	"net/http"
	"net/url"
)

// Ferramentas do MCP para o conteúdo do site: blog (artigos, categorias, imagens, configuração), materiais ricos,
// links de campanha, criativos e lugares orgânicos.

// bodyPieces ensina ao agente as peças de desenho que o site já sabe mostrar no corpo de um artigo ou material
// (classes de apps/site/src/app/blog/[slug]/article.module.css). Sem isto o agente só escreve título e parágrafo, e a
// página sai como um texto corrido ao lado dos guias montados à mão. Mudou uma peça no site, muda aqui.
const bodyPieces = ` Não entregue só títulos e parágrafos: o site tem peças prontas, use a que couber em cada trecho (HTML exato):` +
	` resposta curta ou destaque <div class="answer"><p>…</p></div>;` +
	` alerta com lista <div class="warn"><ul><li>…</li></ul></div>;` +
	` cartões lado a lado <div class="cards"><div class="card"><h4>…</h4><p>…</p></div>…</div>;` +
	` passo a passo <ol class="steps"><li><strong>Título</strong><span>Texto</span></li></ol>;` +
	` erro numerado <div class="error-card"><span class="num">1</span><h3>…</h3><dl><dt>Como aparece</dt><dd>…</dd><dt>Como evitar</dt><dd class="fix">…</dd></dl></div>;` +
	` comparação <div class="compare"><div class="bad"><h4>…</h4><p>…</p></div><div class="good"><h4>…</h4><p>…</p></div></div>;` +
	` tabela (sempre com cabeçalho) <div class="table-scroll"><table><thead><tr><th>…</th></tr></thead><tbody>…</tbody></table></div>;` +
	` checklist que a pessoa marca <ul class="checklist"><li><label><input type="checkbox"><span>…</span></label></li></ul><p class="check-result"></p>;` +
	` perguntas frequentes <div class="faq"><details><summary>Pergunta</summary><p>Resposta</p></details></div>;` +
	` fórmula <div class="formula">…</div>; prompt com botão Copiar <div class="prompt"><pre>…</pre></div>;` +
	` chamada com botão <div class="inline-cta"><p><strong>Frase</strong> complemento</p><a class="btn" href="/diagnostico">Texto do botão</a></div>;` +
	` sumário no começo <nav class="toc"><p class="toc-title">Neste guia</p><ol><li><a href="#id-do-titulo">…</a></li></ol></nav> (ponha id em cada <h2>).` +
	` Texto longo: sumário no começo, uma peça a cada dois ou três títulos e perguntas frequentes no fim.` +
	` No editor do admin estas peças são blocos com texto simples: negrito e link DENTRO de uma peça se perdem se alguém mexer no texto por lá (a calculadora e o bloco de material não existem no editor).`

func articleFields() []arg {
	return []arg{
		opt("title", "string", "Título."),
		opt("slug", "string", "Endereço (/blog/<slug>). Vazio: sai do título."),
		opt("excerpt", "string", "Resumo (aparece na lista e no Google)."),
		opt("body", "string", "Texto do artigo em HTML (<h2>, <h3>, <p>, <ul>, <blockquote>, <img src>, <a>). Ao mudar o texto, o editor reabre a partir deste HTML."+bodyPieces+` Formulário de inscrição no meio do texto: <div data-block="form" data-title="Título" data-text="Frase" data-button="Texto do botão"></div>.`),
		opt("coverImageUrl", "string", "Capa (url de enviar_imagem)."),
		opt("coverImagePos", "integer", "Posição vertical da capa, 0 a 100 (padrão 50)."),
		listOf("categories", "string", "Nomes das categorias (listar_categorias_do_blog)."),
		opt("authorName", "string", "Autor."),
		opt("featured", "boolean", "Destaque na galeria."),
		opt("seoTitle", "string", "Título para o Google."),
		opt("seoDescription", "string", "Descrição para o Google."),
		opt("ogImageUrl", "string", "Imagem do compartilhamento (vazia: a capa)."),
		opt("canonicalUrl", "string", "Só se o artigo foi publicado antes em outro endereço."),
		opt("noindex", "boolean", "Publicado, mas fora do Google e do sitemap."),
		opt("gateMaterial", "string", "Slug do material que o banner \"Material gratuito\" entrega (listar_materiais)."),
	}
}

func materialFields() []arg {
	return []arg{
		opt("title", "string", "Título."),
		opt("slug", "string", "Endereço (/materiais/<slug>). Trava depois da primeira publicação."),
		opt("excerpt", "string", "Resumo."),
		opt("body", "string", "Conteúdo em HTML (<h2>, <h3>, <p>, <ul>, <blockquote>, <img src>, <a>). Ao mudar, o editor reabre a partir deste HTML."+bodyPieces),
		opt("coverImageUrl", "string", "Capa (url de enviar_imagem)."),
		oneOf("access", "FREE (aberto, ou pede formulário se requireForm for true) ou CODE (sempre pede formulário e fica fora do Google; o código vai só no link ?codigo= para rastrear origem, ninguém digita).", "FREE", "CODE"),
		listOf("codes", "string", "Códigos de rastreio usados no link (?codigo=<código>) para identificar de qual vídeo/post o lead veio (não são digitados pelo visitante)."),
		listOf("files", "object", "Arquivos: [{\"name\", \"url\", \"size\", \"type\"}] (use enviar_arquivo_de_material; substitui a lista)."),
		listOf("links", "object", "Links: [{\"label\", \"url\"}] (substitui a lista)."),
		opt("gateTitle", "string", "Legado (tela de código desativada em 04/12): os textos vêm do formulário escolhido em formId."),
		opt("gateText", "string", "Legado (tela de código desativada em 04/12): os textos vêm do formulário escolhido em formId."),
		opt("buttonLabel", "string", "Legado (tela de código desativada em 04/12): o texto do botão vem do formulário escolhido em formId."),
		opt("seoTitle", "string", "Título para o Google."),
		opt("seoDescription", "string", "Descrição para o Google."),
		opt("noindex", "boolean", "Fora do Google."),
		opt("requireForm", "boolean", "Pedir os dados num formulário antes de abrir; o envio vira lead. Ligado por padrão."),
		opt("formId", "string", "Qual formulário o material pede (id de listar_formularios, do grupo materiais). Vazio = o formulário \"material\" padrão."),
	}
}

var uploadArgs = []arg{
	opt("url", "string", "Endereço público de uma imagem (http/https)."),
	opt("dataBase64", "string", "O arquivo em base64 (até 12 MB), no lugar da url."),
	opt("fileName", "string", "Nome do arquivo com extensão (obrigatório com dataBase64)."),
}

// articleBy acha um artigo (rascunho ou publicado) pelo id ou pelo slug.
func articleBy(c *mcpCtx, a map[string]any) (map[string]any, error) {
	id, slug := argStr(a, "id"), argStr(a, "slug")
	if id == "" && slug == "" {
		return nil, fmt.Errorf(`mande "id" ou "slug"`)
	}
	var list []map[string]any
	if err := c.getJSON("/api/blog/articles", nil, &list); err != nil {
		return nil, err
	}
	for _, art := range list {
		if (id != "" && fmt.Sprint(art["id"]) == id) || (id == "" && fmt.Sprint(art["slug"]) == slug) {
			return art, nil
		}
	}
	return nil, &apiError{http.StatusNotFound, "artigo não encontrado"}
}

// bodyChanged: o editor (BlockNote) abre o bodyJson quando existe; texto novo em HTML zera o bodyJson para ele reabrir
// a partir do HTML que o agente mandou, em vez do documento antigo.
func bodyChanged(cur, a map[string]any) {
	if _, ok := a["body"]; ok {
		cur["bodyJson"] = nil
	}
}

func articleTool(name, title, desc string, published *bool, args ...arg) mcpTool {
	t := merge(name, title, desc, "", http.MethodPut, "/api/blog/articles", args...).loader(func(c *mcpCtx, a map[string]any) (map[string]any, error) {
		return articleBy(c, map[string]any{"id": a["id"]})
	}).fixing(func(cur, a map[string]any) {
		bodyChanged(cur, a)
		if published != nil {
			cur["published"] = *published
		}
	}).shaped(func(a map[string]any, v any) (any, error) {
		if m, ok := v.(map[string]any); ok {
			delete(m, "bodyJson")
			delete(m, "body")
		}
		return v, nil
	})
	return t
}

func mcpContentTools() []mcpTool {
	yes, no := true, false
	return []mcpTool{
		// ---- blog ----
		api("listar_artigos", "Listar artigos do blog",
			"Lista os artigos (publicados e rascunhos) com título, slug, resumo, categorias e datas, paginados. O texto vem em ver_artigo.",
			http.MethodGet, "/api/blog/articles",
		).slimmed("body", "bodyJson").pageable(func(a, it map[string]any) bool {
			if p, ok := a["published"].(bool); ok && it["published"] != p {
				return false
			}
			if cat := argStr(a, "category"); cat != "" && !textHas(map[string]any{"c": histText(it["categories"])}, cat, "c") {
				return false
			}
			return textHas(it, argStr(a, "q"), "title", "slug", "excerpt")
		},
			local("q", "string", "Parte do título, slug ou resumo."),
			local("published", "boolean", "true: só publicados; false: só rascunhos."),
			local("category", "string", "Só desta categoria (nome)."),
		),
		{
			Name: "ver_artigo", Title: "Ver um artigo", ReadOnly: true,
			Description: "Abre um artigo (rascunho ou publicado) pelo id ou slug, com o texto em HTML e os campos de SEO.",
			Method:      http.MethodGet, Path: "/api/blog/articles",
			Args: []arg{opt("id", "string", "Id do artigo."), opt("slug", "string", "Ou o slug.")},
			run: func(c *mcpCtx, a map[string]any) (any, error) {
				art, err := articleBy(c, a)
				if art != nil {
					delete(art, "bodyJson")
				}
				return art, err
			},
		},
		api("criar_artigo", "Criar artigo",
			"Cria um artigo. Sem published: true ele nasce como rascunho (só aparece no site depois de publicar_artigo).",
			http.MethodPost, "/api/blog/articles",
			append(requiring(articleFields(), "title"), opt("published", "boolean", "true publica já no site (confirme antes)."))...,
		).shaped(func(a map[string]any, v any) (any, error) {
			if m, ok := v.(map[string]any); ok {
				delete(m, "body")
				delete(m, "bodyJson")
			}
			return v, nil
		}),
		articleTool("editar_artigo", "Editar artigo",
			"Muda só os campos enviados de um artigo. Se ele já está publicado, a mudança vai ao ar no site.", nil,
			withID("Id do artigo.", articleFields()...)...),
		articleTool("publicar_artigo", "Publicar artigo", "Publica um artigo no site (aparece no blog e no sitemap). Confirme antes.",
			&yes, need("id", "string", "Id do artigo.")).openWorld(),
		articleTool("despublicar_artigo", "Despublicar artigo", "Tira um artigo do site (volta a rascunho).",
			&no, need("id", "string", "Id do artigo.")).destructive(),
		api("excluir_artigo", "Excluir artigo", "Apaga um artigo de vez (não tem volta). Prefira despublicar_artigo.",
			http.MethodDelete, "/api/blog/articles", need("id", "string", "Id do artigo.")).destructive(),
		api("verificar_slug", "Verificar slug", "Diz se um endereço de artigo está livre.", http.MethodGet, "/api/blog/slug-available",
			need("slug", "string", "Slug a conferir.")),
		api("listar_categorias_do_blog", "Listar categorias do blog", "Categorias do blog (nome, slug, descrição, ordem, oculta).",
			http.MethodGet, "/api/blog/categories").needs("blog:read"),
		api("criar_categoria_do_blog", "Criar categoria do blog", "Cria uma categoria do blog.", http.MethodPost, "/api/blog/categories",
			need("name", "string", "Nome."), opt("slug", "string", "Slug (vazio: sai do nome)."),
			opt("description", "string", "Descrição."), opt("sortOrder", "integer", "Ordem."), opt("hidden", "boolean", "Oculta no site.")),
		{
			Name: "enviar_imagem", Title: "Enviar imagem",
			Description: "Sobe uma imagem para o storage do site (de um endereço público ou em base64) e devolve a url, para capa, corpo do artigo ou material.",
			Method:      http.MethodPost, Path: "/api/blog/upload",
			Args: uploadArgs,
			run: func(c *mcpCtx, a map[string]any) (any, error) {
				f, err := c.fileFrom(a, true)
				if err != nil {
					return nil, err
				}
				raw, _, err := c.call(http.MethodPost, "/api/blog/upload", nil, f)
				return raw, err
			},
		},
		api("ver_config_do_blog", "Ver configuração do blog", "Textos da galeria do blog (pré-título, título e destaque).",
			http.MethodGet, "/api/blog/settings").needs("blog:read"),
		merge("editar_config_do_blog", "Editar configuração do blog", "Muda só os textos enviados da galeria do blog.",
			"/api/blog/settings", http.MethodPut, "/api/blog/settings",
			opt("preTitle", "string", "Pré-título."), opt("titlePrefix", "string", "Começo do título."), opt("titleSpan", "string", "Parte destacada do título."),
		).needs("blog:read"),
		api("ver_textos_do_blog", "Ver textos e blocos do blog", "Textos fixos de /blog e dos artigos (rótulos, estados vazios, bloco de conversão do fim do artigo, artigos relacionados, banner de material sem material), com os padrões e a lista de campos (defs).",
			http.MethodGet, "/api/blog/texts").needs("blog:read"),
		merge("editar_textos_do_blog", "Editar textos e blocos do blog", "Muda só os textos enviados em \"campos\" (chaves de ver_textos_do_blog). Vai ao ar no site. Texto vazio volta ao padrão.",
			"/api/blog/texts", http.MethodPut, "/api/blog/texts",
			need("campos", "object", "Textos a mudar, ex.: {\"conversionTitle\": \"...\", \"relatedEnabled\": false}."),
		).fixing(textsFromCampos("texts")).needs("blog:read").openWorld(),

		// ---- formulários do site ----
		api("listar_formularios", "Listar formulários do site", "Formulários que o site desenha (diagnóstico, newsletter, o formulário que pede os dados antes de abrir um material e os formulários de material criados no admin), com perguntas, textos, etapas, onde aparecem e para onde vão as respostas.",
			http.MethodGet, "/api/forms"),
		api("ver_formulario", "Ver um formulário", "Abre um formulário pelo id, com as perguntas (fields), os textos, os padrões, os tipos de campo aceitos, a quantidade de etapas (steps; stepsEditable diz se dá para mudar), se aceita perguntas novas (allowCustom) e a regra de pular (skip, quando skipAllowed).",
			http.MethodGet, "/api/forms/{id}", need("id", "string", "Id do formulário (de listar_formularios).")),
		api("criar_formulario", "Criar formulário de material", "Cria um formulário de material novo (em branco ou copiando outro). Ele só aparece no site depois de escolhido num material (formId em editar_material).",
			http.MethodPost, "/api/forms",
			need("name", "string", "Nome do formulário (até 80 caracteres)."),
			opt("from", "string", "Id de um formulário de material para copiar as perguntas e os textos."),
		),
		merge("editar_formulario", "Editar formulário", "Muda as perguntas, as etapas e/ou os textos de um formulário. Vai ao ar no site. \"perguntas\" substitui a lista inteira, na ordem do site (pegue a atual em ver_formulario e mude); pergunta nova vai sem key e só entra em formulário com allowCustom (diagnóstico, newsletter e os de material). As respostas das perguntas novas ficam no lead (customData.formAnswers) ou, na newsletter, na inscrição (answers em listar_inscritos). \"textos\" muda só as chaves enviadas.",
			"/api/forms/{id}", http.MethodPut, "/api/forms/{id}",
			need("id", "string", "Id do formulário."),
			listOf("perguntas", "object", "Lista inteira de perguntas: {key, type, label, placeholder, error, short, required, hidden, options, step}. step é a etapa da pergunta (de 1 até etapas); etapa sem pergunta à mostra é recusada."),
			opt("textos", "object", "Textos a mudar (chaves de textDefs em ver_formulario). Cada etapa tem stepNTitle e stepNText."),
			opt("etapas", "integer", "Quantidade de etapas, de 1 a 6, só em formulário com stepsEditable (o diagnóstico). Ao diminuir, mande junto \"perguntas\" com as perguntas nas etapas que ficam."),
			opt("pular", "string", "Só nos formulários de material (skipAllowed): \"\" sempre pede os dados; \"full\" não pede de novo a quem já deixou nome, e-mail e WhatsApp em outro formulário do site; \"contact\" também a quem só deixou nome e e-mail no blog."),
			opt("nome", "string", "Novo nome, só nos formulários criados no admin (removable)."),
		).fixing(formFromArgs).openWorld(),
		api("restaurar_formulario", "Voltar formulário ao padrão", "Apaga a personalização de um formulário do site: perguntas, etapas e textos voltam ao padrão. Num formulário criado no admin (removable), exclui o formulário de vez; os materiais que usavam voltam ao formulário padrão.",
			http.MethodDelete, "/api/forms/{id}", need("id", "string", "Id do formulário.")).destructive(),

		// ---- links de campanha ----
		api("listar_links", "Listar links de campanha", "Links curtos (/l/<código>) com destino, UTMs, cliques, leads e inscrições.",
			http.MethodGet, "/api/blog/links",
		).withQuery(url.Values{"counts": {"1"}}),
		api("criar_link", "Criar link de campanha",
			"Cria um link curto com UTMs para um caminho do site. Se já existe um igual, devolve o mesmo.", http.MethodPost, "/api/blog/links",
			need("destination", "string", "Caminho do site (ex.: /blog/meu-artigo)."),
			need("utm_source", "string", "Fonte (ex.: instagram)."),
			opt("utm_medium", "string", "Meio (ex.: social)."),
			opt("utm_campaign", "string", "Campanha."),
			opt("utm_content", "string", "Conteúdo."),
			opt("utm_term", "string", "Termo."),
			opt("label", "string", "Nome para reconhecer o link."),
		),
		api("arquivar_link", "Arquivar link de campanha", "Arquiva um link curto: ele passa a levar para a home, sem UTMs.",
			http.MethodDelete, "/api/blog/links/{id}", need("id", "string", "Id do link.")).destructive(),
		api("estatisticas_dos_links", "Estatísticas dos links", "Cliques e leads por link no período, comparados com o período anterior.",
			http.MethodGet, "/api/blog/links/stats",
			opt("from", "date", "Início (AAAA-MM-DD). Sem from/to: últimos dias."), opt("to", "date", "Fim (AAAA-MM-DD, entra).")),

		// ---- criativos ----
		api("listar_criativos", "Listar criativos", "Criativos (posts e anúncios) com legenda, formato, campanha, destino e mídia.",
			http.MethodGet, "/api/blog/creatives"),
		api("criar_criativo", "Criar criativo", "Cadastra um criativo.", http.MethodPost, "/api/blog/creatives",
			need("title", "string", "Título."), opt("caption", "string", "Legenda."), opt("format", "string", "Formato (ex.: reels, carrossel)."),
			opt("campaign", "string", "Campanha."), opt("destination", "string", "Destino (caminho do site)."),
			opt("mediaUrl", "string", "Mídia (url de enviar_imagem)."), listOf("postUrls", "string", "Links dos posts publicados.")),
		api("registrar_posts_do_criativo", "Registrar posts do criativo", "Guarda os links dos posts publicados de um criativo (substitui a lista).",
			http.MethodPatch, "/api/blog/creatives/{id}",
			need("id", "string", "Id do criativo."), listOf("postUrls", "string", "Links dos posts publicados.").required()),
		api("arquivar_criativo", "Arquivar criativo", "Arquiva um criativo.", http.MethodDelete, "/api/blog/creatives/{id}",
			need("id", "string", "Id do criativo.")).destructive(),

		// ---- lugares orgânicos ----
		api("listar_lugares_organicos", "Listar lugares orgânicos", "Lugares de divulgação orgânica (bio, stories, grupos…) com as UTMs de cada um.",
			http.MethodGet, "/api/blog/places"),
		api("criar_lugar_organico", "Criar lugar orgânico", "Cadastra um lugar de divulgação orgânica (UTMs iguais reativam o existente).",
			http.MethodPost, "/api/blog/places",
			need("network", "string", "Rede (ex.: instagram)."), need("place", "string", "Lugar (ex.: link da bio)."),
			opt("source", "string", "utm_source."), opt("medium", "string", "utm_medium."), opt("content", "string", "utm_content."),
			opt("imageUrl", "string", "Imagem.")),
		api("arquivar_lugar_organico", "Arquivar lugar orgânico", "Arquiva um lugar orgânico.", http.MethodDelete, "/api/blog/places/{id}",
			need("id", "string", "Id do lugar.")).destructive(),

		// ---- materiais ----
		api("listar_materiais", "Listar materiais", "Materiais ricos (e-books, planilhas…) com título, slug, acesso, arquivos e publicação.",
			http.MethodGet, "/api/materials"),
		api("ver_material", "Ver um material", "Abre um material pelo id, com conteúdo, arquivos, links e códigos.", http.MethodGet, "/api/materials/{id}",
			need("id", "string", "Id do material.")),
		api("criar_material", "Criar material", "Cria um material (rascunho, a não ser que published seja true).", http.MethodPost, "/api/materials",
			append(requiring(materialFields(), "title"), opt("published", "boolean", "true publica já no site (confirme antes)."))...),
		merge("editar_material", "Editar material", "Muda só os campos enviados de um material. Publicado: a mudança vai ao ar.",
			"/api/materials/{id}", http.MethodPut, "/api/materials/{id}",
			withID("Id do material.", append(materialFields(), opt("published", "boolean", "Publicar (true) ou tirar do site (false)."))...)...,
		).fixing(bodyChanged),
		api("excluir_material", "Excluir material", "Apaga um material de vez (o endereço para de funcionar).", http.MethodDelete, "/api/materials/{id}",
			need("id", "string", "Id do material.")).destructive(),
		{
			Name: "enviar_arquivo_de_material", Title: "Enviar arquivo de material",
			Description: "Sobe um arquivo (PDF, planilha, apresentação, ZIP, imagem…) para o storage e devolve {name, url, size, type}, para pôr em files com editar_material. Imagem pode vir por url; o resto em base64.",
			Method:      http.MethodPost, Path: "/api/materials/upload",
			Args: uploadArgs,
			run: func(c *mcpCtx, a map[string]any) (any, error) {
				f, err := c.fileFrom(a, argStr(a, "dataBase64") == "")
				if err != nil {
					return nil, err
				}
				raw, _, err := c.call(http.MethodPost, "/api/materials/upload", nil, f)
				return raw, err
			},
		},
		api("ver_config_de_materiais", "Ver configuração de materiais", "Textos da página de materiais.", http.MethodGet, "/api/materials/settings"),
		merge("editar_config_de_materiais", "Editar configuração de materiais", "Muda os textos da página de materiais. Mande em \"campos\" só o que muda.",
			"/api/materials/settings", http.MethodPut, "/api/materials/settings",
			need("campos", "object", "Campos a mudar, com os nomes de ver_config_de_materiais."),
		).fixing(spreadCampos),
	}
}

// textsFromCampos: a rota de textos recebe {key: {...}} com tudo o que foi personalizado. Junta os textos atuais
// com os de "campos" e manda só o que difere do padrão (o resto segue o padrão do código).
func textsFromCampos(key string) func(cur, a map[string]any) {
	return func(cur, a map[string]any) {
		texts := changedTexts(cur[key], cur["defaults"], a["campos"])
		for k := range cur {
			delete(cur, k)
		}
		cur[key] = texts
	}
}

func changedTexts(current, defaults, patch any) map[string]any {
	texts := map[string]any{}
	if m, ok := current.(map[string]any); ok {
		for k, v := range m {
			texts[k] = v
		}
	}
	if m, ok := patch.(map[string]any); ok {
		for k, v := range m {
			texts[k] = v
		}
	}
	if d, ok := defaults.(map[string]any); ok {
		for k, v := range texts {
			if dv, ok := d[k]; ok && fmt.Sprint(dv) == fmt.Sprint(v) {
				delete(texts, k)
			}
		}
	}
	return texts
}

// formFromArgs monta o corpo de PUT /api/forms/{id} a partir do formulário atual: perguntas (se vierem) e textos
// (os atuais com os enviados por cima, só o que difere do padrão).
func formFromArgs(cur, a map[string]any) {
	var defaults any
	if d, ok := cur["defaults"].(map[string]any); ok {
		defaults = d["texts"]
	}
	body := map[string]any{"texts": changedTexts(cur["texts"], defaults, a["textos"])}
	if p, ok := a["perguntas"].([]any); ok {
		body["fields"] = p
	}
	for arg, key := range map[string]string{"etapas": "steps", "pular": "skip", "nome": "name"} {
		if v, ok := a[arg]; ok {
			body[key] = v
		}
	}
	for k := range cur {
		delete(cur, k)
	}
	for k, v := range body {
		cur[k] = v
	}
}

// spreadCampos: configurações sem campos fixos recebem as mudanças em "campos" e gravam o objeto inteiro.
func spreadCampos(cur, a map[string]any) {
	delete(cur, "campos")
	if m, ok := a["campos"].(map[string]any); ok {
		for k, v := range m {
			cur[k] = v
		}
	}
}

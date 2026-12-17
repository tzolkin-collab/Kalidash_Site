package blog

import (
	"encoding/json"
	"kalidash-logs/internal/platform/text"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSlugify(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"Éxito na Operação", "exito-na-operacao"},
		{"Öffnung", "offnung"},
		{"Avanço da IA na Operação!", "avanco-da-ia-na-operacao"},
		{"  espaços   extras  e   hífens--- ", "espacos-extras-e-hifens"},
		{"Crítica de Cinema & Cultura: O Retorno", "critica-de-cinema-cultura-o-retorno"},
		{"Über den Dächern", "uber-den-dachern"},
		{"À l'école des agents", "a-l-ecole-des-agents"},
		{"Straße und Fußgänger", "strasse-und-fussganger"},
		{"Caño de escape", "cano-de-escape"},
	}

	for _, c := range cases {
		got := text.Slugify(c.in)
		if got != c.want {
			t.Errorf("text.Slugify(%q) = %q, esperado %q", c.in, got, c.want)
		}
	}
}

func TestSlugifyDeterministicFallback(t *testing.T) {
	// Textos formados unicamente por símbolos, emojis ou pontuação devem produzir
	// um slug não vazio, determinístico e no formato artigo-<hash curto>.
	s1 := "??? !!! @@@"
	got1 := text.Slugify(s1)
	got2 := text.Slugify(s1)
	if got1 == "" {
		t.Errorf("text.Slugify(%q) não deveria ser vazio", s1)
	}
	if got1 != got2 {
		t.Errorf("text.Slugify(%q) deve ser determinístico: %q != %q", s1, got1, got2)
	}
	if len(got1) < 8 || got1[:7] != "artigo-" {
		t.Errorf("text.Slugify(%q) deveria começar com 'artigo-', obteve %q", s1, got1)
	}

	// Emoji
	emojiSlug := text.Slugify("🚀🤖💡")
	if emojiSlug == "" || emojiSlug[:7] != "artigo-" {
		t.Errorf("text.Slugify emoji obteve %q", emojiSlug)
	}

	// Duas entradas diferentes produzem hashes diferentes
	s2 := "### $$$ %%%"
	if text.Slugify(s1) == text.Slugify(s2) {
		t.Errorf("entradas diferentes %q e %q produziram o mesmo slug determinístico", s1, s2)
	}
}

func TestReservedSlugs(t *testing.T) {
	reserved := []string{
		"blog-global",
		"novo",
		"editar",
		"preview",
		"settings",
		"feed",
		"rss",
		"categoria",
		"tag",
		"api",
		"Blog-Global",
		" NOVO ",
	}
	for _, s := range reserved {
		if !isReservedSlug(s) {
			t.Errorf("isReservedSlug(%q) deveria ser verdadeiro", s)
		}
	}

	notReserved := []string{
		"artigo-novo-sobre-ia",
		"como-editar-processos",
		"minha-configuracao",
		"exito-na-operacao",
	}
	for _, s := range notReserved {
		if isReservedSlug(s) {
			t.Errorf("isReservedSlug(%q) deveria ser falso", s)
		}
	}
}

func TestHandleBlogSlugAvailableReservedAndEmpty(t *testing.T) {
	// Slug vazio
	req := httptest.NewRequest(http.MethodGet, "/api/blog/slug-available?slug=", nil)
	w := httptest.NewRecorder()
	mod.handleBlogSlugAvailable(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, esperado 200", w.Code)
	}
	var res map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatalf("erro ao decodificar resposta: %v", err)
	}
	if res["available"] != false || res["reason"] != "empty" {
		t.Errorf("esperava available:false, reason:empty; obteve %v", res)
	}

	// Slug reservado (blog-global)
	req2 := httptest.NewRequest(http.MethodGet, "/api/blog/slug-available?slug=blog-global", nil)
	w2 := httptest.NewRecorder()
	mod.handleBlogSlugAvailable(w2, req2)

	if w2.Code != http.StatusOK {
		t.Fatalf("status = %d, esperado 200", w2.Code)
	}
	var res2 map[string]any
	if err := json.Unmarshal(w2.Body.Bytes(), &res2); err != nil {
		t.Fatalf("erro ao decodificar resposta: %v", err)
	}
	if res2["available"] != false || res2["reason"] != "reserved" {
		t.Errorf("esperava available:false, reason:reserved; obteve %v", res2)
	}
}

func TestApplyGalleryHybridOrderEmpty(t *testing.T) {
	// Lista vazia devolve lista vazia sem erros
	out := mod.applyGalleryHybridOrder(nil)
	if len(out) != 0 {
		t.Errorf("esperava lista vazia, obteve %d itens", len(out))
	}
}

func TestSlugifyLetrasExtras(t *testing.T) {
	for in, want := range map[string]string{"Łódź": "lodz", "Đà Nang": "da-nang", "Þór": "thor"} {
		if got := text.Slugify(in); got != want {
			t.Errorf("text.Slugify(%q) = %q, esperado %q", in, got, want)
		}
	}
}

func TestNormalizeArticleSEO(t *testing.T) {
	s := func(v string) *string { return &v }
	a := Article{SeoTitle: s("  "), OgImageURL: s(" /img/capa.png "), CanonicalURL: s("https://medium.com/@x/post")}
	if err := normalizeArticleSEO(&a); err != nil {
		t.Fatal(err)
	}
	if a.SeoTitle != nil || *a.OgImageURL != "/img/capa.png" {
		t.Errorf("limpeza: %+v", a)
	}
	for _, bad := range []Article{
		{CanonicalURL: s("/blog/x")},
		{CanonicalURL: s("javascript:alert(1)")},
		{OgImageURL: s("//evil.com/x.png")},
		{OgImageURL: s("data:image/png;base64,AAA")},
	} {
		if err := normalizeArticleSEO(&bad); err == nil {
			t.Errorf("devia recusar %+v", bad)
		}
	}
}

func TestNormalizeArticleGateMaterial(t *testing.T) {
	s := func(v string) *string { return &v }
	a := Article{GateMaterial: s(" Guia-CRM-2 ")}
	if err := normalizeArticleSEO(&a); err != nil || a.GateMaterial == nil || *a.GateMaterial != "guia-crm-2" {
		t.Fatalf("material do banner: %v %v", a.GateMaterial, err)
	}
	empty := Article{GateMaterial: s("  ")}
	if err := normalizeArticleSEO(&empty); err != nil || empty.GateMaterial != nil {
		t.Fatalf("vazio vira sem material: %v %v", empty.GateMaterial, err)
	}
	for _, bad := range []string{"../x", "guia crm", "https://x.com/materiais/guia", "-guia"} {
		if err := normalizeArticleSEO(&Article{GateMaterial: s(bad)}); err == nil {
			t.Errorf("devia recusar %q", bad)
		}
	}
}

func TestContentChangedSoEmArtigoPublicado(t *testing.T) {
	pub := Article{Published: true, Title: "T", Excerpt: "E", Body: "<p>B</p>"}
	if contentChanged(true, "T", "E", "<p>B</p>", pub) {
		t.Error("nada mudou")
	}
	if !contentChanged(true, "T", "E", "<p>A</p>", pub) {
		t.Error("texto mudou num publicado")
	}
	if contentChanged(false, "T", "E", "<p>A</p>", pub) {
		t.Error("primeira publicação não é atualização")
	}
}

// Título e resumo numa linha só: quebra de linha e espaços sobrando viram um espaço.
func TestNormalizeArticleText(t *testing.T) {
	a := Article{Title: "  Primeira linha\nSegunda  ", Excerpt: "Colado\r\n\r\n do   Word "}
	normalizeArticleText(&a)
	if a.Title != "Primeira linha Segunda" || a.Excerpt != "Colado do Word" {
		t.Fatalf("%q %q", a.Title, a.Excerpt)
	}
}

func TestArticlePathsIncludesSitemap(t *testing.T) {
	got := articlePaths("case-cba", "blog-global", "case-cba")
	want := []string{"/blog", "/sitemap.xml", "/blog/case-cba"}
	if len(got) != len(want) {
		t.Fatalf("articlePaths = %v, esperado %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("articlePaths[%d] = %q, esperado %q", i, got[i], want[i])
		}
	}
}

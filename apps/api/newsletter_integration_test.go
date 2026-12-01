package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"kalidash-logs/internal/newsletter"
)

// Lista da newsletter contra um MySQL de verdade (TEST_DSN, só localhost; ver workflow_integration_test.go):
// inscrição, reinscrição, comprovante do material, cópia das inscrições antigas do CRM e a contagem dos links.
//   TEST_DSN='root:@tcp(127.0.0.1:3307)/kalidash_test' go test -run IntegrationNewsletter -v .

func newsletterDB(t *testing.T) {
	t.Helper()
	crmDB(t)
	t.Setenv("CRM_API", "1")
	for _, tbl := range []string{"NewsletterSignup", "NewsletterSubscriber", "Article", "Material"} {
		db.Exec("DROP TABLE IF EXISTS " + tbl)
	}
	blogModule().EnsureSchema() // o pedido de material pergunta ao blog se algum banner entrega o material
	materialsModule().EnsureSchema()
	newsletterModule().EnsureSubscriberSchema()
	newsletterModule().EnsureSubscriberSchema() // idempotente
}

func TestIntegrationNewsletterList(t *testing.T) {
	newsletterDB(t)
	mod := newsletterModule()
	at := time.Date(2026, 11, 30, 15, 0, 0, 0, time.UTC)

	// Inscrição no topo e, depois, pedido de material da mesma pessoa: um inscrito, duas inscrições.
	first, err := mod.Subscribe(newsletter.SignupInput{Name: "Ana Souza", Email: "Ana@X.com", Source: "blog-newsletter-topo",
		Attribution: map[string]string{"utm_source": "instagram", "utm_medium": "social", "utm_campaign": "agentes_de_ia"}, At: at})
	if err != nil {
		t.Fatal(err)
	}
	if !first.New || first.AccessToken != "" {
		t.Errorf("primeira inscrição: %+v", first)
	}
	mat, err := mod.Subscribe(newsletter.SignupInput{Name: "Ana Maria Souza", Email: "ana@x.com", Phone: "11999999999",
		Source: "blog-newsletter-material-guia-crm", At: at.Add(time.Hour)})
	if err != nil {
		t.Fatal(err)
	}
	// Nenhum banner do blog entrega este material: a inscrição entra, sem link direto (ver BannerMaterial).
	if mat.New || mat.SubscriberID != first.SubscriberID || mat.AccessToken != "" {
		t.Errorf("pedido de material: %+v", mat)
	}

	list, err := mod.List()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].Email != "ana@x.com" || list[0].Name != "Ana Maria Souza" || list[0].Phone != "11999999999" || len(list[0].Signups) != 2 {
		t.Fatalf("lista: %+v", list)
	}
	if s := list[0].Signups[0]; s.Placement != "material" || s.Material != "guia-crm" {
		t.Errorf("inscrição mais recente primeiro: %+v", s)
	}
	if !list[0].SubscribedAt.Equal(at) {
		t.Errorf("primeira inscrição: %v", list[0].SubscribedAt)
	}

	// Quem saiu e se inscreveu de novo volta à lista.
	db.Exec(`UPDATE NewsletterSubscriber SET status = 'UNSUBSCRIBED', unsubscribedAt = NOW()`)
	back, err := mod.Subscribe(newsletter.SignupInput{Name: "Ana Souza", Email: "ana@x.com", Source: "blog-newsletter-artigo", At: at.Add(2 * time.Hour)})
	if err != nil || !back.New {
		t.Fatalf("reinscrição: %+v %v", back, err)
	}

	// Inscrições antigas no CRM: copiadas uma vez, sem mexer na situação de quem já está na lista.
	for _, l := range []struct{ id, email, form, source, tags string }{
		{"l-old-1", "bia@x.com", "blog-newsletter-blog", "Site — blog-newsletter-blog", `["Inbound","Site","Newsletter"]`},
		{"l-old-2", "ana@x.com", "", "Site — blog-newsletter-topo", `["Inbound","Site","Newsletter"]`},
		{"l-tag", "caio@x.com", "home", "Site — home", `["Inbound","Newsletter"]`},
		{"l-lead", "duda@x.com", "home", "Site — home", `["Inbound"]`},
	} {
		custom := `{"attribution":{"utm_source":"newsletter","utm_medium":"email","utm_campaign":"edicao"}}`
		if l.form != "" {
			custom = `{"formSource":"` + l.form + `","attribution":{"utm_source":"newsletter","utm_medium":"email","utm_campaign":"edicao"}}`
		}
		if _, err := db.Exec(`INSERT INTO `+leadTbl+` (id, name, email, pipelineId, stageId, origin, sourceName, tags, customData, status, createdAt, updatedAt)
			VALUES (?, 'Pessoa Antiga', ?, 'p', 'p:novos', 'INBOUND', ?, ?, ?, 'ACTIVE', ?, ?)`, l.id, l.email, l.source, l.tags, custom, at.Add(-48*time.Hour), at.Add(-48*time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	n, err := mod.ImportLegacy()
	if err != nil || n != 3 {
		t.Fatalf("cópia: %d %v (quero 3: duas inscrições e uma etiqueta)", n, err)
	}
	if n, _ := mod.ImportLegacy(); n != 0 {
		t.Errorf("a cópia repetiu %d", n)
	}
	list, _ = mod.List()
	byEmail := map[string]newsletter.SubscriberDTO{}
	for _, s := range list {
		byEmail[s.Email] = s
	}
	if len(list) != 3 || byEmail["duda@x.com"].ID != "" {
		t.Errorf("lead comum não entra na lista: %+v", list)
	}
	if a := byEmail["ana@x.com"]; !a.SubscribedAt.Equal(at.Add(-48*time.Hour)) || len(a.Signups) != 4 {
		t.Errorf("a inscrição antiga antecipa a primeira inscrição: %+v", a)
	}
	if c := byEmail["caio@x.com"]; len(c.Signups) != 1 || c.Signups[0].Source != newsletter.SourceTagged || c.Signups[0].LeadID != "l-tag" {
		t.Errorf("etiqueta: %+v", c)
	}

	// Analytics: só as do site, sem nome nem e-mail.
	facts, err := mod.Facts(time.Time{}, time.Time{})
	if err != nil || len(facts) != 5 {
		t.Fatalf("inscrições do site: %d %v (quero 5: 3 da Ana, 1 antiga da Ana, 1 da Bia)", len(facts), err)
	}

	// Links: a inscrição antiga conta uma vez (pela lista), e o lead comum continua lead.
	rows, err := (sqlLinkStore{}).LeadRows(time.Time{}, time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	var leads, signups int
	for _, r := range rows {
		c := r.count()
		leads += c.Leads
		signups += c.Signups
	}
	if leads != 2 || signups != 3 {
		t.Errorf("links: %d leads e %d inscrições (quero 2: etiqueta e lead comum; 3: topo da Ana e as duas antigas)", leads, signups)
	}
}

// Banner "Material gratuito" do blog: só o material que um artigo publicado entrega ganha o link direto, e esse link
// abre o material mesmo quando ele é por código (os dados já foram coletados no banner).
func TestIntegrationNewsletterBannerMaterial(t *testing.T) {
	newsletterDB(t)
	mod := newsletterModule()
	at := time.Date(2026, 11, 30, 15, 0, 0, 0, time.UTC)
	if _, err := db.Exec(`INSERT INTO Material (id, title, slug, body, published, access, codes, createdAt, updatedAt)
		VALUES ('m1', 'Guia CRM', 'guia-crm', 'conteúdo do guia', 1, 'CODE', '["guia2026"]', ?, ?)`, at, at); err != nil {
		t.Fatal(err)
	}
	ask := func() newsletter.Saved {
		t.Helper()
		s, err := mod.Subscribe(newsletter.SignupInput{Name: "Ana", Email: "ana@x.com", Source: "blog-newsletter-material-guia-crm", At: at})
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	if s := ask(); s.AccessToken != "" {
		t.Fatal("material que nenhum banner entrega não ganha link direto")
	}
	if _, err := db.Exec(`INSERT INTO Article (id, title, slug, excerpt, body, published, authorName, categories, createdAt, updatedAt, gateMaterial)
		VALUES ('a1', 'Guia de IA', 'guia-ia', '', '<section class="gate"></section>', 1, 'Equipe', '[]', ?, ?, 'guia-crm')`, at, at); err != nil {
		t.Fatal(err)
	}
	s := ask()
	if len(s.AccessToken) < 32 {
		t.Fatalf("o banner entrega o material: %+v", s)
	}

	mux := http.NewServeMux()
	materialsModule().Register(mux)
	unlock := func(body string) (int, string) {
		r := httptest.NewRequest(http.MethodPost, "/api/public/materials/unlock", strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	if c, b := unlock(`{"token":"` + s.AccessToken + `","slug":"guia-crm"}`); c != http.StatusOK || !strings.Contains(b, "conteúdo do guia") {
		t.Errorf("o link abre o material por código: %d %s", c, b)
	}
	if c, _ := unlock(`{"token":"` + strings.Repeat("0", 48) + `","slug":"guia-crm"}`); c != http.StatusNotFound {
		t.Errorf("link inventado: %d", c)
	}
	if c, _ := unlock(`{"token":"` + s.AccessToken + `","slug":"outro"}`); c != http.StatusNotFound {
		t.Errorf("o link não abre outro material: %d", c)
	}
	if ok, _ := mod.Granted(s.AccessToken, "outro-material"); ok {
		t.Error("o comprovante não vale para outro material")
	}
}

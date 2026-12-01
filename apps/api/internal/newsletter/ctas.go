package newsletter

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"unicode/utf8"

	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/settings"
)

// CTAs de inscrição do site (01/12). Cada lugar onde o site pede o e-mail tem os textos e o liga/desliga aqui, e o
// admin edita em Newsletter > CTAs do site. O site lê a rota pública e cai nos textos padrão (DefaultCTAs) quando a
// API não responde, então um CTA nunca some por falha de leitura.
//
//	topo      quadro compacto logo abaixo do autor, em todo artigo
//	artigo    faixa no fim do artigo
//	blog      faixa na página /blog
//	material  formulário do banner "Material gratuito" (liga por artigo, no editor do blog: aqui só os textos)
//
// Rotas: GET/PUT /api/email/newsletter/ctas (escopos do blog) · GET /api/public/newsletter/ctas (o site, sem login).

// CTA é um lugar de inscrição. Eyebrow só aparece nas faixas (artigo e blog); Title e Text não existem no material,
// que usa o título do próprio material.
type CTA struct {
	Enabled bool   `json:"enabled"`
	Eyebrow string `json:"eyebrow"`
	Title   string `json:"title"`
	Text    string `json:"text"`
	Button  string `json:"button"`
	Done    string `json:"done"`
}

// CTACacheTag é a tag do fetch dos CTAs no site; salvar avisa o site por ela.
const CTACacheTag = "newsletter-ctas"

// CTAPlacements são os lugares, na ordem em que o admin mostra.
var CTAPlacements = []string{"topo", "artigo", "blog", "material"}

// DefaultCTAs são os textos que o site já mostrava antes de existir a configuração.
func DefaultCTAs() map[string]CTA {
	const every = "Um e-mail a cada quinze dias"
	const done = "Inscrição feita. Os próximos conteúdos chegam no seu e-mail."
	band := CTA{Enabled: true, Eyebrow: "Newsletter", Title: "Receba os próximos conteúdos por e-mail.",
		Text: every + " com os novos artigos, cases e materiais sobre IA aplicada à operação.", Button: "Quero receber", Done: done}
	return map[string]CTA{
		"topo": {Enabled: true, Title: "Receba os próximos artigos no seu e-mail", Text: every + ", sobre IA aplicada à operação.",
			Button: "Quero receber", Done: done},
		"artigo":   band,
		"blog":     band,
		"material": {Enabled: true, Button: "Quero o material", Done: "Pronto. O material já está liberado para você."},
	}
}

const ctaSchema = `CREATE TABLE IF NOT EXISTS NewsletterCtaSettings (
	id VARCHAR(32) NOT NULL PRIMARY KEY,
	ctas MEDIUMTEXT NOT NULL
)`

// EnsureCTASchema cria a tabela da configuração (uma linha, id = 'global').
func (mod *Module) EnsureCTASchema() {
	if _, err := mod.db.Exec(ctaSchema); err != nil {
		log.Fatalf("❌ Erro ao criar a tabela dos CTAs da newsletter: %v", err)
	}
}

func (mod *Module) ctaStore() settings.Singleton {
	return settings.Singleton{DB: mod.db, Table: "NewsletterCtaSettings", Columns: []string{"ctas"}}
}

// LoadCTAs lê a configuração por cima dos padrões: lugar que falta (ou campo de texto vazio) fica com o padrão.
func (mod *Module) LoadCTAs() (map[string]CTA, error) {
	var raw string
	if _, err := mod.ctaStore().Load(&raw); err != nil {
		return nil, err
	}
	saved := map[string]CTA{}
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &saved); err != nil {
			log.Printf("⚠️ CTAs da newsletter: configuração ilegível, ficam os padrões: %v", err)
			saved = map[string]CTA{}
		}
	}
	return mergeCTAs(saved), nil
}

// mergeCTAs põe o que foi salvo por cima dos padrões. O banner de material liga por artigo: aqui ele nunca desliga.
func mergeCTAs(saved map[string]CTA) map[string]CTA {
	out := DefaultCTAs()
	pick := func(v, def string) string {
		if strings.TrimSpace(v) == "" {
			return def
		}
		return v
	}
	for _, k := range CTAPlacements {
		s, ok := saved[k]
		if !ok {
			continue
		}
		d := out[k]
		d.Enabled = s.Enabled || k == "material"
		d.Eyebrow, d.Title, d.Text = pick(s.Eyebrow, d.Eyebrow), pick(s.Title, d.Title), pick(s.Text, d.Text)
		d.Button, d.Done = pick(s.Button, d.Button), pick(s.Done, d.Done)
		out[k] = d
	}
	return out
}

var ctaLimits = []struct {
	name string
	max  int
	get  func(*CTA) *string
}{
	{"o texto pequeno de cima", 40, func(c *CTA) *string { return &c.Eyebrow }},
	{"o título", 120, func(c *CTA) *string { return &c.Title }},
	{"o texto", 300, func(c *CTA) *string { return &c.Text }},
	{"o botão", 40, func(c *CTA) *string { return &c.Button }},
	{"a mensagem depois da inscrição", 200, func(c *CTA) *string { return &c.Done }},
}

// CTALabels: o nome de cada lugar como o admin mostra.
var CTALabels = map[string]string{"topo": "Topo do artigo", "artigo": "Fim do artigo", "blog": "Página do blog", "material": "Banner de material"}

// validateCTAs tira os espaços das pontas e recusa lugar desconhecido e texto longo demais. Texto vazio é aceito:
// volta ao padrão na leitura.
func validateCTAs(in map[string]CTA) (map[string]CTA, string) {
	out := map[string]CTA{}
	for k, c := range in {
		label, ok := CTALabels[k]
		if !ok {
			return nil, fmt.Sprintf("lugar desconhecido: %q", k)
		}
		for _, l := range ctaLimits {
			p := l.get(&c)
			*p = strings.TrimSpace(*p)
			if utf8.RuneCountInString(*p) > l.max {
				return nil, fmt.Sprintf("%s: %s passa de %d caracteres", label, l.name, l.max)
			}
		}
		out[k] = c
	}
	return out, ""
}

// RegisterCTAs liga as rotas dos CTAs. Fica fora de Register porque não depende de EMAIL_AUTOMATIONS.
func (mod *Module) RegisterCTAs(mux *http.ServeMux) {
	mux.HandleFunc("/api/email/newsletter/ctas", mod.deps.Wrap(mod.handleCTAs))
	mux.HandleFunc("/api/public/newsletter/ctas", mod.deps.Wrap(mod.handlePublicCTAs))
}

func (mod *Module) handlePublicCTAs(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	ctas, err := mod.LoadCTAs()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ctas": ctas})
}

func (mod *Module) handleCTAs(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		ctas, err := mod.LoadCTAs()
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"ctas": ctas, "defaults": DefaultCTAs()})
	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		var body struct {
			CTAs map[string]CTA `json:"ctas"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "configuração inválida"})
			return
		}
		clean, msg := validateCTAs(body.CTAs)
		if msg != "" {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		raw, _ := json.Marshal(clean)
		if err := mod.ctaStore().Save(string(raw)); err != nil {
			httpx.Err(w, err)
			return
		}
		log.Printf("AUTH: %s alterou os CTAs da newsletter", mod.deps.Actor(r))
		// o site lê os CTAs com a tag newsletter-ctas (lib/newsletterCtas.ts): todas as páginas do blog pegam a mudança
		// na próxima visita, sem esperar o revalidate de 60 s
		mod.deps.NotifySiteTags([]string{CTACacheTag})
		httpx.JSON(w, http.StatusOK, map[string]any{"ctas": mergeCTAs(clean), "defaults": DefaultCTAs()})
	default:
		httpx.MethodNotAllowed(w)
	}
}

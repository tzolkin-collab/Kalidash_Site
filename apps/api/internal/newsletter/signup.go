package newsletter

import "strings"

// Signup é a leitura da origem de um formulário do site (formSource). O formato é um só, montado em
// apps/site/src/app/blog/NewsletterSignup.tsx:
//
//	blog-newsletter                         inscrição sem lugar (formulários antigos)
//	blog-newsletter-<lugar>[-<complemento>] lugar = topo | artigo | blog | material
//	blog-newsletter-material-<slug>         banner "Material gratuito" do artigo; slug = o material que o artigo
//	                                        entrega (módulo Materiais); antes de 30/11, o próprio artigo
//
// ParseSource é a ÚNICA leitura dessa string na API: evento de e-mail, conversão (Meta/GA4), propriedades do
// HubSpot, segmento do Resend e a lista de inscritos passam por aqui. O admin tem a mesma regra em
// features/email/lib/signup.ts, conferida pelos casos de testdata/signup_vectors.json.
type Signup struct {
	Newsletter bool   `json:"-"`
	Placement  string `json:"placement"`          // topo | artigo | blog | material | outro ("" sem lugar)
	Material   string `json:"material,omitempty"` // slug do material pedido (só com Placement "material")
}

// Lugares conhecidos dos formulários. Outro valor vira "outro" (o complemento fica de fora).
var placements = map[string]bool{"topo": true, "artigo": true, "blog": true, "material": true}

// ParseSource lê a origem do formulário. Origem que não é da newsletter devolve Signup{} (Newsletter=false).
func ParseSource(source string) Signup {
	source = strings.TrimSpace(source)
	rest, ok := strings.CutPrefix(source, Source)
	if !ok || (rest != "" && rest[0] != '-') {
		return Signup{}
	}
	head, tail, _ := strings.Cut(strings.TrimPrefix(rest, "-"), "-")
	s := Signup{Newsletter: true}
	switch {
	case head == "":
	case placements[head]:
		s.Placement = head
		if head == "material" {
			s.Material = tail
		}
	default:
		s.Placement = "outro"
	}
	return s
}

// IsMaterial: pediu um material gratuito (entra também no segmento de material).
func (s Signup) IsMaterial() bool { return s.Newsletter && s.Placement == "material" }

// Kind é o content_category da conversão e o "método" do sign_up: "material", "newsletter" ou "" (não é inscrição).
func (s Signup) Kind() string {
	switch {
	case s.IsMaterial():
		return "material"
	case s.Newsletter:
		return "newsletter"
	}
	return ""
}

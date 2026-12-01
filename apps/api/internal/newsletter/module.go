package newsletter

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"

	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/mail"
)

// Source é a origem (formSource) dos formulários da newsletter no site: "blog-newsletter", "blog-newsletter-topo",
// "blog-newsletter-material"... O material gratuito também entra no segmento de material.
const Source = "blog-newsletter"

// Subscriber é quem está na lista, como o Resend e o HubSpot recebem: a origem (e a atribuição) é a da inscrição
// que define os segmentos (subscribers.go, Subscribers).
type Subscriber struct {
	Name, Email, Phone, Source string
	Attribution                map[string]string
	At                         time.Time // primeira inscrição
}

// Deps é o que a newsletter precisa da aplicação. Ela não conhece o CRM, o login, as automações nem o HubSpot: recebe
// só estas funções (o main faz a ponte).
type Deps struct {
	// Wrap envolve cada rota (CORS e login do main).
	Wrap func(http.HandlerFunc) http.HandlerFunc
	// Actor é o nome de quem criou ou enviou a edição.
	Actor func(*http.Request) string
	// Tester diz para quem vai o envio de teste (quem está logado).
	Tester func(*http.Request) (name, email string, ok bool)
	// Mailer envia o e-mail de teste.
	Mailer mail.Sender
	// HubSpotOn: com o HubSpot ligado a newsletter é enviada por lá e estas rotas de envio ficam fechadas.
	HubSpotOn func() bool
	// OnSubscribe roda dentro da transação da inscrição (outbox): fluxo de boas-vindas e HubSpot.
	OnSubscribe func(x dbx.Execer, in SignupInput, saved Saved) error
	// Legacy lista as inscrições que ainda estão só no CRM (leads da newsletter de antes de 30/11 e leads com a
	// etiqueta Newsletter), para ImportLegacy.
	Legacy func() ([]LegacySignup, error)
	// Offered diz se algum banner do blog entrega este material (internal/blog, OffersMaterial). Só então o pedido
	// do material ganha o comprovante que abre o material direto.
	Offered func(material string) (bool, error)
	// NotifySiteTags avisa o site que os dados com estas tags mudaram (os CTAs da newsletter: tag newsletter-ctas).
	NotifySiteTags func(tags []string)
}

// Module é a newsletter: a lista de inscritos, edições, envio de teste, broadcast pelo Resend e sincronização.
type Module struct {
	db   *sql.DB
	deps Deps
}

type noMailer struct{}

func (noMailer) Send(context.Context, mail.Message) (string, error) {
	return "", errors.New("envio de e-mail não configurado")
}

// New monta o módulo. Dependências não informadas viram versões que não fazem nada.
func New(db *sql.DB, deps Deps) *Module {
	if deps.Wrap == nil {
		deps.Wrap = func(h http.HandlerFunc) http.HandlerFunc { return h }
	}
	if deps.Actor == nil {
		deps.Actor = func(*http.Request) string { return "Equipe" }
	}
	if deps.Tester == nil {
		deps.Tester = func(*http.Request) (string, string, bool) { return "", "", false }
	}
	if deps.Mailer == nil {
		deps.Mailer = noMailer{}
	}
	if deps.HubSpotOn == nil {
		deps.HubSpotOn = func() bool { return false }
	}
	if deps.OnSubscribe == nil {
		deps.OnSubscribe = func(dbx.Execer, SignupInput, Saved) error { return nil }
	}
	if deps.Legacy == nil {
		deps.Legacy = func() ([]LegacySignup, error) { return nil, nil }
	}
	if deps.Offered == nil {
		deps.Offered = func(string) (bool, error) { return false, nil }
	}
	if deps.NotifySiteTags == nil {
		deps.NotifySiteTags = func([]string) {}
	}
	return &Module{db: db, deps: deps}
}

// Register liga as rotas da newsletter.
func (mod *Module) Register(mux *http.ServeMux) { mod.registerNewsletterRoutes(mux) }

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"NewsletterEdition", "NewsletterSubscriber", "NewsletterSignup", "NewsletterCtaSettings"}

package newsletter

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"kalidash-logs/internal/platform/mail"
)

// Source é a origem (formSource) dos formulários da newsletter no site: "blog-newsletter", "blog-newsletter-topo",
// "blog-newsletter-material"... O material gratuito também entra no segmento de material.
const Source = "blog-newsletter"

// Subscriber é quem assinou a newsletter, como o CRM entrega para cá.
type Subscriber struct {
	Name, Email, Source string
}

// Deps é o que a newsletter precisa da aplicação. Ela não conhece o CRM, o login nem o HubSpot: recebe só estas
// funções (o main faz a ponte).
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
	// Subscribers lista os inscritos (leads do CRM), sem e-mail repetido.
	Subscribers func() ([]Subscriber, error)
}

// Module é a newsletter: edições, envio de teste, broadcast pelo Resend e sincronização dos inscritos.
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
	if deps.Subscribers == nil {
		deps.Subscribers = func() ([]Subscriber, error) { return nil, nil }
	}
	return &Module{db: db, deps: deps}
}

// Register liga as rotas da newsletter.
func (mod *Module) Register(mux *http.ServeMux) { mod.registerNewsletterRoutes(mux) }

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"NewsletterEdition"}

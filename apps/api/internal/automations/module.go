package automations

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"kalidash-logs/internal/platform/mail"
)

// Deps é o que as automações precisam da aplicação. Elas não conhecem o CRM nem o cliente do HubSpot: recebem só
// estas funções (o main faz a ponte).
type Deps struct {
	// Wrap envolve cada rota (CORS e login do main).
	Wrap func(http.HandlerFunc) http.HandlerFunc
	// Actor diz quem mexeu no fluxo ou reenviou o e-mail (para os logs).
	Actor func(*http.Request) string
	// Mailer entrega os e-mails montados com os modelos daqui.
	Mailer mail.Sender
	// HubSpotOn diz se o HubSpot está conectado (modelos "hs:<id>" só valem com ele).
	HubSpotOn func() bool
	// HubSpotSend pede ao HubSpot que entregue um e-mail de marketing dele.
	HubSpotSend func(emailID, to string, vars map[string]string) (string, error)
	// LeadStopReason: para o follow-up, o motivo de não enviar ("" = enviar).
	LeadStopReason func(leadID string) (string, error)
	// TemplateUsers: outros módulos que usam um modelo (a newsletter, nas edições ainda não enviadas). Cada um devolve
	// por que o modelo não pode ser apagado ("" = não usa). Assim o DELETE confere todos sem conhecer as tabelas deles.
	TemplateUsers []func(templateID string) (string, error)
}

// Module são as automações de e-mail: modelos, fluxos prontos, fila (outbox) e worker.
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
		deps.Actor = func(*http.Request) string { return "?" }
	}
	if deps.Mailer == nil {
		deps.Mailer = noMailer{}
	}
	if deps.HubSpotOn == nil {
		deps.HubSpotOn = func() bool { return false }
	}
	if deps.HubSpotSend == nil {
		deps.HubSpotSend = func(string, string, map[string]string) (string, error) {
			return "", errors.New("HubSpot não conectado")
		}
	}
	if deps.LeadStopReason == nil {
		deps.LeadStopReason = func(string) (string, error) { return "", nil }
	}
	return &Module{db: db, deps: deps}
}

// EnsureSchema cria EmailTemplate, EmailAutomation e EmailJob, mais os scripts extras (ex.: newsletter.Schema, que
// depende de EmailTemplate).
func (mod *Module) EnsureSchema(extra ...string) { mod.ensureEmailSchema(extra...) }

// Register liga as rotas /api/email/templates, /automations e /jobs.
func (mod *Module) Register(mux *http.ServeMux) { mod.registerEmailRoutes(mux) }

// StartWorker liga o worker da fila em segundo plano.
func (mod *Module) StartWorker() { mod.startEmailWorker() }

// Tables são as tabelas do módulo (para alinhar a collation com as do Prisma).
var Tables = []string{"EmailTemplate", "EmailAutomation", "EmailJob"}

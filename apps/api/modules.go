package main

import (
	"context"
	"kalidash-logs/internal/automations"
	"kalidash-logs/internal/hubspot"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/tags"
	"net/http"
	"time"

	"kalidash-logs/internal/blog"
	"kalidash-logs/internal/materials"
	"kalidash-logs/internal/newsletter"
	kmail "kalidash-logs/internal/platform/mail"
	"kalidash-logs/internal/platform/storage"
	"kalidash-logs/internal/siteforms"
)

// Módulos que já saíram do pacote main (internal/<módulo>). Aqui o main entrega a cada um o que ele precisa
// (banco, CORS/login, quem fez a ação, aviso ao site, limite de requisições, upload); os módulos não leem
// variáveis globais.

func appDeps() (wrap func(http.HandlerFunc) http.HandlerFunc, allow func(string, int) bool, up func() storage.Uploader) {
	return enableCORS,
		func(key string, perMinute int) bool { return allowRateLimit(key, perMinute, time.Now()) },
		func() storage.Uploader { return uploader }
}

func materialsModule() *materials.Module {
	wrap, allow, up := appDeps()
	return materials.New(db, materials.Deps{Wrap: wrap, Actor: actorName, NotifySite: notifySite, Allow: allow, Uploader: up,
		Granted:    func(token, material string) (bool, error) { return newsletterModule().Granted(token, material) },
		FormExists: func(id string) (bool, error) { return siteFormsModule().Exists(id) }})
}

// siteMaterialsMod: o módulo das rotas, o mesmo para o envio do formulário de material (public_leads.go), para o teto
// de códigos errados ser um só. Nos testes que não sobem as rotas, cada chamada monta um novo.
var siteMaterialsMod *materials.Module

func siteMaterials() *materials.Module {
	if siteMaterialsMod != nil {
		return siteMaterialsMod
	}
	return materialsModule()
}

func blogModule() *blog.Module {
	wrap, allow, up := appDeps()
	return blog.New(db, blog.Deps{Wrap: wrap, Actor: actorOf, NotifySite: notifySite, NotifySiteTags: notifySiteTags, Allow: allow, Uploader: up})
}

// siteFormsModule: perguntas e textos dos formulários do site (internal/siteforms).
func siteFormsModule() *siteforms.Module {
	wrap, _, _ := appDeps()
	return siteforms.New(db, siteforms.Deps{Wrap: wrap, Actor: actorOf, NotifySiteTags: notifySiteTags})
}

// resendJobMailer envia pelo resendSendJob (o mesmo envio das automações, trocável nos testes do main).
type resendJobMailer struct{}

func (resendJobMailer) Send(_ context.Context, m kmail.Message) (string, error) {
	to := ""
	if len(m.To) > 0 {
		to = m.To[0]
	}
	return resendSendJob(to, m.Subject, m.HTML, m.IdempotencyKey)
}

func newsletterModule() *newsletter.Module {
	wrap, _, _ := appDeps()
	return newsletter.New(db, newsletter.Deps{
		Wrap: wrap, Actor: actorOf, Mailer: resendJobMailer{}, HubSpotOn: hubspotEnabled,
		OnSubscribe: newsletterOutbox, Legacy: legacyNewsletterSignups,
		Offered:        func(material string) (bool, error) { return blogModule().OffersMaterial(material) },
		NotifySiteTags: notifySiteTags,
		Tester: func(r *http.Request) (string, string, bool) {
			m, ok := principalOf(r)
			return m.Name, m.Email, ok
		},
	})
}

// dispatchNewsletter: inscrição vinda do site vai para o segmento da newsletter (internal/newsletter).
func dispatchNewsletter(in leadInput) {
	newsletterModule().Dispatch(newsletter.Subscriber{Name: in.Name, Email: in.Email, Phone: in.Phone, Source: in.Source})
}

func hubspotModule() *hubspot.Module {
	wrap, _, _ := appDeps()
	return hubspot.New(db, hubspot.Deps{Wrap: wrap, Actor: actorName, Backfill: backfillHubspot})
}

// Atalhos usados pelo CRM e pelas automações (internal/hubspot).
func hubspotEnabled() bool { return hubspot.Enabled() }

func hubspotEmailRef(templateID string) (string, bool) { return hubspot.EmailRef(templateID) }

const hubspotEmailPrefix = hubspot.EmailPrefix

func automationsModule() *automations.Module {
	wrap, _, _ := appDeps()
	return automations.New(db, automations.Deps{
		Wrap: wrap, Actor: actorName, Mailer: resendJobMailer{}, HubSpotOn: hubspotEnabled,
		HubSpotSend: hubspot.SendJob, LeadStopReason: leadStopReason,
		TemplateUsers: []func(string) (string, error){newsletterModule().TemplateInUse},
	})
}

// Atalhos usados pelo CRM (internal/automations).
func emailAutomationsEnabled() bool { return automations.Enabled() }

type emailEvent = automations.Event

func enqueueEmailEvent(x execer, ev emailEvent, now time.Time) (int, error) {
	return automations.Enqueue(x, ev, now)
}

type execer = dbx.Execer

func tagsModule() *tags.Module {
	wrap, _, _ := appDeps()
	return tags.New(db, tags.Deps{Wrap: wrap})
}

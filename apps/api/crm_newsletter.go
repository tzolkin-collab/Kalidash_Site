package main

import (
	"database/sql"
	"encoding/json"
	"regexp"
	"time"

	"kalidash-logs/internal/hubspot"
	"kalidash-logs/internal/newsletter"
	"kalidash-logs/internal/platform/dbx"
)

// Ponte entre a captura do site, o CRM e a lista da newsletter (internal/newsletter, subscribers.go). Decisão do
// dono em 30/11: inscrição na newsletter e pedido de material vão para a lista, não para o funil de vendas.
//   - saveSignup: grava a inscrição na lista (handlePublicLead).
//   - newsletterOutbox: na mesma transação, o fluxo de boas-vindas (uma vez por pessoa) e o HubSpot.
//   - legacyNewsletterSignups: o que ainda está só no CRM, para a lista copiar (ImportLegacy).

// sourceNameSignup acha a origem do formulário no nome da fonte de lead antigo, gravado antes de customData.formSource
// ("Site — blog-newsletter-topo"). Mesmo fallback do admin (shared/lib/signup.ts, formSourceOf).
var sourceNameSignup = regexp.MustCompile(`blog-newsletter[\w-]*`)

// saveSignup grava a inscrição do site na lista da newsletter. Devolve o comprovante do material, se for um pedido de
// material (o site guarda e abre o material com ele).
var saveSignup = func(in leadInput, _ string) (newsletter.Saved, error) {
	answers := make([]newsletter.Answer, 0, len(in.Answers))
	for _, a := range in.Answers {
		answers = append(answers, newsletter.Answer{Key: a.Key, Label: a.Label, Value: a.Value})
	}
	return newsletterModule().Subscribe(newsletter.SignupInput{
		Name: in.Name, Email: in.Email, Phone: in.Phone, Source: in.Source, EventID: in.EventID,
		Attribution: cleanAttribution(in.Attribution, true), Answers: answers, At: time.Now(),
	})
}

// newsletterOutbox: o que a inscrição dispara, dentro da transação dela. O fluxo "Boas-vindas à newsletter" tem a
// chave do inscrito (não da inscrição): quem se inscreve de novo ou pede um material depois não recebe outra vez.
// Antes cada inscrição era um lead novo, e a mesma pessoa recebia as boas-vindas a cada formulário.
func newsletterOutbox(x dbx.Execer, in newsletter.SignupInput, s newsletter.Saved) error {
	now := time.Now()
	if _, err := enqueueEmailEvent(x, emailEvent{Event: "newsletter.inscrito", EntityKind: "subscriber", EntityID: s.SubscriberID,
		EntityName: in.Name, To: in.Email, Vars: map[string]string{"nome": in.Name}}, now); err != nil {
		return err
	}
	if !hubspotEnabled() {
		return nil
	}
	sub := newsletter.Subscriber{Name: in.Name, Email: in.Email, Phone: in.Phone, Source: in.Source, Attribution: in.Attribution, At: now}
	return hubspot.Enqueue(x, "newsletter.inscrito", in.Email, subscriberHubspotProps(sub), true, now)
}

// legacyNewsletterSignups: leads que vieram de um formulário da newsletter (antes de 30/11) e leads com a etiqueta
// Newsletter posta à mão. Sem o CRM v2 não há tabela de leads: nada a copiar.
func legacyNewsletterSignups() ([]newsletter.LegacySignup, error) {
	if !crmEnabled() {
		return nil, nil
	}
	rows, err := db.Query(`SELECT id, name, email, COALESCE(phone, ''), COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.formSource')), ''),
		sourceName, COALESCE(JSON_CONTAINS(tags, '"Newsletter"'), 0), COALESCE(JSON_EXTRACT(customData, '$.attribution'), ''), createdAt
		FROM ` + leadTbl + `
		WHERE archivedAt IS NULL AND email <> '' AND (JSON_UNQUOTE(JSON_EXTRACT(customData, '$.formSource')) LIKE 'blog-newsletter%'
			OR sourceName LIKE '%blog-newsletter%' OR JSON_CONTAINS(tags, '"Newsletter"'))
		ORDER BY createdAt`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []newsletter.LegacySignup{}
	for rows.Next() {
		var l newsletter.LegacySignup
		var sourceName, attr string
		var createdAt sql.NullString
		var tagged bool
		if err := rows.Scan(&l.LeadID, &l.Name, &l.Email, &l.Phone, &l.Source, &sourceName, &tagged, &attr, &createdAt); err != nil {
			return nil, err
		}
		if createdAt.Valid {
			l.At = parseDT(createdAt.String)
		}
		if l.Source == "" {
			l.Source = sourceNameSignup.FindString(sourceName)
		}
		if !newsletter.ParseSource(l.Source).Newsletter {
			if !tagged {
				continue
			}
			l.Source = newsletter.SourceTagged
		}
		var m map[string]any
		if json.Unmarshal([]byte(attr), &m) == nil {
			l.Attribution = map[string]string{}
			for k, v := range m {
				if s, ok := v.(string); ok && s != "" {
					l.Attribution[k] = s
				}
			}
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// isSignupLead: lead que entrou pelo formulário da newsletter antes da lista própria (já copiado para ela). Fica
// fora do backfill do HubSpot e da contagem de leads dos links, que leem a lista.
func isSignupLead(formSource, sourceName string) bool {
	if formSource == "" {
		formSource = sourceNameSignup.FindString(sourceName)
	}
	return newsletter.ParseSource(formSource).Newsletter
}

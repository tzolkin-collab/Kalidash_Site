package main

import (
	"database/sql"
	"encoding/json"
	"log"
	"strings"
	"time"

	"kalidash-logs/internal/hubspot"
	"kalidash-logs/internal/newsletter"
	"kalidash-logs/internal/platform/text"
)

// Lado do CRM na integração com o HubSpot: o que sai de leads e oportunidades e vira propriedade do contato lá. A
// fila, o cliente da API e as rotas ficam em internal/hubspot.

// leadHubspotProps monta as propriedades de um lead que acabou de entrar. Valores vazios ficam de fora (não apagam
// o que já está no HubSpot).
func leadHubspotProps(in inboundLead, leadID, funnel, stage string, now time.Time) map[string]string {
	p := map[string]string{"kalidash_lead_id": leadID}
	first, last := text.SplitName(in.Name)
	put := func(k, v string) {
		if v = strings.TrimSpace(v); v != "" {
			p[k] = text.Trunc(v, 255)
		}
	}
	put("firstname", first)
	put("lastname", last)
	put("phone", in.Phone)
	put("kalidash_funil", funnel)
	put("kalidash_etapa", stage)
	if form, _ := in.Custom["formSource"].(string); form != "" {
		put("kalidash_origem", form)
	} else {
		put("kalidash_origem", firstNonEmpty(in.Project.SourceName, in.Project.Name))
	}
	for _, k := range []string{"utm_source", "utm_medium", "utm_campaign"} {
		put("kalidash_"+k, attrValue(in.Custom["attribution"], k))
	}
	p["kalidash_lead_em"] = hubspot.Time(now)
	return p
}

// subscriberHubspotProps: as propriedades de quem está na lista da newsletter. Sem funil, etapa nem id de lead: a
// inscrição não é lead (crm_newsletter.go). Valores vazios ficam de fora.
func subscriberHubspotProps(s newsletter.Subscriber) map[string]string {
	p := map[string]string{"kalidash_newsletter_em": hubspot.Time(s.At)}
	put := func(k, v string) {
		if v = strings.TrimSpace(v); v != "" {
			p[k] = text.Trunc(v, 255)
		}
	}
	first, last := text.SplitName(s.Name)
	put("firstname", first)
	put("lastname", last)
	put("phone", s.Phone)
	put("kalidash_origem", s.Source)
	if sig := newsletter.ParseSource(s.Source); sig.IsMaterial() {
		put("kalidash_material", text.FirstNonEmpty(sig.Material, "sim"))
	}
	for _, k := range []string{"utm_source", "utm_medium", "utm_campaign"} {
		put("kalidash_"+k, s.Attribution[k])
	}
	return p
}

// attrValue lê uma chave da atribuição nas duas formas em que ela chega aqui: map[string]string (montada agora pela
// entrada, cleanAttribution) ou map[string]any (lida do JSON do banco, no backfill). Antes só a segunda era lida, e
// as UTMs dos leads novos nunca chegavam ao HubSpot.
func attrValue(attr any, key string) string {
	switch a := attr.(type) {
	case map[string]string:
		return a[key]
	case map[string]any:
		s, _ := a[key].(string)
		return s
	}
	return ""
}

// funnelAndStage devolve os nomes do funil e da etapa (vazios se as tabelas de funil não existirem).
func funnelAndStage(q interface {
	QueryRow(string, ...any) *sql.Row
}, stageID string) (string, string) {
	var funnel, stage sql.NullString
	_ = q.QueryRow(`SELECT p.name, s.name FROM PipelineStage s LEFT JOIN Pipeline p ON p.id = s.pipelineId WHERE s.id = ?`, stageID).Scan(&funnel, &stage)
	return funnel.String, stage.String
}

// emitHubspotOpportunityStage: depois de mover uma oportunidade. Melhor esforço (não derruba o movimento).
func emitHubspotOpportunityStage(oppID string, won bool) {
	if !hubspot.Enabled() {
		return
	}
	var stageID string
	var email sql.NullString
	err := db.QueryRow(`SELECT o.stage, c.email FROM Opportunity o LEFT JOIN Contact c ON c.id = o.contactId WHERE o.id = ?`, oppID).Scan(&stageID, &email)
	if err != nil {
		log.Printf("⚠️ HubSpot (oportunidade %s): %v", oppID, err)
		return
	}
	if !email.Valid || strings.TrimSpace(email.String) == "" {
		return
	}
	now := time.Now()
	funnel, stage := funnelAndStage(db, stageID)
	props := map[string]string{"kalidash_etapa_em": hubspot.Time(now)}
	if stage != "" {
		props["kalidash_etapa"] = stage
	}
	if funnel != "" {
		props["kalidash_funil"] = funnel
	}
	event := "etapa.mudou"
	if won {
		event = "oportunidade.ganha"
		props["kalidash_cliente_em"] = hubspot.Time(now)
		props["lifecyclestage"] = "customer"
	}
	if err := hubspot.Enqueue(db, event, email.String, props, false, now); err != nil {
		log.Printf("⚠️ HubSpot (oportunidade %s): %v", oppID, err)
	}
}

// backfillHubspot põe na fila um job por lead ativo (com e-mail), por pessoa ativa na lista da newsletter e por
// contato de oportunidade ganha. Devolve quantos entraram. A fila faz upsert, então rodar de novo só atualiza.
func backfillHubspot(now time.Time) (int, error) {
	n := 0
	rows, err := db.Query(`SELECT l.id, l.name, l.email, COALESCE(l.phone, ''), l.stageId, l.sourceName,
		COALESCE(JSON_UNQUOTE(JSON_EXTRACT(l.customData, '$.formSource')), ''),
		COALESCE(JSON_EXTRACT(l.customData, '$.attribution'), ''), l.createdAt
		FROM ` + leadTbl + ` l WHERE l.archivedAt IS NULL AND l.email <> '' ORDER BY l.createdAt`)
	if err != nil {
		return 0, err
	}
	type row struct {
		id, name, email, phone, stage, source, form, attr string
		created                                           time.Time
	}
	var leads []row
	for rows.Next() {
		var x row
		if err := rows.Scan(&x.id, &x.name, &x.email, &x.phone, &x.stage, &x.source, &x.form, &x.attr, &x.created); err != nil {
			rows.Close()
			return 0, err
		}
		leads = append(leads, x)
	}
	rows.Close()
	for _, x := range leads {
		if isSignupLead(x.form, x.source) {
			continue // inscrição de antes da lista própria: vai pela lista, logo abaixo
		}
		funnel, stage := funnelAndStage(db, x.stage)
		in := inboundLead{Name: x.name, Phone: x.phone, Project: Project{SourceName: x.source}, Custom: map[string]any{}}
		if x.form != "" {
			in.Custom["formSource"] = x.form
		}
		var attr map[string]any
		if json.Unmarshal([]byte(x.attr), &attr) == nil && len(attr) > 0 {
			in.Custom["attribution"] = attr // o backfill também leva as UTMs (antes ia sem)
		}
		if err := hubspot.Enqueue(db, "lead.criado", x.email, leadHubspotProps(in, x.id, funnel, stage, x.created), false, now); err != nil {
			return n, err
		}
		n++
	}
	subs, err := newsletterModule().Subscribers()
	if err != nil {
		return n, err
	}
	for _, s := range subs {
		if err := hubspot.Enqueue(db, "newsletter.inscrito", s.Email, subscriberHubspotProps(s), true, now); err != nil {
			return n, err
		}
		n++
	}
	rows, err = db.Query(`SELECT c.email, o.stage, o.wonAt FROM Opportunity o JOIN Contact c ON c.id = o.contactId
		WHERE o.wonAt IS NOT NULL AND c.email IS NOT NULL AND c.email <> ''`)
	if err != nil {
		return n, nil // sem oportunidades (tabela do Prisma ausente): os leads já entraram
	}
	type won struct {
		email, stage string
		at           time.Time
	}
	var wins []won
	for rows.Next() {
		var x won
		if rows.Scan(&x.email, &x.stage, &x.at) == nil {
			wins = append(wins, x)
		}
	}
	rows.Close()
	for _, x := range wins {
		funnel, stage := funnelAndStage(db, x.stage)
		props := map[string]string{"kalidash_cliente_em": hubspot.Time(x.at), "lifecyclestage": "customer"}
		if stage != "" {
			props["kalidash_etapa"] = stage
		}
		if funnel != "" {
			props["kalidash_funil"] = funnel
		}
		if err := hubspot.Enqueue(db, "oportunidade.ganha", x.email, props, false, now); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

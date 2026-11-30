package main

import (
	"regexp"
	"strings"

	"kalidash-logs/internal/newsletter"
)

// sourceNameSignup acha a origem do formulário no nome da fonte de lead antigo, gravado antes de customData.formSource
// ("Site — blog-newsletter-topo"). Mesmo fallback da tela Newsletter (shared/lib/signup.ts, formSourceOf).
var sourceNameSignup = regexp.MustCompile(`blog-newsletter[\w-]*`)

// Inscritos da newsletter para o módulo internal/newsletter: leads do CRM que vieram de um formulário da newsletter
// (newsletter.ParseSource, a mesma leitura da tela) ou têm a etiqueta Newsletter. Mesma pessoa em mais de um
// formulário aparece uma vez só.
func newsletterSubscribers() ([]newsletter.Subscriber, error) {
	rows, err := db.Query(`SELECT name, email, COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.formSource')), ''), sourceName,
		COALESCE(JSON_CONTAINS(tags, '"Newsletter"'), 0) FROM ` + leadTbl + `
		WHERE archivedAt IS NULL AND email <> '' AND (JSON_UNQUOTE(JSON_EXTRACT(customData, '$.formSource')) LIKE 'blog-newsletter%'
			OR sourceName LIKE '%blog-newsletter%' OR JSON_CONTAINS(tags, '"Newsletter"'))
		ORDER BY createdAt`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	seen := map[string]int{}
	out := []newsletter.Subscriber{}
	for rows.Next() {
		var in newsletter.Subscriber
		var sourceName string
		var tagged bool
		if err := rows.Scan(&in.Name, &in.Email, &in.Source, &sourceName, &tagged); err != nil {
			return nil, err
		}
		if in.Source == "" {
			in.Source = sourceNameSignup.FindString(sourceName)
		}
		signup := newsletter.ParseSource(in.Source)
		if !signup.Newsletter && !tagged {
			continue
		}
		key := strings.ToLower(strings.TrimSpace(in.Email))
		if i, ok := seen[key]; ok {
			// Mesma pessoa em mais de um formulário: o material gratuito vence (entra nos dois segmentos).
			if signup.IsMaterial() {
				out[i].Source = in.Source
			}
			continue
		}
		seen[key] = len(out)
		out = append(out, in)
	}
	return out, rows.Err()
}

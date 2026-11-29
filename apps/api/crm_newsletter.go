package main

import (
	"strings"

	"kalidash-logs/internal/newsletter"
)

// Inscritos da newsletter para o módulo internal/newsletter: leads do CRM que vieram de um formulário da newsletter
// ou têm a etiqueta Newsletter. Mesma pessoa em mais de um formulário aparece uma vez só.
func newsletterSubscribers() ([]newsletter.Subscriber, error) {
	rows, err := db.Query(`SELECT name, email, COALESCE(JSON_UNQUOTE(JSON_EXTRACT(customData, '$.formSource')), '') FROM ` + leadTbl + `
		WHERE archivedAt IS NULL AND email <> '' AND (JSON_UNQUOTE(JSON_EXTRACT(customData, '$.formSource')) LIKE 'blog-newsletter%' OR JSON_CONTAINS(tags, '"Newsletter"'))
		ORDER BY createdAt`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	seen := map[string]int{}
	out := []newsletter.Subscriber{}
	for rows.Next() {
		var in newsletter.Subscriber
		if err := rows.Scan(&in.Name, &in.Email, &in.Source); err != nil {
			return nil, err
		}
		key := strings.ToLower(strings.TrimSpace(in.Email))
		if i, ok := seen[key]; ok {
			// Mesma pessoa em mais de um formulário: o material gratuito vence (entra nos dois segmentos).
			if strings.HasPrefix(in.Source, newsletterSource+"-material") {
				out[i].Source = in.Source
			}
			continue
		}
		seen[key] = len(out)
		out = append(out, in)
	}
	return out, rows.Err()
}

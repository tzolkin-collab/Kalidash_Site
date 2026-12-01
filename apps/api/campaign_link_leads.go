package main

import (
	"time"

	"kalidash-logs/internal/newsletter"
)

// Leads dos links de divulgação: UMA regra para a lista (GET /api/blog/links, total desde a criação) e para o
// período (GET /api/blog/links/stats). Antes eram três: a lista dava o mesmo total a todo link ativo com as mesmas
// UTMs (o lead contava duas vezes), o período contava uma vez só, e o card da peça no admin contava de um terceiro
// jeito (só o fim do utm_content, sobre os leads baixados no navegador). Agora o admin soma o que vem daqui.
//
//   - O lead casa com o link pelas 4 UTMs do último toque (source, medium, campaign, content). utm_term e o destino
//     não chegam ao lead de forma confiável, então links que só diferem neles dividem a mesma chave.
//   - Atribuição exclusiva: com mais de um link ativo na mesma chave, o lead conta uma vez, no link mais recente.
//   - Inscrição na newsletter ou pedido de material (newsletter.ParseSource na origem do formulário) conta em
//     Signups, não em Leads: a taxa clique → lead fica só com quem pediu diagnóstico ou contato.
//   - Lead arquivado fica fora (no SQL).

// leadRow: leads com as mesmas UTMs do último toque, a mesma origem de formulário e o mesmo dia no Brasil.
type leadRow struct {
	Key  utmKey
	Form string // customData.formSource
	Day  string // "2006-01-02", horário de Brasília
	N    int
}

// count separa o grupo em leads ou inscrições.
func (r leadRow) count() linkCount {
	if newsletter.ParseSource(r.Form).Newsletter {
		return linkCount{Signups: r.N}
	}
	return linkCount{Leads: r.N}
}

func (c linkCount) plus(o linkCount) linkCount {
	return linkCount{Clicks: c.Clicks + o.Clicks, Leads: c.Leads + o.Leads, Signups: c.Signups + o.Signups}
}

// linkOwners: para cada chave de UTMs, o link que leva os leads dela (o criado por último; empate pelo id).
func linkOwners(links []CampaignLink) map[utmKey]string {
	own := map[utmKey]string{}
	newest := map[utmKey]CampaignLink{}
	for _, l := range links {
		cur, ok := newest[l.key()]
		if !ok || linkCreated(l).After(linkCreated(cur)) || (linkCreated(l).Equal(linkCreated(cur)) && l.ID > cur.ID) {
			newest[l.key()] = l
			own[l.key()] = l.ID
		}
	}
	return own
}

func linkCreated(l CampaignLink) time.Time {
	if l.CreatedAt == nil {
		return time.Time{}
	}
	return l.CreatedAt.Time
}

// linkLeadTotals: leads e inscrições de cada link, somando todos os dias de rows.
func linkLeadTotals(links []CampaignLink, rows []leadRow) map[string]linkCount {
	own := linkOwners(links)
	out := map[string]linkCount{}
	for _, r := range rows {
		if id, ok := own[r.Key]; ok {
			out[id] = out[id].plus(r.count())
		}
	}
	return out
}

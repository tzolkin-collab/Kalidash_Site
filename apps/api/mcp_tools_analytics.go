package main

import "net/http"

// Ferramentas do MCP para Analytics (só leitura, escopo analytics:read): site (GA4), sessões, inscrições, anúncios,
// investimento, Clarity, Instagram e a saúde do rastreamento.

func periodArgs() []arg {
	return []arg{
		opt("from", "date", "Início (AAAA-MM-DD, horário de Brasília). Sem from/to: os últimos 30 dias."),
		opt("to", "date", "Fim (AAAA-MM-DD, entra no período)."),
	}
}

func mcpAnalyticsTools() []mcpTool {
	fresh := opt("fresh", "boolean", "true: ignora o cache e busca de novo na fonte (mais lento).")
	freshQ := flag01("fresh")
	return []mcpTool{
		api("metricas_do_site", "Métricas do site", "Relatório do GA4: visitas, usuários, páginas, origens e conversões no período.",
			http.MethodGet, "/api/site-metrics",
			oneOf("period", "Período (padrão: mês atual).", "month", "30d", "90d", "year", "all"), fresh,
		).preparing(freshQ),
		api("sessoes_do_site", "Sessões do site", "Sessões do site (páginas vistas, CTAs, etapas de formulário) no período, ou as de agora.",
			http.MethodGet, "/api/analytics/sessions",
			append(periodArgs(), opt("live", "boolean", "true: só quem está no site agora."))...,
		).preparing(flag01("live")),
		api("ver_sessao", "Ver sessão do site", "A ficha de uma sessão: páginas, cliques e formulário, em ordem.", http.MethodGet, "/api/analytics/sessions/{id}",
			need("id", "string", "Id da sessão.")),
		api("inscricoes", "Inscrições", "Inscrições na newsletter e pedidos de material por dia e por origem, no período.",
			http.MethodGet, "/api/analytics/signups", periodArgs()...),
		api("saude_do_rastreamento", "Saúde do rastreamento", "Se pixel, GA4, conversões offline e formulários estão chegando, e o que falta configurar.",
			http.MethodGet, "/api/analytics/tracking-health", opt("days", "integer", "Janela em dias.")),
		api("investimento_em_anuncios", "Investimento em anúncios", "Gasto, alcance, cliques e leads da Meta por dia e campanha, no período.",
			http.MethodGet, "/api/analytics/spend", periodArgs()...),
		api("desempenho_dos_anuncios", "Desempenho dos anúncios", "Resultado por anúncio da Meta (gasto, CTR, CPL, leads), no período.",
			http.MethodGet, "/api/analytics/ads", append(periodArgs(), fresh)...,
		).preparing(freshQ),
		api("clarity", "Microsoft Clarity", "Comportamento no site pelo Clarity (rolagem, cliques mortos, rage clicks, sessões) no período.",
			http.MethodGet, "/api/analytics/clarity", periodArgs()...),
		api("instagram", "Instagram", "Relatório do Instagram: seguidores, alcance e posts com métricas.", http.MethodGet, "/api/analytics/instagram",
			opt("account", "string", "Id da conta (padrão: a principal)."), fresh,
		).preparing(freshQ),
		api("instagram_visao_geral", "Instagram: visão geral", "Alcance, visualizações e interações do Instagram por dia, no período.",
			http.MethodGet, "/api/analytics/instagram/overview",
			append(periodArgs(), opt("days", "integer", "Ou: últimos N dias."), opt("account", "string", "Id da conta."), fresh)...,
		).preparing(freshQ),
		api("instagram_comentarios", "Instagram: comentários", "Comentários de um post (ou dos recentes).", http.MethodGet, "/api/analytics/instagram/comments",
			opt("media", "string", "Id do post (de instagram)."), opt("account", "string", "Id da conta.")),
	}
}

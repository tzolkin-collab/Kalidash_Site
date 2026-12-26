package main

import (
	"encoding/json"
	"fmt"
	"strings"
)

// Guias (MCP Resources) e playbooks prontos (MCP Prompts) do Kalidash.
//
// Por que separar aqui:
//   1. Mantém tools/list enxuto (sem repetir 2 KB de guia editorial em cada ferramenta de artigo/material).
//   2. Entrega à equipe (ex.: Claude da Carol) a "skill" editorial de design da Kalidash, o guia de automações v2
//      e playbooks invocáveis diretamente no cliente MCP — sempre filtrados pelos mesmos escopos das ferramentas.

type mcpResource struct {
	URI         string
	Name        string
	Title       string
	Description string
	MimeType    string
	Scope       string // escopo mínimo para listar e ler
	Content     string
}

type mcpPromptArg struct {
	Name        string
	Description string
	Required    bool
}

type mcpPrompt struct {
	Name        string
	Title       string
	Description string
	Scope       string // escopo mínimo para listar e invocar
	Args        []mcpPromptArg
	Build       func(args map[string]string) string
}

const guideDesignEditorial = `# Guia de Design Editorial — Kalidash (Blog & Materiais Ricos)

Use este guia sempre que redigir, revisar ou formatar um artigo do Blog ou um Material Rico no Kalidash.
O objetivo é entregar páginas com ritmo editorial de alto nível — nunca "paredes de texto" corrido.

## 1. Arquitetura recomendada para Artigos do Blog

1. **Abertura direta (Resposta curta):** logo nos primeiros parágrafos, entregue um bloco ` + "`div.answer`" + ` respondendo à pergunta principal do título em 2–3 frases claras.
2. **Sumário clicável (textos com 3+ seções):** inclua ` + "`nav.toc`" + ` logo após a abertura e coloque ` + "`id=\"slug-da-secao\"`" + ` em cada ` + "`<h2>`" + ` correspondente.
3. **Ritmo visual (regra dos 2–3 títulos):** nunca passe mais de 2 ou 3 seções só com parágrafos. Alterne as peças HTML abaixo conforme o sentido do trecho.
4. **Quebras de respiro:** use ` + "`<hr>`" + ` nas viradas grandes de capítulo e ` + "`<blockquote><p>…</p></blockquote>`" + ` para frases de tese/impacto curtas (1–2 linhas; no site ela ganha borda dourada editorial).
5. **Conversão contextual no meio do texto:** insira 1 ` + "`div.inline-cta`" + ` (faixa com frase + botão) no ponto de maior dor do leitor, apontando para ` + "`/diagnostico`" + ` ou para o material ligado.
6. **Perguntas frequentes no fim:** feche guias e artigos completos com ` + "`div.faq`" + ` usando ` + "`<details><summary>…</summary><p>…</p></details>`" + ` (sem atributo ` + "`open`" + ` — elas vêm fechadinhas em sanfona).
7. **Formulário de newsletter (opcional no meio do texto):** ` + "`<div data-block=\"form\" data-title=\"…\" data-text=\"…\" data-button=\"…\"></div>`" + `.

## 2. Catálogo exato de peças HTML suportadas pelo site e pelo editor

- **Resposta curta / tese:** ` + "`<div class=\"answer\"><p>…</p></div>`" + `
- **Alerta / cuidados:** ` + "`<div class=\"warn\"><ul><li>…</li></ul></div>`" + `
- **Cartões lado a lado (2–4 itens):** ` + "`<div class=\"cards\"><div class=\"card\"><h4>…</h4><p>…</p></div></div>`" + `
- **Passo a passo numerado:** ` + "`<ol class=\"steps\"><li><strong>Título</strong><span>Descrição curta</span></li></ol>`" + `
- **Erro comum numerado:** ` + "`<div class=\"error-card\"><span class=\"num\">1</span><h3>…</h3><dl><dt>Como aparece</dt><dd>…</dd><dt>Como evitar</dt><dd class=\"fix\">…</dd></dl></div>`" + `
- **Comparação (antes/depois ou erro/acerto):** ` + "`<div class=\"compare\"><div class=\"bad\"><h4>…</h4><p>…</p></div><div class=\"good\"><h4>…</h4><p>…</p></div></div>`" + `
- **Tabela responsiva (sempre com ` + "`<thead>`" + `):** ` + "`<div class=\"table-scroll\"><table><thead><tr><th>…</th></tr></thead><tbody><tr><td>…</td></tr></tbody></table></div>`" + `
- **Checklist interativo:** ` + "`<ul class=\"checklist\"><li><label><input type=\"checkbox\"><span>…</span></label></li></ul><p class=\"check-result\"></p>`" + `
- **Fórmula destacada:** ` + "`<div class=\"formula\">…</div>`" + `
- **Prompt com botão Copiar:** ` + "`<div class=\"prompt\"><pre>…</pre></div>`" + `
- **Chamada com botão (CTA):** ` + "`<div class=\"inline-cta\"><p><strong>Frase de impacto</strong> complemento curto</p><a class=\"btn\" href=\"/diagnostico\">Agendar diagnóstico</a></div>`" + `
- **Perguntas frequentes (sanfona fechada):** ` + "`<div class=\"faq\"><details><summary>Pergunta?</summary><p>Resposta direta.</p></details></div>`" + `
- **Sumário no topo do artigo:** ` + "`<nav class=\"toc\"><p class=\"toc-title\">Neste guia</p><ol><li><a href=\"#secao-1\">Seção 1</a></li></ol></nav>`" + `

## 3. Boas práticas para Materiais Ricos (fluxo LeadShark + Substack)

- **O código é a senha:** material ` + "`access: \"CODE\"`" + ` só abre com um dos ` + "`codes`" + `, que vai no link ` + "`/materiais/<slug>?codigo=<código>`" + ` (ou é digitado na página do material ou no campo \"Abrir com código\" da galeria). Fica fora da galeria e do Google. ` + "`FREE`" + ` abre sem código e aparece na galeria. Todo material pede os dados antes de abrir. Ao passar o link de um material por código, mande sempre com o código.
- **Capa obrigatória sempre que possível:** a imagem de ` + "`coverImageUrl`" + ` aparece dentro do formulário antes do desbloqueio (efeito checkout visual, lembrando o visitante do que ele vai receber).
- **Sumário lateral automático:** nos materiais, o site gera um sumário lateral a partir dos ` + "`<h2>`" + ` — escreva títulos curtos e escaneáveis.
- **Downloads e links:** suba planilhas/PDFs com ` + "`enviar_arquivo_de_material`" + ` e passe em ` + "`files`" + ` (aparecem no topo do material liberado).

## 4. Limites do editor visual (BlockNote)

- Dentro das peças estruturadas (` + "`answer`" + `, ` + "`cards`" + `, ` + "`steps`" + `, ` + "`faq`" + `, ` + "`inline-cta`" + `), mantenha texto simples — negrito e links inline dentro dessas peças podem se perder se alguém reeditar o bloco visualmente depois.
- Sempre crie artigos e materiais primeiro como **rascunho (` + "`published: false`" + `)** e peça confirmação explícita antes de publicar no site.
`

const guideAutomacoesWebhooks = `# Guia de Automações v2, Funis e Webhooks — Kalidash

Use este guia ao consultar, diagnosticar, simular ou criar automações de funil e integrações via webhook.

## 1. Fluxo seguro obrigatório (nunca pule a simulação)

1. Chame ` + "`ver_automacoes`" + ` para ler o catálogo vivo de gatilhos, ações, variáveis ` + "`{{...}}`" + ` e status dos workers.
2. Chame ` + "`ver_funil`" + ` no funil alvo (pegue o id em ` + "`listar_funis`" + `) para inspecionar ` + "`stages`" + `, ` + "`customFields`" + `, ` + "`ownerIds`" + ` e os ` + "`automationSteps`" + ` já existentes.
3. Se a automação chamar um webhook cadastrado, consulte ` + "`listar_webhooks_de_saida`" + ` para obter o id no formato ` + "`wh:<id>`" + `.
4. **Simule antes de salvar:** chame ` + "`simular_automacao`" + ` com ` + "`pipelineId`" + `, ` + "`step`" + `, ` + "`entityKind`" + ` (` + "`lead`" + ` ou ` + "`opportunity`" + `) e um ` + "`entityId`" + ` real. Verifique ` + "`willRun`" + `, cada condição e o ` + "`renderedDetail`" + ` das ações.
5. **Peça confirmação** mostrando em português claro: gatilho, condições, ações, atrasos e se há envio externo (e-mail/webhook).
6. Salve com ` + "`editar_funil`" + ` preservando todas as listas existentes (` + "`automationSteps`" + ` substitui a lista inteira — sempre anexe ou edite sobre o array vindo de ` + "`ver_funil`" + `).

## 2. Estrutura de um passo em ` + "`automationSteps`" + `

` + "```json" + `
{
  "id": "regra-vip-whatsapp",
  "name": "Roteamento VIP",
  "enabled": true,
  "triggerId": "lead.criado",
  "stageId": "",
  "conditionLogic": "AND",
  "stopAfterMatch": false,
  "conditions": [
    { "field": "utm_source", "op": "equals", "value": "meta" }
  ],
  "actions": [
    { "actionId": "responsavel.atribuir", "target": "__round_robin__" },
    { "actionId": "notificar.equipe", "target": "owner", "detail": "Novo lead VIP: {{nome}} ({{empresa}})" },
    { "actionId": "tarefa.criar", "detail": "Fazer 1º contato com {{primeiro_nome}}", "delayMinutes": 0 }
  ]
}
` + "```" + `

## 3. Recursos avançados que evitam erros comuns

- **Rodízio automático:** em ` + "`responsavel.atribuir`" + `, use ` + "`target: \"__round_robin__\"`" + ` (respeita ` + "`ownerIds`" + ` do funil).
- **Roteamento exclusivo:** marque ` + "`stopAfterMatch: true`" + ` quando a primeira regra que bater deve impedir regras seguintes do mesmo gatilho.
- **Pós-venda ao ganhar:** ação ` + "`oportunidade.abrir`" + ` no gatilho ` + "`oportunidade.ganha`" + ` copia origem/UTMs e ` + "`customData`" + ` sem duplicar receita (` + "`value = NULL`" + `).
- **Variáveis disponíveis:** ` + "`{{nome}}`" + `, ` + "`{{primeiro_nome}}`" + `, ` + "`{{email}}`" + `, ` + "`{{telefone}}`" + `, ` + "`{{empresa}}`" + `, ` + "`{{origem}}`" + `, ` + "`{{fonte}}`" + `, ` + "`{{etapa}}`" + `, ` + "`{{funil}}`" + `, ` + "`{{valor}}`" + `, ` + "`{{responsavel}}`" + `, ` + "`{{utm_source}}`" + `, ` + "`{{utm_campaign}}`" + `, ` + "`{{utm_medium}}`" + `, ` + "`{{custom.<chave>}}`" + `.
- **Regra ao receber um webhook:** gatilho ` + "`webhook.recebido`" + ` com ` + "`webhookId`" + ` (id de ` + "`listar_webhooks_de_entrada`" + `; vazio vale para qualquer webhook do funil). Roda na oportunidade, depois que ela chega à etapa do webhook.
- **Auditoria pós-ativação:** acompanhe execuções em ` + "`listar_execucoes_de_automacao`" + `, e-mails em ` + "`listar_fila_de_email`" + ` e webhooks em ` + "`listar_envios_de_webhook`" + `.
`

const guideOperacaoCRM = `# Guia de Operação de CRM & Analytics — Kalidash

## 1. Domínio (não confunda Lead com Oportunidade)

- **Lead (` + "`buscar_leads`" + `, ` + "`ver_lead`" + `):** entrada bruta vinda do site, material rico, diagnóstico, LP ou prospecção. Status: ` + "`ACTIVE`" + `, ` + "`QUALIFIED`" + ` ou ` + "`DISCARDED`" + `.
- **Oportunidade (` + "`listar_oportunidades`" + `, ` + "`ver_oportunidade`" + `):** negócio qualificado caminhando nas etapas do funil até ` + "`WON`" + ` (ganho) ou ` + "`LOST`" + ` (perdido).
- **Funil (` + "`listar_funis`" + `, ` + "`ver_funil`" + `):** leia sempre ` + "`offer`" + ` e ` + "`description`" + ` do funil — eles explicam o que o funil vende e como a equipe opera.

## 2. Boas práticas antes de agir

- Antes de mover uma oportunidade de etapa (` + "`mover_oportunidade`" + `), rode ` + "`conferir_requisitos`" + ` para checar se falta campo obrigatório ou tarefa aberta.
- Ao descartar lead ou perder oportunidade, use sempre um motivo exato de ` + "`lostReasons`" + ` (vindo de ` + "`ver_funil`" + `).
- Para relatórios de performance de marketing, cruze sempre **tráfego** (` + "`metricas_do_site`" + ` + ` + "`clarity`" + `), **mídia** (` + "`investimento_em_anuncios`" + ` + ` + "`desempenho_dos_anuncios`" + `), **conversão** (` + "`inscricoes`" + ` + ` + "`buscar_leads`" + `) e **saúde técnica** (` + "`saude_do_rastreamento`" + `).
`

var mcpResources = []mcpResource{
	{
		URI:         "kalidash://guias/design-editorial",
		Name:        "design-editorial",
		Title:       "Guia de Design Editorial (Blog e Materiais Ricos)",
		Description: "Padrão visual Kalidash: arquitetura de artigos, peças HTML exatas (CTA com botão, FAQ sanfona, cartões, passos, comparações), fluxo LeadShark de materiais e limites do editor.",
		MimeType:    "text/markdown",
		Scope:       "blog:read",
		Content:     guideDesignEditorial,
	},
	{
		URI:         "kalidash://guias/automacoes-e-webhooks",
		Name:        "automacoes-e-webhooks",
		Title:       "Guia de Automações v2, Funis e Webhooks",
		Description: "Fluxo seguro para criar e simular automações de funil (gatilhos, condições, ações, variáveis {{...}}, rodízio, pós-venda e webhooks wh:<id>).",
		MimeType:    "text/markdown",
		Scope:       "pipelines:read",
		Content:     guideAutomacoesWebhooks,
	},
	{
		URI:         "kalidash://guias/operacao-crm",
		Name:        "operacao-crm",
		Title:       "Guia de Operação de CRM e Analytics",
		Description: "Domínio Lead vs. Oportunidade, conferência de requisitos de etapa, uso da descrição do funil e cruzamento de Analytics.",
		MimeType:    "text/markdown",
		Scope:       "leads:read",
		Content:     guideOperacaoCRM,
	},
}

var mcpPrompts = []mcpPrompt{
	{
		Name:        "escrever_artigo_kalidash",
		Title:       "Escrever artigo no padrão visual Kalidash",
		Description: "Monta um artigo completo no blog com resposta curta, sumário, peças visuais variadas, CTA com botão e FAQ sanfona — salvo em rascunho.",
		Scope:       "blog:write",
		Args: []mcpPromptArg{
			{Name: "tema", Description: "Tema ou título provisório do artigo.", Required: true},
			{Name: "publico", Description: "Público-alvo (ex.: diretores industriais, gestores de RH, operações).", Required: false},
			{Name: "material_slug", Description: "Slug de um material rico para vincular no banner (opcional).", Required: false},
		},
		Build: func(a map[string]string) string {
			tema := a["tema"]
			pub := firstNonEmpty(a["publico"], "gestores e decisores B2B")
			mat := a["material_slug"]
			extra := ""
			if mat != "" {
				extra = fmt.Sprintf("\n- Vincule o material rico `%s` em `gateMaterial` e cite-o no CTA do artigo.", mat)
			}
			return fmt.Sprintf(`Quero escrever um artigo completo para o blog da Kalidash sobre **%s**, voltado para **%s**.

Siga exatamente este passo a passo:
1. Leia o resource `+"`kalidash://guias/design-editorial`"+` para aplicar o padrão visual completo da Kalidash.
2. Consulte `+"`listar_categorias_do_blog`"+` e `+"`listar_artigos`"+` (para escolher categoria existente e evitar slug repetido).
3. Estruture o HTML com ritmo editorial rico: abertura com `+"`div.answer`"+`, `+"`nav.toc`"+` com `+"`id`"+` em todos os `+"`<h2>`"+`, pelo menos 3 peças visuais distintas (`+"`cards`"+`, `+"`steps`"+`, `+"`compare`"+`, `+"`table-scroll`"+`, `+"`warn`"+` ou `+"`checklist`"+`), `+"`blockquote`"+` curto, `+"`<hr>`"+` nas viradas de capítulo, 1 `+"`div.inline-cta`"+` no meio e `+"`div.faq`"+` com `+"`<details>`"+` fechado no final.%s
4. Salve com `+"`criar_artigo`"+` em **rascunho** (`+"`published: false`"+`), preenchendo `+"`excerpt`"+`, `+"`seoTitle`"+` e `+"`seoDescription`"+`.
5. No fim, me mostre: título, slug, categoria, peças visuais usadas e pergunte se pode publicar.`, tema, pub, extra)
		},
	},
	{
		Name:        "criar_material_rico",
		Title:       "Criar material rico (fluxo LeadShark)",
		Description: "Cria um material rico em rascunho já configurado com noindex automático, código de acesso no link (?codigo=), sumário lateral e peças visuais.",
		Scope:       "blog:write",
		Args: []mcpPromptArg{
			{Name: "titulo", Description: "Título do material rico.", Required: true},
			{Name: "codigo_rastreio", Description: "Código de acesso (a senha do material), que vai no link ?codigo= (ex.: roi-ia).", Required: true},
			{Name: "objetivo", Description: "O que o material entrega e qual a próxima ação desejada.", Required: false},
		},
		Build: func(a map[string]string) string {
			obj := firstNonEmpty(a["objetivo"], "captar leads qualificados e levar para diagnóstico")
			return fmt.Sprintf(`Quero criar um material rico chamado **%s** com código de rastreio **%s** (objetivo: %s).

Siga este fluxo:
1. Leia `+"`kalidash://guias/design-editorial`"+` (seção de Materiais Ricos).
2. Consulte `+"`listar_formularios`"+` para ver se existe um formulário específico ou se usamos o padrão `+"`material`"+`.
3. Redija o conteúdo em HTML rico com `+"`<h2>`"+` claros (alimentam o sumário lateral), peças práticas (`+"`checklist`"+`, `+"`steps`"+`, `+"`prompt`"+`, `+"`table-scroll`"+`) e um `+"`div.inline-cta`"+` no final.
4. Salve com `+"`criar_material`"+` em **rascunho** (`+"`published: false`"+`), usando `+"`access: \"CODE\"`"+`, `+"`codes: [%q]`"+`, `+"`requireForm: true`"+` e `+"`noindex: true`"+`.
5. Me devolva o resumo, me avise se falta subir capa/arquivo (`+"`coverImageUrl`"+` / `+"`files`"+`) e já me mostre o link pronto `+"`https://www.kalidash.com/materiais/<slug>?codigo=%s`"+`.`, a["titulo"], a["codigo_rastreio"], obj, a["codigo_rastreio"], a["codigo_rastreio"])
		},
	},
	{
		Name:        "montar_automacao_de_funil",
		Title:       "Montar e simular automação de funil",
		Description: "Lê o catálogo de automações, desenha a regra no funil, testa com simular_automacao sem gravar e pede confirmação antes de salvar.",
		Scope:       "automations:manage",
		Args: []mcpPromptArg{
			{Name: "objetivo", Description: "O que a automação deve fazer (gatilho, condição e ação).", Required: true},
			{Name: "funil", Description: "Nome ou id do funil alvo (opcional).", Required: false},
		},
		Build: func(a map[string]string) string {
			funil := firstNonEmpty(a["funil"], "funil padrão (confira em listar_funis)")
			return fmt.Sprintf(`Quero montar uma automação no funil **%s** com o seguinte objetivo: **%s**.

Siga exatamente o fluxo seguro:
1. Leia `+"`kalidash://guias/automacoes-e-webhooks`"+`.
2. Consulte `+"`ver_automacoes`"+`, `+"`listar_funis`"+` / `+"`ver_funil`"+` e (se envolver webhook) `+"`listar_webhooks_de_saida`"+`.
3. Desenhe o objeto `+"`step`"+` usando apenas gatilhos, ações, etapas e campos existentes.
4. Busque um lead ou oportunidade real (`+"`buscar_leads`"+` ou `+"`listar_oportunidades`"+`) e rode `+"`simular_automacao`"+` para provar o que vai acontecer sem gravar nada.
5. Me apresente o resultado da simulação em português claro e **só salve com `+"`editar_funil`"+` depois que eu confirmar**.`, funil, a["objetivo"])
		},
	},
	{
		Name:        "resumo_semanal_marketing",
		Title:       "Resumo semanal de Marketing e Conversão",
		Description: "Cruza GA4, Clarity, Meta Ads, Instagram, inscrições e leads recentes num relatório executivo acionável.",
		Scope:       "analytics:read",
		Args: []mcpPromptArg{
			{Name: "dias", Description: "Janela em dias (padrão: 7).", Required: false},
		},
		Build: func(a map[string]string) string {
			dias := firstNonEmpty(a["dias"], "7")
			return fmt.Sprintf(`Monte um resumo executivo de marketing dos últimos **%s dias** na Kalidash.

1. Consulte em paralelo: `+"`metricas_do_site`"+`, `+"`clarity`"+`, `+"`inscricoes`"+`, `+"`investimento_em_anuncios`"+`, `+"`desempenho_dos_anuncios`"+`, `+"`instagram_visao_geral`"+`, `+"`saude_do_rastreamento`"+` e (se tiver acesso) `+"`buscar_leads`"+`.
2. Estruture o relatório em:
   - **Números-chave** (tráfego, leads/inscrições, investimento, CPL, taxa de rolagem/frustração do Clarity)
   - **O que funcionou melhor** (top conteúdos, materiais, anúncios e canais)
   - **Pontos de atenção** (quedas, rage/dead clicks, alertas de rastreamento)
   - **3 ações recomendadas para a próxima semana**, priorizadas por impacto.`, dias)
		},
	},
	{
		Name:        "revisar_funil_comercial",
		Title:       "Revisar gargalos do funil comercial",
		Description: "Analisa oportunidades abertas, leads ativos, tarefas vencidas e histórico recente para destravar vendas.",
		Scope:       "leads:read",
		Args: []mcpPromptArg{
			{Name: "funil", Description: "Nome ou id do funil (opcional: analisa todos se vazio).", Required: false},
		},
		Build: func(a map[string]string) string {
			alvo := firstNonEmpty(a["funil"], "todos os funis ativos")
			return fmt.Sprintf(`Faça uma revisão operacional do funil comercial (**%s**):

1. Leia `+"`listar_funis`"+`, `+"`listar_oportunidades`"+`, `+"`buscar_leads`"+` (status `+"`ACTIVE`"+`) e `+"`listar_tarefas`"+` (done `+"`false`"+`).
2. Destaque:
   - Leads sem responsável ou sem avanço recente;
   - Oportunidades paradas perto ou acima do `+"`alertDays`"+` da etapa;
   - Tarefas vencidas por responsável;
   - Próximas 5 ações concretas com maior valor em aberto.
3. Não altere nenhum registro — apenas proponha as ações para eu aprovar.`, alvo)
		},
	},
}

func mcpResourceAllowed(m Member, r *mcpResource) bool {
	return authEnabled() && scopeSatisfied(m.Scopes, r.Scope, "")
}

func mcpPromptAllowed(m Member, p *mcpPrompt) bool {
	return authEnabled() && scopeSatisfied(m.Scopes, p.Scope, "")
}

func handleMCPResourcesList(m Member) map[string]any {
	list := make([]map[string]any, 0, len(mcpResources))
	for i := range mcpResources {
		r := &mcpResources[i]
		if !mcpResourceAllowed(m, r) {
			continue
		}
		list = append(list, map[string]any{
			"uri":         r.URI,
			"name":        r.Name,
			"title":       r.Title,
			"description": r.Description,
			"mimeType":    r.MimeType,
		})
	}
	return map[string]any{"resources": list}
}

func handleMCPResourcesRead(m Member, rawParams json.RawMessage) (map[string]any, *rpcError) {
	var p struct {
		URI string `json:"uri"`
	}
	if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.URI) == "" {
		return nil, &rpcError{-32602, "params.uri é obrigatório"}
	}
	for i := range mcpResources {
		r := &mcpResources[i]
		if r.URI != p.URI {
			continue
		}
		if !mcpResourceAllowed(m, r) {
			return nil, &rpcError{-32602, "este acesso não tem o escopo " + r.Scope + " para ler " + r.URI}
		}
		return map[string]any{
			"contents": []map[string]any{{
				"uri":      r.URI,
				"mimeType": r.MimeType,
				"text":     r.Content,
			}},
		}, nil
	}
	return nil, &rpcError{-32602, "resource não encontrado: " + p.URI}
}

func handleMCPPromptsList(m Member) map[string]any {
	list := make([]map[string]any, 0, len(mcpPrompts))
	for i := range mcpPrompts {
		p := &mcpPrompts[i]
		if !mcpPromptAllowed(m, p) {
			continue
		}
		args := make([]map[string]any, 0, len(p.Args))
		for _, a := range p.Args {
			args = append(args, map[string]any{
				"name":        a.Name,
				"description": a.Description,
				"required":    a.Required,
			})
		}
		list = append(list, map[string]any{
			"name":        p.Name,
			"title":       p.Title,
			"description": p.Description,
			"arguments":   args,
		})
	}
	return map[string]any{"prompts": list}
}

func handleMCPPromptsGet(m Member, rawParams json.RawMessage) (map[string]any, *rpcError) {
	var p struct {
		Name      string            `json:"name"`
		Arguments map[string]string `json:"arguments"`
	}
	if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.Name) == "" {
		return nil, &rpcError{-32602, "params.name é obrigatório"}
	}
	for i := range mcpPrompts {
		pr := &mcpPrompts[i]
		if pr.Name != p.Name {
			continue
		}
		if !mcpPromptAllowed(m, pr) {
			return nil, &rpcError{-32602, "este acesso não tem o escopo " + pr.Scope + " para usar " + pr.Name}
		}
		args := p.Arguments
		if args == nil {
			args = map[string]string{}
		}
		for _, a := range pr.Args {
			if a.Required && strings.TrimSpace(args[a.Name]) == "" {
				return nil, &rpcError{-32602, fmt.Sprintf("o argumento %q é obrigatório no prompt %s", a.Name, pr.Name)}
			}
		}
		return map[string]any{
			"description": pr.Description,
			"messages": []map[string]any{{
				"role": "user",
				"content": map[string]any{
					"type": "text",
					"text": pr.Build(args),
				},
			}},
		}, nil
	}
	return nil, &rpcError{-32602, "prompt desconhecido: " + p.Name}
}

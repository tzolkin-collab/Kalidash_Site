package main

import (
	"net/http"
)

// Ferramentas do MCP para o motor de automações v2 e webhooks (saída e entrada).
// Permitem ao agente consultar o catálogo vivo de gatilhos/ações/variáveis, simular regras sem gravar (dry-run),
// auditar/reenviar execuções e gerenciar webhooks de saída (wh:<id>) e entrada (Simpla, ManyChat, Asaas…) — sempre
// sob o escopo da própria rota (automations:manage ou pipelines:read).

func outboundWebhookFields() []arg {
	return []arg{
		opt("name", "string", "Nome do webhook (ex.: n8n Pós-venda, WhatsApp VIP)."),
		opt("url", "string", "URL pública HTTPS de destino."),
		listOf("events", "string", "Eventos que disparam automaticamente (opcional se usado só via ação webhook.chamar): oportunidade.criada, oportunidade.mudou_de_etapa, oportunidade.ganha, oportunidade.perdida."),
		opt("pipelineId", "string", "Restringir a um funil específico (vazio: todos os funis)."),
		opt("active", "boolean", "Ativo (true) ou pausado (false)."),
		opt("headers", "object", "Cabeçalhos HTTP customizados cifrados com DATA_KEY no servidor (ex.: {\"Authorization\": \"Bearer …\"}). Nunca devolvidos no GET."),
		opt("clearHeaders", "boolean", "true para apagar os cabeçalhos salvos anteriormente (só em editar_webhook_de_saida)."),
		opt("bodyTemplate", "string", "Template JSON opcional com variáveis {{nome}}, {{email}}, {{valor}}… (vazio: usa o payload padrão do Kalidash)."),
	}
}

func inboundWebhookFields() []arg {
	return []arg{
		opt("name", "string", "Nome do webhook de entrada (ex.: Simpla Evento IA, ManyChat Instagram)."),
		opt("pipelineId", "string", "Id do funil onde o registro entra (listar_funis)."),
		opt("stageId", "string", "Id da etapa de destino dentro do funil."),
		opt("requireSignature", "boolean", "Exigir assinatura HMAC-SHA256 no cabeçalho X-Kalidash-Signature."),
		opt("mapping", "object", "Mapeamento de caminhos JSON do payload: {\"email\":\"buyer.email\", \"name\":\"buyer.name\", \"phone\":\"buyer.phone\", \"value\":\"order.total\", \"title\":\"event.name\"}."),
		opt("active", "boolean", "Ativo (true) ou pausado (false)."),
	}
}

func mcpAutomationTools() []mcpTool {
	simular := api("simular_automacao", "Simular automação (dry-run)",
		"Testa uma regra de automação (step) contra um lead ou oportunidade real SEM gravar nada no banco e sem disparar e-mails/webhooks. Use sempre antes de salvar com editar_funil.",
		http.MethodPost, "/api/automations/dry-run",
		need("pipelineId", "string", "Id do funil (listar_funis)."),
		need("step", "object", "Objeto da regra: {id, name, enabled, triggerId, stageId, conditionLogic, stopAfterMatch, conditions, actions}."),
		oneOf("entityKind", "Tipo do registro para testar.", "lead", "opportunity").required(),
		need("entityId", "string", "Id do lead ou oportunidade real para simular."),
	)
	simular.ReadOnly = true

	return []mcpTool{
		// ---- motor de automações v2 ----
		api("ver_automacoes", "Ver catálogo e status das automações",
			"Catálogo completo de gatilhos, ações, variáveis {{...}} suportadas pelo servidor, flags ligadas e contagens das últimas 24h.",
			http.MethodGet, "/api/automations/status"),
		api("listar_execucoes_de_automacao", "Listar execuções de automação",
			"Histórico de execuções das regras de funil (gatilho, ação, registro, status SENT/QUEUED/FAILED/CANCELED e detalhe).",
			http.MethodGet, "/api/automations/runs",
			opt("pipelineId", "string", "Só deste funil."),
			oneOf("status", "Filtrar por status.", "QUEUED", "SENDING", "SENT", "FAILED", "CANCELED"),
			opt("limit", "integer", "Quantos trazer (padrão 100)."),
		),
		api("reenviar_execucao_de_automacao", "Reenviar execução de automação",
			"Coloca novamente na fila uma execução de automação que falhou (FAILED). Pode disparar ação externa: confirme antes.",
			http.MethodPost, "/api/automations/runs/{id}/retry",
			need("id", "string", "Id da execução (listar_execucoes_de_automacao)."),
		).openWorld(),
		simular,

		// ---- webhooks de saída (outbound) ----
		api("listar_webhooks_de_saida", "Listar webhooks de saída",
			"Webhooks de saída cadastrados (id para usar como wh:<id> em webhook.chamar, url, eventos, headerNames, ativo). Cabeçalhos cifrados nunca são expostos.",
			http.MethodGet, "/api/webhooks/outbound",
		).slimmed("secret", "headersEnc"),
		api("criar_webhook_de_saida", "Criar webhook de saída",
			"Cadastra um webhook de saída (n8n, Zapier, Make, Slack, WhatsApp…). O segredo HMAC volta uma única vez na criação.",
			http.MethodPost, "/api/webhooks/outbound",
			requiring(outboundWebhookFields(), "name", "url")...,
		).openWorld(),
		merge("editar_webhook_de_saida", "Editar webhook de saída",
			"Altera só os campos enviados de um webhook de saída (mantém cabeçalhos cifrados se não mandar headers nem clearHeaders).",
			"/api/webhooks/outbound/{id}", http.MethodPut, "/api/webhooks/outbound/{id}",
			withID("Id do webhook (listar_webhooks_de_saida).", outboundWebhookFields()...)...,
		).fixing(func(cur, a map[string]any) {
			delete(cur, "secret")
			delete(cur, "headerNames")
		}).openWorld(),
		api("excluir_webhook_de_saida", "Excluir webhook de saída",
			"Apaga um webhook de saída (não tem volta). Confirme antes.",
			http.MethodDelete, "/api/webhooks/outbound/{id}",
			need("id", "string", "Id do webhook."),
		).destructive(),
		api("testar_webhook_de_saida", "Testar webhook de saída",
			"Envia um evento de teste real para um webhook de saída cadastrado e devolve o status HTTP. Confirme antes.",
			http.MethodPost, "/api/webhooks/outbound/{id}/test",
			need("id", "string", "Id do webhook (listar_webhooks_de_saida)."),
		).openWorld(),
		api("listar_envios_de_webhook", "Listar envios de webhook",
			"Últimos disparos da fila de webhooks de saída (evento, status, código HTTP, tentativas e erro).",
			http.MethodGet, "/api/webhooks/deliveries",
			opt("webhookId", "string", "Só deste webhook."),
			opt("limit", "integer", "Quantos trazer (padrão 100)."),
		),
		api("reenviar_webhook", "Reenviar envio de webhook",
			"Coloca novamente na fila um envio de webhook de saída que falhou. Dispara HTTP real: confirme antes.",
			http.MethodPost, "/api/webhooks/deliveries/{id}/retry",
			need("id", "string", "Id do envio (listar_envios_de_webhook)."),
		).openWorld(),

		// ---- webhooks de entrada (inbound) ----
		api("listar_webhooks_de_entrada", "Listar webhooks de entrada",
			"Webhooks de entrada cadastrados (Simpla, ManyChat, Asaas…) com funil, etapa, mapeamento de campos e caminho da URL. O segredo fica oculto.",
			http.MethodGet, "/api/webhooks/inbound",
		),
		api("criar_webhook_de_entrada", "Criar webhook de entrada",
			"Cria um webhook de entrada para receber compras/cadastros de fora direto num funil e etapa. Devolve o token e o segredo HMAC uma única vez.",
			http.MethodPost, "/api/webhooks/inbound",
			requiring(inboundWebhookFields(), "name", "pipelineId", "stageId")...,
		),
		merge("editar_webhook_de_entrada", "Editar webhook de entrada",
			"Altera só os campos enviados de um webhook de entrada (nome, funil, etapa, mapeamento, assinatura ou ativo).",
			"", http.MethodPut, "/api/webhooks/inbound/{id}",
			withID("Id do webhook de entrada (listar_webhooks_de_entrada).", inboundWebhookFields()...)...,
		).loader(func(c *mcpCtx, a map[string]any) (map[string]any, error) {
			return c.findIn("/api/webhooks/inbound", nil, "", argStr(a, "id"), "Webhook de entrada")
		}),
		api("excluir_webhook_de_entrada", "Excluir webhook de entrada",
			"Apaga um webhook de entrada e seu histórico de eventos (o endereço para de funcionar na hora). Confirme antes.",
			http.MethodDelete, "/api/webhooks/inbound/{id}",
			need("id", "string", "Id do webhook de entrada."),
		).destructive(),
		api("listar_eventos_de_webhook_de_entrada", "Listar eventos de webhook de entrada",
			"Últimas requisições recebidas por um webhook de entrada (status, oportunidade criada/movida e erro).",
			http.MethodGet, "/api/webhooks/inbound/{id}/events",
			need("id", "string", "Id do webhook de entrada."),
		),
		{
			Name: "testar_webhook_de_entrada", Title: "Testar webhook de entrada",
			Description: "Simula a chegada de um payload num webhook de entrada (cria ou move uma oportunidade real de teste). Sem payload, usa um comprador fictício @exemplo.com. Confirme antes.",
			Method:      http.MethodPost, Path: "/api/webhooks/inbound/{id}/test",
			Args: []arg{
				need("id", "string", "Id do webhook de entrada."),
				opt("payload", "object", "JSON de exemplo para testar o mapeamento (opcional)."),
			},
			run: func(c *mcpCtx, a map[string]any) (any, error) {
				p, _, err := fillPath(c.t, c.t.Path, a)
				if err != nil {
					return nil, err
				}
				raw, _, err := c.call(http.MethodPost, p, nil, a["payload"])
				return raw, err
			},
		},
	}
}

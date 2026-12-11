package main

import "net/http"

// Ferramentas do MCP para o motor de automações v2 e webhooks de saída.
// Permitem ao agente consultar o catálogo vivo de gatilhos/ações/variáveis, simular regras sem gravar (dry-run),
// auditar execuções e listar/testar webhooks cadastrados (wh:<id>) — sempre sob o escopo da própria rota.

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
		simular,
		api("listar_webhooks_de_saida", "Listar webhooks de saída",
			"Webhooks de saída cadastrados (id para usar como wh:<id> em webhook.chamar, url, eventos, ativo). Cabeçalhos cifrados nunca são expostos.",
			http.MethodGet, "/api/webhooks/outbound",
		).slimmed("secret", "headersEnc"),
		api("listar_envios_de_webhook", "Listar envios de webhook",
			"Últimos disparos da fila de webhooks de saída (evento, status, código HTTP, tentativas e erro).",
			http.MethodGet, "/api/webhooks/deliveries",
			opt("webhookId", "string", "Só deste webhook."),
			opt("limit", "integer", "Quantos trazer (padrão 100)."),
		),
		api("testar_webhook_de_saida", "Testar webhook de saída",
			"Envia um evento de teste real para um webhook de saída cadastrado e devolve o status HTTP. Confirme antes.",
			http.MethodPost, "/api/webhooks/outbound/{id}/test",
			need("id", "string", "Id do webhook (listar_webhooks_de_saida)."),
		).openWorld(),
	}
}

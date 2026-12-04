package main

import (
	"fmt"
	"net/http"
)

// Ferramentas do MCP para e-mail: fluxos automáticos, modelos, fila, newsletter (edições, inscritos, CTAs) e HubSpot.
// Enviar newsletter e reenviar e-mail saem do Kalidash de verdade: as descrições pedem confirmação de quem usa o agente.

func templateFields() []arg {
	return []arg{
		opt("name", "string", "Nome do modelo (até 160)."),
		opt("tag", "string", "Etiqueta."),
		opt("subject", "string", "Assunto (uma linha). Aceita {{nome}}, {{primeiro_nome}}, {{email}}, {{oportunidade}}."),
		opt("html", "string", "Conteúdo em HTML (até 600 KB). Ao mudar o HTML, o layout do editor visual é descartado."),
	}
}

func editionFields() []arg {
	return []arg{
		opt("name", "string", "Nome interno (vazio: o assunto)."),
		opt("subject", "string", "Assunto."),
		opt("previewText", "string", "Texto de prévia (aparece ao lado do assunto)."),
		opt("templateId", "string", "Modelo de e-mail com o conteúdo (listar_modelos_de_email)."),
		oneOf("audience", "Público.", "newsletter", "material", "teste"),
	}
}

func mcpEmailTools() []mcpTool {
	return []mcpTool{
		// ---- fluxos automáticos ----
		api("listar_automacoes_de_email", "Listar automações de e-mail",
			"Fluxos automáticos (boas-vindas, ganho, pós-venda…): ligado, modelo, atraso e contagem de enviados, na fila e com falha.",
			http.MethodGet, "/api/email/automations"),
		merge("editar_automacao_de_email", "Editar automação de e-mail",
			"Liga, desliga ou ajusta um fluxo automático (modelo e atraso). Ligado, ele passa a mandar e-mails de verdade: confirme antes.",
			"", http.MethodPut, "/api/email/automations/{id}",
			need("id", "string", "Id do fluxo (listar_automacoes_de_email)."),
			opt("active", "boolean", "Ligado."),
			opt("templateId", "string", "Modelo de e-mail (ou hubspot:<id> com o HubSpot conectado)."),
			opt("delayMinutes", "integer", "Atraso em minutos (0 a 86400)."),
		).loader(func(c *mcpCtx, a map[string]any) (map[string]any, error) {
			return c.findIn("/api/email/automations", nil, "flows", argStr(a, "id"), "Fluxo")
		}).openWorld(),

		// ---- modelos ----
		api("listar_modelos_de_email", "Listar modelos de e-mail", "Modelos de e-mail (nome, etiqueta, assunto). O HTML vem em ver_modelo_de_email.",
			http.MethodGet, "/api/email/templates").slimmed("html", "design"),
		api("ver_modelo_de_email", "Ver modelo de e-mail", "Abre um modelo com o HTML.", http.MethodGet, "/api/email/templates/{id}",
			need("id", "string", "Id do modelo."),
		).shaped(func(a map[string]any, v any) (any, error) {
			if m, ok := v.(map[string]any); ok {
				delete(m, "design")
			}
			return v, nil
		}),
		api("criar_modelo_de_email", "Criar modelo de e-mail", "Cria um modelo de e-mail em HTML.", http.MethodPost, "/api/email/templates",
			requiring(templateFields(), "name", "subject", "html")...),
		merge("editar_modelo_de_email", "Editar modelo de e-mail", "Muda só os campos enviados de um modelo.",
			"/api/email/templates/{id}", http.MethodPut, "/api/email/templates/{id}", withID("Id do modelo.", templateFields()...)...,
		).fixing(func(cur, a map[string]any) {
			if _, ok := a["html"]; ok {
				cur["design"] = nil // o editor visual regeraria o HTML antigo a partir do layout
			}
		}).shaped(func(a map[string]any, v any) (any, error) {
			if m, ok := v.(map[string]any); ok {
				delete(m, "design")
				delete(m, "html")
			}
			return v, nil
		}),
		api("excluir_modelo_de_email", "Excluir modelo de e-mail", "Apaga um modelo de e-mail.", http.MethodDelete, "/api/email/templates/{id}",
			need("id", "string", "Id do modelo.")).destructive(),

		// ---- fila ----
		api("listar_fila_de_email", "Listar fila de e-mail", "E-mails dos fluxos: para quem, assunto, status (QUEUED, SENDING, SENT, FAILED), tentativas e erro.",
			http.MethodGet, "/api/email/jobs",
			opt("status", "string", "Só deste status (QUEUED, SENDING, SENT, FAILED…)."),
			opt("limit", "integer", "Quantos (padrão 100)."),
		),
		api("reenviar_email", "Reenviar e-mail com falha", "Põe de novo na fila um e-mail que falhou. Ele sai de verdade.",
			http.MethodPost, "/api/email/jobs/{id}/retry", need("id", "string", "Id do e-mail na fila.")).openWorld(),

		// ---- newsletter ----
		api("ver_newsletter", "Ver newsletter", "Resumo da newsletter: públicos, inscritos e as últimas edições.", http.MethodGet, "/api/email/newsletter"),
		api("listar_edicoes", "Listar edições da newsletter", "Edições da newsletter com status (DRAFT, SCHEDULED, SENDING, SENT, FAILED).",
			http.MethodGet, "/api/email/newsletter/editions"),
		api("ver_edicao", "Ver edição da newsletter", "Abre uma edição.", http.MethodGet, "/api/email/newsletter/editions/{id}",
			need("id", "string", "Id da edição.")),
		api("criar_edicao", "Criar edição da newsletter", "Cria uma edição em rascunho (não envia).", http.MethodPost, "/api/email/newsletter/editions",
			requiring(editionFields(), "subject", "audience", "templateId")...),
		merge("editar_edicao", "Editar edição da newsletter", "Muda só os campos enviados de uma edição em rascunho.",
			"/api/email/newsletter/editions/{id}", http.MethodPut, "/api/email/newsletter/editions/{id}", withID("Id da edição.", editionFields()...)...),
		api("excluir_edicao", "Excluir edição da newsletter", "Apaga uma edição em rascunho ou com falha.", http.MethodDelete, "/api/email/newsletter/editions/{id}",
			need("id", "string", "Id da edição.")).destructive(),
		api("testar_edicao", "Testar edição da newsletter", "Manda a edição só para o e-mail da pessoa que conectou o agente.",
			http.MethodPost, "/api/email/newsletter/editions/{id}/test", need("id", "string", "Id da edição.")),
		api("enviar_edicao", "Enviar edição da newsletter",
			"Envia (ou agenda) a edição para todo o público. Não tem volta: confirme com quem usa o agente, de preferência depois de testar_edicao.",
			http.MethodPost, "/api/email/newsletter/editions/{id}/send",
			need("id", "string", "Id da edição."),
			opt("scheduledAt", "date-time", "Agendar (de alguns minutos a 30 dias). Sem o campo: envia agora."),
		).destructive().openWorld(),
		api("listar_inscritos", "Listar inscritos da newsletter", "Inscritos (nome, e-mail, WhatsApp, data) com as inscrições de cada um: origem, material pedido e as respostas das perguntas novas do formulário do blog (answers), paginados.",
			http.MethodGet, "/api/email/newsletter/subscribers",
		).shaped(func(a map[string]any, v any) (any, error) {
			if m, ok := v.(map[string]any); ok {
				return m["subscribers"], nil
			}
			return v, nil
		}).pageable(func(a, it map[string]any) bool {
			return textHas(it, argStr(a, "q"), "name", "email", "source")
		}, local("q", "string", "Parte do nome, e-mail ou origem.")),
		api("sincronizar_newsletter", "Sincronizar newsletter", "Puxa do Resend o status das edições enviadas e os inscritos.",
			http.MethodPost, "/api/email/newsletter/sync"),
		api("ver_ctas_da_newsletter", "Ver CTAs de inscrição", "Textos e liga/desliga das chamadas de inscrição do site (topo, artigo, blog, material).",
			http.MethodGet, "/api/email/newsletter/ctas"),
		{
			Name: "editar_cta_da_newsletter", Title: "Editar CTA de inscrição",
			Description: "Muda só os campos enviados de uma chamada de inscrição do site. Vai ao ar no site.",
			Method:      http.MethodPut, Path: "/api/email/newsletter/ctas", OpenWorld: true,
			Args: []arg{
				oneOf("placement", "Onde aparece.", "topo", "artigo", "blog", "material").required(),
				opt("enabled", "boolean", "Ligado."),
				opt("eyebrow", "string", "Sobretítulo."),
				opt("title", "string", "Título."),
				opt("text", "string", "Texto."),
				opt("button", "string", "Botão."),
				opt("done", "string", "Mensagem depois da inscrição."),
			},
			run: editCTA,
		},

		// ---- HubSpot ----
		api("status_hubspot", "Status do HubSpot", "Se o HubSpot está conectado, a fila de sincronização e o último erro.", http.MethodGet, "/api/hubspot/status"),
		api("listar_emails_hubspot", "Listar e-mails do HubSpot", "E-mails de marketing do HubSpot (para usar nos fluxos como hubspot:<id>).",
			http.MethodGet, "/api/hubspot/emails"),
		api("sincronizar_hubspot", "Sincronizar HubSpot", "Manda ao HubSpot os contatos e etapas que ainda não foram.", http.MethodPost, "/api/hubspot/sync").openWorld(),
		api("reprocessar_hubspot", "Reprocessar falhas do HubSpot", "Põe de novo na fila o que falhou (todos, ou um id).", http.MethodPost, "/api/hubspot/retry",
			opt("id", "string", "Só este item da fila.")).openWorld(),
	}
}

// editCTA lê os CTAs, troca os campos de um lugar e grava todos (a rota recebe o conjunto inteiro).
func editCTA(c *mcpCtx, a map[string]any) (any, error) {
	var cur struct {
		CTAs     map[string]map[string]any `json:"ctas"`
		Defaults map[string]map[string]any `json:"defaults"`
	}
	if err := c.getJSON("/api/email/newsletter/ctas", nil, &cur); err != nil {
		return nil, err
	}
	if cur.CTAs == nil {
		cur.CTAs = map[string]map[string]any{}
	}
	place := argStr(a, "placement")
	cta := cur.CTAs[place]
	if cta == nil {
		cta = cur.Defaults[place]
	}
	if cta == nil {
		cta = map[string]any{}
	}
	for k, v := range a {
		if k != "placement" {
			cta[k] = v
		}
	}
	cur.CTAs[place] = cta
	raw, _, err := c.call(http.MethodPut, "/api/email/newsletter/ctas", nil, map[string]any{"ctas": cur.CTAs})
	if err != nil {
		return nil, err
	}
	if len(raw) == 0 {
		return fmt.Sprintf(`{"ok":true,"placement":%q}`, place), nil
	}
	return raw, nil
}

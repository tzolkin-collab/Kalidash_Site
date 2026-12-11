package main

import (
	"fmt"
	"net/http"
	"net/url"
)

// Ferramentas do MCP para o CRM (leads, oportunidades, pessoas, empresas, histórico) e o trabalho do dia a dia
// (tarefas, funis, tags, equipe). Ver mcp_kit.go para os construtores.

// flag01 troca booleanos pelo "1"/"0" que as rotas leem na query (?archived=1, ?done=0).
func flag01(keys ...string) func(a map[string]any) error {
	return func(a map[string]any) error {
		for _, k := range keys {
			if b, ok := a[k].(bool); ok {
				a[k] = map[bool]string{true: "1", false: "0"}[b]
			}
		}
		return nil
	}
}

var (
	leadLabels = map[string]string{"name": "Nome", "email": "E-mail", "phone": "Telefone", "stageId": "Etapa", "pipelineId": "Funil",
		"origin": "Origem", "sourceName": "Fonte", "ownerId": "Responsável", "estimatedValue": "Valor estimado",
		"expectedCloseAt": "Previsão de fechamento", "tags": "Tags", "message": "Mensagem", "personId": "Pessoa", "companyId": "Empresa",
		"customData": "Campos"}
	oppLabels = map[string]string{"title": "Título", "value": "Valor", "priority": "Prioridade", "tags": "Tags",
		"contactId": "Contato", "companyId": "Empresa", "ownerMemberId": "Responsável"}
	personLabels = map[string]string{"name": "Nome", "email": "E-mail", "phone": "Telefone", "document": "CPF", "role": "Cargo",
		"tags": "Tags", "lifecycle": "Ciclo de vida", "inactiveReason": "Motivo de inatividade", "lgpdBasis": "Base LGPD",
		"extraEmails": "E-mails extras", "extraPhones": "Telefones extras", "customData": "Campos"}
	companyLabels = map[string]string{"name": "Nome", "legalName": "Razão social", "document": "CNPJ", "defaultContactId": "Contato principal",
		"lifecycle": "Ciclo de vida", "segment": "Segmento", "sizeRange": "Porte", "website": "Site", "city": "Cidade", "state": "UF",
		"inactiveReason": "Motivo de inatividade", "stakeholders": "Pessoas da empresa", "customData": "Campos"}
)

func mcpLeadFields() []arg {
	return []arg{
		opt("name", "string", "Nome do lead."),
		opt("email", "string", "E-mail (e-mail ou telefone é obrigatório)."),
		opt("phone", "string", "Telefone com DDD."),
		opt("pipelineId", "string", "Funil (listar_funis)."),
		opt("stageId", "string", "Etapa do funil (listar_funis). Mudar a etapa respeita os requisitos: se faltar algo, a resposta diz o quê."),
		oneOf("origin", "INBOUND (chegou sozinho) ou OUTBOUND (a equipe foi atrás).", "INBOUND", "OUTBOUND"),
		opt("sourceName", "string", "Inbound: a fonte (ex.: Site, Instagram). Outbound: quem da equipe trouxe."),
		opt("ownerId", "string", "Responsável: id de alguém da equipe (listar_equipe)."),
		opt("estimatedValue", "number", "Valor estimado em reais (ex.: 1500.50)."),
		opt("expectedCloseAt", "date-time", "Previsão de fechamento."),
		listOf("tags", "string", "Tags (substitui a lista inteira)."),
		opt("message", "string", "Mensagem ou observação do lead."),
		opt("personId", "string", "Pessoa ligada (buscar_pessoas)."),
		opt("companyId", "string", "Empresa ligada (buscar_empresas)."),
		opt("customData", "object", "Campos personalizados do funil, por chave. Substitui os campos editáveis (os de origem e atribuição ficam)."),
	}
}

func personFields() []arg {
	return []arg{
		opt("name", "string", "Nome."),
		opt("email", "string", "E-mail principal."),
		opt("phone", "string", "Telefone principal."),
		opt("document", "string", "CPF completo (exige o escopo people:document). Vazio apaga."),
		opt("role", "string", "Cargo."),
		listOf("tags", "string", "Tags (substitui a lista)."),
		oneOf("lifecycle", "Ciclo de vida.", "LEAD", "PROSPECT", "CLIENT", "INACTIVE"),
		opt("inactiveReason", "string", "Motivo, quando INACTIVE."),
		opt("lgpdBasis", "string", "Base legal LGPD do contato."),
		listOf("extraEmails", "object", "E-mails extras: [{\"value\": \"...\", \"label\": \"...\"}] (substitui a lista)."),
		listOf("extraPhones", "object", "Telefones extras: [{\"value\": \"...\", \"label\": \"...\"}] (substitui a lista)."),
		opt("customData", "object", "Campos personalizados."),
	}
}

func companyFields() []arg {
	return []arg{
		opt("name", "string", "Nome fantasia."),
		opt("legalName", "string", "Razão social."),
		opt("document", "string", "CNPJ (só letras e números)."),
		opt("defaultContactId", "string", "Contato principal (id de pessoa)."),
		oneOf("lifecycle", "Ciclo de vida.", "LEAD", "PROSPECT", "CLIENT", "INACTIVE"),
		opt("segment", "string", "Segmento."),
		opt("sizeRange", "string", "Porte (ex.: 1-10, 11-50)."),
		opt("website", "string", "Site."),
		opt("city", "string", "Cidade."),
		opt("state", "string", "UF (2 letras)."),
		opt("inactiveReason", "string", "Motivo, quando INACTIVE."),
		listOf("stakeholders", "object", "Pessoas da empresa: [{\"personId\": \"...\", \"role\": \"...\"}] (substitui a lista)."),
		opt("customData", "object", "Campos personalizados."),
	}
}

func oppFields() []arg {
	return []arg{
		opt("title", "string", "Título do negócio."),
		opt("value", "number", "Valor em reais (ex.: 12000)."),
		oneOf("priority", "Prioridade.", "LOW", "MEDIUM", "HIGH"),
		listOf("tags", "string", "Tags (substitui a lista)."),
		opt("contactId", "string", "Pessoa de contato (buscar_pessoas)."),
		opt("companyId", "string", "Empresa (buscar_empresas)."),
		opt("ownerMemberId", "string", "Responsável: id de alguém da equipe (listar_equipe)."),
		oneOf("origin", "INBOUND ou OUTBOUND.", "INBOUND", "OUTBOUND"),
		opt("sourceName", "string", "Fonte de origem do negócio (ex.: Site, Instagram)."),
		opt("customData", "object", "Respostas/atribuição e campos personalizados."),
	}
}

// requiring marca como obrigatórios alguns campos de uma lista.
func requiring(fields []arg, names ...string) []arg {
	for i := range fields {
		for _, n := range names {
			if fields[i].Name == n {
				fields[i] = fields[i].required()
			}
		}
	}
	return fields
}

func withID(desc string, rest ...arg) []arg {
	return append([]arg{need("id", "string", desc)}, rest...)
}

// oppByID: a rota de oportunidades não tem GET de uma só; acha na lista (que já respeita "só as dele").
func oppByID(c *mcpCtx, a map[string]any) (map[string]any, error) {
	return c.findIn("/api/leads", nil, "", argStr(a, "id"), "Oportunidade")
}

func mcpCRMTools() []mcpTool {
	return []mcpTool{
		// ---- leads ----
		api("buscar_leads", "Buscar leads",
			"Lista leads do CRM, do mais novo para o mais antigo, com total. Filtra por texto (nome ou e-mail), status, funil, etapa, pessoa ou empresa.",
			http.MethodGet, "/api/crm/leads",
			opt("q", "string", "Parte do nome ou do e-mail."),
			oneOf("status", "ACTIVE (em aberto), QUALIFIED (virou oportunidade) ou DISCARDED (descartado).", "ACTIVE", "QUALIFIED", "DISCARDED"),
			opt("pipelineId", "string", "Id do funil (listar_funis)."),
			opt("stageId", "string", "Id da etapa."),
			opt("personId", "string", "Leads de uma pessoa."),
			opt("companyId", "string", "Leads de uma empresa."),
			opt("archived", "boolean", "true: inclui os arquivados."),
			opt("limit", "integer", "Quantos trazer (1 a 200, padrão 20)."),
			opt("offset", "integer", "Pular quantos (paginação)."),
		).preparing(func(a map[string]any) error {
			if _, ok := a["limit"]; !ok {
				a["limit"] = float64(20)
			}
			return flag01("archived")(a)
		}),
		api("ver_lead", "Ver um lead", "Abre um lead pelo id: contato, empresa, origem, funil, etapa, responsável, campos e status.",
			http.MethodGet, "/api/crm/leads/{id}", need("id", "string", "Id do lead.")),
		api("criar_lead", "Criar lead",
			"Cria um lead. Precisa de nome, e-mail ou telefone, funil, etapa, origem e fonte. Quem só tem os próprios leads cria sempre em seu nome.",
			http.MethodPost, "/api/crm/leads",
			requiring(mcpLeadFields(), "name", "pipelineId", "stageId", "origin", "sourceName")...,
		).logged(&mcpHist{Entity: "lead", Kind: "create", NameKey: "name"}),
		merge("editar_lead", "Editar lead",
			"Muda só os campos enviados de um lead (o resto fica). Serve também para mover de etapa (stageId) e trocar o responsável (ownerId). Para qualificar use qualificar_lead; para descartar, descartar_lead.",
			"/api/crm/leads/{id}", http.MethodPut, "/api/crm/leads/{id}", withID("Id do lead.", mcpLeadFields()...)...,
		).logged(&mcpHist{Entity: "lead", NameKey: "name", Labels: leadLabels}),
		api("qualificar_lead", "Qualificar lead",
			"Qualifica um lead: cria a oportunidade no funil (com valor e responsável, se informados) e marca o lead como QUALIFIED.",
			http.MethodPost, "/api/crm/leads/{id}/qualify",
			need("id", "string", "Id do lead."),
			opt("value", "number", "Valor da oportunidade em reais."),
			opt("ownerId", "string", "Responsável da oportunidade (listar_equipe)."),
		),
		merge("descartar_lead", "Descartar lead",
			"Descarta um lead com o motivo (da lista de motivos do funil, em listar_funis: lostReasons). Motivo \"Outro\" exige a nota. Volta com restaurar_lead.",
			"/api/crm/leads/{id}", http.MethodPut, "/api/crm/leads/{id}",
			need("id", "string", "Id do lead."),
			need("discardReason", "string", "Motivo do descarte (da lista do funil)."),
			opt("discardNote", "string", "Detalhe (obrigatório quando o motivo é \"Outro\")."),
		).fixing(func(cur, a map[string]any) { cur["status"] = "DISCARDED" }),
		merge("restaurar_lead", "Restaurar lead", "Volta um lead descartado para ACTIVE (limpa o motivo). Também desarquiva.",
			"/api/crm/leads/{id}", http.MethodPut, "/api/crm/leads/{id}", need("id", "string", "Id do lead."),
		).fixing(func(cur, a map[string]any) {
			if cur["status"] == "DISCARDED" {
				cur["status"], cur["discardReason"], cur["discardNote"] = "ACTIVE", "", ""
			}
			cur["archivedAt"] = nil
		}),
		api("arquivar_lead", "Arquivar lead", "Arquiva um lead (some das listas; volta com restaurar_lead).",
			http.MethodDelete, "/api/crm/leads/{id}", need("id", "string", "Id do lead."),
		).destructive().logged(&mcpHist{Entity: "lead", Kind: "archive", NameKey: "name"}),

		// ---- oportunidades ----
		api("listar_oportunidades", "Listar oportunidades",
			"Lista as oportunidades (negócios) com etapa, valor, empresa, contato e responsável, paginadas. Filtra por texto, etapa, funil e responsável.",
			http.MethodGet, "/api/leads",
		).pageable(func(a, it map[string]any) bool {
			for k, field := range map[string]string{"stage": "stage", "ownerMemberId": "ownerMemberId", "companyId": "companyId", "contactId": "contactId"} {
				if v := argStr(a, k); v != "" && fmt.Sprint(it[field]) != v {
					return false
				}
			}
			return textHas(it, argStr(a, "q"), "title", "companyName", "contactName", "ownerName")
		},
			local("q", "string", "Parte do título, da empresa, do contato ou do responsável."),
			local("stage", "string", "Só nesta etapa (id da etapa)."),
			local("ownerMemberId", "string", "Só deste responsável (listar_equipe)."),
			local("companyId", "string", "Só desta empresa."),
			local("contactId", "string", "Só deste contato."),
		),
		{
			Name: "ver_oportunidade", Title: "Ver uma oportunidade", ReadOnly: true,
			Description: "Abre uma oportunidade pelo id: etapa, valor, prioridade, tags, empresa, contato, responsável e motivo de perda.",
			Method:      http.MethodGet, Path: "/api/leads",
			Args: []arg{need("id", "string", "Id da oportunidade.")},
			run:  func(c *mcpCtx, a map[string]any) (any, error) { return oppByID(c, a) },
		},
		api("criar_oportunidade", "Criar oportunidade",
			"Cria uma oportunidade avulsa numa etapa de funil (id da etapa em listar_funis). Nascer numa etapa Perdida pede o motivo.",
			http.MethodPost, "/api/leads",
			append([]arg{need("title", "string", "Título do negócio."), need("stage", "string", "Id da etapa onde nasce.")},
				append(oppFields()[1:],
					opt("lostReason", "string", "Motivo de perda (só se nascer numa etapa Perdida)."),
					opt("lostReasonNote", "string", "Detalhe do motivo \"Outro\"."))...)...,
		).logged(&mcpHist{Entity: "opportunity", Kind: "create", NameKey: "title"}),
		merge("editar_oportunidade", "Editar oportunidade",
			"Muda só os campos enviados de uma oportunidade (título, valor, prioridade, tags, contato, empresa, responsável). Etapa muda com mover_oportunidade.",
			"", http.MethodPut, "/api/leads", withID("Id da oportunidade.", oppFields()...)...,
		).loader(oppByID).fixing(func(cur, a map[string]any) {
			delete(cur, "lostReason") // o motivo só muda ao mover para Perdida; reenviá-lo revalidaria contra a lista atual
			delete(cur, "lostReasonNote")
		}).logged(&mcpHist{Entity: "opportunity", NameKey: "title", Labels: oppLabels}),
		{
			Name: "mover_oportunidade", Title: "Mover oportunidade de etapa",
			Description: "Move uma oportunidade para outra etapa (inclusive de outro funil). Etapa do tipo WON marca como ganha (dispara as automações de ganho); " +
				"etapa LOST pede o motivo (lostReasons do funil). Requisitos que faltam voltam na resposta e viram tarefa.",
			Method: http.MethodPost, Path: "/api/leads/move",
			Args: []arg{
				need("id", "string", "Id da oportunidade."),
				need("stageId", "string", "Id da etapa de destino (listar_funis)."),
				opt("lostReason", "string", "Motivo de perda (obrigatório ao entrar numa etapa LOST)."),
				opt("lostReasonNote", "string", "Detalhe do motivo \"Outro\"."),
			},
			run: moveOpportunity,
		},
		api("ver_notas_da_oportunidade", "Ver notas de uma oportunidade",
			"Lista as notas e e-mails registrados numa oportunidade, da mais nova para a mais antiga.",
			http.MethodGet, "/api/leads/notes", need("opportunityId", "string", "Id da oportunidade.")),
		api("anotar_oportunidade", "Anotar numa oportunidade",
			"Registra uma nota numa oportunidade (fica na ficha com o nome deste agente).",
			http.MethodPost, "/api/leads/notes",
			need("opportunityId", "string", "Id da oportunidade."),
			need("content", "string", "Texto da nota."),
		).withDefaults(map[string]any{"type": "NOTE"}),
		api("excluir_oportunidade", "Excluir oportunidade",
			"Apaga uma oportunidade junto com as notas e tarefas dela (não tem volta). Confirme antes.",
			http.MethodDelete, "/api/leads",
			need("id", "string", "Id da oportunidade."),
		).destructive().logged(&mcpHist{Entity: "opportunity", Kind: "archive", NameKey: "title"}),
		{
			Name: "anexar_proposta", Title: "Anexar PDF da proposta",
			Description: "Sobe a proposta em PDF (em base64, até 12 MB pelo MCP) para o storage e anexa na oportunidade.",
			Method:      http.MethodPost, Path: "/api/leads/proposal",
			Args: []arg{
				need("id", "string", "Id da oportunidade."),
				need("dataBase64", "string", "Conteúdo do PDF em base64."),
				need("fileName", "string", "Nome do arquivo terminado em .pdf (ex.: proposta-kalidash.pdf)."),
			},
			run: func(c *mcpCtx, a map[string]any) (any, error) {
				f, err := c.fileFrom(a, false)
				if err != nil {
					return nil, err
				}
				raw, _, err := c.call(http.MethodPost, "/api/leads/proposal", url.Values{"id": {argStr(a, "id")}}, f)
				return raw, err
			},
		},
		api("remover_proposta", "Remover PDF da proposta",
			"Remove o anexo da proposta de uma oportunidade (dá para anexar outro depois).",
			http.MethodDelete, "/api/leads/proposal",
			need("id", "string", "Id da oportunidade."),
		).destructive(),
		api("enviar_email_oportunidade", "Enviar e-mail ao contato da oportunidade",
			"Envia um e-mail de verdade ao contato ligado à oportunidade (pelo Resend) e registra na ficha. Confirme o texto com quem usa o agente antes.",
			http.MethodPost, "/api/emails/send",
			need("opportunityId", "string", "Id da oportunidade (o e-mail vai para o contato dela)."),
			need("subject", "string", "Assunto."),
			need("body", "string", "Corpo em HTML (ex.: <p>Olá, Ana…</p>)."),
		).openWorld(),

		// ---- pessoas ----
		api("buscar_pessoas", "Buscar pessoas", "Lista contatos (pessoas) por nome ou e-mail, com total. O CPF vem mascarado (revelar_cpf mostra).",
			http.MethodGet, "/api/crm/people",
			opt("q", "string", "Parte do nome ou do e-mail."),
			oneOf("lifecycle", "Ciclo de vida.", "LEAD", "PROSPECT", "CLIENT", "INACTIVE"),
			opt("archived", "boolean", "true: inclui as arquivadas."),
			opt("limit", "integer", "Quantos trazer (1 a 200, padrão 20)."),
			opt("offset", "integer", "Pular quantos."),
		).preparing(func(a map[string]any) error {
			if _, ok := a["limit"]; !ok {
				a["limit"] = float64(20)
			}
			return flag01("archived")(a)
		}),
		api("ver_pessoa", "Ver uma pessoa", "Abre uma pessoa pelo id (CPF mascarado).", http.MethodGet, "/api/crm/people/{id}",
			need("id", "string", "Id da pessoa.")),
		api("criar_pessoa", "Criar pessoa", "Cria um contato (pessoa).", http.MethodPost, "/api/crm/people",
			append([]arg{need("name", "string", "Nome.")}, personFields()[1:]...)...,
		).logged(&mcpHist{Entity: "person", Kind: "create", NameKey: "name"}),
		merge("editar_pessoa", "Editar pessoa", "Muda só os campos enviados de uma pessoa.",
			"/api/crm/people/{id}", http.MethodPut, "/api/crm/people/{id}", withID("Id da pessoa.", personFields()...)...,
		).logged(&mcpHist{Entity: "person", NameKey: "name", Labels: personLabels}),
		api("arquivar_pessoa", "Arquivar pessoa", "Arquiva uma pessoa (some das listas).", http.MethodDelete, "/api/crm/people/{id}",
			need("id", "string", "Id da pessoa."),
		).destructive().logged(&mcpHist{Entity: "person", Kind: "archive", NameKey: "name"}),
		{
			Name: "revelar_cpf", Title: "Revelar CPF", ReadOnly: true,
			Description: "Mostra o CPF completo de uma pessoa. Fica registrado no histórico (LGPD): use só quando precisar.",
			Method:      http.MethodGet, Path: "/api/crm/people/{id}/document",
			Args: []arg{need("id", "string", "Id da pessoa.")},
			run:  revealCPF,
		},

		// ---- empresas ----
		api("buscar_empresas", "Buscar empresas", "Lista empresas por nome, com total.", http.MethodGet, "/api/crm/companies",
			opt("q", "string", "Parte do nome."),
			oneOf("lifecycle", "Ciclo de vida.", "LEAD", "PROSPECT", "CLIENT", "INACTIVE"),
			opt("archived", "boolean", "true: inclui as arquivadas."),
			opt("limit", "integer", "Quantos trazer (1 a 200, padrão 20)."),
			opt("offset", "integer", "Pular quantos."),
		).preparing(func(a map[string]any) error {
			if _, ok := a["limit"]; !ok {
				a["limit"] = float64(20)
			}
			return flag01("archived")(a)
		}),
		api("ver_empresa", "Ver uma empresa", "Abre uma empresa pelo id, com as pessoas ligadas.", http.MethodGet, "/api/crm/companies/{id}",
			need("id", "string", "Id da empresa.")),
		api("criar_empresa", "Criar empresa", "Cria uma empresa.", http.MethodPost, "/api/crm/companies",
			append([]arg{need("name", "string", "Nome fantasia.")}, companyFields()[1:]...)...,
		).logged(&mcpHist{Entity: "company", Kind: "create", NameKey: "name"}),
		merge("editar_empresa", "Editar empresa", "Muda só os campos enviados de uma empresa.",
			"/api/crm/companies/{id}", http.MethodPut, "/api/crm/companies/{id}", withID("Id da empresa.", companyFields()...)...,
		).logged(&mcpHist{Entity: "company", NameKey: "name", Labels: companyLabels}),
		api("arquivar_empresa", "Arquivar empresa", "Arquiva uma empresa (some das listas).", http.MethodDelete, "/api/crm/companies/{id}",
			need("id", "string", "Id da empresa."),
		).destructive().logged(&mcpHist{Entity: "company", Kind: "archive", NameKey: "name"}),

		// ---- histórico ----
		api("ver_historico", "Ver histórico", "Linha do tempo do CRM (quem mudou o quê e quando), da mais nova para a mais antiga, com total.",
			http.MethodGet, "/api/crm/history",
			oneOf("entity", "Tipo do registro.", "lead", "person", "company", "opportunity", "pipeline"),
			opt("entityId", "string", "Id do registro."),
			oneOf("kind", "Tipo da mudança.", "create", "edit", "archive", "restore", "reveal", "lifecycle", "event", "qualify", "discard"),
			opt("q", "string", "Texto no nome, autor, campo ou nota."),
			opt("since", "string", "Desde (AAAA-MM-DD ou ISO 8601)."),
			opt("until", "string", "Até (AAAA-MM-DD ou ISO 8601)."),
			opt("limit", "integer", "Quantos trazer (padrão 50)."),
			opt("offset", "integer", "Pular quantos."),
		).preparing(func(a map[string]any) error {
			if _, ok := a["limit"]; !ok {
				a["limit"] = float64(50)
			}
			return nil
		}),
	}
}

// moveOpportunity: a tela sabe se a etapa é Ganho; aqui a ferramenta descobre pelo funil.
func moveOpportunity(c *mcpCtx, a map[string]any) (any, error) {
	id, stageID := argStr(a, "id"), argStr(a, "stageId")
	cur, err := oppByID(c, a)
	if err != nil {
		return nil, err
	}
	dest, ok := c.stageIndex()[stageID]
	if !ok {
		return nil, &apiError{http.StatusUnprocessableEntity, "etapa não encontrada: " + stageID + " (veja listar_funis)"}
	}
	body := map[string]any{"lead_id": id, "column_id": stageID, "won": dest.Kind == "WON",
		"lostReason": argStr(a, "lostReason"), "lostReasonNote": argStr(a, "lostReasonNote")}
	if _, _, err := c.call(http.MethodPost, "/api/leads/move", nil, body); err != nil {
		return nil, err
	}
	from := fmt.Sprint(cur["stage"])
	if from != stageID {
		mcpWriteChange(ChangeDTO{Actor: c.actor(), Entity: "opportunity", EntityID: id, EntityName: fmt.Sprint(cur["title"]),
			Kind: "edit", Field: "Etapa", From: c.stageName(from), To: dest.Name})
	}
	return map[string]any{"ok": true, "id": id, "stage": dest.Name, "kind": dest.Kind, "pipeline": dest.Pipeline}, nil
}

// revealCPF mostra o CPF e grava a revelação no histórico, como a ficha faz.
func revealCPF(c *mcpCtx, a map[string]any) (any, error) {
	id := argStr(a, "id")
	raw, _, err := c.call(http.MethodGet, "/api/crm/people/"+url.PathEscape(id)+"/document", nil, nil)
	if err != nil {
		return nil, err
	}
	name := id
	var p map[string]any
	if c.getJSON("/api/crm/people/"+url.PathEscape(id), nil, &p) == nil {
		name = fmt.Sprint(firstNonNil(p["name"], id))
	}
	mcpWriteChange(ChangeDTO{Actor: c.actor(), Entity: "person", EntityID: id, EntityName: name, Kind: "reveal", Field: "CPF", Note: "CPF revelado pelo agente"})
	return raw, nil
}

func mcpWorkTools() []mcpTool {
	taskEntity := oneOf("entity", "Tipo do registro ligado.", "lead", "person", "company", "opportunity", "pipeline")
	taskStatus := oneOf("status", "Andamento: TODO, DOING, BLOCKED ou DONE (concluída).", "TODO", "DOING", "BLOCKED", "DONE")
	pipelineFields := []arg{
		opt("name", "string", "Nome do funil."),
		opt("offer", "string", "Oferta/produto do funil."),
		opt("description", "string", "Descrição do que o funil vende e como a equipe opera (contexto para a equipe e agentes)."),
		listOf("stages", "object", "Etapas, em ordem: [{\"id\", \"name\", \"kind\": LEAD|OPEN|WON|LOST, \"color\", \"probability\", \"alertDays\"}] (substitui a lista)."),
		listOf("requirements", "object", "Requisitos de etapa: [{\"id\", \"stageId\", \"label\", ...}] como em ver_funil (substitui a lista)."),
		listOf("lostReasons", "string", "Motivos de perda/descarte (substitui a lista)."),
		listOf("sources", "string", "Fontes de lead do funil."),
		listOf("taskTags", "string", "Etiquetas de tarefas do funil."),
		listOf("customFields", "object", "Campos personalizados do funil, como em ver_funil."),
		listOf("ownerIds", "string", "Ids da equipe que atendem o funil (usados no rodízio)."),
		opt("roundRobinEnabled", "boolean", "Ativa rodízio automático de responsáveis entre ownerIds."),
		opt("slaFirstContactMinutes", "integer", "SLA de primeiro contato em minutos (0 desliga)."),
		listOf("automationSteps", "object", "Regras de automação do funil v2 (substitui a lista inteira: parta de ver_funil e teste antes com simular_automacao). Leia kalidash://guias/automacoes-e-webhooks."),
		opt("isDefault", "boolean", "Funil padrão."),
	}
	return []mcpTool{
		// ---- tarefas ----
		api("listar_tarefas", "Listar tarefas",
			"Lista tarefas (abertas primeiro, por prazo), paginadas. Filtra por concluída, responsável, funil ou registro ligado.",
			http.MethodGet, "/api/tasks",
			opt("done", "boolean", "true: só concluídas; false: só abertas. Sem o campo: todas."),
			opt("assignee", "string", "Nome do responsável."),
			taskEntity,
			opt("entityId", "string", "Id do registro ligado."),
			opt("pipelineId", "string", "Só deste funil."),
		).pageable(func(a, it map[string]any) bool {
			if v := argStr(a, "assigneeMemberId"); v != "" && fmt.Sprint(it["assigneeMemberId"]) != v {
				return false
			}
			return textHas(it, argStr(a, "q"), "title", "entityName", "tag")
		},
			local("q", "string", "Parte do título, do registro ou da etiqueta."),
			local("assigneeMemberId", "string", "Só deste responsável (id da equipe)."),
		).preparing(flag01("done")),
		api("criar_tarefa", "Criar tarefa",
			"Cria uma tarefa ligada a um lead, pessoa, empresa, oportunidade ou funil, com prazo e responsável opcionais.",
			http.MethodPost, "/api/tasks",
			need("title", "string", "O que precisa ser feito."),
			taskEntity.required(),
			need("entityId", "string", "Id do registro ligado."),
			opt("dueAt", "date-time", "Prazo (ex.: 2026-12-01T15:00:00-03:00)."),
			opt("assignee", "string", "Nome do responsável (texto)."),
			opt("assigneeMemberId", "string", "Responsável como pessoa da equipe (listar_equipe)."),
			opt("tag", "string", "Etiqueta da tarefa (taskTags do funil)."),
			taskStatus,
		).withDefaults(map[string]any{"source": "manual", "status": "TODO"}),
		api("editar_tarefa", "Editar tarefa", "Muda só os campos enviados de uma tarefa. null limpa prazo ou responsável.",
			http.MethodPut, "/api/tasks/{id}",
			need("id", "string", "Id da tarefa."),
			opt("title", "string", "Título."),
			opt("dueAt", "date-time", "Prazo."),
			opt("assignee", "string", "Nome do responsável (texto)."),
			opt("assigneeMemberId", "string", "Responsável como pessoa da equipe."),
			opt("tag", "string", "Etiqueta."),
			taskStatus,
		),
		api("concluir_tarefa", "Concluir tarefa", "Marca uma tarefa como concluída (DONE).", http.MethodPut, "/api/tasks/{id}",
			need("id", "string", "Id da tarefa."),
		).withDefaults(map[string]any{"status": "DONE"}),
		api("excluir_tarefa", "Excluir tarefa", "Apaga uma tarefa (não tem volta).", http.MethodDelete, "/api/tasks/{id}",
			need("id", "string", "Id da tarefa."),
		).destructive(),
		func() mcpTool {
			t := api("conferir_requisitos", "Conferir requisitos de etapa",
				"Diz o que ainda trava um registro de entrar numa etapa (requisitos de saída e de entrada). Só consulta: não grava nada.",
				http.MethodPost, "/api/gate/check",
				taskEntity.required(),
				need("entityId", "string", "Id do registro."),
				need("toStageId", "string", "Etapa de destino."),
				opt("fromStageId", "string", "Etapa atual (se souber)."),
			)
			t.ReadOnly = true
			return t
		}(),

		// ---- funis ----
		api("listar_funis", "Listar funis",
			"Lista os funis com etapas (id, nome, tipo LEAD/OPEN/WON/LOST), requisitos, motivos de perda, campos e números de cada etapa.",
			http.MethodGet, "/api/pipelines"),
		api("ver_funil", "Ver um funil", "Abre um funil pelo id, com etapas, requisitos e configuração.", http.MethodGet, "/api/pipelines/{id}",
			need("id", "string", "Id do funil.")),
		api("criar_funil", "Criar funil", "Cria um funil com etapas e configuração.", http.MethodPost, "/api/pipelines",
			append([]arg{need("name", "string", "Nome do funil.")}, pipelineFields[1:]...)...),
		merge("editar_funil", "Editar funil",
			"Muda só os campos enviados de um funil. Listas (etapas, requisitos, motivos) são substituídas inteiras: parta do que ver_funil devolve.",
			"/api/pipelines/{id}", http.MethodPut, "/api/pipelines/{id}", withID("Id do funil.", pipelineFields...)...,
		).fixing(func(cur, a map[string]any) {
			cur["expectedUpdatedAt"] = cur["updatedAt"] // edição concorrente na tela vira 409, não sobrescreve
			delete(cur, "stats")
			delete(cur, "counts")
			delete(cur, "values")
		}),
		api("arquivar_funil", "Arquivar funil", "Arquiva um funil (oportunidades e tarefas ficam).", http.MethodDelete, "/api/pipelines/{id}",
			need("id", "string", "Id do funil."),
		).destructive(),

		// ---- tags ----
		api("listar_tags", "Listar tags", "Catálogo de tags com a categoria de cada uma, paginado.", http.MethodGet, "/api/tags").pageable(func(a, it map[string]any) bool {
			if v := argStr(a, "category"); v != "" && fmt.Sprint(it["category"]) != v {
				return false
			}
			return textHas(it, argStr(a, "q"), "name")
		}, local("q", "string", "Parte do nome."), local("category", "string", "Só desta categoria (id).")),
		api("criar_tag", "Criar tag", "Cria uma tag no catálogo.", http.MethodPost, "/api/tags",
			need("name", "string", "Nome da tag."), opt("category", "string", "Categoria (id, de listar_categorias_de_tag).")),
		api("mudar_categoria_da_tag", "Mudar a categoria de uma tag", "Troca a categoria de uma tag do catálogo (o nome da tag não muda).",
			http.MethodPut, "/api/tags/{id}",
			need("id", "string", "Id da tag."), need("category", "string", "Categoria (id, de listar_categorias_de_tag)."),
		),
		api("excluir_tag", "Excluir tag", "Tira uma tag do catálogo.", http.MethodDelete, "/api/tags/{id}",
			need("id", "string", "Id da tag.")).destructive(),
		api("listar_categorias_de_tag", "Listar categorias de tag", "Categorias do catálogo de tags, com cor e ícone.",
			http.MethodGet, "/api/tag-categories"),
		api("criar_categoria_de_tag", "Criar categoria de tag", "Cria uma categoria de tags.", http.MethodPost, "/api/tag-categories",
			opt("id", "string", "Id curto (opcional; sai do rótulo)."),
			need("label", "string", "Rótulo."),
			opt("color", "string", "Cor do texto (hex)."),
			opt("bgColor", "string", "Cor de fundo (hex)."),
			opt("borderColor", "string", "Cor da borda (hex)."),
			opt("icon", "string", "Ícone (nome)."),
			opt("radius", "string", "Arredondamento (ex.: 999px)."),
			opt("fontSize", "string", "Tamanho do texto (ex.: 12px)."),
		),
		merge("editar_categoria_de_tag", "Editar categoria de tag", "Muda só os campos enviados de uma categoria de tags.",
			"", http.MethodPut, "/api/tag-categories/{id}",
			need("id", "string", "Id da categoria."),
			opt("label", "string", "Rótulo."),
			opt("color", "string", "Cor do texto (hex)."),
			opt("bgColor", "string", "Cor de fundo (hex)."),
			opt("borderColor", "string", "Cor da borda (hex)."),
			opt("icon", "string", "Ícone (nome)."),
			opt("radius", "string", "Arredondamento (ex.: 999px)."),
			opt("fontSize", "string", "Tamanho do texto (ex.: 12px)."),
		).loader(func(c *mcpCtx, a map[string]any) (map[string]any, error) {
			return c.findIn("/api/tag-categories", nil, "", argStr(a, "id"), "Categoria")
		}),
		api("excluir_categoria_de_tag", "Excluir categoria de tag", "Apaga uma categoria de tags.", http.MethodDelete, "/api/tag-categories/{id}",
			need("id", "string", "Id da categoria.")).destructive(),

		// ---- equipe ----
		api("listar_equipe", "Listar equipe", "Pessoas da equipe (id, nome, e-mail, perfil, ativa): os ids servem de responsável em leads, oportunidades e tarefas.",
			http.MethodGet, "/api/team",
		).slimmed("scopesExtra", "scopesDenied", "scopes"),
	}
}

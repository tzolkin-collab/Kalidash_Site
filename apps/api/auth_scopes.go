package main

import (
	"kalidash-logs/internal/platform/identity"
	"net/http"
	"sort"
	"strings"
)

// Escopos: a unidade de permissão (docs/auth-study.md, "Escopos e tokens"). O servidor só pergunta
// "esta pessoa/token tem o escopo X?". Os perfis Admin/Gerente/Vendedor viraram PRESETS (conjuntos
// padrão de escopos) e cada pessoa pode ter escopos extras (scopesExtra) ou removidos (scopesDenied).
//
//	efetivos = (preset do perfil ∪ extras) − removidos        o Admin raiz (AUTH_ROOT_ADMIN) sempre tem todos
//
// Esta tabela é a ÚNICA fonte da verdade; o admin lê o catálogo em GET /api/access/catalog.
// Sem AUTH_API=1 nada disto age.

type scopeDef struct {
	ID    string `json:"id"`
	Group string `json:"group"`
	Label string `json:"label"`
	Desc  string `json:"description"`
	// HumanOnly: só pessoas têm (nunca um token de API). Quem administra acessos não pode ser automatizado.
	HumanOnly bool `json:"humanOnly,omitempty"`
	// Reserved: o escopo existe e pode ser concedido, mas a API ainda não tem rota que o exija (gancho).
	Reserved bool `json:"reserved,omitempty"`
	// Publishable: escopo de escrita que pode ir no HTML (connect.js). Um token com escopo publicável não
	// carrega nenhum outro (ver validateTokenScopes): leitura nunca fica exposta no snippet.
	Publishable bool `json:"publishable,omitempty"`
}

// scopeGroups mantém a ordem de exibição das áreas.
var scopeGroups = []string{"CRM", "Funis e tarefas", "Conteúdo", "Relatórios", "Automação", "Conexão de LPs", "Administração"}

var scopeCatalog = []scopeDef{
	{ID: "leads:read", Group: "CRM", Label: "Ver leads e oportunidades", Desc: "Lista e abre leads, oportunidades e notas."},
	{ID: "leads:write", Group: "CRM", Label: "Criar e editar leads", Desc: "Cria, edita, move de etapa e anota leads e oportunidades."},
	{ID: "leads:own", Group: "CRM", Label: "Só os leads dele", Desc: "Vê e edita apenas os leads em que é o responsável. Quem tem Ver/Criar e editar leads enxerga todos.", HumanOnly: true},
	{ID: "opportunities:own", Group: "CRM", Label: "Só as oportunidades dele", Desc: "Vê e edita apenas as oportunidades em que é o responsável (notas, mover de etapa e e-mail incluídos).", HumanOnly: true},
	{ID: "leads:origin", Group: "CRM", Label: "Trocar origem e fonte do lead", Desc: "Altera a origem e a fonte de um lead que já existe."},
	{ID: "people:read", Group: "CRM", Label: "Ver pessoas e empresas", Desc: "Lê contatos e empresas (CPF sempre mascarado)."},
	{ID: "people:write", Group: "CRM", Label: "Editar pessoas e empresas", Desc: "Cria, edita e remove contatos e empresas."},
	{ID: "people:document", Group: "CRM", Label: "Ver e alterar o CPF", Desc: "Revela o CPF inteiro e envia um CPF novo."},
	{ID: "history:read", Group: "CRM", Label: "Ver o histórico", Desc: "Lê o registro de quem mudou o quê."},
	{ID: "history:write", Group: "CRM", Label: "Gravar no histórico", Desc: "Registra mudanças feitas pelas telas."},
	{ID: "pipelines:read", Group: "Funis e tarefas", Label: "Ver funis", Desc: "Lê funis, etapas, fontes, tags e templates."},
	{ID: "pipelines:manage", Group: "Funis e tarefas", Label: "Gerenciar funis", Desc: "Cria e altera funis, fontes, tags e templates."},
	{ID: "tasks:read", Group: "Funis e tarefas", Label: "Ver tarefas", Desc: "Lê tarefas e confere os requisitos de uma etapa."},
	{ID: "tasks:write", Group: "Funis e tarefas", Label: "Criar e editar tarefas", Desc: "Cria, conclui e edita tarefas."},
	{ID: "blog:read", Group: "Conteúdo", Label: "Ver o blog (inclui rascunhos)", Desc: "Lê rascunhos e configurações. Artigos publicados são públicos."},
	{ID: "blog:write", Group: "Conteúdo", Label: "Escrever no blog", Desc: "Cria, edita, publica e envia imagens."},
	{ID: "emails:send", Group: "Conteúdo", Label: "Enviar e-mails", Desc: "Dispara e-mails pela conta de envio."},
	{ID: "automations:manage", Group: "Automação", Label: "Gerenciar automações", Desc: "Liga e desliga automações e edita os modelos de e-mail que elas enviam."},
	{ID: "mcp:use", Group: "Automação", Label: "Conectar agentes (MCP)", Desc: "Usa o servidor MCP (/api/mcp). Cada ferramenta ainda exige o escopo da área dela (ex.: Ver leads)."},
	{ID: "analytics:read", Group: "Relatórios", Label: "Ver Analytics", Desc: "Abre o Analytics e as métricas do site na Dashboard: visitas e origem do tráfego (Google Analytics), investimento, anúncios, Instagram, conversões e inscrições."},
	{ID: "forms:write", Group: "Conexão de LPs", Label: "Enviar formulários (connect.js)", Desc: "Cria leads vindos de um projeto conectado. Pode ir no HTML da página.", Publishable: true},
	{ID: "analytics:write", Group: "Conexão de LPs", Label: "Enviar eventos (analytics)", Desc: "Pageview e origem de um projeto conectado. Pode ir no HTML.", Publishable: true, Reserved: true},
	{ID: "ads:read", Group: "Conexão de LPs", Label: "Ler mídia paga", Desc: "Sincroniza custo e CPL das contas de anúncios. Nunca no HTML.", Reserved: true},
	{ID: "team:read", Group: "Administração", Label: "Ver a equipe", Desc: "Lê nomes, e-mails e perfis (alimenta os seletores de responsável)."},
	{ID: "team:manage", Group: "Administração", Label: "Gerenciar equipe e permissões", Desc: "Convida, muda perfil, escopos e desativa pessoas.", HumanOnly: true},
	{ID: "keys:manage", Group: "Administração", Label: "Gerenciar tokens de API", Desc: "Cria e revoga tokens (só com escopos que a própria pessoa tem).", HumanOnly: true},
}

var scopeIndex = func() map[string]scopeDef {
	m := map[string]scopeDef{}
	for _, s := range scopeCatalog {
		m[s.ID] = s
	}
	return m
}()

func validScope(id string) bool { _, ok := scopeIndex[id]; return ok }

func allScopeIDs() []string {
	out := make([]string, 0, len(scopeCatalog))
	for _, s := range scopeCatalog {
		out = append(out, s.ID)
	}
	return out
}

// Presets dos perfis. O Vendedor tem o que a tabela antiga (accAny) lhe dava, mas leads e oportunidades só os
// dele (own_scope.go); o Gerente soma o que era de Admin/Gerente e vê tudo; o Admin tem tudo.
// WP3b (D4): o Vendedor deixou de ter leads:read/leads:write e passou a ter os escopos "own" (só o que é dele).
var sellerScopes = []string{
	"leads:own", "opportunities:own", "people:read", "people:write", "history:read", "history:write",
	"pipelines:read", "tasks:read", "tasks:write", "emails:send", "team:read",
}

var managerScopes = append(append([]string{}, sellerScopes...),
	"leads:read", "leads:write", "leads:origin", "people:document", "pipelines:manage", "blog:read", "blog:write", "automations:manage", "mcp:use", "keys:manage", "analytics:read",
	"forms:write", "analytics:write", "ads:read")

func presetScopes(role string) []string {
	switch role {
	case roleAdmin:
		return allScopeIDs()
	case roleManager:
		return managerScopes
	case roleSeller:
		return sellerScopes
	}
	return nil
}

// normScopes remove repetidos e desconhecidos, ordena e devolve nunca-nil.
func normScopes(in []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, s := range in {
		s = strings.TrimSpace(s)
		if validScope(s) && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return out
}

// unknownScopes devolve os ids que não existem no catálogo (para responder 422 em vez de ignorar).
func unknownScopes(in []string) []string {
	var bad []string
	for _, s := range in {
		if !validScope(strings.TrimSpace(s)) {
			bad = append(bad, s)
		}
	}
	return bad
}

// effectiveScopes = (preset ∪ extras) − removidos. A conta raiz ignora os removidos.
func effectiveScopes(role string, extra, denied []string, isRoot bool) []string {
	if isRoot {
		return allScopeIDs()
	}
	set := map[string]bool{}
	for _, s := range presetScopes(role) {
		set[s] = true
	}
	for _, s := range extra {
		set[s] = true
	}
	for _, s := range denied {
		delete(set, s)
	}
	out := make([]string, 0, len(set))
	for s := range set {
		if validScope(s) {
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return out
}

// computeScopes preenche os escopos efetivos do membro (chamado ao ler do armazenamento).
func computeScopes(m *Member) {
	m.Extra, m.Denied = normScopes(m.Extra), normScopes(m.Denied)
	m.Scopes = effectiveScopes(m.Role, m.Extra, m.Denied, m.Root)
}

func hasScope(have []string, want string) bool { return identity.HasScope(have, want) }

// ---- escopo exigido por rota ----

// routeScope diz o que a rota exige. public=true: sem login, de propósito (cada exceção tem o motivo).
// scope=="" sem public: basta estar logado como pessoa (token nunca passa por aqui: ver tokenAllowed).
// É a ÚNICA tabela de quem pode o quê por rota. Regras finas por conteúdo (CPF novo, origem do lead)
// ficam nos handlers: requireScopeFor.
func routeScope(r *http.Request) (scope string, public bool) {
	p, m := r.URL.Path, r.Method
	read := m == http.MethodGet || m == http.MethodHead
	pick := func(readScope, writeScope string) string {
		if read {
			return readScope
		}
		return writeScope
	}
	switch {
	case !strings.HasPrefix(p, "/api/"):
		// /auth/* tem login/callback/logout/me, que se autenticam por conta própria. O resto nem existe (404).
		return "", true
	case read && p == "/api/healthz":
		// Sonda de saúde do EasyPanel / proxy: responde só ok/status do banco.
		return "", true
	case p == "/api/public/leads":
		// Captura de lead pelos formulários das LPs. Tem origem permitida, limite por IP e honeypot próprios.
		return "", true
	case p == "/api/public/track":
		// Sessões do site (site_sessions.go): o site manda páginas vistas, CTAs e etapas de formulário, sem o que a
		// pessoa digitou. Só grava na própria sessão, com origem permitida, limite por IP e corpo de 16 KB.
		return "", true
	case read && strings.HasPrefix(p, "/api/public/links/"):
		// Link curto /l/<código>: o site pergunta o destino servidor a servidor. Só devolve caminho do site e UTMs
		// (campaign_links.go). A gestão dos links fica em /api/blog/links (blog:read / blog:write).
		return "", true
	case strings.HasPrefix(p, "/api/connect/"):
		// Entrada do connect.js e da API direta. A autenticação é o token (Authorization: Bearer) com forms:write,
		// conferida no handler junto com a origem do projeto, o limite de taxa e o honeypot (connect_ingest.go).
		// Não pode passar pelo CORS do admin: a página do cliente está em outro domínio.
		return "", true
	case strings.HasPrefix(p, "/api/webhooks/in/"):
		// Webhook de entrada (webhooks_in.go): chamado servidor a servidor (Simpla, Asaas...). A credencial é o token
		// secreto no endereço (e, se ligado, a assinatura HMAC), com limite por webhook e corpo de até 256 KB.
		return "", true
	case strings.HasPrefix(p, "/api/webhooks/"):
		// Cadastro dos webhooks de saída e de entrada, envios e reenvio: quem gerencia automações (Admin/Gerente).
		return "automations:manage", false
	case read && p == "/api/automations/status":
		// Catálogo e flags das automações (funnel_automations.go): quem vê os funis pode consultar o status do motor.
		return "pipelines:read", false
	case strings.HasPrefix(p, "/api/automations/"):
		// Histórico de execuções (/runs), reenvio e simulação (dry-run) expõem leads/oportunidades de toda a base: Admin/Gerente.
		return "automations:manage", false
	case strings.HasPrefix(p, "/api/notifications"):
		// Notificações internas (notifications.go): qualquer pessoa logada lê e marca as próprias notificações.
		return "", false
	case strings.HasPrefix(p, "/api/analytics/"):
		// Analytics inteiro (conversões, investimento, anúncios, Instagram, inscrições) e as métricas do site
		// (/api/site-metrics) pedem o mesmo escopo. Antes era leads:read, e o Vendedor passava pelo leads:own.
		return "analytics:read", false
	case strings.HasPrefix(p, "/api/projects"):
		return "keys:manage", false // projetos conectados e formulários rastreados: Admin/Gerente
	case read && (p == "/api/blog/article" || p == "/api/blog/settings" || p == "/api/blog/categories" || p == "/api/blog/texts"):
		// O site (Next) lê o artigo publicado por slug, as categorias, os textos da galeria e os textos e blocos do
		// blog (internal/blog/texts.go) sem login.
		return "", true
	case p == "/api/public/newsletter/unsubscribe":
		// Descadastro público da newsletter via token do inscrito (LGPD, internal/newsletter/subscribers.go).
		return "", true
	case read && p == "/api/public/newsletter/ctas":
		// Textos e liga/desliga dos CTAs de inscrição: o site lê sem login (internal/newsletter/ctas.go).
		return "", true
	case p == "/api/public/materials" || strings.HasPrefix(p, "/api/public/materials/"):
		// Materiais publicados (o site lê sem login: a galeria de /materiais e cada material por slug) e a
		// conferência do código, com limite por IP (materials.go). Sem o caminho exato, a galeria cairia no
		// "nega por padrão" do fim desta função e o visitante anônimo levaria 401.
		return "", true
	case read && strings.HasPrefix(p, "/api/public/forms/"):
		// Perguntas e textos dos formulários do site: o site lê sem login (internal/siteforms).
		return "", true
	case strings.HasPrefix(p, "/api/forms"):
		return pick("blog:read", "blog:write"), false // Formulários do site: conteúdo do site, como o blog
	case strings.HasPrefix(p, "/api/materials"):
		return pick("blog:read", "blog:write"), false // Materiais: mesmos escopos do blog (conteúdo do site)
	case read && p == "/api/blog/articles" && r.URL.Query().Get("published") == "true":
		// Lista do site: só publicados. Sem ?published=true entram rascunhos e exige login.
		return "", true
	case strings.HasPrefix(p, "/api/team"):
		return pick("team:read", "team:manage"), false // a lista alimenta os seletores de responsável de qualquer tela
	case strings.HasPrefix(p, "/api/tokens"):
		return "keys:manage", false
	case p == "/api/oauth/consent":
		return "", false // consentimento do OAuth do MCP: só a pessoa logada (token nunca), mcp_oauth.go
	case p == "/api/site-metrics":
		return "analytics:read", false // relatórios do GA4 (site_metrics.go)
	case p == "/api/mcp" || strings.HasPrefix(p, "/api/mcp/"):
		return "mcp:use", false // servidor MCP, info e conexões; cada ferramenta confere o escopo da própria rota (mcp.go)
	case p == "/api/access/catalog":
		return "", false // catálogo de escopos e presets: qualquer pessoa logada (a tela de permissões lê)
	case strings.HasPrefix(p, "/api/blog/"):
		return pick("blog:read", "blog:write"), false
	case strings.HasPrefix(p, "/api/pipelines"):
		return pick("pipelines:read", "pipelines:manage"), false
	case strings.HasPrefix(p, "/api/tasks"):
		return pick("tasks:read", "tasks:write"), false
	case strings.HasPrefix(p, "/api/tags"), strings.HasPrefix(p, "/api/tag-categories"):
		return pick("leads:read", "leads:write"), false // catálogo de categorias das tags (tags.go): quem lê e edita leads
	case p == "/api/gate/check":
		return "tasks:read", false // confere requisitos de etapa; consulta pura desde o WP4-1 (não grava tarefa)
	case strings.HasPrefix(p, "/api/crm/people/") && strings.HasSuffix(p, "/document"):
		return "people:document", false // revealCpf
	case strings.HasPrefix(p, "/api/crm/people"), strings.HasPrefix(p, "/api/crm/companies"):
		return pick("people:read", "people:write"), false
	case p == "/api/crm/history":
		return pick("history:read", "history:write"), false
	case strings.HasPrefix(p, "/api/crm/leads"), strings.HasPrefix(p, "/api/leads"):
		return pick("leads:read", "leads:write"), false
	case p == "/api/emails/send" || p == "/api/emails/test":
		return "emails:send", false
	case p == "/api/email/newsletter/ctas":
		// CTAs de inscrição do site: conteúdo do site, como o blog (ler = blog:read, gravar = blog:write).
		return pick("blog:read", "blog:write"), false
	case p == "/api/email/newsletter/subscribers":
		// Lista da newsletter (internal/newsletter): nome, e-mail e WhatsApp de cada inscrito. Quem vê todos os leads,
		// como era quando a inscrição virava lead (o Vendedor, só com os dele, não vê a lista inteira).
		return "leads:read", false
	case strings.HasPrefix(p, "/api/hubspot/"):
		// Integração com o HubSpot (hubspot.go): ver o status como quem vê as automações; sincronizar: Admin/Gerente.
		return pick("emails:send", "automations:manage"), false
	case strings.HasPrefix(p, "/api/email/jobs"):
		// Fila de e-mails enviados/pendentes expõe destinatários e assuntos de toda a base: apenas Admin/Gerente.
		return "automations:manage", false
	case strings.HasPrefix(p, "/api/email/"):
		// Modelos e fluxos prontos (email_automations.go). Ler: quem envia e-mails; ligar fluxo e editar modelo: Admin/Gerente (D35).
		return pick("emails:send", "automations:manage"), false
	}
	// Rota sem escopo mapeado: pessoas logadas passam (como antes); token nunca (nega por padrão).
	return "", false
}

// publishableScope diz se o escopo pode ir no HTML.
func publishableScope(id string) bool { return scopeIndex[id].Publishable }

// tokenAllowed: um token só alcança rotas com escopo mapeado e que não sejam de administração de acesso.
func tokenAllowed(scope string) bool {
	if scope == "" {
		return false
	}
	d, ok := scopeIndex[scope]
	return ok && !d.HumanOnly
}

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// Servidor MCP (Model Context Protocol) do Kalidash: agentes (Claude, Cursor, n8n…) leem e agem no CRM.
//
// Transporte "Streamable HTTP" sem stream: cada POST /api/mcp leva UMA mensagem JSON-RPC 2.0 e recebe a resposta em
// application/json (notificações recebem 202 sem corpo). GET devolve 405, como a especificação permite a servidores
// que não abrem SSE. A autenticação é a de sempre (withAuth): "Authorization: Bearer kld_live_…" com o escopo mcp:use.
//
// Cada ferramenta vira uma chamada interna à rota que já existe (mcpMux), com a mesma pessoa/token no contexto. Assim
// valem as mesmas regras da tela: escopo por rota, leads:own/opportunities:own, histórico com o nome do token.
// Uma ferramenta só aparece em tools/list se o token tem o escopo da rota dela.
//
// GET /api/mcp/info alimenta a aba MCP de Configurações: endereço, ferramentas com o escopo de cada uma e as últimas
// chamadas (em memória, some ao reiniciar a API).

const (
	mcpProtocolLatest = "2025-06-18"
	mcpServerVersion  = "0.3.0"
	mcpMaxBody        = 18 << 20 // cabe um upload de até 12 MB em base64
	mcpMaxResult      = 60 << 10 // texto devolvido ao agente; o resto é cortado com aviso
)

var mcpProtocols = map[string]bool{"2025-06-18": true, "2025-03-26": true, "2024-11-05": true}

// mcpMux é o mux das rotas /api (sem o withAuth): as ferramentas o chamam por dentro.
var mcpMux http.Handler

func registerMCPRoutes(mux *http.ServeMux) {
	mcpMux = mux
	mux.HandleFunc("/api/mcp", handleMCP)
	mux.HandleFunc("/api/mcp/info", handleMCPInfo)
}

// ---- ferramentas ----

// mcpTool é uma ferramenta do agente. Method e Path são a rota principal (dão o escopo, o mesmo da tela); run faz o
// trabalho chamando as rotas por dentro (mcp_kit.go). As listas de ferramentas ficam em mcp_tools_*.go.
type mcpTool struct {
	Name        string
	Title       string
	Description string
	Method      string
	Path        string
	Args        []arg
	ReadOnly    bool
	Destructive bool // apaga, arquiva ou desfaz algo: o cliente pede confirmação antes
	OpenWorld   bool // sai do Kalidash: e-mail para fora, publicação no site
	// Scope: só para rota que é pública na leitura (o site lê sem login). O agente precisa deste escopo mesmo assim.
	Scope string

	run func(c *mcpCtx, a map[string]any) (any, error)

	// opções dos construtores (mcp_kit.go)
	defaults map[string]any
	query    url.Values // query fixa da rota (ex.: ?counts=1)
	prep     func(a map[string]any) error
	slim     []string
	isPaged  bool
	filter   func(a, item map[string]any) bool
	shape    func(a map[string]any, v any) (any, error)
	load     func(c *mcpCtx, a map[string]any) (map[string]any, error)
	fix      func(cur, a map[string]any)
	hist     *mcpHist
}

func prop(typ, desc string) map[string]any { return map[string]any{"type": typ, "description": desc} }

func objSchema(props map[string]any, required ...string) map[string]any {
	s := map[string]any{"type": "object", "properties": props, "additionalProperties": false}
	if len(required) > 0 {
		s["required"] = required
	}
	return s
}

func argStr(a map[string]any, k string) string {
	switch v := a[k].(type) {
	case string:
		return strings.TrimSpace(v)
	case float64:
		return fmt.Sprintf("%g", v)
	case bool:
		if v {
			return "true"
		}
		return "false"
	}
	return ""
}

func setIf(q url.Values, k, v string) {
	if v != "" {
		q.Set(k, v)
	}
}

var mcpTools = func() []mcpTool {
	var all []mcpTool
	for _, group := range [][]mcpTool{mcpCRMTools(), mcpWorkTools(), mcpContentTools(), mcpEmailTools(), mcpAutomationTools(), mcpAnalyticsTools()} {
		all = append(all, group...)
	}
	return all
}()

var mcpToolIndex = func() map[string]*mcpTool {
	m := map[string]*mcpTool{}
	for i := range mcpTools {
		m[mcpTools[i].Name] = &mcpTools[i]
	}
	return m
}()

// mcpToolRoute: a rota principal da ferramenta e o escopo que ela exige (o mesmo da tela). Rota pública na leitura
// usa o escopo declarado na ferramenta.
func mcpToolRoute(t *mcpTool) (scope, path string) {
	path = pathParam.ReplaceAllString(t.Path, "x")
	s, public := routeScope(httptest.NewRequest(t.Method, path, nil))
	if s == "" && public {
		s = t.Scope
	}
	return s, path
}

func mcpToolScope(t *mcpTool) string { s, _ := mcpToolRoute(t); return s }

func mcpToolAllowed(m Member, t *mcpTool) bool {
	if !authEnabled() {
		return false
	}
	s, path := mcpToolRoute(t)
	return s != "" && scopeSatisfied(m.Scopes, s, path)
}

// mcpInstructions: o mapa que o agente lê no initialize.
const mcpInstructions = "Kalidash é o CRM, motor de automações e CMS do site da Kalidash.\n" +
	"Áreas: CRM (leads, oportunidades, pessoas, empresas, tarefas, funis, tags, equipe), Conteúdo (blog, materiais ricos, formulários, links de campanha, criativos), " +
	"Automações & E-mail (regras de funil v2, dry-run, webhooks de saída, modelos, fila, newsletter, HubSpot) e Analytics (GA4, Clarity, Meta Ads, Instagram).\n" +
	"Guias disponíveis como MCP Resources (leia antes de criar conteúdo ou regras): " +
	"kalidash://guias/design-editorial (padrão visual de artigos/materiais, peças HTML e fluxo LeadShark), " +
	"kalidash://guias/automacoes-e-webhooks (como montar e simular regras de funil e webhooks wh:<id>) e " +
	"kalidash://guias/operacao-crm (boas práticas de CRM e Analytics).\n" +
	"Convenções: consulte com buscar_*, listar_* e ver_* (listas paginadas devolvem total, items e nextOffset); " +
	"editar_* muda só os campos enviados (mas listas inteiras em editar_funil/editar_formulario substituem o array — leia antes com ver_*). " +
	"Antes de salvar uma automação de funil, teste sempre com simular_automacao (dry-run). " +
	"Ids de etapa, funil e responsável vêm de listar_funis e listar_equipe.\n" +
	"Segurança: tudo o que grava fica no histórico com o nome deste agente e respeita as mesmas regras da tela " +
	"(escopos, registros próprios, requisitos de etapa e motivo de perda). " +
	"Ações externas ou irreversíveis (enviar e-mail/newsletter, testar webhook, publicar no site, excluir) exigem confirmação explícita antes. " +
	"Datas em ISO 8601 com fuso de Brasília (-03:00); períodos de relatório em AAAA-MM-DD."

// ---- JSON-RPC ----

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func writeRPC(w http.ResponseWriter, id json.RawMessage, result any, rerr *rpcError) {
	if len(id) == 0 {
		id = json.RawMessage("null")
	}
	resp := map[string]any{"jsonrpc": "2.0", "id": id}
	if rerr != nil {
		resp["error"] = rerr
	} else {
		resp["result"] = result
	}
	writeJSON(w, http.StatusOK, resp)
}

func handleMCP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "use POST com uma mensagem JSON-RPC (o servidor não abre SSE)"})
		return
	}
	m, ok := principalOf(r)
	if !ok || !authEnabled() {
		mcpUnauthorized(w, r, "", "o MCP exige login ligado e um token de API")
		return
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, mcpMaxBody))
	if err != nil {
		writeRPC(w, nil, nil, &rpcError{-32700, "corpo grande demais ou ilegível"})
		return
	}
	if t := bytes.TrimSpace(raw); len(t) > 0 && t[0] == '[' {
		writeRPC(w, nil, nil, &rpcError{-32600, "envie uma mensagem por requisição (lotes não são aceitos)"})
		return
	}
	var req rpcRequest
	if err := json.Unmarshal(raw, &req); err != nil || req.JSONRPC != "2.0" || req.Method == "" {
		writeRPC(w, nil, nil, &rpcError{-32600, "mensagem JSON-RPC 2.0 inválida"})
		return
	}
	// Notificação (sem id) ou resposta do cliente: só confirma.
	if len(req.ID) == 0 || string(req.ID) == "null" {
		w.WriteHeader(http.StatusAccepted)
		return
	}

	switch req.Method {
	case "initialize":
		var p struct {
			ProtocolVersion string `json:"protocolVersion"`
			ClientInfo      struct {
				Name    string `json:"name"`
				Title   string `json:"title"`
				Version string `json:"version"`
			} `json:"clientInfo"`
		}
		_ = json.Unmarshal(req.Params, &p)
		rememberClientInfo(m, firstNonEmpty(p.ClientInfo.Title, p.ClientInfo.Name), p.ClientInfo.Version)
		version := mcpProtocolLatest
		if mcpProtocols[p.ProtocolVersion] {
			version = p.ProtocolVersion
		}
		writeRPC(w, req.ID, map[string]any{
			"protocolVersion": version,
			"capabilities": map[string]any{
				"tools":     map[string]any{"listChanged": false},
				"resources": map[string]any{"subscribe": false, "listChanged": false},
				"prompts":   map[string]any{"listChanged": false},
			},
			"serverInfo":   map[string]any{"name": "kalidash", "title": "Kalidash CRM", "version": mcpServerVersion},
			"instructions": mcpInstructions,
		}, nil)
	case "ping":
		writeRPC(w, req.ID, map[string]any{}, nil)
	case "resources/list":
		writeRPC(w, req.ID, handleMCPResourcesList(m), nil)
	case "resources/read":
		res, rerr := handleMCPResourcesRead(m, req.Params)
		writeRPC(w, req.ID, res, rerr)
	case "prompts/list":
		writeRPC(w, req.ID, handleMCPPromptsList(m), nil)
	case "prompts/get":
		res, rerr := handleMCPPromptsGet(m, req.Params)
		writeRPC(w, req.ID, res, rerr)
	case "tools/list":
		tools := []map[string]any{}
		for i := range mcpTools {
			t := &mcpTools[i]
			if !mcpToolAllowed(m, t) {
				continue
			}
			ann := map[string]any{"title": t.Title, "readOnlyHint": t.ReadOnly, "openWorldHint": t.OpenWorld}
			if !t.ReadOnly {
				ann["destructiveHint"] = t.Destructive
			}
			tools = append(tools, map[string]any{
				"name": t.Name, "title": t.Title, "description": t.Description, "inputSchema": t.schema(), "annotations": ann,
			})
		}
		writeRPC(w, req.ID, map[string]any{"tools": tools}, nil)
	case "tools/call":
		var p struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &p); err != nil || p.Name == "" {
			writeRPC(w, req.ID, nil, &rpcError{-32602, "params.name é obrigatório"})
			return
		}
		t := mcpToolIndex[p.Name]
		if t == nil {
			writeRPC(w, req.ID, nil, &rpcError{-32602, "ferramenta desconhecida: " + p.Name})
			return
		}
		if p.Arguments == nil {
			p.Arguments = map[string]any{}
		}
		start := time.Now()
		text, isErr := runMCPTool(r, m, t, p.Arguments)
		mcpRecord(mcpCallerOf(r, m), t.Name, !isErr, time.Since(start))
		writeRPC(w, req.ID, map[string]any{"content": []map[string]any{{"type": "text", "text": text}}, "isError": isErr}, nil)
	default:
		writeRPC(w, req.ID, nil, &rpcError{-32601, "método não suportado: " + req.Method})
	}
}

// runMCPTool roda a ferramenta (que chama as rotas por dentro, com a mesma pessoa/token). Erros de negócio voltam
// como isError=true (o agente lê e corrige), não como erro JSON-RPC.
func runMCPTool(r *http.Request, m Member, t *mcpTool, args map[string]any) (string, bool) {
	if !mcpToolAllowed(m, t) {
		return "Este acesso não tem o escopo " + mcpToolScope(t) + ", que esta ferramenta exige.", true
	}
	if err := checkArgs(t, args); err != nil {
		return err.Error(), true
	}
	if t.prep != nil {
		if err := t.prep(args); err != nil {
			return err.Error(), true
		}
	}
	v, err := t.run(&mcpCtx{r: r, m: m, t: t}, args)
	if err != nil {
		return err.Error(), true
	}
	out := strings.TrimSpace(renderResult(v))
	if len(out) > mcpMaxResult {
		cut := mcpMaxResult
		for cut > 0 && !utf8.RuneStart(out[cut]) {
			cut--
		}
		out = out[:cut] + "\n… (resultado cortado: use filtros, limit menor ou offset)"
	}
	if out == "" {
		out = "ok"
	}
	return out, false
}

// ---- quem chama ----

// mcpCaller: o provedor e a pessoa por trás de uma chamada, para a aba MCP mostrar nome e logo.
// Kind: oauth (agente conectado por OAuth), token (token de API) ou session (pessoa logada no admin).
type mcpCaller struct {
	Kind     string `json:"kind"`
	Provider string `json:"provider"`
	Version  string `json:"version,omitempty"`
	LogoURI  string `json:"logoUri,omitempty"`
	Domain   string `json:"domain,omitempty"`
	Person   string `json:"person"`
}

type callerKey struct{}

func withMCPCaller(ctx context.Context, c mcpCaller) context.Context {
	return context.WithValue(ctx, callerKey{}, c)
}

type clientInfo struct{ Name, Version string }

var (
	clientInfoMu sync.Mutex
	clientInfos  = map[string]clientInfo{} // principal → o clientInfo do último initialize
)

func rememberClientInfo(m Member, name, version string) {
	if name == "" {
		return
	}
	clientInfoMu.Lock()
	defer clientInfoMu.Unlock()
	if len(clientInfos) > 500 {
		clientInfos = map[string]clientInfo{}
	}
	clientInfos[m.ID] = clientInfo{clip(name, 80), clip(version, 40)}
}

func mcpCallerOf(r *http.Request, m Member) mcpCaller {
	clientInfoMu.Lock()
	info := clientInfos[m.ID]
	clientInfoMu.Unlock()
	if c, ok := r.Context().Value(callerKey{}).(mcpCaller); ok {
		c.Version = info.Version
		return c
	}
	c := mcpCaller{Kind: "session", Provider: info.Name, Version: info.Version, Person: firstNonEmpty(m.Name, m.Email)}
	if isTokenPrincipal(m) {
		c.Kind = "token"
		c.Person = strings.TrimPrefix(m.Name, tokenAuthLabel)
	}
	if c.Provider == "" {
		c.Provider = map[string]string{"token": "Token de API", "session": "Admin (sessão)"}[c.Kind]
	} else {
		c.Domain = providerDomain(c.Provider, "", nil)
	}
	return c
}

// ---- últimas chamadas (memória) ----

type mcpCall struct {
	At time.Time `json:"at"`
	mcpCaller
	Tool string `json:"tool"`
	OK   bool   `json:"ok"`
	MS   int64  `json:"ms"`
}

var (
	mcpCallsMu sync.Mutex
	mcpCalls   []mcpCall
)

func mcpRecord(c mcpCaller, tool string, ok bool, d time.Duration) {
	mcpCallsMu.Lock()
	defer mcpCallsMu.Unlock()
	mcpCalls = append([]mcpCall{{At: time.Now(), mcpCaller: c, Tool: tool, OK: ok, MS: d.Milliseconds()}}, mcpCalls...)
	if len(mcpCalls) > 50 {
		mcpCalls = mcpCalls[:50]
	}
}

// GET /api/mcp/info: o que a aba MCP do admin mostra.
func handleMCPInfo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
		return
	}
	type toolInfo struct {
		Name        string `json:"name"`
		Title       string `json:"title"`
		Description string `json:"description"`
		Scope       string `json:"scope"`
		ReadOnly    bool   `json:"readOnly"`
		Destructive bool   `json:"destructive,omitempty"`
		OpenWorld   bool   `json:"openWorld,omitempty"`
	}
	tools := make([]toolInfo, 0, len(mcpTools))
	for i := range mcpTools {
		t := &mcpTools[i]
		tools = append(tools, toolInfo{t.Name, t.Title, t.Description, mcpToolScope(t), t.ReadOnly, t.Destructive, t.OpenWorld})
	}
	type guideInfo struct {
		URI         string `json:"uri,omitempty"`
		Name        string `json:"name"`
		Title       string `json:"title"`
		Description string `json:"description"`
		Scope       string `json:"scope"`
	}
	resources := make([]guideInfo, 0, len(mcpResources))
	for i := range mcpResources {
		r := &mcpResources[i]
		resources = append(resources, guideInfo{URI: r.URI, Name: r.Name, Title: r.Title, Description: r.Description, Scope: r.Scope})
	}
	prompts := make([]guideInfo, 0, len(mcpPrompts))
	for i := range mcpPrompts {
		p := &mcpPrompts[i]
		prompts = append(prompts, guideInfo{Name: p.Name, Title: p.Title, Description: p.Description, Scope: p.Scope})
	}
	mcpCallsMu.Lock()
	calls := append([]mcpCall{}, mcpCalls...)
	mcpCallsMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"enabled": authEnabled(),
		"path":    "/api/mcp",
		// url: o endereço que o agente usa. É o mesmo de onde saem o resource, o issuer e o iss do OAuth; montado no
		// admin a partir de VITE_API_URL, ele divergia quando PUBLIC_API_URL aponta para outro host.
		"url":             mcpResourceURL(r),
		"protocolVersion": mcpProtocolLatest,
		"serverVersion":   mcpServerVersion,
		"tools":           tools,
		"resources":       resources,
		"prompts":         prompts,
		"calls":           calls,
	})
}

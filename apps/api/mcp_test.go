package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// mcpPost manda uma mensagem JSON-RPC ao handler com a pessoa/token no contexto.
func mcpPost(t *testing.T, m *Member, body string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/api/mcp", strings.NewReader(body))
	if m != nil {
		r = r.WithContext(withPrincipal(r.Context(), *m))
	}
	w := httptest.NewRecorder()
	handleMCP(w, r)
	return w
}

func mcpResult(t *testing.T, w *httptest.ResponseRecorder) (map[string]any, map[string]any) {
	t.Helper()
	var resp map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("resposta não é JSON: %q", w.Body.String())
	}
	res, _ := resp["result"].(map[string]any)
	rerr, _ := resp["error"].(map[string]any)
	return res, rerr
}

func TestMCPInitializeENotificacao(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	m := &Member{ID: "token:1", Name: "API: Agente", Scopes: []string{"mcp:use"}}

	res, rerr := mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"x","version":"1"}}}`))
	if rerr != nil || res["protocolVersion"] != "2025-03-26" {
		t.Fatalf("initialize devia ecoar a versão suportada: %v %v", res, rerr)
	}
	if caps, _ := res["capabilities"].(map[string]any); caps["tools"] == nil || caps["resources"] == nil || caps["prompts"] == nil {
		t.Errorf("initialize devia anunciar tools, resources e prompts: %v", caps)
	}
	res, _ = mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":2,"method":"initialize","params":{"protocolVersion":"1999-01-01"}}`))
	if res["protocolVersion"] != mcpProtocolLatest {
		t.Errorf("versão desconhecida devia cair na mais nova: %v", res["protocolVersion"])
	}

	if w := mcpPost(t, m, `{"jsonrpc":"2.0","method":"notifications/initialized"}`); w.Code != http.StatusAccepted || w.Body.Len() != 0 {
		t.Errorf("notificação devia receber 202 sem corpo, veio %d %q", w.Code, w.Body.String())
	}
	if _, rerr := mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":3,"method":"metodo/desconhecido"}`)); rerr == nil || rerr["code"].(float64) != -32601 {
		t.Errorf("método não suportado devia dar -32601: %v", rerr)
	}
	if _, rerr := mcpResult(t, mcpPost(t, m, `[{"jsonrpc":"2.0","id":4,"method":"ping"}]`)); rerr == nil {
		t.Error("lote devia ser recusado")
	}
	if _, rerr := mcpResult(t, mcpPost(t, m, `{"id":5,"method":"ping"}`)); rerr == nil {
		t.Error("sem jsonrpc 2.0 devia ser recusado")
	}
}

func TestMCPSemLoginOuComGET(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	if w := mcpPost(t, nil, `{"jsonrpc":"2.0","id":1,"method":"ping"}`); w.Code != http.StatusUnauthorized {
		t.Errorf("sem principal devia dar 401, deu %d", w.Code)
	}
	t.Setenv("AUTH_API", "0")
	m := &Member{ID: "x", Scopes: allScopeIDs()}
	if w := mcpPost(t, m, `{"jsonrpc":"2.0","id":1,"method":"ping"}`); w.Code != http.StatusUnauthorized {
		t.Errorf("com o login desligado o MCP fica fechado, deu %d", w.Code)
	}
	w := httptest.NewRecorder()
	handleMCP(w, httptest.NewRequest(http.MethodGet, "/api/mcp", nil))
	if w.Code != http.StatusMethodNotAllowed || w.Header().Get("Allow") != http.MethodPost {
		t.Errorf("GET devia dar 405 com Allow: POST, deu %d", w.Code)
	}
}

func TestMCPListaSoFerramentasDoEscopo(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	names := func(scopes ...string) map[string]bool {
		m := &Member{ID: "token:1", Scopes: append([]string{"mcp:use"}, scopes...)}
		res, rerr := mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		if rerr != nil {
			t.Fatalf("tools/list: %v", rerr)
		}
		out := map[string]bool{}
		for _, x := range res["tools"].([]any) {
			tool := x.(map[string]any)
			if tool["inputSchema"] == nil {
				t.Errorf("%v sem inputSchema", tool["name"])
			}
			out[tool["name"].(string)] = true
		}
		return out
	}
	if got := names(); len(got) != 0 {
		t.Errorf("só mcp:use não devia abrir ferramenta nenhuma: %v", got)
	}
	got := names("tasks:read")
	if !got["listar_tarefas"] || got["criar_tarefa"] || got["buscar_leads"] {
		t.Errorf("tasks:read devia abrir só listar_tarefas: %v", got)
	}
	got = names("leads:read", "leads:write")
	if !got["buscar_leads"] || !got["ver_lead"] || !got["anotar_oportunidade"] || got["listar_artigos"] {
		t.Errorf("leads:* devia abrir as de lead e oportunidade: %v", got)
	}
	if len(names(allScopeIDs()...)) != len(mcpTools) {
		t.Error("com todos os escopos todas as ferramentas aparecem")
	}
	for i := range mcpTools {
		if mcpToolScope(&mcpTools[i]) == "" {
			t.Errorf("%s caiu numa rota sem escopo (token nunca alcançaria)", mcpTools[i].Name)
		}
	}
}

func TestMCPChamadaPassaPelaRotaComOMesmoPrincipal(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	var gotBody map[string]any
	var gotActor string
	fake := http.NewServeMux()
	fake.HandleFunc("/api/tasks", func(w http.ResponseWriter, r *http.Request) {
		if p, ok := principalOf(r); ok {
			gotActor = p.Name
		}
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &gotBody)
		if r.Method == http.MethodPost {
			writeJSON(w, http.StatusCreated, map[string]string{"id": "task_1"})
			return
		}
		writeJSON(w, http.StatusOK, []string{})
	})
	old := mcpMux
	mcpMux = fake
	t.Cleanup(func() { mcpMux = old })

	m := &Member{ID: "token:1", Name: "API: Agente", Scopes: []string{"mcp:use", "tasks:read", "tasks:write"}}
	res, rerr := mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"criar_tarefa","arguments":{"title":"Ligar","entity":"lead","entityId":"lead_1","dueAt":"2026-12-01T15:00:00-03:00"}}}`))
	if rerr != nil || res["isError"] != false {
		t.Fatalf("criar_tarefa devia funcionar: %v %v", res, rerr)
	}
	if gotActor != "API: Agente" || gotBody["title"] != "Ligar" || gotBody["entityId"] != "lead_1" || gotBody["dueAt"] == nil {
		t.Errorf("a rota devia receber o corpo e o token: actor=%q body=%v", gotActor, gotBody)
	}
	if text := res["content"].([]any)[0].(map[string]any)["text"].(string); !strings.Contains(text, "task_1") {
		t.Errorf("o agente devia ler a resposta da rota: %q", text)
	}

	// argumento faltando e prazo inválido: isError, sem chamar a rota
	gotBody = nil
	res, _ = mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"criar_tarefa","arguments":{"title":"Ligar"}}}`))
	if res["isError"] != true || gotBody != nil {
		t.Errorf("sem entity devia voltar isError sem chamar a rota: %v", res)
	}
	res, _ = mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"criar_tarefa","arguments":{"title":"x","entity":"lead","entityId":"l","dueAt":"amanhã"}}}`))
	if res["isError"] != true {
		t.Error("prazo inválido devia voltar isError")
	}

	// sem o escopo da rota: isError, a rota não é chamada
	gotBody = nil
	semEscrita := &Member{ID: "token:2", Scopes: []string{"mcp:use", "tasks:read"}}
	res, _ = mcpResult(t, mcpPost(t, semEscrita, `{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"criar_tarefa","arguments":{"title":"x","entity":"lead","entityId":"l"}}}`))
	if res["isError"] != true || gotBody != nil {
		t.Errorf("sem tasks:write a ferramenta não roda: %v", res)
	}
	if _, rerr := mcpResult(t, mcpPost(t, m, `{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"apagar_tudo"}}`)); rerr == nil {
		t.Error("ferramenta desconhecida devia ser erro JSON-RPC")
	}
	mcpCallsMu.Lock()
	n := len(mcpCalls)
	mcpCallsMu.Unlock()
	if n == 0 {
		t.Error("as chamadas deviam ficar registradas para a aba MCP")
	}
}

func TestMCPRotaExigeMcpUse(t *testing.T) {
	for _, p := range []string{"/api/mcp", "/api/mcp/info"} {
		s, public := routeScope(httptest.NewRequest(http.MethodPost, p, nil))
		if s != "mcp:use" || public || !tokenAllowed(s) {
			t.Errorf("%s devia exigir mcp:use e aceitar token: %q %v", p, s, public)
		}
	}
	if !hasScope(managerScopes, "mcp:use") || hasScope(sellerScopes, "mcp:use") {
		t.Error("mcp:use é do Gerente e do Admin, não do Vendedor")
	}
}

func TestMCPResourcesEPromptsRespeitamEscopo(t *testing.T) {
	t.Setenv("AUTH_API", "1")

	// Só blog:read vê o guia editorial, mas não vê o de automações nem o prompt de escrita (blog:write)
	reader := &Member{ID: "token:r", Scopes: []string{"mcp:use", "blog:read"}}
	res, rerr := mcpResult(t, mcpPost(t, reader, `{"jsonrpc":"2.0","id":1,"method":"resources/list"}`))
	if rerr != nil {
		t.Fatalf("resources/list: %v", rerr)
	}
	list := res["resources"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["uri"] != "kalidash://guias/design-editorial" {
		t.Fatalf("esperava só o guia editorial para blog:read, veio: %v", list)
	}
	readRes, rerr := mcpResult(t, mcpPost(t, reader, `{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"kalidash://guias/design-editorial"}}`))
	if rerr != nil {
		t.Fatalf("resources/read editorial: %v", rerr)
	}
	txt := readRes["contents"].([]any)[0].(map[string]any)["text"].(string)
	if !strings.Contains(txt, "inline-cta") || !strings.Contains(txt, "<details>") {
		t.Error("guia editorial deveria documentar inline-cta e FAQ <details>")
	}
	if _, rerr := mcpResult(t, mcpPost(t, reader, `{"jsonrpc":"2.0","id":3,"method":"resources/read","params":{"uri":"kalidash://guias/automacoes-e-webhooks"}}`)); rerr == nil {
		t.Error("blog:read não devia conseguir ler o guia de automações")
	}

	// prompts/list e prompts/get com todos os escopos
	full := &Member{ID: "token:f", Scopes: allScopeIDs()}
	pRes, rerr := mcpResult(t, mcpPost(t, full, `{"jsonrpc":"2.0","id":4,"method":"prompts/list"}`))
	if rerr != nil {
		t.Fatalf("prompts/list: %v", rerr)
	}
	if len(pRes["prompts"].([]any)) != len(mcpPrompts) {
		t.Errorf("esperava %d prompts, veio %d", len(mcpPrompts), len(pRes["prompts"].([]any)))
	}
	gotPrompt, rerr := mcpResult(t, mcpPost(t, full, `{"jsonrpc":"2.0","id":5,"method":"prompts/get","params":{"name":"escrever_artigo_kalidash","arguments":{"tema":"IA na indústria","material_slug":"guia-roi"}}}`))
	if rerr != nil {
		t.Fatalf("prompts/get: %v", rerr)
	}
	msgText := gotPrompt["messages"].([]any)[0].(map[string]any)["content"].(map[string]any)["text"].(string)
	if !strings.Contains(msgText, "IA na indústria") || !strings.Contains(msgText, "guia-roi") || !strings.Contains(msgText, "kalidash://guias/design-editorial") {
		t.Errorf("prompt montado incompleto: %q", msgText)
	}
	// argumento obrigatório faltando
	if _, rerr := mcpResult(t, mcpPost(t, full, `{"jsonrpc":"2.0","id":6,"method":"prompts/get","params":{"name":"escrever_artigo_kalidash","arguments":{}}}`)); rerr == nil {
		t.Error("prompt sem tema obrigatório devia retornar erro")
	}
	// sem escopo de escrita não invoca prompt de escrita
	if _, rerr := mcpResult(t, mcpPost(t, reader, `{"jsonrpc":"2.0","id":7,"method":"prompts/get","params":{"name":"escrever_artigo_kalidash","arguments":{"tema":"x"}}}`)); rerr == nil {
		t.Error("blog:read não devia poder invocar escrever_artigo_kalidash (exige blog:write)")
	}
}

func TestMCPNovasFerramentasAutomacoesECrm(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	full := &Member{ID: "token:f", Scopes: allScopeIDs()}
	res, rerr := mcpResult(t, mcpPost(t, full, `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
	if rerr != nil {
		t.Fatalf("tools/list: %v", rerr)
	}
	byName := map[string]map[string]any{}
	for _, x := range res["tools"].([]any) {
		tool := x.(map[string]any)
		byName[tool["name"].(string)] = tool
	}
	for _, want := range []string{
		"ver_automacoes", "listar_execucoes_de_automacao", "reenviar_execucao_de_automacao", "simular_automacao",
		"listar_webhooks_de_saida", "criar_webhook_de_saida", "editar_webhook_de_saida", "excluir_webhook_de_saida",
		"testar_webhook_de_saida", "listar_envios_de_webhook", "reenviar_webhook",
		"listar_webhooks_de_entrada", "criar_webhook_de_entrada", "editar_webhook_de_entrada", "excluir_webhook_de_entrada",
		"listar_eventos_de_webhook_de_entrada", "testar_webhook_de_entrada",
		"excluir_oportunidade", "anexar_proposta", "remover_proposta",
	} {
		if byName[want] == nil {
			t.Errorf("ferramenta esperada ausente em tools/list: %s", want)
		}
	}
	if ann := byName["simular_automacao"]["annotations"].(map[string]any); ann["readOnlyHint"] != true {
		t.Errorf("simular_automacao deve ser readOnlyHint=true: %v", ann)
	}
	for _, dest := range []string{"excluir_oportunidade", "remover_proposta", "excluir_webhook_de_saida", "excluir_webhook_de_entrada"} {
		if ann := byName[dest]["annotations"].(map[string]any); ann["destructiveHint"] != true {
			t.Errorf("%s deve ser destructiveHint=true: %v", dest, ann)
		}
	}
	for _, ow := range []string{"testar_webhook_de_saida", "reenviar_webhook", "reenviar_execucao_de_automacao"} {
		if ann := byName[ow]["annotations"].(map[string]any); ann["openWorldHint"] != true {
			t.Errorf("%s deve ser openWorldHint=true: %v", ow, ann)
		}
	}
}

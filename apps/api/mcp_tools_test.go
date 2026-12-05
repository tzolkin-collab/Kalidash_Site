package main

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

// mcpCall chama uma ferramenta e devolve (texto, isError).
func mcpCallTool(t *testing.T, m *Member, name string, args map[string]any) (string, bool) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": map[string]any{"name": name, "arguments": args}})
	res, rerr := mcpResult(t, mcpPost(t, m, string(b)))
	if rerr != nil {
		t.Fatalf("%s: erro JSON-RPC %v", name, rerr)
	}
	return res["content"].([]any)[0].(map[string]any)["text"].(string), res["isError"] == true
}

// fakeAPI troca o mux interno por um falso e captura as histórias gravadas.
func fakeAPI(t *testing.T) (*http.ServeMux, *[]ChangeDTO) {
	t.Helper()
	t.Setenv("AUTH_API", "1")
	mux := http.NewServeMux()
	oldMux, oldWrite := mcpMux, mcpWriteChange
	var changes []ChangeDTO
	mcpMux = mux
	mcpWriteChange = func(c ChangeDTO) { changes = append(changes, c) }
	t.Cleanup(func() { mcpMux, mcpWriteChange = oldMux, oldWrite })
	return mux, &changes
}

func everyScope() *Member {
	return &Member{ID: "token:1", Name: "Claude · Ana", Scopes: allScopeIDs()}
}

func TestMCPFerramentasBemFormadas(t *testing.T) {
	snake := regexp.MustCompile(`^[a-z][a-z0-9_]*$`)
	seen := map[string]bool{}
	for i := range mcpTools {
		tool := &mcpTools[i]
		if !snake.MatchString(tool.Name) || seen[tool.Name] {
			t.Errorf("nome inválido ou repetido: %q", tool.Name)
		}
		seen[tool.Name] = true
		if tool.Title == "" || tool.Description == "" || tool.run == nil {
			t.Errorf("%s sem título, descrição ou run", tool.Name)
		}
		s := mcpToolScope(tool)
		d, ok := scopeIndex[s]
		if !ok {
			t.Errorf("%s: escopo %q fora do catálogo", tool.Name, s)
			continue
		}
		// Administração de acesso nunca vira ferramenta (equipe, permissões, tokens, projetos conectados).
		if d.HumanOnly || strings.HasPrefix(tool.Path, "/api/tokens") || strings.HasPrefix(tool.Path, "/api/projects") ||
			strings.HasPrefix(tool.Path, "/api/mcp") || (strings.HasPrefix(tool.Path, "/api/team") && tool.Method != http.MethodGet) {
			t.Errorf("%s alcança administração de acesso (%s %s, %s)", tool.Name, tool.Method, tool.Path, s)
		}
		names := map[string]bool{}
		for _, a := range tool.Args {
			if names[a.Name] {
				t.Errorf("%s: argumento %q repetido", tool.Name, a.Name)
			}
			names[a.Name] = true
		}
		for _, p := range pathParam.FindAllStringSubmatch(tool.Path, -1) {
			if !names[p[1]] {
				t.Errorf("%s: o caminho pede {%s} e não há argumento", tool.Name, p[1])
			}
		}
		if tool.ReadOnly && tool.Destructive {
			t.Errorf("%s: só leitura e destrutiva ao mesmo tempo", tool.Name)
		}
		if tool.Method == http.MethodDelete && !tool.Destructive {
			t.Errorf("%s apaga e não está marcada como destrutiva", tool.Name)
		}
	}
	if len(mcpTools) < 90 {
		t.Errorf("esperava o catálogo completo, veio %d ferramentas", len(mcpTools))
	}
}

func TestMCPListaMarcaDestrutivasEMundoAberto(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	res, _ := mcpResult(t, mcpPost(t, everyScope(), `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
	ann := map[string]map[string]any{}
	for _, x := range res["tools"].([]any) {
		tool := x.(map[string]any)
		ann[tool["name"].(string)] = tool["annotations"].(map[string]any)
	}
	if ann["excluir_tarefa"]["destructiveHint"] != true || ann["enviar_edicao"]["destructiveHint"] != true {
		t.Errorf("excluir e enviar newsletter são destrutivas: %v %v", ann["excluir_tarefa"], ann["enviar_edicao"])
	}
	if ann["enviar_email_oportunidade"]["openWorldHint"] != true || ann["publicar_artigo"]["openWorldHint"] != true {
		t.Error("e-mail e publicação saem do Kalidash (openWorldHint)")
	}
	if ann["buscar_leads"]["readOnlyHint"] != true || ann["buscar_leads"]["destructiveHint"] != nil {
		t.Errorf("leitura não leva destructiveHint: %v", ann["buscar_leads"])
	}
	if ann["editar_lead"]["destructiveHint"] != false {
		t.Errorf("editar não é destrutivo: %v", ann["editar_lead"])
	}
}

func TestMCPArgumentosConferidosAntesDaRota(t *testing.T) {
	mux, _ := fakeAPI(t)
	called := false
	mux.HandleFunc("/api/crm/leads", func(w http.ResponseWriter, r *http.Request) { called = true; writeJSON(w, 200, []any{}) })
	m := everyScope()
	for args, want := range map[string]string{
		`{"nome":"x"}`:          "argumento desconhecido",
		`{"status":"PERDIDO"}`:  "aceita só",
		`{"limit":"muitos"}`:    "número",
		`{"archived":"talvez"}`: "true ou false",
	} {
		var a map[string]any
		_ = json.Unmarshal([]byte(args), &a)
		text, isErr := mcpCallTool(t, m, "buscar_leads", a)
		if !isErr || !strings.Contains(text, want) {
			t.Errorf("%s devia ser recusado com %q: %q", args, want, text)
		}
	}
	if called {
		t.Error("argumento inválido não pode chegar à rota")
	}
	var gotQuery string
	mux.HandleFunc("/api/crm/people", func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.RawQuery
		w.Header().Set("X-Total-Count", "42")
		writeJSON(w, 200, []any{map[string]any{"id": "p1"}})
	})
	text, isErr := mcpCallTool(t, m, "buscar_pessoas", map[string]any{"q": "ana", "archived": true})
	if isErr || !strings.Contains(gotQuery, "archived=1") || !strings.Contains(gotQuery, "limit=20") || !strings.Contains(text, `"total":42`) {
		t.Errorf("query e total: %q → %q", gotQuery, text)
	}
}

func TestMCPEditarMudaSoOQueVeioEGravaHistorico(t *testing.T) {
	mux, changes := fakeAPI(t)
	cur := map[string]any{"id": "l1", "name": "Ana", "email": "ana@x.com", "phone": "1", "pipelineId": "p", "stageId": "p:a",
		"origin": "INBOUND", "sourceName": "Site", "tags": []any{"vip"}, "customData": map[string]any{"attribution": "x"}}
	var put map[string]any
	mux.HandleFunc("/api/crm/leads/{id}", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			writeJSON(w, 200, cur)
			return
		}
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &put)
		writeJSON(w, 200, put)
	})
	mux.HandleFunc("/api/pipelines", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, []any{map[string]any{"id": "p", "name": "Vendas", "stages": []any{
			map[string]any{"id": "p:a", "name": "Novo", "kind": "LEAD"}, map[string]any{"id": "p:b", "name": "Contato", "kind": "LEAD"}}}})
	})
	text, isErr := mcpCallTool(t, everyScope(), "editar_lead", map[string]any{"id": "l1", "phone": "2", "stageId": "p:b"})
	if isErr {
		t.Fatal(text)
	}
	if put["phone"] != "2" || put["stageId"] != "p:b" || put["name"] != "Ana" || put["email"] != "ana@x.com" || put["customData"] == nil {
		t.Errorf("o PUT devia levar o lead inteiro com só o telefone e a etapa trocados: %v", put)
	}
	byField := map[string]ChangeDTO{}
	for _, c := range *changes {
		byField[c.Field] = c
	}
	if c := byField["Etapa"]; c.From != "Novo" || c.To != "Contato" || c.Actor != "Claude · Ana" || c.Entity != "lead" || c.EntityName != "Ana" {
		t.Errorf("histórico da etapa com nomes e o agente: %+v", c)
	}
	if c := byField["Telefone"]; c.From != "1" || c.To != "2" {
		t.Errorf("histórico do telefone: %+v", c)
	}
	if len(*changes) != 2 {
		t.Errorf("só os campos que mudaram: %+v", *changes)
	}
}

func TestMCPMoverOportunidadeDescobreOGanho(t *testing.T) {
	mux, changes := fakeAPI(t)
	mux.HandleFunc("/api/pipelines", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, []any{map[string]any{"id": "p", "name": "Vendas", "stages": []any{
			map[string]any{"id": "p:q", "name": "Proposta", "kind": "OPEN"}, map[string]any{"id": "p:g", "name": "Ganho", "kind": "WON"}}}})
	})
	mux.HandleFunc("/api/leads", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, []any{map[string]any{"id": "o1", "title": "Site novo", "stage": "p:q"}})
	})
	var moved map[string]any
	mux.HandleFunc("/api/leads/move", func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &moved)
		writeJSON(w, 200, map[string]string{"status": "success"})
	})
	text, isErr := mcpCallTool(t, everyScope(), "mover_oportunidade", map[string]any{"id": "o1", "stageId": "p:g"})
	if isErr || moved["won"] != true || moved["lead_id"] != "o1" || moved["column_id"] != "p:g" {
		t.Fatalf("mover para Ganho devia mandar won=true: %v %q", moved, text)
	}
	if len(*changes) != 1 || (*changes)[0].From != "Proposta" || (*changes)[0].To != "Ganho" {
		t.Errorf("histórico da etapa: %+v", *changes)
	}
	if text, isErr := mcpCallTool(t, everyScope(), "mover_oportunidade", map[string]any{"id": "o1", "stageId": "nao-existe"}); !isErr || !strings.Contains(text, "listar_funis") {
		t.Errorf("etapa desconhecida devia ser recusada: %q", text)
	}
	if text, isErr := mcpCallTool(t, everyScope(), "ver_oportunidade", map[string]any{"id": "zzz"}); !isErr || !strings.Contains(text, "404") {
		t.Errorf("oportunidade inexistente: %q", text)
	}
}

func TestMCPListaPaginadaEFiltrada(t *testing.T) {
	mux, _ := fakeAPI(t)
	mux.HandleFunc("/api/blog/articles", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, []any{
			map[string]any{"id": "a1", "title": "Automação com IA", "slug": "ia", "published": true, "body": "<p>longo</p>", "bodyJson": "{}"},
			map[string]any{"id": "a2", "title": "Gestão", "slug": "gestao", "published": false, "body": "x"},
			map[string]any{"id": "a3", "title": "Mais IA na operação", "slug": "ia-2", "published": true, "body": "x"},
		})
	})
	text, isErr := mcpCallTool(t, everyScope(), "listar_artigos", map[string]any{"published": true, "limit": 1})
	if isErr {
		t.Fatal(text)
	}
	var page struct {
		Total      int              `json:"total"`
		NextOffset int              `json:"nextOffset"`
		Items      []map[string]any `json:"items"`
	}
	_ = json.Unmarshal([]byte(text), &page)
	if page.Total != 2 || len(page.Items) != 1 || page.NextOffset != 1 || page.Items[0]["body"] != nil || page.Items[0]["bodyJson"] != nil {
		t.Errorf("publicados, 1 por página, sem o texto: %s", text)
	}
	text, _ = mcpCallTool(t, everyScope(), "listar_artigos", map[string]any{"q": "automacao"})
	if !strings.Contains(text, `"total":1`) || !strings.Contains(text, "a1") {
		t.Errorf("busca sem acento: %s", text)
	}
	text, _ = mcpCallTool(t, everyScope(), "ver_artigo", map[string]any{"slug": "ia-2"})
	if !strings.Contains(text, "a3") || strings.Contains(text, "bodyJson") {
		t.Errorf("ver_artigo pelo slug, sem o bodyJson: %s", text)
	}
}

func TestMCPEditarArtigoZeraODocumentoDoEditor(t *testing.T) {
	mux, _ := fakeAPI(t)
	var put map[string]any
	mux.HandleFunc("/api/blog/articles", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPut {
			b, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(b, &put)
			writeJSON(w, 200, put)
			return
		}
		writeJSON(w, 200, []any{map[string]any{"id": "a1", "title": "T", "body": "<p>velho</p>", "bodyJson": "[1]", "published": false, "seoTitle": "S"}})
	})
	if text, isErr := mcpCallTool(t, everyScope(), "editar_artigo", map[string]any{"id": "a1", "body": "<p>novo</p>"}); isErr {
		t.Fatal(text)
	}
	if put["body"] != "<p>novo</p>" || put["bodyJson"] != nil || put["seoTitle"] != "S" || put["published"] != false {
		t.Errorf("texto novo zera o bodyJson e mantém o resto: %v", put)
	}
	if text, isErr := mcpCallTool(t, everyScope(), "publicar_artigo", map[string]any{"id": "a1"}); isErr || put["published"] != true || put["bodyJson"] != "[1]" {
		t.Errorf("publicar só liga o published: %v %q", put, text)
	}
}

func TestMCPEnviarImagemPorBase64EPorEndereco(t *testing.T) {
	mux, _ := fakeAPI(t)
	var gotName, gotSource string
	var gotSize int
	mux.HandleFunc("/api/blog/upload", func(w http.ResponseWriter, r *http.Request) {
		f, h, err := r.FormFile("file")
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		b, _ := io.ReadAll(f)
		gotName, gotSize = h.Filename, len(b)
		writeJSON(w, 200, map[string]string{"url": "https://cdn/x.webp"})
	})
	mux.HandleFunc("/api/blog/image-source", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ URL string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		gotSource = in.URL
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write([]byte("\x89PNG\r\n\x1a\nfake"))
	})
	png := base64.StdEncoding.EncodeToString([]byte("\x89PNG\r\n\x1a\nimagem"))
	text, isErr := mcpCallTool(t, everyScope(), "enviar_imagem", map[string]any{"dataBase64": "data:image/png;base64," + png, "fileName": "capa.png"})
	if isErr || gotName != "capa.png" || gotSize != 14 || !strings.Contains(text, "cdn") {
		t.Fatalf("upload em base64: %q %q %d", text, gotName, gotSize)
	}
	text, isErr = mcpCallTool(t, everyScope(), "enviar_imagem", map[string]any{"url": "https://exemplo.com/fotos/praia?w=800"})
	if isErr || gotSource != "https://exemplo.com/fotos/praia?w=800" || gotName != "imagem.png" {
		t.Errorf("upload por endereço passa pelo image-source: %q %q %q", text, gotSource, gotName)
	}
	if text, isErr := mcpCallTool(t, everyScope(), "enviar_imagem", map[string]any{}); !isErr || !strings.Contains(text, "url") {
		t.Errorf("sem arquivo: %q", text)
	}
}

func TestMCPRotaPublicaPedeOEscopoDaFerramenta(t *testing.T) {
	mux, _ := fakeAPI(t)
	mux.HandleFunc("/api/blog/categories", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, []any{"IA"}) })
	sem := &Member{ID: "token:2", Scopes: []string{"mcp:use", "leads:read"}}
	if text, isErr := mcpCallTool(t, sem, "listar_categorias_do_blog", map[string]any{}); !isErr {
		t.Errorf("rota pública na leitura ainda exige blog:read pelo agente: %q", text)
	}
	com := &Member{ID: "token:3", Scopes: []string{"mcp:use", "blog:read"}}
	if text, isErr := mcpCallTool(t, com, "listar_categorias_do_blog", map[string]any{}); isErr || !strings.Contains(text, "IA") {
		t.Errorf("com blog:read lista: %q", text)
	}
}

// Um agente conectado por OAuth carrega os escopos "só os dele" da pessoa, e o dono dos registros é ela (não o
// "oauth:..." da conexão). Antes os escopos own ficavam de fora e um Vendedor conectado não via lead nenhum.
func TestMCPAgenteDoVendedorVeSoOsLeadsDaPessoa(t *testing.T) {
	e := setupOAuth(t)
	if _, err := authDB.SetMemberScopes(e.person.ID, []string{"leads:own"}, []string{"leads:read", "leads:write"}); err != nil {
		t.Fatal(err)
	}
	var owner string
	var restricted bool
	mcpMux.(*http.ServeMux).HandleFunc("/api/crm/leads", func(w http.ResponseWriter, r *http.Request) {
		owner, restricted = ownRestriction(r, "leads", false)
		writeJSON(w, 200, []any{})
	})
	access, _, _ := e.connect("Claude", "https://claude.ai/api/mcp/auth_callback")
	res, _ := mcpResult(t, e.mcp(access, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"buscar_leads","arguments":{}}}`))
	if res["isError"] != false {
		t.Fatalf("o agente do Vendedor devia buscar os leads dele: %v", res)
	}
	if !restricted || owner != e.person.ID {
		t.Errorf("a restrição devia valer para a pessoa %q, veio %q (restrito=%v)", e.person.ID, owner, restricted)
	}
}

func TestOwnRestrictionUsaAPessoaPorTrasDoAgente(t *testing.T) {
	t.Setenv("AUTH_API", "1")
	m := Member{ID: "oauth:g1", PersonID: "tm_7", Scopes: []string{"leads:own", "opportunities:own"}}
	r := httptest.NewRequest(http.MethodGet, "/api/leads", nil).WithContext(withPrincipal(httptest.NewRequest(http.MethodGet, "/", nil).Context(), m))
	if me, ok := ownRestriction(r, "opportunities", true); !ok || me != "tm_7" {
		t.Errorf("oportunidades: %q %v", me, ok)
	}
	if me, ok := taskOwnRestriction(r); !ok || me != "tm_7" {
		t.Errorf("tarefas: %q %v", me, ok)
	}
	if (Member{ID: "tm_1"}).Self() != "tm_1" {
		t.Error("pessoa e token continuam sendo o próprio id")
	}
}

// editar_formulario leva etapas, regra de pular e nome com os nomes que a rota espera, e só o que veio.
func TestMCPEditarFormularioLevaEtapasEPular(t *testing.T) {
	cur := map[string]any{"id": "diagnostico", "steps": float64(3), "texts": map[string]any{}}
	formFromArgs(cur, map[string]any{"etapas": float64(4), "pular": "full", "perguntas": []any{map[string]any{"key": "name"}}})
	if cur["steps"] != float64(4) || cur["skip"] != "full" || len(cur["fields"].([]any)) != 1 {
		t.Fatalf("corpo: %+v", cur)
	}
	if _, ok := cur["name"]; ok {
		t.Fatalf("nome não veio e entrou no corpo: %+v", cur)
	}
	cur = map[string]any{"id": "diagnostico", "steps": float64(3), "texts": map[string]any{}}
	formFromArgs(cur, map[string]any{"textos": map[string]any{}})
	if _, ok := cur["steps"]; ok {
		t.Fatalf("sem etapas no pedido, o corpo não deve mexer nelas: %+v", cur)
	}
}

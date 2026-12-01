package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"net/url"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Kit das ferramentas do MCP (mcp.go): argumentos, chamada interna às rotas, "ler, juntar e gravar", paginação e
// histórico. Cada ferramenta continua sendo a rota da tela chamada por dentro, com a mesma pessoa, o mesmo escopo e
// as mesmas regras (dono do registro, gate de etapa, motivo de perda); o kit só monta o pedido e arruma a resposta.

// ---- argumentos ----

// arg é um argumento de ferramenta. Type: string, integer, number, boolean, array, object, date-time (ISO 8601 com
// fuso) ou date (AAAA-MM-DD). Um argumento com o nome de um {pedaço} do caminho entra nele; Local não vai à API
// (filtro e paginação feitos aqui); o resto vai na query (GET) ou no corpo JSON.
type arg struct {
	Name  string
	Type  string
	Desc  string
	Enum  []string
	Items string // tipo dos itens de um array (padrão: string)
	Req   bool
	Local bool
}

func opt(name, typ, desc string) arg  { return arg{Name: name, Type: typ, Desc: desc} }
func need(name, typ, desc string) arg { return arg{Name: name, Type: typ, Desc: desc, Req: true} }
func local(name, typ, desc string) arg {
	return arg{Name: name, Type: typ, Desc: desc, Local: true}
}
func oneOf(name, desc string, vals ...string) arg {
	return arg{Name: name, Type: "string", Desc: desc, Enum: vals}
}
func listOf(name, items, desc string) arg {
	return arg{Name: name, Type: "array", Items: items, Desc: desc}
}

func (x arg) required() arg { x.Req = true; return x }

func (x arg) schema() map[string]any {
	s := map[string]any{"description": x.Desc}
	switch x.Type {
	case "date-time":
		s["type"], s["format"] = "string", "date-time"
	case "date":
		s["type"], s["format"] = "string", "date"
	case "array":
		s["type"], s["items"] = "array", map[string]any{"type": firstNonEmpty(x.Items, "string")}
	default:
		s["type"] = x.Type
	}
	if len(x.Enum) > 0 {
		s["enum"] = x.Enum
	}
	return s
}

func (t *mcpTool) schema() map[string]any {
	props := map[string]any{}
	req := []string{}
	for _, x := range t.Args {
		props[x.Name] = x.schema()
		if x.Req {
			req = append(req, x.Name)
		}
	}
	return objSchema(props, req...)
}

var dateOnly = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// checkArgs confere os argumentos antes de chamar a rota: obrigatórios, tipos, datas e listas fechadas. Um argumento
// que a ferramenta não conhece é recusado com a lista dos aceitos (o agente corrige na hora, sem gravar nada).
func checkArgs(t *mcpTool, a map[string]any) error {
	known := map[string]arg{}
	for _, x := range t.Args {
		known[x.Name] = x
	}
	for k := range a {
		if _, ok := known[k]; !ok {
			names := make([]string, 0, len(t.Args))
			for _, x := range t.Args {
				names = append(names, x.Name)
			}
			sort.Strings(names)
			return fmt.Errorf("argumento desconhecido: %q (esta ferramenta aceita: %s)", k, strings.Join(names, ", "))
		}
	}
	for _, x := range t.Args {
		v, has := a[x.Name]
		if s, ok := v.(string); ok {
			v = strings.TrimSpace(s)
			a[x.Name] = v
		}
		if x.Req && (!has || v == nil || v == "") {
			return fmt.Errorf("o argumento %q é obrigatório", x.Name)
		}
		if !has || v == nil {
			continue
		}
		bad := func(want string) error { return fmt.Errorf("%q precisa ser %s", x.Name, want) }
		switch x.Type {
		case "string":
			if _, ok := v.(string); !ok {
				if f, isNum := v.(float64); isNum { // id numérico mandado como número
					a[x.Name] = strconv.FormatFloat(f, 'f', -1, 64)
					continue
				}
				return bad("texto")
			}
		case "date-time":
			s, ok := v.(string)
			if !ok {
				return bad("data e hora em ISO 8601 com fuso (ex.: 2026-12-01T15:00:00-03:00)")
			}
			if s == "" {
				continue
			}
			if _, err := time.Parse(time.RFC3339, s); err != nil {
				return bad("data e hora em ISO 8601 com fuso (ex.: 2026-12-01T15:00:00-03:00)")
			}
		case "date":
			if s, ok := v.(string); !ok || !dateOnly.MatchString(s) {
				return bad("uma data AAAA-MM-DD")
			}
		case "integer", "number":
			switch n := v.(type) {
			case float64:
			case string:
				f, err := strconv.ParseFloat(n, 64)
				if err != nil {
					return bad("um número")
				}
				a[x.Name] = f
			default:
				return bad("um número")
			}
		case "boolean":
			switch b := v.(type) {
			case bool:
			case string:
				if b != "true" && b != "false" {
					return bad("true ou false")
				}
				a[x.Name] = b == "true"
			default:
				return bad("true ou false")
			}
		case "array":
			if _, ok := v.([]any); !ok {
				return bad("uma lista")
			}
		case "object":
			if _, ok := v.(map[string]any); !ok {
				return bad("um objeto")
			}
		}
		if len(x.Enum) > 0 {
			s, _ := v.(string)
			okEnum := false
			for _, e := range x.Enum {
				okEnum = okEnum || s == e
			}
			if !okEnum && s != "" {
				return fmt.Errorf("%q aceita só: %s", x.Name, strings.Join(x.Enum, ", "))
			}
		}
	}
	return nil
}

var pathParam = regexp.MustCompile(`\{(\w+)\}`)

// fillPath troca os {pedaços} do caminho pelos argumentos e devolve o resto (sem os locais) para a query ou o corpo.
func fillPath(t *mcpTool, tpl string, a map[string]any) (string, map[string]any, error) {
	rest := map[string]any{}
	for k, v := range a {
		rest[k] = v
	}
	for _, x := range t.Args {
		if x.Local {
			delete(rest, x.Name)
		}
	}
	var missing error
	p := pathParam.ReplaceAllStringFunc(tpl, func(m string) string {
		k := m[1 : len(m)-1]
		v := argStr(a, k)
		delete(rest, k)
		if v == "" && missing == nil {
			missing = fmt.Errorf("o argumento %q é obrigatório", k)
		}
		return url.PathEscape(v)
	})
	return p, rest, missing
}

func queryOf(rest map[string]any) url.Values {
	q := url.Values{}
	for k, v := range rest {
		switch x := v.(type) {
		case nil:
		case string:
			setIf(q, k, x)
		case float64:
			q.Set(k, strconv.FormatFloat(x, 'f', -1, 64))
		case bool:
			q.Set(k, strconv.FormatBool(x))
		default:
			b, _ := json.Marshal(x)
			q.Set(k, string(b))
		}
	}
	return q
}

// ---- chamada interna ----

// mcpCtx é uma chamada de ferramenta: a requisição do agente, quem é e a ferramenta.
type mcpCtx struct {
	r      *http.Request
	m      Member
	t      *mcpTool
	stages map[string]stageRef // cache das etapas (mover, histórico)
}

// mcpFile é um arquivo enviado como multipart (upload do blog e dos materiais).
type mcpFile struct {
	Field, Name, ContentType string
	Data                     []byte
}

// apiError é a resposta >= 400 de uma rota: o agente lê a mensagem e corrige.
type apiError struct {
	Code int
	Body string
}

func (e *apiError) Error() string { return fmt.Sprintf("A API respondeu %d: %s", e.Code, e.Body) }

// allowed confere o escopo da rota como o withAuth faria (o mux interno não passa por ele). Rota pública na
// leitura (o site lê sem login) pede o escopo declarado na ferramenta.
func (c *mcpCtx) allowed(r *http.Request) (string, bool) {
	s, public := routeScope(r)
	if s == "" {
		if !public || c.t.Scope == "" {
			return "", false
		}
		s = c.t.Scope
	}
	return s, scopeSatisfied(c.m.Scopes, s, r.URL.Path)
}

// do chama uma rota da API por dentro, com a mesma pessoa/token e o mesmo IP (os limites por IP valem igual).
func (c *mcpCtx) do(method, p string, query url.Values, body any) (*httptest.ResponseRecorder, error) {
	u := p
	if len(query) > 0 {
		u += "?" + query.Encode()
	}
	var rd *bytes.Reader
	ctype := ""
	switch b := body.(type) {
	case nil:
	case mcpFile:
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		h := textproto.MIMEHeader{}
		h.Set("Content-Disposition", fmt.Sprintf(`form-data; name=%q; filename=%q`, b.Field, b.Name))
		h.Set("Content-Type", b.ContentType)
		part, err := mw.CreatePart(h)
		if err != nil {
			return nil, err
		}
		if _, err := part.Write(b.Data); err != nil {
			return nil, err
		}
		if err := mw.Close(); err != nil {
			return nil, err
		}
		rd, ctype = bytes.NewReader(buf.Bytes()), mw.FormDataContentType()
	default:
		raw, err := json.Marshal(b)
		if err != nil {
			return nil, err
		}
		rd, ctype = bytes.NewReader(raw), "application/json"
	}
	var sub *http.Request
	var err error
	if rd != nil {
		sub, err = http.NewRequestWithContext(withPrincipal(c.r.Context(), c.m), method, u, rd)
	} else {
		sub, err = http.NewRequestWithContext(withPrincipal(c.r.Context(), c.m), method, u, nil)
	}
	if err != nil {
		return nil, err
	}
	if ctype != "" {
		sub.Header.Set("Content-Type", ctype)
	}
	sub.RemoteAddr = c.r.RemoteAddr
	for _, h := range []string{"X-Forwarded-For", "X-Real-Ip", "Cf-Connecting-Ip"} {
		if v := c.r.Header.Get(h); v != "" {
			sub.Header.Set(h, v)
		}
	}
	if s, ok := c.allowed(sub); !ok {
		if s == "" {
			return nil, fmt.Errorf("sem permissão para %s %s", method, p)
		}
		return nil, fmt.Errorf("sem permissão para %s %s: falta o escopo %s", method, p, s)
	}
	rec := httptest.NewRecorder()
	mcpMux.ServeHTTP(rec, sub)
	return rec, nil
}

// call: do + resposta >= 400 vira erro. Devolve o corpo (JSON, na maioria) e os cabeçalhos.
func (c *mcpCtx) call(method, p string, query url.Values, body any) (json.RawMessage, http.Header, error) {
	rec, err := c.do(method, p, query, body)
	if err != nil {
		return nil, nil, err
	}
	out := bytes.TrimSpace(rec.Body.Bytes())
	if rec.Code >= 400 {
		msg := string(out)
		if msg == "" {
			msg = http.StatusText(rec.Code)
		}
		return nil, nil, &apiError{rec.Code, msg}
	}
	return json.RawMessage(out), rec.Header(), nil
}

// getJSON lê uma rota e decodifica a resposta.
func (c *mcpCtx) getJSON(p string, query url.Values, out any) error {
	raw, _, err := c.call(http.MethodGet, p, query, nil)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("resposta inesperada de %s", p)
	}
	return nil
}

// findIn acha um item pelo id numa lista (rotas que não têm GET de um só).
func (c *mcpCtx) findIn(p string, query url.Values, listKey, id, what string) (map[string]any, error) {
	var raw any
	if err := c.getJSON(p, query, &raw); err != nil {
		return nil, err
	}
	list, _ := raw.([]any)
	if listKey != "" {
		obj, _ := raw.(map[string]any)
		list, _ = obj[listKey].([]any)
	}
	for _, it := range list {
		if m, ok := it.(map[string]any); ok && fmt.Sprint(m["id"]) == id {
			return m, nil
		}
	}
	return nil, &apiError{http.StatusNotFound, what + " não encontrado(a): " + id}
}

// ---- etapas e equipe (para mover e para o histórico) ----

type stageRef struct{ ID, Name, Kind, PipelineID, Pipeline string }

func (c *mcpCtx) stageIndex() map[string]stageRef {
	if c.stages != nil {
		return c.stages
	}
	c.stages = map[string]stageRef{}
	var list []struct {
		ID     string `json:"id"`
		Name   string `json:"name"`
		Stages []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
			Kind string `json:"kind"`
		} `json:"stages"`
	}
	if c.getJSON("/api/pipelines", nil, &list) != nil {
		return c.stages
	}
	for _, p := range list {
		for _, s := range p.Stages {
			c.stages[s.ID] = stageRef{s.ID, s.Name, s.Kind, p.ID, p.Name}
		}
	}
	return c.stages
}

func (c *mcpCtx) stageName(id string) string {
	if s, ok := c.stageIndex()[id]; ok {
		return s.Name
	}
	return id
}

// ---- resposta ----

// finish arruma a resposta de uma rota: tira campos pesados das listas, filtra, pagina e mostra o total.
func (c *mcpCtx) finish(a map[string]any, raw json.RawMessage, hdr http.Header) (any, error) {
	t := c.t
	total := hdr.Get("X-Total-Count")
	if t.shape == nil && !t.isPaged && len(t.slim) == 0 && t.filter == nil && total == "" {
		return raw, nil
	}
	var v any
	if len(raw) == 0 || json.Unmarshal(raw, &v) != nil {
		return raw, nil
	}
	if t.shape != nil {
		var err error
		if v, err = t.shape(a, v); err != nil {
			return nil, err
		}
	}
	list, isList := v.([]any)
	if !isList {
		return v, nil
	}
	if t.filter != nil {
		kept := list[:0]
		for _, it := range list {
			if m, ok := it.(map[string]any); ok && t.filter(a, m) {
				kept = append(kept, it)
			}
		}
		list = kept
	}
	for _, it := range list {
		if m, ok := it.(map[string]any); ok {
			for _, k := range t.slim {
				delete(m, k)
			}
		}
	}
	switch {
	case t.isPaged:
		off, lim := pageArgs(a)
		n := len(list)
		if off > n {
			off = n
		}
		end := off + lim
		if end > n {
			end = n
		}
		out := map[string]any{"total": n, "offset": off, "items": list[off:end]}
		if end < n {
			out["nextOffset"] = end
		}
		return out, nil
	case total != "":
		n, _ := strconv.Atoi(total)
		return map[string]any{"total": n, "items": list}, nil
	}
	return list, nil
}

func pageArgs(a map[string]any) (offset, limit int) {
	offset = atoiOr(argStr(a, "offset"), 0)
	if offset < 0 {
		offset = 0
	}
	limit = atoiOr(argStr(a, "limit"), 50)
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	return offset, limit
}

// textHas: o filtro "q" das listas paginadas aqui (sem acento e sem caixa) em qualquer um dos campos.
func textHas(m map[string]any, q string, keys ...string) bool {
	q = foldText(q)
	if q == "" {
		return true
	}
	for _, k := range keys {
		if strings.Contains(foldText(fmt.Sprint(m[k])), q) {
			return true
		}
	}
	return false
}

func foldText(s string) string {
	r := strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "é", "e", "ê", "e", "í", "i", "ó", "o", "ô", "o", "õ", "o", "ú", "u", "ç", "c")
	return r.Replace(strings.ToLower(strings.TrimSpace(s)))
}

// render vira o texto que o agente lê.
func renderResult(v any) string {
	switch x := v.(type) {
	case nil:
		return "ok"
	case json.RawMessage:
		if len(x) == 0 {
			return "ok"
		}
		return string(x)
	case []byte:
		return string(x)
	case string:
		return x
	}
	b, err := json.Marshal(v)
	if err != nil {
		return fmt.Sprint(v)
	}
	return string(b)
}

// ---- construtores ----

// api: uma ferramenta que é uma chamada só à rota.
func api(name, title, desc, method, p string, args ...arg) mcpTool {
	return mcpTool{Name: name, Title: title, Description: desc, Method: method, Path: p, Args: args,
		ReadOnly: method == http.MethodGet, run: runAPI}
}

func runAPI(c *mcpCtx, a map[string]any) (any, error) {
	t := c.t
	p, rest, err := fillPath(t, t.Path, a)
	if err != nil {
		return nil, err
	}
	var q url.Values
	var body any
	if t.Method == http.MethodGet || t.Method == http.MethodDelete {
		q = queryOf(rest)
		for k, vs := range t.query {
			q[k] = vs
		}
	} else {
		for k, v := range t.defaults {
			if _, ok := rest[k]; !ok {
				rest[k] = v
			}
		}
		body = rest
	}
	raw, hdr, err := c.call(t.Method, p, q, body)
	if err != nil {
		return nil, err
	}
	if t.hist != nil {
		c.logHist(t.hist, a, raw)
	}
	return c.finish(a, raw, hdr)
}

// merge: editar sem apagar o resto. As rotas de PUT do Kalidash substituem o registro inteiro (campo ausente seria
// apagado), então a ferramenta lê o atual, troca só os campos que vieram e grava tudo de volta.
func merge(name, title, desc, getPath, method, putPath string, args ...arg) mcpTool {
	t := mcpTool{Name: name, Title: title, Description: desc, Method: method, Path: putPath, Args: args}
	t.run = func(c *mcpCtx, a map[string]any) (any, error) {
		t := c.t
		putP, rest, err := fillPath(t, t.Path, a)
		if err != nil {
			return nil, err
		}
		var cur map[string]any
		if t.load != nil {
			cur, err = t.load(c, a)
		} else {
			var getP string
			if getP, _, err = fillPath(t, getPath, a); err == nil {
				err = c.getJSON(getP, nil, &cur)
			}
		}
		if err != nil {
			return nil, err
		}
		if cur == nil {
			return nil, &apiError{http.StatusNotFound, "registro não encontrado"}
		}
		before := map[string]any{}
		for k, v := range cur {
			before[k] = v
		}
		for k, v := range rest {
			cur[k] = v
		}
		if t.fix != nil {
			t.fix(cur, a)
		}
		raw, hdr, err := c.call(t.Method, putP, nil, cur)
		if err != nil {
			return nil, err
		}
		if t.hist != nil {
			c.logEdits(t.hist, before, rest)
		}
		return c.finish(a, raw, hdr)
	}
	return t
}

// opções (devolvem uma cópia: mcpTools é montado uma vez, na subida)

func (t mcpTool) destructive() mcpTool { t.Destructive = true; return t }
func (t mcpTool) openWorld() mcpTool   { t.OpenWorld = true; return t }
func (t mcpTool) needs(scope string) mcpTool {
	t.Scope = scope
	return t
}
func (t mcpTool) withDefaults(d map[string]any) mcpTool { t.defaults = d; return t }
func (t mcpTool) withQuery(q url.Values) mcpTool        { t.query = q; return t }
func (t mcpTool) slimmed(keys ...string) mcpTool        { t.slim = keys; return t }
func (t mcpTool) loader(f func(c *mcpCtx, a map[string]any) (map[string]any, error)) mcpTool {
	t.load = f
	return t
}
func (t mcpTool) fixing(f func(cur, a map[string]any)) mcpTool { t.fix = f; return t }
func (t mcpTool) shaped(f func(a map[string]any, v any) (any, error)) mcpTool {
	t.shape = f
	return t
}
func (t mcpTool) logged(h *mcpHist) mcpTool { t.hist = h; return t }
func (t mcpTool) preparing(f func(a map[string]any) error) mcpTool {
	t.prep = f
	return t
}

// paged: lista inteira na rota, paginada aqui (offset e limit), com filtro opcional por item.
func (t mcpTool) pageable(filter func(a, item map[string]any) bool, extra ...arg) mcpTool {
	t.isPaged = true
	t.filter = filter
	t.Args = append(append(t.Args, extra...),
		local("limit", "integer", "Quantos trazer (1 a 200, padrão 50)."),
		local("offset", "integer", "Pular quantos (para a próxima página use o nextOffset da resposta)."))
	return t
}

// ---- histórico ----

// mcpHist: o registro de CRM que a ferramenta mexe, para a linha do tempo mostrar "Claude · Fulano editou X". A tela
// grava o histórico pelo navegador (historySync.ts); pelo agente quem grava é o servidor, com o nome do agente.
type mcpHist struct {
	Entity  string            // lead, person, company, opportunity
	Kind    string            // create, archive (api) ou "" (merge: uma linha por campo mudado)
	NameKey string            // campo com o nome do registro (name, title)
	IDArg   string            // argumento com o id (archive); create lê o id da resposta
	Labels  map[string]string // campo → rótulo na linha do tempo
}

// mcpWriteChange grava a linha (variável para os testes).
var mcpWriteChange = func(c ChangeDTO) {
	if db == nil || !crmEnabled() {
		return
	}
	writeChange(c)
}

func (c *mcpCtx) actor() string { return firstNonEmpty(c.m.Name, c.m.Email, "Agente") }

func (c *mcpCtx) logHist(h *mcpHist, a map[string]any, raw json.RawMessage) {
	var got map[string]any
	_ = json.Unmarshal(raw, &got)
	id := argStr(a, firstNonEmpty(h.IDArg, "id"))
	if h.Kind == "create" {
		id = fmt.Sprint(got["id"])
	}
	name := fmt.Sprint(firstNonNil(got[h.NameKey], a[h.NameKey], id))
	if id == "" || id == "<nil>" {
		return
	}
	note := map[string]string{"create": "Criado pelo agente", "archive": "Arquivado pelo agente"}[h.Kind]
	mcpWriteChange(ChangeDTO{Actor: c.actor(), Entity: h.Entity, EntityID: id, EntityName: name, Kind: h.Kind, Note: note})
}

func (c *mcpCtx) logEdits(h *mcpHist, before, changed map[string]any) {
	id := fmt.Sprint(before["id"])
	name := fmt.Sprint(firstNonNil(changed[h.NameKey], before[h.NameKey], id))
	keys := make([]string, 0, len(changed))
	for k := range changed {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		from, to := c.histValue(k, before[k]), c.histValue(k, changed[k])
		if from == to {
			continue
		}
		if k == "document" { // CPF/CNPJ nunca vai em texto para o histórico (a ficha mostra mascarado)
			from, to = "", "alterado"
		}
		mcpWriteChange(ChangeDTO{Actor: c.actor(), Entity: h.Entity, EntityID: id, EntityName: name, Kind: "edit",
			Field: firstNonEmpty(h.Labels[k], k), From: clip(from, 500), To: clip(to, 500)})
	}
}

func (c *mcpCtx) histValue(k string, v any) string {
	s := histText(v)
	if s != "" && (k == "stageId" || k == "stage") {
		return c.stageName(s)
	}
	return s
}

func histText(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return x
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	case bool:
		return map[bool]string{true: "Sim", false: "Não"}[x]
	case []any:
		parts := make([]string, 0, len(x))
		for _, it := range x {
			parts = append(parts, histText(it))
		}
		return strings.Join(parts, ", ")
	}
	b, _ := json.Marshal(v)
	return string(b)
}

func firstNonNil(vs ...any) any {
	for _, v := range vs {
		if v != nil && v != "" {
			return v
		}
	}
	return ""
}

// ---- arquivos (upload do blog e dos materiais) ----

const mcpMaxFile = 12 << 20

// fileFrom lê o arquivo de um upload: base64 (dataBase64) ou um endereço (url). O endereço passa pela rota que o
// editor já usa para abrir imagem de fora (/api/blog/image-source: só http/https, sem rede interna, com limite).
// Arquivo que não é imagem precisa vir em base64.
func (c *mcpCtx) fileFrom(a map[string]any, imageOnly bool) (mcpFile, error) {
	name := argStr(a, "fileName")
	if b64 := argStr(a, "dataBase64"); b64 != "" {
		if i := strings.Index(b64, ","); strings.HasPrefix(b64, "data:") && i > 0 {
			b64 = b64[i+1:]
		}
		data, err := base64.StdEncoding.DecodeString(b64)
		if err != nil {
			return mcpFile{}, errors.New("dataBase64 não é base64 válido")
		}
		if len(data) > mcpMaxFile {
			return mcpFile{}, fmt.Errorf("arquivo grande demais pelo MCP (até %d MB)", mcpMaxFile>>20)
		}
		if name == "" {
			return mcpFile{}, errors.New(`informe "fileName" (com a extensão) junto do dataBase64`)
		}
		return mcpFile{Field: "file", Name: name, ContentType: http.DetectContentType(data), Data: data}, nil
	}
	src := argStr(a, "url")
	if src == "" {
		return mcpFile{}, errors.New(`mande "url" (imagem pública) ou "dataBase64" + "fileName"`)
	}
	if !imageOnly {
		return mcpFile{}, errors.New(`por endereço só imagens; para outros arquivos mande "dataBase64" + "fileName"`)
	}
	rec, err := c.do(http.MethodPost, "/api/blog/image-source", nil, map[string]string{"url": src})
	if err != nil {
		return mcpFile{}, err
	}
	if rec.Code >= 400 {
		return mcpFile{}, &apiError{rec.Code, strings.TrimSpace(rec.Body.String())}
	}
	data := rec.Body.Bytes()
	ct := firstNonEmpty(rec.Header().Get("Content-Type"), http.DetectContentType(data))
	if name == "" {
		name = path.Base(strings.SplitN(strings.SplitN(src, "?", 2)[0], "#", 2)[0])
		if !strings.Contains(name, ".") {
			ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}[strings.SplitN(ct, ";", 2)[0]]
			name = "imagem" + firstNonEmpty(ext, ".jpg")
		}
	}
	return mcpFile{Field: "file", Name: name, ContentType: ct, Data: data}, nil
}

package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Condições (SE/E/OU), atraso flexível em minutos/horas/dias e interpolação de variáveis {{...}}
// para as automações de funil (funnel_automations.go).

// stepCondition filtra se um passo deve rodar para o lead ou oportunidade do evento.
type stepCondition struct {
	Field string `json:"field"`
	Op    string `json:"op"`
	Value string `json:"value,omitempty"`
}

// autoEntityContext traz os atributos disponíveis na avaliação de condições e na interpolação de texto.
type autoEntityContext struct {
	Kind         string
	ID           string
	Name         string
	Email        string
	Phone        string
	Origin       string
	SourceName   string
	Status       string // lead: ACTIVE | QUALIFIED | DISCARDED
	PipelineID   string
	PipelineName string
	StageID      string
	StageName    string
	StageKind    string // opportunity: OPEN | WON | LOST
	OwnerID      string
	OwnerName    string
	Priority     string
	CompanyName  string
	ContactName  string
	Value        *float64
	Tags         []string
	CustomData   map[string]any
}

// actionDelayDuration converte o atraso configurado numa stepAction (minutos tem prioridade sobre dias).
func actionDelayDuration(a stepAction) time.Duration {
	if a.DelayMinutes > 0 {
		return time.Duration(a.DelayMinutes) * time.Minute
	}
	if a.DelayDays > 0 {
		return time.Duration(a.DelayDays) * 24 * time.Hour
	}
	return 0
}

// evalStepConditions avalia todas as condições do passo contra o contexto do registro.
// Passos sem condições passam sempre.
func evalStepConditions(s funnelStep, ctx autoEntityContext) bool {
	if len(s.Conditions) == 0 {
		return true
	}
	matchAny := strings.EqualFold(strings.TrimSpace(s.ConditionMatch), "any")
	for _, cond := range s.Conditions {
		ok := evalOneCondition(cond, ctx)
		if matchAny && ok {
			return true
		}
		if !matchAny && !ok {
			return false
		}
	}
	return !matchAny
}

func evalOneCondition(c stepCondition, ctx autoEntityContext) bool {
	field := strings.TrimSpace(c.Field)
	op := strings.ToLower(strings.TrimSpace(c.Op))
	want := strings.TrimSpace(c.Value)

	if field == "tag" || op == "has_tag" {
		has := hasTagCaseInsensitive(ctx.Tags, want)
		switch op {
		case "not_equals", "not_contains":
			return !has
		case "empty":
			return len(ctx.Tags) == 0
		case "not_empty":
			return len(ctx.Tags) > 0
		default:
			return has
		}
	}

	if op == "gt" || op == "gte" || op == "lt" || op == "lte" {
		gotNum, okGot := ctxNumberField(field, ctx)
		wantNum, okWant := parseConditionNumber(want)
		if !okGot || !okWant {
			return false
		}
		switch op {
		case "gt":
			return gotNum > wantNum
		case "gte":
			return gotNum >= wantNum
		case "lt":
			return gotNum < wantNum
		case "lte":
			return gotNum <= wantNum
		}
	}

	got := strings.TrimSpace(ctxStringField(field, ctx))
	gotLow := strings.ToLower(got)
	wantLow := strings.ToLower(want)

	switch op {
	case "equals", "":
		return gotLow == wantLow
	case "not_equals":
		return gotLow != wantLow
	case "contains":
		return wantLow != "" && strings.Contains(gotLow, wantLow)
	case "not_contains":
		return wantLow == "" || !strings.Contains(gotLow, wantLow)
	case "empty":
		return got == ""
	case "not_empty":
		return got != ""
	default:
		return false
	}
}

func hasTagCaseInsensitive(tags []string, want string) bool {
	if want == "" {
		return false
	}
	for _, t := range tags {
		if strings.EqualFold(strings.TrimSpace(t), want) {
			return true
		}
	}
	return false
}

func parseConditionNumber(raw string) (float64, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0, false
	}
	if v, ok := parseMoney(s, false); ok && v != nil {
		return *v, true
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(s, ",", "."), 64)
	if err != nil {
		return 0, false
	}
	return f, true
}

func ctxNumberField(field string, ctx autoEntityContext) (float64, bool) {
	switch strings.ToLower(field) {
	case "value", "valor", "estimatedvalue":
		if ctx.Value == nil {
			return 0, false
		}
		return *ctx.Value, true
	default:
		raw := ctxStringField(field, ctx)
		return parseConditionNumber(raw)
	}
}

func ctxStringField(field string, ctx autoEntityContext) string {
	switch strings.ToLower(field) {
	case "sourcename", "fonte":
		return ctx.SourceName
	case "origin", "origem":
		return ctx.Origin
	case "value", "valor", "estimatedvalue":
		if ctx.Value == nil {
			return ""
		}
		return fmt.Sprintf("%.2f", *ctx.Value)
	case "email":
		return ctx.Email
	case "priority", "prioridade":
		return ctx.Priority
	case "owner", "responsavel":
		if ctx.OwnerName != "" {
			return ctx.OwnerName
		}
		return ctx.OwnerID
	case "company", "empresa":
		return ctx.CompanyName
	case "stage", "etapa":
		if ctx.StageName != "" {
			return ctx.StageName
		}
		return ctx.StageID
	case "pipeline", "funil":
		if ctx.PipelineName != "" {
			return ctx.PipelineName
		}
		return ctx.PipelineID
	case "utm_source", "utm_campaign", "utm_medium", "utm_content", "utm_term":
		return lookupCustomValue(ctx.CustomData, strings.ToLower(field))
	default:
		key := field
		if strings.HasPrefix(strings.ToLower(key), "custom.") {
			key = key[len("custom."):]
		}
		return lookupCustomValue(ctx.CustomData, key)
	}
}

func lookupCustomValue(custom map[string]any, key string) string {
	if len(custom) == 0 || key == "" {
		return ""
	}
	if v := lookupMapCaseInsensitive(custom, key); v != "" {
		return v
	}
	for _, nested := range []string{"attribution", "utms", "firstTouch", "formAnswers", "answers"} {
		raw, ok := custom[nested]
		if !ok || raw == nil {
			continue
		}
		switch sub := raw.(type) {
		case map[string]any:
			if v := lookupMapCaseInsensitive(sub, key); v != "" {
				return v
			}
		case []any:
			if v := lookupFormAnswersSlice(sub, key); v != "" {
				return v
			}
		}
	}
	return ""
}

// lookupFormAnswersSlice lê respostas no formato gravado pelo site: [{key, label, value}].
func lookupFormAnswersSlice(items []any, key string) string {
	for _, item := range items {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		k := strings.TrimSpace(anyToString(m["key"]))
		lbl := strings.TrimSpace(anyToString(m["label"]))
		if (k != "" && strings.EqualFold(k, key)) || (lbl != "" && strings.EqualFold(lbl, key)) {
			if v := anyToString(m["value"]); v != "" {
				return v
			}
		}
	}
	return ""
}

func lookupMapCaseInsensitive(m map[string]any, key string) string {
	if raw, ok := m[key]; ok {
		return anyToString(raw)
	}
	for k, raw := range m {
		if strings.EqualFold(k, key) {
			return anyToString(raw)
		}
	}
	return ""
}

func anyToString(v any) string {
	if v == nil {
		return ""
	}
	switch x := v.(type) {
	case string:
		return x
	case float64:
		if x == float64(int64(x)) {
			return strconv.FormatInt(int64(x), 10)
		}
		return strconv.FormatFloat(x, 'f', -1, 64)
	case bool:
		if x {
			return "true"
		}
		return "false"
	default:
		b, err := json.Marshal(x)
		if err != nil {
			return ""
		}
		return string(b)
	}
}

var autoVarRe = regexp.MustCompile(`\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}`)

// renderAutoTemplate substitui placeholders {{...}} usando os dados do registro.
// Variáveis desconhecidas ou vazias viram "" (não deixa {{...}} cru no título/nota).
func renderAutoTemplate(tmpl string, ctx autoEntityContext) string {
	if !strings.Contains(tmpl, "{{") {
		return tmpl
	}
	return autoVarRe.ReplaceAllStringFunc(tmpl, func(match string) string {
		sub := autoVarRe.FindStringSubmatch(match)
		if len(sub) < 2 {
			return ""
		}
		return resolveAutoVar(sub[1], ctx)
	})
}

func resolveAutoVar(name string, ctx autoEntityContext) string {
	switch strings.ToLower(strings.TrimSpace(name)) {
	// primeiro_nome e oportunidade só existiam no mapa de e-mail (autoEmailVars). Sem eles aqui, título de tarefa,
	// nota, notificação e corpo de webhook saíam com buraco no lugar da variável que o guia do MCP documenta.
	case "primeiro_nome":
		display := firstNonEmpty(strings.TrimSpace(ctx.Name), strings.TrimSpace(ctx.ContactName))
		if ctx.Kind == "opportunity" {
			// Em oportunidade o nome é o título do negócio: a saudação vem do contato.
			display = firstNonEmpty(strings.TrimSpace(ctx.ContactName), strings.TrimSpace(ctx.Name))
		}
		first, _, _ := strings.Cut(display, " ")
		return first
	case "oportunidade":
		if ctx.Kind != "opportunity" {
			return ""
		}
		return ctx.Name
	case "lead.nome", "oportunidade.nome", "nome":
		if ctx.Name != "" {
			return ctx.Name
		}
		return ctx.ContactName
	case "contato", "contato.nome":
		if ctx.ContactName != "" {
			return ctx.ContactName
		}
		return ctx.Name
	case "email", "lead.email":
		return ctx.Email
	case "telefone", "lead.telefone", "phone":
		return ctx.Phone
	case "empresa", "empresa.nome":
		return ctx.CompanyName
	case "origem":
		return ctx.Origin
	case "fonte", "lead.fonte":
		return ctx.SourceName
	case "valor":
		if ctx.Value == nil {
			return ""
		}
		return formatBRL(*ctx.Value)
	case "etapa":
		return firstNonEmpty(ctx.StageName, ctx.StageID)
	case "funil", "pipeline":
		return firstNonEmpty(ctx.PipelineName, ctx.PipelineID)
	case "responsavel":
		return firstNonEmpty(ctx.OwnerName, ctx.OwnerID)
	case "prioridade":
		return ctx.Priority
	case "utm_source", "utm_campaign", "utm_medium", "utm_content", "utm_term":
		return lookupCustomValue(ctx.CustomData, strings.ToLower(strings.TrimSpace(name)))
	default:
		if strings.HasPrefix(strings.ToLower(name), "custom.") {
			return lookupCustomValue(ctx.CustomData, name[len("custom."):])
		}
		return ""
	}
}

// loadAutoEntityContext busca no MySQL os dados do lead ou oportunidade para condições e templates.
func loadAutoEntityContext(kind, id string) autoEntityContext {
	ctx := autoEntityContext{Kind: kind, ID: id}
	if db == nil || id == "" {
		return ctx
	}
	if kind == "lead" {
		var phone, email, origin, source, status, pipelineID, pipelineName, stageID, stageName, ownerID, ownerName, companyName, tags, custom sql.NullString
		var value sql.NullFloat64
		err := db.QueryRow(`SELECT l.name, l.email, l.phone, l.origin, l.sourceName, l.status, l.pipelineId, l.stageId, l.ownerMemberId, l.estimatedValue, l.tags, l.customData,
				p.name, s.name, co.name, tm.name
			FROM `+leadTbl+` l
			LEFT JOIN Pipeline p ON p.id = l.pipelineId
			LEFT JOIN PipelineStage s ON s.id = l.stageId
			LEFT JOIN Company co ON co.id = l.companyId
			LEFT JOIN TeamMember tm ON tm.id = l.ownerMemberId
			WHERE l.id = ?`, id).Scan(
			&ctx.Name, &email, &phone, &origin, &source, &status, &pipelineID, &stageID, &ownerID, &value, &tags, &custom,
			&pipelineName, &stageName, &companyName, &ownerName,
		)
		if err != nil {
			return ctx
		}
		ctx.Email, ctx.Phone = email.String, phone.String
		ctx.Origin, ctx.SourceName, ctx.Status = origin.String, source.String, strings.ToUpper(strings.TrimSpace(status.String))
		ctx.PipelineID, ctx.PipelineName = pipelineID.String, pipelineName.String
		ctx.StageID, ctx.StageName = stageID.String, stageName.String
		ctx.OwnerID, ctx.OwnerName = ownerID.String, ownerName.String
		ctx.CompanyName = companyName.String
		ctx.ContactName = ctx.Name
		if value.Valid {
			v := value.Float64
			ctx.Value = &v
		}
		ctx.Tags = decodeJSON([]byte(tags.String), []string{})
		if custom.Valid && custom.String != "" {
			_ = json.Unmarshal([]byte(custom.String), &ctx.CustomData)
		}
		return ctx
	}

	// Oportunidade
	var pipelineID, pipelineName, stageID, stageName, stageKind, ownerID, ownerName, priority, tags sql.NullString
	var cName, cEmail, cPhone, coName sql.NullString
	var value sql.NullFloat64
	err := db.QueryRow(`SELECT o.title, o.value, o.stage, o.pipelineId, o.priority, o.ownerMemberId, o.tags,
			c.name, c.email, c.phone, co.name, s.name, s.kind, p.name, tm.name
		FROM Opportunity o
		LEFT JOIN Contact c ON c.id = o.contactId
		LEFT JOIN Company co ON co.id = o.companyId
		LEFT JOIN PipelineStage s ON s.id = o.stage
		LEFT JOIN Pipeline p ON p.id = COALESCE(o.pipelineId, s.pipelineId)
		LEFT JOIN TeamMember tm ON tm.id = o.ownerMemberId
		WHERE o.id = ?`, id).Scan(
		&ctx.Name, &value, &stageID, &pipelineID, &priority, &ownerID, &tags,
		&cName, &cEmail, &cPhone, &coName, &stageName, &stageKind, &pipelineName, &ownerName,
	)
	if err != nil {
		return ctx
	}
	ctx.PipelineID, ctx.PipelineName = pipelineID.String, pipelineName.String
	ctx.StageID, ctx.StageName, ctx.StageKind = stageID.String, stageName.String, strings.ToUpper(strings.TrimSpace(stageKind.String))
	ctx.Priority = priority.String
	ctx.OwnerID, ctx.OwnerName = ownerID.String, ownerName.String
	ctx.ContactName, ctx.Email, ctx.Phone = cName.String, cEmail.String, cPhone.String
	ctx.CompanyName = coName.String
	if value.Valid {
		v := value.Float64
		ctx.Value = &v
	}
	ctx.Tags = decodeJSON([]byte(tags.String), []string{})

	// Colunas de origem em Opportunity (adicionadas por ensureOpportunityOriginColumns; falha em silêncio em bancos antigos).
	var srcName, origin, custom sql.NullString
	if db.QueryRow(`SELECT sourceName, origin, customData FROM Opportunity WHERE id = ?`, id).Scan(&srcName, &origin, &custom) == nil {
		ctx.SourceName = srcName.String
		ctx.Origin = origin.String
		if custom.Valid && custom.String != "" {
			_ = json.Unmarshal([]byte(custom.String), &ctx.CustomData)
		}
	}
	return ctx
}

// autoEmailVars monta o mapa de variáveis em minúsculas para os modelos de e-mail (text.Render escapa HTML no corpo).
func autoEmailVars(ctx autoEntityContext, recipientName, entityName string) map[string]string {
	displayName := firstNonEmpty(strings.TrimSpace(recipientName), strings.TrimSpace(ctx.ContactName), strings.TrimSpace(ctx.Name))
	firstName, _, _ := strings.Cut(displayName, " ")
	vars := map[string]string{
		"nome":          displayName,
		"lead.nome":     displayName,
		"primeiro_nome": firstName,
		"contato":       firstNonEmpty(ctx.ContactName, displayName),
		"email":         ctx.Email,
		"telefone":      ctx.Phone,
		"empresa":       ctx.CompanyName,
		"origem":        ctx.Origin,
		"fonte":         ctx.SourceName,
		"etapa":         firstNonEmpty(ctx.StageName, ctx.StageID),
		"funil":         firstNonEmpty(ctx.PipelineName, ctx.PipelineID),
		"responsavel":   firstNonEmpty(ctx.OwnerName, ctx.OwnerID),
		"prioridade":    ctx.Priority,
		"utm_source":    lookupCustomValue(ctx.CustomData, "utm_source"),
		"utm_campaign":  lookupCustomValue(ctx.CustomData, "utm_campaign"),
		"utm_medium":    lookupCustomValue(ctx.CustomData, "utm_medium"),
		"utm_content":   lookupCustomValue(ctx.CustomData, "utm_content"),
		"utm_term":      lookupCustomValue(ctx.CustomData, "utm_term"),
	}
	if ctx.Value != nil {
		vars["valor"] = formatBRL(*ctx.Value)
	}
	if ctx.Kind == "opportunity" {
		vars["oportunidade"] = firstNonEmpty(entityName, ctx.Name)
	}
	// Campos personalizados e respostas do formulário (custom.<chave> e <chave> se não colidir com padrão).
	putCustom := func(rawKey string, val string) {
		k := strings.ToLower(strings.TrimSpace(rawKey))
		if k == "" || val == "" {
			return
		}
		vars["custom."+k] = val
		if _, exists := vars[k]; !exists {
			vars[k] = val
		}
	}
	for k, v := range ctx.CustomData {
		switch x := v.(type) {
		case string, float64, bool:
			putCustom(k, anyToString(x))
		case []any:
			if strings.EqualFold(k, "formAnswers") || strings.EqualFold(k, "answers") {
				for _, item := range x {
					m, ok := item.(map[string]any)
					if !ok {
						continue
					}
					val := anyToString(m["value"])
					putCustom(anyToString(m["key"]), val)
				}
			}
		case map[string]any:
			if strings.EqualFold(k, "formAnswers") || strings.EqualFold(k, "answers") {
				for fk, fv := range x {
					putCustom(fk, anyToString(fv))
				}
			}
		}
	}
	return vars
}

// evaluateJobStillWanted decide na hora da execução se um AutomationJob ainda faz sentido ou deve ser CANCELED.
// Padrão idêntico ao stillWanted do EmailJob (internal/automations): evita mandar follow-up para lead já qualificado,
// oportunidade já fechada ou regra pausada enquanto o job esperava na fila.
func evaluateJobStillWanted(j autoJob, step funnelStep, stepFound bool, ctx autoEntityContext) string {
	if !stepFound {
		return "Cancelado: a regra foi removida antes da execução"
	}
	if !step.Enabled {
		return "Cancelado: a regra foi pausada antes da execução"
	}
	// Ação agendada (runAt > createdAt): reavalia condições no momento real de rodar (mesmo com cancelOnAdvance=false).
	if len(step.Conditions) > 0 && j.RunAt.After(j.CreatedAt) && !evalStepConditions(step, ctx) {
		return "Cancelado: as condições da regra não batem mais"
	}
	if !step.shouldCancelOnAdvance() {
		return ""
	}
	if j.EntityKind == "lead" {
		if ctx.Status == "QUALIFIED" && j.Event != "lead.qualificado" {
			return "Cancelado: o lead já foi qualificado"
		}
		if ctx.Status == "DISCARDED" && j.Event != "lead.descartado" {
			return "Cancelado: o lead já foi descartado"
		}
	}
	if j.EntityKind == "opportunity" {
		// O próprio evento pode ter levado a oportunidade ao ganho ou à perda (webhook "compra paga → Ganho", mudou para
		// Ganho): enquanto ela segue na etapa do evento, a ação ainda vale.
		sameStage := j.StageID != "" && j.StageID == ctx.StageID
		if !sameStage && ctx.StageKind == "WON" && j.Event != "oportunidade.ganha" {
			return "Cancelado: a oportunidade já foi ganha"
		}
		if !sameStage && ctx.StageKind == "LOST" && j.Event != "oportunidade.perdida" {
			return "Cancelado: a oportunidade já foi perdida"
		}
		if step.StageID != "" && ctx.StageID != "" && ctx.StageID != step.StageID {
			return "Cancelado: a oportunidade saiu da etapa da regra"
		}
	}
	return ""
}

// jsonEscapeValue escapa um texto como conteúdo seguro de string JSON (sem as aspas externas).
func jsonEscapeValue(val string) string {
	b, err := json.Marshal(val)
	if err != nil || len(b) < 2 {
		return ""
	}
	return string(b[1 : len(b)-1])
}

// validateJSONTemplate valida se um template JSON (com placeholders {{...}}) produz JSON válido.
func validateJSONTemplate(tmpl string) error {
	trimmed := strings.TrimSpace(tmpl)
	if trimmed == "" {
		return nil
	}
	if len(trimmed) > 16<<10 {
		return fmt.Errorf("corpo JSON longo demais (até 16 KB)")
	}
	probe := autoVarRe.ReplaceAllString(trimmed, "x")
	if !json.Valid([]byte(probe)) {
		return fmt.Errorf("corpo JSON inválido: verifique aspas e chaves (use \"{{variavel}}\" dentro de aspas)")
	}
	return nil
}

// renderAutoJSONTemplate substitui {{...}} escapando cada valor para JSON seguro e valida o resultado.
func renderAutoJSONTemplate(tmpl string, ctx autoEntityContext) ([]byte, error) {
	trimmed := strings.TrimSpace(tmpl)
	if trimmed == "" {
		return nil, fmt.Errorf("template JSON vazio")
	}
	rendered := autoVarRe.ReplaceAllStringFunc(trimmed, func(match string) string {
		sub := autoVarRe.FindStringSubmatch(match)
		if len(sub) < 2 {
			return ""
		}
		return jsonEscapeValue(resolveAutoVar(sub[1], ctx))
	})
	out := []byte(rendered)
	if !json.Valid(out) {
		return nil, fmt.Errorf("o corpo JSON gerado não é válido")
	}
	return out, nil
}

var reservedCustomKeys = map[string]bool{
	"attribution":      true,
	"formanswers":      true,
	"answers":          true,
	"utms":             true,
	"firsttouch":       true,
	"lastsubmission":   true,
	"lastsubmissionat": true,
	"submissions":      true,
}

// mergeCustomField grava uma chave em customData sem sobrescrever atribuição, UTMs ou respostas de formulário.
func mergeCustomField(existing map[string]any, rawKey, rawValue string) (map[string]any, error) {
	key := strings.TrimSpace(rawKey)
	if key == "" {
		return nil, fmt.Errorf("informe a chave do campo personalizado")
	}
	if len(key) > 80 {
		return nil, fmt.Errorf("chave do campo longa demais")
	}
	if reservedCustomKeys[strings.ToLower(key)] {
		return nil, fmt.Errorf("a chave %q é reservada pelo sistema e não pode ser sobrescrita", key)
	}
	merged := map[string]any{}
	for k, v := range existing {
		merged[k] = v
	}
	merged[key] = strings.TrimSpace(rawValue)
	return merged, nil
}

// selectStepsToEnqueue filtra os passos que passam nas condições na ordem configurada e respeita StopAfterMatch.
func selectStepsToEnqueue(steps []funnelStep, evalCond func(funnelStep) bool) []funnelStep {
	var chosen []funnelStep
	for _, s := range steps {
		if len(s.Conditions) > 0 && !evalCond(s) {
			continue
		}
		chosen = append(chosen, s)
		if s.StopAfterMatch {
			break
		}
	}
	return chosen
}

// formatBRL escreve o valor como a equipe lê na tela e no CRM — R$ 12.000,00, não R$ 12000.00. Usado nas variáveis
// {{valor}} de tarefas, notas, notificações e e-mails, que saem para a equipe do cliente.
func formatBRL(v float64) string {
	neg := v < 0
	if neg {
		v = -v
	}
	whole, dec, _ := strings.Cut(fmt.Sprintf("%.2f", v), ".")
	var b strings.Builder
	for i := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteByte(whole[i])
	}
	out := "R$ " + b.String() + "," + dec
	if neg {
		return "-" + out
	}
	return out
}

package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

// Simulador (dry-run) de regras de automação: avalia gatilho, etapa, condições e interpolação {{...}}
// sem gravar nada em AutomationJob, Task, Note ou TeamNotification.

type dryRunRequest struct {
	PipelineID string     `json:"pipelineId"`
	Step       funnelStep `json:"step"`
	EntityKind string     `json:"entityKind"`
	EntityID   string     `json:"entityId"`
}

type dryRunConditionResult struct {
	Field  string `json:"field"`
	Op     string `json:"op"`
	Value  string `json:"value,omitempty"`
	Actual string `json:"actual"`
	Passed bool   `json:"passed"`
}

type dryRunActionResult struct {
	ActionID       string `json:"actionId"`
	Label          string `json:"label"`
	Status         string `json:"status"` // WOULD_RUN | SKIPPED | WARNING
	Delay          string `json:"delay"`
	RenderedDetail string `json:"renderedDetail"`
	Note           string `json:"note,omitempty"`
}

type dryRunResult struct {
	WillRun           bool                    `json:"willRun"`
	TriggerSupported  bool                    `json:"triggerSupported"`
	StageMatched      bool                    `json:"stageMatched"`
	ConditionsMatched bool                    `json:"conditionsMatched"`
	Reason            string                  `json:"reason,omitempty"`
	EntityName        string                  `json:"entityName"`
	Conditions        []dryRunConditionResult `json:"conditions"`
	Actions           []dryRunActionResult    `json:"actions"`
}

func formatStepActionDelay(a stepAction) string {
	if a.DelayMinutes > 0 {
		if a.DelayMinutes%1440 == 0 {
			return fmt.Sprintf("+%dd", a.DelayMinutes/1440)
		}
		if a.DelayMinutes%60 == 0 {
			return fmt.Sprintf("+%dh", a.DelayMinutes/60)
		}
		return fmt.Sprintf("+%dmin", a.DelayMinutes)
	}
	if a.DelayDays > 0 {
		return fmt.Sprintf("+%dd", a.DelayDays)
	}
	return "Imediato"
}

func simulateStep(s funnelStep, ctx autoEntityContext, emailOn bool) dryRunResult {
	res := dryRunResult{
		TriggerSupported: serverEvents[s.TriggerID],
		StageMatched:     s.StageID == "" || s.StageID == ctx.StageID,
		EntityName:       firstNonEmpty(ctx.Name, ctx.ID, "Registro"),
		Conditions:       make([]dryRunConditionResult, 0, len(s.Conditions)),
		Actions:          make([]dryRunActionResult, 0, len(s.Actions)),
	}

	for _, c := range s.Conditions {
		actual := ctxStringField(c.Field, ctx)
		if strings.TrimSpace(c.Field) == "tag" || strings.EqualFold(strings.TrimSpace(c.Op), "has_tag") {
			actual = strings.Join(ctx.Tags, ", ")
		}
		res.Conditions = append(res.Conditions, dryRunConditionResult{
			Field:  c.Field,
			Op:     c.Op,
			Value:  c.Value,
			Actual: actual,
			Passed: evalOneCondition(c, ctx),
		})
	}
	res.ConditionsMatched = evalStepConditions(s, ctx)

	fieldBlocked := s.OnlyIfEmpty || s.FieldKey != ""
	var runnableActions int
	for _, a := range s.Actions {
		label := firstNonEmpty(serverActions[a.ActionID], a.ActionID)
		rendered := renderAutoTemplate(a.Detail, ctx)
		item := dryRunActionResult{
			ActionID:       a.ActionID,
			Label:          label,
			Status:         "WOULD_RUN",
			Delay:          formatStepActionDelay(a),
			RenderedDetail: rendered,
		}
		switch {
		case serverActions[a.ActionID] == "":
			item.Status = "SKIPPED"
			item.Note = "Ação ainda não suportada no servidor."
		case opportunityOnly[a.ActionID] && ctx.Kind != "opportunity":
			item.Status = "SKIPPED"
			item.Note = "Ação vale apenas para oportunidades."
		case a.ActionID == "email.enviar" && !emailOn:
			item.Status = "WARNING"
			item.Note = "Envio automático de e-mail desligado neste servidor (EMAIL_AUTOMATIONS)."
			runnableActions++
		case a.ActionID == "responsavel.atribuir" && (strings.EqualFold(strings.TrimSpace(rendered), "__round_robin__") || strings.EqualFold(strings.TrimSpace(rendered), "rodizio")):
			item.RenderedDetail = "Rodízio do funil (próximo vendedor ativo)"
			runnableActions++
		case a.ActionID == "campo.definir":
			k, v, ok := strings.Cut(rendered, "|")
			if !ok || strings.TrimSpace(k) == "" {
				item.Status = "WARNING"
				item.Note = "Informe a chave e o valor do campo personalizado."
			} else if reservedCustomKeys[strings.ToLower(strings.TrimSpace(k))] {
				item.Status = "WARNING"
				item.Note = "Chave reservada pelo sistema."
			} else {
				item.RenderedDetail = strings.TrimSpace(k) + " = " + strings.TrimSpace(v)
				runnableActions++
			}
		case a.ActionID == "webhook.chamar" && (strings.HasPrefix(strings.TrimSpace(rendered), "wh:") || strings.HasPrefix(strings.TrimSpace(rendered), "wh_")):
			hookID := strings.TrimPrefix(strings.TrimSpace(rendered), "wh:")
			if db != nil {
				var name string
				if db.QueryRow(`SELECT name FROM OutboundWebhook WHERE id = ?`, hookID).Scan(&name) == nil && name != "" {
					item.RenderedDetail = "Destino: " + name + " (headers cifrados + HMAC)"
				}
			}
			runnableActions++
		case a.ActionID == "oportunidade.abrir":
			destPipe, destStage, _ := strings.Cut(strings.TrimSpace(rendered), "|")
			destPipe, destStage = strings.TrimSpace(destPipe), strings.TrimSpace(destStage)
			if destPipe == "" {
				item.Status = "WARNING"
				item.Note = "Escolha o funil de destino nesta ação (ex.: Pós-venda)."
			} else if ctx.PipelineID != "" && destPipe == ctx.PipelineID {
				item.Status = "WARNING"
				item.Note = "O funil de destino é o mesmo desta regra; escolha outro funil."
			} else {
				if db != nil {
					pName := firstNonEmpty(pipelineName(destPipe), destPipe)
					if destStage != "" {
						item.RenderedDetail = pName + " → " + firstNonEmpty(stageName(destStage), destStage)
					} else {
						item.RenderedDetail = pName + " (primeira etapa aberta)"
					}
				}
				runnableActions++
			}
		default:
			runnableActions++
		}
		res.Actions = append(res.Actions, item)
	}

	switch {
	case !s.Enabled:
		res.Reason = "A regra está pausada."
	case !res.TriggerSupported:
		res.Reason = fmt.Sprintf("O gatilho %q não roda no servidor.", s.TriggerID)
	case fieldBlocked:
		res.Reason = "Condições de campo antigas (campo.mudou / só se vazio) não rodam no servidor."
	case !res.StageMatched:
		res.Reason = "O registro está em outra etapa."
	case !res.ConditionsMatched:
		res.Reason = "As condições configuradas não bateram com este registro."
	case len(s.Actions) == 0:
		res.Reason = "Nenhuma ação configurada."
	case runnableActions == 0:
		res.Reason = "Nenhuma das ações desta regra executa para este tipo de registro."
	default:
		res.WillRun = true
	}

	return res
}

// POST /api/automations/dry-run: simula uma regra contra um registro real sem gravar nada.
func handleAutomationDryRun(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	var req dryRunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido para simulação"})
		return
	}
	kind := strings.ToLower(strings.TrimSpace(req.EntityKind))
	if kind != "lead" && kind != "opportunity" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "entityKind deve ser lead ou opportunity"})
		return
	}
	ctx := loadAutoEntityContext(kind, strings.TrimSpace(req.EntityID))
	if req.EntityID != "" && db != nil && ctx.Name == "" {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "registro não encontrado para simulação"})
		return
	}
	if ctx.PipelineID == "" {
		ctx.PipelineID = req.PipelineID
	}
	writeJSON(w, http.StatusOK, simulateStep(req.Step, ctx, emailAutomationsEnabled()))
}

package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	"kalidash-logs/internal/automations"
	"kalidash-logs/internal/platform/env"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/outbox"
	"kalidash-logs/internal/platform/text"
)

// Automações de funil no servidor. Os "passos de ciclo de vida" de cada funil (Pipeline.config.steps, editados nas
// configurações do funil e nos templates) ligam um evento a ações. Antes eles só rodavam no navegador, com o admin
// aberto (shared/lib/events.ts); agora o servidor os executa:
//
//   evento (mover, criar oportunidade, webhook de entrada...)  →  um AutomationJob por ação  →  worker (goroutine)
//
// Cada ação vira uma linha na fila (MySQL, mesmo padrão do outbox dos e-mails): atraso em dias vira runAt, falha
// temporária tenta de novo, e a tela Automações → Execuções lê esta tabela. Uma vez por ação, registro, evento e
// etapa (chave única): voltar para a mesma etapa, clique duplo ou o mesmo webhook duas vezes não repetem a ação.
//
// Eventos que o servidor emite: lead.criado, oportunidade.criada, oportunidade.mudou_de_etapa, oportunidade.ganha,
// oportunidade.perdida. Ações que o servidor executa: serverActions abaixo; as outras ficam registradas como
// "não roda no servidor" (continuam só no navegador).
//
// Liga com WORKFLOW_API=1 e CRM_API=1 (os funis e as oportunidades precisam estar no servidor). FUNNEL_AUTOMATIONS=0
// desliga só esta parte.

func funnelAutomationsEnabled() bool {
	if v := strings.ToLower(strings.TrimSpace(os.Getenv("FUNNEL_AUTOMATIONS"))); v == "0" || v == "false" || v == "off" {
		return false
	}
	return workflowEnabled() && crmEnabled()
}

const automationJobSchema = `
CREATE TABLE IF NOT EXISTS AutomationJob (
	id VARCHAR(64) PRIMARY KEY,
	pipelineId VARCHAR(64) NOT NULL,
	pipelineName VARCHAR(160) NOT NULL DEFAULT '',
	stepId VARCHAR(64) NOT NULL,
	stepName VARCHAR(160) NOT NULL DEFAULT '',
	actionId VARCHAR(40) NOT NULL,
	detail VARCHAR(500) NOT NULL DEFAULT '',
	event VARCHAR(64) NOT NULL,
	stageId VARCHAR(128) NOT NULL DEFAULT '',
	entityKind VARCHAR(16) NOT NULL,
	entityId VARCHAR(64) NOT NULL,
	entityName VARCHAR(255) NOT NULL DEFAULT '',
	depth INT NOT NULL DEFAULT 0,
	status VARCHAR(12) NOT NULL,
	attempts INT NOT NULL DEFAULT 0,
	runAt DATETIME NOT NULL,
	lockedAt DATETIME NULL,
	result VARCHAR(500) NOT NULL DEFAULT '',
	lastError VARCHAR(500) NOT NULL DEFAULT '',
	idempotencyKey VARCHAR(255) NOT NULL,
	createdAt DATETIME NOT NULL,
	doneAt DATETIME NULL,
	UNIQUE KEY uq_autojob_idem (idempotencyKey),
	INDEX idx_autojob_due (status, runAt),
	INDEX idx_autojob_created (createdAt),
	INDEX idx_autojob_entity (entityKind, entityId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func ensureFunnelAutomationSchema() {
	for _, stmt := range splitStatements(automationJobSchema) {
		if _, err := db.Exec(stmt); err != nil {
			log.Fatalf("❌ Erro ao criar a fila das automações de funil: %v", err)
		}
	}
	log.Println("✅ Fila das automações de funil pronta (AutomationJob)")
}

// ---- passos (o JSON espelha apps/admin/src/shared/domain.ts: Step, StepAction) ----

type stepAction struct {
	ID           string `json:"id"`
	ActionID     string `json:"actionId"`
	Detail       string `json:"detail"`
	DelayDays    int    `json:"delayDays"`
	DelayMinutes int    `json:"delayMinutes,omitempty"`
}

type funnelStep struct {
	ID              string          `json:"id"`
	Key             string          `json:"key"`
	Phase           string          `json:"phase"`
	Name            string          `json:"name"`
	TriggerID       string          `json:"triggerId"`
	StageID         string          `json:"stageId,omitempty"`
	WebhookID       string          `json:"webhookId,omitempty"` // só em webhook.recebido: vazio = qualquer webhook do funil
	FieldKey        string          `json:"fieldKey,omitempty"`
	OnlyIfEmpty     bool            `json:"onlyIfEmpty,omitempty"`
	ConditionMatch  string          `json:"conditionMatch,omitempty"`
	Conditions      []stepCondition `json:"conditions,omitempty"`
	CancelOnAdvance *bool           `json:"cancelOnAdvance,omitempty"`
	StopAfterMatch  bool            `json:"stopAfterMatch,omitempty"`
	Actions         []stepAction    `json:"actions"`
	Enabled         bool            `json:"enabled"`
}

func (s funnelStep) shouldCancelOnAdvance() bool {
	return s.CancelOnAdvance == nil || *s.CancelOnAdvance
}

// funnelEvent é o que aconteceu num registro de um funil.
type funnelEvent struct {
	Event          string
	PipelineID     string
	StageID        string // etapa em que o registro está (ou entrou)
	EntityKind     string // opportunity | lead
	EntityID       string
	EntityName     string
	Depth          int    // 0 = pessoa ou webhook; cada automação que dispara outra soma 1
	OccurrenceKey  string // preenchido em eventos repetíveis (ex.: lead.novo_envio) com janela anti-clique-duplo
	WebhookID      string // webhook de entrada que disparou (webhook.recebido)
	SourceOverride string // fonte do envio atual em re-engajamento, sem sobrescrever o 1º toque do lead
}

// maxAutomationDepth corta cadeias (funil A abre em B, que abre em A...): a partir daqui o evento não dispara nada.
const maxAutomationDepth = 3

// serverActions são as ações que o servidor sabe executar.
var serverActions = map[string]string{
	"email.enviar":         "Enviar e-mail com um modelo",
	"webhook.chamar":       "Chamar webhook",
	"tarefa.criar":         "Criar tarefa",
	"tarefa.concluir":      "Concluir tarefa",
	"oportunidade.mover":   "Mover de etapa",
	"oportunidade.abrir":   "Abrir oportunidade em outro funil",
	"tag.adicionar":        "Adicionar tag",
	"tag.remover":          "Remover tag",
	"responsavel.atribuir": "Atribuir responsável",
	"ciclo.definir":        "Definir ciclo de vida",
	"notificar.equipe":     "Notificar alguém da equipe",
	"nota.criar":           "Registrar nota no histórico",
	"prioridade.definir":   "Definir prioridade",
	"campo.definir":        "Definir campo personalizado",
}

// opportunityOnly: ações que só fazem sentido numa oportunidade.
var opportunityOnly = map[string]bool{"oportunidade.mover": true, "oportunidade.abrir": true, "prioridade.definir": true}

// serverEvents: eventos que o servidor emite (os outros passos seguem só no navegador).
// 10/12/2026: lead.qualificado e lead.descartado saíram da fachada — os dois momentos já eram conhecidos pelo
// servidor (qualifyTx e a troca de status em logLeadStatusChange), só não viravam gatilho.
var serverEvents = map[string]bool{
	"lead.criado": true, "lead.novo_envio": true, "lead.qualificado": true, "lead.descartado": true, "lead.sem_contato": true,
	"oportunidade.criada": true, "oportunidade.mudou_de_etapa": true,
	"oportunidade.ganha": true, "oportunidade.perdida": true, "oportunidade.parada": true,
	"webhook.recebido": true,
}

// matchingSteps escolhe os passos que rodam para o evento: ligados, do mesmo gatilho, com a condição de etapa
// atendida e sem repetir o mesmo passo do template (fase:chave), como o motor do navegador.
func matchingSteps(steps []funnelStep, ev funnelEvent) []funnelStep {
	var out []funnelStep
	seen := map[string]bool{}
	for _, s := range steps {
		if !s.Enabled || s.TriggerID != ev.Event {
			continue
		}
		if s.StageID != "" && s.StageID != ev.StageID {
			continue
		}
		if s.WebhookID != "" && s.WebhookID != ev.WebhookID {
			continue
		}
		if s.OnlyIfEmpty || s.FieldKey != "" {
			continue // condições de campo (campo.mudou, "só se vazio") ainda são só do navegador
		}
		dedupe := s.Phase + ":" + s.Key
		if s.Key != "" && seen[dedupe] {
			continue
		}
		seen[dedupe] = true
		out = append(out, s)
	}
	return out
}

// jobKey é a idempotência de uma ação: a mesma ação, no mesmo registro, pelo mesmo evento e etapa, roda uma vez.
// Eventos repetíveis (como lead.novo_envio) trazem OccurrenceKey com janela anti-clique-duplo.
func jobKey(pipelineID string, s funnelStep, a stepAction, ev funnelEvent) string {
	parts := []string{pipelineID, s.ID, a.ID, ev.Event, ev.StageID, ev.EntityKind, ev.EntityID}
	if ev.OccurrenceKey != "" {
		parts = append(parts, ev.OccurrenceKey)
	}
	return text.Trunc(strings.Join(parts, ":"), 255)
}

// pipelineSteps lê os passos e o nome do funil.
func pipelineSteps(pipelineID string) ([]funnelStep, string, error) {
	var name string
	var cfg sql.NullString
	err := db.QueryRow(`SELECT name, config FROM Pipeline WHERE id = ? AND archivedAt IS NULL`, pipelineID).Scan(&name, &cfg)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", nil
	}
	if err != nil {
		return nil, "", err
	}
	var c struct {
		Steps []funnelStep `json:"steps"`
	}
	if cfg.Valid && cfg.String != "" {
		if err := json.Unmarshal([]byte(cfg.String), &c); err != nil {
			return nil, name, fmt.Errorf("passos do funil %s ilegíveis: %w", pipelineID, err)
		}
	}
	return c.Steps, name, nil
}

// emitFunnelEvent põe na fila uma linha por ação dos passos que batem com o evento. Melhor esforço: erro só vai
// ao log (o movimento ou a criação que disparou já foi gravado).
func emitFunnelEvent(ev funnelEvent) {
	if !funnelAutomationsEnabled() || ev.PipelineID == "" || ev.EntityID == "" || !serverEvents[ev.Event] {
		return
	}
	if ev.Depth > maxAutomationDepth {
		log.Printf("⚠️ automações: cadeia longa demais em %s %s (%s), parei", ev.EntityKind, ev.EntityID, ev.Event)
		return
	}
	if _, err := enqueueFunnelEvent(ev, time.Now()); err != nil {
		log.Printf("⚠️ automações (%s em %s): %v", ev.Event, ev.EntityID, err)
	}
}

func enqueueFunnelEvent(ev funnelEvent, now time.Time) (int, error) {
	steps, pipelineName, err := pipelineSteps(ev.PipelineID)
	if err != nil {
		return 0, err
	}
	matched := matchingSteps(steps, ev)
	var ctx autoEntityContext
	ctxLoaded := false
	chosen := selectStepsToEnqueue(matched, func(s funnelStep) bool {
		if !ctxLoaded {
			ctx = loadAutoEntityContext(ev.EntityKind, ev.EntityID)
			if ev.SourceOverride != "" {
				ctx.SourceName = ev.SourceOverride
			}
			ctxLoaded = true
		}
		return evalStepConditions(s, ctx)
	})
	n := 0
	for _, s := range chosen {
		for _, a := range s.Actions {
			status, result, runAt := outbox.Queued, "", now
			delay := actionDelayDuration(a)
			switch {
			case serverActions[a.ActionID] == "":
				status, result = "SKIPPED", "esta ação ainda não roda no servidor (só no navegador)"
			case opportunityOnly[a.ActionID] && ev.EntityKind != "opportunity":
				status, result = "SKIPPED", "esta ação vale só para oportunidades"
			case delay > 0 && a.ActionID != "tarefa.criar":
				runAt = now.Add(delay) // em tarefa.criar o atraso vira o prazo da tarefa
			}
			var doneAt any
			if status != outbox.Queued {
				doneAt = now
			}
			res, err := db.Exec(`INSERT IGNORE INTO AutomationJob (id, pipelineId, pipelineName, stepId, stepName, actionId, detail, event, stageId, entityKind, entityId, entityName, depth, status, attempts, runAt, result, idempotencyKey, createdAt, doneAt)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
				wfID("aj"), ev.PipelineID, text.Trunc(pipelineName, 160), text.Trunc(s.ID, 64), text.Trunc(s.Name, 160), text.Trunc(a.ActionID, 40), text.Trunc(a.Detail, 500),
				ev.Event, ev.StageID, ev.EntityKind, ev.EntityID, text.Trunc(ev.EntityName, 255), ev.Depth, status, runAt, result, jobKey(ev.PipelineID, s, a, ev), now, doneAt)
			if err != nil {
				return n, err
			}
			if c, _ := res.RowsAffected(); c > 0 {
				n++
			}
		}
	}
	return n, nil
}

// ---- pontos de emissão ----

// afterOpportunityMoved: depois de um movimento que mudou a etapa (opportunity_move.go). Emite a mudança de etapa e,
// pelo tipo da etapa, ganho ou perda; e dispara os webhooks de saída (webhooks_out.go).
func afterOpportunityMoved(oppID, from, to string, depth int) {
	if db == nil || !workflowEnabled() {
		return
	}
	info, err := loadOppInfo(oppID)
	if err != nil {
		log.Printf("⚠️ automações (mover %s): %v", oppID, err)
		return
	}
	base := funnelEvent{PipelineID: info.PipelineID, StageID: to, EntityKind: "opportunity", EntityID: oppID, EntityName: info.Title, Depth: depth}
	events := []string{"oportunidade.mudou_de_etapa"}
	switch info.StageKind {
	case "WON":
		events = append(events, "oportunidade.ganha")
	case "LOST":
		events = append(events, "oportunidade.perdida")
	}
	for _, e := range events {
		ev := base
		ev.Event = e
		emitFunnelEvent(ev)
		emitOutboundWebhooks(e, info, from)
	}
}

// afterOpportunityCreated: oportunidade nova (qualificar lead, criar à mão, webhook de entrada, pós-venda).
func afterOpportunityCreated(oppID string, depth int) {
	if db == nil || !workflowEnabled() {
		return
	}
	info, err := loadOppInfo(oppID)
	if err != nil {
		log.Printf("⚠️ automações (criar %s): %v", oppID, err)
		return
	}
	emitFunnelEvent(funnelEvent{Event: "oportunidade.criada", PipelineID: info.PipelineID, StageID: info.Stage, EntityKind: "opportunity", EntityID: oppID, EntityName: info.Title, Depth: depth})
	emitOutboundWebhooks("oportunidade.criada", info, "")
}

// afterInboundWebhook: um webhook de entrada foi aceito e a oportunidade já está na etapa dele. occurrence separa
// envios diferentes para a mesma oportunidade: o mesmo corpo reenviado pela ferramenta de fora não repete a regra.
func afterInboundWebhook(h inboundWebhook, res inboundResult, occurrence string) {
	if db == nil || res.Status != "OK" || res.OpportunityID == "" {
		return
	}
	info, err := loadOppInfo(res.OpportunityID)
	if err != nil {
		log.Printf("⚠️ automações (webhook %s em %s): %v", h.ID, res.OpportunityID, err)
		return
	}
	emitFunnelEvent(funnelEvent{Event: "webhook.recebido", PipelineID: info.PipelineID, StageID: info.Stage, EntityKind: "opportunity",
		EntityID: res.OpportunityID, EntityName: info.Title, OccurrenceKey: occurrence, WebhookID: h.ID})
}

// inboundOccurrence identifica um envio pelo webhook e pelo corpo.
func inboundOccurrence(hookID string, body []byte) string {
	sum := sha256.Sum256(append([]byte(hookID+"\n"), body...))
	return hex.EncodeToString(sum[:8])
}

// afterLeadCreated: lead novo vindo de fora (formulário, projeto conectado, webhook de entrada).
func afterLeadCreated(l LeadDTO) {
	if l.ID == "" {
		return
	}
	emitFunnelEvent(funnelEvent{Event: "lead.criado", PipelineID: l.PipelineID, StageID: l.StageID, EntityKind: "lead", EntityID: l.ID, EntityName: l.Name})
}

// afterLeadResubmitted: lead ativo enviou outro formulário no mesmo projeto (D29 consolidado). Usa balde de 2 min
// na idempotência para evitar clique duplo, permitindo re-engajamentos reais (ex.: baixou material e depois pediu
// diagnóstico) dispararem regras próprias usando a fonte do envio atual.
func afterLeadResubmitted(l LeadDTO, submissionSource string, now time.Time) {
	if l.ID == "" {
		return
	}
	bucket := now.UTC().Truncate(2 * time.Minute).Format("200601021504")
	emitFunnelEvent(funnelEvent{
		Event:          "lead.novo_envio",
		PipelineID:     l.PipelineID,
		StageID:        l.StageID,
		EntityKind:     "lead",
		EntityID:       l.ID,
		EntityName:     l.Name,
		OccurrenceKey:  bucket,
		SourceOverride: strings.TrimSpace(submissionSource),
	})
}

// afterLeadQualified: o lead virou oportunidade. Chamado depois do commit de qualifyTx, junto do
// oportunidade.criada — os dois gatilhos existem de propósito: um fala do lead que saiu, o outro do negócio que
// nasceu, e as regras do funil costumam querer coisas diferentes em cada um.
func afterLeadQualified(l LeadDTO) {
	if l.ID == "" {
		return
	}
	emitFunnelEvent(funnelEvent{Event: "lead.qualificado", PipelineID: l.PipelineID, StageID: l.StageID, EntityKind: "lead", EntityID: l.ID, EntityName: l.Name})
}

// afterLeadNoContact: o prazo de primeiro contato do funil estourou. Vem do worker de SLA (lead_sla.go), que
// avisa uma vez por lead — sem etapa, porque o gatilho é sobre o tempo parado, não sobre onde o lead está.
func afterLeadNoContact(l slaOverdueLead) {
	if l.ID == "" {
		return
	}
	emitFunnelEvent(funnelEvent{Event: "lead.sem_contato", PipelineID: l.PipelineID, EntityKind: "lead", EntityID: l.ID, EntityName: l.Name})
}

// afterLeadDiscarded: o lead foi descartado (com motivo, pela regra do funil). Ações que só valem para
// oportunidade são puladas pelo próprio enqueueFunnelEvent.
func afterLeadDiscarded(l LeadDTO) {
	if l.ID == "" {
		return
	}
	emitFunnelEvent(funnelEvent{Event: "lead.descartado", PipelineID: l.PipelineID, StageID: l.StageID, EntityKind: "lead", EntityID: l.ID, EntityName: l.Name})
}

// ---- o que a oportunidade é (para as ações e os webhooks) ----

type oppInfo struct {
	ID, Title, Stage, StageName, StageKind, PipelineID, PipelineName string
	Value                                                            *float64
	WonAt                                                            *time.Time
	ContactID, ContactName, ContactEmail, ContactPhone               string
	CompanyID, CompanyName                                           string
	OwnerID                                                          string
	Tags                                                             []string
	CreatedAt                                                        time.Time
}

var loadOppInfo = func(oppID string) (oppInfo, error) {
	var o oppInfo
	var value sql.NullFloat64
	var wonAt sql.NullTime
	var pipelineID, contactID, companyID, owner, cName, cEmail, cPhone, coName, stName, stKind, plName, tags sql.NullString
	err := db.QueryRow(`SELECT o.id, o.title, o.stage, o.pipelineId, o.value, o.wonAt, o.contactId, o.companyId, o.ownerMemberId, o.tags, o.createdAt,
			c.name, c.email, c.phone, co.name, s.name, s.kind, p.name
		FROM Opportunity o
		LEFT JOIN Contact c ON c.id = o.contactId
		LEFT JOIN Company co ON co.id = o.companyId
		LEFT JOIN PipelineStage s ON s.id = o.stage
		LEFT JOIN Pipeline p ON p.id = COALESCE(o.pipelineId, s.pipelineId)
		WHERE o.id = ?`, oppID).Scan(&o.ID, &o.Title, &o.Stage, &pipelineID, &value, &wonAt, &contactID, &companyID, &owner, &tags, &o.CreatedAt,
		&cName, &cEmail, &cPhone, &coName, &stName, &stKind, &plName)
	if err != nil {
		return o, err
	}
	o.PipelineID = pipelineID.String
	if o.PipelineID == "" {
		o.PipelineID, _, _ = stagePipeline(o.Stage)
	}
	if value.Valid {
		v := value.Float64
		o.Value = &v
	}
	if wonAt.Valid {
		t := wonAt.Time
		o.WonAt = &t
	}
	o.ContactID, o.CompanyID, o.OwnerID = contactID.String, companyID.String, owner.String
	o.ContactName, o.ContactEmail, o.ContactPhone, o.CompanyName = cName.String, cEmail.String, cPhone.String, coName.String
	o.StageName, o.StageKind, o.PipelineName = stName.String, stKind.String, plName.String
	o.Tags = decodeJSON([]byte(tags.String), []string{})
	return o, nil
}

// ---- worker ----

type autoJob struct {
	ID, PipelineID, StepID, StepName, ActionID, Detail, Event, StageID, EntityKind, EntityID, EntityName string
	Depth, Attempts                                                                                      int
	RunAt, CreatedAt                                                                                     time.Time
}

// errPermanent marca falha que não melhora tentando de novo (modelo apagado, etapa que não existe...).
type errPermanent struct{ msg string }

func (e errPermanent) Error() string { return e.msg }

func permanent(format string, a ...any) error { return errPermanent{fmt.Sprintf(format, a...)} }

func runAutomationsOnce(now time.Time) int {
	ids, err := outbox.Queue{DB: db, Table: "AutomationJob", OrderBy: "runAt"}.Claim(now, 20)
	if err != nil {
		log.Printf("⚠️ fila das automações: %v", err)
	}
	for _, id := range ids {
		var j autoJob
		if err := db.QueryRow(`SELECT id, pipelineId, stepId, stepName, actionId, detail, event, stageId, entityKind, entityId, entityName, depth, attempts, runAt, createdAt FROM AutomationJob WHERE id = ?`, id).
			Scan(&j.ID, &j.PipelineID, &j.StepID, &j.StepName, &j.ActionID, &j.Detail, &j.Event, &j.StageID, &j.EntityKind, &j.EntityID, &j.EntityName, &j.Depth, &j.Attempts, &j.RunAt, &j.CreatedAt); err != nil {
			log.Printf("⚠️ fila das automações: %v", err)
			continue
		}
		processAutomationJob(j, now)
	}
	return len(ids)
}

func processAutomationJob(j autoJob, now time.Time) {
	ctx := loadAutoEntityContext(j.EntityKind, j.EntityID)
	if steps, _, err := pipelineSteps(j.PipelineID); err == nil {
		var step funnelStep
		found := false
		for _, s := range steps {
			if s.ID == j.StepID {
				step = s
				found = true
				break
			}
		}
		if reason := evaluateJobStillWanted(j, step, found, ctx); reason != "" {
			if _, err := db.Exec(`UPDATE AutomationJob SET status = 'CANCELED', result = ?, lastError = '', lockedAt = NULL, doneAt = ? WHERE id = ?`,
				text.Trunc(reason, 500), now, j.ID); err != nil {
				log.Printf("⚠️ fila das automações: não gravei o cancelamento de %s: %v", j.ID, err)
			}
			return
		}
	}
	result, err := runAutomationAction(j, ctx, now)
	status, errMsg := "DONE", ""
	var runAt any
	if err != nil {
		errMsg = err.Error()
		var p errPermanent
		if errors.As(err, &p) || j.Attempts >= outbox.MaxAttempts {
			status = outbox.Failed
		} else {
			status, runAt = outbox.Queued, now.Add(outbox.RetryDelay(j.Attempts))
		}
	}
	var doneAt any
	if status != outbox.Queued {
		doneAt = now
	}
	if _, err := db.Exec(`UPDATE AutomationJob SET status = ?, result = ?, lastError = ?, lockedAt = NULL, doneAt = ?, runAt = COALESCE(?, runAt) WHERE id = ? AND status = 'SENDING'`,
		status, text.Trunc(result, 500), text.Trunc(errMsg, 500), doneAt, runAt, j.ID); err != nil {
		log.Printf("⚠️ fila das automações: não gravei o resultado de %s: %v", j.ID, err)
	}
	if status == "DONE" && j.EntityKind == "opportunity" {
		writeChange(ChangeDTO{Actor: "Automação", Entity: "opportunity", EntityID: j.EntityID, EntityName: j.EntityName, Kind: "event", Note: "Passo \"" + j.StepName + "\": " + result})
	}
}

// runAutomationAction executa uma ação e devolve o que aconteceu (vai para a tela Execuções).
func runAutomationAction(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	switch j.ActionID {
	case "email.enviar":
		return actionSendEmail(j, ctx, now)
	case "webhook.chamar":
		return actionCallWebhook(j, ctx, now)
	case "tarefa.criar":
		return actionCreateTask(j, ctx, now)
	case "tarefa.concluir":
		return actionCompleteTask(j, ctx, now)
	case "oportunidade.mover":
		return actionMove(j)
	case "oportunidade.abrir":
		return actionOpenInPipeline(j, now)
	case "tag.adicionar":
		return actionAddTag(j, now)
	case "tag.remover":
		return actionRemoveTag(j, now)
	case "responsavel.atribuir":
		return actionAssign(j, now)
	case "ciclo.definir":
		return actionLifecycle(j, now)
	case "notificar.equipe":
		return actionNotifyTeam(j, ctx, now)
	case "nota.criar":
		return actionAddNote(j, ctx, now)
	case "prioridade.definir":
		return actionSetPriority(j, now)
	case "campo.definir":
		return actionSetField(j, ctx, now)
	}
	return "", permanent("ação %q não roda no servidor", j.ActionID)
}

// recipient: nome e e-mail de quem recebe (contato da oportunidade ou o próprio lead).
func recipient(kind, id string) (name, email string, err error) {
	if kind == "lead" {
		var n string
		var e sql.NullString
		err = db.QueryRow(`SELECT name, email FROM `+leadTbl+` WHERE id = ?`, id).Scan(&n, &e)
		return n, e.String, err
	}
	info, err := loadOppInfo(id)
	return info.ContactName, info.ContactEmail, err
}

// templateRef: o detalhe do passo é o id do modelo (et_…, hs:123) ou, nos passos antigos, "Modelo: <nome>".
func templateRef(detail string) (id, name string) {
	d := strings.TrimSpace(detail)
	if strings.HasPrefix(d, "hs:") || (strings.HasPrefix(d, "et") && !strings.ContainsAny(d, " :")) {
		return d, ""
	}
	return "", strings.TrimSpace(strings.TrimPrefix(d, "Modelo:"))
}

func actionSendEmail(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	if !emailAutomationsEnabled() {
		return "", permanent("a fila de e-mail está desligada (EMAIL_AUTOMATIONS=1 liga)")
	}
	tplID, tplName := templateRef(j.Detail)
	if tplID == "" {
		if tplName == "" {
			return "", permanent("escolha o modelo de e-mail do passo")
		}
		err := db.QueryRow(`SELECT id FROM EmailTemplate WHERE name = ? ORDER BY updatedAt DESC LIMIT 1`, tplName).Scan(&tplID)
		if errors.Is(err, sql.ErrNoRows) {
			return "", permanent("o modelo de e-mail \"%s\" não existe", tplName)
		}
		if err != nil {
			return "", err
		}
	}
	name, email, err := recipient(j.EntityKind, j.EntityID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", permanent("o registro não existe mais")
	}
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(email) == "" {
		return "", permanent("o registro não tem e-mail")
	}
	vars := autoEmailVars(ctx, name, j.EntityName)
	added, err := automations.EnqueueDirect(db, automations.Direct{
		Key: "passo:" + j.ID, TemplateID: tplID, Label: j.StepName, Event: j.Event, EntityKind: j.EntityKind, EntityID: j.EntityID,
		EntityName: j.EntityName, To: email, Vars: vars,
	}, now)
	if err != nil {
		if errors.Is(err, automations.ErrDisabled) {
			return "", permanent("%s", err.Error())
		}
		return "", err
	}
	if !added {
		return "E-mail já estava na fila para " + email, nil
	}
	return "E-mail na fila para " + email, nil
}

func actionCallWebhook(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	ref := strings.TrimSpace(j.Detail)
	if ref == "" {
		return "", permanent("informe a URL ou escolha um destino de webhook")
	}
	// Destino cadastrado em OutboundWebhook ("wh:<id>" ou id "wh_..."): usa URL, assinatura HMAC, headers cifrados e bodyTemplate do servidor.
	if strings.HasPrefix(ref, "wh:") || strings.HasPrefix(ref, "wh_") {
		hookID := strings.TrimPrefix(ref, "wh:")
		var name, urlStr string
		var active bool
		var bodyTpl sql.NullString
		err := db.QueryRow(`SELECT name, url, active, bodyTemplate FROM OutboundWebhook WHERE id = ?`, hookID).Scan(&name, &urlStr, &active, &bodyTpl)
		if errors.Is(err, sql.ErrNoRows) {
			return "", permanent("o destino de webhook escolhido não existe mais")
		}
		if err != nil {
			return "", err
		}
		if !active {
			return "", permanent("o destino de webhook \"%s\" está desligado", name)
		}
		var payload []byte
		if strings.TrimSpace(bodyTpl.String) != "" {
			payload, err = renderAutoJSONTemplate(bodyTpl.String, ctx)
			if err != nil {
				return "", permanent("%s", err.Error())
			}
		} else {
			payload, err = eventPayload(j.Event, j.EntityKind, j.EntityID, "")
			if err != nil {
				return "", err
			}
		}
		if _, err := enqueueDelivery(db, delivery{Key: "passo:" + j.ID, WebhookID: hookID, URL: urlStr, Event: j.Event, EntityID: j.EntityID, Payload: payload}, now); err != nil {
			return "", err
		}
		return "Webhook na fila para " + firstNonEmpty(name, urlStr), nil
	}
	// URL direta (legado, sem cabeçalhos secretos)
	if err := validWebhookURL(ref); err != nil {
		return "", permanent("%s", err.Error())
	}
	payload, err := eventPayload(j.Event, j.EntityKind, j.EntityID, "")
	if err != nil {
		return "", err
	}
	if _, err := enqueueDelivery(db, delivery{Key: "passo:" + j.ID, URL: ref, Event: j.Event, EntityID: j.EntityID, Payload: payload}, now); err != nil {
		return "", err
	}
	return "Webhook na fila para " + ref, nil
}

func actionCreateTask(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	title, tag, _ := strings.Cut(j.Detail, "|")
	title = clean(renderAutoTemplate(title, ctx), 255)
	tag = clean(tag, 80)
	if title == "" {
		return "", permanent("o passo não diz o título da tarefa (formato: Título|Tag)")
	}
	if tag == "" {
		tag = "Geral"
	}
	var dueAt any
	if d := stepDelayDuration(j); d > 0 {
		dueAt = j.CreatedAt.Add(d)
	}
	if _, err := db.Exec(`INSERT INTO Task (id, title, tag, source, entityKind, entityId, entityName, pipelineId, assignee, assigneeMemberId, dueAt, done, createdAt) VALUES (?, ?, ?, 'passo', ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
		wfID("t"), title, tag, j.EntityKind, j.EntityID, text.Trunc(j.EntityName, 255), nullStr(j.PipelineID), nullStr(ctx.OwnerName), nullStr(ctx.OwnerID), dueAt, now); err != nil {
		return "", err
	}
	return "Tarefa \"" + title + "\" criada", nil
}

// stepDelayDuration: o atraso configurado da ação no passo (minutos ou dias, para o prazo da tarefa).
func stepDelayDuration(j autoJob) time.Duration {
	steps, _, err := pipelineSteps(j.PipelineID)
	if err != nil {
		return 0
	}
	for _, s := range steps {
		if s.ID != j.StepID {
			continue
		}
		for _, a := range s.Actions {
			if a.ActionID == j.ActionID && a.Detail == j.Detail {
				return actionDelayDuration(a)
			}
		}
	}
	return 0
}

func actionCompleteTask(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	title := clean(renderAutoTemplate(j.Detail, ctx), 255)
	res, err := db.Exec(`UPDATE Task SET done = 1, doneAt = ?, status = 'DONE' WHERE entityKind = ? AND entityId = ? AND title = ? AND done = 0`, now, j.EntityKind, j.EntityID, title)
	if err != nil {
		return "", err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "Nenhuma tarefa aberta \"" + title + "\"", nil
	}
	return "Tarefa \"" + title + "\" concluída", nil
}

func actionMove(j autoJob) (string, error) {
	stage, err := resolveMoveStage(j.EntityID, strings.TrimSpace(j.Detail))
	if err != nil {
		return "", err
	}
	if stage == "" {
		return "", permanent("a etapa de destino não existe mais")
	}
	out, err := applyOpportunityMove(moveInput{ID: j.EntityID, Stage: stage, Actor: "Automação", Depth: j.Depth + 1})
	if errors.Is(err, errOppNotFound) {
		return "", permanent("a oportunidade não existe mais")
	}
	var le linkError
	if errors.As(err, &le) {
		return "", permanent("%s", string(le))
	}
	if err != nil {
		return "", err
	}
	if len(out.Blockers) > 0 {
		return "", permanent("travado pelos requisitos da etapa: %s", blockerLabels(out.Blockers))
	}
	return "Foi para a etapa " + firstNonEmpty(stageName(stage), stage), nil
}

// resolveMoveStage aceita o id da etapa ou o nome dela no funil da oportunidade (os templates de ciclo de vida
// guardam o nome, porque a receita não conhece os ids do funil em que vai ser aplicada). "" quando não acha.
func resolveMoveStage(oppID, ref string) (string, error) {
	if ref == "" {
		return "", nil
	}
	if _, ok, err := stagePipeline(ref); err != nil || ok {
		return ref, err
	}
	var id string
	err := db.QueryRow(`SELECT s.id FROM Opportunity o JOIN PipelineStage cur ON cur.id = o.stage JOIN PipelineStage s ON s.pipelineId = cur.pipelineId WHERE o.id = ? AND LOWER(s.name) = LOWER(?) ORDER BY s.position LIMIT 1`, oppID, ref).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return id, err
}

func blockerLabels(bs []Blocker) string {
	labels := make([]string, len(bs))
	for i, b := range bs {
		labels[i] = b.Label
	}
	return strings.Join(labels, ", ")
}

// actionOpenInPipeline é o pós-venda: o ganho num funil abre uma oportunidade em outro, para o mesmo contato e
// empresa. Detalhe: "<funil>" (cai na primeira etapa Aberta) ou "<funil>|<etapa>".
func actionOpenInPipeline(j autoJob, now time.Time) (string, error) {
	pid, stage, _ := strings.Cut(strings.TrimSpace(j.Detail), "|")
	pid, stage = strings.TrimSpace(pid), strings.TrimSpace(stage)
	newID, created, err := openOpportunityInPipeline(j.EntityID, pid, stage, "Automação", now)
	if err != nil {
		return "", err
	}
	if !created {
		return "Já havia uma oportunidade aberta por este passo", nil
	}
	afterOpportunityCreated(newID, j.Depth+1)
	return "Abriu a oportunidade no funil " + firstNonEmpty(pipelineName(pid), pid), nil
}

func pipelineName(id string) string {
	var n string
	if db.QueryRow(`SELECT name FROM Pipeline WHERE id = ?`, id).Scan(&n) != nil {
		return ""
	}
	return n
}

// openOpportunityInPipeline cria a oportunidade de pós-venda. Uma por oportunidade de origem e funil: a origem fica
// gravada no histórico e numa nota, e a chave é conferida antes de criar.
func openOpportunityInPipeline(srcID, pipelineID, stageID, actor string, now time.Time) (string, bool, error) {
	src, err := loadOppInfo(srcID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, permanent("a oportunidade de origem não existe mais")
	}
	if err != nil {
		return "", false, err
	}
	if pipelineID == "" {
		return "", false, permanent("o passo não diz em que funil abrir a oportunidade")
	}
	if pipelineID == src.PipelineID {
		return "", false, permanent("o funil de destino é o mesmo da oportunidade")
	}
	stages, err := stagesOf(pipelineID)
	if err != nil {
		return "", false, err
	}
	if len(stages) == 0 {
		return "", false, permanent("o funil de destino não existe ou não tem etapas")
	}
	if stageID == "" {
		for _, s := range stages {
			if s.Kind == "OPEN" {
				stageID = s.ID
				break
			}
		}
		if stageID == "" {
			stageID = stages[0].ID
		}
	} else if ok := func() bool {
		for _, s := range stages {
			if s.ID == stageID {
				return true
			}
		}
		return false
	}(); !ok {
		return "", false, permanent("a etapa de destino não é do funil escolhido")
	}
	marker := "Pós-venda de " + srcID
	var existing string
	err = db.QueryRow(`SELECT o.id FROM Opportunity o JOIN Note n ON n.opportunityId = o.id WHERE o.pipelineId = ? AND n.content = ? LIMIT 1`, pipelineID, marker).Scan(&existing)
	if err == nil {
		return existing, false, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", false, err
	}
	tx, err := db.Begin()
	if err != nil {
		return "", false, err
	}
	defer tx.Rollback()
	id := wfID("opp")
	tags, _ := json.Marshal(src.Tags)
	cols := []string{"id", "title", "value", "stage", "priority", "tags", "createdAt", "updatedAt", "pipelineId", "contactId", "companyId", "ownerMemberId"}
	args := []any{id, src.Title, nil, stageID, "MEDIUM", string(tags), now, now, pipelineID, nullStr(src.ContactID), nullStr(src.CompanyID), nullStr(src.OwnerID)}
	if oppOriginReady {
		var srcName, srcOrigin, srcCustom sql.NullString
		if db.QueryRow(`SELECT sourceName, origin, customData FROM Opportunity WHERE id = ?`, srcID).Scan(&srcName, &srcOrigin, &srcCustom) == nil {
			cols = append(cols, oppOriginCols()...)
			args = append(args, nullStr(srcName.String), nullStr(srcOrigin.String), nullStr(srcCustom.String))
		}
	}
	if _, err := tx.Exec(`INSERT INTO Opportunity (`+strings.Join(cols, ", ")+`) VALUES (`+placeholders(len(cols))+`)`, args...); err != nil {
		return "", false, err
	}
	if _, err := tx.Exec(`INSERT INTO Note (id, content, type, opportunityId, createdAt) VALUES (?, ?, 'NOTE', ?, ?)`, wfID("note"), marker, id, now); err != nil {
		return "", false, err
	}
	if err := insertChangeTx(tx, ChangeDTO{Actor: actor, Entity: "opportunity", EntityID: id, EntityName: src.Title, Kind: "create", Note: "Aberta pelo ganho de \"" + src.Title + "\" no funil " + firstNonEmpty(src.PipelineName, src.PipelineID)}); err != nil {
		return "", false, err
	}
	if err := tx.Commit(); err != nil {
		return "", false, err
	}
	return id, true, nil
}

func actionAddTag(j autoJob, now time.Time) (string, error) {
	tag := clean(j.Detail, 60)
	if tag == "" {
		return "", permanent("o passo não diz qual tag")
	}
	table := "Opportunity"
	if j.EntityKind == "lead" {
		table = leadTbl
	}
	var raw sql.NullString
	if err := db.QueryRow(`SELECT tags FROM `+table+` WHERE id = ?`, j.EntityID).Scan(&raw); errors.Is(err, sql.ErrNoRows) {
		return "", permanent("o registro não existe mais")
	} else if err != nil {
		return "", err
	}
	tags := decodeJSON([]byte(raw.String), []string{})
	for _, t := range tags {
		if strings.EqualFold(t, tag) {
			return "Já tinha a tag \"" + tag + "\"", nil
		}
	}
	b, _ := json.Marshal(append(tags, tag))
	if _, err := db.Exec(`UPDATE `+table+` SET tags = ?, updatedAt = ? WHERE id = ?`, string(b), now, j.EntityID); err != nil {
		return "", err
	}
	return "Tag \"" + tag + "\" adicionada", nil
}

func actionRemoveTag(j autoJob, now time.Time) (string, error) {
	tag := clean(j.Detail, 60)
	if tag == "" {
		return "", permanent("o passo não diz qual tag remover")
	}
	table := "Opportunity"
	if j.EntityKind == "lead" {
		table = leadTbl
	}
	var raw sql.NullString
	if err := db.QueryRow(`SELECT tags FROM `+table+` WHERE id = ?`, j.EntityID).Scan(&raw); errors.Is(err, sql.ErrNoRows) {
		return "", permanent("o registro não existe mais")
	} else if err != nil {
		return "", err
	}
	tags := decodeJSON([]byte(raw.String), []string{})
	next := make([]string, 0, len(tags))
	removed := false
	for _, t := range tags {
		if strings.EqualFold(t, tag) {
			removed = true
			continue
		}
		next = append(next, t)
	}
	if !removed {
		return "Não tinha a tag \"" + tag + "\"", nil
	}
	b, _ := json.Marshal(next)
	if _, err := db.Exec(`UPDATE `+table+` SET tags = ?, updatedAt = ? WHERE id = ?`, string(b), now, j.EntityID); err != nil {
		return "", err
	}
	return "Tag \"" + tag + "\" removida", nil
}

func actionAddNote(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	content := clean(renderAutoTemplate(j.Detail, ctx), 2000)
	if content == "" {
		return "", permanent("o passo não diz o texto da nota")
	}
	if j.EntityKind == "opportunity" {
		if _, err := db.Exec(`INSERT INTO Note (id, content, type, opportunityId, createdAt) VALUES (?, ?, 'NOTE', ?, ?)`,
			wfID("note"), content, j.EntityID, now); err != nil {
			return "", err
		}
		return "Nota registrada na oportunidade", nil
	}
	writeChange(ChangeDTO{
		Actor:      "Automação",
		Entity:     "lead",
		EntityID:   j.EntityID,
		EntityName: firstNonEmpty(ctx.Name, j.EntityName, j.EntityID),
		Kind:       "event",
		Note:       text.Trunc(content, 500),
	})
	return "Nota registrada no histórico do lead", nil
}

func actionSetPriority(j autoJob, now time.Time) (string, error) {
	if j.EntityKind != "opportunity" {
		return "", permanent("prioridade vale apenas para oportunidades")
	}
	raw := strings.ToUpper(strings.TrimSpace(j.Detail))
	switch raw {
	case "ALTA", "HIGH":
		raw = "HIGH"
	case "MEDIA", "MÉDIA", "MEDIUM":
		raw = "MEDIUM"
	case "BAIXA", "LOW":
		raw = "LOW"
	default:
		return "", permanent("prioridade inválida (%q)", j.Detail)
	}
	res, err := db.Exec(`UPDATE Opportunity SET priority = ?, updatedAt = ? WHERE id = ?`, raw, now, j.EntityID)
	if err != nil {
		return "", err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "", permanent("a oportunidade não existe mais")
	}
	label := map[string]string{"HIGH": "Alta", "MEDIUM": "Média", "LOW": "Baixa"}[raw]
	return "Prioridade definida para " + label, nil
}

func actionSetField(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	rawKey, rawVal, hasSep := strings.Cut(j.Detail, "|")
	key := strings.TrimSpace(rawKey)
	if !hasSep || key == "" {
		return "", permanent("o passo precisa de chave e valor do campo (formato: chave|valor)")
	}
	val := clean(renderAutoTemplate(rawVal, ctx), 500)
	table := leadTbl
	if j.EntityKind == "opportunity" {
		if !oppOriginReady {
			return "", permanent("coluna customData indisponível em Opportunity neste banco")
		}
		table = "Opportunity"
	}
	var existingRaw sql.NullString
	if err := db.QueryRow(`SELECT customData FROM `+table+` WHERE id = ?`, j.EntityID).Scan(&existingRaw); errors.Is(err, sql.ErrNoRows) {
		return "", permanent("o registro não existe mais")
	} else if err != nil {
		return "", err
	}
	existing := map[string]any{}
	if existingRaw.Valid && existingRaw.String != "" {
		_ = json.Unmarshal([]byte(existingRaw.String), &existing)
	}
	merged, err := mergeCustomField(existing, key, val)
	if err != nil {
		return "", permanent("%s", err.Error())
	}
	b, err := json.Marshal(merged)
	if err != nil {
		return "", err
	}
	if _, err := db.Exec(`UPDATE `+table+` SET customData = ?, updatedAt = ? WHERE id = ?`, string(b), now, j.EntityID); err != nil {
		return "", err
	}
	return fmt.Sprintf("Campo %q definido para %q", key, val), nil
}

// actionAssign: o detalhe é o id/nome/e-mail de alguém da equipe, ou "__round_robin__"/"rodizio" para o rodízio do funil.
func actionAssign(j autoJob, now time.Time) (string, error) {
	who := strings.TrimSpace(j.Detail)
	if who == "" {
		return "", permanent("o passo não diz quem é o responsável")
	}
	if !authEnabled() {
		return "", permanent("o responsável exige o login ligado (AUTH_API=1)")
	}
	var id, name string
	if strings.EqualFold(who, "__round_robin__") || strings.EqualFold(who, "rodizio") || strings.EqualFold(who, "rodízio") {
		seller, ok, err := pickRoundRobinSeller(db, j.PipelineID)
		if err != nil {
			return "", err
		}
		if !ok {
			return "", permanent("nenhum vendedor ativo elegível no rodízio deste funil")
		}
		id, name = seller.ID, seller.Name
	} else {
		members, err := authDB.ListMembers()
		if err != nil {
			return "", err
		}
		for _, m := range members {
			if m.Active && (m.ID == who || strings.EqualFold(m.Name, who) || strings.EqualFold(m.Email, who)) {
				id, name = m.ID, m.Name
				break
			}
		}
		if id == "" {
			return "", permanent("ninguém ativo da equipe com \"%s\"", who)
		}
	}
	table := "Opportunity"
	if j.EntityKind == "lead" {
		table = leadTbl
	}
	if _, err := db.Exec(`UPDATE `+table+` SET ownerMemberId = ?, updatedAt = ? WHERE id = ?`, id, now, j.EntityID); err != nil {
		return "", err
	}
	return "Responsável: " + name, nil
}

var lifecycleRank = map[string]int{"LEAD": 1, "PROSPECT": 2, "CLIENT": 3}

// actionLifecycle só avança (Lead → Em negociação → Cliente), como no navegador. Cliente vale para a empresa quando
// há uma; senão para a pessoa. INACTIVE continua só na tela (depende de outros leads abertos).
func actionLifecycle(j autoJob, now time.Time) (string, error) {
	to := strings.ToUpper(strings.TrimSpace(j.Detail))
	if lifecycleRank[to] == 0 {
		return "", permanent("ciclo de vida \"%s\" não roda no servidor (use LEAD, PROSPECT ou CLIENT)", to)
	}
	var personID, companyID string
	if j.EntityKind == "lead" {
		var p, c sql.NullString
		if err := db.QueryRow(`SELECT personId, companyId FROM `+leadTbl+` WHERE id = ?`, j.EntityID).Scan(&p, &c); err != nil {
			return "", err
		}
		personID, companyID = p.String, c.String
	} else {
		info, err := loadOppInfo(j.EntityID)
		if err != nil {
			return "", err
		}
		personID, companyID = info.ContactID, info.CompanyID
	}
	type party struct{ table, id string }
	var parties []party
	if to == "CLIENT" {
		if companyID != "" {
			parties = append(parties, party{"Company", companyID})
		} else if personID != "" {
			parties = append(parties, party{"Contact", personID})
		}
	} else {
		if personID != "" {
			parties = append(parties, party{"Contact", personID})
		}
		if companyID != "" {
			parties = append(parties, party{"Company", companyID})
		}
	}
	changed := 0
	for _, p := range parties {
		var cur string
		if err := db.QueryRow(`SELECT lifecycle FROM `+p.table+` WHERE id = ?`, p.id).Scan(&cur); err != nil {
			continue
		}
		if lifecycleRank[cur] >= lifecycleRank[to] || cur == "INACTIVE" && to != "CLIENT" {
			continue
		}
		if _, err := db.Exec(`UPDATE `+p.table+` SET lifecycle = ?, updatedAt = ? WHERE id = ?`, to, now, p.id); err != nil {
			return "", err
		}
		changed++
	}
	if changed == 0 {
		return "Ciclo de vida já estava neste ponto ou mais adiante", nil
	}
	return "Ciclo de vida: " + to, nil
}

// ---- rotas: /api/automations/runs ----

type automationRunDTO struct {
	ID           string     `json:"id"`
	PipelineID   string     `json:"pipelineId"`
	PipelineName string     `json:"pipelineName"`
	StepID       string     `json:"stepId"`
	StepName     string     `json:"stepName"`
	ActionID     string     `json:"actionId"`
	Action       string     `json:"action"`
	Detail       string     `json:"detail"`
	Event        string     `json:"event"`
	EntityKind   string     `json:"entityKind"`
	EntityID     string     `json:"entityId"`
	EntityName   string     `json:"entityName"`
	Status       string     `json:"status"`
	Attempts     int        `json:"attempts"`
	Result       string     `json:"result,omitempty"`
	LastError    string     `json:"lastError,omitempty"`
	RunAt        time.Time  `json:"runAt"`
	CreatedAt    time.Time  `json:"createdAt"`
	DoneAt       *time.Time `json:"doneAt,omitempty"`
}

func registerFunnelAutomationRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/automations/runs", enableCORS(handleAutomationRuns))
	mux.HandleFunc("/api/automations/runs/{id}/retry", enableCORS(handleAutomationRunRetry))
	mux.HandleFunc("/api/automations/status", enableCORS(handleAutomationStatus))
	mux.HandleFunc("/api/automations/dry-run", enableCORS(handleAutomationDryRun))
}

// GET /api/automations/status: o que está ligado neste servidor (a tela mostra os selos a partir daqui).
func handleAutomationStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	actions := make([]string, 0, len(serverActions))
	for id := range serverActions {
		actions = append(actions, id)
	}
	events := make([]string, 0, len(serverEvents))
	for id := range serverEvents {
		events = append(events, id)
	}
	sort.Strings(actions) // ordem estável: a tela lista os selos a partir daqui
	sort.Strings(events)
	writeJSON(w, http.StatusOK, map[string]any{
		"funnel":             funnelAutomationsEnabled(),
		"email":              emailAutomationsEnabled(),
		"webhooks":           funnelAutomationsEnabled(),
		"serverActions":      actions,
		"serverEvents":       events,
		"offlineConversions": offlineConversionsOn(loadTrackingConfig()),
		// Catálogo com nome em português e o resumo das últimas 24 h (automations_catalog.go): a tela monta os
		// seletores e o painel de execuções a partir daqui, em vez de manter uma lista própria que envelhece.
		"actions": catalogActions(),
		"events":  catalogEvents(),
		"runs":    runsSummary(time.Now().Add(-24 * time.Hour)),
		// fieldConditions: passos com condição de campo (campo.mudou, "só se vazio") ainda não rodam no servidor —
		// matchingSteps os ignora. Sem este sinal a tela não tem como avisar quem monta a automação, e o passo fica
		// parecendo ligado quando só dispara com o admin aberto.
		"fieldConditions": false,
		"conditions":      true,
		"delayMinutes":    true,
		"variables":       true,
	})
}

func handleAutomationRuns(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	limit := atoiOr(r.URL.Query().Get("limit"), 100)
	if limit < 1 || limit > 500 {
		limit = 100
	}
	q := `SELECT id, pipelineId, pipelineName, stepId, stepName, actionId, detail, event, entityKind, entityId, entityName, status, attempts, result, lastError, runAt, createdAt, doneAt FROM AutomationJob WHERE 1=1`
	var args []any
	if st := r.URL.Query().Get("status"); st != "" {
		q += ` AND status = ?`
		args = append(args, st)
	}
	if pid := r.URL.Query().Get("pipelineId"); pid != "" {
		q += ` AND pipelineId = ?`
		args = append(args, pid)
	}
	if eid := r.URL.Query().Get("entityId"); eid != "" {
		q += ` AND entityId = ?`
		args = append(args, eid)
	}
	q += ` ORDER BY createdAt DESC LIMIT ?`
	args = append(args, limit)
	rows, err := db.Query(q, args...)
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	out := []automationRunDTO{}
	for rows.Next() {
		var d automationRunDTO
		var done sql.NullTime
		if err := rows.Scan(&d.ID, &d.PipelineID, &d.PipelineName, &d.StepID, &d.StepName, &d.ActionID, &d.Detail, &d.Event, &d.EntityKind, &d.EntityID, &d.EntityName, &d.Status, &d.Attempts, &d.Result, &d.LastError, &d.RunAt, &d.CreatedAt, &done); err != nil {
			httpx.Err(w, err)
			return
		}
		if done.Valid {
			d.DoneAt = &done.Time
		}
		d.Action = firstNonEmpty(serverActions[d.ActionID], d.ActionID)
		out = append(out, d)
	}
	writeJSON(w, http.StatusOK, out)
}

// POST /api/automations/runs/{id}/retry: devolve para a fila uma ação que falhou.
func handleAutomationRunRetry(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	res, err := db.Exec(`UPDATE AutomationJob SET status = 'QUEUED', attempts = 0, runAt = ?, lastError = '', lockedAt = NULL, doneAt = NULL WHERE id = ? AND status = 'FAILED'`, time.Now(), r.PathValue("id"))
	if err != nil {
		httpx.Err(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "só uma ação que falhou volta para a fila"})
		return
	}
	log.Printf("AUTH: %s reenviou a ação de automação %s", actorName(r), r.PathValue("id"))
	writeJSON(w, http.StatusOK, map[string]string{"status": "QUEUED"})
}

// startFunnelAutomations registra as rotas e liga os workers (chamado no main; as tabelas nascem no initDB, antes
// do alinhamento de collation).
func startFunnelAutomations(mux *http.ServeMux) {
	if !funnelAutomationsEnabled() {
		return
	}
	registerFunnelAutomationRoutes(mux)
	registerWebhookRoutes(mux)
	registerNotificationRoutes(mux)
	every := time.Duration(env.Int("AUTOMATION_WORKER_SECONDS", 15)) * time.Second
	outbox.Every("Worker das automações de funil", every, runAutomationsOnce)
	outbox.Every("Worker dos webhooks de saída", every, runDeliveriesOnce)
	staleEvery := time.Duration(env.Int("OPPORTUNITY_STALE_MINUTES", 15)) * time.Minute
	outbox.Every("Worker das oportunidades paradas", staleEvery, runStaleOpportunitiesOnce)
}

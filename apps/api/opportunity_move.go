package main

import (
	"database/sql"
	"errors"
	"strings"
	"time"
)

// Mover uma oportunidade de etapa: o mesmo caminho para a tela (/api/leads/move), o webhook de entrada
// (webhooks_in.go) e as automações de funil (funnel_automations.go). Assim o gate, o motivo de perda, a data do
// ganho (wonAt, que alimenta o dashboard), a conversão offline e os e-mails valem para qualquer porta.

var errOppNotFound = errors.New("Oportunidade não encontrada")

type moveInput struct {
	ID    string
	Stage string
	// Won: quem chama sabe que a etapa é do tipo Ganho (o admin manda won:true). Com WORKFLOW_API=1 o servidor
	// confere também pelo tipo da etapa.
	Won            bool
	LostReason     string
	LostReasonNote string
	// Actor vai para o histórico quando o movimento não vem da tela (a tela grava o histórico dela).
	Actor string
	// Value, se vier, é gravado junto (o webhook de compra traz o valor da venda).
	Value *float64
	// Depth: profundidade da cadeia de automações que levou a este movimento (0 = pessoa ou webhook).
	Depth int
}

type moveOutcome struct {
	Blockers   []Blocker // gate barrou: nada mudou, só as tarefas dos requisitos foram criadas
	From       string    // etapa de antes ("" quando não dá para saber, sem WORKFLOW_API)
	PipelineID string    // funil onde a oportunidade ficou
	WonNow     bool
}

// applyOpportunityMove aplica o movimento. errOppNotFound, linkError (422) ou erro do banco.
func applyOpportunityMove(in moveInput) (moveOutcome, error) {
	var out moveOutcome
	now := time.Now()
	updateQuery := `UPDATE Opportunity SET stage = ?, wonAt = CASE WHEN ? IS NULL THEN NULL ELSE COALESCE(wonAt, ?) END, updatedAt = ?, enteredStageAt = ? WHERE id = ?`
	won := wonAtFor(in.Stage, in.Won, now)
	if !in.Won && workflowEnabled() {
		if kind, err := stageKindOf(in.Stage); err == nil && kind == "WON" {
			won = now
		}
	}
	args := []any{in.Stage, won, won, now, now, in.ID}
	var title string
	if workflowEnabled() {
		// WP4-1: a etapa de destino precisa existir (422), o gate vale nas duas pontas (inclusive entre funis)
		// e a oportunidade passa a guardar o funil (Opportunity.pipelineId).
		var from string
		var curPipeline sql.NullString
		err := db.QueryRow(`SELECT title, stage, pipelineId FROM Opportunity WHERE id = ?`, in.ID).Scan(&title, &from, &curPipeline)
		if errors.Is(err, sql.ErrNoRows) {
			return out, errOppNotFound
		} else if err != nil {
			return out, err
		}
		curPid, err := oppPipeline(curPipeline, from)
		if err != nil {
			return out, err
		}
		gateStage, destPid, err := destStage(in.Stage, curPid)
		if err != nil {
			return out, err
		}
		fromStage, err := effectiveStage(from, curPid)
		if err != nil {
			return out, err
		}
		out.From, out.PipelineID = fromStage, firstNonEmpty(destPid, curPid)
		var extraSet string
		var extraArgs []any
		if lostReasonActive() { // antes do gate: um movimento recusado por falta de motivo não cria tarefa
			lostSet, lostArgs, err := lostReasonForMove(gateStage, fromStage, firstNonEmpty(destPid, curPid), in.LostReason, in.LostReasonNote)
			if err != nil {
				return out, err
			}
			extraSet, extraArgs = lostSet, lostArgs
		}
		blockers, err := gateForMove(in.ID, title, fromStage, gateStage)
		if err != nil {
			return out, err
		}
		if len(blockers) > 0 {
			out.Blockers = blockers
			return out, nil
		}
		if destPid != "" {
			updateQuery = `UPDATE Opportunity SET stage = ?, pipelineId = ?, wonAt = CASE WHEN ? IS NULL THEN NULL ELSE COALESCE(wonAt, ?) END, updatedAt = ?, enteredStageAt = ? WHERE id = ?`
			args = []any{in.Stage, destPid, won, won, now, now, in.ID}
		}
		if extraSet != "" { // lostReason/lostReasonNote entram no mesmo UPDATE: etapa e motivo mudam juntos
			updateQuery = strings.Replace(updateQuery, " WHERE id = ?", extraSet+" WHERE id = ?", 1)
			args = append(append(args[:len(args)-1:len(args)-1], extraArgs...), in.ID)
		}
	}
	if in.Value != nil {
		updateQuery = strings.Replace(updateQuery, " WHERE id = ?", ", value = ? WHERE id = ?", 1)
		args = append(append(args[:len(args)-1:len(args)-1], *in.Value), in.ID)
	}

	// wonAt: data do ganho (nula ao sair de Ganho); mantém a original se já estava ganha.
	res, err := db.Exec(updateQuery, args...)
	if err != nil {
		return out, err
	}
	// 0 linhas afetadas também é "nada mudou" (mover para a etapa em que já está: o MySQL sem clientFoundRows
	// não conta linha igual). Só é 404 se a oportunidade de fato não existe.
	if affected, _ := res.RowsAffected(); affected == 0 {
		var n int
		if err := db.QueryRow(`SELECT COUNT(*) FROM Opportunity WHERE id = ?`, in.ID).Scan(&n); err != nil {
			return out, err
		}
		if n == 0 {
			return out, errOppNotFound
		}
	}
	out.WonNow = movedToWon(in.Stage, won)
	if out.WonNow {
		emitOpportunityWon(in.ID)           // e-mail automático "Boas-vindas ao cliente", se ligado (um por oportunidade)
		emitOpportunityWonConversion(in.ID) // Purchase na Meta e close_convert_lead no GA4 (offline_conversions.go)
	}
	emitHubspotOpportunityStage(in.ID, out.WonNow) // etapa (e "cliente desde") no contato do HubSpot (crm_hubspot.go)
	if in.Actor != "" && out.From != in.Stage {
		note := "Mudou de etapa"
		if name := stageName(in.Stage); name != "" {
			note = "Foi para a etapa " + name
		}
		writeChange(ChangeDTO{Actor: in.Actor, Entity: "opportunity", EntityID: in.ID, EntityName: title, Kind: "event", Note: note})
	}
	// Passos de funil e webhooks de saída (funnel_automations.go, webhooks_out.go). Mover para a mesma etapa não
	// é evento.
	if out.From != in.Stage {
		afterOpportunityMoved(in.ID, out.From, in.Stage, in.Depth)
	}
	return out, nil
}

// stageName: nome da etapa para o histórico ("" se não achar).
func stageName(stageID string) string {
	var name string
	if db == nil || db.QueryRow(`SELECT name FROM PipelineStage WHERE id = ?`, stageID).Scan(&name) != nil {
		return ""
	}
	return name
}

package main

import (
	"database/sql"
	"log"
	"time"
)

// Gatilho `oportunidade.parada`: detecta oportunidades abertas que passaram do `alertDays` configurado na etapa
// e emite `oportunidade.parada` uma vez por etapa (deduplicado pelo jobKey da AutomationJob).

type staleOpportunity struct {
	ID         string
	Title      string
	PipelineID string
	StageID    string
	StageName  string
	AlertDays  int
	UpdatedAt  time.Time
}

func isOpportunityStale(updatedAt, now time.Time, alertDays int) bool {
	if alertDays <= 0 || updatedAt.IsZero() {
		return false
	}
	return now.Sub(updatedAt) >= time.Duration(alertDays)*24*time.Hour
}

func findStaleOpportunities(now time.Time) ([]staleOpportunity, error) {
	if db == nil {
		return nil, nil
	}
	rows, err := db.Query(`SELECT o.id, o.title, COALESCE(o.pipelineId, s.pipelineId), o.stage, s.name, s.alertDays, COALESCE(o.enteredStageAt, o.updatedAt)
		FROM Opportunity o
		JOIN PipelineStage s ON s.id = o.stage
		JOIN Pipeline p ON p.id = COALESCE(o.pipelineId, s.pipelineId)
		WHERE s.kind = 'OPEN' AND s.alertDays IS NOT NULL AND s.alertDays > 0
			AND p.archivedAt IS NULL
			AND NOT EXISTS (
				SELECT 1 FROM AutomationJob aj
				WHERE aj.event = 'oportunidade.parada' AND aj.entityKind = 'opportunity'
					AND aj.entityId = o.id AND aj.stageId = o.stage
			)
		ORDER BY COALESCE(o.enteredStageAt, o.updatedAt) ASC LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []staleOpportunity
	for rows.Next() {
		var item staleOpportunity
		var updated sql.NullString
		if err := rows.Scan(&item.ID, &item.Title, &item.PipelineID, &item.StageID, &item.StageName, &item.AlertDays, &updated); err != nil {
			return nil, err
		}
		item.UpdatedAt = parseDT(updated.String)
		if !isOpportunityStale(item.UpdatedAt, now, item.AlertDays) {
			continue
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func runStaleOpportunitiesOnce(now time.Time) int {
	items, err := findStaleOpportunities(now)
	if err != nil {
		log.Printf("⚠️ oportunidades paradas: %v", err)
		return 0
	}
	fired := 0
	for _, o := range items {
		emitFunnelEvent(funnelEvent{
			Event:      "oportunidade.parada",
			PipelineID: o.PipelineID,
			StageID:    o.StageID,
			EntityKind: "opportunity",
			EntityID:   o.ID,
			EntityName: o.Title,
		})
		fired++
	}
	return fired
}

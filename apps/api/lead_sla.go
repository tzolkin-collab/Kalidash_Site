package main

// WP4-4 (D31): SLA de primeiro contato do lead.
//
// Decisões do PO que este arquivo implementa:
//   - padrão de 60 minutos CORRIDOS por funil, configurável em `Pipeline.config.slaFirstContactMinutes`
//     (sem horário comercial na v1; o valor final ainda depende da Carol);
//   - conta como contato o que já grava `Lead.firstContactAt` (1ª anotação de contato, e-mail enviado ou tarefa de
//     contato concluída) — este arquivo não redefine o que é contato, só olha o campo;
//   - estourado o prazo, avisa o responsável; sem responsável, o aviso fica na fila do Gerente (D36).
//
// O aviso é uma tarefa no admin, que é onde a equipe trabalha, mais uma linha no histórico do lead. Não há tabela
// de notificação no servidor e não se manda e-mail interno: a tarefa aparece em Tarefas, com prazo vencido, e o
// filtro por responsável mostra de quem é.
//
// Idempotência sem estado novo: a chave única de Task (requirementId, entityKind, entityId) garante um aviso por
// lead. O worker pode rodar a cada 15 s sem empilhar nada.

import (
	"database/sql"
	"strings"
	"log"
	"time"

	"kalidash-logs/internal/platform/env"
	"kalidash-logs/internal/platform/outbox"
)

const (
	// slaDefaultMinutes: o padrão quando o funil não diz nada (D31).
	slaDefaultMinutes = 60
	// slaMaxMinutes: teto de 7 dias. Acima disso é erro de digitação, não configuração.
	slaMaxMinutes = 7 * 24 * 60
	// slaBatch: quantos leads atrasados o worker trata por volta. Mantém a volta curta num banco grande.
	slaBatch = 200

	// requirementId dos avisos do SLA. Prefixo "sla:" para não colidir com requisito de etapa, que usa o id da
	// StageRequirement. É o que dá a idempotência de um aviso por lead.
	taskReqFirstContact = "sla:primeiro-contato"
	taskReqUnassigned   = "sla:sem-dono"
)

// slaMinutesOf: o prazo do funil, já com o padrão aplicado. Valor fora da faixa cai no padrão em vez de derrubar o
// worker — a validação do PUT já recusa isso na entrada, então aqui é só defesa.
func slaMinutesOf(cfg leadAssignConfig) int {
	if cfg.SLAFirstContactMinutes <= 0 || cfg.SLAFirstContactMinutes > slaMaxMinutes {
		return slaDefaultMinutes
	}
	return cfg.SLAFirstContactMinutes
}

// slaOverdueLead: o que o worker precisa saber de um lead atrasado.
type slaOverdueLead struct {
	ID         string
	Name       string
	PipelineID string
	OwnerID    string
	CreatedAt  time.Time
	Minutes    int
}

// minSLAMinutes: o MENOR prazo entre os funis ativos, que é o corte grosso correto da consulta de atrasados. Usar
// o padrão de 60 aqui seria um bug silencioso: um funil configurado com 30 minutos nunca entraria na lista, porque
// o lead de 45 minutos ficaria de fora do corte. Foi o que o teste de integração pegou.
func minSLAMinutes() (int, error) {
	rows, err := db.Query(`SELECT id, config FROM Pipeline WHERE archivedAt IS NULL`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	smallest := slaDefaultMinutes
	for rows.Next() {
		var id string
		var raw sql.NullString
		if err := rows.Scan(&id, &raw); err != nil {
			return 0, err
		}
		if !raw.Valid || raw.String == "" {
			continue // sem config: vale o padrão, que já é o ponto de partida
		}
		cfg, err := parseLeadAssignConfig(raw.String, id)
		if err != nil {
			continue // funil com config ilegível não encurta o corte dos outros
		}
		if m := slaMinutesOf(cfg); m < smallest {
			smallest = m
		}
	}
	return smallest, rows.Err()
}

// overdueFirstContact lista os leads ativos, não arquivados e sem primeiro contato cujo prazo do funil já passou.
// O prazo é por funil, então o corte sai em dois passos: a consulta traz os candidatos mais antigos que o MENOR
// prazo configurado em qualquer funil, e o filtro fino é feito aqui, com o prazo do funil de cada lead.
func overdueFirstContact(now time.Time) ([]slaOverdueLead, error) {
	cut, err := minSLAMinutes()
	if err != nil {
		return nil, err
	}
	rows, err := db.Query(`SELECT l.id, l.name, l.pipelineId, COALESCE(l.ownerMemberId, ''), l.createdAt FROM `+leadTbl+` l
		WHERE l.status = 'ACTIVE' AND l.archivedAt IS NULL AND l.firstContactAt IS NULL AND l.createdAt <= ?
			AND NOT EXISTS (
				SELECT 1 FROM Task t
				WHERE t.requirementId = ? AND t.entityKind = 'lead' AND t.entityId = l.id
			)
		ORDER BY l.createdAt LIMIT ?`, now.Add(-time.Duration(cut)*time.Minute), taskReqFirstContact, slaBatch)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byPipeline := map[string]int{}
	var out []slaOverdueLead
	for rows.Next() {
		var l slaOverdueLead
		var created sql.NullString
		if err := rows.Scan(&l.ID, &l.Name, &l.PipelineID, &l.OwnerID, &created); err != nil {
			return nil, err
		}
		l.CreatedAt = parseDT(created.String)
		if l.CreatedAt.IsZero() {
			continue // data ilegível: não se inventa atraso
		}
		minutes, seen := byPipeline[l.PipelineID]
		if !seen {
			cfg, err := leadAssignConfigOf(db, l.PipelineID)
			if err != nil {
				return nil, err
			}
			minutes = slaMinutesOf(cfg)
			byPipeline[l.PipelineID] = minutes
		}
		l.Minutes = minutes
		if now.Sub(l.CreatedAt) < time.Duration(minutes)*time.Minute {
			continue // este funil dá mais tempo do que o padrão
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// alertFirstContact cria o aviso de um lead atrasado. Devolve true quando o aviso é novo (INSERT IGNORE que gravou),
// para o worker só escrever no histórico uma vez.
func alertFirstContact(l slaOverdueLead, now time.Time) (bool, error) {
	var ownerName string
	if l.OwnerID != "" {
		_ = db.QueryRow(`SELECT COALESCE(name, '') FROM TeamMember WHERE id = ?`, l.OwnerID).Scan(&ownerName)
	}
	res, err := db.Exec(`INSERT IGNORE INTO Task (id, title, tag, source, entityKind, entityId, entityName, pipelineId, requirementId, assignee, assigneeMemberId, dueAt, done, createdAt)
		VALUES (?, ?, 'SLA', 'passo', 'lead', ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
		wfID("t"), "Primeiro contato atrasado", l.ID, clip(l.Name, 255), nullStr(l.PipelineID), taskReqFirstContact,
		nullStr(strings.TrimSpace(ownerName)), nullStr(l.OwnerID), l.CreatedAt.Add(time.Duration(l.Minutes)*time.Minute), now)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// runSLAOnce: uma volta do worker. Devolve quantos avisos novos criou (o outbox.Every loga o número).
func runSLAOnce(now time.Time) int {
	leads, err := overdueFirstContact(now)
	if err != nil {
		log.Printf("⚠️ SLA de primeiro contato: %v", err)
		return 0
	}
	created := 0
	for _, l := range leads {
		isNew, err := alertFirstContact(l, now)
		if err != nil {
			log.Printf("⚠️ aviso de SLA do lead %s: %v", l.ID, err)
			continue
		}
		if !isNew {
			continue
		}
		created++
		// Gatilho do funil (10/12/2026): o worker já sabe que o prazo estourou e já deduplica por `isNew`, então é
		// aqui que "lead.sem_contato" nasce — uma vez por lead, não a cada volta de minuto.
		afterLeadNoContact(l)
		who := "sem responsável, na fila do Gerente"
		if l.OwnerID != "" {
			who = "para o responsável"
		}
		c := ChangeDTO{Actor: "Sistema", Entity: "lead", EntityID: l.ID, EntityName: l.Name, Kind: "event",
			Note: "Primeiro contato passou do prazo do funil (" + minutesLabel(l.Minutes) + "): tarefa criada " + who}
		if validateChange(&c, now) == nil {
			_, _ = saveChanges([]ChangeDTO{c}, "")
		}
	}
	return created
}

// minutesLabel: "90 min" vira "1 h 30 min" para a linha do histórico ficar legível.
func minutesLabel(m int) string {
	if m < 60 {
		return itoa(m) + " min"
	}
	h, rest := m/60, m%60
	if rest == 0 {
		return itoa(h) + " h"
	}
	return itoa(h) + " h " + itoa(rest) + " min"
}

// startLeadSLA liga o worker do SLA. Precisa das duas flags: o lead vive no CRM e a tarefa do aviso, no módulo de
// funis. Sem uma delas, não há onde avisar e o worker não sobe.
func startLeadSLA() {
	if !crmEnabled() || !workflowEnabled() {
		return
	}
	every := time.Duration(env.Int("SLA_WORKER_SECONDS", 60)) * time.Second
	outbox.Every("Worker do SLA de primeiro contato", every, runSLAOnce)
}

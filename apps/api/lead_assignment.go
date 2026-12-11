package main

// WP4-4 (D30): rodízio de leads entre os vendedores.
//
// Decisões do PO que este arquivo implementa:
//   - só Vendedor ATIVO entra no rodízio (Gerente e Admin ficam fora, mesmo podendo ser dono de um lead à mão);
//   - o rodízio é por funil: `Pipeline.config.assignment` = "roundRobin" liga, "manual" (ou vazio) mantém o lead
//     sem dono para o Gerente distribuir;
//   - se o funil restringe donos em `config.ownerIds`, só quem está na lista entra na vez;
//   - sem ninguém elegível o lead fica SEM DONO e o Gerente é avisado — nunca se força um dono inválido.
//
// A vez não tem tabela própria: ela é deduzida do último lead do funil que recebeu dono (o próximo da lista
// ordenada leva o lead novo). Assim o rodízio sobrevive a reinício da API, não desanda quando alguém entra ou sai
// da equipe e não precisa de migração.

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"
)

const (
	assignManual     = "manual"
	assignRoundRobin = "roundRobin"
)

var assignmentModes = map[string]bool{assignManual: true, assignRoundRobin: true}

// leadAssignConfig é o pedaço de Pipeline.config que a distribuição e o SLA leem.
type leadAssignConfig struct {
	Assignment             string   `json:"assignment"`
	OwnerIds               []string `json:"ownerIds"`
	SLAFirstContactMinutes int      `json:"slaFirstContactMinutes"`
}

// eligibleSeller: um vendedor que pode receber lead pelo rodízio.
type eligibleSeller struct {
	ID   string
	Name string
}

// querier é o mínimo que estas funções usam, para rodarem dentro ou fora de uma transação.
type querier interface {
	Query(string, ...any) (*sql.Rows, error)
	QueryRow(string, ...any) *sql.Row
}

// leadAssignConfigOf lê a configuração de distribuição do funil. Funil inexistente ou arquivado devolve a
// configuração vazia (= manual), sem erro: quem chama já trata "não distribuir".
func leadAssignConfigOf(q querier, pipelineID string) (leadAssignConfig, error) {
	var cfg leadAssignConfig
	if strings.TrimSpace(pipelineID) == "" {
		return cfg, nil
	}
	var raw sql.NullString
	err := q.QueryRow(`SELECT config FROM Pipeline WHERE id = ? AND archivedAt IS NULL`, pipelineID).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return cfg, nil
	}
	if err != nil {
		return cfg, err
	}
	if !raw.Valid || raw.String == "" {
		return cfg, nil
	}
	return parseLeadAssignConfig(raw.String, pipelineID)
}

// parseLeadAssignConfig lê só as três chaves que interessam, campo por campo e com tolerância. O `config` do funil
// é um blob que o admin escreve: uma chave com formato inesperado (ownerIds que virou objeto, sla que veio como
// texto) não pode travar a distribuição nem o worker do SLA. JSON quebrado, sim, é erro — aí o funil inteiro está
// corrompido e quem chama precisa saber.
func parseLeadAssignConfig(raw, pipelineID string) (leadAssignConfig, error) {
	var cfg leadAssignConfig
	var fields map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &fields); err != nil {
		return cfg, fmt.Errorf("configuração do funil %s ilegível: %w", pipelineID, err)
	}
	var mode string
	if err := json.Unmarshal(fields["assignment"], &mode); err == nil {
		cfg.Assignment = strings.TrimSpace(mode)
	}
	var owners []string
	if err := json.Unmarshal(fields["ownerIds"], &owners); err == nil {
		cfg.OwnerIds = owners
	}
	var minutes int
	if err := json.Unmarshal(fields["slaFirstContactMinutes"], &minutes); err == nil {
		cfg.SLAFirstContactMinutes = minutes
	}
	return cfg, nil
}

// eligibleSellers: vendedores ativos do rodízio, em ordem estável (createdAt, id) — é essa ordem que define a vez.
// Com ownerIds no funil, só quem está na lista entra; quem está na lista mas não é vendedor ativo fica fora.
func eligibleSellers(q querier, cfg leadAssignConfig) ([]eligibleSeller, error) {
	rows, err := q.Query(`SELECT id, name FROM TeamMember WHERE role = ? AND active = 1 ORDER BY createdAt, id`, roleSeller)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	allowed := map[string]bool{}
	for _, id := range cfg.OwnerIds {
		if id = strings.TrimSpace(id); id != "" {
			allowed[id] = true
		}
	}
	var out []eligibleSeller
	for rows.Next() {
		var s eligibleSeller
		if err := rows.Scan(&s.ID, &s.Name); err != nil {
			return nil, err
		}
		if len(allowed) > 0 && !allowed[s.ID] {
			continue
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// pickRoundRobinSeller escolhe o próximo vendedor elegível do funil pelo rodízio (mesmo se o modo padrão do funil
// for manual — usado pela ação de automação "Atribuir responsável: Rodízio do funil").
func pickRoundRobinSeller(q querier, pipelineID string) (eligibleSeller, bool, error) {
	cfg, err := leadAssignConfigOf(q, pipelineID)
	if err != nil {
		return eligibleSeller{}, false, err
	}
	sellers, err := eligibleSellers(q, cfg)
	if err != nil || len(sellers) == 0 {
		return eligibleSeller{}, false, err
	}
	var last sql.NullString
	err = q.QueryRow(`SELECT ownerMemberId FROM `+leadTbl+`
		WHERE pipelineId = ? AND ownerMemberId IS NOT NULL AND ownerMemberId <> ''
		ORDER BY createdAt DESC, id DESC LIMIT 1`, pipelineID).Scan(&last)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return eligibleSeller{}, false, err
	}
	return nextInRotation(sellers, last.String), true, nil
}

// nextRoundRobinOwner devolve quem leva o próximo lead do funil. ok=false quando o rodízio está desligado ou não
// há vendedor elegível — nos dois casos o lead nasce sem dono, e quem chama decide o que avisar.
func nextRoundRobinOwner(q querier, pipelineID string) (eligibleSeller, bool, error) {
	cfg, err := leadAssignConfigOf(q, pipelineID)
	if err != nil {
		return eligibleSeller{}, false, err
	}
	if cfg.Assignment != assignRoundRobin {
		return eligibleSeller{}, false, nil
	}
	return pickRoundRobinSeller(q, pipelineID)
}

// nextInRotation: dada a ordem dos elegíveis e quem recebeu o último lead, quem é o da vez. Dono desconhecido
// (primeiro lead do funil, ou o último dono saiu da equipe ou da lista do funil) recomeça do primeiro — assim um
// vendedor que sai não trava o rodízio. A lista nunca chega vazia aqui.
func nextInRotation(sellers []eligibleSeller, lastOwnerID string) eligibleSeller {
	for i, s := range sellers {
		if s.ID == lastOwnerID {
			return sellers[(i+1)%len(sellers)]
		}
	}
	return sellers[0]
}

// assignIncomingLead resolve o dono de um lead que está entrando (IngestLead). Devolve o id do membro, ou "" para
// "fica sem dono". Erro de leitura não impede o lead de entrar: o lead sem dono é um estado válido e visível, então
// a falha vai ao log e a distribuição fica para o Gerente.
func assignIncomingLead(q querier, pipelineID string) string {
	owner, ok, err := nextRoundRobinOwner(q, pipelineID)
	if err != nil {
		log.Printf("⚠️ rodízio do funil %s: %v — o lead entra sem dono", pipelineID, err)
		return ""
	}
	if !ok {
		return ""
	}
	return owner.ID
}

// unassignedLeadAlert avisa o Gerente e o Admin de que um lead entrou sem dono com o rodízio ligado (não havia
// vendedor ativo elegível). O aviso é uma tarefa sem responsável — a fila do Gerente, como manda o D36 — mais uma
// linha no histórico do lead. Um aviso por lead: a chave única de Task (requirementId, entityKind, entityId) faz a
// idempotência, então reenvio do formulário não empilha tarefa.
//
// Melhor esforço: o lead já está gravado quando isto roda, então erro aqui só vai ao log.
func unassignedLeadAlert(l LeadDTO, now time.Time) {
	if !workflowEnabled() {
		return // sem o módulo de funis não há tabela Task onde avisar
	}
	cfg, err := leadAssignConfigOf(db, l.PipelineID)
	if err != nil || cfg.Assignment != assignRoundRobin {
		return
	}
	if _, err := db.Exec(`INSERT IGNORE INTO Task (id, title, tag, source, entityKind, entityId, entityName, pipelineId, requirementId, dueAt, done, createdAt)
		VALUES (?, ?, 'SLA', 'passo', 'lead', ?, ?, ?, ?, ?, 0, ?)`,
		wfID("t"), "Distribuir lead: nenhum vendedor ativo no rodízio", l.ID, clip(l.Name, 255), nullStr(l.PipelineID),
		taskReqUnassigned, now, now); err != nil {
		log.Printf("⚠️ aviso de lead sem dono (%s): %v", l.ID, err)
		return
	}
	c := ChangeDTO{Actor: "Sistema", Entity: "lead", EntityID: l.ID, EntityName: l.Name, Kind: "event",
		Note: "Lead entrou sem dono: o rodízio está ligado, mas nenhum vendedor ativo está elegível neste funil"}
	if validateChange(&c, now) == nil {
		_, _ = saveChanges([]ChangeDTO{c}, "")
	}
}

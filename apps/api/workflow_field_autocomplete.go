package main

import (
	"database/sql"
	"errors"
	"strings"
	"time"
)

// resolveCheckedFieldKey devolve a chave canônica do campo ("cnpj", "cpf", "cpf_or_cnpj", "email", "phone")
// quando o requisito é do tipo FIELD e o servidor sabe conferir o preenchimento.
// Requisitos ACTION ou campos personalizados sem conferência no servidor devolvem "".
func resolveCheckedFieldKey(kind, label, fieldKey string) string {
	if kind != "FIELD" {
		return ""
	}
	k := strings.ToLower(strings.TrimSpace(fieldKey))
	if k == "" {
		k = fieldKeyFromTitle(label)
	}
	switch k {
	case "cnpj", "cpf", "cpf_or_cnpj", "email", "phone":
		return k
	case "document":
		return "cpf_or_cnpj"
	default:
		return ""
	}
}

// entitySupportsFieldKey indica se o tipo de registro possui o campo exigido pelo requisito.
func entitySupportsFieldKey(entityKind, key string) bool {
	switch key {
	case "cnpj", "cpf_or_cnpj":
		return entityKind == "company" || entityKind == "opportunity" || entityKind == "lead" || entityKind == "person"
	case "cpf", "email", "phone":
		return entityKind == "person" || entityKind == "opportunity" || entityKind == "lead"
	default:
		return false
	}
}

func fieldSatisfiedForEntity(key, entityKind, entityID string) (bool, error) {
	if !entitySupportsFieldKey(entityKind, key) {
		return false, nil
	}
	switch key {
	case "cpf_or_cnpj":
		if ok, err := fieldSatisfiedForEntity("cnpj", entityKind, entityID); err != nil || ok {
			return ok, err
		}
		return fieldSatisfiedForEntity("cpf", entityKind, entityID)
	case "cnpj":
		company, err := companyOf(entityKind, entityID)
		if err != nil || company == "" {
			return false, err
		}
		var doc sql.NullString
		if err := db.QueryRow(`SELECT document FROM Company WHERE id = ?`, company).Scan(&doc); err != nil && !errors.Is(err, sql.ErrNoRows) {
			return false, err
		}
		return strings.TrimSpace(doc.String) != "", nil
	case "cpf":
		person, err := personOf(entityKind, entityID)
		if err != nil || person == "" {
			return false, err
		}
		var doc sql.NullString
		if err := db.QueryRow(`SELECT documentHash FROM Contact WHERE id = ?`, person).Scan(&doc); err != nil && !errors.Is(err, sql.ErrNoRows) {
			return false, err
		}
		return strings.TrimSpace(doc.String) != "", nil
	case "email", "phone":
		gap, err := contactFieldGap(entityKind, entityID, key, "missing")
		if err != nil {
			return false, err
		}
		return gap == "", nil
	default:
		return false, nil
	}
}

func markFieldTasksDone(taskIDs []string) int {
	if len(taskIDs) == 0 || db == nil {
		return 0
	}
	now := time.Now().UTC()
	doneCount := 0
	for _, id := range taskIDs {
		res, err := db.Exec(`UPDATE Task SET done = 1, doneAt = ?, status = 'DONE' WHERE id = ? AND done = 0`, now, id)
		if err != nil {
			continue
		}
		if n, _ := res.RowsAffected(); n > 0 {
			doneCount += int(n)
		}
	}
	return doneCount
}

type fieldTaskCandidate struct {
	taskID     string
	entityKind string
	entityID   string
	kind       string
	label      string
	fieldKey   string
}

func autoCompleteFieldTasksForEntity(entityKind, entityID string) int {
	if !workflowEnabled() || !crmEnabled() || db == nil || entityKind == "" || entityID == "" {
		return 0
	}
	rows, err := db.Query(
		`SELECT t.id, r.kind, r.label, r.fieldKey
		 FROM Task t
		 JOIN StageRequirement r ON r.id = t.requirementId
		 WHERE t.done = 0 AND t.entityKind = ? AND t.entityId = ? AND r.kind = 'FIELD'`,
		entityKind, entityID,
	)
	if err != nil {
		return 0
	}
	var candidates []fieldTaskCandidate
	for rows.Next() {
		var c fieldTaskCandidate
		var fkey sql.NullString
		if err := rows.Scan(&c.taskID, &c.kind, &c.label, &fkey); err != nil {
			rows.Close()
			return 0
		}
		c.entityKind = entityKind
		c.entityID = entityID
		c.fieldKey = fkey.String
		candidates = append(candidates, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0
	}

	var toComplete []string
	for _, c := range candidates {
		key := resolveCheckedFieldKey(c.kind, c.label, c.fieldKey)
		if key == "" {
			continue
		}
		ok, err := fieldSatisfiedForEntity(key, c.entityKind, c.entityID)
		if err == nil && ok {
			toComplete = append(toComplete, c.taskID)
		}
	}
	return markFieldTasksDone(toComplete)
}

func autoCompleteFieldTasksForCompany(companyID string) int {
	if !workflowEnabled() || !crmEnabled() || db == nil || companyID == "" {
		return 0
	}
	var doc sql.NullString
	if err := db.QueryRow(`SELECT document FROM Company WHERE id = ?`, companyID).Scan(&doc); err != nil || strings.TrimSpace(doc.String) == "" {
		return 0
	}
	rows, err := db.Query(
		`SELECT t.id, t.entityKind, r.kind, r.label, r.fieldKey
		 FROM Task t
		 JOIN StageRequirement r ON r.id = t.requirementId
		 WHERE t.done = 0 AND r.kind = 'FIELD' AND (
		   (t.entityKind = 'company' AND t.entityId = ?)
		   OR (t.entityKind = 'opportunity' AND t.entityId IN (SELECT id FROM Opportunity WHERE companyId = ?))
		   OR (t.entityKind = 'lead' AND t.entityId IN (SELECT id FROM `+leadTbl+` WHERE companyId = ?))
		   OR (t.entityKind = 'person' AND (
		     t.entityId IN (SELECT contactId FROM CompanyStakeholder WHERE companyId = ?)
		     OR t.entityId IN (SELECT id FROM Contact WHERE companyId = ?)
		   ))
		 )`,
		companyID, companyID, companyID, companyID, companyID,
	)
	if err != nil {
		return 0
	}
	var toComplete []string
	for rows.Next() {
		var taskID, entityKind, kind, label string
		var fkey sql.NullString
		if err := rows.Scan(&taskID, &entityKind, &kind, &label, &fkey); err != nil {
			rows.Close()
			return 0
		}
		k := resolveCheckedFieldKey(kind, label, fkey.String)
		if (k == "cnpj" || k == "cpf_or_cnpj") && entitySupportsFieldKey(entityKind, k) {
			toComplete = append(toComplete, taskID)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0
	}
	return markFieldTasksDone(toComplete)
}

func autoCompleteFieldTasksForPerson(personID string) int {
	if !workflowEnabled() || !crmEnabled() || db == nil || personID == "" {
		return 0
	}
	rows, err := db.Query(
		`SELECT t.id, t.entityKind, t.entityId, r.kind, r.label, r.fieldKey
		 FROM Task t
		 JOIN StageRequirement r ON r.id = t.requirementId
		 WHERE t.done = 0 AND r.kind = 'FIELD' AND (
		   (t.entityKind = 'person' AND t.entityId = ?)
		   OR (t.entityKind = 'opportunity' AND t.entityId IN (SELECT id FROM Opportunity WHERE contactId = ?))
		   OR (t.entityKind = 'lead' AND t.entityId IN (SELECT id FROM `+leadTbl+` WHERE personId = ?))
		 )`,
		personID, personID, personID,
	)
	if err != nil {
		return 0
	}
	var candidates []fieldTaskCandidate
	for rows.Next() {
		var c fieldTaskCandidate
		var fkey sql.NullString
		if err := rows.Scan(&c.taskID, &c.entityKind, &c.entityID, &c.kind, &c.label, &fkey); err != nil {
			rows.Close()
			return 0
		}
		c.fieldKey = fkey.String
		candidates = append(candidates, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0
	}

	var toComplete []string
	for _, c := range candidates {
		key := resolveCheckedFieldKey(c.kind, c.label, c.fieldKey)
		if key == "" {
			continue
		}
		ok, err := fieldSatisfiedForEntity(key, c.entityKind, c.entityID)
		if err == nil && ok {
			toComplete = append(toComplete, c.taskID)
		}
	}
	return markFieldTasksDone(toComplete)
}

// gateFieldAlreadyFilled: requisito FIELD cujo campo o servidor sabe conferir e que JÁ está preenchido no registro.
// O gate usa isto para não travar o que já está feito: o dado é a conclusão do requisito, não a tarefa (13/12/2026).
// Requisito ACTION, campo que o servidor não conhece, registro que não tem o campo, banco fora ou CRM desligado
// devolvem false, e aí vale a regra antiga (trava até a tarefa fechar).
func gateFieldAlreadyFilled(kind, label, fieldKey, entityKind, entityID string) bool {
	key := resolveCheckedFieldKey(kind, label, fieldKey)
	if key == "" || entityKind == "" || entityID == "" || db == nil || !crmEnabled() {
		return false
	}
	if !entitySupportsFieldKey(entityKind, key) {
		return false
	}
	ok, err := fieldSatisfiedForEntity(key, entityKind, entityID)
	return err == nil && ok
}

// closeRequirementTask fecha a tarefa aberta de um requisito num registro (o campo já foi preenchido antes de
// alguém abrir a tarefa). Devolve quantas fecharam: 0 quando não existe ou já estava concluída.
func closeRequirementTask(requirementID, entityKind, entityID string) int {
	if db == nil || requirementID == "" || entityKind == "" || entityID == "" {
		return 0
	}
	var id string
	err := db.QueryRow(`SELECT id FROM Task WHERE requirementId = ? AND entityKind = ? AND entityId = ? AND done = 0`, requirementID, entityKind, entityID).Scan(&id)
	if err != nil {
		return 0
	}
	return markFieldTasksDone([]string{id})
}

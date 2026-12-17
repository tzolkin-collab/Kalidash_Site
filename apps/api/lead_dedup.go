package main

// WP4-4 (D29): deduplicação do lead que entra pelo formulário.
//
// Decisão do PO, ao pé da letra:
//   - lead ATIVO com o mesmo e-mail no mesmo ConnectedProject: não cria outro. Registra o novo envio no lead que
//     existe, preenche só os campos que estavam vazios e marca "retornando";
//   - se o lead anterior foi qualificado, perdido ou descartado: cria lead novo marcado "retornando", ligado à
//     mesma pessoa (quem faz isso é o IngestLead, com hadLeadInProject);
//   - dois formulários do mesmo projeto contam como um: a chave é o projeto, não o formulário.
//
// O que a consolidação NÃO faz, de propósito:
//   - não sobrescreve a atribuição do lead. O primeiro toque é do primeiro envio e não se reescreve; o que o novo
//     envio trouxe fica em `customData.lastSubmission`, para a equipe ver sem corromper a origem;
//   - não dispara "lead.criado" outra vez: boas-vindas, follow-up e HubSpot não repetem para quem já é lead;
//   - não troca o dono nem a etapa. Quem está trabalhando o lead continua com ele, onde ele está.
//
// O que ela faz: conta o envio no lead e no projeto, marca o lead como não visto (volta a pedir atenção da
// equipe) e escreve uma linha no histórico.

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"
)

// activeLeadOfProject acha o lead ativo do mesmo e-mail no mesmo projeto. Sem projeto (captura pública da Home) ou
// sem e-mail, não há como afirmar que é a mesma pessoa no mesmo lugar: não deduplica.
func activeLeadOfProject(q querier, in inboundLead) (LeadDTO, bool, error) {
	if in.Project.ID == "" || strings.TrimSpace(in.Email) == "" {
		return LeadDTO{}, false, nil
	}
	row := q.QueryRow(`SELECT `+leadCols+` FROM `+leadTbl+`
		WHERE projectId = ? AND LOWER(email) = ? AND status = 'ACTIVE' AND archivedAt IS NULL
		ORDER BY createdAt LIMIT 1`, in.Project.ID, strings.ToLower(in.Email))
	lead, err := scanLead(row)
	if errors.Is(err, sql.ErrNoRows) {
		return LeadDTO{}, false, nil
	}
	if err != nil {
		return LeadDTO{}, false, err
	}
	return lead, true, nil
}

// hadLeadInProject: este e-mail já deixou lead neste projeto antes (em qualquer situação)? É o que marca
// "retornando" no lead novo quando o anterior já saiu de ACTIVE.
func hadLeadInProject(q querier, in inboundLead) (bool, error) {
	if in.Project.ID == "" || strings.TrimSpace(in.Email) == "" {
		return false, nil
	}
	var n int
	if err := q.QueryRow(`SELECT COUNT(*) FROM `+leadTbl+` WHERE projectId = ? AND LOWER(email) = ?`,
		in.Project.ID, strings.ToLower(in.Email)).Scan(&n); err != nil {
		return false, err
	}
	return n > 0, nil
}

// fillIfEmpty devolve o valor a gravar: o que já estava, se estava preenchido; senão o que chegou agora.
func fillIfEmpty(current, incoming string) string {
	if strings.TrimSpace(current) != "" {
		return current
	}
	return strings.TrimSpace(incoming)
}

// mergeSubmission acrescenta ao customData o registro do novo envio, sem tocar nas chaves de sistema que já
// estavam lá (atribuição, origem, correspondência). `submissions` conta os envios do lead — 2 no primeiro reenvio,
// porque o primeiro envio é o próprio lead.
func mergeSubmission(current map[string]any, in inboundLead, now time.Time) map[string]any {
	merged := map[string]any{}
	for k, v := range current {
		merged[k] = v
	}
	count := 1
	switch v := merged["submissions"].(type) {
	case float64: // JSON do banco volta como float64
		count = int(v)
	case int:
		count = v
	}
	merged["submissions"] = count + 1
	merged["lastSubmissionAt"] = now.UTC().Format(time.RFC3339)
	// O que o envio de agora trouxe, à parte: a atribuição do lead continua sendo a do primeiro toque.
	last := map[string]any{"at": now.UTC().Format(time.RFC3339)}
	if in.Form != nil {
		last["formId"] = in.Form.ID
		last["formName"] = in.Form.Name
	}
	for _, k := range []string{"via", "formSource", "materialSlug", "materialCode", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "channel", "pageUrl"} {
		if v, ok := in.Custom[k]; ok && strOf(v) != "" {
			last[k] = strOf(v)
		} else if av := attrValue(in.Custom["attribution"], k); av != "" {
			last[k] = av
		}
	}
	if answers, ok := in.Custom["formAnswers"]; ok && answers != nil {
		last["formAnswers"] = answers
	}
	if msg := strings.TrimSpace(in.Message); msg != "" {
		last["message"] = clip(msg, 4000)
	}
	merged["lastSubmission"] = last
	return merged
}

// consolidateSubmission grava o novo envio no lead que já existe e devolve esse lead com Deduped=true. Roda dentro
// da transação do IngestLead: ou o envio inteiro conta, ou nada conta.
func consolidateSubmission(tx *sql.Tx, lead LeadDTO, in inboundLead, now time.Time) (LeadDTO, error) {
	name := fillIfEmpty(lead.Name, in.Name)
	phone := fillIfEmpty(lead.Phone, in.Phone)
	message := fillIfEmpty(lead.Message, in.Message)
	custom := mergeSubmission(lead.CustomData, in, now)
	raw, err := json.Marshal(custom)
	if err != nil {
		return LeadDTO{}, err
	}
	// wasSeen volta a 0: um envio novo pede atenção da equipe outra vez. Etapa, dono e atribuição ficam como estão.
	if _, err := tx.Exec(`UPDATE `+leadTbl+` SET name = ?, phone = ?, message = ?, customData = ?,
		returningClient = 1, wasSeen = 0, updatedAt = ? WHERE id = ?`,
		clip(name, 255), nullStr(clip(phone, 40)), nullStr(clip(message, 4000)), string(raw), now, lead.ID); err != nil {
		return LeadDTO{}, err
	}
	// O envio aconteceu: conta no projeto e no formulário, como contaria um lead novo.
	if _, err := tx.Exec(`UPDATE ConnectedProject SET submissions = submissions + 1, lastSubmissionAt = ? WHERE id = ?`, now, in.Project.ID); err != nil {
		return LeadDTO{}, err
	}
	if in.Form != nil {
		if _, err := tx.Exec(`UPDATE TrackedForm SET submissions = submissions + 1, lastSubmissionAt = ? WHERE id = ? AND projectId = ?`, now, in.Form.ID, in.Project.ID); err != nil {
			return LeadDTO{}, err
		}
	}
	if err := tx.Commit(); err != nil {
		return LeadDTO{}, err
	}
	fresh, err := getLeadRecord(lead.ID)
	if err != nil {
		return fresh, err
	}
	fresh.Deduped, fresh.Returning = true, true
	if !in.Test {
		// Re-engajamento (11/12/2026): se pediu outro material, entrega o e-mail (idempotente por e-mail + slug),
		// e emite o gatilho lead.novo_envio para regras de re-engajamento (ex.: baixou material e depois pediu diagnóstico).
		emitMaterialRequested(fresh, in)
		afterLeadResubmitted(fresh, in.Project.SourceName, now)
	}
	// Histórico (só-acréscimo), melhor esforço: o envio já está gravado. Vale também para envio de teste, como o
	// "create" do IngestLead — é registro de auditoria, e quem testa a LP também precisa ver o que entrou.
	via, _ := in.Custom["via"].(string)
	c := ChangeDTO{Actor: in.Actor, Entity: "lead", EntityID: fresh.ID, EntityName: fresh.Name, Kind: "event",
		Note: "Novo envio do mesmo e-mail neste projeto (" + via + "): registrado no lead que já existia, sem criar outro"}
	if err := validateChange(&c, now); err != nil {
		log.Printf("⚠️ histórico do envio consolidado (%s): %v", fresh.ID, err)
	} else if _, err := saveChanges([]ChangeDTO{c}, in.ClientIP); err != nil {
		log.Printf("⚠️ histórico do envio consolidado (%s): %v", fresh.ID, err)
	}
	return fresh, nil
}

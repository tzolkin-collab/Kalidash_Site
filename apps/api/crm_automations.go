package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"

	"kalidash-logs/internal/platform/mail"
	"kalidash-logs/internal/platform/mail/resend"
)

// Lado do CRM nas automações de e-mail (internal/automations): o que dispara a partir de oportunidades e a
// checagem do lead na hora do envio.

// emitOpportunityWon: chamado depois de mover a oportunidade para uma etapa Ganha. Melhor esforço (não derruba o
// movimento); o destinatário é o contato da oportunidade.
func emitOpportunityWon(oppID string) {
	if !emailAutomationsEnabled() {
		return
	}
	var title string
	var name, email sql.NullString
	err := db.QueryRow(`SELECT o.title, c.name, c.email FROM Opportunity o LEFT JOIN Contact c ON c.id = o.contactId WHERE o.id = ?`, oppID).Scan(&title, &name, &email)
	if err != nil {
		log.Printf("⚠️ e-mail automático (ganho %s): %v", oppID, err)
		return
	}
	if !email.Valid || strings.TrimSpace(email.String) == "" {
		return
	}
	if _, err := enqueueEmailEvent(db, emailEvent{
		Event: "oportunidade.ganha", EntityKind: "opportunity", EntityID: oppID, EntityName: title, To: email.String,
		Vars: map[string]string{"nome": name.String, "oportunidade": title},
	}, time.Now()); err != nil {
		log.Printf("⚠️ e-mail automático (ganho %s): %v", oppID, err)
	}
}

// movedToWon: o movimento levou a oportunidade a Ganho. O admin avisa (won:true); com WORKFLOW_API=1 o servidor
// confere também pelo tipo da etapa, para não depender só do que o cliente diz.
func movedToWon(stage string, wonAt any) bool {
	if wonAt != nil {
		return true
	}
	if workflowEnabled() {
		if kind, err := stageKindOf(stage); err == nil && kind == "WON" {
			return true
		}
	}
	return false
}

// resendSendJob é trocável nos testes: nenhum teste fala com o Resend de verdade.
var resendSendJob = func(to, subject, htmlBody, idemKey string) (string, error) {
	return resend.FromEnv().Send(context.Background(), mail.Message{To: []string{to}, Subject: subject, HTML: htmlBody, IdempotencyKey: idemKey})
}

// leadStopReason: para o follow-up, o lead precisa continuar ativo e sem primeiro contato. "" = enviar.
func leadStopReason(leadID string) (string, error) {
	var status string
	var first sql.NullTime
	err := db.QueryRow(`SELECT status, firstContactAt FROM `+leadTbl+` WHERE id = ?`, leadID).Scan(&status, &first)
	if errors.Is(err, sql.ErrNoRows) {
		return "o lead não existe mais", nil
	}
	if err != nil {
		return "", err
	}
	if status != "ACTIVE" {
		return "o lead não está mais ativo", nil
	}
	if first.Valid {
		return "o lead já teve o primeiro contato", nil
	}
	return "", nil
}

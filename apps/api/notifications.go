package main

import (
	"database/sql"
	"log"
	"net/http"
	"strings"
	"time"

	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/text"
)

// Tabela e API real de notificações internas da equipe (destrava a ação `notificar.equipe` no servidor
// e sincroniza com o sino NotificationBell no admin).

const teamNotificationSchema = `
CREATE TABLE IF NOT EXISTS TeamNotification (
	id VARCHAR(64) PRIMARY KEY,
	memberId VARCHAR(64) NOT NULL DEFAULT '',
	category VARCHAR(20) NOT NULL DEFAULT 'notificacao',
	title VARCHAR(255) NOT NULL,
	detail VARCHAR(1000) NOT NULL DEFAULT '',
	entityKind VARCHAR(24) NOT NULL DEFAULT '',
	entityId VARCHAR(64) NOT NULL DEFAULT '',
	readAt DATETIME NULL,
	createdAt DATETIME NOT NULL,
	INDEX idx_team_notif_member (memberId, createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func ensureNotificationSchema() {
	for _, stmt := range splitStatements(teamNotificationSchema) {
		if _, err := db.Exec(stmt); err != nil {
			log.Fatalf("❌ Erro ao criar tabela de notificações da equipe: %v", err)
		}
	}
	log.Println("✅ Tabela de notificações da equipe pronta (TeamNotification)")
}

type teamNotificationEntityRef struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
}

type teamNotificationDTO struct {
	ID        string                     `json:"id"`
	At        time.Time                  `json:"at"`
	Category  string                     `json:"category"`
	Read      bool                       `json:"read"`
	Title     string                     `json:"title"`
	Detail    string                     `json:"detail"`
	EntityRef *teamNotificationEntityRef `json:"entityRef,omitempty"`
}

func registerNotificationRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/notifications", enableCORS(handleNotificationsList))
	mux.HandleFunc("/api/notifications/read-all", enableCORS(handleNotificationsReadAll))
	mux.HandleFunc("/api/notifications/{id}/read", enableCORS(handleNotificationRead))
}

func currentMemberID(r *http.Request) string {
	if m, ok := principalOf(r); ok {
		return m.ID
	}
	return ""
}

func handleNotificationsList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	limit := atoiOr(r.URL.Query().Get("limit"), 50)
	if limit < 1 || limit > 100 {
		limit = 50
	}
	mid := currentMemberID(r)
	var rows *sql.Rows
	var err error
	if mid != "" {
		// Vendedor (sem leads:read) enxerga apenas notificações direcionadas a ele; linhas antigas com memberId = ''
		// ficam visíveis somente para quem já vê toda a base (Admin/Gerente).
		if m, ok := principalOf(r); ok && hasScope(m.Scopes, "leads:read") {
			rows, err = db.Query(`SELECT id, category, title, detail, entityKind, entityId, readAt, createdAt
				FROM TeamNotification
				WHERE memberId = '' OR memberId = ?
				ORDER BY createdAt DESC LIMIT ?`, mid, limit)
		} else {
			rows, err = db.Query(`SELECT id, category, title, detail, entityKind, entityId, readAt, createdAt
				FROM TeamNotification
				WHERE memberId = ?
				ORDER BY createdAt DESC LIMIT ?`, mid, limit)
		}
	} else {
		rows, err = db.Query(`SELECT id, category, title, detail, entityKind, entityId, readAt, createdAt
			FROM TeamNotification
			ORDER BY createdAt DESC LIMIT ?`, limit)
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	defer rows.Close()
	out := []teamNotificationDTO{}
	for rows.Next() {
		var d teamNotificationDTO
		var kind, eid string
		var readAt sql.NullTime
		if err := rows.Scan(&d.ID, &d.Category, &d.Title, &d.Detail, &kind, &eid, &readAt, &d.At); err != nil {
			httpx.Err(w, err)
			return
		}
		d.Read = readAt.Valid
		if kind != "" && eid != "" {
			d.EntityRef = &teamNotificationEntityRef{Kind: kind, ID: eid}
		}
		out = append(out, d)
	}
	writeJSON(w, http.StatusOK, out)
}

func handleNotificationRead(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	id := r.PathValue("id")
	mid := currentMemberID(r)
	var err error
	if mid != "" {
		// Quem vê broadcasts antigos (memberId = '', com leads:read) também consegue marcá-los como lidos.
		if m, ok := principalOf(r); ok && hasScope(m.Scopes, "leads:read") {
			_, err = db.Exec(`UPDATE TeamNotification SET readAt = COALESCE(readAt, ?) WHERE id = ? AND (memberId = ? OR memberId = '')`, time.Now(), id, mid)
		} else {
			_, err = db.Exec(`UPDATE TeamNotification SET readAt = COALESCE(readAt, ?) WHERE id = ? AND memberId = ?`, time.Now(), id, mid)
		}
	} else {
		_, err = db.Exec(`UPDATE TeamNotification SET readAt = COALESCE(readAt, ?) WHERE id = ?`, time.Now(), id)
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func handleNotificationsReadAll(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w)
		return
	}
	mid := currentMemberID(r)
	var err error
	if mid != "" {
		if m, ok := principalOf(r); ok && hasScope(m.Scopes, "leads:read") {
			_, err = db.Exec(`UPDATE TeamNotification SET readAt = ? WHERE readAt IS NULL AND (memberId = ? OR memberId = '')`, time.Now(), mid)
		} else {
			_, err = db.Exec(`UPDATE TeamNotification SET readAt = ? WHERE readAt IS NULL AND memberId = ?`, time.Now(), mid)
		}
	} else {
		_, err = db.Exec(`UPDATE TeamNotification SET readAt = ? WHERE readAt IS NULL`, time.Now())
	}
	if err != nil {
		httpx.Err(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// parseNotifyDetail aceita "<destinatário>|<mensagem>" ou só "<destinatário>".
func parseNotifyDetail(detail string) (target, message string) {
	raw := strings.TrimSpace(detail)
	// Sufixo opcional "|som:<id>" é só do navegador (som da notificação): não faz parte da mensagem.
	if i := strings.LastIndex(raw, "|som:"); i >= 0 && !strings.ContainsAny(raw[i+5:], "| ") {
		raw = strings.TrimSpace(raw[:i])
	}
	if strings.Contains(raw, "|") {
		a, b, _ := strings.Cut(raw, "|")
		return strings.TrimSpace(a), strings.TrimSpace(b)
	}
	return raw, ""
}

// resolveNotifyRecipients define a lista individual de memberIds que devem receber a notificação.
// Com AUTH_API=1 nunca grava memberId = '' (broadcast global), evitando vazamento de leads sem dono para
// vendedores e garantindo que o estado `readAt` seja independente por pessoa.
func resolveNotifyRecipients(target string, ctx autoEntityContext) (recipients []string, targetLabel string, err error) {
	low := strings.ToLower(target)
	if !authEnabled() {
		switch {
		case target == "" || strings.Contains(low, "equipe") || strings.Contains(low, "todos"):
			return []string{""}, "toda a equipe", nil
		case strings.Contains(low, "respons") || strings.Contains(low, "dono"):
			if ctx.OwnerID != "" {
				return []string{ctx.OwnerID}, firstNonEmpty(ctx.OwnerName, "responsável"), nil
			}
			return []string{""}, "equipe (sem responsável)", nil
		default:
			return []string{""}, target, nil
		}
	}

	members, listErr := authDB.ListMembers()
	if listErr != nil {
		return nil, "", listErr
	}
	managers := func() []string {
		var ids []string
		for _, m := range members {
			if m.Active && hasScope(m.Scopes, "leads:read") {
				ids = append(ids, m.ID)
			}
		}
		return ids
	}

	switch {
	case target == "" || strings.Contains(low, "equipe") || strings.Contains(low, "todos"):
		seen := map[string]bool{}
		for _, id := range managers() {
			seen[id] = true
			recipients = append(recipients, id)
		}
		if ctx.OwnerID != "" && !seen[ctx.OwnerID] {
			for _, m := range members {
				if m.Active && m.ID == ctx.OwnerID {
					recipients = append(recipients, m.ID)
					break
				}
			}
		}
		return recipients, "toda a equipe", nil
	case strings.Contains(low, "respons") || strings.Contains(low, "dono"):
		if ctx.OwnerID != "" {
			return []string{ctx.OwnerID}, firstNonEmpty(ctx.OwnerName, "responsável"), nil
		}
		// Lead/oportunidade sem dono vai apenas para quem tem visão global (Admin/Gerente), nunca para SELLER.
		return managers(), "gestão (sem responsável)", nil
	default:
		for _, m := range members {
			if m.Active && (m.ID == target || strings.EqualFold(m.Name, target) || strings.EqualFold(m.Email, target)) {
				return []string{m.ID}, firstNonEmpty(m.Name, m.Email), nil
			}
		}
		return nil, "", permanent("ninguém ativo da equipe com %q", target)
	}
}

// actionNotifyTeam grava a notificação no banco (TeamNotification) individualmente para cada destinatário.
func actionNotifyTeam(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	target, customMsg := parseNotifyDetail(j.Detail)
	recipients, targetLabel, err := resolveNotifyRecipients(target, ctx)
	if err != nil {
		return "", err
	}
	if len(recipients) == 0 {
		return "Nenhum membro ativo elegível para receber a notificação", nil
	}

	entityLabel := firstNonEmpty(ctx.Name, j.EntityName, j.EntityID)
	title := text.Trunc(firstNonEmpty(j.StepName, "Automação do funil")+": "+entityLabel, 255)
	detailText := customMsg
	if detailText == "" {
		if ctx.StageName != "" {
			detailText = "Etapa: " + ctx.StageName
		} else if ctx.SourceName != "" {
			detailText = "Fonte: " + ctx.SourceName
		}
	} else {
		detailText = renderAutoTemplate(detailText, ctx)
	}

	for _, memberID := range recipients {
		if _, err := db.Exec(`INSERT INTO TeamNotification (id, memberId, category, title, detail, entityKind, entityId, createdAt)
			VALUES (?, ?, 'notificacao', ?, ?, ?, ?, ?)`,
			wfID("ntf"), memberID, title, text.Trunc(detailText, 1000), text.Trunc(j.EntityKind, 24), text.Trunc(j.EntityID, 64), now); err != nil {
			return "", err
		}
	}
	return "Notificação enviada para " + targetLabel, nil
}

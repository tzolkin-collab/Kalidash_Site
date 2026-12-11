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
		rows, err = db.Query(`SELECT id, category, title, detail, entityKind, entityId, readAt, createdAt
			FROM TeamNotification
			WHERE memberId = '' OR memberId = ?
			ORDER BY createdAt DESC LIMIT ?`, mid, limit)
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
		_, err = db.Exec(`UPDATE TeamNotification SET readAt = COALESCE(readAt, ?) WHERE id = ? AND (memberId = '' OR memberId = ?)`, time.Now(), id, mid)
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
		_, err = db.Exec(`UPDATE TeamNotification SET readAt = ? WHERE readAt IS NULL AND (memberId = '' OR memberId = ?)`, time.Now(), mid)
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
	if strings.Contains(raw, "|") {
		a, b, _ := strings.Cut(raw, "|")
		return strings.TrimSpace(a), strings.TrimSpace(b)
	}
	return raw, ""
}

// actionNotifyTeam grava a notificação no banco (TeamNotification) para o responsável, membro ou equipe.
func actionNotifyTeam(j autoJob, ctx autoEntityContext, now time.Time) (string, error) {
	target, customMsg := parseNotifyDetail(j.Detail)
	memberID := ""
	targetLabel := "equipe"

	low := strings.ToLower(target)
	switch {
	case target == "" || strings.Contains(low, "equipe") || strings.Contains(low, "todos"):
		memberID = ""
		targetLabel = "toda a equipe"
	case strings.Contains(low, "respons") || strings.Contains(low, "dono"):
		memberID = ctx.OwnerID
		if ctx.OwnerName != "" {
			targetLabel = ctx.OwnerName
		} else if memberID != "" {
			targetLabel = "responsável"
		} else {
			targetLabel = "equipe (sem responsável)"
		}
	default:
		if authEnabled() {
			if members, err := authDB.ListMembers(); err == nil {
				for _, m := range members {
					if m.Active && (m.ID == target || strings.EqualFold(m.Name, target) || strings.EqualFold(m.Email, target)) {
						memberID = m.ID
						targetLabel = m.Name
						break
					}
				}
			}
		}
		if memberID == "" {
			targetLabel = target
		}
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

	if _, err := db.Exec(`INSERT INTO TeamNotification (id, memberId, category, title, detail, entityKind, entityId, createdAt)
		VALUES (?, ?, 'notificacao', ?, ?, ?, ?, ?)`,
		wfID("ntf"), memberID, title, text.Trunc(detailText, 1000), text.Trunc(j.EntityKind, 24), text.Trunc(j.EntityID, 64), now); err != nil {
		return "", err
	}
	return "Notificação enviada para " + targetLabel, nil
}

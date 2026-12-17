package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
)

// Leads (tabela Lead). JSON espelha Lead de apps/admin/src/domain.ts. Lead não é oportunidade:
// qualificar cria a oportunidade e marca o lead como QUALIFIED (convertedOpportunityId).

type LeadDTO struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Email      string `json:"email"`
	Phone      string `json:"phone,omitempty"`
	PersonID   string `json:"personId,omitempty"`
	CompanyID  string `json:"companyId,omitempty"`
	PipelineID string `json:"pipelineId"`
	StageID    string `json:"stageId"`
	Origin     string `json:"origin"`     // INBOUND | OUTBOUND
	SourceName string `json:"sourceName"` // inbound: a fonte; outbound: quem da equipe trouxe
	Owner      string `json:"owner,omitempty"`
	// OwnerID: responsável na equipe (TeamMember.id). Owner segue sendo o texto de quem trouxe um lead outbound.
	OwnerID                string         `json:"ownerId,omitempty"`
	EstimatedValue         *float64       `json:"estimatedValue,omitempty"`
	ExpectedCloseAt        *FlexTime      `json:"expectedCloseAt,omitempty"`
	Tags                   []string       `json:"tags"`
	Message                string         `json:"message,omitempty"`
	Status                 string         `json:"status"`                  // ACTIVE | QUALIFIED | DISCARDED
	DiscardReason          string         `json:"discardReason,omitempty"` // da lista do funil (Pipeline.config.lostReasons), WP4-2
	DiscardNote            string         `json:"discardNote,omitempty"`   // texto livre; obrigatório quando o motivo é "Outro"
	WasSeen                bool           `json:"wasSeen"`
	FirstContactAt         *FlexTime      `json:"firstContactAt,omitempty"`
	ConvertedOpportunityID string         `json:"convertedOpportunityId,omitempty"`
	ReturningClient        bool           `json:"returningClient,omitempty"`
	CustomData             map[string]any `json:"customData,omitempty"`
	ArchivedAt             *FlexTime      `json:"archivedAt,omitempty"`
	CreatedAt              *FlexTime      `json:"createdAt,omitempty"`
	// ProjectID: o ConnectedProject de onde o lead veio (D29). Vazio na captura pública da Home e no lead manual.
	ProjectID string `json:"projectId,omitempty"`
	// Deduped e Returning só aparecem na resposta da ENTRADA de lead (connect.js, API direta e captura pública):
	// não são colunas, não voltam nas listagens e não mudam o payload que o site manda. Deduped=true diz que este
	// envio foi consolidado num lead ativo que já existia no mesmo projeto, e `id` é o do lead existente.
	Deduped   bool `json:"deduped,omitempty"`
	Returning bool `json:"returning,omitempty"`
}

var (
	leadOrigins  = map[string]bool{"INBOUND": true, "OUTBOUND": true}
	leadStatuses = map[string]bool{"ACTIVE": true, "QUALIFIED": true, "DISCARDED": true}
)

func validateLeadRecord(l *LeadDTO) error {
	l.Name = clean(l.Name, 255)
	l.Email = strings.ToLower(clean(l.Email, 255))
	l.Phone = clean(l.Phone, 40)
	l.SourceName = clean(l.SourceName, 255)
	l.Owner = clean(l.Owner, 120)
	l.Message = clean(l.Message, 4000)
	l.DiscardReason = clean(l.DiscardReason, 255)
	l.DiscardNote = clean(l.DiscardNote, 500)
	l.Tags = cleanStrings(l.Tags, 60)
	if l.Name == "" {
		return errors.New("o lead precisa de um nome")
	}
	if l.Email != "" && !emailRe.MatchString(l.Email) {
		return errors.New("e-mail inválido")
	}
	if l.Email == "" && l.Phone == "" {
		return errors.New("informe ao menos um contato (e-mail ou telefone)")
	}
	for _, id := range []string{l.PersonID, l.CompanyID, l.ConvertedOpportunityID} {
		if id != "" && !idRe.MatchString(id) {
			return errors.New("id de vínculo inválido")
		}
	}
	if !idRe.MatchString(l.PipelineID) || !idRe.MatchString(l.StageID) {
		return errors.New("o lead precisa de funil e etapa")
	}
	if !leadOrigins[l.Origin] {
		return errors.New("origem inválida (INBOUND ou OUTBOUND)")
	}
	// Regra do domínio: todo lead tem uma fonte (inbound) ou um contato interno que o trouxe (outbound).
	if l.SourceName == "" {
		return errors.New("o lead precisa de uma fonte (inbound) ou de quem o trouxe (outbound)")
	}
	if l.Status == "" {
		l.Status = "ACTIVE"
	}
	if !leadStatuses[l.Status] {
		return errors.New("situação inválida")
	}
	v, ok := normalizeMoney(l.EstimatedValue)
	if !ok {
		return errors.New("valor estimado inválido")
	}
	l.EstimatedValue = v
	if len(l.Tags) > 30 {
		return errors.New("tags demais (máx. 30)")
	}
	if raw, _ := json.Marshal(l.CustomData); len(raw) > 64<<10 {
		return errors.New("campos personalizados passam de 64 KB")
	}
	return nil
}

// LEAD é palavra reservada no MySQL 8: sempre citada.
const leadTbl = "`Lead`"

const leadCols = `id, name, email, phone, personId, companyId, pipelineId, stageId, origin, sourceName, owner, estimatedValue, expectedCloseAt, tags, message, status, discardReason, wasSeen, firstContactAt, convertedOpportunityId, returningClient, customData, archivedAt, createdAt, ownerMemberId, discardNote, projectId`

func scanLead(sc interface{ Scan(...any) error }) (LeadDTO, error) {
	var l LeadDTO
	var discardNote, ownerMember, phone, person, company, owner, expected, message, discard, firstContact, converted, archived, created, project sql.NullString
	var value sql.NullFloat64
	var tags, custom []byte
	if err := sc.Scan(&l.ID, &l.Name, &l.Email, &phone, &person, &company, &l.PipelineID, &l.StageID, &l.Origin, &l.SourceName, &owner, &value, &expected, &tags, &message, &l.Status, &discard,
		&l.WasSeen, &firstContact, &converted, &l.ReturningClient, &custom, &archived, &created, &ownerMember, &discardNote, &project); err != nil {
		return l, err
	}
	l.OwnerID, l.DiscardNote, l.ProjectID = ownerMember.String, discardNote.String, project.String
	l.Phone, l.PersonID, l.CompanyID, l.Owner, l.Message, l.DiscardReason, l.ConvertedOpportunityID = phone.String, person.String, company.String, owner.String, message.String, discard.String, converted.String
	if value.Valid {
		l.EstimatedValue = &value.Float64
	}
	l.ExpectedCloseAt, l.FirstContactAt, l.ArchivedAt, l.CreatedAt = flexFrom(expected.String), flexFrom(firstContact.String), flexFrom(archived.String), flexFrom(created.String)
	l.Tags = decodeJSON(tags, []string{})
	l.CustomData = decodeJSON(custom, map[string]any(nil))
	return l, nil
}

func saveLeadRecord(l *LeadDTO, replace bool) error {
	now := time.Now()
	if !replace {
		_, err := db.Exec(`INSERT INTO `+leadTbl+` (id, name, email, phone, personId, companyId, pipelineId, stageId, origin, sourceName, owner, estimatedValue, expectedCloseAt, tags, message, status, discardReason, wasSeen, firstContactAt, convertedOpportunityId, returningClient, customData, archivedAt, createdAt, updatedAt, ownerMemberId, discardNote, projectId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			l.ID, l.Name, l.Email, nullStr(l.Phone), nullStr(l.PersonID), nullStr(l.CompanyID), l.PipelineID, l.StageID, l.Origin, l.SourceName, nullStr(l.Owner), l.EstimatedValue, ptrTime(l.ExpectedCloseAt),
			jsonOrNull(l.Tags), nullStr(l.Message), l.Status, nullStr(l.DiscardReason), l.WasSeen, ptrTime(l.FirstContactAt), nullStr(l.ConvertedOpportunityID), l.ReturningClient, jsonOrNull(l.CustomData),
			ptrTime(l.ArchivedAt), now, now, nullStr(l.OwnerID), nullStr(l.DiscardNote), nullStr(l.ProjectID))
		return err
	}
	res, err := db.Exec(`UPDATE `+leadTbl+` SET name = ?, email = ?, phone = ?, personId = ?, companyId = ?, pipelineId = ?, stageId = ?, origin = ?, sourceName = ?, owner = ?, estimatedValue = ?, expectedCloseAt = ?, tags = ?, message = ?, status = ?, discardReason = ?, wasSeen = ?, firstContactAt = ?, convertedOpportunityId = ?, returningClient = ?, customData = ?, archivedAt = ?, updatedAt = ?, ownerMemberId = ?, discardNote = ?, projectId = ? WHERE id = ?`,
		l.Name, l.Email, nullStr(l.Phone), nullStr(l.PersonID), nullStr(l.CompanyID), l.PipelineID, l.StageID, l.Origin, l.SourceName, nullStr(l.Owner), l.EstimatedValue, ptrTime(l.ExpectedCloseAt),
		jsonOrNull(l.Tags), nullStr(l.Message), l.Status, nullStr(l.DiscardReason), l.WasSeen, ptrTime(l.FirstContactAt), nullStr(l.ConvertedOpportunityID), l.ReturningClient, jsonOrNull(l.CustomData),
		ptrTime(l.ArchivedAt), now, nullStr(l.OwnerID), nullStr(l.DiscardNote), nullStr(l.ProjectID), l.ID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		var k int
		if err := db.QueryRow(`SELECT COUNT(*) FROM `+leadTbl+` WHERE id = ?`, l.ID).Scan(&k); err != nil || k == 0 {
			return errNotFound
		}
	}
	return nil
}

func getLeadRecord(id string) (LeadDTO, error) {
	l, err := scanLead(db.QueryRow(`SELECT `+leadCols+` FROM `+leadTbl+` WHERE id = ?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return l, errNotFound
	}
	return l, err
}

// GET /api/crm/leads (?pipelineId=&stageId=&status=&personId=&companyId=&archived=1&q=&limit=&offset=) e POST.
func handleCRMLeads(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		where, args := `1=1`, []any{}
		qs := r.URL.Query()
		if qs.Get("archived") != "1" {
			where += ` AND archivedAt IS NULL`
		}
		for _, f := range [][2]string{{"pipelineId", "pipelineId"}, {"stageId", "stageId"}, {"personId", "personId"}, {"companyId", "companyId"}} {
			if v := qs.Get(f[0]); v != "" {
				where += ` AND ` + f[1] + ` = ?`
				args = append(args, v)
			}
		}
		if v := qs.Get("status"); leadStatuses[v] {
			where += ` AND status = ?`
			args = append(args, v)
		}
		if me, restricted := ownRestriction(r, "leads", false); restricted { // leads:own: só os dele (WP3b, D4)
			where += ` AND ownerMemberId = ?`
			args = append(args, me)
		}
		if q := strings.TrimSpace(qs.Get("q")); q != "" {
			like := "%" + strings.ReplaceAll(strings.ReplaceAll(q, "%", ""), "_", "") + "%"
			where += ` AND (name LIKE ? OR email LIKE ?)`
			args = append(args, like, like)
		}
		var total int
		if err := db.QueryRow(`SELECT COUNT(*) FROM `+leadTbl+` WHERE `+where, args...).Scan(&total); err != nil {
			writeErr(w, err)
			return
		}
		pg := readPage(r)
		rows, err := db.Query(`SELECT `+leadCols+` FROM `+leadTbl+` WHERE `+where+` ORDER BY createdAt DESC, id LIMIT ? OFFSET ?`, append(args, pg.limit, pg.offset)...)
		if err != nil {
			writeErr(w, err)
			return
		}
		defer rows.Close()
		out := []LeadDTO{}
		for rows.Next() {
			l, err := scanLead(rows)
			if err != nil {
				writeErr(w, err)
				return
			}
			out = append(out, l)
		}
		if err := rows.Err(); err != nil {
			writeErr(w, err)
			return
		}
		w.Header().Set("X-Total-Count", itoa(total))
		writeJSON(w, http.StatusOK, out)
	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 128<<10)
		var l LeadDTO
		if err := json.NewDecoder(r.Body).Decode(&l); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		if l.ID != "" && !idRe.MatchString(l.ID) {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "id inválido"})
			return
		}
		if l.ID == "" {
			l.ID = wfID("l")
		}
		if err := validateLeadRecord(&l); err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		if me, restricted := ownRestriction(r, "leads", true); restricted {
			l.OwnerID = me // quem só enxerga o que é dele cria sempre em seu nome
		}
		if l.OwnerID != "" {
			if err := checkOwnerMember(l.OwnerID); err != nil {
				writeLinkErr(w, err)
				return
			}
		}
		if err := leadLifecycleRules(&l, nil); err != nil { // WP4-2: QUALIFIED só por .../qualify; descarte com motivo da lista
			writeLinkErr(w, err)
			return
		}
		if workflowEnabled() { // WP4-1: nasce em etapa que existe no funil e que o gate deixa entrar (consulta: nada é gravado)
			blockers, err := leadStageGuard(&l, "", false)
			if err != nil {
				writeLinkErr(w, err)
				return
			}
			if len(blockers) > 0 {
				writeGate409(w, blockers)
				return
			}
		}
		if err := saveLeadRecord(&l, false); err != nil {
			if isDup(err) {
				writeJSON(w, http.StatusConflict, map[string]string{"error": "já existe um lead com este id"})
				return
			}
			writeErr(w, err)
			return
		}
		got, err := getLeadRecord(l.ID)
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, got)
	default:
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

// GET um, PUT substitui (mover de etapa, qualificar e descartar passam por aqui; archivedAt nulo
// desarquiva), DELETE arquiva.
func handleCRMLeadByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id inválido"})
		return
	}
	// leads:own (WP3b, D4): quem só enxerga os próprios leads recebe 404 nos dos outros, como se não existissem.
	ownedOnly := func(write bool) (cur LeadDTO, ok bool) {
		cur, err := getLeadRecord(id)
		if err != nil {
			writeErr(w, err)
			return cur, false
		}
		if me, restricted := ownRestriction(r, "leads", write); restricted && cur.OwnerID != me {
			writeErr(w, errNotFound)
			return cur, false
		}
		return cur, true
	}
	switch r.Method {
	case http.MethodGet:
		l, ok := ownedOnly(false)
		if !ok {
			return
		}
		writeJSON(w, http.StatusOK, l)
	case http.MethodPut:
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 128<<10))
		var l LeadDTO
		if err != nil || json.Unmarshal(raw, &l) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		var pr presence
		json.Unmarshal(raw, &pr)
		l.ID = id
		if err := validateLeadRecord(&l); err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		cur, ok := ownedOnly(true)
		if !ok {
			return
		}
		// Responsável: corpo sem "ownerId" mantém o atual; "" limpa; quem só enxerga os próprios não reatribui.
		if !pr.has("ownerId") {
			l.OwnerID = cur.OwnerID
		}
		if _, restricted := ownRestriction(r, "leads", true); restricted && l.OwnerID != cur.OwnerID {
			writeAuthErr(w, http.StatusForbidden, "falta a permissão leads:write para trocar o responsável")
			return
		}
		if l.OwnerID != "" && l.OwnerID != cur.OwnerID {
			if err := checkOwnerMember(l.OwnerID); err != nil {
				writeLinkErr(w, err)
				return
			}
		}
		if !canChangeOrigin(w, r, &l) {
			return
		}
		if pr.has("customData") {
			l.CustomData = keepSystemCustomData(l.CustomData, cur.CustomData)
		} else {
			l.CustomData = cur.CustomData // corpo sem customData não apaga os campos (A18)
		}
		// Campos controlados pelo servidor não podem ser sobrescritos nem apagados por PUT.
		l.ProjectID = cur.ProjectID
		l.ReturningClient = cur.ReturningClient
		if !pr.has("wasSeen") {
			l.WasSeen = cur.WasSeen
		}
		if !pr.has("firstContactAt") || cur.FirstContactAt != nil {
			l.FirstContactAt = cur.FirstContactAt
		}
		// WP4-2: não qualifica pelo PUT (só por .../qualify); o descarte pede motivo da lista; restaurar limpa o motivo.
		if err := leadLifecycleRules(&l, &cur); err != nil {
			writeLinkErr(w, err)
			return
		}
		// WP4-1: mudar de etapa (ou de funil) exige etapa que existe no funil do lead e respeita o gate (ENTER no
		// destino, EXIT na origem). Barrado: 409 e a tarefa do requisito nasce, como no move da oportunidade.
		if workflowEnabled() && (l.StageID != cur.StageID || l.PipelineID != cur.PipelineID) {
			blockers, err := leadStageGuard(&l, cur.StageID, true)
			if err != nil {
				writeLinkErr(w, err)
				return
			}
			if len(blockers) > 0 {
				writeGate409(w, blockers)
				return
			}
		}
		if err := updateLeadAtomic(&l, cur.Status); err != nil {
			if errors.Is(err, errLeadStatusConflict) {
				writeJSON(w, http.StatusConflict, map[string]string{"error": "o lead mudou de situação durante a edição; recarregue e tente novamente"})
				return
			}
			writeErr(w, err)
			return
		}
		got, err := getLeadRecord(id)
		if err != nil {
			writeErr(w, err)
			return
		}
		autoCompleteFieldTasksForEntity("lead", got.ID)
		logLeadStatusChange(r, cur, got)
		writeJSON(w, http.StatusOK, got)
	case http.MethodDelete:
		if _, ok := ownedOnly(true); !ok {
			return
		}
		res, err := db.Exec(`UPDATE `+leadTbl+` SET archivedAt = ?, updatedAt = ? WHERE id = ? AND archivedAt IS NULL`, time.Now(), time.Now(), id)
		if err != nil {
			writeErr(w, err)
			return
		}
		if n, _ := res.RowsAffected(); n == 0 {
			writeErr(w, errNotFound)
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

var errLeadStatusConflict = errors.New("status do lead mudou concorrentemente")

// updateLeadAtomic trava a linha do lead (FOR UPDATE) e exige que o status ainda seja expectedStatus antes de gravar,
// evitando que um PUT concorrente sobrescreva uma qualificação (ACTIVE → QUALIFIED) recém-concluída.
func updateLeadAtomic(l *LeadDTO, expectedStatus string) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var currentStatus string
	if err := tx.QueryRow(`SELECT status FROM `+leadTbl+` WHERE id = ? FOR UPDATE`, l.ID).Scan(&currentStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return errNotFound
		}
		return err
	}
	if currentStatus != expectedStatus {
		return errLeadStatusConflict
	}
	now := time.Now()
	if _, err := tx.Exec(`UPDATE `+leadTbl+` SET name = ?, email = ?, phone = ?, personId = ?, companyId = ?, pipelineId = ?, stageId = ?, origin = ?, sourceName = ?, owner = ?, estimatedValue = ?, expectedCloseAt = ?, tags = ?, message = ?, status = ?, discardReason = ?, wasSeen = ?, firstContactAt = ?, convertedOpportunityId = ?, returningClient = ?, customData = ?, archivedAt = ?, updatedAt = ?, ownerMemberId = ?, discardNote = ?, projectId = ? WHERE id = ? AND status = ?`,
		l.Name, l.Email, nullStr(l.Phone), nullStr(l.PersonID), nullStr(l.CompanyID), l.PipelineID, l.StageID, l.Origin, l.SourceName, nullStr(l.Owner), l.EstimatedValue, ptrTime(l.ExpectedCloseAt),
		jsonOrNull(l.Tags), nullStr(l.Message), l.Status, nullStr(l.DiscardReason), l.WasSeen, ptrTime(l.FirstContactAt), nullStr(l.ConvertedOpportunityID), l.ReturningClient, jsonOrNull(l.CustomData),
		ptrTime(l.ArchivedAt), now, nullStr(l.OwnerID), nullStr(l.DiscardNote), nullStr(l.ProjectID), l.ID, expectedStatus); err != nil {
		return err
	}
	return tx.Commit()
}

// systemCustomKeys: chaves de customData que só a entrada grava (site, connect.js, API): de onde o lead veio, os
// dados de correspondência das conversões, respostas de formulários/materiais e a marca de teste. O PUT do admin
// manda o lead inteiro a partir do que está na tela; um retrato velho apagava a atribuição e o match, e tirar "test"
// mandava as conversões offline de um lead de teste para o pixel de verdade. No PUT essas chaves vêm sempre do
// registro atual (nem apagam, nem entram).
var systemCustomKeys = []string{
	"attribution", "match", "test", "projectId", "projectName", "env", "tokenId", "via",
	"formSource", "formId", "formName", "formSelector",
	"formAnswers", "formReused", "materialSlug", "materialCode", "submissions", "lastSubmission", "lastSubmissionAt",
}

func keepSystemCustomData(next, cur map[string]any) map[string]any {
	var out map[string]any
	if next != nil {
		out = make(map[string]any, len(next))
		for k, v := range next {
			out[k] = v
		}
	}
	for _, k := range systemCustomKeys {
		v, had := cur[k]
		switch {
		case had && out == nil:
			out = map[string]any{k: v}
		case had:
			out[k] = v
		default:
			delete(out, k)
		}
	}
	return out
}

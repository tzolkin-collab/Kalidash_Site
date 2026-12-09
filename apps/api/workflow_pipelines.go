package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"kalidash-logs/internal/platform/dbx"
	"kalidash-logs/internal/platform/httpx"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// ---- tipos (o JSON espelha apps/admin/src/domain.ts: Pipeline, Stage, Requirement) ----

type PStage struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Kind        string `json:"kind"` // LEAD | OPEN | WON | LOST
	Color       string `json:"color"`
	Probability *int   `json:"probability,omitempty"`
	AlertDays   *int   `json:"alertDays,omitempty"`
}

type PRequirement struct {
	ID                 string  `json:"id"`
	StageID            string  `json:"stageId"`
	Label              string  `json:"label"`
	Tag                string  `json:"tag"`
	Kind               string  `json:"kind"` // FIELD | ACTION
	Gate               string  `json:"gate"` // NONE | ENTER | EXIT
	Assignee           *string `json:"assignee,omitempty"`
	DueDays            *int    `json:"dueDays,omitempty"`
	Blocked            int     `json:"blocked"` // calculado: tarefas abertas que travam
	Overdue            int     `json:"overdue"` // calculado: tarefas abertas com prazo vencido
	NotifyAssignee     bool    `json:"notifyAssignee,omitempty"`
	LinkedAutomationID *string `json:"linkedAutomationId,omitempty"`
	// FieldKey (D41) diz qual dado a tarefa de campo exige: cnpj, cpf, email ou phone. Outra chave conclui livre.
	// Vazio em requisito antigo: o servidor cai no reconhecimento pelo título (retrocompatível).
	FieldKey *string `json:"fieldKey,omitempty"`
}

// pipelineConfig guarda o que ainda não tem tabela própria. Os campos são opacos para a API
// (validados só como JSON e por tamanho); quem os entende é o admin.
type pipelineConfig struct {
	Sources            json.RawMessage `json:"sources,omitempty"`
	CustomFields       json.RawMessage `json:"customFields,omitempty"`
	TaskTags           json.RawMessage `json:"taskTags,omitempty"`
	QualifyRequires    json.RawMessage `json:"qualifyRequires,omitempty"`
	OwnerIds           json.RawMessage `json:"ownerIds,omitempty"`
	IsDefault          bool            `json:"isDefault,omitempty"`
	LostReasons        json.RawMessage `json:"lostReasons,omitempty"` // WP4-2 (D28): motivos de perda do funil, lista de textos
	Steps              json.RawMessage `json:"steps,omitempty"`
	TemplateID         json.RawMessage `json:"templateId,omitempty"`
	PostSaleTemplateID json.RawMessage `json:"postSaleTemplateId,omitempty"`
	// WP4-4 (D30): como o lead que entra pelo formulário ganha dono. "manual" (padrão) ou "roundRobin".
	// Diferente dos campos acima, este a API entende: é ela que distribui (lead_assignment.go).
	Assignment string `json:"assignment,omitempty"`
	// WP4-4 (D31): minutos corridos sem primeiro contato até o aviso. 0 ou ausente = slaDefaultMinutes (60).
	// Sem horário comercial na v1, por decisão do PO; o valor final ainda depende da Carol.
	SLAFirstContactMinutes int `json:"slaFirstContactMinutes,omitempty"`
}

type PipelineDTO struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	Offer      string     `json:"offer"`
	Position   int        `json:"position"`
	ArchivedAt *time.Time `json:"archivedAt,omitempty"`
	// UpdatedAt é a versão do funil (só leitura): mande-a de volta em If-Match ou expectedUpdatedAt no PUT para
	// detectar edição concorrente. Precisão de segundo; toda gravação a muda.
	UpdatedAt *time.Time `json:"updatedAt,omitempty"`
	// ExpectedUpdatedAt (só entrada): a versão que quem edita carregou. Diferente da atual → 409 "conflict".
	ExpectedUpdatedAt *time.Time     `json:"expectedUpdatedAt,omitempty"`
	Stages            []PStage       `json:"stages"`
	Requirements      []PRequirement `json:"requirements"`
	// Stats são os números do card, calculados no servidor pelo funil de cada registro (Opportunity.pipelineId, com o
	// legado resolvido como o admin faz): registros, tarefas abertas, atrasadas (inclui as manuais) e registros
	// bloqueados (um registro conta uma vez, por mais requisitos que o travem).
	Stats  PipelineStats      `json:"stats"`
	Counts map[string]int     `json:"counts"`
	Values map[string]float64 `json:"values"`
	pipelineConfig
}

// ---- validação (pura, testável) ----

var (
	idRe       = dbx.IDRe
	stageKinds = map[string]bool{"LEAD": true, "OPEN": true, "WON": true, "LOST": true}
	reqKinds   = map[string]bool{"FIELD": true, "ACTION": true}
	gates      = map[string]bool{"NONE": true, "ENTER": true, "EXIT": true}
)

const (
	maxStages   = 40
	maxReqs     = 200
	maxConfigKB = 256
)

// validatePipeline confere o funil inteiro e completa o que faltar (gate vazio vira NONE).
var fieldKeyRe = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)

// normalizeFieldKey limpa e confere `fieldKey` (D41): só faz sentido em requisito FIELD (em ACTION é descartada);
// vazio vira nulo (reconhecimento por título). As chaves que o servidor confere são cnpj, cpf, email e phone;
// qualquer outra chave de formato válido é aceita e conclui livre.
func normalizeFieldKey(r *PRequirement) error {
	if r.FieldKey == nil {
		return nil
	}
	k := strings.ToLower(strings.TrimSpace(*r.FieldKey))
	switch {
	case k == "" || r.Kind != "FIELD":
		r.FieldKey = nil
	case !fieldKeyRe.MatchString(k):
		return fmt.Errorf("chave de campo inválida: %q (use letras minúsculas, números e _)", *r.FieldKey)
	default:
		r.FieldKey = &k
	}
	return nil
}

func validatePipeline(p *PipelineDTO) error {
	p.Name = strings.TrimSpace(p.Name)
	p.Offer = strings.TrimSpace(p.Offer)
	if p.Name == "" || len([]rune(p.Name)) > 160 {
		return errors.New("o funil precisa de um nome de até 160 caracteres")
	}
	if len([]rune(p.Offer)) > 160 {
		return errors.New("a oferta passa de 160 caracteres")
	}
	p.Assignment = strings.TrimSpace(p.Assignment)
	if p.Assignment != "" && !assignmentModes[p.Assignment] {
		return fmt.Errorf("distribuição de leads inválida: %q (use manual ou roundRobin)", p.Assignment)
	}
	if p.SLAFirstContactMinutes < 0 || p.SLAFirstContactMinutes > slaMaxMinutes {
		return fmt.Errorf("o SLA de primeiro contato vai de 0 (padrão de %d min) a %d minutos", slaDefaultMinutes, slaMaxMinutes)
	}
	if len(p.Stages) == 0 || len(p.Stages) > maxStages {
		return fmt.Errorf("o funil precisa de 1 a %d etapas", maxStages)
	}
	seen := map[string]bool{}
	hasLead, hasWon, hasLost := false, false, false
	for i := range p.Stages {
		s := &p.Stages[i]
		hasLead = hasLead || s.Kind == "LEAD"
		hasWon, hasLost = hasWon || s.Kind == "WON", hasLost || s.Kind == "LOST"
		s.Name = strings.TrimSpace(s.Name)
		if s.ID != "" && !idRe.MatchString(s.ID) {
			return fmt.Errorf("id de etapa inválido: %q", s.ID)
		}
		if s.ID != "" {
			if seen[s.ID] {
				return fmt.Errorf("etapa repetida: %q", s.ID)
			}
			seen[s.ID] = true
		}
		if s.Name == "" || len([]rune(s.Name)) > 120 {
			return errors.New("toda etapa precisa de um nome de até 120 caracteres")
		}
		if !stageKinds[s.Kind] {
			return fmt.Errorf("tipo de etapa inválido: %q", s.Kind)
		}
		if s.Probability != nil && (*s.Probability < 0 || *s.Probability > 100) {
			return errors.New("a probabilidade da etapa vai de 0 a 100")
		}
		if s.AlertDays != nil && (*s.AlertDays < 0 || *s.AlertDays > 3650) {
			return errors.New("dias de alerta inválidos")
		}
		if len(s.Color) > 16 {
			return errors.New("cor inválida")
		}
	}
	if !hasWon || !hasLost {
		return errors.New("o funil precisa de ao menos uma etapa Ganha e uma Perdida")
	}
	if p.IsDefault && !hasLead {
		return errors.New("a pipeline padrão do site precisa manter ao menos uma etapa do tipo Lead")
	}
	if len(p.Requirements) > maxReqs {
		return fmt.Errorf("no máximo %d requisitos por funil", maxReqs)
	}
	seenReq := map[string]bool{}
	for i := range p.Requirements {
		r := &p.Requirements[i]
		r.Label = strings.TrimSpace(r.Label)
		if r.ID != "" && !idRe.MatchString(r.ID) {
			return fmt.Errorf("id de requisito inválido: %q", r.ID)
		}
		if r.ID != "" {
			if seenReq[r.ID] {
				return fmt.Errorf("requisito repetido: %q", r.ID)
			}
			seenReq[r.ID] = true
		}
		if r.Label == "" || len([]rune(r.Label)) > 200 {
			return errors.New("todo requisito precisa de um título de até 200 caracteres")
		}
		if !reqKinds[r.Kind] {
			return fmt.Errorf("tipo de requisito inválido: %q", r.Kind)
		}
		if err := normalizeFieldKey(r); err != nil {
			return err
		}
		if r.Gate == "" {
			r.Gate = "NONE"
		}
		if !gates[r.Gate] {
			return fmt.Errorf("gate inválido: %q", r.Gate)
		}
		if r.DueDays != nil && (*r.DueDays < 0 || *r.DueDays > 3650) {
			return errors.New("prazo do requisito inválido")
		}
		if len(r.Tag) > 80 {
			return errors.New("tag longa demais")
		}
		if !seen[r.StageID] {
			return fmt.Errorf("o requisito %q aponta para uma etapa que não existe", r.Label)
		}
	}
	raw, _ := json.Marshal(p.pipelineConfig)
	if len(raw) > maxConfigKB<<10 {
		return fmt.Errorf("configuração do funil passa de %d KB", maxConfigKB)
	}
	return nil
}

// fillIDs gera os ids que o cliente não mandou (funil novo criado pelo admin).
func fillIDs(p *PipelineDTO) {
	if p.ID == "" {
		p.ID = wfID("pl")
	}
	for i := range p.Stages {
		if p.Stages[i].ID == "" {
			p.Stages[i].ID = p.ID + ":" + wfID("st")
		}
	}
	for i := range p.Requirements {
		if p.Requirements[i].ID == "" {
			p.Requirements[i].ID = p.ID + ":" + wfID("rq")
		}
	}
}

// ---- leitura ----

// loadPipelines devolve os funis (ativos, ou todos com includeArchived) já com etapas, requisitos,
// contagens/valores por etapa (de Opportunity) e blocked/overdue por requisito (de Task).
func loadPipelines(id string, includeArchived bool) ([]PipelineDTO, error) {
	q := `SELECT id, name, offer, position, config, archivedAt, updatedAt FROM Pipeline WHERE 1=1`
	var args []any
	if id != "" {
		q += ` AND id = ?`
		args = append(args, id)
	}
	if !includeArchived && id == "" {
		q += ` AND archivedAt IS NULL`
	}
	q += ` ORDER BY position, createdAt, id`
	rows, err := db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []PipelineDTO{}
	index := map[string]int{}
	for rows.Next() {
		var p PipelineDTO
		var cfg []byte
		var archived, updated sql.NullString
		if err := rows.Scan(&p.ID, &p.Name, &p.Offer, &p.Position, &cfg, &archived, &updated); err != nil {
			return nil, err
		}
		if t := parseDT(updated.String); !t.IsZero() {
			p.UpdatedAt = &t
		}
		if len(cfg) > 0 {
			_ = json.Unmarshal(cfg, &p.pipelineConfig)
		}
		if archived.Valid {
			// com parseTime=true o driver entrega RFC3339; sem ele, "AAAA-MM-DD hh:mm:ss" (parseDT aceita os dois)
			if t := parseDT(archived.String); !t.IsZero() {
				p.ArchivedAt = &t
			}
		}
		p.Stages, p.Requirements = []PStage{}, []PRequirement{}
		p.Counts, p.Values = map[string]int{}, map[string]float64{}
		index[p.ID] = len(out)
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return out, nil
	}

	stageRows, err := db.Query(`SELECT id, pipelineId, name, kind, color, probability, alertDays FROM PipelineStage ORDER BY pipelineId, position`)
	if err != nil {
		return nil, err
	}
	defer stageRows.Close()
	stageOwner, stagesByPipe := map[string]string{}, map[string][]PStage{} // de TODOS os funis: o legado e o funil da oportunidade dependem disso
	for stageRows.Next() {
		var s PStage
		var pid string
		var prob, alert sql.NullInt64
		if err := stageRows.Scan(&s.ID, &pid, &s.Name, &s.Kind, &s.Color, &prob, &alert); err != nil {
			return nil, err
		}
		stageOwner[s.ID] = pid
		stagesByPipe[pid] = append(stagesByPipe[pid], PStage{ID: s.ID, Name: s.Name, Kind: s.Kind})
		if i, ok := index[pid]; ok {
			if prob.Valid {
				v := int(prob.Int64)
				s.Probability = &v
			}
			if alert.Valid {
				v := int(alert.Int64)
				s.AlertDays = &v
			}
			out[i].Stages = append(out[i].Stages, s)
		}
	}

	reqRows, err := db.Query(`SELECT id, pipelineId, stageId, label, tag, kind, gate, assignee, dueDays, notifyAssignee, linkedAutomationId, fieldKey FROM StageRequirement ORDER BY pipelineId, stageId, position`)
	if err != nil {
		return nil, err
	}
	defer reqRows.Close()
	reqIdx := map[string][2]int{}
	for reqRows.Next() {
		var r PRequirement
		var pid string
		var assignee, linked, fkey sql.NullString
		var due sql.NullInt64
		var notify bool
		if err := reqRows.Scan(&r.ID, &pid, &r.StageID, &r.Label, &r.Tag, &r.Kind, &r.Gate, &assignee, &due, &notify, &linked, &fkey); err != nil {
			return nil, err
		}
		i, ok := index[pid]
		if !ok {
			continue
		}
		if assignee.Valid {
			r.Assignee = &assignee.String
		}
		if linked.Valid {
			r.LinkedAutomationID = &linked.String
		}
		if fkey.Valid && fkey.String != "" {
			r.FieldKey = &fkey.String
		}
		if due.Valid {
			v := int(due.Int64)
			r.DueDays = &v
		}
		r.NotifyAssignee = notify
		reqIdx[r.ID] = [2]int{i, len(out[i].Requirements)}
		out[i].Requirements = append(out[i].Requirements, r)
	}

	// blocked/overdue por requisito
	taskRows, err := db.Query(`SELECT requirementId, COUNT(*), SUM(dueAt IS NOT NULL AND dueAt < ?) FROM Task WHERE requirementId IS NOT NULL AND done = 0 GROUP BY requirementId`, time.Now())
	if err != nil {
		return nil, err
	}
	defer taskRows.Close()
	for taskRows.Next() {
		var rid string
		var open, overdue int
		if err := taskRows.Scan(&rid, &open, &overdue); err != nil {
			return nil, err
		}
		if loc, ok := reqIdx[rid]; ok {
			r := &out[loc[0]].Requirements[loc[1]]
			r.Overdue = overdue
			if r.Gate != "NONE" {
				r.Blocked = open
			}
		}
	}

	// contagem e valor por etapa, e os números do card (registros, tarefas abertas, atrasadas, bloqueados)
	if err := fillCountsAndStats(out, index, reqIdx, stageOwner, stagesByPipe); err != nil {
		return nil, err
	}
	return out, nil
}

// ---- escrita ----

// errStale: o funil mudou desde a versão que quem editou carregou (If-Match / expectedUpdatedAt).
var errStale = errors.New("o funil foi alterado por outra pessoa")

// recordsIn conta o que está numa etapa: oportunidades e (com o CRM ligado) leads ativos.
func recordsIn(tx *sql.Tx, stageID string) (opps, leads int, err error) {
	if err = tx.QueryRow(`SELECT COUNT(*) FROM Opportunity WHERE stage = ?`, stageID).Scan(&opps); err != nil {
		return
	}
	if crmEnabled() {
		err = tx.QueryRow(`SELECT COUNT(*) FROM `+leadTbl+` WHERE stageId = ? AND archivedAt IS NULL`, stageID).Scan(&leads)
	}
	return
}

// writePipeline grava o funil inteiro (metadados, etapas e requisitos) numa transação. Em `replace` ele já existe e
// o servidor impõe as regras que antes eram só da tela (WP4-1):
//   - etapa que sai não pode ter oportunidades nem leads ativos (409);
//   - etapa que muda de TIPO não pode ter registros (409): wonAt e o funil dependem do tipo;
//   - requisito que sai leva as tarefas ABERTAS dele; as concluídas viram tarefa comum (histórico, apagável);
//   - expected (If-Match / expectedUpdatedAt), quando vem, precisa ser a versão atual, senão errStale.
func writePipeline(p *PipelineDTO, replace bool, expected *time.Time) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	cfg, _ := json.Marshal(p.pipelineConfig)
	now := time.Now().UTC().Truncate(time.Second)
	if replace {
		var curStr sql.NullString
		if err := tx.QueryRow(`SELECT updatedAt FROM Pipeline WHERE id = ?`, p.ID).Scan(&curStr); errors.Is(err, sql.ErrNoRows) {
			return errNotFound
		} else if err != nil {
			return err
		}
		cur := parseDT(curStr.String)
		if expected != nil && expected.Unix() != cur.Unix() {
			return errStale
		}
		if !now.After(cur) { // toda gravação muda a versão, mesmo dentro do mesmo segundo
			now = cur.Add(time.Second)
		}
		res, err := tx.Exec(`UPDATE Pipeline SET name = ?, offer = ?, position = ?, config = ?, archivedAt = ?, updatedAt = ? WHERE id = ? AND updatedAt = ?`, p.Name, p.Offer, p.Position, cfg, p.ArchivedAt, now, p.ID, cur)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return errStale // alguém gravou entre a leitura e a escrita
		}

		keep := map[string]PStage{}
		for _, s := range p.Stages {
			keep[s.ID] = s
		}
		rows, err := tx.Query(`SELECT id, kind FROM PipelineStage WHERE pipelineId = ?`, p.ID)
		if err != nil {
			return err
		}
		type stored struct{ id, kind string }
		var current []stored
		for rows.Next() {
			var s stored
			if err := rows.Scan(&s.id, &s.kind); err != nil {
				rows.Close()
				return err
			}
			current = append(current, s)
		}
		rows.Close()
		for _, s := range current {
			next, kept := keep[s.id]
			if kept && next.Kind == s.kind {
				continue
			}
			opps, leads, err := recordsIn(tx, s.id)
			if err != nil {
				return err
			}
			switch {
			case opps+leads == 0:
			case !kept:
				return fmt.Errorf("%w: a etapa %q ainda tem %d oportunidade(s) e %d lead(s); mova-os antes de removê-la", errConflict, s.id, opps, leads)
			default:
				return fmt.Errorf("%w: a etapa %q tem %d oportunidade(s) e %d lead(s); mova-os antes de mudar o tipo dela (%s → %s)", errConflict, s.id, opps, leads, s.kind, next.Kind)
			}
		}

		// requisitos que saem: a tarefa aberta deles não faz mais sentido (nada a travar); a concluída é histórico
		keepReq := map[string]bool{}
		for _, r := range p.Requirements {
			keepReq[r.ID] = true
		}
		rrows, err := tx.Query(`SELECT id FROM StageRequirement WHERE pipelineId = ?`, p.ID)
		if err != nil {
			return err
		}
		var gone []string
		for rrows.Next() {
			var id string
			if err := rrows.Scan(&id); err != nil {
				rrows.Close()
				return err
			}
			if !keepReq[id] {
				gone = append(gone, id)
			}
		}
		rrows.Close()
		for _, id := range gone {
			if _, err := tx.Exec(`DELETE FROM Task WHERE requirementId = ? AND done = 0`, id); err != nil {
				return err
			}
			if _, err := tx.Exec(`UPDATE Task SET requirementId = NULL, source = 'manual' WHERE requirementId = ?`, id); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(`DELETE FROM StageRequirement WHERE pipelineId = ?`, p.ID); err != nil {
			return err
		}
		if _, err := tx.Exec(`DELETE FROM PipelineStage WHERE pipelineId = ?`, p.ID); err != nil {
			return err
		}
	} else {
		if _, err := tx.Exec(`INSERT INTO Pipeline (id, name, offer, position, config, archivedAt, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, p.ID, p.Name, p.Offer, p.Position, cfg, p.ArchivedAt, now, now); err != nil {
			return err
		}
	}

	for i, s := range p.Stages {
		if _, err := tx.Exec(`INSERT INTO PipelineStage (id, pipelineId, name, kind, position, color, probability, alertDays) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			s.ID, p.ID, s.Name, s.Kind, i, s.Color, s.Probability, s.AlertDays); err != nil {
			return err
		}
	}
	for i, r := range p.Requirements {
		if _, err := tx.Exec(`INSERT INTO StageRequirement (id, pipelineId, stageId, label, tag, kind, gate, assignee, dueDays, notifyAssignee, linkedAutomationId, fieldKey, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			r.ID, p.ID, r.StageID, r.Label, r.Tag, r.Kind, r.Gate, r.Assignee, r.DueDays, r.NotifyAssignee, r.LinkedAutomationID, r.FieldKey, i); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// isDuplicateKey: erro 1062 do MySQL/MariaDB.
func isDuplicateKey(err error) bool { return httpx.IsDuplicateKey(err) }

var (
	errNotFound = httpx.ErrNotFound
	errConflict = httpx.ErrConflict
)

func readPipelineBody(w http.ResponseWriter, r *http.Request) (*PipelineDTO, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, (maxConfigKB+256)<<10)
	var p PipelineDTO
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return nil, false
	}
	return &p, true
}

func writeErr(w http.ResponseWriter, err error) { httpx.Err(w, err) }

// GET lista, POST cria.
func handlePipelines(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		list, err := loadPipelines("", r.URL.Query().Get("archived") == "1")
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, list)
	case http.MethodPost:
		p, ok := readPipelineBody(w, r)
		if !ok {
			return
		}
		if p.ID != "" && !idRe.MatchString(p.ID) {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "id de funil inválido"})
			return
		}
		fillIDs(p)
		if err := validatePipeline(p); err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		if err := writePipeline(p, false, nil); err != nil {
			writeErr(w, err)
			return
		}
		list, err := loadPipelines(p.ID, true)
		if err != nil || len(list) == 0 {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, list[0])
	default:
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
	}
}

// GET um, PUT substitui o funil inteiro (inclusive archivedAt: nulo desarquiva), DELETE arquiva (nunca apaga: há oportunidades e tarefas penduradas).
func handlePipelineByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id inválido"})
		return
	}
	switch r.Method {
	case http.MethodGet:
		list, err := loadPipelines(id, true)
		if err != nil {
			writeErr(w, err)
			return
		}
		if len(list) == 0 {
			writeErr(w, errNotFound)
			return
		}
		writeJSON(w, http.StatusOK, list[0])
	case http.MethodPut:
		p, ok := readPipelineBody(w, r)
		if !ok {
			return
		}
		p.ID = id
		fillIDs(p)
		if err := validatePipeline(p); err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		curList, err := loadPipelines(id, true)
		if err != nil {
			writeErr(w, err)
			return
		}
		if len(curList) == 0 {
			writeErr(w, errNotFound)
			return
		}
		if curList[0].IsDefault {
			p.IsDefault = true
			if p.ArchivedAt != nil {
				writeJSON(w, http.StatusConflict, map[string]string{"error": "A pipeline padrão do site (Default) não pode ser arquivada porque recebe os leads do site."})
				return
			}
			if err := validatePipeline(p); err != nil {
				writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
				return
			}
		}
		expected := p.ExpectedUpdatedAt // a versão que quem editou carregou: If-Match (RFC 3339) ou expectedUpdatedAt
		if h := strings.TrimSpace(r.Header.Get("If-Match")); h != "" {
			t, err := time.Parse(time.RFC3339Nano, strings.Trim(strings.TrimPrefix(h, "W/"), `"`))
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "If-Match inválido (use o updatedAt do funil, RFC 3339)"})
				return
			}
			expected = &t
		}
		if err := writePipeline(p, true, expected); err != nil {
			if errors.Is(err, errStale) {
				// 409 com o estado atual: quem editou decide entre recarregar e refazer a edição
				cur, lerr := loadPipelines(id, true)
				if lerr != nil || len(cur) == 0 {
					writeErr(w, lerr)
					return
				}
				writeJSON(w, http.StatusConflict, map[string]any{"error": "conflict", "message": err.Error(), "current": cur[0]})
				return
			}
			writeErr(w, err)
			return
		}
		list, err := loadPipelines(id, true)
		if err != nil || len(list) == 0 {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, list[0])
	case http.MethodDelete:
		curList, err := loadPipelines(id, true)
		if err != nil {
			writeErr(w, err)
			return
		}
		if len(curList) == 0 {
			writeErr(w, errNotFound)
			return
		}
		if curList[0].IsDefault {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "A pipeline padrão do site (Default) não pode ser arquivada nem excluída porque recebe os leads do site."})
			return
		}
		if r.URL.Query().Get("hard") == "1" {
			var opps, leads int
			if err := db.QueryRow(`SELECT COUNT(*) FROM Opportunity WHERE pipelineId = ?`, id).Scan(&opps); err != nil {
				writeErr(w, err)
				return
			}
			if crmEnabled() {
				if err := db.QueryRow(`SELECT COUNT(*) FROM `+leadTbl+` WHERE pipelineId = ?`, id).Scan(&leads); err != nil {
					writeErr(w, err)
					return
				}
			}
			if opps > 0 || leads > 0 {
				writeJSON(w, http.StatusConflict, map[string]string{"error": "Mova ou remova as oportunidades e leads antes de excluir esta pipeline."})
				return
			}
			if _, err := db.Exec(`DELETE FROM Pipeline WHERE id = ?`, id); err != nil {
				writeErr(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true, "deleted": true})
			return
		}
		res, err := db.Exec(`UPDATE Pipeline SET archivedAt = ?, updatedAt = ? WHERE id = ? AND archivedAt IS NULL`, time.Now(), time.Now(), id)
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

package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"os"
	"strings"
	"time"
)

// O site como projeto conectado (Opção A, 10/12/2026).
//
// A captura pública (POST /api/public/leads) nascia sem ConnectedProject. Duas consequências que o dono viu na
// tela: o funil que recebe quase todos os leads aparecia como "Sem fonte" (as fontes de formulário são
// derivadas de GET /api/projects — ver sourceLink.ts no admin), e a deduplicação do D29, que tem o projeto como
// chave, não valia para o site. Este projeto fixo resolve os dois: do ponto de vista do funil ele é "o
// formulário do site", e cada envio público passa a gravar projectId.
//
// É um projeto especial: id fixo, garantido no boot. Respeita o que for editado na tela — depois de criado, o
// boot só atualiza o endereço e as origens; nome, fonte e destino ficam com quem mexe no admin (inclusive
// desconectar, D40). A fonte de cada lead continua granular ("Site — site-pagina-diagnostico", de
// publicLeadTarget); o projeto carrega a fonte agregada que a tela do funil mostra.

const siteProjectID = "site-kalidash"

// siteProjectName e siteProjectSource: só no primeiro boot. Renomear na tela não volta atrás.
const siteProjectName = "Site Kalidash"
const siteProjectSource = "Site"

// siteProjectReady: o projeto existe neste banco e a captura pública pode mandar o projectId. Falso = captura
// pública grava como antes (sem projeto), que é o comportamento de até 10/12/2026.
var siteProjectReady bool

// siteProjectOrigins: a origem do próprio site (SITE_URL) mais as de ALLOWED_ORIGINS, sem repetir. É o que a
// tela mostra como "origens aceitas"; a captura pública tem validação própria (public_leads.go).
func siteProjectOrigins() []string {
	seen, out := map[string]bool{}, []string{}
	for _, raw := range []string{os.Getenv("SITE_URL"), os.Getenv("ALLOWED_ORIGINS")} {
		for _, part := range strings.Split(raw, ",") {
			if o := originOf(part); o != "" && !seen[o] {
				seen[o] = true
				out = append(out, o)
			}
		}
	}
	return out
}

// ensureSiteProject é idempotente e tolerante: qualquer erro deixa siteProjectReady falso e a API sobe igual,
// com a captura pública gravando como antes.
func ensureSiteProject() {
	siteProjectReady = false
	if db == nil {
		return
	}
	pipelineID, stageID, _, err := publicLeadTarget("site")
	if err != nil {
		log.Println("⚠️ projeto do site: sem funil com etapa de Lead, fica para o próximo boot:", err)
		return
	}
	origins, _ := json.Marshal(siteProjectOrigins())
	url := strings.TrimSpace(os.Getenv("SITE_URL"))
	if url == "" {
		url = "https://www.kalidash.com"
	}
	now := time.Now()

	var existing string
	err = db.QueryRow(`SELECT id FROM ConnectedProject WHERE id = ?`, siteProjectID).Scan(&existing)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		if _, err := db.Exec(`INSERT INTO ConnectedProject (id, name, url, origins, stack, description, pipelineId, stageId, sourceName, submissions, createdAt, updatedAt)
			VALUES (?, ?, ?, ?, 'Next.js', ?, ?, ?, ?, 0, ?, ?)`,
			siteProjectID, siteProjectName, url, string(origins),
			"Formulários do próprio site (diagnóstico, materiais e newsletter). Criado pela API; é a fonte da captura pública.",
			pipelineID, stageID, siteProjectSource, now, now); err != nil {
			log.Println("⚠️ não consegui criar o projeto do site:", err)
			return
		}
		log.Printf("✅ Projeto do site criado (%s → %s / %s): a captura pública agora tem fonte e dedup", siteProjectID, pipelineID, stageID)
	case err != nil:
		log.Println("⚠️ não consegui ler o projeto do site:", err)
		return
	default:
		// Já existe: só o endereço e as origens acompanham o ambiente. Nome, fonte e destino são de quem edita na tela.
		if _, err := db.Exec(`UPDATE ConnectedProject SET url = ?, origins = ?, updatedAt = ? WHERE id = ?`, url, string(origins), now, siteProjectID); err != nil {
			log.Println("⚠️ não consegui atualizar o projeto do site:", err)
			return
		}
	}
	siteProjectReady = true
}

// siteLeadProject monta o Project que a captura pública manda para IngestLead. Com o projeto fixo no ar, vai o
// id (liga o lead ao projeto, liga a dedup do D29 e conta o envio na tela); sem ele, o mesmo projeto sintético
// de antes. O destino é sempre o de publicLeadTarget, não o gravado no projeto: quem manda na entrada pública
// continua sendo a env/1º funil, como está documentado no runbook.
func siteLeadProject(pipelineID, stageID, sourceName string) Project {
	p := Project{PipelineID: nullableID(pipelineID), StageID: nullableID(stageID), SourceName: sourceName}
	if siteProjectReady {
		p.ID = siteProjectID
	}
	return p
}

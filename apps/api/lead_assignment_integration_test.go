package main

// WP4-4 contra um MySQL de verdade (mesma regra dos outros: só com TEST_DSN, só localhost).
//   TEST_DSN='root:@tcp(127.0.0.1:3391)/kalidash_test' go test -run IntegrationRodizio -v .
//
// Cobre o SQL que o teste de unidade não alcança: a consulta de deduplicação por projeto, a ordem da vez do
// rodízio gravada em Lead.ownerMemberId e a idempotência do aviso de SLA pela chave única de Task.

import (
	"strings"
	"testing"
	"time"
)

// seedRodizioPipeline cria o funil `rz` e a equipe: duas vendedoras ativas, um vendedor inativo e um gerente.
// Só as duas ativas entram no rodízio.
func seedRodizioPipeline(t *testing.T, mode string, slaMinutes int) {
	t.Helper()
	p := &PipelineDTO{ID: "rz", Name: "Rodízio", Position: 7, Stages: []PStage{
		{ID: "rz:novos", Name: "Novos", Kind: "LEAD"},
		{ID: "rz:ganho", Name: "Ganho", Kind: "WON"},
		{ID: "rz:perdido", Name: "Perdido", Kind: "LOST"},
	}}
	p.Assignment, p.SLAFirstContactMinutes = mode, slaMinutes
	if err := validatePipeline(p); err != nil {
		t.Fatal(err)
	}
	// Cada subteste recria o funil do zero, com o estado que ele precisa: limpa antes para o id `rz` poder nascer.
	db.Exec(`DELETE FROM Task`)
	db.Exec(`DELETE FROM ` + leadTbl)
	db.Exec(`DELETE FROM StageRequirement`)
	db.Exec(`DELETE FROM PipelineStage`)
	db.Exec(`DELETE FROM Pipeline`)
	if err := writePipeline(p, false, nil); err != nil {
		t.Fatal(err)
	}
	ensureAuthSchema() // TeamMember vive no módulo do login, que o crmDB não cria
	db.Exec(`DELETE FROM TeamMember`)
	for _, m := range []struct{ id, name, role, active string }{
		{"mb-ana", "Ana", roleSeller, "1"},
		{"mb-bia", "Bia", roleSeller, "1"},
		{"mb-caio", "Caio", roleSeller, "0"}, // inativo: fora do rodízio
		{"mb-ger", "Gisele", roleManager, "1"},
		{"mb-adm", "Admin", roleAdmin, "1"},
	} {
		if _, err := db.Exec(`INSERT INTO TeamMember (id, email, name, role, active, createdAt, updatedAt)
			VALUES (?, ?, ?, ?, ?, NOW(), NOW())`, m.id, m.id+"@kalidash.test", m.name, m.role, m.active); err != nil {
			t.Fatal(err)
		}
	}
}

// seedRodizioProject cria dois projetos conectados no mesmo funil (para provar que a chave da dedup é o projeto).
func seedRodizioProject(t *testing.T) {
	t.Helper()
	ensureConnectSchema()
	db.Exec(`DELETE FROM TrackedForm`)
	db.Exec(`DELETE FROM ConnectedProject`)
	for _, id := range []string{"pr-a", "pr-b"} {
		p := &Project{ID: id, Name: "Projeto " + id, URL: "https://" + id + ".exemplo.com.br",
			PipelineID: nullableID("rz"), StageID: nullableID("rz:novos"), SourceName: "LP " + id}
		if err := validateProject(p); err != nil {
			t.Fatal(err)
		}
		if err := connectDB.SaveProject(p, false); err != nil {
			t.Fatal(err)
		}
	}
}

func TestIntegrationRodizioDedupESLA(t *testing.T) {
	crmDB(t) // abre `db` e recria Contact/Company/Lead/ChangeLog e as tabelas do funil
	// ensureAuthSchema (TeamMember) exige o mínimo de configuração do login; nada aqui fala com o Google.
	t.Setenv("SESSION_SECRET", strings.Repeat("s", 40))
	t.Setenv("AUTH_DEV_LOGIN", "1")
	t.Setenv("ALLOWED_ORIGINS", testAdminOrigin)
	old := connectDB
	connectDB = sqlConnectStore{}
	t.Cleanup(func() { connectDB = old })

	t.Run("rodízio distribui entre os vendedores ativos e dá a volta", func(t *testing.T) {
		seedRodizioPipeline(t, assignRoundRobin, 0)
		seedRodizioProject(t)
		var donos []string
		for i, email := range []string{"l1@x.co", "l2@x.co", "l3@x.co"} {
			lead, err := connectDB.IngestLead(inboundLead{
				Project: mustProject(t, "pr-a"), Name: "Lead " + itoa(i), Email: email, Actor: "teste",
			})
			if err != nil {
				t.Fatal(err)
			}
			donos = append(donos, lead.OwnerID)
		}
		// Ana, Bia e de volta para a Ana. Caio está inativo e a gerente não entra.
		if donos[0] != "mb-ana" || donos[1] != "mb-bia" || donos[2] != "mb-ana" {
			t.Errorf("a vez do rodízio saiu errada: %v", donos)
		}
	})

	t.Run("manual deixa o lead sem dono para o Gerente distribuir", func(t *testing.T) {
		seedRodizioPipeline(t, assignManual, 0)
		seedRodizioProject(t)
		lead, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Sem dono", Email: "manual@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		if lead.OwnerID != "" {
			t.Errorf("sem rodízio o lead nasce sem dono; veio %q", lead.OwnerID)
		}
	})

	t.Run("rodízio sem vendedor elegível: lead sem dono e aviso na fila do Gerente", func(t *testing.T) {
		seedRodizioPipeline(t, assignRoundRobin, 0)
		seedRodizioProject(t)
		db.Exec(`UPDATE TeamMember SET active = 0 WHERE role = ?`, roleSeller) // ninguém elegível
		lead, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Órfão", Email: "orfao@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		if lead.OwnerID != "" {
			t.Errorf("sem elegível o lead não pode ganhar dono: %q", lead.OwnerID)
		}
		var tarefas int
		db.QueryRow(`SELECT COUNT(*) FROM Task WHERE entityId = ? AND requirementId = ? AND assigneeMemberId IS NULL`,
			lead.ID, taskReqUnassigned).Scan(&tarefas)
		if tarefas != 1 {
			t.Errorf("devia haver 1 aviso sem responsável (fila do Gerente); achei %d", tarefas)
		}
		// Reenvio do mesmo formulário não empilha aviso (chave única de Task).
		if _, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Órfão", Email: "orfao@x.co"}); err != nil {
			t.Fatal(err)
		}
		db.QueryRow(`SELECT COUNT(*) FROM Task WHERE entityId = ? AND requirementId = ?`, lead.ID, taskReqUnassigned).Scan(&tarefas)
		if tarefas != 1 {
			t.Errorf("o aviso de lead sem dono empilhou: %d", tarefas)
		}
	})

	t.Run("D29: mesmo e-mail no mesmo projeto consolida, em outro projeto não", func(t *testing.T) {
		seedRodizioPipeline(t, assignManual, 0)
		seedRodizioProject(t)
		primeiro, err := connectDB.IngestLead(inboundLead{
			Project: mustProject(t, "pr-a"), Name: "Ana Souza", Email: "ana@x.co", Phone: "",
			Custom: map[string]any{"via": "connect.js", "utm_campaign": "lancamento"},
		})
		if err != nil {
			t.Fatal(err)
		}
		if primeiro.Deduped {
			t.Error("o primeiro envio não é deduplicação")
		}
		// Mesmo e-mail, mesmo projeto, outro formulário: consolida no lead que existe.
		segundo, err := connectDB.IngestLead(inboundLead{
			Project: mustProject(t, "pr-a"), Name: "A.", Email: "ana@x.co", Phone: "11999990000",
			Message: "voltei", Custom: map[string]any{"via": "formulario-site"},
		})
		if err != nil {
			t.Fatal(err)
		}
		if segundo.ID != primeiro.ID {
			t.Fatalf("devia consolidar no lead %s; criou %s", primeiro.ID, segundo.ID)
		}
		if !segundo.Deduped || !segundo.Returning || !segundo.ReturningClient {
			t.Errorf("o lead consolidado devia vir deduped e retornando: %+v", segundo)
		}
		if segundo.Name != "Ana Souza" {
			t.Errorf("o nome preenchido não se sobrescreve: %q", segundo.Name)
		}
		if segundo.Phone != "11999990000" || segundo.Message != "voltei" {
			t.Errorf("o que estava vazio devia ser preenchido: telefone %q, mensagem %q", segundo.Phone, segundo.Message)
		}
		if segundo.WasSeen {
			t.Error("um envio novo volta a pedir atenção (wasSeen = false)")
		}
		if n := segundo.CustomData["submissions"]; n != float64(2) {
			t.Errorf("contador de envios: %v", n)
		}
		var leads int
		db.QueryRow(`SELECT COUNT(*) FROM ` + leadTbl + ` WHERE LOWER(email) = 'ana@x.co'`).Scan(&leads)
		if leads != 1 {
			t.Errorf("não devia haver lead novo; tenho %d", leads)
		}
		var envios int
		db.QueryRow(`SELECT submissions FROM ConnectedProject WHERE id = 'pr-a'`).Scan(&envios)
		if envios != 2 {
			t.Errorf("o envio consolidado conta no projeto; submissions = %d", envios)
		}
		// Outro projeto, mesmo e-mail: é outro lead.
		outro, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-b"), Name: "Ana Souza", Email: "ana@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		if outro.ID == primeiro.ID || outro.Deduped {
			t.Errorf("projeto diferente é lead diferente: %s deduped=%v", outro.ID, outro.Deduped)
		}
		if outro.PersonID != primeiro.PersonID {
			t.Errorf("o lead novo devia apontar para a mesma pessoa: %q x %q", outro.PersonID, primeiro.PersonID)
		}
	})

	t.Run("D29: lead qualificado ou descartado não consolida, nasce outro marcado retornando", func(t *testing.T) {
		seedRodizioPipeline(t, assignManual, 0)
		seedRodizioProject(t)
		primeiro, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Bia", Email: "bia@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(`UPDATE `+leadTbl+` SET status = 'DISCARDED', discardReason = 'Preço' WHERE id = ?`, primeiro.ID); err != nil {
			t.Fatal(err)
		}
		novo, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Bia", Email: "bia@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		if novo.ID == primeiro.ID || novo.Deduped {
			t.Errorf("lead descartado não consolida: %s deduped=%v", novo.ID, novo.Deduped)
		}
		if !novo.ReturningClient {
			t.Error("o lead novo devia nascer marcado como retornando")
		}
	})

	t.Run("D31: SLA estourado cria um aviso só, para o responsável", func(t *testing.T) {
		seedRodizioPipeline(t, assignRoundRobin, 30) // 30 min de prazo
		seedRodizioProject(t)
		lead, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Atrasado", Email: "sla@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		if lead.OwnerID == "" {
			t.Fatal("o rodízio devia ter dado dono a este lead")
		}
		now := time.Now().UTC()
		// Acabou de entrar: dentro do prazo, nada a avisar.
		if n := runSLAOnce(now); n != 0 {
			t.Errorf("lead novo não está atrasado; criou %d avisos", n)
		}
		// Envelhece o lead 45 min: passou dos 30 do funil.
		if _, err := db.Exec(`UPDATE `+leadTbl+` SET createdAt = ? WHERE id = ?`, now.Add(-45*time.Minute), lead.ID); err != nil {
			t.Fatal(err)
		}
		if n := runSLAOnce(now); n != 1 {
			t.Errorf("devia criar 1 aviso de SLA; criou %d", n)
		}
		var dono string
		var titulo string
		if err := db.QueryRow(`SELECT COALESCE(assigneeMemberId, ''), title FROM Task WHERE entityId = ? AND requirementId = ?`,
			lead.ID, taskReqFirstContact).Scan(&dono, &titulo); err != nil {
			t.Fatal(err)
		}
		if dono != lead.OwnerID {
			t.Errorf("o aviso devia ir ao responsável %q; foi para %q", lead.OwnerID, dono)
		}
		if !strings.Contains(titulo, "Primeiro contato") {
			t.Errorf("título do aviso: %q", titulo)
		}
		// Rodar de novo não empilha (a chave única de Task garante um aviso por lead).
		if n := runSLAOnce(now); n != 0 {
			t.Errorf("o aviso de SLA repetiu: %d", n)
		}
		// Primeiro contato registrado: sai da lista de atrasados.
		if _, err := db.Exec(`UPDATE `+leadTbl+` SET firstContactAt = ? WHERE id = ?`, now, lead.ID); err != nil {
			t.Fatal(err)
		}
		atrasados, err := overdueFirstContact(now)
		if err != nil {
			t.Fatal(err)
		}
		for _, l := range atrasados {
			if l.ID == lead.ID {
				t.Error("lead com primeiro contato não é atrasado")
			}
		}
	})

	t.Run("D31: sem responsável o aviso fica na fila do Gerente", func(t *testing.T) {
		seedRodizioPipeline(t, assignManual, 30) // manual: lead sem dono
		seedRodizioProject(t)
		lead, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Órfão SLA", Email: "orfaosla@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		now := time.Now().UTC()
		if _, err := db.Exec(`UPDATE `+leadTbl+` SET createdAt = ? WHERE id = ?`, now.Add(-45*time.Minute), lead.ID); err != nil {
			t.Fatal(err)
		}
		runSLAOnce(now)
		var dono *string
		if err := db.QueryRow(`SELECT assigneeMemberId FROM Task WHERE entityId = ? AND requirementId = ?`,
			lead.ID, taskReqFirstContact).Scan(&dono); err != nil {
			t.Fatal(err)
		}
		if dono != nil {
			t.Errorf("sem responsável, a tarefa fica sem dono (fila do Gerente); veio %q", *dono)
		}
	})

	t.Run("funil com prazo maior que o padrão não avisa cedo", func(t *testing.T) {
		seedRodizioPipeline(t, assignManual, 240) // 4 h
		seedRodizioProject(t)
		lead, err := connectDB.IngestLead(inboundLead{Project: mustProject(t, "pr-a"), Name: "Paciente", Email: "paciente@x.co"})
		if err != nil {
			t.Fatal(err)
		}
		now := time.Now().UTC()
		// 90 min: passou do padrão de 60, mas não dos 240 do funil.
		if _, err := db.Exec(`UPDATE `+leadTbl+` SET createdAt = ? WHERE id = ?`, now.Add(-90*time.Minute), lead.ID); err != nil {
			t.Fatal(err)
		}
		atrasados, err := overdueFirstContact(now)
		if err != nil {
			t.Fatal(err)
		}
		for _, l := range atrasados {
			if l.ID == lead.ID {
				t.Error("o prazo do funil (240 min) manda, não o padrão de 60")
			}
		}
	})
}

// mustProject lê o projeto conectado que o teste acabou de gravar.
func mustProject(t *testing.T, id string) Project {
	t.Helper()
	p, err := connectDB.ProjectByID(id)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

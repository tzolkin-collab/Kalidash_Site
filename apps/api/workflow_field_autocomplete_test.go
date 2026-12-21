package main

import (
	"database/sql"
	"strings"
	"testing"
)

func TestResolveCheckedFieldKey(t *testing.T) {
	cases := []struct {
		kind, label, fieldKey string
		want                  string
	}{
		{"ACTION", "Informar CNPJ", "cnpj", ""},
		{"ACTION", "Enviar proposta", "", ""},
		{"FIELD", "Informar CNPJ da empresa", "cnpj", "cnpj"},
		{"FIELD", "Documento pessoal", "CPF", "cpf"},
		{"FIELD", "Contato principal", " email ", "email"},
		{"FIELD", "Telefone comercial", "phone", "phone"},
		{"FIELD", "Informar CNPJ", "", "cnpj"},
		{"FIELD", "Informar CPF ou CNPJ", "", "cpf_or_cnpj"},
		{"FIELD", "Documento", "cpf_or_cnpj", "cpf_or_cnpj"},
		{"FIELD", "Informar WhatsApp", "", "phone"},
		{"FIELD", "E-mail do decisor", "", "email"},
		{"FIELD", "Informar orçamento", "orcamento", ""},
		{"FIELD", "Informar orçamento", "", ""},
	}
	for _, tc := range cases {
		if got := resolveCheckedFieldKey(tc.kind, tc.label, tc.fieldKey); got != tc.want {
			t.Errorf("resolveCheckedFieldKey(%q, %q, %q) = %q; want %q", tc.kind, tc.label, tc.fieldKey, got, tc.want)
		}
	}
}

func TestEntitySupportsFieldKey(t *testing.T) {
	if !entitySupportsFieldKey("company", "cnpj") {
		t.Error("company should support cnpj")
	}
	for _, k := range []string{"cpf", "email", "phone", "orcamento"} {
		if entitySupportsFieldKey("company", k) {
			t.Errorf("company should not support %q", k)
		}
	}
	for _, kind := range []string{"lead", "person", "opportunity"} {
		for _, k := range []string{"cnpj", "cpf", "email", "phone"} {
			if !entitySupportsFieldKey(kind, k) {
				t.Errorf("%s should support %q", kind, k)
			}
		}
	}
	for _, k := range []string{"cnpj", "cpf", "email", "phone"} {
		if entitySupportsFieldKey("pipeline", k) {
			t.Errorf("pipeline should not support %q", k)
		}
	}
}

func TestAutoCompleteFieldTasksGuards(t *testing.T) {
	if got := autoCompleteFieldTasksForEntity("", "o1"); got != 0 {
		t.Errorf("empty entityKind: got %d, want 0", got)
	}
	if got := autoCompleteFieldTasksForEntity("opportunity", ""); got != 0 {
		t.Errorf("empty entityID: got %d, want 0", got)
	}
	if got := autoCompleteFieldTasksForCompany(""); got != 0 {
		t.Errorf("empty companyID: got %d, want 0", got)
	}
	if got := autoCompleteFieldTasksForPerson(""); got != 0 {
		t.Errorf("empty personID: got %d, want 0", got)
	}
	oldDB := db
	db = nil
	t.Cleanup(func() { db = oldDB })
	if got := autoCompleteFieldTasksForEntity("lead", "l1"); got != 0 {
		t.Errorf("nil db entity: got %d, want 0", got)
	}
	if got := autoCompleteFieldTasksForCompany("c1"); got != 0 {
		t.Errorf("nil db company: got %d, want 0", got)
	}
	if got := autoCompleteFieldTasksForPerson("p1"); got != 0 {
		t.Errorf("nil db person: got %d, want 0", got)
	}
}

func TestIntegrationAutoConcluirTarefaDeCampo(t *testing.T) {
	bothDSN(t, func(t *testing.T) {
		addOppColumns(t)
		db.Exec(`INSERT INTO Company (id, name, lifecycle, segment) VALUES ('cx-auto', 'Acme Auto', 'LEAD', 'Tech')`)
		insertOpp(t, "o-auto", "g:neg", "g")
		db.Exec(`UPDATE Opportunity SET companyId = 'cx-auto' WHERE id = 'o-auto'`)
		moveOpp("o-auto", "g:ass") // cria tarefa de requisito FIELD g:r-cnpj

		// Adiciona uma tarefa ACTION e uma FIELD desconhecida para garantir que não sejam auto-concluídas.
		p := getPipeline(t, "g")
		p.Requirements = append(p.Requirements, PRequirement{ID: "g:r-orc", StageID: "g:neg", Label: "Informar orçamento", Kind: "FIELD", Gate: "NONE"})
		if r := putPipeline("g", p); r.code != 200 {
			t.Fatalf("putPipeline: %d %s", r.code, r.body)
		}
		if r := call(handleTasks, "POST", "/api/tasks", "", map[string]any{
			"title": "Enviar contrato", "entity": "opportunity", "entityId": "o-auto", "source": "requisito", "requirementId": "g:r-prop",
		}); r.code != 201 {
			t.Fatalf("criar ACTION: %d %s", r.code, r.body)
		}
		if r := call(handleTasks, "POST", "/api/tasks", "", map[string]any{
			"title": "Informar orçamento", "entity": "opportunity", "entityId": "o-auto", "source": "requisito", "requirementId": "g:r-orc",
		}); r.code != 201 {
			t.Fatalf("criar FIELD desconhecida: %d %s", r.code, r.body)
		}

		// Atualiza empresa com CNPJ válido via PUT /api/crm/companies/{id}
		body := `{"name":"Acme Auto","document":"11.222.333/0001-81","lifecycle":"LEAD","segment":"Tech","stakeholders":[]}`
		if r := call(handleCompanyByID, "PUT", "/api/crm/companies/cx-auto", "cx-auto", strings.NewReader(body)); r.code != 200 {
			t.Fatalf("PUT company: %d %s", r.code, r.body)
		}

		cnpjTask := requirementTask(t, "g:r-cnpj", "opportunity", "o-auto")
		if !cnpjTask.Done || cnpjTask.Status != "DONE" {
			t.Fatalf("tarefa CNPJ deveria estar DONE após PUT da empresa: %+v", cnpjTask)
		}
		actionTask := requirementTask(t, "g:r-prop", "opportunity", "o-auto")
		if actionTask.Done {
			t.Errorf("tarefa ACTION não deveria ser concluída automaticamente: %+v", actionTask)
		}
		unknownTask := requirementTask(t, "g:r-orc", "opportunity", "o-auto")
		if unknownTask.Done {
			t.Errorf("tarefa FIELD desconhecida não deveria ser concluída automaticamente: %+v", unknownTask)
		}
	})
}

// Guardas de gateFieldAlreadyFilled sem banco: só requisito FIELD de campo conhecido, em registro que tem esse campo,
// com CRM ligado e banco de pé, pode dispensar a trava. Qualquer outra combinação mantém a regra antiga (trava).
func TestGateFieldAlreadyFilledGuards(t *testing.T) {
	oldDB := db
	db = nil
	t.Cleanup(func() { db = oldDB })
	if gateFieldAlreadyFilled("FIELD", "Informar CNPJ", "cnpj", "opportunity", "o1") {
		t.Error("sem banco não dá para afirmar que o campo está preenchido")
	}
	db = &sql.DB{} // não é usado: as guardas abaixo barram antes de qualquer consulta
	t.Setenv("CRM_API", "1")
	cases := []struct{ kind, label, fieldKey, entityKind, entityID string }{
		{"ACTION", "Informar CNPJ", "cnpj", "opportunity", "o1"}, // ação não é campo
		{"FIELD", "Informar orçamento", "", "opportunity", "o1"},  // campo que o servidor não confere
		{"FIELD", "Informar CNPJ", "cnpj", "pipeline", "q4"},      // funil não tem empresa
		{"FIELD", "Informar CPF", "cpf", "company", "c1"},         // empresa não tem CPF
		{"FIELD", "Informar CNPJ", "cnpj", "", "o1"},              // sem registro
		{"FIELD", "Informar CNPJ", "cnpj", "opportunity", ""},
	}
	for _, tc := range cases {
		if gateFieldAlreadyFilled(tc.kind, tc.label, tc.fieldKey, tc.entityKind, tc.entityID) {
			t.Errorf("gateFieldAlreadyFilled(%q, %q, %q, %q, %q) = true; want false", tc.kind, tc.label, tc.fieldKey, tc.entityKind, tc.entityID)
		}
	}
	db = nil
	t.Setenv("CRM_API", "")
	if gateFieldAlreadyFilled("FIELD", "Informar CNPJ", "cnpj", "opportunity", "o1") {
		t.Error("com o CRM desligado os campos não são lidos: a trava continua valendo")
	}
}

func TestCloseRequirementTaskGuards(t *testing.T) {
	oldDB := db
	db = nil
	t.Cleanup(func() { db = oldDB })
	if n := closeRequirementTask("q4:r-cnpj", "opportunity", "o1"); n != 0 {
		t.Errorf("sem banco: got %d, want 0", n)
	}
	db = &sql.DB{}
	for _, tc := range [][3]string{{"", "opportunity", "o1"}, {"q4:r-cnpj", "", "o1"}, {"q4:r-cnpj", "opportunity", ""}} {
		if n := closeRequirementTask(tc[0], tc[1], tc[2]); n != 0 {
			t.Errorf("closeRequirementTask(%q, %q, %q) = %d; want 0", tc[0], tc[1], tc[2], n)
		}
	}
}

// O caso da WLM em produção (13/12/2026): a empresa já tinha o CNPJ e mesmo assim o gate barrava a entrada em
// "Assinatura do contrato" e abria a tarefa "Informar CNPJ" para alguém concluir à mão. Agora o campo preenchido
// vale como conclusão: não trava, não nasce tarefa, e a tarefa que já estiver aberta fecha na tentativa de mover.
func TestIntegrationCampoPreenchidoNaoTravaEtapa(t *testing.T) {
	bothDSN(t, func(t *testing.T) {
		addOppColumns(t)
		db.Exec(`INSERT INTO Company (id, name, document, lifecycle, segment) VALUES ('cx-wlm', 'WLM', '33228024000151', 'CLIENT', '')`)
		insertOpp(t, "o-wlm", "g:neg", "g")
		db.Exec(`UPDATE Opportunity SET companyId = 'cx-wlm' WHERE id = 'o-wlm'`)

		// Consulta pura: não trava e não grava nada.
		var check struct {
			Blocked  bool      `json:"blocked"`
			Blockers []Blocker `json:"blockers"`
		}
		r := call(handleGateCheck, "POST", "/api/gate/check", "", map[string]any{"entity": "opportunity", "entityId": "o-wlm", "entityName": "WLM", "fromStageId": "g:neg", "toStageId": "g:ass"})
		r.into(t, &check)
		if check.Blocked || len(check.Blockers) != 0 {
			t.Fatalf("CNPJ já preenchido não deveria travar: %+v", check)
		}

		// Mover de verdade: passa e nenhuma tarefa de requisito nasce.
		if got := moveOpp("o-wlm", "g:ass"); got.code != 200 {
			t.Fatalf("move: %d %s", got.code, got.body)
		}
		var tasks []TaskDTO
		call(handleTasks, "GET", "/api/tasks?entity=opportunity&entityId=o-wlm", "", nil).into(t, &tasks)
		for _, x := range tasks {
			if x.RequirementID != nil && *x.RequirementID == "g:r-cnpj" {
				t.Fatalf("não deveria existir tarefa de CNPJ para empresa com CNPJ: %+v", x)
			}
		}

		// Empresa sem CNPJ continua travando, como antes.
		db.Exec(`INSERT INTO Company (id, name, lifecycle, segment) VALUES ('cx-sem', 'Sem CNPJ', 'LEAD', '')`)
		insertOpp(t, "o-sem", "g:neg", "g")
		db.Exec(`UPDATE Opportunity SET companyId = 'cx-sem' WHERE id = 'o-sem'`)
		if got := moveOpp("o-sem", "g:ass"); got.code != 409 {
			t.Fatalf("sem CNPJ deveria barrar: %d %s", got.code, got.body)
		}
		aberta := requirementTask(t, "g:r-cnpj", "opportunity", "o-sem")
		if aberta.Done {
			t.Fatalf("tarefa deveria nascer aberta: %+v", aberta)
		}

		// Preencher o CNPJ direto no banco (como uma importação faria, sem passar pelo PUT da empresa) e tentar
		// de novo: a tentativa de mover fecha a tarefa aberta e deixa passar.
		db.Exec(`UPDATE Company SET document = '11222333000181' WHERE id = 'cx-sem'`)
		if got := moveOpp("o-sem", "g:ass"); got.code != 200 {
			t.Fatalf("com o CNPJ preenchido o move deveria passar: %d %s", got.code, got.body)
		}
		fechada := requirementTask(t, "g:r-cnpj", "opportunity", "o-sem")
		if !fechada.Done || fechada.Status != "DONE" {
			t.Fatalf("a tarefa deveria ter fechado sozinha: %+v", fechada)
		}
	})
}

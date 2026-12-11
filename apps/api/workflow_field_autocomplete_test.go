package main

import (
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

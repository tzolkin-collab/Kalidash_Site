package main

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"kalidash-logs/internal/platform/storage"
)

// fakeProposalUploader guarda o que recebeu em vez de subir para o R2.
type fakeProposalUploader struct{ got []storage.Object }

func (f *fakeProposalUploader) Put(_ context.Context, o storage.Object) (string, error) {
	f.got = append(f.got, o)
	return "https://cdn.teste/" + o.Key, nil
}

func proposalReq(t *testing.T, id, name string, content []byte) *http.Request {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, _ := mw.CreateFormFile("file", name)
	fw.Write(content)
	mw.Close()
	r := httptest.NewRequest(http.MethodPost, "/api/leads/proposal?id="+id, &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	return r
}

func TestPropostaSoAceitaPDFPeloConteudo(t *testing.T) {
	if !isPDF([]byte("%PDF-1.7\n...")) || !isPDF(append(bytes.Repeat([]byte(" "), 100), []byte("%PDF-1.4")...)) {
		t.Error("PDF de verdade recusado")
	}
	for _, bad := range [][]byte{[]byte("<html><script>alert(1)</script>"), []byte("PK\x03\x04 zip"), nil, append(bytes.Repeat([]byte("x"), 2000), []byte("%PDF-")...)} {
		if isPDF(bad) {
			t.Errorf("aceitou %q como PDF", bad[:min(len(bad), 20)])
		}
	}
}

func TestNomeDoArquivoDaProposta(t *testing.T) {
	for in, want := range map[string]string{
		"Proposta Comercial – Açaí 2026.pdf": "proposta-comercial-acai-2026.pdf",
		`C:\Users\x\Proposta.PDF`:            "proposta.pdf",
		"../../etc/passwd.pdf":               "passwd.pdf",
		"!!!.pdf":                            "proposta.pdf",
	} {
		if got := proposalFileName(in); got != want {
			t.Errorf("proposalFileName(%q) = %q, queria %q", in, got, want)
		}
	}
	for in, want := range map[string]string{
		"Proposta Açaí.pdf":    "Proposta Açaí.pdf",
		`C:\docs\Proposta.PDF`: "Proposta.PDF",
		"sem-extensao":         "sem-extensao.pdf",
		"":                     "proposta.pdf",
	} {
		if got := proposalDisplayName(in); got != want {
			t.Errorf("proposalDisplayName(%q) = %q, queria %q", in, got, want)
		}
	}
	k := proposalKey("p.pdf")
	if !strings.HasPrefix(k, "propostas/") || !strings.HasSuffix(k, "/p.pdf") || len(k) < len("propostas/1-/p.pdf")+32 {
		t.Errorf("chave sem a parte aleatória de 128 bits: %q", k)
	}
}

// Sem banco: id inválido, método errado e colunas ausentes respondem antes de tocar no banco ou no storage.
func TestRotaDaPropostaRecusaAntesDoBanco(t *testing.T) {
	old := oppProposalReady
	t.Cleanup(func() { oppProposalReady = old })
	cases := []struct {
		ready  bool
		req    *http.Request
		status int
	}{
		{true, httptest.NewRequest(http.MethodGet, "/api/leads/proposal?id=o1", nil), http.StatusMethodNotAllowed},
		{true, httptest.NewRequest(http.MethodPost, "/api/leads/proposal?id=a%20b", nil), http.StatusBadRequest},
		{true, httptest.NewRequest(http.MethodDelete, "/api/leads/proposal", nil), http.StatusBadRequest},
		{false, httptest.NewRequest(http.MethodPost, "/api/leads/proposal?id=o1", nil), http.StatusServiceUnavailable},
	}
	for _, c := range cases {
		oppProposalReady = c.ready
		rec := httptest.NewRecorder()
		handleOpportunityProposal(rec, c.req)
		if rec.Code != c.status {
			t.Errorf("%s %s (colunas=%v): %d, queria %d", c.req.Method, c.req.URL, c.ready, rec.Code, c.status)
		}
	}
	rec := httptest.NewRecorder()
	handleOpportunities(rec, httptest.NewRequest(http.MethodDelete, "/api/leads", nil))
	if rec.Code != http.StatusBadRequest {
		t.Errorf("DELETE /api/leads sem id: %d, queria 400", rec.Code)
	}
}

// Excluir e anexar em MySQL de verdade (só com TEST_DSN):
//
//	TEST_DSN='root:@tcp(127.0.0.1:3337)/kalidash_test' go test -run IntegrationProposta -v .
func TestIntegrationPropostaEExclusao(t *testing.T) {
	oppEnv(t)
	t.Setenv("AUTH_API", "") // as regras de dono têm teste próprio (own_scope); aqui é o fluxo
	ensureProposalColumns()
	t.Cleanup(func() { oppProposalReady = false })
	if !oppProposalReady {
		t.Fatal("colunas da proposta não foram criadas")
	}
	ensureProposalColumns() // idempotente
	if !oppProposalReady {
		t.Fatal("segunda subida derrubou as colunas da proposta")
	}

	oldUp := uploader
	t.Cleanup(func() { uploader = oldUp })
	uploader = nil
	rec := httptest.NewRecorder()
	handleOpportunityProposal(rec, proposalReq(t, "o1", "p.pdf", []byte("%PDF-1.4 x")))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("sem R2: %d, queria 503", rec.Code)
	}
	fake := &fakeProposalUploader{}
	uploader = fake

	rec = httptest.NewRecorder()
	handleOpportunityProposal(rec, proposalReq(t, "o1", "foto.pdf", []byte("<html>não é pdf</html>")))
	if rec.Code != http.StatusUnsupportedMediaType || len(fake.got) != 0 {
		t.Fatalf("HTML com nome .pdf: %d (subiu %d)", rec.Code, len(fake.got))
	}
	rec = httptest.NewRecorder()
	handleOpportunityProposal(rec, proposalReq(t, "o1", "proposta.docx", []byte("%PDF-1.4 x")))
	if rec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf(".docx: %d, queria 415", rec.Code)
	}
	rec = httptest.NewRecorder()
	handleOpportunityProposal(rec, proposalReq(t, "nao-existe", "p.pdf", []byte("%PDF-1.4 x")))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("oportunidade inexistente: %d, queria 404", rec.Code)
	}

	rec = httptest.NewRecorder()
	handleOpportunityProposal(rec, proposalReq(t, "o1", "Proposta Acme.pdf", []byte("%PDF-1.4 conteudo")))
	if rec.Code != http.StatusOK {
		t.Fatalf("anexar: %d %s", rec.Code, rec.Body.String())
	}
	var o Opportunity
	json.Unmarshal(rec.Body.Bytes(), &o)
	if o.ProposalURL == nil || !strings.HasPrefix(*o.ProposalURL, "https://cdn.teste/propostas/") || o.ProposalName == nil || *o.ProposalName != "Proposta Acme.pdf" || o.ProposalSize == nil || *o.ProposalSize != 17 || o.ProposalAt == nil {
		t.Fatalf("anexo não voltou na oportunidade: %+v", o)
	}
	if got := fake.got[0]; got.ContentType != "application/pdf" || !strings.HasPrefix(got.ContentDisposition, "inline") {
		t.Errorf("objeto no storage: %q %q", got.ContentType, got.ContentDisposition)
	}
	if list := listOpps(t); len(list) != 1 || list[0].ProposalURL == nil {
		t.Fatalf("a lista não traz o anexo: %+v", list)
	}

	rec = httptest.NewRecorder()
	handleOpportunityProposal(rec, httptest.NewRequest(http.MethodDelete, "/api/leads/proposal?id=o1", nil))
	o = Opportunity{}
	json.Unmarshal(rec.Body.Bytes(), &o)
	if rec.Code != http.StatusOK || o.ProposalURL != nil || o.ProposalName != nil {
		t.Fatalf("tirar o anexo: %d %+v", rec.Code, o)
	}

	// exclusão: some a oportunidade e as notas dela; a de outra oportunidade fica
	db.Exec(`INSERT INTO Opportunity (id, title, value, stage, priority, tags, createdAt, updatedAt) VALUES ('o2','Outra',1,'q4:novos','MEDIUM','[]',NOW(),NOW())`)
	db.Exec(`INSERT INTO Note (id, content, type, opportunityId, createdAt) VALUES ('n1','x','NOTE','o1',NOW()), ('n2','y','NOTE','o2',NOW())`)
	rec = httptest.NewRecorder()
	handleOpportunities(rec, httptest.NewRequest(http.MethodDelete, "/api/leads?id=o1", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"title":"Acme"`) {
		t.Fatalf("excluir: %d %s", rec.Code, rec.Body.String())
	}
	var n int
	db.QueryRow(`SELECT COUNT(*) FROM Opportunity WHERE id = 'o1'`).Scan(&n)
	if n != 0 {
		t.Error("a oportunidade continua no banco")
	}
	db.QueryRow(`SELECT COUNT(*) FROM Note WHERE opportunityId = 'o1'`).Scan(&n)
	if n != 0 {
		t.Error("as notas da oportunidade excluída ficaram")
	}
	db.QueryRow(`SELECT COUNT(*) FROM Note WHERE opportunityId = 'o2'`).Scan(&n)
	if n != 1 {
		t.Error("a nota de outra oportunidade sumiu")
	}
	rec = httptest.NewRecorder()
	handleOpportunities(rec, httptest.NewRequest(http.MethodDelete, "/api/leads?id=o1", nil))
	if rec.Code != http.StatusNotFound {
		t.Errorf("excluir de novo: %d, queria 404", rec.Code)
	}
}

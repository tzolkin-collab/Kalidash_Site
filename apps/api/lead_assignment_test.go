package main

// WP4-4: as regras puras do rodízio (D30), do SLA (D31) e da deduplicação (D29), sem banco. O caminho com SQL
// está em lead_assignment_integration_test.go (precisa de TEST_DSN).

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func sellers(ids ...string) []eligibleSeller {
	out := make([]eligibleSeller, 0, len(ids))
	for _, id := range ids {
		out = append(out, eligibleSeller{ID: id, Name: strings.ToUpper(id)})
	}
	return out
}

func TestRodizioDaAVezAoProximo(t *testing.T) {
	trio := sellers("ana", "bia", "caio")
	cases := []struct {
		name, last, want string
	}{
		{"primeiro lead do funil começa no primeiro", "", "ana"},
		{"depois da Ana vem a Bia", "ana", "bia"},
		{"depois do Caio volta para a Ana (a volta fecha)", "caio", "ana"},
		{"dono que saiu da equipe não trava: recomeça", "quem-saiu", "ana"},
	}
	for _, c := range cases {
		if got := nextInRotation(trio, c.last).ID; got != c.want {
			t.Errorf("%s: último %q deu %q, esperado %q", c.name, c.last, got, c.want)
		}
	}
	if got := nextInRotation(sellers("so-uma"), "so-uma").ID; got != "so-uma" {
		t.Errorf("com um vendedor só, a vez é sempre dele; deu %q", got)
	}
}

func TestConfigDoFunilToleraChaveTorta(t *testing.T) {
	cases := []struct {
		name, raw   string
		wantMode    string
		wantMinutes int
		wantOwners  int
		wantErr     bool
	}{
		{name: "config vazia é manual", raw: `{}`, wantMode: "", wantMinutes: 0},
		{name: "rodízio com lista de donos e SLA", raw: `{"assignment":"roundRobin","ownerIds":["m1","m2"],"slaFirstContactMinutes":30}`,
			wantMode: assignRoundRobin, wantMinutes: 30, wantOwners: 2},
		{name: "ownerIds como objeto não derruba o resto", raw: `{"assignment":"roundRobin","ownerIds":{"x":1},"slaFirstContactMinutes":15}`,
			wantMode: assignRoundRobin, wantMinutes: 15, wantOwners: 0},
		{name: "SLA como texto é ignorado e cai no padrão", raw: `{"assignment":"roundRobin","slaFirstContactMinutes":"muito"}`,
			wantMode: assignRoundRobin, wantMinutes: 0},
		{name: "chaves de outras features seguem intactas", raw: `{"steps":[{"id":"s1"}],"lostReasons":["Preço"],"assignment":"manual"}`,
			wantMode: assignManual},
		{name: "JSON quebrado é erro de verdade", raw: `{"assignment":`, wantErr: true},
	}
	for _, c := range cases {
		cfg, err := parseLeadAssignConfig(c.raw, "p1")
		if c.wantErr {
			if err == nil {
				t.Errorf("%s: esperava erro", c.name)
			}
			continue
		}
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		if cfg.Assignment != c.wantMode {
			t.Errorf("%s: modo %q, esperado %q", c.name, cfg.Assignment, c.wantMode)
		}
		if cfg.SLAFirstContactMinutes != c.wantMinutes {
			t.Errorf("%s: SLA %d, esperado %d", c.name, cfg.SLAFirstContactMinutes, c.wantMinutes)
		}
		if len(cfg.OwnerIds) != c.wantOwners {
			t.Errorf("%s: %d donos, esperado %d", c.name, len(cfg.OwnerIds), c.wantOwners)
		}
	}
}

func TestSLAUsaPadraoDeSessentaMinutos(t *testing.T) {
	cases := []struct {
		in, want int
		why      string
	}{
		{0, slaDefaultMinutes, "ausente ou 0 cai no padrão"},
		{30, 30, "valor configurado vale"},
		{slaMaxMinutes, slaMaxMinutes, "o teto é aceito"},
		{-5, slaDefaultMinutes, "negativo não vira prazo no passado"},
		{slaMaxMinutes + 1, slaDefaultMinutes, "acima do teto cai no padrão (defesa; o PUT já recusa)"},
	}
	for _, c := range cases {
		if got := slaMinutesOf(leadAssignConfig{SLAFirstContactMinutes: c.in}); got != c.want {
			t.Errorf("%s: %d deu %d, esperado %d", c.why, c.in, got, c.want)
		}
	}
	if slaDefaultMinutes != 60 {
		t.Errorf("o padrão combinado com o PO é 60 minutos; está %d", slaDefaultMinutes)
	}
}

func TestRotuloDeMinutos(t *testing.T) {
	for in, want := range map[int]string{45: "45 min", 60: "1 h", 90: "1 h 30 min", 1440: "24 h"} {
		if got := minutesLabel(in); got != want {
			t.Errorf("%d min: %q, esperado %q", in, got, want)
		}
	}
}

func TestFunilRecusaDistribuicaoESLAInvalidos(t *testing.T) {
	base := func() *PipelineDTO {
		return &PipelineDTO{ID: "rz", Name: "Rodízio", Stages: []PStage{
			{ID: "rz:novos", Name: "Novos", Kind: "LEAD"},
			{ID: "rz:ganho", Name: "Ganho", Kind: "WON"},
			{ID: "rz:perdido", Name: "Perdido", Kind: "LOST"},
		}}
	}
	ok := base()
	ok.Assignment, ok.SLAFirstContactMinutes = assignRoundRobin, 45
	if err := validatePipeline(ok); err != nil {
		t.Fatalf("rodízio com SLA de 45 min devia passar: %v", err)
	}
	ruim := base()
	ruim.Assignment = "sorteio"
	if err := validatePipeline(ruim); err == nil {
		t.Error("distribuição inventada devia ser recusada")
	}
	negativo := base()
	negativo.SLAFirstContactMinutes = -1
	if err := validatePipeline(negativo); err == nil {
		t.Error("SLA negativo devia ser recusado")
	}
	alto := base()
	alto.SLAFirstContactMinutes = slaMaxMinutes + 1
	if err := validatePipeline(alto); err == nil {
		t.Error("SLA acima de 7 dias devia ser recusado")
	}
	vazio := base()
	vazio.Assignment = "  "
	if err := validatePipeline(vazio); err != nil || vazio.Assignment != "" {
		t.Errorf("espaço em branco virou %q com erro %v; esperado vazio (= manual)", vazio.Assignment, err)
	}
}

func TestConsolidacaoPreencheSoOVazio(t *testing.T) {
	if got := fillIfEmpty("Ana Souza", "A."); got != "Ana Souza" {
		t.Errorf("campo preenchido não se sobrescreve: deu %q", got)
	}
	if got := fillIfEmpty("", "11999990000"); got != "11999990000" {
		t.Errorf("campo vazio recebe o novo: deu %q", got)
	}
	if got := fillIfEmpty("  ", "Bia"); got != "Bia" {
		t.Errorf("só espaço conta como vazio: deu %q", got)
	}
	if got := fillIfEmpty("", "   "); got != "" {
		t.Errorf("o que chega vazio não vira espaço: deu %q", got)
	}
}

func TestNovoEnvioNaoReescreveAAtribuicao(t *testing.T) {
	now := time.Date(2026, 12, 9, 15, 4, 5, 0, time.UTC)
	// O lead veio de uma campanha paga; o envio de agora veio do orgânico. O primeiro toque é o que vale.
	atual := map[string]any{
		"attribution": map[string]any{"channel": "Pago", "utm_campaign": "lancamento"},
		"via":         "connect.js",
		"submissions": float64(1), // como o JSON do banco devolve
	}
	in := inboundLead{Message: "quero falar de novo", Custom: map[string]any{
		"via": "formulario-site", "utm_source": "google", "utm_campaign": "organico",
	}}
	got := mergeSubmission(atual, in, now)

	attr, ok := got["attribution"].(map[string]any)
	if !ok || attr["channel"] != "Pago" || attr["utm_campaign"] != "lancamento" {
		t.Fatalf("a atribuição do primeiro toque foi alterada: %#v", got["attribution"])
	}
	if got["via"] != "connect.js" {
		t.Errorf("a chave de sistema `via` do lead mudou: %v", got["via"])
	}
	if got["submissions"] != 2 {
		t.Errorf("o contador de envios devia ir a 2; deu %v", got["submissions"])
	}
	last, ok := got["lastSubmission"].(map[string]any)
	if !ok {
		t.Fatalf("faltou lastSubmission: %#v", got)
	}
	if last["utm_campaign"] != "organico" || last["via"] != "formulario-site" {
		t.Errorf("o envio novo devia ficar registrado à parte: %#v", last)
	}
	if last["message"] != "quero falar de novo" {
		t.Errorf("a mensagem do envio novo devia ir para lastSubmission: %v", last["message"])
	}
	if got["lastSubmissionAt"] != "2026-12-09T15:04:05Z" {
		t.Errorf("data do último envio: %v", got["lastSubmissionAt"])
	}
	// E o customData original não foi mutado no caminho.
	if atual["submissions"] != float64(1) {
		t.Errorf("mergeSubmission mexeu no mapa que recebeu: %v", atual["submissions"])
	}
}

func TestContadorDeEnvioComeçaDoLeadQueJaExistia(t *testing.T) {
	now := time.Now().UTC()
	// Lead antigo, criado antes do D29: não tem a chave `submissions`.
	got := mergeSubmission(map[string]any{"via": "connect.js"}, inboundLead{}, now)
	if got["submissions"] != 2 {
		t.Errorf("o primeiro reenvio de um lead antigo é o 2º envio; deu %v", got["submissions"])
	}
	// E o JSON precisa continuar serializável (vai para uma coluna JSON).
	if _, err := json.Marshal(got); err != nil {
		t.Fatalf("customData consolidado não serializa: %v", err)
	}
}

// A resposta do connect.js é o ponto de contato com o site e as LPs: o envio normal tem de responder exatamente
// como antes, e a consolidação do D29 só acrescenta campos. Este teste é o que garante o combinado.
func TestRespostaDoConnectSoAcrescentaNaConsolidacao(t *testing.T) {
	c := setupConnect(t)
	tok := c.snippetKey("live")

	envio := func() map[string]any {
		rec := c.post(tok, testLPOrigin, okLead)
		if rec.Code != 201 {
			t.Fatalf("envio: %d %s", rec.Code, rec.Body.String())
		}
		var body map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		return body
	}

	primeiro := envio()
	for _, k := range []string{"ok", "id", "eventId", "serverSide"} {
		if _, ok := primeiro[k]; !ok {
			t.Errorf("a resposta perdeu o campo %q que o connect.js espera: %#v", k, primeiro)
		}
	}
	if _, ok := primeiro["deduped"]; ok {
		t.Errorf("envio normal não pode trazer deduped: %#v", primeiro)
	}
	if _, ok := primeiro["returning"]; ok {
		t.Errorf("envio normal não pode trazer returning: %#v", primeiro)
	}

	c.cs.dedupeNext = true
	segundo := envio()
	if segundo["deduped"] != true || segundo["returning"] != true {
		t.Errorf("a consolidação devia marcar deduped e returning: %#v", segundo)
	}
	if segundo["id"] != primeiro["id"] {
		t.Errorf("na consolidação o id é o do lead que já existia: %v x %v", segundo["id"], primeiro["id"])
	}
	for _, k := range []string{"ok", "eventId", "serverSide"} {
		if _, ok := segundo[k]; !ok {
			t.Errorf("a consolidação não pode tirar o campo %q: %#v", k, segundo)
		}
	}
}

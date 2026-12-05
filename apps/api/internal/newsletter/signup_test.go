package newsletter

import (
	"database/sql"
	"encoding/json"
	"os"
	"testing"
)

// Mesmos casos que o admin confere (apps/admin/tests/signup.test.ts): as duas leituras da origem não podem divergir.
func TestParseSourceVectors(t *testing.T) {
	raw, err := os.ReadFile("testdata/signup_vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Cases []struct {
			In, Placement, Material, Kind string
			Newsletter                    bool
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Cases) == 0 {
		t.Fatal("sem casos")
	}
	for _, c := range file.Cases {
		got := ParseSource(c.In)
		if got.Newsletter != c.Newsletter || got.Placement != c.Placement || got.Material != c.Material || got.Kind() != c.Kind {
			t.Errorf("ParseSource(%q) = %+v kind=%q, esperado newsletter=%v placement=%q material=%q kind=%q",
				c.In, got, got.Kind(), c.Newsletter, c.Placement, c.Material, c.Kind)
		}
		if got.IsMaterial() != (c.Kind == "material") {
			t.Errorf("IsMaterial(%q) = %v", c.In, got.IsMaterial())
		}
	}
}

// As respostas das perguntas novas vão e voltam do banco; sem resposta, a coluna fica NULL.
func TestAnswersVaoEVoltam(t *testing.T) {
	if answersOrNull(nil) != nil {
		t.Fatal("sem respostas deveria gravar NULL")
	}
	raw, _ := answersOrNull([]Answer{{Key: "q_abcd1234", Label: "Empresa", Value: "Kalidash"}, {Label: "", Value: "x"}}).(string)
	got := decodeAnswers(sql.NullString{String: raw, Valid: true})
	if len(got) != 1 || got[0].Label != "Empresa" || got[0].Value != "Kalidash" {
		t.Fatalf("respostas: %+v", got)
	}
	if decodeAnswers(sql.NullString{}) != nil || decodeAnswers(sql.NullString{String: "{", Valid: true}) != nil {
		t.Fatal("vazio ou inválido deveria dar nenhuma resposta")
	}
}

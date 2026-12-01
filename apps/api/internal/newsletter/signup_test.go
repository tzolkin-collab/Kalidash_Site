package newsletter

import (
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

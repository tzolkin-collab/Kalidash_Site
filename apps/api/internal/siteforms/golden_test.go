package siteforms

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"kalidash-logs/internal/platform/textconf"
)

// testdata/defaults.json é o padrão de cada formulário como o site recebe. O site repete os padrões
// (apps/site/src/lib/siteFormsCore.ts) para quando a API não responde, e test-unit/siteForms.test.ts compara com
// este arquivo: mudou o catálogo, rode UPDATE_GOLDEN=1 go test ./internal/siteforms e ajuste o site junto.
func TestPadroesBatemComOArquivoDoSite(t *testing.T) {
	out := map[string]Public{}
	for _, def := range Catalog {
		out[def.ID] = Public{ID: def.ID, Steps: def.Steps, Fields: visible(mergeFields(def, nil)), Texts: textconf.Defaults(def.TextDefs)}
	}
	got, err := json.MarshalIndent(out, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	got = append(got, '\n')
	path := filepath.Join("testdata", "defaults.json")
	if os.Getenv("UPDATE_GOLDEN") == "1" {
		if err := os.MkdirAll("testdata", 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("%v (gere com UPDATE_GOLDEN=1)", err)
	}
	if !bytes.Equal(bytes.ReplaceAll(want, []byte("\r\n"), []byte("\n")), got) {
		t.Fatal("o catálogo mudou: rode UPDATE_GOLDEN=1 go test ./internal/siteforms e ajuste apps/site/src/lib/siteFormsCore.ts")
	}
}

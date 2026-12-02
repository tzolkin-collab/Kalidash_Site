package blog

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"kalidash-logs/internal/platform/textconf"
)

// testdata/texts.json são os padrões dos textos do blog. O site repete os padrões (apps/site/src/lib/blogTextsCore.ts)
// e test-unit/blogTexts.test.ts compara com este arquivo: mudou TextDefs, rode UPDATE_GOLDEN=1 go test ./internal/blog
// e ajuste o site junto.
func TestTextosPadraoBatemComOArquivoDoSite(t *testing.T) {
	got, err := json.MarshalIndent(textconf.Defaults(TextDefs), "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	got = append(got, '\n')
	path := filepath.Join("testdata", "texts.json")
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
		t.Fatal("os textos mudaram: rode UPDATE_GOLDEN=1 go test ./internal/blog e ajuste apps/site/src/lib/blogTextsCore.ts")
	}
}

package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

func TestTablesToAlign(t *testing.T) {
	ref := "utf8mb4_unicode_ci"
	current := map[string]string{
		"Opportunity": ref,                  // do Prisma: fora da lista, nunca é tocada
		"TeamMember":  "utf8mb4_0900_ai_ci", // criada pela API com o padrão do MySQL 8
		"AuthSession": "utf8mb4_0900_ai_ci",
		"Pipeline":    ref, // já alinhada
		"Lead":        "utf8mb4_0900_ai_ci",
		"Article":     "", // view ou sem collation: ignora
	}
	got := tablesToAlign(ref, current)
	want := []string{"Lead", "TeamMember", "AuthSession"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("tablesToAlign = %v, quero %v", got, want)
	}
	if got := tablesToAlign(ref, map[string]string{"TeamMember": ref}); len(got) != 0 {
		t.Fatalf("tudo alinhado deveria dar vazio, deu %v", got)
	}
}

// Toda tabela que a API cria (CREATE TABLE IF NOT EXISTS no código) precisa estar em apiTables: CampaignLink,
// CampaignLinkClickDay e OrganicPlace ficaram de fora quando nasceram, e um JOIN delas com o Prisma daria
// "Illegal mix of collations".
func TestApiTablesCobreTodasAsTabelasCriadas(t *testing.T) {
	create := regexp.MustCompile(`CREATE TABLE IF NOT EXISTS\s+` + "`?" + `([A-Z][A-Za-z]+)`)
	listed := map[string]bool{}
	for _, name := range apiTables {
		listed[name] = true
	}
	err := filepath.WalkDir(".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		src, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for _, m := range create.FindAllStringSubmatch(string(src), -1) {
			if !listed[m[1]] {
				t.Errorf("%s cria a tabela %s, que não está em apiTables (collation.go)", path, m[1])
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

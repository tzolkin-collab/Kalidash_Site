package settings

import "testing"

func TestUpsertSQL(t *testing.T) {
	s := Singleton{Table: "MaterialSettings", Columns: []string{"gateTitle", "buttonLabel"}}
	want := "INSERT INTO MaterialSettings (id, gateTitle, buttonLabel) VALUES (?, ?, ?)\n\t\tON DUPLICATE KEY UPDATE gateTitle = VALUES(gateTitle), buttonLabel = VALUES(buttonLabel)"
	if got := s.upsertSQL(); got != want {
		t.Fatalf("SQL inesperado:\n%s", got)
	}
	args := s.upsertArgs([]string{"a", "b"})
	if len(args) != 3 || args[0] != GlobalID || args[2] != "b" {
		t.Fatalf("argumentos inesperados: %v", args)
	}
}

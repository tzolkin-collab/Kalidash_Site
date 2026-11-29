package dbx

import "testing"

func TestHelpers(t *testing.T) {
	if JSONOrNull([]string{}) != nil || JSONOrNull(map[string]int{}) != nil || JSONOrNull(nil) != nil {
		t.Fatal("vazio deveria virar NULL")
	}
	if got := DecodeJSON([]byte(`["a"]`), []string{}); len(got) != 1 {
		t.Fatal("DecodeJSON")
	}
	if got := DecodeJSON([]byte(`x`), []string{"padrão"}); got[0] != "padrão" {
		t.Fatal("inválido deveria devolver o padrão")
	}
	if NullStr("") != nil || NullStr("a") != "a" {
		t.Fatal("NullStr")
	}
	if a, b := NewID("m"), NewID("m"); a == b {
		t.Fatal("ids repetidos")
	}
}

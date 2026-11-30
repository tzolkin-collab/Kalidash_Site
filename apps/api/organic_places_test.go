package main

import "testing"

func TestOrganicPlaceClean(t *testing.T) {
	ok := OrganicPlace{Network: " Parceiro X ", Place: "Newsletter semanal", Source: "parceiro-x", Medium: "email", Content: "newsletter", ImageURL: "https://cdn.x/foto.png"}
	p, err := ok.clean()
	if err != nil || p.Network != "Parceiro X" || p.Source != "parceiro-x" || p.ImageURL != "https://cdn.x/foto.png" {
		t.Fatalf("lugar válido: %+v %v", p, err)
	}
	bad := map[string]OrganicPlace{
		"sem nome":           {Network: "X", Source: "x", Medium: "social", Content: "y"},
		"underline no lugar": {Network: "X", Place: "Y", Source: "x", Medium: "social", Content: "grupo_vip"},
		"espaço na rede":     {Network: "X", Place: "Y", Source: "rede x", Medium: "social", Content: "y"},
		"tipo desconhecido":  {Network: "X", Place: "Y", Source: "x", Medium: "tv", Content: "y"},
		"repete um fixo":     {Network: "Instagram", Place: "Bio nova", Source: "instagram", Medium: "social", Content: "bio"},
		"foto sem https":     {Network: "X", Place: "Y", Source: "x", Medium: "social", Content: "y", ImageURL: "javascript:alert(1)"},
	}
	for name, in := range bad {
		if _, err := in.clean(); err == nil {
			t.Errorf("%s: deveria recusar", name)
		}
	}
}

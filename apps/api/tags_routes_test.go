package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestTagSchemaEntraNaAlinhamentoDeCollation(t *testing.T) {
	found := false
	for _, tb := range apiTables {
		if tb == "Tag" {
			found = true
		}
	}
	if !found {
		t.Error("a tabela Tag precisa estar em apiTables (collation.go), senão o JOIN com tabelas do Prisma pode dar erro 1267")
	}
}

func TestTagEscopo(t *testing.T) {
	scope, public := routeScope(httptest.NewRequest(http.MethodGet, "/api/tags", nil))
	if public || scope != "leads:read" {
		t.Errorf("GET /api/tags: escopo %q público=%v; quer leads:read", scope, public)
	}
	scope, _ = routeScope(httptest.NewRequest(http.MethodPost, "/api/tags", nil))
	if scope != "leads:write" {
		t.Errorf("POST /api/tags: escopo %q; quer leads:write", scope)
	}
}

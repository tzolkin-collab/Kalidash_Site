package main

import (
	"fmt"
	"log"

	"kalidash-logs/internal/platform/storage"
)

// Configuração do upload para o Cloudflare R2 (docs/r2-setup.md). As rotas que sobem arquivo ficam nos módulos
// (internal/blog, internal/materials) e recebem o uploader por injeção (modules.go).

// uploader é nil quando o R2 não está configurado (upload desligado). internal/platform/storage.
var uploader storage.Uploader

type storageConfig = storage.Config

var storageConfigFromEnv = storage.ConfigFromEnv

// configureStorage devolve false (e deixa o upload desligado) se faltar algo.
func configureStorage(c storageConfig) bool {
	r2, ok := storage.New(c)
	if !ok {
		uploader = nil // nunca guardar um *R2 nil na interface (ela deixaria de ser nil)
		return false
	}
	uploader = r2
	return true
}

func initStorage() {
	if !configureStorage(storageConfigFromEnv()) {
		log.Println("⚠️  R2 não configurado (faltam R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET/R2_PUBLIC_URL no .env) — upload de imagem do blog fica indisponível até configurar. Passo a passo em docs/r2-setup.md.")
		return
	}
	fmt.Println("✅ Cloudflare R2 configurado (upload de imagem do blog liberado)")
}

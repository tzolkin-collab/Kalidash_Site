package main

import (
	"net/http"
	"time"

	"kalidash-logs/internal/blog"
	"kalidash-logs/internal/materials"
	"kalidash-logs/internal/platform/storage"
)

// Módulos que já saíram do pacote main (internal/<módulo>). Aqui o main entrega a cada um o que ele precisa
// (banco, CORS/login, quem fez a ação, aviso ao site, limite de requisições, upload); os módulos não leem
// variáveis globais.

func appDeps() (wrap func(http.HandlerFunc) http.HandlerFunc, allow func(string, int) bool, up func() storage.Uploader) {
	return enableCORS,
		func(key string, perMinute int) bool { return allowRateLimit(key, perMinute, time.Now()) },
		func() storage.Uploader { return uploader }
}

func materialsModule() *materials.Module {
	wrap, allow, up := appDeps()
	return materials.New(db, materials.Deps{Wrap: wrap, Actor: actorName, NotifySite: notifySite, Allow: allow, Uploader: up})
}

func blogModule() *blog.Module {
	wrap, allow, up := appDeps()
	return blog.New(db, blog.Deps{Wrap: wrap, Actor: actorOf, NotifySite: notifySite, Allow: allow, Uploader: up})
}

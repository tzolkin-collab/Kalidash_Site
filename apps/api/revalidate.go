package main

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

// notifySite avisa o site (Next) que estas páginas mudaram, pra ele regenerar na hora em vez de
// esperar o revalidate de 60s. Dispara em segundo plano e nunca falha a requisição do admin:
// se SITE_URL/REVALIDATE_SECRET não estiverem configurados, não faz nada e o site continua com
// o revalidate normal.
func notifySite(paths []string) {
	if len(paths) > 0 {
		postRevalidate(map[string][]string{"paths": paths})
	}
}

// notifySiteTags é o mesmo aviso para dados que várias páginas usam (fetch com next.tags no site): todas as páginas
// com a tag pegam o dado novo na próxima visita. Tags aceitas: ALLOWED_TAGS em apps/site/src/app/api/revalidate/route.ts.
func notifySiteTags(tags []string) {
	if len(tags) > 0 {
		postRevalidate(map[string][]string{"tags": tags})
	}
}

func postRevalidate(payload map[string][]string) {
	siteURL := strings.TrimRight(os.Getenv("SITE_URL"), "/")
	secret := os.Getenv("REVALIDATE_SECRET")
	if siteURL == "" || secret == "" {
		return
	}
	go func() {
		body, _ := json.Marshal(payload)
		req, err := http.NewRequest(http.MethodPost, siteURL+"/api/revalidate", bytes.NewReader(body))
		if err != nil {
			log.Println("⚠️ revalidate do site:", err)
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Revalidate-Secret", secret)
		resp, err := (&http.Client{Timeout: 5 * time.Second}).Do(req)
		if err != nil {
			log.Println("⚠️ revalidate do site:", err)
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode >= 300 {
			log.Printf("⚠️ revalidate do site: HTTP %d", resp.StatusCode)
		}
	}()
}

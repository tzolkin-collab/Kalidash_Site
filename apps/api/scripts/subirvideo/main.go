// Sobe arquivos de vídeo do onboarding para o R2 e imprime a URL pública de cada um, para colar nas páginas da
// Documentação (bloco `video` em apps/admin/src/features/docs). Usa o mesmo uploader da API.
//
//	cd apps/api && go run ./scripts/subirvideo ../../docs/onboarding/crm/montagem/*.mp4
//
// Lê R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET e R2_PUBLIC_URL do .env desta pasta.
package main

import (
	"bufio"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"kalidash-logs/internal/platform/storage"
)

// carregaEnv lê o .env ao lado da API sem sobrescrever o que já está no ambiente.
func carregaEnv(caminho string) {
	f, err := os.Open(caminho)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		linha := strings.TrimSpace(sc.Text())
		if linha == "" || strings.HasPrefix(linha, "#") {
			continue
		}
		chave, valor, ok := strings.Cut(linha, "=")
		if !ok {
			continue
		}
		chave = strings.TrimSpace(chave)
		valor = strings.Trim(strings.TrimSpace(valor), `"'`)
		if _, existe := os.LookupEnv(chave); !existe {
			os.Setenv(chave, valor)
		}
	}
}

func main() {
	arquivos := os.Args[1:]
	if len(arquivos) == 0 {
		fmt.Fprintln(os.Stderr, "uso: go run ./scripts/subirvideo <arquivo.mp4> [...]")
		os.Exit(2)
	}
	carregaEnv(".env")

	up, ok := storage.New(storage.ConfigFromEnv())
	if !ok {
		fmt.Fprintln(os.Stderr, "erro: faltam R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET/R2_PUBLIC_URL")
		os.Exit(1)
	}

	ctx := context.Background()
	for _, caminho := range arquivos {
		corpo, err := os.ReadFile(caminho)
		if err != nil {
			fmt.Fprintf(os.Stderr, "%s: %v\n", caminho, err)
			os.Exit(1)
		}
		nome := filepath.Base(caminho)
		url, err := up.Put(ctx, storage.Object{
			Key:         "onboarding/" + nome,
			Body:        corpo,
			ContentType: "video/mp4",
		})
		if err != nil {
			fmt.Fprintf(os.Stderr, "%s: %v\n", nome, err)
			os.Exit(1)
		}
		fmt.Printf("%-32s %6.1f MB  %s\n", nome, float64(len(corpo))/(1<<20), url)
	}
}

// Package remote é a chamada HTTP comum às plataformas de fora (Meta, Google Ads, GA4): decodifica o JSON mesmo com
// status de erro (as plataformas explicam o erro no corpo) e nunca põe credencial em mensagem de erro.
package remote

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

// maxBody: o maior corpo de resposta lido (insights por anúncio e por dia passam de 1 MB).
const maxBody = 8 << 20

// DoJSON faz a chamada e decodifica o JSON em out. Status de erro vira erro com o começo do corpo; o corpo ainda é
// decodificado em out, para quem chamou ler o envelope de erro da plataforma.
func DoJSON(client *http.Client, req *http.Request, out any) error {
	res, err := client.Do(req)
	if err != nil {
		// *url.Error repete a URL inteira; a query pode trazer credencial (o link de página da Meta traz o token).
		var ue *url.Error
		if errors.As(err, &ue) {
			return fmt.Errorf("%s %s: %v", ue.Op, RedactURL(ue.URL), ue.Err)
		}
		return err
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, maxBody))
	if err != nil {
		return err
	}
	jerr := json.Unmarshal(body, out)
	if res.StatusCode >= 400 {
		msg := strings.TrimSpace(string(body))
		if len(msg) > 300 {
			msg = msg[:300] + "…"
		}
		return fmt.Errorf("HTTP %d: %s", res.StatusCode, msg)
	}
	if jerr != nil {
		return errors.New("resposta inesperada da plataforma")
	}
	return nil
}

// RedactURL tira a query (e qualquer credencial nela) de uma URL usada em mensagem de erro.
func RedactURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return "(url)"
	}
	u.RawQuery, u.User, u.Fragment = "", nil, ""
	return u.String()
}

// WithoutQueryParam devolve a URL sem o parâmetro key; URL vazia ou inválida volta vazia (fim da paginação).
func WithoutQueryParam(raw, key string) string {
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	q := u.Query()
	q.Del(key)
	u.RawQuery = q.Encode()
	return u.String()
}

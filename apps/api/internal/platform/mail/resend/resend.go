// Package resend é o cliente único da API do Resend: envio de e-mail (implementa mail.Sender), contatos e
// broadcasts usam o mesmo Do, com a mesma autenticação, timeout e leitura de erro.
package resend

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"kalidash-logs/internal/platform/mail"
)

const defaultBaseURL = "https://api.resend.com"

// Client fala com o Resend. O zero não serve: use New ou FromEnv.
type Client struct {
	APIKey  string
	From    string // remetente padrão (domínio verificado)
	ReplyTo string
	BaseURL string
	HTTP    *http.Client
}

var _ mail.Sender = (*Client)(nil)

// New monta um cliente com timeout padrão.
func New(apiKey, from, replyTo string) *Client {
	return &Client{APIKey: strings.TrimSpace(apiKey), From: strings.TrimSpace(from), ReplyTo: strings.TrimSpace(replyTo),
		BaseURL: defaultBaseURL, HTTP: &http.Client{Timeout: 20 * time.Second}}
}

// FromEnv lê RESEND_API_KEY, RESEND_FROM_EMAIL e EMAIL_REPLY_TO.
func FromEnv() *Client {
	return New(os.Getenv("RESEND_API_KEY"), os.Getenv("RESEND_FROM_EMAIL"), os.Getenv("EMAIL_REPLY_TO"))
}

// Configured diz se há chave de API (basta para contatos e segmentos).
func (c *Client) Configured() bool { return c.APIKey != "" }

// CanSend diz se dá para enviar e-mail: chave e remetente padrão.
func (c *Client) CanSend() bool { return c.APIKey != "" && c.From != "" }

// Do chama a API: body vira JSON, a resposta de sucesso é decodificada em out (se não for nil). Devolve o status
// e a "message" de erro do Resend. err só para falha de rede ou de montagem do pedido.
func (c *Client) Do(ctx context.Context, method, path string, body, out any, header ...string) (int, string, error) {
	var rd io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return 0, "", err
		}
		rd = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+path, rd)
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("Authorization", "Bearer "+c.APIKey)
	req.Header.Set("Content-Type", "application/json")
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return 0, "", errors.New("sem conexão com o Resend")
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	var msg struct {
		Message string `json:"message"`
	}
	_ = json.Unmarshal(raw, &msg)
	if out != nil && resp.StatusCode < 300 {
		_ = json.Unmarshal(raw, out)
	}
	return resp.StatusCode, msg.Message, nil
}

// Send envia um e-mail. Falhas voltam como *mail.SendError, dizendo se vale tentar de novo.
func (c *Client) Send(ctx context.Context, m mail.Message) (string, error) {
	if !c.Configured() {
		return "", &mail.SendError{Msg: "RESEND_API_KEY não configurada", Retryable: true}
	}
	from := firstNonEmpty(m.From, c.From)
	if from == "" {
		return "", &mail.SendError{Msg: "RESEND_FROM_EMAIL não configurado (remetente de um domínio verificado)", Retryable: true}
	}
	body := map[string]any{"from": from, "to": m.To, "subject": m.Subject, "html": m.HTML}
	if rt := firstNonEmpty(m.ReplyTo, c.ReplyTo); rt != "" {
		body["reply_to"] = rt
	}
	var header []string
	if m.IdempotencyKey != "" {
		header = []string{"Idempotency-Key", truncate(m.IdempotencyKey, 256)}
	}
	var out struct {
		ID string `json:"id"`
	}
	status, message, err := c.Do(ctx, http.MethodPost, "/emails", body, &out, header...)
	if err != nil {
		return "", &mail.SendError{Msg: err.Error(), Retryable: true}
	}
	if status >= 300 {
		msg := fmt.Sprintf("o Resend recusou (%d)", status)
		if message != "" {
			msg += ": " + truncate(message, 300)
		}
		return "", &mail.SendError{Msg: msg, Retryable: status == http.StatusTooManyRequests || status >= 500}
	}
	return out.ID, nil
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v = strings.TrimSpace(v); v != "" {
			return v
		}
	}
	return ""
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

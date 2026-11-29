// Package mail define o envio de e-mail como uma interface pequena (Sender). Quem envia (automações, newsletter,
// teste de modelo) depende só dela; os provedores (Resend, HubSpot) são implementações trocáveis.
package mail

import (
	"context"
	"errors"
)

// Message é um e-mail pronto para enviar. From e ReplyTo vazios usam o padrão do provedor.
type Message struct {
	To             []string
	From           string
	ReplyTo        string
	Subject        string
	HTML           string
	IdempotencyKey string // o mesmo valor nunca envia duas vezes (quando o provedor aceita)
}

// Sender envia um e-mail e devolve o id dado pelo provedor.
type Sender interface {
	Send(ctx context.Context, m Message) (id string, err error)
}

// SendError é a falha de um envio, dizendo se vale tentar de novo (rede, limite, erro do provedor).
type SendError struct {
	Msg       string
	Retryable bool
}

func (e *SendError) Error() string { return e.Msg }

// Retryable diz se vale tentar o envio de novo. Erro que não é SendError conta como temporário.
func Retryable(err error) bool {
	var se *SendError
	return !errors.As(err, &se) || se.Retryable
}

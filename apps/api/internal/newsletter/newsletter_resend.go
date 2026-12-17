package newsletter

import (
	"context"
	"fmt"
	"kalidash-logs/internal/platform/mail/resend"
	"kalidash-logs/internal/platform/text"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

// Newsletter do blog no Resend. A inscrição entra na lista da newsletter (subscribers.go); depois de gravar, a
// pessoa também entra como contato no Resend, no segmento da newsletter, e é por lá que a equipe monta e envia as
// edições (Broadcasts), com o descadastro do próprio Resend. Quem pediu um material gratuito entra também no
// segmento de materiais, se ele estiver configurado.
//
// Variáveis (sem RESEND_API_KEY ou sem RESEND_NEWSLETTER_SEGMENT_ID nada é enviado ao Resend):
//   RESEND_API_KEY                  a mesma chave do envio de teste (apps/api/emails.go)
//   RESEND_NEWSLETTER_SEGMENT_ID    segmento "Newsletter do blog"
//   RESEND_MATERIAL_SEGMENT_ID      opcional: segmento de quem pediu material gratuito
//
// O envio ao Resend roda depois da resposta ao site e nunca derruba a inscrição: se falhar, fica no log e a pessoa
// segue na lista (a página Newsletter do admin exporta a lista, e "Sincronizar inscritos" leva de novo).

type newsletterContact struct {
	Email    string
	First    string
	Last     string
	Segments []string
}

// newsletterContactFor monta o contato a partir da inscrição; ok=false quando o Resend não está configurado.
func newsletterContactFor(in Subscriber) (newsletterContact, bool) {
	seg := strings.TrimSpace(os.Getenv("RESEND_NEWSLETTER_SEGMENT_ID"))
	if !resend.FromEnv().Configured() || seg == "" {
		return newsletterContact{}, false
	}
	c := newsletterContact{Email: in.Email, Segments: []string{seg}}
	c.First, c.Last = text.SplitName(in.Name)
	if mat := strings.TrimSpace(os.Getenv("RESEND_MATERIAL_SEGMENT_ID")); mat != "" && ParseSource(in.Source).IsMaterial() {
		c.Segments = append(c.Segments, mat)
	}
	return c, true
}

// resendDo é trocável nos testes: nenhum teste fala com o Resend de verdade.
var resendDo = func(method, path string, body any) (int, error) {
	status, _, err := resend.FromEnv().Do(context.Background(), method, path, body, nil)
	return status, err
}

// syncNewsletterContact cria o contato já nos segmentos. Se o e-mail já existe no Resend (409/422), só o coloca nos
// segmentos: não mexe no "unsubscribed", para não reinscrever quem já saiu da lista.
func syncNewsletterContact(c newsletterContact) error {
	segs := make([]map[string]string, 0, len(c.Segments))
	for _, s := range c.Segments {
		segs = append(segs, map[string]string{"id": s})
	}
	body := map[string]any{"email": c.Email, "segments": segs}
	if c.First != "" {
		body["first_name"] = c.First
	}
	if c.Last != "" {
		body["last_name"] = c.Last
	}
	status, err := resendDo(http.MethodPost, "/contacts", body)
	if err != nil {
		return err
	}
	switch {
	case status >= 200 && status < 300:
		return nil
	case status == http.StatusConflict || status == http.StatusUnprocessableEntity:
		for _, s := range c.Segments {
			st, err := resendDo(http.MethodPost, "/contacts/"+url.PathEscape(c.Email)+"/segments/"+url.PathEscape(s), nil)
			if err != nil {
				return err
			}
			if st >= 300 {
				return fmt.Errorf("o Resend recusou incluir o contato no segmento (%d)", st)
			}
		}
		return nil
	default:
		return fmt.Errorf("o Resend recusou o contato (%d)", status)
	}
}

var (
	resendWG          sync.WaitGroup
	resendRetryDelays = []time.Duration{0, 2 * time.Second, 8 * time.Second}
)

// Shutdown espera os envios de contato ao Resend em andamento terminarem até o prazo dado.
func Shutdown(timeout time.Duration) {
	done := make(chan struct{})
	go func() {
		resendWG.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(timeout):
		log.Printf("⚠️ newsletter → Resend: %v esgotado ao aguardar envios em andamento", timeout)
	}
}

func isRetryableResendErr(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	// Erros 4xx (exceto 429) são definitivos; rede, 429 e 5xx valem nova tentativa.
	return strings.Contains(msg, "(429)") || strings.Contains(msg, "(5") || !strings.Contains(msg, "recusou")
}

// Dispatch põe quem se inscreveu no segmento da newsletter no Resend, em segundo plano (roda depois da resposta ao
// site), com até 3 tentativas para falhas transitórias (rede/429/5xx) e drenagem no encerramento. O log não leva o e-mail.
func (mod *Module) Dispatch(in Subscriber) {
	if mod.deps.HubSpotOn() { // a newsletter mora no HubSpot: o contato vai pela fila do HubSpot (hubspot.go)
		return
	}
	c, ok := newsletterContactFor(in)
	if !ok {
		return
	}
	resendWG.Add(1)
	go func() {
		defer resendWG.Done()
		var lastErr error
		for _, d := range resendRetryDelays {
			if d > 0 {
				time.Sleep(d)
			}
			lastErr = syncNewsletterContact(c)
			if lastErr == nil || !isRetryableResendErr(lastErr) {
				break
			}
		}
		if lastErr != nil {
			log.Printf("⚠️ newsletter → Resend (%s): %v", in.Source, lastErr)
		}
	}()
}

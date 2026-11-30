package newsletter

import (
	"context"
	"fmt"
	"kalidash-logs/internal/platform/mail/resend"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
)

// Newsletter do blog no Resend. A inscrição continua virando lead no CRM (public_leads.go); depois de gravar, a
// pessoa também entra como contato no Resend, no segmento da newsletter, e é por lá que a equipe monta e envia as
// edições (Broadcasts), com o descadastro do próprio Resend. Quem pediu um material gratuito entra também no
// segmento de materiais, se ele estiver configurado.
//
// Variáveis (sem RESEND_API_KEY ou sem RESEND_NEWSLETTER_SEGMENT_ID nada é enviado ao Resend):
//   RESEND_API_KEY                  a mesma chave do envio de teste (emails.go)
//   RESEND_NEWSLETTER_SEGMENT_ID    segmento "Newsletter do blog"
//   RESEND_MATERIAL_SEGMENT_ID      opcional: segmento de quem pediu material gratuito
//
// O envio ao Resend roda depois da resposta ao site e nunca derruba a inscrição: se falhar, fica no log e o lead
// segue no CRM (a página Newsletter do admin exporta a lista para reimportar).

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
	if parts := strings.Fields(in.Name); len(parts) > 0 {
		c.First, c.Last = parts[0], strings.Join(parts[1:], " ")
	}
	if mat := strings.TrimSpace(os.Getenv("RESEND_MATERIAL_SEGMENT_ID")); mat != "" && strings.HasPrefix(in.Source, Source+"-material") {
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

// Dispatch põe quem se inscreveu no segmento da newsletter no Resend, em segundo plano (roda depois da resposta ao
// site). O log não leva o e-mail.
func (mod *Module) Dispatch(in Subscriber) {
	if mod.deps.HubSpotOn() { // a newsletter mora no HubSpot: o contato vai pela fila do HubSpot (hubspot.go)
		return
	}
	c, ok := newsletterContactFor(in)
	if !ok {
		return
	}
	go func() {
		if err := syncNewsletterContact(c); err != nil {
			log.Printf("⚠️ newsletter → Resend (%s): %v", in.Source, err)
		}
	}()
}

package hubspot

import (
	"encoding/json"
	"errors"
	"fmt"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/mail"
	"kalidash-logs/internal/platform/text"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Envio de e-mail pelo HubSpot a mando do Kalidash. Os fluxos prontos de Automações (internal/automations)
// escolhem como modelo um e-mail criado no HubSpot, gravado como "hs:<id>" no templateId. Na hora do envio, o
// worker da fila pede ao HubSpot que entregue esse e-mail ao destinatário (API de e-mail transacional), passando as
// variáveis do Kalidash como propriedades personalizadas: no editor do HubSpot elas aparecem como
// {{ custom.nome }}, {{ custom.primeiro_nome }}, {{ custom.oportunidade }}.
//
// Isso convive com os fluxos montados no próprio HubSpot (hubspot.go): lá o HubSpot decide quando enviar a partir
// das propriedades do contato; aqui quem decide é o Kalidash.
//
// O HubSpot exige o complemento de e-mail transacional e o escopo transactional-email no app privado. Listar os
// e-mails para escolher usa o escopo content.

const EmailPrefix = "hs:"

// EmailRef devolve o id do e-mail do HubSpot quando o templateId é "hs:<números>".
func EmailRef(templateID string) (string, bool) {
	if !strings.HasPrefix(templateID, EmailPrefix) {
		return "", false
	}
	id := strings.TrimPrefix(templateID, EmailPrefix)
	if _, err := strconv.ParseInt(id, 10, 64); err != nil || id == "" {
		return "", false
	}
	return id, true
}

// SendJob é trocável nos testes: nenhum teste fala com o HubSpot de verdade. Devolve o statusId do envio.
var SendJob = func(emailID, to string, vars map[string]string) (string, error) {
	if !Enabled() {
		return "", &mail.SendError{Msg: "HUBSPOT_TOKEN não configurado", Retryable: true}
	}
	id, _ := strconv.ParseInt(emailID, 10, 64)
	custom := map[string]string{}
	for k, v := range vars {
		if k != "email" && v != "" {
			custom[k] = v
		}
	}
	contact := map[string]string{}
	if first, last := text.SplitName(vars["nome"]); first != "" {
		contact["firstname"] = first
		if last != "" {
			contact["lastname"] = last
		}
	}
	body := map[string]any{"emailId": id, "message": map[string]any{"to": to}, "customProperties": custom}
	if len(contact) > 0 {
		body["contactProperties"] = contact
	}
	status, raw, err := hubspotDo(http.MethodPost, "/marketing/v3/transactional/single-email/send", body)
	if err != nil {
		// Sem resposta depois de o pedido sair (timeout): o e-mail pode ter sido entregue, e esse envio não tem chave
		// de idempotência. Tentar de novo sozinho mandaria duas vezes; fica FAILED para alguém conferir e reenviar.
		var te *transportError
		if errors.As(err, &te) && te.mayHaveArrived {
			return "", &mail.SendError{Msg: err.Error() + ": o e-mail pode ter saído. Confira no HubSpot antes de reenviar pela tela."}
		}
		return "", &mail.SendError{Msg: err.Error(), Retryable: true}
	}
	if status >= 300 {
		e := hubspotErr("enviar o e-mail pelo HubSpot", status, raw)
		if status == http.StatusForbidden {
			e.Msg += " O envio pelo Kalidash precisa do complemento de e-mail transacional do HubSpot e do escopo transactional-email."
		}
		return "", e
	}
	var out struct {
		StatusID string `json:"statusId"`
	}
	_ = json.Unmarshal(raw, &out)
	return out.StatusID, nil
}

// ---- GET /api/hubspot/emails: e-mails do HubSpot para escolher no fluxo ----

type hubspotEmailDTO struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Subject   string `json:"subject"`
	State     string `json:"state"`
	Type      string `json:"type"`
	Published bool   `json:"published"`
}

func handleHubspotEmails(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "método não suportado", http.StatusMethodNotAllowed)
		return
	}
	if !Enabled() {
		httpx.JSON(w, http.StatusConflict, map[string]string{"error": "HubSpot não conectado (falta HUBSPOT_TOKEN)."})
		return
	}
	q := url.Values{"limit": {"100"}, "sort": {"-updatedAt"}, "archived": {"false"}}
	status, raw, err := hubspotDo(http.MethodGet, "/marketing/v3/emails?"+q.Encode(), nil)
	if err != nil {
		httpx.JSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	if status >= 300 {
		e := hubspotErr("listar os e-mails do HubSpot", status, raw)
		if status == http.StatusForbidden {
			e.Msg += " Para listar os e-mails, o app privado precisa do escopo content. Você ainda pode digitar o id do e-mail."
		}
		httpx.JSON(w, http.StatusBadGateway, map[string]string{"error": e.Msg})
		return
	}
	var list struct {
		Results []struct {
			ID          string    `json:"id"`
			Name        string    `json:"name"`
			Subject     string    `json:"subject"`
			State       string    `json:"state"`
			Type        string    `json:"type"`
			Subcategory string    `json:"subcategory"`
			IsPublished bool      `json:"isPublished"`
			UpdatedAt   time.Time `json:"updatedAt"`
		} `json:"results"`
	}
	if err := json.Unmarshal(raw, &list); err != nil {
		httpx.JSON(w, http.StatusBadGateway, map[string]string{"error": fmt.Sprintf("resposta inesperada do HubSpot: %v", err)})
		return
	}
	out := make([]hubspotEmailDTO, 0, len(list.Results))
	for _, e := range list.Results {
		t := e.Subcategory
		if t == "" {
			t = e.Type
		}
		out = append(out, hubspotEmailDTO{ID: e.ID, Name: e.Name, Subject: e.Subject, State: e.State, Type: t, Published: e.IsPublished || e.State == "PUBLISHED"})
	}
	httpx.JSON(w, http.StatusOK, out)
}

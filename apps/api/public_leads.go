package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
	"unicode"

	"kalidash-logs/internal/materials"
	"kalidash-logs/internal/newsletter"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/ratelimit"
	"kalidash-logs/internal/siteforms"
)

// Captura pública de lead (formulário do diagnóstico da Home). É a única rota escrita por
// visitantes anônimos, então é deliberadamente estreita: só cria Contact + Opportunity (INBOUND) +
// Note, nunca lê nem altera nada, limita corpo, taxa por IP e origem, e tem honeypot.
// O contrato completo (tokens por fonte, pipelines, LeadSubmission) está em docs/inbound-leads.md
// e entra com a fase de login/segurança; este é o recorte que liga o formulário ao CRM hoje.

const (
	leadBodyLimit   = 16 << 10 // 16 KB (as respostas vão duas vezes: na mensagem e uma a uma)
	leadRatePerMin  = 5
	leadMaxFieldLen = 120
	leadMaxMessage  = 2000
)

var emailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

type leadInput struct {
	Name        string         `json:"name"`
	Email       string         `json:"email"`
	Phone       string         `json:"phone"`
	Challenge   string         `json:"challenge"`
	Source      string         `json:"source"`
	Website     string         `json:"website"` // honeypot: humano nunca preenche
	Attribution map[string]any `json:"attribution,omitempty"`
	// EventID: id do envio, gerado no navegador e repetido nas novas tentativas. É a chave de idempotência
	// (TrackingEvent) e o event_id que junta o Pixel e a API de Conversões da Meta (tracking.go).
	EventID string `json:"event_id,omitempty"`
	// UserAgent do navegador de quem enviou (cabeçalho, nunca o corpo). Fica no lead (customData.match) para as
	// conversões offline das etapas do CRM saírem com os mesmos dados de correspondência do envio.
	UserAgent string `json:"-"`
	// MaterialCode: no formulário de um material (origem "site-material-<slug>"), o código que veio no link
	// (?codigo=). Não abre nada sozinho: quando é do material, fica no lead (customData.materialCode e a tag
	// "Código <código>") para a equipe saber por qual vídeo ou post a pessoa chegou (materials.CanGrant).
	MaterialCode string `json:"materialCode,omitempty"`
	// materialTitle: título do material pedido (preenchido por CanGrant), para a mensagem do lead.
	materialTitle string
	// Answers: as respostas além de nome, e-mail e WhatsApp, uma a uma (o lead guarda em customData.formAnswers e
	// o CRM mostra em "Respostas do formulário"). Challenge leva o mesmo conteúdo em texto, para o caminho antigo.
	Answers []leadAnswer `json:"answers,omitempty"`
	// Visitor: o passe do visitante (site_visitor.go). Sem nome e e-mail no envio, a API usa os dados do passe.
	Visitor string `json:"visitor,omitempty"`
	// Reused: envio feito com o passe, sem a pessoa preencher de novo (não conta como conversão nova na mídia paga).
	Reused bool `json:"-"`
	// Signup é a leitura de Source (newsletter.ParseSource), feita uma vez em validateLead.
	Signup newsletter.Signup `json:"-"`
}

// leadAnswer é uma resposta do formulário: a pergunta como o CRM mostra e o que a pessoa respondeu.
type leadAnswer struct {
	Key   string `json:"key,omitempty"`
	Label string `json:"label"`
	Value string `json:"value"`
}

const leadMaxAnswers = 30

func cleanAnswers(in []leadAnswer) []leadAnswer {
	out := []leadAnswer{}
	for _, a := range in {
		a = leadAnswer{Key: clean(a.Key, 40), Label: clean(a.Label, 200), Value: clean(a.Value, leadMaxMessage)}
		if a.Label == "" || a.Value == "" || len(out) >= leadMaxAnswers {
			continue
		}
		out = append(out, a)
	}
	return out
}

// clean tira caracteres de controle e espaços das pontas e corta no limite (em runes).
func clean(s string, max int) string {
	s = strings.Map(func(r rune) rune {
		if r == '\n' || r == '\t' {
			return r
		}
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > max {
		s = string(r[:max])
	}
	return s
}

func digits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// Inscrição na newsletter (CTA do blog, jornada J3) ou pedido de material: origem "blog-newsletter…", lida só por
// newsletter.ParseSource. Pede só nome e e-mail, então o WhatsApp é opcional. Vai para a lista da newsletter, não
// para o funil de vendas (decisão do dono em 30/11; crm_newsletter.go), e não dispara a conversão Lead da mídia paga
// (Meta e GA4), que fica para quem pede diagnóstico ou contato. A inscrição tem conversão própria:
// CompleteRegistration na Meta e sign_up no GA4 (buildSignupConversion em tracking.go).

// leadMaxSource: a origem do material leva o slug do artigo ("blog-newsletter-material-<slug>"); com 60 o slug
// de guia longo era cortado e o material pedido se perdia. Só a coluna TrackingEvent.source (60) corta, lá.
const leadMaxSource = 200

// validateRequiredCustomAnswers confere se todas as perguntas customizadas obrigatórias e visíveis do formulário
// vieram preenchidas em Answers (no servidor, não só no navegador).
func validateRequiredCustomAnswers(fields []siteforms.Field, answers []leadAnswer) string {
	byKey := map[string]string{}
	byLabel := map[string]string{}
	for _, a := range answers {
		if v := strings.TrimSpace(a.Value); v != "" {
			if a.Key != "" {
				byKey[a.Key] = v
			}
			if a.Label != "" {
				byLabel[strings.ToLower(strings.TrimSpace(a.Label))] = v
			}
		}
	}
	for _, f := range fields {
		if !f.Custom || f.Hidden || !f.Required {
			continue
		}
		if byKey[f.Key] != "" || byLabel[strings.ToLower(strings.TrimSpace(f.Label))] != "" ||
			(f.Short != "" && byLabel[strings.ToLower(strings.TrimSpace(f.Short))] != "") {
			continue
		}
		if strings.TrimSpace(f.Error) != "" {
			return strings.TrimSpace(f.Error)
		}
		return "Preencha o campo obrigatório: " + f.Label + "."
	}
	return ""
}

func formIDForLead(in leadInput, isMaterial bool, materialFormID string) string {
	switch {
	case isMaterial:
		if materialFormID != "" {
			return materialFormID
		}
		return siteforms.BaseMaterial
	case in.Signup.Newsletter:
		return "newsletter"
	case in.Source == "site" || in.Source == "site-pagina-diagnostico":
		return "diagnostico"
	default:
		return ""
	}
}

// validateLead normaliza a entrada e devolve o 1º erro de validação (mensagem segura pro cliente).
func validateLead(in leadInput) (leadInput, string) {
	in.Name = clean(in.Name, leadMaxFieldLen)
	in.Email = strings.ToLower(clean(in.Email, leadMaxFieldLen))
	in.Phone = clean(in.Phone, 40)
	in.Challenge = clean(in.Challenge, leadMaxMessage)
	in.Source = clean(in.Source, leadMaxSource)
	in.MaterialCode = clean(in.MaterialCode, 80)
	in.Answers = cleanAnswers(in.Answers)
	in.Signup = newsletter.ParseSource(in.Source)
	switch {
	case len(strings.Fields(in.Name)) < 2:
		return in, "Informe nome e sobrenome."
	case !emailRe.MatchString(in.Email):
		return in, "Informe um email válido."
	case in.Phone == "" && in.Signup.Newsletter:
		// newsletter: sem WhatsApp vale
	case len(digits(in.Phone)) < 10 || len(digits(in.Phone)) > 15:
		return in, "Informe o WhatsApp com DDD."
	}
	if in.Source == "" {
		in.Source = "site"
	}
	return in, ""
}

// ---- limite de taxa (internal/platform/ratelimit) ----

// perMinute: a janela de 1 minuto das rotas públicas e de escrita (captura de lead, connect.js, upload, histórico).
// Cada chamada leva o próprio limite; a chave diz o que se conta ("upload:"+IP, "connect-tok:"+id...).
var perMinute = ratelimit.New(time.Minute)

func allowRate(ip string, now time.Time) bool { return allowRateLimit(ip, leadRatePerMin, now) }

// allowRateLimit: até limit usos por minuto para key.
func allowRateLimit(key string, limit int, now time.Time) bool {
	return perMinute.Allow(key, limit, now)
}

// clientIP: atrás do proxy do EasyPanel/Traefik o IP real vem em X-Forwarded-For.
func clientIP(r *http.Request) string { return httpx.ClientIP(r) }

// ---- origem permitida ----

// allowedOrigins: ALLOWED_ORIGINS (vírgula) + SITE_URL. Entradas com "*." casam subdomínios
// (ex.: https://*.vercel.app, para os ambientes de visualização). Sem nenhuma configurada
// (desenvolvimento) aceita qualquer origem.
func stripWWW(host string) string {
	return strings.TrimPrefix(strings.ToLower(host), "www.")
}

func originAllowed(origin string, list []string) bool {
	if len(list) == 0 {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	for _, a := range list {
		if a == origin {
			return true
		}
		if i := strings.Index(a, "*."); i > 0 {
			au, err := url.Parse(a[:i] + a[i+2:])
			if err == nil && au.Scheme == u.Scheme && strings.HasSuffix(u.Host, "."+au.Host) {
				return true
			}
			continue
		}
		if au, err := url.Parse(a); err == nil && au.Scheme == u.Scheme && stripWWW(au.Host) == stripWWW(u.Host) {
			return true
		}
	}
	return false
}

func configuredOrigins() []string {
	var out []string
	for _, raw := range []string{os.Getenv("ALLOWED_ORIGINS"), os.Getenv("SITE_URL")} {
		for _, p := range strings.Split(raw, ",") {
			if p = strings.TrimRight(strings.TrimSpace(p), "/"); p != "" {
				out = append(out, p)
			}
		}
	}
	return out
}

// writeJSON: atalho para httpx.JSON enquanto os módulos não saem do pacote main.
func writeJSON(w http.ResponseWriter, status int, body any) { httpx.JSON(w, status, body) }

func handlePublicLead(w http.ResponseWriter, r *http.Request) {
	origins := configuredOrigins()
	if origin := r.Header.Get("Origin"); origin != "" {
		if !originAllowed(origin, origins) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "origem não permitida"})
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método não permitido"})
		return
	}
	if !allowRate(clientIP(r), time.Now()) {
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "muitas tentativas, tente em instantes"})
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, leadBodyLimit)
	var in leadInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}
	// Honeypot: responde sucesso para o robô não tentar de novo, mas não grava nada. "ignored" avisa o site para não
	// disparar Pixel, GA4 nem Clarity: antes o navegador contava o robô como Lead (sem par na API de Conversões).
	if strings.TrimSpace(in.Website) != "" {
		log.Printf("ℹ️ honeypot ignorou envio em %s", clean(in.Source, leadMaxSource))
		writeJSON(w, http.StatusCreated, map[string]bool{"ok": true, "ignored": true})
		return
	}
	// Formulário de um material (origem "site-material-<slug>"): vira lead como o Diagnóstico e devolve o
	// comprovante que abre o material. Material fora do ar ou código errado: nada é gravado.
	materialSlug, isMaterial := materials.SlugFromSource(clean(in.Source, leadMaxSource))
	// Envio só com o passe do visitante (quem já deixou os dados em outro formulário): a API completa com os dados
	// guardados, se a regra do formulário do material deixar; senão o site mostra o formulário.
	if strings.TrimSpace(in.Visitor) != "" && strings.TrimSpace(in.Name) == "" && strings.TrimSpace(in.Email) == "" {
		ok := false
		if isMaterial {
			var err error
			if ok, err = reuseVisitor(&in, materialSlug); err != nil {
				log.Println("⚠️ passe do visitante:", err)
			}
		}
		if !ok {
			writeFormRequired(w)
			return
		}
	}
	in, msg := validateLead(in)
	if msg != "" {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": msg})
		return
	}
	var materialFormID string
	if isMaterial {
		info, err := siteMaterials().CanGrant(materialSlug, in.MaterialCode)
		if err != nil {
			var ge *materials.GrantError
			if errors.As(err, &ge) {
				writeJSON(w, ge.Status, map[string]string{"error": ge.Message})
				return
			}
			log.Println("❌ formulário de material:", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não foi possível registrar agora"})
			return
		}
		// Só o código que é do material vai para o lead; o resto (link editado) some sem atrapalhar.
		in.MaterialCode, in.materialTitle, materialFormID = info.Code, info.Title, info.FormID
	}
	if !in.Reused && db != nil {
		if fid := formIDForLead(in, isMaterial, materialFormID); fid != "" {
			if formDef, ok, err := siteFormsModule().Load(fid); err == nil && ok {
				if cmsg := validateRequiredCustomAnswers(formDef.Fields, in.Answers); cmsg != "" {
					writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": cmsg})
					return
				}
			}
		}
	}

	// Idempotência por event_id (tracking.go): o mesmo envio nunca grava 2 leads nem dispara 2 conversões.
	eventID := normalizeEventID(in.EventID)
	resp := map[string]any{"ok": true, "eventId": eventID, "serverSide": loadTrackingConfig().serverSide()}
	// Envio da equipe (site marcado com ?interno=1): o lead é gravado, para o teste valer, mas nenhuma conversão sai
	// pelo servidor. A Meta otimizaria campanha com ele e o GA4 não tem como filtrar o evento do servidor; o
	// navegador da equipe manda o generate_lead com traffic_type=internal, que o filtro do GA4 tira dos relatórios.
	internal := internalTraffic(in.Attribution)
	if internal {
		resp["serverSide"] = map[string]bool{"meta": false, "ga4": false}
	}
	grant := func() {
		if !isMaterial {
			return
		}
		token, err := siteMaterials().Grant(materialSlug, eventID)
		if err != nil {
			log.Println("⚠️ comprovante do material:", err)
			return
		}
		resp["access"] = token // abre o material no site (internal/materials, unlock com token)
	}
	if !acquireEvent(eventID) {
		resp["pending"] = true
		writeJSON(w, http.StatusAccepted, resp)
		return
	}
	defer releaseEvent(eventID)
	claim, err := tracking.Claim(eventID, conversionName(in), in.Source)
	if err != nil {
		// Sem a tabela de eventos o lead ainda entra (perder o lead é pior); só a idempotência fica de fora.
		log.Println("⚠️ TrackingEvent:", err)
		claim = claimNew
	}
	if claim == claimDone {
		grant() // mesma pessoa reenviando: o lead já está gravado, o material abre de novo
		resp["duplicate"] = true
		writeJSON(w, http.StatusOK, resp)
		return
	}

	ip := clientIP(r)
	ua := r.Header.Get("X-Client-User-Agent")
	if ua == "" {
		ua = r.Header.Get("User-Agent")
	}
	in.EventID, in.UserAgent = eventID, ua
	if in.Signup.Newsletter {
		// Inscrição e pedido de material: lista da newsletter, fora do funil de vendas (crm_newsletter.go).
		saved, err := saveSignup(in, ip)
		if err != nil {
			log.Println("❌ inscrição na newsletter:", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não foi possível registrar agora"})
			return
		}
		if saved.AccessToken != "" {
			resp["access"] = saved.AccessToken // comprovante que abre o material no site (internal/materials, acesso Cadastro)
		}
	} else if err := leadSaver(in, ip); err != nil {
		log.Println("❌ captura de lead:", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não foi possível registrar agora"})
		return
	}
	if err := tracking.MarkLeadSaved(eventID); err != nil {
		log.Println("⚠️ TrackingEvent:", err)
	}
	grant()
	if token := visitorPassFor(in); token != "" {
		resp["visitor"] = token
	}
	if in.Reused {
		resp["reused"] = true
	}
	switch {
	case in.Signup.Newsletter:
		dispatchNewsletter(in) // contato no Resend, segmento da newsletter (newsletter_resend.go)
		if !in.Reused && !internal {
			dispatchConversion(buildSignupConversion(in, eventID, ip, ua))
		}
	case !in.Reused && !internal && isMaterial: // formulário da página do material: inscrição, não Lead (17/12)
		dispatchConversion(buildMaterialConversion(in, eventID, ip, ua))
	case !in.Reused && !internal: // envio com o passe: a pessoa não converteu de novo, só abriu outro material
		dispatchConversion(buildConversion(in, eventID, ip, ua))
	}
	writeJSON(w, http.StatusCreated, resp)
}

// internalTraffic diz se o envio veio do navegador da equipe (attribution.traffic_type, posto pelo site).
func internalTraffic(attr map[string]any) bool {
	v, _ := attr["traffic_type"].(string)
	return v == "internal"
}

// leadSaver escolhe o destino do pedido de diagnóstico ou contato (trocável nos testes). Com CRM_API=1 grava um
// Lead v2 (decisão D6, docs/dominio.md v2.1); sem a flag segue o caminho antigo (Oportunidade INBOUND). Inscrição na
// newsletter não passa por aqui (saveSignup).
var leadSaver = func(in leadInput, ip string) error {
	if crmEnabled() {
		return saveV2Fn(in, ip)
	}
	return saveLegacyFn(in)
}

var (
	saveV2Fn     = saveLeadV2
	saveLegacyFn = saveLead
)

// publicLeadTarget: funil, etapa (tipo LEAD) e fonte do formulário da Home. PUBLIC_LEAD_PIPELINE_ID,
// PUBLIC_LEAD_STAGE_ID e PUBLIC_LEAD_SOURCE fixam o destino; sem eles usa a 1ª etapa do tipo LEAD do 1º funil
// ativo. A fonte padrão é "Site — <source do formulário>", ex.: "Site — site".
func publicLeadTarget(source string) (pipelineID, stageID, sourceName string, err error) {
	pipelineID, stageID = strings.TrimSpace(os.Getenv("PUBLIC_LEAD_PIPELINE_ID")), strings.TrimSpace(os.Getenv("PUBLIC_LEAD_STAGE_ID"))
	if pipelineID == "" || stageID == "" {
		err = db.QueryRow(`SELECT s.pipelineId, s.id FROM PipelineStage s JOIN Pipeline p ON p.id = s.pipelineId
			WHERE s.kind = 'LEAD' AND p.archivedAt IS NULL
			ORDER BY CASE WHEN JSON_EXTRACT(p.config, '$.isDefault') = true THEN 0 WHEN p.id = 'q4' THEN 1 ELSE 2 END, p.position, p.createdAt, s.position
			LIMIT 1`).Scan(&pipelineID, &stageID)
		if err != nil {
			return "", "", "", fmt.Errorf("nenhum funil com etapa do tipo Lead (ligue WORKFLOW_API ou defina PUBLIC_LEAD_PIPELINE_ID/PUBLIC_LEAD_STAGE_ID): %w", err)
		}
	}
	sourceName = strings.TrimSpace(os.Getenv("PUBLIC_LEAD_SOURCE"))
	if sourceName == "" {
		sourceName = "Site — " + source
	}
	return pipelineID, stageID, sourceName, nil
}

// saveLeadV2 cria (ou reaproveita, por e-mail) a pessoa e o Lead v2 na etapa de entrada, com fonte, tags e o
// que a pessoa escreveu na mensagem, mais a linha "create" no histórico. Mesma gravação do connect.js.
func saveLeadV2(in leadInput, ip string) error {
	pipelineID, stageID, sourceName, err := publicLeadTarget(in.Source)
	if err != nil {
		return err
	}
	message := "WhatsApp: " + in.Phone
	if in.Challenge != "" {
		message += "\n\nDesafio informado:\n" + in.Challenge
	}
	if in.Reused {
		message += "\n\nA pessoa não preencheu este formulário: abriu o material com os dados que já tinha deixado em outro formulário do site."
	}
	tags := []string{"Inbound", "Site"}
	custom := map[string]any{"via": "formulário do site", "formSource": in.Source}
	if slug, ok := materials.SlugFromSource(in.Source); ok {
		// Pedido de material: a equipe filtra por material (tag "Material") e por código (tag "Código <código>"),
		// como as abas por material do Lead Shark.
		custom["materialSlug"] = slug
		tags = append(tags, "Material")
		line := "Pediu o material"
		if in.materialTitle != "" {
			line += " \"" + in.materialTitle + "\""
		}
		if in.MaterialCode != "" {
			custom["materialCode"] = in.MaterialCode
			tags = append(tags, "Código "+in.MaterialCode)
			line += " pelo código " + in.MaterialCode
		}
		message += "\n\n" + line + "."
	}
	if len(in.Answers) > 0 {
		custom["formAnswers"] = in.Answers
	}
	if in.Reused {
		custom["formReused"] = true
	}
	if attr := cleanAttribution(in.Attribution, true); len(attr) > 0 {
		custom["attribution"] = attr
	}
	if m := matchData(ip, in.UserAgent, in.EventID); len(m) > 0 {
		custom["match"] = m
	}
	_, err = connectDB.IngestLead(inboundLead{
		Project: siteLeadProject(pipelineID, stageID, sourceName), // projeto fixo do site (public_site_project.go)
		Name:    in.Name, Email: in.Email, Phone: in.Phone, Message: message,
		Tags:   tags,
		Custom: custom,
		Reused: in.Reused,
		Actor:  "Site", ClientIP: ip,
	})
	return err
}

// attributionNote: a origem do lead (UTMs, ids de clique, página de entrada) em linhas "chave: valor", em ordem
// fixa, para o caminho antigo, que não tem campo próprio. Ids de cookie (_fbp, _fbc, ga_*) ficam de fora da nota.
func attributionNote(a map[string]any) string {
	order := []string{"utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid", "gbraid", "wbraid",
		"first_utm_source", "first_utm_medium", "first_utm_campaign", "first_utm_content", "first_utm_term", "first_click", "first_referrer",
		"landing_page", "first_seen_at", "referrer", "page_url", "device", "interest"}
	var b strings.Builder
	for _, k := range order {
		if s := clean(strOf(a[k]), 500); s != "" {
			b.WriteString(k + ": " + s + "\n")
		}
	}
	return strings.TrimSpace(b.String())
}

// saveLead cria (ou reaproveita, por e-mail) o contato, a oportunidade na coluna INBOUND e a nota
// com o que a pessoa escreveu. Tudo numa transação: ou entra completo, ou não entra.
func saveLead(in leadInput) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	now := time.Now()

	var contactID string
	err = tx.QueryRow(`SELECT id FROM Contact WHERE LOWER(email) = ? LIMIT 1`, in.Email).Scan(&contactID)
	if err != nil {
		contactID = wfID("c")
		if _, err := tx.Exec(`INSERT INTO Contact (id, name, email, phone) VALUES (?, ?, ?, ?)`, contactID, in.Name, in.Email, in.Phone); err != nil {
			return err
		}
	}

	oppID := wfID("opp")
	tags, _ := json.Marshal([]string{"Inbound", "Site"})
	title := "Diagnóstico — " + in.Name
	if _, err := tx.Exec(
		`INSERT INTO Opportunity (id, title, stage, priority, tags, contactId, createdAt, updatedAt) VALUES (?, ?, 'INBOUND', 'MEDIUM', ?, ?, ?, ?)`,
		oppID, title, tags, contactID, now, now,
	); err != nil {
		return err
	}

	note := fmt.Sprintf("Lead recebido pelo formulário (%s).\nWhatsApp: %s", in.Source, in.Phone)
	if in.Challenge != "" {
		note += "\n\nDesafio informado:\n" + in.Challenge
	}
	if attr := attributionNote(in.Attribution); attr != "" {
		note += "\n\nOrigem:\n" + attr
	}
	if _, err := tx.Exec(`INSERT INTO Note (id, content, type, opportunityId, createdAt) VALUES (?, ?, 'NOTE', ?, ?)`, wfID("note"), note, oppID, now); err != nil {
		return err
	}
	return tx.Commit()
}

// conversionName é o nome do evento que sai para a Meta (e fica em TrackingEvent.name, que a saúde do rastreio
// agrupa): inscrição e material (do banner do blog ou da página do material) são CompleteRegistration; o resto é
// Lead. Antes a idempotência gravava "Lead" para tudo e o painel de saúde contava inscrição como Lead.
func conversionName(in leadInput) string {
	if _, material := materials.SlugFromSource(in.Source); in.Signup.Newsletter || material {
		return "CompleteRegistration"
	}
	return "Lead"
}

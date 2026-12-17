package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"kalidash-logs/internal/newsletter"
	"kalidash-logs/internal/platform/mail/resend"
	"kalidash-logs/internal/platform/outbox"
	"kalidash-logs/internal/sitemetrics"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	_ "github.com/go-sql-driver/mysql"
	"github.com/joho/godotenv"
)

var db *sql.DB

// Opportunity representa o card principal no Kanban e Tabela
type Opportunity struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Value    *float64 `json:"value"`
	Stage    string   `json:"stage"` // correspondia ao column_id
	Priority string   `json:"priority"`
	Tags     []string `json:"tags"`

	// Dados Relacionais
	CompanyID   *string `json:"companyId,omitempty"`
	CompanyName *string `json:"companyName,omitempty"`
	CompanyLogo *string `json:"companyLogo,omitempty"`

	ContactID     *string `json:"contactId,omitempty"`
	ContactName   *string `json:"contactName,omitempty"`
	ContactAvatar *string `json:"contactAvatar,omitempty"`

	OwnerID     *string `json:"ownerId,omitempty"`
	OwnerName   *string `json:"ownerName,omitempty"`
	OwnerAvatar *string `json:"ownerAvatar,omitempty"`
	// Responsável na equipe (TeamMember), só com CRM_API=1; ownerId é o vínculo antigo com User.
	OwnerMemberID *string `json:"ownerMemberId,omitempty"`

	// Motivo de perda (WP4-2, D28): preenchido só enquanto a oportunidade está numa etapa Perdida.
	LostReason     *string `json:"lostReason,omitempty"`
	LostReasonNote *string `json:"lostReasonNote,omitempty"`

	// PDF da proposta (opportunity_proposal.go): vazio quando não há arquivo anexado.
	ProposalURL  *string    `json:"proposalUrl,omitempty"`
	ProposalName *string    `json:"proposalName,omitempty"`
	ProposalSize *int64     `json:"proposalSize,omitempty"`
	ProposalAt   *time.Time `json:"proposalAt,omitempty"`

	// De onde a pessoa veio, copiado do lead na qualificação (opportunity_origin.go): a fonte, INBOUND/OUTBOUND
	// e o customData do lead (respostas do formulário, UTMs, material pedido). Vazio em oportunidade avulsa e
	// nas que foram convertidas antes de 10/12/2026.
	SourceName *string         `json:"sourceName,omitempty"`
	Origin     *string         `json:"origin,omitempty"`
	CustomData json.RawMessage `json:"customData,omitempty"`

	WonAt     *time.Time `json:"wonAt"`
	CreatedAt time.Time  `json:"created_at"`
}

type Note struct {
	ID            string    `json:"id"`
	Content       string    `json:"content"`
	Type          string    `json:"type"`
	OpportunityID string    `json:"opportunityId"`
	AuthorName    *string   `json:"authorName,omitempty"`
	AuthorAvatar  *string   `json:"authorAvatar,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

func initDB() {
	err := godotenv.Load()
	if err != nil {
		log.Println("Aviso: arquivo .env não encontrado.")
	}

	dsn := os.Getenv("DSN")
	if dsn == "" {
		log.Fatal("❌ ERRO: A variável DSN não está configurada no .env!")
	}

	db, err = sql.Open("mysql", dsn)
	if err != nil {
		log.Fatal("❌ Erro ao instanciar conexão MySQL:", err)
	}
	// Pool explícito: evita reconexões TLS em rajadas paralelas (padrão do Go é MaxIdleConns=2) e EOFs em conexões velhas.
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(10)
	db.SetConnMaxLifetime(5 * time.Minute)
	db.SetConnMaxIdleTime(2 * time.Minute)

	if err := db.Ping(); err != nil {
		log.Fatal("❌ Erro ao conectar com o banco de dados:", err)
	}

	fmt.Println("✅ Banco de Dados conectado (MySQL) via DSN!")

	ensureOpportunitySchema()
	if workflowEnabled() {
		ensureWorkflowSchema()
	}
	if crmEnabled() {
		ensureCRMSchema()
	}
	if authEnabled() {
		ensureAuthSchema()
	}
	if emailAutomationsEnabled() {
		automationsModule().EnsureSchema(newsletter.Schema)
	}
	if hubspotEnabled() {
		hubspotModule().EnsureSchema()
	}
	if funnelAutomationsEnabled() {
		ensureFunnelAutomationSchema() // fila das automações de funil (funnel_automations.go)
		ensureWebhookSchema()          // webhooks de saída e de entrada (webhooks_out.go, webhooks_in.go)
		ensureNotificationSchema()     // notificações internas da equipe (notifications.go)
	}
	if connectEnabled() {
		ensureConnectSchema()
		ensureSiteProject() // o site como projeto conectado: fonte no funil e dedup da captura pública (public_site_project.go)
	}
	blogModule().EnsureSchema()      // Blog (internal/blog)
	materialsModule().EnsureSchema() // Materiais (internal/materials)
	siteFormsModule().EnsureSchema() // Formulários do site (internal/siteforms)
	ensureVisitorSchema()            // Passe do visitante (site_visitor.go)
	// Lista da newsletter (internal/newsletter): sempre, a inscrição do site grava nela. As inscrições que ainda estão
	// só no CRM (leads de antes de 30/11) são copiadas agora e de novo a cada leitura da lista.
	newsletterModule().EnsureSubscriberSchema()
	newsletterModule().EnsureCTASchema()
	newsletterModule().ImportLegacyOnBoot()
	ensureCampaignLinkSchema()      // tabela nova CampaignLink (links de divulgação, campaign_links.go)
	ensureCampaignLinkStatsSchema() // cliques por dia dos links (campaign_link_stats.go)
	ensureCreativeSchema()          // tabela nova Creative (criativos orgânicos, creatives.go)
	ensureOrganicPlaceSchema()      // lugares de divulgação cadastrados pela equipe (organic_places.go)
	ensureTrackingSchema()          // tabela nova TrackingEvent (idempotência da captura de lead); não altera nada existente
	ensureSiteSessionSchema()       // sessões do site: páginas, eventos, origem e funil de cada visita (site_sessions.go)
	ensureClaritySchema()           // fotos diárias do Microsoft Clarity (clarity.go)
	alignCollations() // tabelas da API na mesma collation das do Prisma (collation.go)
	if workflowEnabled() {
		if err := backfillOpportunityPipelines(); err != nil {
			log.Println("⚠️ Funis: backfill de Opportunity.pipelineId falhou (as contagens usam a etapa):", err)
		}
	}
	initStorage()
}

func enableCORS(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if authEnabled() {
			// com login: só as origens de ALLOWED_ORIGINS, com cookie (auth_middleware.go)
			setAuthCORS(w, r)
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next(w, r)
			return
		}

		origin := r.Header.Get("Origin")
		if origin != "" {
			w.Header().Add("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
		} else {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}
		w.Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		// sem isto o navegador não deixa o admin ler o total das listas (paginação do CRM)
		w.Header().Set("Access-Control-Expose-Headers", "X-Total-Count")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}
		next(w, r)
	}
}

func handleOpportunities(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		listOpportunities(w, r) // opportunity_links.go (JOIN com Company, Contact, User e a equipe)
	case http.MethodPost:
		createOpportunity(w, r) // Oportunidade avulsa
	case http.MethodPut:
		updateOpportunity(w, r) // título, valor, prioridade, tags e vínculos
	case http.MethodDelete:
		deleteOpportunity(w, r) // DELETE /api/leads?id=… (opportunity_proposal.go)
	default:
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
	}
}

func validPriority(p string) bool { return p == "LOW" || p == "MEDIUM" || p == "HIGH" }

var validNoteTypes = map[string]bool{
	"NOTE": true, "EMAIL": true, "CALL": true, "MEETING": true, "WHATSAPP": true, "SYSTEM": true,
}

func withSecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}

func handleMoveOpportunity(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	var payload struct {
		ID    string `json:"lead_id"` // mantido lead_id no payload pra compatibilidade rápida
		Stage string `json:"column_id"`
		Won   bool   `json:"won"` // o admin sabe que a etapa é do tipo Ganho; a API só vê o id
		// WP4-2 (D28): obrigatório ao entrar numa etapa Perdida; "Outro" exige a nota.
		LostReason     string `json:"lostReason"`
		LostReasonNote string `json:"lostReasonNote"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}

	if !canTouchOpportunity(w, r, payload.ID, true) { // opportunities:own (WP3b, D4)
		return
	}
	// A regra inteira (gate, motivo de perda, wonAt, conversão offline, e-mails, passos de funil) fica em
	// opportunity_move.go: é a mesma para o webhook de entrada e para as automações. O histórico, aqui, é a tela que grava.
	out, err := applyOpportunityMove(moveInput{ID: payload.ID, Stage: payload.Stage, Won: payload.Won, LostReason: payload.LostReason, LostReasonNote: payload.LostReasonNote})
	switch {
	case errors.Is(err, errOppNotFound):
		http.Error(w, "Oportunidade não encontrada", http.StatusNotFound)
		return
	case err != nil:
		writeLinkErr(w, err)
		return
	case len(out.Blockers) > 0:
		writeGate409(w, out.Blockers)
		return
	}

	w.WriteHeader(http.StatusOK)
	fmt.Fprintf(w, `{"status":"success"}`)
}

func handleNotes(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	}
	oppID := r.URL.Query().Get("opportunityId")
	var posted *Note // no POST o id também pode vir no corpo (é assim que a ficha do admin envia)
	if oppID == "" && r.Method == http.MethodPost {
		var n Note
		if err := json.NewDecoder(r.Body).Decode(&n); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		posted, oppID = &n, n.OpportunityID
	}
	if oppID == "" {
		http.Error(w, "opportunityId is required", http.StatusBadRequest)
		return
	}
	if !canTouchOpportunity(w, r, oppID, r.Method != http.MethodGet) { // opportunities:own (WP3b, D4)
		return
	}

	switch r.Method {
	case http.MethodGet:
		query := `
			SELECT n.id, n.content, n.type, n.opportunityId, n.createdAt,
			       u.name, u.avatarUrl
			FROM Note n
			LEFT JOIN User u ON n.authorId = u.id
			WHERE n.opportunityId = ?
			ORDER BY n.createdAt DESC
		`
		rows, err := db.Query(query, oppID)
		if err != nil {
			writeErr(w, err)
			return
		}
		defer rows.Close()

		var notes []Note
		for rows.Next() {
			var n Note
			var createdAt string
			if err := rows.Scan(&n.ID, &n.Content, &n.Type, &n.OpportunityID, &createdAt, &n.AuthorName, &n.AuthorAvatar); err != nil {
				writeErr(w, err)
				return
			}
			n.CreatedAt = parseDT(createdAt)
			notes = append(notes, n)
		}
		if notes == nil {
			notes = []Note{}
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(notes)

	case http.MethodPost:
		var n Note
		if posted != nil {
			n = *posted
		} else if err := json.NewDecoder(r.Body).Decode(&n); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		n.Content = strings.TrimSpace(n.Content)
		if n.Content == "" || len([]rune(n.Content)) > 10000 {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "a nota precisa ter entre 1 e 10.000 caracteres"})
			return
		}
		n.OpportunityID = oppID
		n.ID = wfID("note")
		n.CreatedAt = time.Now()
		n.Type = strings.ToUpper(strings.TrimSpace(n.Type))
		if n.Type == "" {
			n.Type = "NOTE"
		}
		if !validNoteTypes[n.Type] {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "tipo de nota inválido"})
			return
		}

		// Insert Note
		insertQuery := `INSERT INTO Note (id, content, type, opportunityId, createdAt) VALUES (?, ?, ?, ?, ?)`
		_, err := db.Exec(insertQuery, n.ID, n.Content, n.Type, n.OpportunityID, n.CreatedAt)
		if err != nil {
			writeErr(w, err)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		json.NewEncoder(w).Encode(n)
	default:
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
	}
}

func handleSendEmail(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		OpportunityID string `json:"opportunityId"`
		Subject       string `json:"subject"`
		Body          string `json:"body"`
	}

	r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
		return
	}

	if !canTouchOpportunity(w, r, req.OpportunityID, true) { // opportunities:own (WP3b, D4)
		return
	}
	// CanSend (chave E remetente): sem RESEND_FROM_EMAIL o e-mail ao contato sairia do remetente de teste do Resend,
	// que ele só entrega ao dono da conta. O remetente de teste fica só no "Enviar teste" (emails.go).
	if !resend.FromEnv().CanSend() {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "envio de e-mail não configurado: faltam RESEND_API_KEY e/ou RESEND_FROM_EMAIL na VPS"})
		return
	}

	// Buscar o email do contato vinculado a essa oportunidade
	var toEmail sql.NullString
	query := `
		SELECT c.email 
		FROM Opportunity o
		JOIN Contact c ON o.contactId = c.id
		WHERE o.id = ?
	`
	err := db.QueryRow(query, req.OpportunityID).Scan(&toEmail)
	if err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, "Oportunidade não encontrada ou não possui contato vinculado", http.StatusNotFound)
		} else {
			writeErr(w, err)
		}
		return
	}
	if !toEmail.Valid || toEmail.String == "" {
		http.Error(w, "O contato desta oportunidade não possui um email cadastrado", http.StatusBadRequest)
		return
	}

	if err := resendSend(toEmail.String, req.Subject, req.Body); err != nil {
		log.Printf("❌ envio de e-mail para oportunidade %s: %v", req.OpportunityID, err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "não foi possível enviar o e-mail agora"})
		return
	}

	// Sucesso! Grava a nota do tipo EMAIL na timeline
	noteID := wfID("note")
	content := fmt.Sprintf("Assunto: %s\n\n%s", req.Subject, req.Body)
	insertQuery := `INSERT INTO Note (id, content, type, opportunityId, createdAt) VALUES (?, ?, ?, ?, ?)`
	_, err = db.Exec(insertQuery, noteID, content, "EMAIL", req.OpportunityID, time.Now())

	w.WriteHeader(http.StatusOK)
	fmt.Fprintf(w, `{"status":"success", "message": "Email enviado e logado com sucesso!"}`)
}

func main() {
	initDB()

	mux := http.NewServeMux()
	mux.HandleFunc("/api/leads", enableCORS(handleOpportunities)) // mantendo a rota por compatibilidade
	mux.HandleFunc("/api/leads/move", enableCORS(handleMoveOpportunity))
	mux.HandleFunc("/api/leads/notes", enableCORS(handleNotes))
	mux.HandleFunc("/api/leads/proposal", enableCORS(handleOpportunityProposal)) // PDF da proposta (opportunity_proposal.go)
	mux.HandleFunc("/api/emails/send", enableCORS(handleSendEmail))
	mux.HandleFunc("/api/emails/test", enableCORS(handleTestEmail)) // só para o e-mail de quem está logado (emails.go)
	blogModule().Register(mux)                                      // Blog: artigos, categorias, textos do topo e upload (internal/blog)
	siteMaterialsMod = materialsModule()
	siteMaterialsMod.Register(mux)                        // Materiais: páginas de entrega no site (internal/materials)
	siteFormsModule().Register(mux)                       // Formulários do site: perguntas e textos (internal/siteforms)
	mux.HandleFunc("/api/public/leads", handlePublicLead) // pública: CORS e limites próprios (public_leads.go)
	sitemetrics.Register(mux, enableCORS)                 // relatórios do GA4 na Dashboard (internal/sitemetrics)
	registerAnalyticsRoutes(mux)                          // página Analytics do admin, só leitura (analytics.go)
	registerSiteSessionRoutes(mux)                        // sessões do site: coleta pública e leitura no Analytics (site_sessions.go)
	registerClarityRoutes(mux)                            // Microsoft Clarity: fotos diárias lidas no Analytics (clarity.go)
	startClaritySync()                                    // lê o Clarity uma vez por dia, se houver CLARITY_API_TOKEN
	newsletterModule().RegisterList(mux)                  // lista da newsletter, com ou sem as edições (internal/newsletter)
	newsletterModule().RegisterCTAs(mux)                  // textos e liga/desliga dos CTAs de inscrição do site (internal/newsletter)
	registerAnalyticsSpendRoutes(mux)                     // investimento em mídia da Meta e do Google Ads (analytics_spend.go)
	registerCampaignLinkRoutes(mux)                       // links de divulgação e links curtos /l/ (campaign_links.go)
	registerCreativeRoutes(mux)                           // criativos orgânicos do admin > Tráfego (creatives.go)
	registerOrganicPlaceRoutes(mux)                       // lugares de divulgação da equipe (organic_places.go)

	if workflowEnabled() {
		registerWorkflowRoutes(mux)
	}
	if crmEnabled() {
		registerCRMRoutes(mux)
	}

	if authEnabled() {
		registerAuthRoutes(mux)
		registerMCPRoutes(mux)      // agentes por MCP, só com login ligado (tokens de API com mcp:use; mcp.go)
		registerMCPOAuthRoutes(mux) // e por OAuth, de qualquer provedor (mcp_oauth.go)
	} else {
		// Com AUTH_API=0 o admin ainda consulta GET /auth/me (credentials: 'include') para confirmar que o login está
		// desligado: responder 404 com CORS evita que o navegador bloqueie a resposta como erro de rede ("Sem conexão").
		mux.HandleFunc("/auth/me", enableCORS(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusNotFound)
		}))
	}
	if connectEnabled() {
		registerConnectRoutes(mux)
	}
	startFunnelAutomations(mux) // passos de funil no servidor, webhooks de saída e de entrada (funnel_automations.go)
	startLeadSLA()              // WP4-4 (D31): avisa primeiro contato fora do prazo do funil (lead_sla.go)
	if emailAutomationsEnabled() {
		automationsModule().Register(mux) // modelos, fluxos prontos e fila de e-mail (internal/automations)
		newsletterModule().Register(mux)  // edições e envio da newsletter (internal/newsletter)
		automationsModule().StartWorker()
	}
	if hubspotEnabled() {
		hubspotModule().Register(mux) // contatos e eventos no HubSpot, que dispara os e-mails (internal/hubspot)
		hubspotModule().StartWorker()
	} else {
		hubspotModule().RegisterStatus(mux) // responde {configured:false}
	}
	mux.HandleFunc("/api/healthz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		if err := db.PingContext(ctx); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	var handler http.Handler = mux
	if authEnabled() {
		handler = withAuth(mux) // protege /api/* e restringe o CORS (auth_middleware.go)
	}
	handler = withSecurityHeaders(handler)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if port[0] == ':' {
		port = port[1:]
	}
	fmt.Printf("🚀 API do Kalidash (Go + MySQL) rodando em http://localhost:%s\n", port)

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      120 * time.Second, // acima dos contextos de 90s de Ads/Instagram
		IdleTimeout:       120 * time.Second,
	}
	sigCtx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	// drained segura o main até a drenagem terminar: srv.Shutdown faz ListenAndServe retornar na hora,
	// e sem esta espera o processo morreria no meio dos workers (o "gracioso" viraria só cosmético).
	drained := make(chan struct{})
	go func() {
		defer close(drained)
		<-sigCtx.Done()
		log.Println("🛑 Sinal de encerramento recebido; drenando requisições e workers…")
		shutCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutCtx)
		outbox.Shutdown(10 * time.Second)
		shutdownTracking(8 * time.Second)
		newsletter.Shutdown(8 * time.Second)
		_ = db.Close()
	}()
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("Erro ao iniciar API: %v", err)
	}
	<-drained
}

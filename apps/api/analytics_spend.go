package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"kalidash-logs/internal/platform/meta"
	"kalidash-logs/internal/platform/period"
	"kalidash-logs/internal/platform/remote"
	"kalidash-logs/internal/platform/ttlcache"
)

// Investimento em mídia para a página Analytics. Lido na hora das plataformas, com cache de 15 minutos em memória
// (internal/platform/ttlcache); nada é gravado no banco. A Meta é lida pelo cliente único (internal/platform/meta).
//
//   GET /api/analytics/spend?from=2026-09-01&to=2026-11-30   gasto por campanha no período (leads:read)
//
// Meta: Marketing API, insights da conta de anúncios por campanha. Google: Google Ads API (GAQL em
// googleAds:searchStream) com OAuth por refresh token. Cada plataforma só entra com as próprias variáveis; uma que
// falha não derruba a outra (o erro volta em `errors`). O admin casa campanha com `utm_campaign` pelo nome normalizado.

type spendCampaign struct {
	Platform    string `json:"platform"` // meta | google
	ID          string `json:"id"`
	Name        string `json:"name"`
	SpendCents  int64  `json:"spendCents"`
	Impressions int64  `json:"impressions"`
	Clicks      int64  `json:"clicks"`
}

type spendReport struct {
	From       string            `json:"from"`
	To         string            `json:"to"`
	Configured map[string]bool   `json:"configured"`
	Currency   map[string]string `json:"currency,omitempty"`
	Campaigns  []spendCampaign   `json:"campaigns"`
	Errors     map[string]string `json:"errors"`
	// Warnings: leu, mas há algo a saber (contas em moedas diferentes somadas no total). Não é falha de leitura.
	Warnings  map[string]string `json:"warnings,omitempty"`
	FetchedAt time.Time         `json:"fetchedAt"`
}

type spendConfig struct {
	MetaToken, MetaAccount, MetaVersion                               string
	GAdsDevToken, GAdsClientID, GAdsSecret, GAdsRefresh, GAdsCustomer string
	GAdsLoginCustomer, GAdsVersion                                    string
}

func envStr(k string) string { return strings.TrimSpace(os.Getenv(k)) }

func loadSpendConfig() spendConfig {
	version, _ := meta.VersionFromEnv()
	c := spendConfig{
		MetaToken:         envStr("META_ADS_ACCESS_TOKEN"),
		MetaAccount:       strings.TrimPrefix(envStr("META_AD_ACCOUNT_ID"), "act_"),
		MetaVersion:       version,
		GAdsDevToken:      envStr("GOOGLE_ADS_DEVELOPER_TOKEN"),
		GAdsClientID:      envStr("GOOGLE_ADS_CLIENT_ID"),
		GAdsSecret:        envStr("GOOGLE_ADS_CLIENT_SECRET"),
		GAdsRefresh:       envStr("GOOGLE_ADS_REFRESH_TOKEN"),
		GAdsCustomer:      digits(envStr("GOOGLE_ADS_CUSTOMER_ID")),
		GAdsLoginCustomer: digits(envStr("GOOGLE_ADS_LOGIN_CUSTOMER_ID")),
		GAdsVersion:       envStr("GOOGLE_ADS_API_VERSION"),
	}
	if c.GAdsVersion == "" {
		c.GAdsVersion = "v26" // o Google aposenta as antigas (a v19 já não responde)
	}
	return c
}

// metaOn: com o token a API lê as contas de anúncio que ele alcança (meta_ad_accounts.go); META_AD_ACCOUNT_ID é opcional.
func (c spendConfig) metaOn() bool { return c.MetaToken != "" }
func (c spendConfig) googleOn() bool {
	return c.GAdsDevToken != "" && c.GAdsClientID != "" && c.GAdsSecret != "" && c.GAdsRefresh != "" && c.GAdsCustomer != ""
}

// spendHTTP é o cliente HTTP das leituras de plataforma (Meta, Google Ads).
var spendHTTP = &http.Client{Timeout: 20 * time.Second}

// Endereços das plataformas (trocáveis nos testes). O token OAuth usa googleTokenURL, de auth_google.go.
var (
	metaGraphBase = "https://graph.facebook.com"
	googleAdsBase = "https://googleads.googleapis.com"
)

// metaMaxPages limita a paginação dos insights (500 campanhas por página). Trocável nos testes.
var metaMaxPages = 100

// metaClient é o cliente da Graph com o token dado (anúncios, Instagram) e os endereços trocáveis nos testes.
func metaClient(token, version string) *meta.Client {
	return &meta.Client{Base: metaGraphBase, Version: version, Token: token, HTTP: spendHTTP, MaxPages: metaMaxPages}
}

// Busca por plataforma. Trocáveis nos testes.
var (
	fetchMetaSpend   = metaSpend
	fetchGoogleSpend = googleSpend
)

// ---- cache ----

// spendTTL: quanto uma leitura de plataforma vale (investimento, anúncios, Instagram). Erro vale platformErrTTL, para
// não martelar a plataforma.
const (
	spendTTL       = 15 * time.Minute
	platformErrTTL = time.Minute
)

var platformTTL = ttlcache.Opts{TTL: spendTTL, ErrTTL: platformErrTTL}

type spendResult struct {
	campaigns []spendCampaign
	currency  string
}

type spendEntry struct {
	campaigns []spendCampaign
	currency  string
	err       string
	warn      string
}

var spendCache = ttlcache.New[spendResult](200)

func cachedSpend(platform, from, to string, fetch func() ([]spendCampaign, string, error)) spendEntry {
	res, err := spendCache.Get(platform+"|"+from+"|"+to, platformTTL, func() (spendResult, error) {
		camps, cur, err := fetch()
		if err != nil {
			log.Printf("❌ analytics (investimento %s): %v", platform, err)
		}
		return spendResult{camps, cur}, err
	})
	e := spendEntry{campaigns: res.campaigns, currency: res.currency}
	if err != nil {
		e.err = err.Error()
	}
	return e
}

// ---- rota ----

func registerAnalyticsSpendRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/analytics/spend", enableCORS(handleSpend))
	mux.HandleFunc("/api/analytics/ads", enableCORS(handleAnalyticsAds)) // leitura por anúncio (analytics_ads.go)
	registerInstagramRoutes(mux)                                         // Instagram orgânico (analytics_instagram.go)
	logSpendConfig()
}

// logSpendConfig diz na subida quais integrações de mídia e rastreio estão ligadas e, das incompletas, só os NOMES
// das variáveis que faltam (nunca os valores). Antes cobria só Meta Ads e Google Ads.
func logSpendConfig() {
	groups := []struct {
		name string
		keys []string
	}{
		{"Meta Ads (investimento e Tráfego > Pago, todas as contas do token)", []string{"META_ADS_ACCESS_TOKEN"}},
		{"Google Ads", []string{"GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN", "GOOGLE_ADS_CUSTOMER_ID"}},
		{"API de Conversões da Meta", []string{"META_PIXEL_ID", "META_CAPI_ACCESS_TOKEN"}},
		{"GA4 Measurement Protocol", []string{"GA4_MEASUREMENT_ID", "GA4_API_SECRET"}},
		{"GA4 Data API (Dashboard)", []string{"GA4_PROPERTY_ID", "GA4_SERVICE_ACCOUNT"}},
	}
	if _, legacy := meta.VersionFromEnv(); legacy {
		log.Printf("⚠️ META_ADS_GRAPH_VERSION é o nome antigo: renomeie para META_GRAPH_VERSION (vale para anúncios, Instagram e API de Conversões)")
	}
	switch {
	case envStr("META_INSTAGRAM_ACCESS_TOKEN") != "":
		log.Printf("✅ Instagram: token próprio (META_INSTAGRAM_ACCESS_TOKEN)")
	case envStr("META_ADS_ACCESS_TOKEN") != "":
		log.Printf("Instagram: usando o token dos anúncios (META_ADS_ACCESS_TOKEN); trocar esse token muda o Instagram também")
	}
	for _, g := range groups {
		var missing []string
		for _, k := range g.keys {
			if envStr(k) == "" {
				missing = append(missing, k)
			}
		}
		switch {
		case len(missing) == 0:
			log.Printf("✅ Integração: %s ligada", g.name)
		case len(missing) < len(g.keys):
			log.Printf("⚠️ Integração: %s incompleta, faltam %s", g.name, strings.Join(missing, ", "))
		default:
			log.Printf("Integração: %s desligada (nenhuma das variáveis no ambiente)", g.name)
		}
	}
}

const dateLayout = period.Layout

// metaInsightsMonths: a Meta guarda insights por 37 meses; mais que isso a chamada falha.
const metaInsightsMonths = 37

func handleSpend(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	now := time.Now()
	from, to, err := period.Parse(r.URL.Query(), now, period.Opts{DefaultDays: defaultStatDays})
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if oldest := period.Day(now).AddDate(0, -metaInsightsMonths, 1); from.Before(oldest) {
		from = oldest
	}
	f, t := from.Format(dateLayout), to.AddDate(0, 0, -1).Format(dateLayout)
	cfg := loadSpendConfig()
	rep := spendReport{From: f, To: t, Configured: map[string]bool{"meta": cfg.metaOn(), "google": cfg.googleOn()}, Currency: map[string]string{}, Campaigns: []spendCampaign{}, Errors: map[string]string{}, Warnings: map[string]string{}, FetchedAt: time.Now()}

	type result struct {
		platform string
		e        spendEntry
	}
	// Contexto próprio: o resultado vai para o cache, então um pedido cancelado (aba fechada, troca de período) não
	// pode virar erro guardado para os próximos.
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	var wg sync.WaitGroup
	out := make(chan result, 2)
	if cfg.metaOn() {
		wg.Add(1)
		go func() {
			defer wg.Done()
			out <- result{"meta", metaSpendAll(ctx, cfg, f, t)}
		}()
	}
	if cfg.googleOn() {
		wg.Add(1)
		go func() {
			defer wg.Done()
			out <- result{"google", cachedSpend("google:"+cfg.GAdsCustomer, f, t, func() ([]spendCampaign, string, error) { return fetchGoogleSpend(ctx, cfg, f, t) })}
		}()
	}
	wg.Wait()
	close(out)
	for res := range out {
		if res.e.err != "" {
			rep.Errors[res.platform] = res.e.err
		}
		if res.e.warn != "" {
			rep.Warnings[res.platform] = res.e.warn
		}
		if res.e.currency != "" {
			rep.Currency[res.platform] = res.e.currency
		}
		rep.Campaigns = append(rep.Campaigns, res.e.campaigns...)
	}
	writeJSON(w, http.StatusOK, rep)
}

// ---- Meta (Marketing API) ----

// metaSpendAll: o investimento de todas as contas de anúncio do token, cada conta no próprio cache. Uma conta que
// falha entra no erro da Meta com o nome dela, e as outras continuam somando. Moedas diferentes viram aviso.
func metaSpendAll(ctx context.Context, cfg spendConfig, f, t string) spendEntry {
	accounts, err := cachedAdAccounts(cfg, false)
	if len(accounts) == 0 {
		e := spendEntry{err: "o token da Meta não alcança nenhuma conta de anúncio"}
		if err != nil {
			e.err = err.Error()
		}
		return e
	}
	entries := parallelMap(accounts, metaAccountConc, func(a adAccount) spendEntry {
		c := cfg.withAccount(a.ID)
		return cachedSpend("meta:"+a.ID, f, t, func() ([]spendCampaign, string, error) { return fetchMetaSpend(ctx, c, f, t) })
	})
	all := spendEntry{}
	var failed []string
	read := make([]adAccount, 0, len(accounts)) // cópia: a lista é a do cache, compartilhada
	for i, e := range entries {
		all.campaigns = append(all.campaigns, e.campaigns...)
		if all.currency == "" {
			all.currency = e.currency
		}
		if e.err != "" {
			failed = append(failed, accounts[i].Name+": "+e.err)
			continue
		}
		a := accounts[i]
		if a.Currency == "" {
			a.Currency = e.currency
		}
		read = append(read, a)
	}
	all.err = strings.Join(failed, " · ")
	all.warn = currencyNote(read)
	return all
}

func metaSpend(ctx context.Context, c spendConfig, from, to string) ([]spendCampaign, string, error) {
	tr, _ := json.Marshal(map[string]string{"since": from, "until": to})
	q := url.Values{
		"level":      {"campaign"},
		"fields":     {"campaign_id,campaign_name,spend,impressions,clicks,account_currency"},
		"time_range": {string(tr)},
		"limit":      {"500"},
	}
	var out []spendCampaign
	currency := ""
	err := metaClient(c.MetaToken, c.MetaVersion).Pages(ctx, "act_"+url.PathEscape(c.MetaAccount)+"/insights", q, func(raw json.RawMessage) error {
		var d struct {
			CampaignID   string `json:"campaign_id"`
			CampaignName string `json:"campaign_name"`
			Spend        string `json:"spend"`
			Impressions  string `json:"impressions"`
			Clicks       string `json:"clicks"`
			Currency     string `json:"account_currency"`
		}
		if json.Unmarshal(raw, &d) != nil {
			return fmt.Errorf("Meta: resposta inesperada")
		}
		out = append(out, spendCampaign{Platform: "meta", ID: d.CampaignID, Name: d.CampaignName, SpendCents: toCentsStr(d.Spend), Impressions: atoi64(d.Impressions), Clicks: atoi64(d.Clicks)})
		if currency == "" {
			currency = d.Currency
		}
		return nil
	})
	if err != nil {
		return nil, "", err
	}
	return out, currency, nil
}

// ---- Google Ads API ----

func googleAccessToken(ctx context.Context, c spendConfig) (string, error) {
	form := url.Values{"client_id": {c.GAdsClientID}, "client_secret": {c.GAdsSecret}, "refresh_token": {c.GAdsRefresh}, "grant_type": {"refresh_token"}}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, googleTokenURL, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	var tok struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
		Description string `json:"error_description"`
	}
	if err := doJSON(req, &tok); err != nil {
		return "", err
	}
	if tok.AccessToken == "" {
		return "", fmt.Errorf("token OAuth recusado: %s %s", tok.Error, tok.Description)
	}
	return tok.AccessToken, nil
}

func googleSpend(ctx context.Context, c spendConfig, from, to string) ([]spendCampaign, string, error) {
	access, err := googleAccessToken(ctx, c)
	if err != nil {
		return nil, "", fmt.Errorf("Google Ads: %w", err)
	}
	query := fmt.Sprintf("SELECT customer.currency_code, campaign.id, campaign.name, metrics.cost_micros, metrics.impressions, metrics.clicks FROM campaign WHERE segments.date BETWEEN '%s' AND '%s' AND metrics.impressions > 0", from, to)
	payload, _ := json.Marshal(map[string]string{"query": query})
	endpoint := fmt.Sprintf("%s/%s/customers/%s/googleAds:searchStream", googleAdsBase, c.GAdsVersion, c.GAdsCustomer)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	req.Header.Set("Authorization", "Bearer "+access)
	req.Header.Set("developer-token", c.GAdsDevToken)
	req.Header.Set("Content-Type", "application/json")
	if c.GAdsLoginCustomer != "" {
		req.Header.Set("login-customer-id", c.GAdsLoginCustomer)
	}
	// searchStream devolve uma lista de lotes; os números int64 vêm como texto.
	var batches []struct {
		Results []struct {
			Customer struct {
				CurrencyCode string `json:"currencyCode"`
			} `json:"customer"`
			Campaign struct {
				ID   string `json:"id"`
				Name string `json:"name"`
			} `json:"campaign"`
			Metrics struct {
				CostMicros  string `json:"costMicros"`
				Impressions string `json:"impressions"`
				Clicks      string `json:"clicks"`
			} `json:"metrics"`
		} `json:"results"`
	}
	if err := doJSON(req, &batches); err != nil {
		return nil, "", fmt.Errorf("Google Ads: %w", err)
	}
	var out []spendCampaign
	currency := ""
	for _, b := range batches {
		for _, r := range b.Results {
			out = append(out, spendCampaign{Platform: "google", ID: r.Campaign.ID, Name: r.Campaign.Name, SpendCents: int64(math.Round(float64(atoi64(r.Metrics.CostMicros)) / 10_000)), Impressions: atoi64(r.Metrics.Impressions), Clicks: atoi64(r.Metrics.Clicks)})
			if currency == "" {
				currency = r.Customer.CurrencyCode
			}
		}
	}
	return out, currency, nil
}

// ---- utilitários ----

// doJSON chama uma plataforma pelo cliente spendHTTP (internal/platform/remote: JSON mesmo com status de erro, sem
// credencial na mensagem). Usado pelo Google Ads; a Meta vai pelo internal/platform/meta.
func doJSON(req *http.Request, out any) error { return remote.DoJSON(spendHTTP, req, out) }

func atoi64(s string) int64 {
	n, _ := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
	return n
}

// toCentsStr: "123.45" (gasto da Meta, na moeda da conta) vira 12345.
func toCentsStr(s string) int64 {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil {
		return 0
	}
	return int64(math.Round(f * 100))
}

package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"kalidash-logs/internal/platform/period"
	"kalidash-logs/internal/platform/ttlcache"
)

// Leitura por anúncio da Meta para o admin > Tráfego > Pago. SOMENTE LEITURA (só GET): uma linha por anúncio e por
// dia com entrega, mais a estrutura e o criativo de cada anúncio. Nada é gravado no banco; cache em memória. Usa as
// mesmas variáveis do investimento (META_ADS_ACCESS_TOKEN, META_AD_ACCOUNT_ID), com ads_read.

type adRow struct {
	Date           string `json:"date"`
	AccountID      string `json:"accountId"`
	AccountName    string `json:"accountName"`
	CampaignID     string `json:"campaignId"`
	CampaignName   string `json:"campaignName"`
	CampaignStatus string `json:"campaignStatus"`
	CampaignBudget int64  `json:"campaignBudget,omitempty"` // centavos por dia
	AdsetID        string `json:"adsetId"`
	AdsetName      string `json:"adsetName"`
	AdsetStatus    string `json:"adsetStatus"`
	AdsetBudget    int64  `json:"adsetBudget,omitempty"`
	AdID           string `json:"adId"`
	AdName         string `json:"adName"`
	AdStatus       string `json:"adStatus"`
	// AdIssue: o anúncio não está só pausado (reprovado, em análise, com problema); vazio nos outros casos. O status
	// continua ACTIVE/PAUSED para os filtros; isto diz à equipe que precisa agir.
	AdIssue      string `json:"adIssue,omitempty"`
	CreativeID   string `json:"creativeId"`
	AssetKey     string `json:"assetKey,omitempty"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
	Format       string `json:"format"`
	Spend        int64  `json:"spend"` // centavos
	Impressions  int64  `json:"impressions"`
	Clicks       int64  `json:"clicks"` // cliques no link
	PageViews    int64  `json:"pageViews"`
	Views3s      int64  `json:"views3s"`
}

type adsReport struct {
	From       string    `json:"from"`
	To         string    `json:"to"`
	Configured bool      `json:"configured"`
	Currency   string    `json:"currency,omitempty"`
	Rows       []adRow   `json:"rows"`
	Warning    string    `json:"warning,omitempty"` // leu os números, mas faltou parte (estrutura dos anúncios)
	Error      string    `json:"error,omitempty"`
	FetchedAt  time.Time `json:"fetchedAt"`
}

// metaAdsMaxDays: uma linha por anúncio e por dia cresce rápido; períodos maiores não cabem numa resposta.
const metaAdsMaxDays = 92

// metaAdsBatch: anúncios por chamada ao buscar a estrutura.
const metaAdsBatch = 50

var adsCache = ttlcache.New[adsReport](50)

type metaAction struct {
	Type  string `json:"action_type"`
	Value string `json:"value"`
}

func actionValue(list []metaAction, kind string) int64 {
	for _, a := range list {
		if a.Type == kind {
			return atoi64(a.Value)
		}
	}
	return 0
}

type metaParent struct {
	Status string `json:"effective_status"`
	Budget string `json:"daily_budget"`
}

type metaAd struct {
	ID       string     `json:"id"`
	Status   string     `json:"effective_status"`
	Campaign metaParent `json:"campaign"`
	Adset    metaParent `json:"adset"`
	Creative struct {
		ID         string `json:"id"`
		ImageHash  string `json:"image_hash"`
		VideoID    string `json:"video_id"`
		IGMediaID  string `json:"effective_instagram_media_id"`
		StoryID    string `json:"effective_object_story_id"`
		Thumbnail  string `json:"thumbnail_url"`
		ObjectType string `json:"object_type"`
	} `json:"creative"`
}

// assetKey: o que identifica a peça independentemente do anúncio (arquivo antes de publicação).
func (a metaAd) assetKey() string {
	cr := a.Creative
	switch {
	case cr.VideoID != "":
		return "video:" + cr.VideoID
	case cr.ImageHash != "":
		return "image:" + cr.ImageHash
	case cr.IGMediaID != "":
		return "ig:" + cr.IGMediaID
	case cr.StoryID != "":
		return "post:" + cr.StoryID
	}
	return ""
}

func activeOrPaused(status string) string {
	if status == "ACTIVE" {
		return "ACTIVE"
	}
	return "PAUSED"
}

// adIssue traduz o effective_status da Meta que pede ação (antes tudo virava "pausado").
func adIssue(status string) string {
	switch status {
	case "DISAPPROVED":
		return "Reprovado pela Meta"
	case "WITH_ISSUES":
		return "Com problema na Meta"
	case "PENDING_REVIEW", "IN_PROCESS":
		return "Em análise na Meta"
	case "PENDING_BILLING_INFO":
		return "Falta forma de pagamento"
	}
	return ""
}

// adsRead: o que a leitura por anúncio devolve. Warning: os números vieram, mas a estrutura (status, orçamento,
// criativo) falhou; as linhas ficam como as de anúncio apagado.
type adsRead struct {
	Rows     []adRow
	Currency string
	Warning  string
}

func metaAdRows(ctx context.Context, c spendConfig, from, to string) (adsRead, error) {
	client := metaClient(c.MetaToken, c.MetaVersion)
	base := "act_" + url.PathEscape(c.MetaAccount)
	tr, _ := json.Marshal(map[string]string{"since": from, "until": to})
	q := url.Values{
		"level":          {"ad"},
		"time_increment": {"1"},
		"time_range":     {string(tr)},
		"fields":         {"account_id,account_name,account_currency,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,inline_link_clicks,actions"},
		"limit":          {"500"},
	}
	rows := []adRow{}
	currency := ""
	err := client.Pages(ctx, base+"/insights", q, func(raw json.RawMessage) error {
		var d struct {
			Date         string       `json:"date_start"`
			AccountID    string       `json:"account_id"`
			AccountName  string       `json:"account_name"`
			Currency     string       `json:"account_currency"`
			CampaignID   string       `json:"campaign_id"`
			CampaignName string       `json:"campaign_name"`
			AdsetID      string       `json:"adset_id"`
			AdsetName    string       `json:"adset_name"`
			AdID         string       `json:"ad_id"`
			AdName       string       `json:"ad_name"`
			Spend        string       `json:"spend"`
			Impressions  string       `json:"impressions"`
			LinkClicks   string       `json:"inline_link_clicks"`
			Actions      []metaAction `json:"actions"`
		}
		if err := json.Unmarshal(raw, &d); err != nil {
			return errors.New("Meta: resposta inesperada")
		}
		if currency == "" {
			currency = d.Currency
		}
		rows = append(rows, adRow{
			Date: d.Date, AccountID: d.AccountID, AccountName: d.AccountName, CampaignID: d.CampaignID, CampaignName: d.CampaignName,
			AdsetID: d.AdsetID, AdsetName: d.AdsetName, AdID: d.AdID, AdName: d.AdName,
			CampaignStatus: "PAUSED", AdsetStatus: "PAUSED", AdStatus: "PAUSED", Format: "image",
			Spend: toCentsStr(d.Spend), Impressions: atoi64(d.Impressions), Clicks: atoi64(d.LinkClicks),
			PageViews: actionValue(d.Actions, "landing_page_view"), Views3s: actionValue(d.Actions, "video_view"),
		})
		return nil
	})
	if err != nil {
		return adsRead{}, err
	}
	if len(rows) == 0 {
		return adsRead{Rows: rows, Currency: currency}, nil
	}
	// Só a estrutura dos anúncios que entregaram: a conta acumula centenas de anúncios antigos, e listar todos era a
	// parte lenta da tela. Em lotes, com o filtro por ID (o parâmetro "ids" saiu na v26).
	var ids []string
	seen := map[string]bool{}
	for _, r := range rows {
		if !seen[r.AdID] {
			seen[r.AdID] = true
			ids = append(ids, r.AdID)
		}
	}
	ads := map[string]metaAd{}
	warning := ""
	for from := 0; from < len(ids); from += metaAdsBatch {
		filter, _ := json.Marshal([]map[string]any{{"field": "ad.id", "operator": "IN", "value": ids[from:min(from+metaAdsBatch, len(ids))]}})
		aq := url.Values{
			"fields":    {"id,effective_status,campaign{effective_status,daily_budget},adset{effective_status,daily_budget},creative{id,image_hash,video_id,effective_instagram_media_id,effective_object_story_id,thumbnail_url,object_type}"},
			"filtering": {string(filter)},
			"limit":     {strconv.Itoa(metaAdsBatch)},
		}
		err = client.Pages(ctx, base+"/ads", aq, func(raw json.RawMessage) error {
			var a metaAd
			if err := json.Unmarshal(raw, &a); err != nil {
				return errors.New("Meta: resposta inesperada")
			}
			ads[a.ID] = a
			return nil
		})
		if err != nil {
			// Os números já chegaram: um lote que falha (timeout, limite de chamadas) não esvazia a tela. As linhas sem
			// estrutura ficam como as de anúncio apagado, e a tela avisa.
			log.Printf("⚠️ analytics (estrutura dos anúncios Meta): %v", err)
			warning = "Gasto e entrega estão completos, mas a Meta não devolveu o status, o orçamento e o criativo de parte dos anúncios (" + err.Error() + ")."
			break
		}
	}
	for i := range rows {
		a, ok := ads[rows[i].AdID]
		if !ok { // anúncio apagado: os números continuam, sem estrutura
			continue
		}
		r := &rows[i]
		r.AdStatus, r.CampaignStatus, r.AdsetStatus = activeOrPaused(a.Status), activeOrPaused(a.Campaign.Status), activeOrPaused(a.Adset.Status)
		r.AdIssue = adIssue(a.Status)
		// orçamento vem na menor unidade da moeda (centavos)
		r.CampaignBudget, _ = strconv.ParseInt(a.Campaign.Budget, 10, 64)
		r.AdsetBudget, _ = strconv.ParseInt(a.Adset.Budget, 10, 64)
		r.CreativeID, r.AssetKey, r.ThumbnailURL = a.Creative.ID, a.assetKey(), a.Creative.Thumbnail
		if a.Creative.VideoID != "" || a.Creative.ObjectType == "VIDEO" {
			r.Format = "video"
		}
	}
	return adsRead{Rows: rows, Currency: currency, Warning: warning}, nil
}

// fetchMetaAds é trocável nos testes.
var fetchMetaAds = metaAdRows

func handleAnalyticsAds(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	from, to, err := period.Parse(r.URL.Query(), time.Now(), period.Opts{DefaultDays: defaultStatDays, MaxDays: metaAdsMaxDays})
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	f, t := from.Format(dateLayout), to.AddDate(0, 0, -1).Format(dateLayout)
	cfg := loadSpendConfig()
	if !cfg.metaOn() {
		writeJSON(w, http.StatusOK, adsReport{From: f, To: t, Rows: []adRow{}, FetchedAt: time.Now()})
		return
	}
	opts := platformTTL
	opts.Fresh = r.URL.Query().Get("fresh") == "1"
	rep, _ := adsCache.Get(cfg.MetaAccount+"|"+f+"|"+t, opts, func() (adsReport, error) {
		rep := adsReport{From: f, To: t, Configured: true, Rows: []adRow{}, FetchedAt: time.Now()}
		// contexto próprio: o resultado vai para o cache mesmo que a aba seja fechada
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		defer cancel()
		got, err := fetchMetaAds(ctx, cfg, f, t)
		if err != nil {
			log.Printf("❌ analytics (anúncios Meta): %v", err)
			rep.Error = err.Error()
			return rep, err
		}
		rep.Rows, rep.Currency, rep.Warning = got.Rows, got.Currency, got.Warning
		if rep.Warning != "" {
			return rep, errors.New(rep.Warning) // relatório parcial fica só o tempo de erro: a próxima abertura tenta de novo
		}
		return rep, nil
	})
	writeJSON(w, http.StatusOK, rep)
}

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
)

// Instagram orgânico para o admin > Tráfego > Instagram. SOMENTE LEITURA (só GET), cache de 15 minutos em memória,
// nada gravado no banco.
//
//   GET /api/analytics/instagram                       perfil, resumo dos últimos 28 dias e os posts recentes
//   GET /api/analytics/instagram/comments?media=<id>   comentários de um post da conta
//
// Usa o token da Meta (META_ADS_ACCESS_TOKEN, ou META_INSTAGRAM_ACCESS_TOKEN se for outro) com instagram_basic,
// instagram_manage_insights e instagram_manage_comments. A conta é META_INSTAGRAM_USER_ID; sem ela a API procura a
// conta profissional ligada ao token: primeiro pelas páginas, depois pelos portfólios (conta atribuída direto ao
// usuário do sistema, sem página).

const (
	igMediaLimit   = 30 // posts lidos por vez (os mais recentes)
	igInsightDays  = 28
	igInsightConc  = 6
	igCommentLimit = 50
)

type igAccount struct {
	ID         string `json:"id"`
	Username   string `json:"username"`
	Name       string `json:"name,omitempty"`
	Picture    string `json:"picture,omitempty"`
	Followers  int64  `json:"followers"`
	Follows    int64  `json:"follows"`
	MediaCount int64  `json:"mediaCount"`
}

// igMedia: um post. Os números de insights ficam nil quando a Meta não os entrega para aquele post.
type igMedia struct {
	ID           string `json:"id"`
	Caption      string `json:"caption,omitempty"`
	Type         string `json:"type"`    // IMAGE | VIDEO | CAROUSEL_ALBUM
	Product      string `json:"product"` // FEED | REELS | STORY
	Permalink    string `json:"permalink,omitempty"`
	Thumbnail    string `json:"thumbnail,omitempty"`
	Timestamp    string `json:"timestamp"`
	Likes        int64  `json:"likes"`
	Comments     int64  `json:"comments"`
	Reach        *int64 `json:"reach,omitempty"`
	Views        *int64 `json:"views,omitempty"`
	Saved        *int64 `json:"saved,omitempty"`
	Shares       *int64 `json:"shares,omitempty"`
	Interactions *int64 `json:"interactions,omitempty"`
}

// igSummary: totais da conta no período (insights da conta). Nil = a Meta não entregou aquela métrica.
type igSummary struct {
	From          string `json:"from"`
	To            string `json:"to"`
	Reach         *int64 `json:"reach,omitempty"`
	Views         *int64 `json:"views,omitempty"`
	Engaged       *int64 `json:"engaged,omitempty"`
	Interactions  *int64 `json:"interactions,omitempty"`
	ProfileViews  *int64 `json:"profileViews,omitempty"`
	FollowersGain *int64 `json:"followersGain,omitempty"`
}

type igReport struct {
	Configured bool       `json:"configured"`
	Account    *igAccount `json:"account,omitempty"`
	Summary    *igSummary `json:"summary,omitempty"`
	Media      []igMedia  `json:"media"`
	Warning    string     `json:"warning,omitempty"` // leu, mas faltou parte (ex.: insights da conta)
	Error      string     `json:"error,omitempty"`
	FetchedAt  time.Time  `json:"fetchedAt"`
}

type igComment struct {
	ID        string `json:"id"`
	Username  string `json:"username"`
	Text      string `json:"text"`
	Timestamp string `json:"timestamp"`
	Likes     int64  `json:"likes"`
	Replies   int64  `json:"replies"`
}

type igConfig struct{ Token, UserID, Version string }

func loadIGConfig() igConfig {
	c := igConfig{Token: envStr("META_INSTAGRAM_ACCESS_TOKEN"), UserID: digits(envStr("META_INSTAGRAM_USER_ID")), Version: loadSpendConfig().MetaVersion}
	if c.Token == "" {
		c.Token = envStr("META_ADS_ACCESS_TOKEN")
	}
	return c
}

func (c igConfig) on() bool { return c.Token != "" }

// graphError é o erro que a Meta devolve no corpo.
type graphError struct {
	Message string `json:"message"`
	Code    int    `json:"code"`
}

// igGet faz um GET na Graph API com o token só no cabeçalho.
func igGet(ctx context.Context, c igConfig, path string, q url.Values, out any) error {
	u := fmt.Sprintf("%s/%s/%s", metaGraphBase, c.Version, strings.TrimPrefix(path, "/"))
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return errors.New("Meta: endereço inválido")
	}
	req.Header.Set("Authorization", "Bearer "+c.Token)
	var raw json.RawMessage
	err = doJSON(req, &raw)
	var env struct {
		Error *graphError `json:"error"`
	}
	if len(raw) > 0 && json.Unmarshal(raw, &env) == nil && env.Error != nil {
		return fmt.Errorf("Meta (%d): %s", env.Error.Code, env.Error.Message)
	}
	if err != nil {
		return fmt.Errorf("Meta: %w", err)
	}
	if json.Unmarshal(raw, out) != nil {
		return errors.New("Meta: resposta inesperada")
	}
	return nil
}

// findIGUser procura a conta profissional do Instagram que o token alcança: pelas páginas e, sem página, pelos
// portfólios do usuário do sistema.
func findIGUser(ctx context.Context, c igConfig) (string, error) {
	var pages struct {
		Data []struct {
			IG *struct {
				ID string `json:"id"`
			} `json:"instagram_business_account"`
		} `json:"data"`
	}
	var tried []string
	if err := igGet(ctx, c, "me/accounts", url.Values{"fields": {"instagram_business_account"}, "limit": {"100"}}, &pages); err != nil {
		tried = append(tried, "páginas: "+err.Error())
	} else {
		for _, p := range pages.Data {
			if p.IG != nil && p.IG.ID != "" {
				return p.IG.ID, nil
			}
		}
		tried = append(tried, fmt.Sprintf("páginas: %d, nenhuma com Instagram", len(pages.Data)))
	}
	var biz struct {
		Data []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"data"`
	}
	if err := igGet(ctx, c, "me/businesses", url.Values{"fields": {"id,name"}, "limit": {"50"}}, &biz); err != nil {
		tried = append(tried, "portfólios: "+err.Error())
	}
	// A conta profissional pode estar em qualquer uma destas listas do portfólio; a primeira que abrir o perfil vale.
	for _, b := range biz.Data {
		for _, edge := range []string{"instagram_business_accounts", "owned_instagram_accounts", "instagram_accounts", "client_instagram_assets"} {
			var accts struct {
				Data []struct {
					ID string `json:"id"`
				} `json:"data"`
			}
			if err := igGet(ctx, c, b.ID+"/"+edge, url.Values{"fields": {"id"}}, &accts); err != nil {
				continue
			}
			for _, a := range accts.Data {
				var p struct {
					ID string `json:"id"`
				}
				if igGet(ctx, c, a.ID, url.Values{"fields": {"id,username"}}, &p) == nil && p.ID != "" {
					return p.ID, nil
				}
			}
		}
		tried = append(tried, "portfólio "+b.Name+": nenhuma conta do Instagram")
	}
	if len(biz.Data) == 0 && len(tried) < 2 {
		tried = append(tried, "portfólios: nenhum")
	}
	return "", fmt.Errorf("o token da Meta não alcança nenhuma conta profissional do Instagram (%s). Atribua a conta do Instagram ao usuário do sistema (Gerenciador de Negócios > Usuários do sistema > Atribuir ativos) ou informe META_INSTAGRAM_USER_ID", strings.Join(tried, "; "))
}

// igTime converte "2026-11-20T12:00:00+0000" (formato da Meta) em RFC 3339, que todo navegador entende.
func igTime(s string) string {
	if t, err := time.Parse("2006-01-02T15:04:05-0700", s); err == nil {
		return t.UTC().Format(time.RFC3339)
	}
	return s
}

func igReadAccount(ctx context.Context, c igConfig, id string) (*igAccount, error) {
	var a struct {
		ID         string `json:"id"`
		Username   string `json:"username"`
		Name       string `json:"name"`
		Picture    string `json:"profile_picture_url"`
		Followers  int64  `json:"followers_count"`
		Follows    int64  `json:"follows_count"`
		MediaCount int64  `json:"media_count"`
	}
	if err := igGet(ctx, c, id, url.Values{"fields": {"id,username,name,profile_picture_url,followers_count,follows_count,media_count"}}, &a); err != nil {
		return nil, err
	}
	return &igAccount{ID: a.ID, Username: a.Username, Name: a.Name, Picture: a.Picture, Followers: a.Followers, Follows: a.Follows, MediaCount: a.MediaCount}, nil
}

func igReadMedia(ctx context.Context, c igConfig, id string) ([]igMedia, error) {
	var list struct {
		Data []struct {
			ID        string `json:"id"`
			Caption   string `json:"caption"`
			Type      string `json:"media_type"`
			Product   string `json:"media_product_type"`
			Permalink string `json:"permalink"`
			Thumb     string `json:"thumbnail_url"`
			URL       string `json:"media_url"`
			Timestamp string `json:"timestamp"`
			Likes     int64  `json:"like_count"`
			Comments  int64  `json:"comments_count"`
		} `json:"data"`
	}
	q := url.Values{"fields": {"id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count"}, "limit": {fmt.Sprint(igMediaLimit)}}
	if err := igGet(ctx, c, id+"/media", q, &list); err != nil {
		return nil, err
	}
	out := make([]igMedia, 0, len(list.Data))
	for _, m := range list.Data {
		thumb := m.Thumb // vídeo e reels: capa; imagem e carrossel: a própria imagem
		if thumb == "" && m.Type != "VIDEO" {
			thumb = m.URL
		}
		out = append(out, igMedia{ID: m.ID, Caption: m.Caption, Type: m.Type, Product: m.Product, Permalink: m.Permalink, Thumbnail: thumb, Timestamp: igTime(m.Timestamp), Likes: m.Likes, Comments: m.Comments})
	}
	return out, nil
}

type igInsight struct {
	Name   string `json:"name"`
	Values []struct {
		Value any `json:"value"`
	} `json:"values"`
	Total *struct {
		Value any `json:"value"`
	} `json:"total_value"`
}

func igNum(v any) (int64, bool) {
	if f, ok := v.(float64); ok {
		return int64(f), true
	}
	return 0, false
}

// igMetrics lê os insights pedindo `metrics` e, se a Meta recusar a lista (métrica que não existe para aquele tipo de
// post), tenta a seguinte. Devolve o valor de cada métrica encontrada.
func igMetrics(ctx context.Context, c igConfig, path string, extra url.Values, lists ...string) map[string]int64 {
	for _, metrics := range lists {
		q := url.Values{"metric": {metrics}}
		for k, v := range extra {
			q[k] = v
		}
		var body struct {
			Data []igInsight `json:"data"`
		}
		if err := igGet(ctx, c, path, q, &body); err != nil {
			continue
		}
		out := map[string]int64{}
		for _, d := range body.Data {
			if d.Total != nil {
				if n, ok := igNum(d.Total.Value); ok {
					out[d.Name] = n
				}
				continue
			}
			var sum int64
			found := false
			for _, v := range d.Values {
				if n, ok := igNum(v.Value); ok {
					sum += n
					found = true
				}
			}
			if found {
				out[d.Name] = sum
			}
		}
		return out
	}
	return nil
}

func ptr(m map[string]int64, k string) *int64 {
	if v, ok := m[k]; ok {
		return &v
	}
	return nil
}

func igMediaInsights(ctx context.Context, c igConfig, media []igMedia) {
	sem := make(chan struct{}, igInsightConc)
	var wg sync.WaitGroup
	for i := range media {
		wg.Add(1)
		go func(m *igMedia) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			got := igMetrics(ctx, c, m.ID+"/insights", nil, "reach,views,saved,shares,total_interactions", "reach,saved,shares,total_interactions", "reach,saved")
			m.Reach, m.Views, m.Saved, m.Shares, m.Interactions = ptr(got, "reach"), ptr(got, "views"), ptr(got, "saved"), ptr(got, "shares"), ptr(got, "total_interactions")
		}(&media[i])
	}
	wg.Wait()
}

func igAccountSummary(ctx context.Context, c igConfig, id string, now time.Time) (*igSummary, bool) {
	until := now.UTC().Truncate(24 * time.Hour)
	since := until.AddDate(0, 0, -igInsightDays)
	span := url.Values{"period": {"day"}, "since": {fmt.Sprint(since.Unix())}, "until": {fmt.Sprint(until.Unix())}}
	total := url.Values{"metric_type": {"total_value"}}
	for k, v := range span {
		total[k] = v
	}
	got := igMetrics(ctx, c, id+"/insights", total, "reach,views,accounts_engaged,total_interactions,profile_views", "reach,accounts_engaged,total_interactions", "reach")
	gain := igMetrics(ctx, c, id+"/insights", span, "follower_count")
	s := &igSummary{From: since.Format(dateLayout), To: until.AddDate(0, 0, -1).Format(dateLayout), Reach: ptr(got, "reach"), Views: ptr(got, "views"), Engaged: ptr(got, "accounts_engaged"), Interactions: ptr(got, "total_interactions"), ProfileViews: ptr(got, "profile_views"), FollowersGain: ptr(gain, "follower_count")}
	return s, got != nil
}

// igRead monta o relatório inteiro. Trocável nos testes.
var igRead = func(ctx context.Context, c igConfig, now time.Time) igReport {
	rep := igReport{Configured: true, Media: []igMedia{}, FetchedAt: now}
	id := c.UserID
	if id == "" {
		found, err := findIGUser(ctx, c)
		if err != nil {
			rep.Error = err.Error()
			return rep
		}
		id = found
	}
	acc, err := igReadAccount(ctx, c, id)
	if err != nil {
		rep.Error = err.Error()
		return rep
	}
	rep.Account = acc
	media, err := igReadMedia(ctx, c, id)
	if err != nil {
		rep.Error = err.Error()
		return rep
	}
	igMediaInsights(ctx, c, media)
	sort.SliceStable(media, func(i, j int) bool { return media[i].Timestamp > media[j].Timestamp })
	rep.Media = media
	sum, ok := igAccountSummary(ctx, c, id, now)
	rep.Summary = sum
	if !ok {
		rep.Warning = "A Meta não entregou os números da conta (alcance, visitas ao perfil). Confira se o token tem instagram_manage_insights."
	}
	return rep
}

var (
	igMu    sync.Mutex
	igCache = map[string]igReport{}
)

func registerInstagramRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/analytics/instagram", enableCORS(handleInstagram))
	mux.HandleFunc("/api/analytics/instagram/comments", enableCORS(handleInstagramComments))
}

// cachedInstagram devolve o relatório do cache (15 minutos; erro só 1 minuto) ou lê de novo. fresh=true força a leitura.
func cachedInstagram(c igConfig, fresh bool) igReport {
	key := c.UserID
	igMu.Lock()
	cached, ok := igCache[key]
	igMu.Unlock()
	ttl := spendTTL
	if cached.Error != "" {
		ttl = time.Minute
	}
	if ok && !fresh && time.Since(cached.FetchedAt) < ttl {
		return cached
	}
	// contexto próprio: o resultado vai para o cache mesmo que a aba seja fechada
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	rep := igRead(ctx, c, time.Now())
	if rep.Error != "" {
		log.Printf("❌ analytics (Instagram): %s", rep.Error)
	}
	igMu.Lock()
	igCache = map[string]igReport{key: rep}
	igMu.Unlock()
	return rep
}

func handleInstagram(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	c := loadIGConfig()
	if !c.on() {
		writeJSON(w, http.StatusOK, igReport{Configured: false, Media: []igMedia{}, FetchedAt: time.Now()})
		return
	}
	writeJSON(w, http.StatusOK, cachedInstagram(c, r.URL.Query().Get("fresh") == "1"))
}

// handleInstagramComments lê os comentários de um post. Só posts da conta (os que estão no relatório) são aceitos:
// o id não vira uma porta para ler qualquer objeto com o token.
func handleInstagramComments(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	c := loadIGConfig()
	if !c.on() {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "Instagram não conectado (falta o token da Meta)."})
		return
	}
	media := r.URL.Query().Get("media")
	rep := cachedInstagram(c, false)
	known := false
	for _, m := range rep.Media {
		if m.ID == media {
			known = true
			break
		}
	}
	if media == "" || !known {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "post não encontrado entre os posts recentes da conta"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	var body struct {
		Data []struct {
			ID        string `json:"id"`
			Text      string `json:"text"`
			Username  string `json:"username"`
			Timestamp string `json:"timestamp"`
			Likes     int64  `json:"like_count"`
			Replies   *struct {
				Data []struct {
					ID string `json:"id"`
				} `json:"data"`
			} `json:"replies"`
		} `json:"data"`
	}
	q := url.Values{"fields": {"id,text,username,timestamp,like_count,replies{id}"}, "limit": {fmt.Sprint(igCommentLimit)}}
	if err := igGet(ctx, c, media+"/comments", q, &body); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	out := make([]igComment, 0, len(body.Data))
	for _, d := range body.Data {
		cm := igComment{ID: d.ID, Username: d.Username, Text: d.Text, Timestamp: igTime(d.Timestamp), Likes: d.Likes}
		if d.Replies != nil {
			cm.Replies = int64(len(d.Replies.Data))
		}
		out = append(out, cm)
	}
	writeJSON(w, http.StatusOK, map[string]any{"comments": out})
}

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
	"strconv"
	"strings"
	"sync"
	"time"
)

// Instagram orgânico para o admin > Tráfego > Instagram. SOMENTE LEITURA (só GET), cache de 15 minutos em memória,
// nada gravado no banco.
//
//   GET /api/analytics/instagram?from=&to=|days=7|14|28  perfil, resumo do período (e do anterior) e os posts recentes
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
	Daily         []igDay `json:"daily,omitempty"` // alcance de cada dia do período (para o gráfico)
}

type igDay struct {
	Day   string `json:"day"`
	Reach int64  `json:"reach"`
}

type igReport struct {
	Configured bool           `json:"configured"`
	Account    *igAccount     `json:"account,omitempty"`
	Summary    *igSummary     `json:"summary,omitempty"`
	Previous   *igSummary     `json:"previous,omitempty"` // o período anterior, do mesmo tamanho, para a variação
	Media      []igMedia      `json:"media"`
	Accounts   []igAccountRef `json:"accounts"`          // contas que o token alcança, para escolher na tela
	Warning    string         `json:"warning,omitempty"` // leu, mas faltou parte (ex.: insights da conta)
	Error      string         `json:"error,omitempty"`
	FetchedAt  time.Time      `json:"fetchedAt"`
}

type igComment struct {
	ID        string `json:"id"`
	Username  string `json:"username"`
	Text      string `json:"text"`
	Timestamp string `json:"timestamp"`
	Likes     int64  `json:"likes"`
	Replies   int64  `json:"replies"`
}

type igConfig struct {
	Token, UserID, Version string
	Days                   int // período do resumo da conta; 0 = igInsightDays
	// From e To (fim exclusivo, meia-noite UTC do dia) trocam Days por um período escolhido no calendário.
	From, To time.Time
}

// igMaxSpan: a Meta aceita no máximo 30 dias por pedido de insights da conta; períodos maiores vão em partes.
const igMaxSpan = 30

func (c igConfig) days() int {
	if c.Days == 7 || c.Days == 14 || c.Days == 28 {
		return c.Days
	}
	return igInsightDays
}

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

// igAccountRef: uma conta do Instagram que o token alcança, para a escolha na tela.
type igAccountRef struct {
	ID       string `json:"id"`
	Username string `json:"username"`
}

// listIGUsers junta todas as contas profissionais do Instagram que o token alcança, sem repetir: as ligadas à conta
// de anúncios (o token dos anúncios sempre a enxerga), as das páginas e as dos portfólios. Só entra conta cujo perfil
// abre de fato com o token.
func listIGUsers(ctx context.Context, c igConfig) ([]igAccountRef, error) {
	var out []igAccountRef
	seen := map[string]bool{}
	var tried []string
	add := func(id string) {
		if id == "" || seen[id] {
			return
		}
		seen[id] = true
		var p igAccountRef
		if igGet(ctx, c, id, url.Values{"fields": {"id,username"}}, &p) == nil && p.Username != "" && !seen["u:"+p.ID] {
			seen["u:"+p.ID] = true
			out = append(out, p)
		}
	}
	type idList struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if ad := loadSpendConfig().MetaAccount; ad != "" {
		for _, edge := range []string{"connected_instagram_accounts", "instagram_accounts"} {
			var l idList
			if err := igGet(ctx, c, "act_"+ad+"/"+edge, url.Values{"fields": {"id"}, "limit": {"100"}}, &l); err != nil {
				tried = append(tried, "conta de anúncios ("+edge+"): "+err.Error())
				continue
			}
			for _, a := range l.Data {
				add(a.ID)
			}
		}
	}
	var pages struct {
		Data []struct {
			IG *struct {
				ID string `json:"id"`
			} `json:"instagram_business_account"`
		} `json:"data"`
	}
	if err := igGet(ctx, c, "me/accounts", url.Values{"fields": {"instagram_business_account"}, "limit": {"100"}}, &pages); err != nil {
		tried = append(tried, "páginas: "+err.Error())
	} else {
		for _, p := range pages.Data {
			if p.IG != nil {
				add(p.IG.ID)
			}
		}
		tried = append(tried, fmt.Sprintf("páginas: %d", len(pages.Data)))
	}
	var biz struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := igGet(ctx, c, "me/businesses", url.Values{"fields": {"id"}, "limit": {"50"}}, &biz); err != nil {
		tried = append(tried, "portfólios: "+err.Error())
	} else {
		tried = append(tried, fmt.Sprintf("portfólios: %d", len(biz.Data)))
	}
	// Usuário do sistema não aparece em me/businesses nem vê páginas sem tarefa atribuída; o portfólio dono da conta
	// de anúncios lista todas as contas do Instagram dele (owned_instagram_accounts), inclusive as que não estão
	// ligadas à conta de anúncios.
	if ad := loadSpendConfig().MetaAccount; ad != "" {
		var act struct {
			Business *struct {
				ID string `json:"id"`
			} `json:"business"`
		}
		if err := igGet(ctx, c, "act_"+ad, url.Values{"fields": {"business{id}"}}, &act); err != nil {
			tried = append(tried, "portfólio da conta de anúncios: "+err.Error())
		} else if act.Business != nil && act.Business.ID != "" {
			biz.Data = append(biz.Data, struct {
				ID string `json:"id"`
			}{ID: act.Business.ID})
		}
	}
	for _, b := range biz.Data {
		for _, edge := range []string{"instagram_business_accounts", "owned_instagram_accounts", "instagram_accounts", "client_instagram_assets"} {
			var l idList
			if igGet(ctx, c, b.ID+"/"+edge, url.Values{"fields": {"id"}, "limit": {"100"}}, &l) == nil {
				for _, a := range l.Data {
					add(a.ID)
				}
			}
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("o token da Meta não alcança nenhuma conta profissional do Instagram (%s). Ligue a conta do Instagram à conta de anúncios ou atribua ao usuário do sistema (Gerenciador de Negócios > Usuários do sistema > Atribuir ativos)", strings.Join(tried, "; "))
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Username < out[j].Username })
	return out, nil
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
		Value   any    `json:"value"`
		EndTime string `json:"end_time"`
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

// igDailyReach: alcance de cada dia em [since, until). A Meta marca cada valor com o fim do dia (end_time do dia
// seguinte, meia-noite no fuso da conta); o dia do valor é o anterior.
func igDailyReach(ctx context.Context, c igConfig, id string, since, until time.Time) []igDay {
	q := url.Values{"metric": {"reach"}, "period": {"day"}, "since": {fmt.Sprint(since.Unix())}, "until": {fmt.Sprint(until.Unix())}}
	var body struct {
		Data []igInsight `json:"data"`
	}
	if err := igGet(ctx, c, id+"/insights", q, &body); err != nil || len(body.Data) == 0 {
		return nil
	}
	out := []igDay{}
	for _, v := range body.Data[0].Values {
		n, ok := igNum(v.Value)
		end, err := time.Parse("2006-01-02T15:04:05-0700", v.EndTime)
		if !ok || err != nil {
			continue
		}
		out = append(out, igDay{Day: end.Add(-12 * time.Hour).Format(dateLayout), Reach: n})
	}
	return out
}

// igAccountSummary soma os insights da conta em [since, until) (meia-noite UTC). Acima de 30 dias lê em partes e soma
// o que é soma (visualizações, interações, visitas, seguidores); alcance e contas engajadas são pessoas únicas, não se
// somam entre partes, e ficam vazios. O alcance de cada dia (gráfico) vem inteiro.
func igAccountSummary(ctx context.Context, c igConfig, id string, since, until time.Time) (*igSummary, bool) {
	if until.Sub(since) <= igMaxSpan*24*time.Hour {
		return igSummarySpan(ctx, c, id, since, until)
	}
	s := &igSummary{From: since.Format(dateLayout), To: until.AddDate(0, 0, -1).Format(dateLayout)}
	ok := false
	add := func(dst **int64, v *int64) {
		if v == nil {
			return
		}
		if *dst == nil {
			n := *v
			*dst = &n
			return
		}
		**dst += *v
	}
	for a := since; a.Before(until); a = a.AddDate(0, 0, igMaxSpan) {
		b := a.AddDate(0, 0, igMaxSpan)
		if b.After(until) {
			b = until
		}
		part, got := igSummarySpan(ctx, c, id, a, b)
		ok = ok || got
		s.Daily = append(s.Daily, part.Daily...)
		add(&s.Views, part.Views)
		add(&s.Interactions, part.Interactions)
		add(&s.ProfileViews, part.ProfileViews)
		add(&s.FollowersGain, part.FollowersGain)
	}
	return s, ok
}

// igSummarySpan: um pedido só (até 30 dias).
func igSummarySpan(ctx context.Context, c igConfig, id string, since, until time.Time) (*igSummary, bool) {
	span := url.Values{"period": {"day"}, "since": {fmt.Sprint(since.Unix())}, "until": {fmt.Sprint(until.Unix())}}
	total := url.Values{"metric_type": {"total_value"}}
	for k, v := range span {
		total[k] = v
	}
	got := igMetrics(ctx, c, id+"/insights", total, "reach,views,accounts_engaged,total_interactions,profile_views", "reach,accounts_engaged,total_interactions", "reach")
	gain := igMetrics(ctx, c, id+"/insights", span, "follower_count")
	daily := igDailyReach(ctx, c, id, since, until)
	s := &igSummary{Daily: daily, From: since.Format(dateLayout), To: until.AddDate(0, 0, -1).Format(dateLayout), Reach: ptr(got, "reach"), Views: ptr(got, "views"), Engaged: ptr(got, "accounts_engaged"), Interactions: ptr(got, "total_interactions"), ProfileViews: ptr(got, "profile_views"), FollowersGain: ptr(gain, "follower_count")}
	return s, got != nil
}

// igRead monta o relatório de uma conta (c.UserID). Trocável nos testes.
var igRead = func(ctx context.Context, c igConfig, now time.Time) igReport {
	rep := igReport{Configured: true, Media: []igMedia{}, FetchedAt: now}
	id := c.UserID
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
	// Período até ontem (a Meta fecha o dia depois) e o anterior, do mesmo tamanho, em paralelo.
	until := now.UTC().Truncate(24 * time.Hour)
	since := until.AddDate(0, 0, -c.days())
	if !c.From.IsZero() {
		since = c.From
		if c.To.Before(until) {
			until = c.To
		}
	}
	if !since.Before(until) {
		rep.Warning = "A Meta ainda não fechou os números deste período: o dia de hoje aparece amanhã."
		return rep
	}
	days := int(until.Sub(since).Hours()/24 + 0.5)
	var prev *igSummary
	done := make(chan struct{})
	go func() {
		defer close(done)
		prev, _ = igAccountSummary(ctx, c, id, since.AddDate(0, 0, -days), since)
	}()
	sum, ok := igAccountSummary(ctx, c, id, since, until)
	<-done
	rep.Summary, rep.Previous = sum, prev
	if !ok {
		rep.Warning = "A Meta não entregou os números da conta (alcance, visitas ao perfil). Confira se o token tem instagram_manage_insights."
	}
	return rep
}

// listAccounts é trocável nos testes.
var listAccounts = listIGUsers

var (
	igMu        sync.Mutex
	igCache     = map[string]igReport{}
	igAccounts  []igAccountRef
	igAccErr    string
	igAccountAt time.Time
)

func registerInstagramRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/analytics/instagram", enableCORS(handleInstagram))
	mux.HandleFunc("/api/analytics/instagram/comments", enableCORS(handleInstagramComments))
}

// cachedAccounts lista as contas que o token alcança (15 minutos de cache; erro só 1 minuto).
func cachedAccounts(c igConfig, fresh bool) ([]igAccountRef, string) {
	igMu.Lock()
	list, errMsg, at := igAccounts, igAccErr, igAccountAt
	igMu.Unlock()
	ttl := spendTTL
	if errMsg != "" {
		ttl = time.Minute
	}
	if !fresh && !at.IsZero() && time.Since(at) < ttl {
		return list, errMsg
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	list, err := listAccounts(ctx, c)
	errMsg = ""
	if err != nil {
		errMsg = err.Error()
		log.Printf("❌ analytics (Instagram, contas): %s", errMsg)
	}
	igMu.Lock()
	igAccounts, igAccErr, igAccountAt = list, errMsg, time.Now()
	igMu.Unlock()
	return list, errMsg
}

// pickAccount escolhe a conta do pedido: a pedida (se o token a alcança), senão META_INSTAGRAM_USER_ID, senão a
// primeira da lista. Devolve "" quando não há nenhuma.
func pickAccount(c igConfig, list []igAccountRef, asked string) string {
	for _, a := range list {
		if asked != "" && a.ID == asked {
			return a.ID
		}
	}
	if asked != "" && asked == c.UserID {
		return asked
	}
	if c.UserID != "" {
		return c.UserID
	}
	if len(list) > 0 {
		return list[0].ID
	}
	return ""
}

// cachedInstagram devolve o relatório da conta (15 minutos; erro só 1 minuto) ou lê de novo. fresh=true força a leitura.
func cachedInstagram(c igConfig, fresh bool) igReport {
	key := fmt.Sprintf("%s|%d|%s|%s", c.UserID, c.days(), c.From.Format(dateLayout), c.To.Format(dateLayout))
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
	if len(igCache) > 20 {
		igCache = map[string]igReport{}
	}
	igCache[key] = rep
	igMu.Unlock()
	return rep
}

// reportFor resolve a conta do pedido e devolve o relatório dela, com a lista de contas para a escolha na tela.
func reportFor(c igConfig, asked string, fresh bool) igReport {
	list, listErr := cachedAccounts(c, fresh)
	id := pickAccount(c, list, asked)
	if id == "" {
		return igReport{Configured: true, Media: []igMedia{}, Accounts: []igAccountRef{}, Error: listErr, FetchedAt: time.Now()}
	}
	c.UserID = id
	rep := cachedInstagram(c, fresh)
	rep.Accounts = list
	if rep.Accounts == nil {
		rep.Accounts = []igAccountRef{}
	}
	return rep
}

func handleInstagram(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	c := loadIGConfig()
	if !c.on() {
		writeJSON(w, http.StatusOK, igReport{Configured: false, Media: []igMedia{}, Accounts: []igAccountRef{}, FetchedAt: time.Now()})
		return
	}
	q := r.URL.Query()
	c.Days, _ = strconv.Atoi(q.Get("days"))
	if q.Get("from") != "" || q.Get("to") != "" {
		from, to, err := parseStatsPeriod(q, time.Now())
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		// a Meta conta o dia pela meia-noite UTC: o mesmo dia do calendário, em UTC
		utc := func(t time.Time) time.Time { y, m, d := t.Date(); return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }
		c.From, c.To = utc(from), utc(to)
	}
	writeJSON(w, http.StatusOK, reportFor(c, digits(r.URL.Query().Get("account")), r.URL.Query().Get("fresh") == "1"))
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
	rep := reportFor(c, digits(r.URL.Query().Get("account")), false)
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

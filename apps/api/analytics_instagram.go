package main

import (
	"context"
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

	"kalidash-logs/internal/platform/meta"
	"kalidash-logs/internal/platform/period"
	"kalidash-logs/internal/platform/text"
	"kalidash-logs/internal/platform/ttlcache"
)

// Instagram orgânico para o admin > Tráfego > Instagram. SOMENTE LEITURA (só GET), cache de 15 minutos em memória
// (internal/platform/ttlcache), nada gravado no banco. Lê pelo cliente único da Meta (internal/platform/meta).
//
//   GET /api/analytics/instagram?from=&to=|days=7|14|28  perfil, resumo do período (e do anterior) e os posts recentes
//   GET /api/analytics/instagram/overview?from=&to=|days= visão geral: perfil e resumo de todas as contas, sem os posts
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
	From          string  `json:"from"`
	To            string  `json:"to"`
	Reach         *int64  `json:"reach,omitempty"`
	Views         *int64  `json:"views,omitempty"`
	Engaged       *int64  `json:"engaged,omitempty"`
	Interactions  *int64  `json:"interactions,omitempty"`
	ProfileViews  *int64  `json:"profileViews,omitempty"`
	FollowersGain *int64  `json:"followersGain,omitempty"`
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
	// From e To (fim exclusivo, o dia do calendário à meia-noite UTC) trocam Days por um período do calendário.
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
	version, _ := meta.VersionFromEnv()
	c := igConfig{Token: envStr("META_INSTAGRAM_ACCESS_TOKEN"), UserID: digits(envStr("META_INSTAGRAM_USER_ID")), Version: version}
	if c.Token == "" {
		c.Token = envStr("META_ADS_ACCESS_TOKEN")
	}
	return c
}

func (c igConfig) on() bool { return c.Token != "" }

// igGet faz um GET na Graph API pelo cliente único (internal/platform/meta), com o token só no cabeçalho.
func igGet(ctx context.Context, c igConfig, path string, q url.Values, out any) error {
	return metaClient(c.Token, c.Version).Get(ctx, path, q, out)
}

// igAccountRef: uma conta do Instagram que o token alcança, para a escolha na tela.
type igAccountRef struct {
	ID       string `json:"id"`
	Username string `json:"username"`
}

// listIGUsers junta todas as contas profissionais do Instagram que o token alcança, sem repetir: as ligadas à conta
// de anúncios (o token dos anúncios sempre a enxerga), as das páginas e as dos portfólios. Só entra conta cujo perfil
// abre de fato com o token. As consultas à Graph API correm em paralelo para não prender a tela por dezenas de segundos.
func listIGUsers(ctx context.Context, c igConfig) ([]igAccountRef, error) {
	type idList struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	var mu sync.Mutex
	candidateIDs := map[string]bool{}
	bizIDs := map[string]bool{}
	var tried []string

	addCandidate := func(id string) {
		if id == "" {
			return
		}
		mu.Lock()
		candidateIDs[id] = true
		mu.Unlock()
	}
	addTried := func(msg string) {
		mu.Lock()
		tried = append(tried, msg)
		mu.Unlock()
	}

	ad := loadSpendConfig().MetaAccount

	// Fase 1: descoberta independente em paralelo (conta de anúncios, páginas, portfólios e portfólio dono do ad account).
	var wg1 sync.WaitGroup
	if ad != "" {
		for _, edge := range []string{"connected_instagram_accounts", "instagram_accounts"} {
			edge := edge
			wg1.Add(1)
			go func() {
				defer wg1.Done()
				var l idList
				if err := igGet(ctx, c, "act_"+ad+"/"+edge, url.Values{"fields": {"id"}, "limit": {"100"}}, &l); err != nil {
					addTried("conta de anúncios (" + edge + "): " + err.Error())
					return
				}
				for _, a := range l.Data {
					addCandidate(a.ID)
				}
			}()
		}
		// Usuário do sistema não aparece em me/businesses nem vê páginas sem tarefa atribuída; o portfólio dono da conta
		// de anúncios lista todas as contas do Instagram dele (owned_instagram_accounts), inclusive as que não estão
		// ligadas à conta de anúncios.
		wg1.Add(1)
		go func() {
			defer wg1.Done()
			var act struct {
				Business *struct {
					ID string `json:"id"`
				} `json:"business"`
			}
			if err := igGet(ctx, c, "act_"+ad, url.Values{"fields": {"business{id}"}}, &act); err != nil {
				addTried("portfólio da conta de anúncios: " + err.Error())
			} else if act.Business != nil && act.Business.ID != "" {
				mu.Lock()
				bizIDs[act.Business.ID] = true
				mu.Unlock()
			}
		}()
	}
	wg1.Add(2)
	go func() {
		defer wg1.Done()
		var pages struct {
			Data []struct {
				IG *struct {
					ID string `json:"id"`
				} `json:"instagram_business_account"`
			} `json:"data"`
		}
		if err := igGet(ctx, c, "me/accounts", url.Values{"fields": {"instagram_business_account"}, "limit": {"100"}}, &pages); err != nil {
			addTried("páginas: " + err.Error())
			return
		}
		for _, p := range pages.Data {
			if p.IG != nil {
				addCandidate(p.IG.ID)
			}
		}
		addTried(fmt.Sprintf("páginas: %d", len(pages.Data)))
	}()
	go func() {
		defer wg1.Done()
		var biz struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		if err := igGet(ctx, c, "me/businesses", url.Values{"fields": {"id"}, "limit": {"50"}}, &biz); err != nil {
			addTried("portfólios: " + err.Error())
			return
		}
		mu.Lock()
		for _, b := range biz.Data {
			if b.ID != "" {
				bizIDs[b.ID] = true
			}
		}
		mu.Unlock()
		addTried(fmt.Sprintf("portfólios: %d", len(biz.Data)))
	}()
	wg1.Wait()

	// Fase 2: edges de cada portfólio em paralelo (com concorrência limitada para não estourar rate limit da Meta).
	if len(bizIDs) > 0 {
		sem := make(chan struct{}, 6)
		var wg2 sync.WaitGroup
		for bID := range bizIDs {
			for _, edge := range []string{"instagram_business_accounts", "owned_instagram_accounts", "instagram_accounts", "client_instagram_assets"} {
				bID, edge := bID, edge
				wg2.Add(1)
				go func() {
					defer wg2.Done()
					sem <- struct{}{}
					defer func() { <-sem }()
					var l idList
					if igGet(ctx, c, bID+"/"+edge, url.Values{"fields": {"id"}, "limit": {"100"}}, &l) == nil {
						for _, a := range l.Data {
							addCandidate(a.ID)
						}
					}
				}()
			}
		}
		wg2.Wait()
	}

	// Fase 3: confirma cada perfil único em paralelo.
	var out []igAccountRef
	seenUsers := map[string]bool{}
	if len(candidateIDs) > 0 {
		sem := make(chan struct{}, 6)
		var wg3 sync.WaitGroup
		for id := range candidateIDs {
			id := id
			wg3.Add(1)
			go func() {
				defer wg3.Done()
				sem <- struct{}{}
				defer func() { <-sem }()
				var p igAccountRef
				if igGet(ctx, c, id, url.Values{"fields": {"id,username"}}, &p) == nil && p.Username != "" {
					mu.Lock()
					if !seenUsers[p.ID] {
						seenUsers[p.ID] = true
						out = append(out, p)
					}
					mu.Unlock()
				}
			}()
		}
		wg3.Wait()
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

// igMetrics lê os insights pedindo `metrics` e, se a Meta recusar a lista por métrica que não existe para aquele tipo
// de post (código 100), tenta a seguinte. Outro erro (token, permissão, limite de chamadas, rede) para na hora e volta:
// antes virava "a Meta não entrega esta métrica" e ainda gastava mais duas chamadas por post num limite de chamadas.
// Nenhuma lista aceita: nil, nil.
func igMetrics(ctx context.Context, c igConfig, path string, extra url.Values, lists ...string) (map[string]int64, error) {
	for _, metrics := range lists {
		q := url.Values{"metric": {metrics}}
		for k, v := range extra {
			q[k] = v
		}
		var body struct {
			Data []igInsight `json:"data"`
		}
		if err := igGet(ctx, c, path, q, &body); err != nil {
			if meta.IsKind(err, meta.KindInvalid) {
				continue
			}
			return nil, err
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
		return out, nil
	}
	return nil, nil
}

func ptr(m map[string]int64, k string) *int64 {
	if v, ok := m[k]; ok {
		return &v
	}
	return nil
}

// igMediaInsights preenche os números de cada post. Devolve o primeiro erro que não seja "métrica inexistente" (os
// posts afetados ficam sem números e a tela avisa a causa).
func igMediaInsights(ctx context.Context, c igConfig, media []igMedia) error {
	sem := make(chan struct{}, igInsightConc)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var first error
	for i := range media {
		wg.Add(1)
		go func(m *igMedia) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			got, err := igMetrics(ctx, c, m.ID+"/insights", nil, "reach,views,saved,shares,total_interactions", "reach,saved,shares,total_interactions", "reach,saved")
			if err != nil {
				mu.Lock()
				if first == nil {
					first = err
				}
				mu.Unlock()
				return
			}
			m.Reach, m.Views, m.Saved, m.Shares, m.Interactions = ptr(got, "reach"), ptr(got, "views"), ptr(got, "saved"), ptr(got, "shares"), ptr(got, "total_interactions")
		}(&media[i])
	}
	wg.Wait()
	return first
}

// igDailyReach: alcance de cada dia em [since, until). A Meta marca cada valor com o fim do dia (end_time do dia
// seguinte, meia-noite no fuso da conta); o dia do valor é o anterior.
func igDailyReach(ctx context.Context, c igConfig, id string, since, until time.Time) ([]igDay, error) {
	q := url.Values{"metric": {"reach"}, "period": {"day"}, "since": {fmt.Sprint(since.Unix())}, "until": {fmt.Sprint(until.Unix())}}
	var body struct {
		Data []igInsight `json:"data"`
	}
	if err := igGet(ctx, c, id+"/insights", q, &body); err != nil {
		if meta.IsKind(err, meta.KindInvalid) {
			return nil, nil
		}
		return nil, err
	}
	if len(body.Data) == 0 {
		return nil, nil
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
	return out, nil
}

// igAccountSummary soma os insights da conta em [since, until) (meia-noite UTC). Acima de 30 dias lê em partes e soma
// o que é soma (visualizações, interações, visitas, seguidores); alcance e contas engajadas são pessoas únicas, não se
// somam entre partes, e ficam vazios. O alcance de cada dia (gráfico) vem inteiro. ok: veio algum número da conta;
// err: o primeiro erro de verdade (não "métrica inexistente"), para a tela dizer a causa.
func igAccountSummary(ctx context.Context, c igConfig, id string, since, until time.Time) (*igSummary, bool, error) {
	if until.Sub(since) <= igMaxSpan*24*time.Hour {
		return igSummarySpan(ctx, c, id, since, until)
	}
	s := &igSummary{From: since.Format(dateLayout), To: until.AddDate(0, 0, -1).Format(dateLayout)}
	ok := true // uma parte que falha derruba o ok: a soma do resto não é o período
	var first error
	missing := map[**int64]bool{} // faltou numa parte: a soma seria parcial, então a métrica inteira fica sem número
	add := func(dst **int64, v *int64) {
		if v == nil {
			missing[dst] = true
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
		part, got, err := igSummarySpan(ctx, c, id, a, b)
		ok = ok && got
		if first == nil {
			first = err
		}
		s.Daily = append(s.Daily, part.Daily...)
		add(&s.Views, part.Views)
		add(&s.Interactions, part.Interactions)
		add(&s.ProfileViews, part.ProfileViews)
		add(&s.FollowersGain, part.FollowersGain)
	}
	for dst := range missing {
		*dst = nil
	}
	return s, ok, first
}

// igSummarySpan: um pedido só (até 30 dias).
func igSummarySpan(ctx context.Context, c igConfig, id string, since, until time.Time) (*igSummary, bool, error) {
	span := url.Values{"period": {"day"}, "since": {fmt.Sprint(since.Unix())}, "until": {fmt.Sprint(until.Unix())}}
	total := url.Values{"metric_type": {"total_value"}}
	for k, v := range span {
		total[k] = v
	}
	got, err1 := igMetrics(ctx, c, id+"/insights", total, "reach,views,accounts_engaged,total_interactions,profile_views", "reach,accounts_engaged,total_interactions", "reach")
	gain, err2 := igMetrics(ctx, c, id+"/insights", span, "follower_count")
	daily, err3 := igDailyReach(ctx, c, id, since, until)
	s := &igSummary{Daily: daily, From: since.Format(dateLayout), To: until.AddDate(0, 0, -1).Format(dateLayout), Reach: ptr(got, "reach"), Views: ptr(got, "views"), Engaged: ptr(got, "accounts_engaged"), Interactions: ptr(got, "total_interactions"), ProfileViews: ptr(got, "profile_views"), FollowersGain: ptr(gain, "follower_count")}
	return s, got != nil, errors.Join(err1, err2, err3)
}

// igWarning: o aviso da tela quando parte dos números não veio. Com a causa da Meta (token, permissão, limite de
// chamadas) quando há uma; sem causa, a Meta simplesmente não entregou a métrica.
func igWarning(what string, err error) string {
	if err == nil {
		return "A Meta não entregou " + what + ". Confira se o token tem instagram_manage_insights."
	}
	var me *meta.Error
	if errors.As(err, &me) {
		return "A Meta não entregou " + what + ": " + me.Error()
	}
	return "A Meta não entregou " + what + ": " + err.Error()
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
	mediaErr := igMediaInsights(ctx, c, media)
	sort.SliceStable(media, func(i, j int) bool { return media[i].Timestamp > media[j].Timestamp })
	rep.Media = media
	since, until, open := igWindow(c, now)
	if !open {
		rep.Warning = igNotClosed
		return rep
	}
	if mediaErr != nil {
		rep.Warning = igWarning("os números de parte dos posts", mediaErr)
	}
	sum, prev, ok, err := igSummaries(ctx, c, id, since, until)
	rep.Summary, rep.Previous = sum, prev
	if !ok {
		rep.Warning = igWarning("os números da conta (alcance, visitas ao perfil)", err)
	}
	return rep
}

const igNotClosed = "A Meta ainda não fechou os números deste período: o dia de hoje aparece amanhã."

// igWindow: o período do resumo, até ontem no Brasil (a Meta fecha o dia depois). Antes o "hoje" era o UTC, que entre
// 21h e meia-noite já é o dia seguinte: o dia corrente, ainda aberto, entrava. open=false: o período ainda não fechou.
func igWindow(c igConfig, now time.Time) (since, until time.Time, open bool) {
	until = period.CalendarUTC(period.Day(now))
	since = until.AddDate(0, 0, -c.days())
	if !c.From.IsZero() {
		since = c.From
		if c.To.Before(until) {
			until = c.To
		}
	}
	return since, until, since.Before(until)
}

// igSummaries: o resumo do período e o do anterior, do mesmo tamanho, em paralelo.
func igSummaries(ctx context.Context, c igConfig, id string, since, until time.Time) (sum, prev *igSummary, ok bool, err error) {
	days := int(until.Sub(since).Hours()/24 + 0.5)
	done := make(chan struct{})
	go func() {
		defer close(done)
		prev, _, _ = igAccountSummary(ctx, c, id, since.AddDate(0, 0, -days), since)
	}()
	sum, ok, err = igAccountSummary(ctx, c, id, since, until)
	<-done
	return sum, prev, ok, err
}

// ---- visão geral de todos os perfis ----

// igProfile: um perfil na visão geral. Error: o perfil não abriu; Warning: abriu, mas faltou parte dos números.
type igProfile struct {
	Account  igAccount  `json:"account"`
	Summary  *igSummary `json:"summary,omitempty"`
	Previous *igSummary `json:"previous,omitempty"`
	Warning  string     `json:"warning,omitempty"`
	Error    string     `json:"error,omitempty"`
}

type igOverview struct {
	Configured bool        `json:"configured"`
	Profiles   []igProfile `json:"profiles"`
	Error      string      `json:"error,omitempty"`
	FetchedAt  time.Time   `json:"fetchedAt"`
}

// igOverviewConc: perfis lidos ao mesmo tempo (cada um faz de 6 a 10 chamadas de insights).
const igOverviewConc = 3

// igReadProfile: perfil e resumo de uma conta, sem os posts (a parte cara da leitura de um perfil). Sem o alcance por
// dia: a visão geral não tem gráfico.
func igReadProfile(ctx context.Context, c igConfig, ref igAccountRef, now time.Time) igProfile {
	p := igProfile{Account: igAccount{ID: ref.ID, Username: ref.Username}}
	acc, err := igReadAccount(ctx, c, ref.ID)
	if err != nil {
		p.Error = err.Error()
		return p
	}
	p.Account = *acc
	since, until, open := igWindow(c, now)
	if !open {
		p.Warning = igNotClosed
		return p
	}
	sum, prev, ok, err := igSummaries(ctx, c, ref.ID, since, until)
	for _, s := range []*igSummary{sum, prev} {
		if s != nil {
			s.Daily = nil
		}
	}
	p.Summary, p.Previous = sum, prev
	if !ok {
		p.Warning = igWarning("os números da conta (alcance, visitas ao perfil)", err)
	}
	return p
}

var igOverviewCache = ttlcache.New[igOverview](10)

// handleInstagramOverview: a visão geral de todos os perfis que o token alcança, no período pedido.
func handleInstagramOverview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	c, err := igConfigFor(r)
	if !c.on() {
		writeJSON(w, http.StatusOK, igOverview{Configured: false, Profiles: []igProfile{}, FetchedAt: time.Now()})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	fresh := r.URL.Query().Get("fresh") == "1"
	list, listErr := cachedAccounts(c, fresh)
	if len(list) == 0 {
		writeJSON(w, http.StatusOK, igOverview{Configured: true, Profiles: []igProfile{}, Error: text.FirstNonEmpty(listErr, "nenhuma conta do Instagram ao alcance do token"), FetchedAt: time.Now()})
		return
	}
	ids := make([]string, len(list))
	for i, a := range list {
		ids[i] = a.ID
	}
	key := fmt.Sprintf("%s|%d|%s|%s", strings.Join(ids, ","), c.days(), c.From.Format(dateLayout), c.To.Format(dateLayout))
	opts := platformTTL
	opts.Fresh = fresh
	rep, _ := igOverviewCache.Get(key, opts, func() (igOverview, error) {
		// contexto próprio: o resultado vai para o cache mesmo que a aba seja fechada
		ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
		defer cancel()
		now := time.Now()
		rep := igOverview{Configured: true, FetchedAt: now}
		rep.Profiles = parallelMap(list, igOverviewConc, func(ref igAccountRef) igProfile { return igReadProfile(ctx, c, ref, now) })
		failed, partial := 0, false
		for _, p := range rep.Profiles {
			if p.Error != "" {
				failed++
				log.Printf("❌ analytics (Instagram, visão geral, @%s): %s", p.Account.Username, p.Error)
			}
			// Aviso puramente informativo (ex.: igNotClosed quando to == hoje) não envenena o TTL do cache.
			partial = partial || p.Error != "" || (p.Warning != "" && p.Warning != igNotClosed)
		}
		if failed == len(rep.Profiles) {
			rep.Error = "nenhum perfil abriu: " + rep.Profiles[0].Error
			return rep, errors.New(rep.Error)
		}
		if partial {
			return rep, errors.New("visão geral parcial") // parcial fica só o tempo de erro: a próxima abertura tenta de novo
		}
		return rep, nil
	})
	writeJSON(w, http.StatusOK, rep)
}

// igConfigFor: a configuração do pedido, com o período por days (7, 14 ou 28) ou por from e to.
func igConfigFor(r *http.Request) (igConfig, error) {
	c := loadIGConfig()
	q := r.URL.Query()
	c.Days, _ = strconv.Atoi(q.Get("days"))
	if q.Get("from") != "" || q.Get("to") != "" {
		from, to, err := parseStatsPeriod(q, time.Now())
		if err != nil {
			return c, err
		}
		// O pedido de insights da conta vai em since/until (Unix). Mandamos o dia do calendário à meia-noite UTC, como
		// sempre foi; o dia de cada valor diário sai do end_time (igDailyReach). 🟡 HIPÓTESE: a Meta fecha o dia no
		// fuso da conta; confirmar com a Meta antes de trocar a âncora.
		c.From, c.To = period.CalendarUTC(from), period.CalendarUTC(to)
	}
	return c, nil
}

// listAccounts é trocável nos testes.
var listAccounts = listIGUsers

// Três caches separados (antes o relatório inteiro era a única entrada, e abrir os comentários com o período do
// calendário relia perfil, 30 posts e até 90 chamadas de insights só para validar o id do post):
//   - igAccountsCache: as contas que o token alcança;
//   - igReportCache: o relatório (perfil, posts e resumo) por conta e período;
//   - igKnownMedia: os ids dos posts recentes de cada conta, que é o que os comentários precisam.
var (
	igAccountsCache = ttlcache.New[[]igAccountRef](4)
	igReportCache   = ttlcache.New[igReport](20)
	igKnownMedia    = ttlcache.New[map[string]bool](20)
)

func registerInstagramRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/analytics/instagram", enableCORS(handleInstagram))
	mux.HandleFunc("/api/analytics/instagram/overview", enableCORS(handleInstagramOverview))
	mux.HandleFunc("/api/analytics/instagram/comments", enableCORS(handleInstagramComments))
}

// cachedAccounts lista as contas que o token alcança (15 minutos de cache; erro só 1 minuto).
func cachedAccounts(c igConfig, fresh bool) ([]igAccountRef, string) {
	opts := platformTTL
	opts.Fresh = fresh
	list, err := igAccountsCache.Get("accounts", opts, func() ([]igAccountRef, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		defer cancel()
		list, err := listAccounts(ctx, c)
		if err != nil {
			log.Printf("❌ analytics (Instagram, contas): %v", err)
		}
		return list, err
	})
	if err != nil {
		return list, err.Error()
	}
	return list, ""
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
	opts := platformTTL
	opts.Fresh = fresh
	rep, _ := igReportCache.Get(key, opts, func() (igReport, error) {
		// contexto próprio: o resultado vai para o cache mesmo que a aba seja fechada
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
		defer cancel()
		rep := igRead(ctx, c, time.Now())
		if rep.Error != "" {
			log.Printf("❌ analytics (Instagram): %s", rep.Error)
			return rep, errors.New(rep.Error)
		}
		igKnownMedia.Set(c.UserID, mediaIDs(rep.Media))
		return rep, nil
	})
	return rep
}

func mediaIDs(media []igMedia) map[string]bool {
	ids := make(map[string]bool, len(media))
	for _, m := range media {
		ids[m.ID] = true
	}
	return ids
}

// knownMedia: os ids dos posts recentes da conta. Vem do relatório já lido; sem ele, lê só a lista de posts (sem
// insights, sem resumo).
func knownMedia(ctx context.Context, c igConfig) (map[string]bool, error) {
	return igKnownMedia.Get(c.UserID, platformTTL, func() (map[string]bool, error) {
		var list struct {
			Data []igMedia `json:"data"`
		}
		if err := igGet(ctx, c, c.UserID+"/media", url.Values{"fields": {"id"}, "limit": {fmt.Sprint(igMediaLimit)}}, &list); err != nil {
			return nil, err
		}
		return mediaIDs(list.Data), nil
	})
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
	c, err := igConfigFor(r)
	if !c.on() {
		writeJSON(w, http.StatusOK, igReport{Configured: false, Media: []igMedia{}, Accounts: []igAccountRef{}, FetchedAt: time.Now()})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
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
	list, listErr := cachedAccounts(c, false)
	c.UserID = pickAccount(c, list, digits(r.URL.Query().Get("account")))
	if c.UserID == "" {
		writeJSON(w, http.StatusConflict, map[string]string{"error": text.FirstNonEmpty(listErr, "nenhuma conta do Instagram ao alcance do token")})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	known, err := knownMedia(ctx, c)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	if media == "" || !known[media] {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "post não encontrado entre os posts recentes da conta"})
		return
	}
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

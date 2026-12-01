package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Uma Meta falsa com uma conta do Instagram atribuída ao portfólio (sem página), dois posts e um reels que não aceita
// a métrica views. Confere que só há GET e que o token nunca vai na URL.
func fakeInstagramMeta(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("método %s", r.Method)
		}
		if r.Header.Get("Authorization") != "Bearer segredo" || strings.Contains(r.URL.RawQuery, "segredo") {
			t.Errorf("token fora do cabeçalho: %s", r.URL.RawQuery)
		}
		p, metric := r.URL.Path, r.URL.Query().Get("metric")
		switch {
		case strings.HasSuffix(p, "/act_9/connected_instagram_accounts"):
			w.Write([]byte(`{"data":[{"id":"ig1"}]}`))
		case strings.HasSuffix(p, "/me/accounts"):
			w.Write([]byte(`{"data":[]}`))
		case strings.HasSuffix(p, "/me/businesses"):
			w.Write([]byte(`{"data":[{"id":"b1"}]}`))
		case strings.HasSuffix(p, "/b1/instagram_business_accounts"):
			w.Write([]byte(`{"data":[{"id":"ig1"}]}`))
		case strings.Contains(p, "/b1/"):
			w.Write([]byte(`{"data":[]}`))
		case strings.HasSuffix(p, "/ig1"):
			w.Write([]byte(`{"id":"ig1","username":"kalidash.ai","followers_count":1200,"follows_count":80,"media_count":45}`))
		case strings.HasSuffix(p, "/ig1/media"):
			w.Write([]byte(`{"data":[
				{"id":"m1","caption":"Antigo","media_type":"IMAGE","media_product_type":"FEED","media_url":"https://x/1.jpg","timestamp":"2026-11-01T10:00:00+0000","like_count":10,"comments_count":2},
				{"id":"m2","caption":"Reels","media_type":"VIDEO","media_product_type":"REELS","thumbnail_url":"https://x/2.jpg","media_url":"https://x/2.mp4","timestamp":"2026-11-20T10:00:00+0000","like_count":50,"comments_count":7}]}`))
		case strings.HasSuffix(p, "/m1/insights"):
			w.Write([]byte(`{"data":[{"name":"reach","values":[{"value":300}]},{"name":"views","values":[{"value":500}]},{"name":"saved","values":[{"value":4}]}]}`))
		case strings.HasSuffix(p, "/m2/insights") && strings.Contains(metric, "views"):
			w.WriteHeader(400)
			w.Write([]byte(`{"error":{"message":"metric not supported","code":100}}`))
		case strings.HasSuffix(p, "/m2/insights"):
			w.Write([]byte(`{"data":[{"name":"reach","values":[{"value":900}]},{"name":"shares","values":[{"value":12}]}]}`))
		case strings.HasSuffix(p, "/ig1/insights") && metric == "follower_count":
			w.Write([]byte(`{"data":[{"name":"follower_count","values":[{"value":3},{"value":5}]}]}`))
		case strings.HasSuffix(p, "/ig1/insights") && metric == "reach" && r.URL.Query().Get("metric_type") == "":
			// série diária: cada valor marcado com o fim do dia (meia-noite do dia seguinte, fuso da conta)
			w.Write([]byte(`{"data":[{"name":"reach","values":[{"value":120,"end_time":"2026-11-03T08:00:00+0000"},{"value":95,"end_time":"2026-11-04T08:00:00+0000"}]}]}`))
		case strings.HasSuffix(p, "/ig1/insights"):
			if r.URL.Query().Get("metric_type") != "total_value" {
				t.Errorf("insights da conta sem total_value")
			}
			w.Write([]byte(`{"data":[{"name":"reach","total_value":{"value":4000}},{"name":"profile_views","total_value":{"value":150}}]}`))
		case strings.HasSuffix(p, "/m2/comments"):
			w.Write([]byte(`{"data":[{"id":"c1","text":"Amei","username":"ana","timestamp":"2026-11-21T09:00:00+0000","like_count":1,"replies":{"data":[{"id":"r1"}]}}]}`))
		default:
			t.Errorf("chamada inesperada: %s", p)
			w.WriteHeader(404)
		}
	}))
}

func TestInstagramRead(t *testing.T) {
	srv := fakeInstagramMeta(t)
	defer srv.Close()
	old := metaGraphBase
	metaGraphBase = srv.URL
	defer func() { metaGraphBase = old }()

	rep := igRead(context.Background(), igConfig{Token: "segredo", Version: "v26.0", UserID: "ig1"}, time.Date(2026, 11, 30, 15, 0, 0, 0, time.UTC))
	if rep.Error != "" || rep.Account == nil || rep.Account.Username != "kalidash.ai" || rep.Account.Followers != 1200 {
		t.Fatalf("conta: %+v", rep)
	}
	if len(rep.Media) != 2 || rep.Media[0].ID != "m2" {
		t.Fatalf("posts do mais novo para o mais antigo: %+v", rep.Media)
	}
	reels, img := rep.Media[0], rep.Media[1]
	if reels.Reach == nil || *reels.Reach != 900 || reels.Views != nil || *reels.Shares != 12 || reels.Thumbnail != "https://x/2.jpg" || reels.Timestamp != "2026-11-20T10:00:00Z" {
		t.Errorf("reels (sem views, cai para a lista seguinte): %+v", reels)
	}
	if *img.Reach != 300 || *img.Views != 500 || img.Shares != nil || img.Thumbnail != "https://x/1.jpg" {
		t.Errorf("imagem usa a própria imagem como miniatura: %+v", img)
	}
	s := rep.Summary
	if s == nil || *s.Reach != 4000 || *s.ProfileViews != 150 || s.Views != nil || *s.FollowersGain != 8 || s.From != "2026-11-02" || s.To != "2026-11-29" || rep.Warning != "" {
		t.Errorf("resumo de 28 dias: %+v %q", s, rep.Warning)
	}
	if d := s.Daily; len(d) != 2 || d[0] != (igDay{Day: "2026-11-02", Reach: 120}) || d[1].Day != "2026-11-03" {
		t.Errorf("alcance por dia: %+v", d)
	}
	if p := rep.Previous; p == nil || p.From != "2026-10-05" || p.To != "2026-11-01" {
		t.Errorf("período anterior, do mesmo tamanho: %+v", p)
	}
}

// Junta as contas da conta de anúncios e dos portfólios sem repetir, só as que abrem o perfil.
func TestListIGUsers(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch p := r.URL.Path; {
		case strings.HasSuffix(p, "/act_9/connected_instagram_accounts"):
			w.Write([]byte(`{"data":[{"id":"ig2"},{"id":"ig1"}]}`))
		case strings.HasSuffix(p, "/act_9/instagram_accounts"):
			w.Write([]byte(`{"data":[{"id":"morto"}]}`))
		case strings.HasSuffix(p, "/me/businesses"):
			w.Write([]byte(`{"data":[{"id":"b1"}]}`))
		case strings.HasSuffix(p, "/b1/instagram_business_accounts"):
			w.Write([]byte(`{"data":[{"id":"ig1"}]}`))
		case strings.HasSuffix(p, "/ig1"):
			w.Write([]byte(`{"id":"ig1","username":"kalidash.ai"}`))
		case strings.HasSuffix(p, "/ig2"):
			w.Write([]byte(`{"id":"ig2","username":"eu.iagobraz"}`))
		case strings.HasSuffix(p, "/morto"):
			w.WriteHeader(400)
			w.Write([]byte(`{"error":{"message":"no permission","code":10}}`))
		default:
			w.Write([]byte(`{"data":[]}`))
		}
	}))
	defer srv.Close()
	old := metaGraphBase
	metaGraphBase = srv.URL
	defer func() { metaGraphBase = old }()
	t.Setenv("META_AD_ACCOUNT_ID", "act_9")

	list, err := listIGUsers(context.Background(), igConfig{Token: "segredo", Version: "v26.0"})
	if err != nil || len(list) != 2 || list[0].Username != "eu.iagobraz" || list[1].Username != "kalidash.ai" {
		t.Fatalf("contas: %+v %v", list, err)
	}
	c := igConfig{}
	if pickAccount(c, list, "ig1") != "ig1" || pickAccount(c, list, "outra") != "ig2" || pickAccount(igConfig{UserID: "ig1"}, list, "") != "ig1" || pickAccount(c, nil, "") != "" {
		t.Errorf("escolha da conta")
	}
}

func TestInstagramRoutes(t *testing.T) {
	t.Setenv("META_ADS_ACCESS_TOKEN", "")
	t.Setenv("META_INSTAGRAM_ACCESS_TOKEN", "")
	w := httptest.NewRecorder()
	handleInstagram(w, httptest.NewRequest(http.MethodGet, "/api/analytics/instagram", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"configured":false`) || !strings.Contains(w.Body.String(), `"media":[]`) {
		t.Errorf("sem token: %d %s", w.Code, w.Body.String())
	}

	srv := fakeInstagramMeta(t)
	defer srv.Close()
	old := metaGraphBase
	metaGraphBase = srv.URL
	defer func() { metaGraphBase = old }()
	t.Setenv("META_ADS_ACCESS_TOKEN", "segredo")
	t.Setenv("META_AD_ACCOUNT_ID", "")
	igAccountsCache.Reset()
	igReportCache.Reset()
	igKnownMedia.Reset()

	get := func(q string) (int, string) {
		w := httptest.NewRecorder()
		handleInstagramComments(w, httptest.NewRequest(http.MethodGet, "/api/analytics/instagram/comments?"+q, nil))
		return w.Code, w.Body.String()
	}
	if code, _ := get("media=outro"); code != 404 {
		t.Errorf("post de fora da conta deve ser recusado: %d", code)
	}
	code, body := get("media=m2")
	var out struct {
		Comments []igComment `json:"comments"`
	}
	_ = json.Unmarshal([]byte(body), &out)
	if code != 200 || len(out.Comments) != 1 || out.Comments[0].Username != "ana" || out.Comments[0].Replies != 1 {
		t.Errorf("comentários: %d %s", code, body)
	}
}

// Visão geral: um perfil que abre (com o resumo do período e do anterior, sem o alcance por dia e sem ler os posts) e
// um que não abre, que vira erro só dele.
func TestInstagramOverview(t *testing.T) {
	base := fakeInstagramMeta(t)
	defer base.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/ig9") {
			w.WriteHeader(400)
			w.Write([]byte(`{"error":{"message":"no permission","code":10}}`))
			return
		}
		base.Config.Handler.ServeHTTP(w, r)
	}))
	defer srv.Close()
	old := metaGraphBase
	metaGraphBase = srv.URL
	defer func() { metaGraphBase = old }()
	t.Setenv("META_ADS_ACCESS_TOKEN", "segredo")
	t.Setenv("META_INSTAGRAM_ACCESS_TOKEN", "")
	oldList := listAccounts
	t.Cleanup(func() { listAccounts = oldList; igAccountsCache.Reset(); igOverviewCache.Reset() })
	listAccounts = func(context.Context, igConfig) ([]igAccountRef, error) {
		return []igAccountRef{{ID: "ig1", Username: "kalidash.ai"}, {ID: "ig9", Username: "sem.acesso"}}, nil
	}
	igAccountsCache.Reset()
	igOverviewCache.Reset()

	w := httptest.NewRecorder()
	handleInstagramOverview(w, httptest.NewRequest(http.MethodGet, "/api/analytics/instagram/overview?from=2026-11-02&to=2026-11-29", nil))
	var rep igOverview
	if err := json.Unmarshal(w.Body.Bytes(), &rep); err != nil || w.Code != 200 {
		t.Fatalf("%d %v %s", w.Code, err, w.Body.String())
	}
	if rep.Error != "" || len(rep.Profiles) != 2 {
		t.Fatalf("visão geral: %+v", rep)
	}
	p := rep.Profiles[0]
	if p.Account.Followers != 1200 || p.Summary == nil || *p.Summary.Reach != 4000 || p.Summary.Daily != nil || p.Previous == nil || p.Error != "" {
		t.Errorf("perfil: %+v", p)
	}
	if rep.Profiles[1].Error == "" || rep.Profiles[1].Account.Username != "sem.acesso" {
		t.Errorf("perfil que não abre: %+v", rep.Profiles[1])
	}
}

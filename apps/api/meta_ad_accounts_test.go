package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// As contas do token e a de META_AD_ACCOUNT_ID, sem repetir e por nome. A configurada entra mesmo que a lista não a
// traga.
func TestListAdAccounts(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.Header.Get("Authorization") != "Bearer tok" || strings.Contains(r.URL.RawQuery, "tok") {
			t.Errorf("pedido: %s %s", r.Method, r.URL)
		}
		switch p := r.URL.Path; {
		case strings.HasSuffix(p, "/me/adaccounts"):
			w.Write([]byte(`{"data":[{"account_id":"2","name":"Kalidash Brasil","currency":"BRL"},{"account_id":"1","name":"Agência","currency":"BRL"},{"account_id":"2","name":"repetida"}]}`))
		case strings.HasSuffix(p, "/act_9"):
			w.Write([]byte(`{"name":"Conta configurada","currency":"USD"}`))
		default:
			t.Errorf("chamada inesperada: %s", p)
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()
	old := metaGraphBase
	metaGraphBase = srv.URL
	defer func() { metaGraphBase = old }()

	list, err := listAdAccounts(context.Background(), spendConfig{MetaToken: "tok", MetaAccount: "act_9", MetaVersion: "v26.0"})
	if err != nil || len(list) != 3 {
		t.Fatalf("contas: %+v %v", list, err)
	}
	if list[0].Name != "Agência" || list[1].ID != "9" || list[1].Currency != "USD" || list[2].ID != "2" {
		t.Errorf("ordem por nome, configurada junto: %+v", list)
	}
	if note := currencyNote(list); !strings.Contains(note, "BRL") || !strings.Contains(note, "USD") {
		t.Errorf("moedas diferentes: %q", note)
	}
}

// A lista falha e não há conta configurada: erro que diz o que fazer.
func TestListAdAccountsSemNenhuma(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte(`{"data":[]}`)) }))
	defer srv.Close()
	old := metaGraphBase
	metaGraphBase = srv.URL
	defer func() { metaGraphBase = old }()
	if _, err := listAdAccounts(context.Background(), spendConfig{MetaToken: "tok", MetaVersion: "v26.0"}); err == nil || !strings.Contains(err.Error(), "Atribuir ativos") {
		t.Errorf("sem conta: %v", err)
	}
}

// Pago com várias contas: as linhas de todas juntas, cada conta na visão geral, e a que falha vira aviso (não esvazia
// a tela).
func TestAnalyticsAdsLeTodasAsContas(t *testing.T) {
	t.Setenv("META_ADS_ACCESS_TOKEN", "tok")
	t.Setenv("META_AD_ACCOUNT_ID", "")
	stubAdAccounts(t, adAccount{ID: "1", Name: "Agência", Currency: "BRL"}, adAccount{ID: "2", Name: "Kalidash", Currency: "BRL"}, adAccount{ID: "3", Name: "Antiga"})
	adsCache.Reset()
	t.Cleanup(adsCache.Reset)
	old := fetchMetaAds
	t.Cleanup(func() { fetchMetaAds = old })
	fetchMetaAds = func(_ context.Context, c spendConfig, from, to string) (adsRead, error) {
		switch c.MetaAccount {
		case "1":
			return adsRead{Rows: []adRow{{AccountID: "1", AdID: "a1", Spend: 100}}, Currency: "BRL"}, nil
		case "2":
			return adsRead{Rows: []adRow{{AccountID: "2", AdID: "b1", Spend: 200}, {AccountID: "2", AdID: "b2", Spend: 50}}, Currency: "BRL"}, nil
		}
		return adsRead{}, errors.New("Meta: sem permissão (código 10)")
	}
	w := httptest.NewRecorder()
	handleAnalyticsAds(w, httptest.NewRequest(http.MethodGet, "/api/analytics/ads?from=2026-11-01&to=2026-11-30", nil))
	var rep adsReport
	if err := json.Unmarshal(w.Body.Bytes(), &rep); err != nil {
		t.Fatal(err)
	}
	if rep.Error != "" || len(rep.Rows) != 3 || len(rep.Accounts) != 3 || rep.Currency != "BRL" {
		t.Fatalf("relatório: %+v", rep)
	}
	if rep.Accounts[2].Error == "" || rep.Accounts[0].Error != "" || !strings.Contains(rep.Warning, "Antiga") {
		t.Errorf("a conta que falha entra no aviso: %+v %q", rep.Accounts, rep.Warning)
	}

	// Todas falham: aí sim é erro.
	stubAdAccounts(t, adAccount{ID: "3", Name: "Antiga"})
	adsCache.Reset()
	w = httptest.NewRecorder()
	handleAnalyticsAds(w, httptest.NewRequest(http.MethodGet, "/api/analytics/ads?from=2026-11-01&to=2026-11-30", nil))
	if !strings.Contains(w.Body.String(), `"error":"Antiga: Meta: sem permissão`) {
		t.Errorf("todas falham: %s", w.Body.String())
	}
}

// Investimento: soma as contas, cada uma no próprio cache; a que falha aparece com o nome no erro da Meta.
func TestSpendSomaAsContas(t *testing.T) {
	resetSpendCache()
	setSpendEnv(t, true, false)
	stubAdAccounts(t, adAccount{ID: "1", Name: "Agência"}, adAccount{ID: "2", Name: "Kalidash"}, adAccount{ID: "3", Name: "Exterior"})
	old := fetchMetaSpend
	t.Cleanup(func() { fetchMetaSpend = old; resetSpendCache() })
	fetchMetaSpend = func(_ context.Context, c spendConfig, _, _ string) ([]spendCampaign, string, error) {
		switch c.MetaAccount {
		case "2":
			return nil, "", errors.New("HTTP 500")
		case "3":
			return []spendCampaign{{Platform: "meta", Name: "us", SpendCents: 500}}, "USD", nil
		}
		return []spendCampaign{{Platform: "meta", Name: "diag", SpendCents: 1000}}, "BRL", nil
	}
	w := httptest.NewRecorder()
	handleSpend(w, httptest.NewRequest(http.MethodGet, "/api/analytics/spend?from=2026-11-01&to=2026-11-30", nil))
	var rep spendReport
	_ = json.Unmarshal(w.Body.Bytes(), &rep)
	if len(rep.Campaigns) != 2 || rep.Currency["meta"] == "" || !strings.Contains(rep.Errors["meta"], "Kalidash: HTTP 500") {
		t.Errorf("investimento: %+v", rep)
	}
	// moedas diferentes são aviso, não falha de leitura
	if strings.Contains(rep.Errors["meta"], "moedas") || !strings.Contains(rep.Warnings["meta"], "USD") {
		t.Errorf("aviso de moeda: erros %q, avisos %q", rep.Errors["meta"], rep.Warnings["meta"])
	}
	// a lista do cache não é alterada pela leitura
	if list, _ := cachedAdAccounts(loadSpendConfig(), false); list[0].Currency != "" {
		t.Errorf("a lista em cache mudou: %+v", list)
	}
}

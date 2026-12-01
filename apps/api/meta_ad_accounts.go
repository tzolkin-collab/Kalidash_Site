package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"kalidash-logs/internal/platform/ttlcache"
)

// Contas de anúncio da Meta que o token alcança (Tráfego > Pago e investimento do Analytics). Antes só a conta de
// META_AD_ACCOUNT_ID era lida, e o seletor de conta do Pago nunca tinha mais de uma. Agora entram todas as contas que
// o token enxerga (me/adaccounts), como o Instagram já faz com os perfis. META_AD_ACCOUNT_ID continua valendo: entra
// sempre, mesmo que a lista falhe ou não a traga.

// adAccount: uma conta de anúncio, sem o "act_".
type adAccount struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Currency string `json:"currency,omitempty"`
}

// metaAccountConc: contas lidas ao mesmo tempo (cada uma faz várias chamadas à Meta).
const metaAccountConc = 3

// listAdAccounts junta as contas que o token alcança e a de META_AD_ACCOUNT_ID, sem repetir, por nome.
func listAdAccounts(ctx context.Context, c spendConfig) ([]adAccount, error) {
	client := metaClient(c.MetaToken, c.MetaVersion)
	out := []adAccount{}
	seen := map[string]bool{}
	listErr := client.Pages(ctx, "me/adaccounts", url.Values{"fields": {"account_id,name,currency"}, "limit": {"100"}}, func(raw json.RawMessage) error {
		var a struct {
			ID       string `json:"account_id"`
			Name     string `json:"name"`
			Currency string `json:"currency"`
		}
		if json.Unmarshal(raw, &a) != nil {
			return errors.New("Meta: resposta inesperada")
		}
		if id := digits(a.ID); id != "" && !seen[id] {
			seen[id] = true
			out = append(out, adAccount{ID: id, Name: a.Name, Currency: a.Currency})
		}
		return nil
	})
	if listErr != nil {
		log.Printf("⚠️ Meta (contas de anúncio do token): %v", listErr)
	}
	if id := digits(c.MetaAccount); id != "" && !seen[id] {
		acc := adAccount{ID: id}
		var d struct {
			Name     string `json:"name"`
			Currency string `json:"currency"`
		}
		if client.Get(ctx, "act_"+url.PathEscape(id), url.Values{"fields": {"name,currency"}}, &d) == nil {
			acc.Name, acc.Currency = d.Name, d.Currency
		}
		out = append(out, acc)
	}
	if len(out) == 0 {
		if listErr != nil {
			return nil, fmt.Errorf("não consegui listar as contas de anúncio do token: %w", listErr)
		}
		return nil, errors.New("o token da Meta não alcança nenhuma conta de anúncio. Atribua as contas ao usuário do sistema (Gerenciador de Negócios > Usuários do sistema > Atribuir ativos) ou grave META_AD_ACCOUNT_ID")
	}
	for i := range out {
		if out[i].Name == "" {
			out[i].Name = "Conta " + out[i].ID
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out, nil
}

// listMetaAdAccounts é trocável nos testes.
var listMetaAdAccounts = listAdAccounts

var adAccountsCache = ttlcache.New[[]adAccount](4)

// cachedAdAccounts: as contas do token (15 minutos de cache; erro só 1 minuto). fresh=true lê de novo.
func cachedAdAccounts(c spendConfig, fresh bool) ([]adAccount, error) {
	opts := platformTTL
	opts.Fresh = fresh
	return adAccountsCache.Get("accounts|"+digits(c.MetaAccount), opts, func() ([]adAccount, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		return listMetaAdAccounts(ctx, c)
	})
}

// accountIDs: as contas, para a chave dos caches.
func accountIDs(list []adAccount) string {
	ids := make([]string, len(list))
	for i, a := range list {
		ids[i] = a.ID
	}
	return strings.Join(ids, ",")
}

// parallelMap roda fn em cada item, até conc ao mesmo tempo, e devolve os resultados na ordem dos itens (contas de
// anúncio, perfis do Instagram).
func parallelMap[E, T any](list []E, conc int, fn func(E) T) []T {
	out := make([]T, len(list))
	sem := make(chan struct{}, conc)
	var wg sync.WaitGroup
	for i, a := range list {
		wg.Add(1)
		go func(i int, a E) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			out[i] = fn(a)
		}(i, a)
	}
	wg.Wait()
	return out
}

// withAccount: a configuração apontando para uma conta (as leituras por conta usam c.MetaAccount).
func (c spendConfig) withAccount(id string) spendConfig {
	c.MetaAccount = id
	return c
}

// currencyNote: aviso quando as contas usam moedas diferentes (a soma do gasto mistura moedas).
func currencyNote(list []adAccount) string {
	seen := map[string]bool{}
	var cur []string
	for _, a := range list {
		if a.Currency != "" && !seen[a.Currency] {
			seen[a.Currency] = true
			cur = append(cur, a.Currency)
		}
	}
	if len(cur) < 2 {
		return ""
	}
	return "As contas usam moedas diferentes (" + strings.Join(cur, ", ") + "): o total soma valores de moedas diferentes. Veja cada conta na visão geral."
}

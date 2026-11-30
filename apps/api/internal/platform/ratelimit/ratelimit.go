// Package ratelimit é a janela deslizante em memória da API: captura de lead, connect.js, upload, histórico, e-mail de
// teste, registro do MCP, cliques do link curto e códigos errados dos materiais. Antes eram quatro cópias escritas à
// mão, cada uma com a sua limpeza (ou nenhuma), e o limite "por hora" do e-mail de teste contava por minuto.
//
// É por instância: zera no restart e não é dividida entre réplicas. Com mais de uma réplica, um backend compartilhado
// (MySQL ou Redis) entra atrás destes mesmos métodos.
package ratelimit

import (
	"sync"
	"time"
)

// maxKeys: acima disso, cada uso varre e apaga as chaves sem uso na janela (varredura de IPs não cresce sem limite).
const maxKeys = 10000

// Window conta usos por chave numa janela deslizante de tamanho fixo. O limite vai em cada chamada, então uma janela
// serve chaves com limites diferentes ("upload:"+IP, "history:"+IP...).
type Window struct {
	size time.Duration
	mu   sync.Mutex
	hits map[string][]time.Time
}

func New(size time.Duration) *Window {
	return &Window{size: size, hits: map[string][]time.Time{}}
}

// Allow conta um uso de key se ainda houver espaço (menos de limit usos na janela). Sem espaço, não conta.
func (w *Window) Allow(key string, limit int, now time.Time) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	kept := w.prune(key, now)
	if len(kept) >= limit {
		return false
	}
	w.hits[key] = append(kept, now)
	w.sweep(now)
	return true
}

// Full diz se key já tem limit usos na janela, sem contar um novo (para contar só falhas: Full antes, Add depois).
func (w *Window) Full(key string, limit int, now time.Time) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	return len(w.prune(key, now)) >= limit
}

// Add conta um uso de key sem checar o limite.
func (w *Window) Add(key string, now time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.hits[key] = append(w.prune(key, now), now)
	w.sweep(now)
}

// Reset esquece tudo (testes).
func (w *Window) Reset() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.hits = map[string][]time.Time{}
}

// prune tira de key os usos que saíram da janela e devolve o que ficou (com o lock já tomado).
func (w *Window) prune(key string, now time.Time) []time.Time {
	cutoff := now.Add(-w.size)
	kept := w.hits[key][:0]
	for _, t := range w.hits[key] {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	w.hits[key] = kept
	return kept
}

func (w *Window) sweep(now time.Time) {
	if len(w.hits) <= maxKeys {
		return
	}
	cutoff := now.Add(-w.size)
	for k, v := range w.hits {
		if len(v) == 0 || !v[len(v)-1].After(cutoff) {
			delete(w.hits, k)
		}
	}
}

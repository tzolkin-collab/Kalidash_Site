// Package ttlcache é o cache em memória das leituras de plataforma (investimento, anúncios, Instagram, GA4). Antes
// eram quatro mapas escritos à mão, com TTLs e limites diferentes, que zeravam tudo ao encher e deixavam dois pedidos
// iguais e simultâneos (duas abas, duplo clique em "atualizar") baterem duas vezes na plataforma.
//
// Regras: um TTL para acerto e outro, curto, para erro (para não martelar a plataforma); pedidos iguais em andamento
// esperam o mesmo voo (singleflight), inclusive com Fresh; acima de Max itens sai o mais antigo, não tudo.
package ttlcache

import (
	"sync"
	"time"
)

// Opts de uma leitura.
type Opts struct {
	TTL, ErrTTL time.Duration
	// Fresh ignora o que está guardado (botão "atualizar"), mas entra no voo em andamento em vez de abrir outro.
	Fresh bool
}

type entry[T any] struct {
	val T
	err error
	at  time.Time
}

type call[T any] struct {
	done chan struct{}
	val  T
	err  error
}

// Cache guarda o resultado de fetch por chave.
type Cache[T any] struct {
	max   int
	now   func() time.Time
	mu    sync.Mutex
	items map[string]entry[T]
	calls map[string]*call[T]
}

// New cria um cache de até max itens.
func New[T any](max int) *Cache[T] {
	return &Cache[T]{max: max, now: time.Now, items: map[string]entry[T]{}, calls: map[string]*call[T]{}}
}

// Get devolve o valor guardado de key (se ainda vale) ou chama fetch, uma vez só por chave mesmo com pedidos
// simultâneos. O valor e o erro de fetch são guardados juntos: um erro fica ErrTTL, um acerto fica TTL.
func (c *Cache[T]) Get(key string, o Opts, fetch func() (T, error)) (T, error) {
	c.mu.Lock()
	if e, ok := c.items[key]; ok && !o.Fresh {
		ttl := o.TTL
		if e.err != nil {
			ttl = o.ErrTTL
		}
		if c.now().Sub(e.at) < ttl {
			c.mu.Unlock()
			return e.val, e.err
		}
	}
	if cl, ok := c.calls[key]; ok {
		c.mu.Unlock()
		<-cl.done
		return cl.val, cl.err
	}
	cl := &call[T]{done: make(chan struct{})}
	c.calls[key] = cl
	c.mu.Unlock()

	completed := false
	defer func() {
		if !completed {
			c.mu.Lock()
			delete(c.calls, key)
			c.mu.Unlock()
			close(cl.done)
		}
	}()
	cl.val, cl.err = fetch()

	c.mu.Lock()
	delete(c.calls, key)
	c.items[key] = entry[T]{val: cl.val, err: cl.err, at: c.now()}
	c.evict()
	c.mu.Unlock()
	completed = true
	close(cl.done)
	return cl.val, cl.err
}

// Set guarda um valor lido por outro caminho (ex.: os posts lidos junto com o relatório do Instagram).
func (c *Cache[T]) Set(key string, val T) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items[key] = entry[T]{val: val, at: c.now()}
	c.evict()
}

// Peek devolve o valor guardado de key, se ainda vale por ttl, sem ler de novo.
func (c *Cache[T]) Peek(key string, ttl time.Duration) (T, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.items[key]
	if !ok || e.err != nil || c.now().Sub(e.at) >= ttl {
		var zero T
		return zero, false
	}
	return e.val, true
}

// Reset esquece tudo (testes).
func (c *Cache[T]) Reset() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = map[string]entry[T]{}
}

// evict tira o item mais antigo enquanto passar do limite (com o lock tomado).
func (c *Cache[T]) evict() {
	for c.max > 0 && len(c.items) > c.max {
		oldest, first := "", true
		var at time.Time
		for k, e := range c.items {
			if first || e.at.Before(at) {
				oldest, at, first = k, e.at, false
			}
		}
		delete(c.items, oldest)
	}
}

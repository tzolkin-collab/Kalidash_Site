package ttlcache

import (
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestGetGuardaEUsaTTLDeErro(t *testing.T) {
	c := New[int](10)
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	c.now = func() time.Time { return now }
	o := Opts{TTL: 15 * time.Minute, ErrTTL: time.Minute}
	calls := 0
	fetch := func() (int, error) { calls++; return calls, nil }
	if v, _ := c.Get("a", o, fetch); v != 1 {
		t.Fatal(v)
	}
	if v, _ := c.Get("a", o, fetch); v != 1 || calls != 1 {
		t.Fatalf("dentro do TTL usa o guardado: %d %d", v, calls)
	}
	if v, _ := c.Get("a", Opts{TTL: o.TTL, Fresh: true}, fetch); v != 2 {
		t.Fatalf("fresh lê de novo: %d", v)
	}
	fail := func() (int, error) { calls++; return 0, errors.New("caiu") }
	if _, err := c.Get("b", o, fail); err == nil {
		t.Fatal("erro volta")
	}
	if _, err := c.Get("b", o, fail); err == nil || calls != 3 {
		t.Fatalf("erro também fica guardado (1 min): %d", calls)
	}
	now = now.Add(2 * time.Minute)
	if v, err := c.Get("b", o, fetch); err != nil || v != 4 {
		t.Fatalf("depois do TTL de erro tenta de novo: %d %v", v, err)
	}
}

func TestGetUmVooSoPorChave(t *testing.T) {
	c := New[int](10)
	var calls atomic.Int32
	release := make(chan struct{})
	fetch := func() (int, error) { calls.Add(1); <-release; return 7, nil }
	var wg sync.WaitGroup
	for i := 0; i < 5; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if v, _ := c.Get("k", Opts{TTL: time.Minute, Fresh: true}, fetch); v != 7 {
				t.Errorf("valor: %d", v)
			}
		}()
	}
	time.Sleep(50 * time.Millisecond)
	close(release)
	wg.Wait()
	if calls.Load() != 1 {
		t.Errorf("cinco pedidos iguais, %d leituras", calls.Load())
	}
}

func TestLimiteTiraOMaisAntigo(t *testing.T) {
	c := New[int](2)
	now := time.Now()
	c.now = func() time.Time { now = now.Add(time.Second); return now }
	c.Set("a", 1)
	c.Set("b", 2)
	c.Set("c", 3)
	if _, ok := c.Peek("a", time.Hour); ok {
		t.Error("o mais antigo sai")
	}
	if _, ok := c.Peek("b", time.Hour); !ok {
		t.Error("os outros ficam")
	}
}

func TestPanicNoFetchNaoTravaSingleflight(t *testing.T) {
	c := New[int](10)
	panicked := false
	func() {
		defer func() {
			if recover() != nil {
				panicked = true
			}
		}()
		_, _ = c.Get("boom", Opts{TTL: time.Minute}, func() (int, error) {
			panic("falha inesperada")
		})
	}()
	if !panicked {
		t.Fatal("esperava propagação do panic")
	}
	// A chave não pode ficar presa em inflight após panic: nova chamada deve executar normalmente.
	v, err := c.Get("boom", Opts{TTL: time.Minute}, func() (int, error) { return 42, nil })
	if err != nil || v != 42 {
		t.Fatalf("após panic, nova chamada deveria recuperar: v=%d err=%v", v, err)
	}
}

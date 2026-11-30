package outbox

import (
	"errors"
	"testing"
	"time"

	"kalidash-logs/internal/platform/mail"
)

func TestRetryDelay(t *testing.T) {
	prev := time.Duration(0)
	for i := 1; i <= MaxAttempts; i++ {
		d := RetryDelay(i)
		if d < prev {
			t.Fatalf("o intervalo da tentativa %d diminuiu", i)
		}
		prev = d
	}
	if RetryDelay(1) != time.Minute || RetryDelay(4) != 2*time.Hour {
		t.Fatal("intervalos mudaram")
	}
}

func TestAfterFailure(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	if st, at := AfterFailure(errors.New("rede"), 1, now); st != Queued || at == nil || !at.Equal(now.Add(time.Minute)) {
		t.Fatalf("temporário deveria voltar para a fila: %s %v", st, at)
	}
	if st, at := AfterFailure(&mail.SendError{Msg: "domínio", Retryable: false}, 1, now); st != Failed || at != nil {
		t.Fatalf("definitivo deveria falhar: %s %v", st, at)
	}
	if st, _ := AfterFailure(errors.New("rede"), MaxAttempts, now); st != Failed {
		t.Fatalf("última tentativa deveria falhar: %s", st)
	}
}

// Uma pane numa volta do worker fica no log; o processo segue e a próxima volta roda.
func TestSafeRunSeguraPane(t *testing.T) {
	if n := safeRun("teste", func(time.Time) int { panic("vars inválidas") }, time.Now()); n != 0 {
		t.Errorf("volta com pane devolve 0: %d", n)
	}
	if n := safeRun("teste", func(time.Time) int { return 3 }, time.Now()); n != 3 {
		t.Errorf("volta normal: %d", n)
	}
}

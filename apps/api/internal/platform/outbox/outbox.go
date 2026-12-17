// Package outbox é a parte comum das filas de trabalho em segundo plano (e-mails das automações, contatos do
// HubSpot): reservar jobs sem que duas instâncias da API peguem o mesmo, decidir se uma falha tenta de novo e
// rodar o laço periódico. O que cada job faz e quais colunas grava fica no módulo dono da fila.
//
// A tabela precisa das colunas: id, status ('QUEUED' | 'SENDING' | ...), runAt, lockedAt e attempts.
package outbox

import (
	"context"
	"database/sql"
	"log"
	"runtime/debug"
	"sync"
	"time"

	"kalidash-logs/internal/platform/mail"
)

var (
	stopMu     sync.Mutex
	stopCtx, stopCancel = context.WithCancel(context.Background())
	workerWG   sync.WaitGroup
)

// Shutdown sinaliza todos os workers ligados via Every para pararem e aguarda o ciclo em andamento terminar.
func Shutdown(timeout time.Duration) {
	stopMu.Lock()
	cancel := stopCancel
	stopMu.Unlock()
	cancel()
	done := make(chan struct{})
	go func() {
		workerWG.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(timeout):
		log.Printf("⚠️ workers ainda finalizando após %s", timeout)
	}
}

// Status que o outbox conhece. Os módulos podem ter outros (SENT, CANCELED...).
const (
	Queued  = "QUEUED"
	Sending = "SENDING"
	Failed  = "FAILED"
)

// MaxAttempts: depois da 5ª tentativa o job fica FAILED (dá para reenviar pela tela).
const MaxAttempts = 5

// RetryDelay: 1 min, 5 min, 30 min e depois 2 h entre as tentativas.
func RetryDelay(attempt int) time.Duration {
	switch attempt {
	case 1:
		return time.Minute
	case 2:
		return 5 * time.Minute
	case 3:
		return 30 * time.Minute
	default:
		return 2 * time.Hour
	}
}

// AfterFailure decide o destino de um job que falhou na tentativa `attempts`: volta para a fila (com runAt) se o
// erro for temporário e ainda houver tentativas, ou fica FAILED (runAt nil).
func AfterFailure(err error, attempts int, now time.Time) (status string, runAt *time.Time) {
	if mail.Retryable(err) && attempts < MaxAttempts {
		at := now.Add(RetryDelay(attempts))
		return Queued, &at
	}
	return Failed, nil
}

// Queue reserva jobs de uma tabela. Table e OrderBy são constantes do código, nunca vêm de fora.
type Queue struct {
	DB         *sql.DB
	Table      string
	OrderBy    string        // coluna da ordem de chegada (ex.: runAt, createdAt)
	StaleAfter time.Duration // job preso em SENDING por mais que isso (API caiu no meio) volta para a fila
}

// Claim reserva até `limit` jobs vencidos e devolve os ids, já em SENDING e com attempts somado. O UPDATE
// condicional garante que outra instância não pegue o mesmo job.
func (q Queue) Claim(now time.Time, limit int) ([]string, error) {
	stale := q.StaleAfter
	if stale == 0 {
		stale = 10 * time.Minute
	}
	if _, err := q.DB.Exec(`UPDATE `+q.Table+` SET status = ?, lockedAt = NULL WHERE status = ? AND lockedAt < ?`, Queued, Sending, now.Add(-stale)); err != nil {
		return nil, err
	}
	rows, err := q.DB.Query(`SELECT id FROM `+q.Table+` WHERE status = ? AND runAt <= ? ORDER BY `+q.OrderBy+` LIMIT ?`, Queued, now, limit)
	if err != nil {
		return nil, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		ids = append(ids, id)
	}
	rows.Close()
	var claimed []string
	for _, id := range ids {
		res, err := q.DB.Exec(`UPDATE `+q.Table+` SET status = ?, lockedAt = ?, attempts = attempts + 1 WHERE id = ? AND status = ?`, Sending, now, id, Queued)
		if err != nil {
			return claimed, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			continue // outra instância pegou
		}
		claimed = append(claimed, id)
	}
	return claimed, nil
}

// Every roda `run` agora e depois a cada `every`, em segundo plano. Uma pane numa volta (dado inesperado num job)
// vai para o log e o worker segue na próxima volta; antes derrubava a API inteira. Encerra limpo em Shutdown().
func Every(name string, every time.Duration, run func(now time.Time) int) {
	stopMu.Lock()
	ctx := stopCtx
	stopMu.Unlock()
	workerWG.Add(1)
	go func() {
		defer workerWG.Done()
		t := time.NewTicker(every)
		defer t.Stop()
		for {
			if ctx.Err() != nil {
				return
			}
			safeRun(name, run, time.Now())
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
		}
	}()
	log.Printf("✅ %s ligado (a cada %s)", name, every)
}

// safeRun roda uma volta do worker e segura a pane dela.
func safeRun(name string, run func(now time.Time) int, now time.Time) (n int) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("❌ %s: pane recuperada numa volta do worker: %v\n%s", name, r, debug.Stack())
			n = 0
		}
	}()
	return run(now)
}

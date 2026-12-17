package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"kalidash-logs/internal/platform/period"
)

// Microsoft Clarity no Analytics do admin. A API de exportação do Clarity só devolve as últimas 24, 48 ou 72 horas e
// aceita 10 pedidos por projeto por dia; o histórico de verdade fica só no painel do Clarity. Por isso a API guarda
// uma foto por dia: logo depois da meia-noite de Brasília, lê as últimas 24 horas (o dia que acabou) uma vez sem
// quebra e uma vez por página e por canal (3 pedidos), e grava em ClarityDay. O admin lê essas fotos.
//
// Variável: CLARITY_API_TOKEN (Clarity → Settings → Data Export → Generate new API token). Sem ela a rota responde
// {configured:false} e a tela explica como ligar. O histórico começa no dia em que o token entra: dias antigos
// não voltam pela API.
//
// GET /api/analytics/clarity?from=AAAA-MM-DD&to=AAAA-MM-DD → as fotos dos dias do período, cada uma com a resposta
// do Clarity como veio (lib/clarity.ts lê), e o estado da última leitura.

const (
	clarityEndpoint = "https://www.clarity.ms/export-data/api/v1/project-live-insights"
	// Teto nosso de pedidos por dia, abaixo dos 10 do Clarity: sobra para alguém abrir o painel de exportação.
	clarityDailyBudget = 6
)

// Quebras gravadas por dia: "" é o total do projeto (traz também páginas populares, aparelhos, origens); URL e
// Channel quebram os números de comportamento (cliques de raiva, rolagem) por página e por canal.
var clarityDims = []string{"", "URL", "Channel"}

func clarityToken() string { return strings.TrimSpace(os.Getenv("CLARITY_API_TOKEN")) }

func ensureClaritySchema() {
	if db == nil {
		return
	}
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS ClarityDay (
			day VARCHAR(10) NOT NULL,
			dimension VARCHAR(16) NOT NULL DEFAULT '',
			payload MEDIUMTEXT NULL,
			fetchedAt BIGINT NOT NULL DEFAULT 0,
			PRIMARY KEY (day, dimension)
		)`)
	if err != nil {
		log.Println("⚠️ ClarityDay:", err)
	}
}

func registerClarityRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/analytics/clarity", enableCORS(handleClarity)) // analytics:read
}

// ---- leitura diária ------------------------------------------------------------------------------------------------

// claritySync guarda o estado da leitura diária para a tela (última leitura, último erro) e o gasto de pedidos do dia.
var claritySync struct {
	sync.Mutex
	day     string // dia (Brasília) a que se refere o contador
	used    int
	blocked bool // 401/403/429: não tenta mais hoje
	lastAt  time.Time
	lastErr string
}

// clarityTargetDay é o dia que a foto de agora representa: as últimas 24 horas terminam agora, então é o dia de
// ontem em Brasília. Nos primeiros 10 minutos depois da meia-noite espera, para a janela não pegar o dia anterior.
// Depois das 04:00 não lê: a janela de 24 h já cobre boa parte de hoje e seria gravada como ontem, sem nunca ser
// relida (a primeira subida no meio do dia, ou uma nova tentativa à tarde, gravava 15:00→15:00 como "ontem").
// O laço de hora em hora tenta de novo às 01, 02 e 03 h se a primeira falhar; o dia perdido fica vazio.
func clarityTargetDay(now time.Time) (string, bool) {
	local := now.In(period.BRT)
	if local.Hour() == 0 && local.Minute() < 10 || local.Hour() >= clarityLastHour {
		return "", false
	}
	return local.AddDate(0, 0, -1).Format(period.Layout), true
}

// clarityLastHour: a partir desta hora (Brasília) a foto de 24 h já não representa o dia de ontem.
const clarityLastHour = 4

// clarityNextWait devolve quanto esperar até a próxima tentativa. Dentro da janela 00:00–00:10 BRT, dorme exatamente
// até 00:12 BRT em vez de pular 1 hora inteira.
func clarityNextWait(now time.Time) time.Duration {
	local := now.In(period.BRT)
	if local.Hour() == 0 && local.Minute() < 10 {
		target := time.Date(local.Year(), local.Month(), local.Day(), 0, 12, 0, 0, period.BRT)
		if d := target.Sub(local); d > 0 {
			return d
		}
	}
	return time.Hour
}

func startClaritySync() {
	if clarityToken() == "" || db == nil {
		return
	}
	go func() {
		time.Sleep(45 * time.Second) // deixa a API subir e o banco aquecer
		for {
			now := time.Now()
			claritySyncOnce(now)
			time.Sleep(clarityNextWait(now))
		}
	}()
}

// clarityUsedTodayDB conta quantas leituras já foram gravadas hoje (BRT) no banco para que um reinício da API
// não zere o teto diário e estoure os 10 pedidos/dia do Clarity.
func clarityUsedTodayDB(now time.Time) int {
	if db == nil {
		return 0
	}
	local := now.In(period.BRT)
	startOfDay := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, period.BRT).UnixMilli()
	var n int
	if err := db.QueryRow(`SELECT COUNT(*) FROM ClarityDay WHERE fetchedAt >= ?`, startOfDay).Scan(&n); err != nil {
		return 0
	}
	return n
}

func claritySyncOnce(now time.Time) {
	day, ok := clarityTargetDay(now)
	if !ok {
		return
	}
	have := map[string]bool{}
	rows, err := db.Query(`SELECT dimension FROM ClarityDay WHERE day = ?`, day)
	if err != nil {
		log.Printf("⚠️ Clarity: %v", err)
		return
	}
	for rows.Next() {
		var d string
		if rows.Scan(&d) == nil {
			have[d] = true
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		log.Printf("⚠️ Clarity: %v", err)
		return
	}
	rows.Close()

	today := now.In(period.BRT).Format(period.Layout)
	dbUsed := clarityUsedTodayDB(now)
	for _, dim := range clarityDims {
		if have[dim] {
			continue
		}
		claritySync.Lock()
		if claritySync.day != today {
			claritySync.day, claritySync.used, claritySync.blocked = today, dbUsed, false
		} else if dbUsed > claritySync.used {
			claritySync.used = dbUsed
		}
		if claritySync.blocked || claritySync.used >= clarityDailyBudget {
			claritySync.Unlock()
			return
		}
		claritySync.used++
		claritySync.Unlock()

		body, status, err := fetchClarity(clarityToken(), 1, dim)
		claritySync.Lock()
		claritySync.lastAt = now
		if err != nil {
			claritySync.lastErr = err.Error()
			if status == http.StatusUnauthorized || status == http.StatusForbidden || status == http.StatusTooManyRequests {
				claritySync.blocked = true
			}
			claritySync.Unlock()
			log.Printf("⚠️ Clarity (%s %q): %v", day, dim, err)
			return
		}
		claritySync.lastErr = ""
		claritySync.Unlock()
		if _, err := db.Exec(`INSERT INTO ClarityDay (day, dimension, payload, fetchedAt) VALUES (?, ?, ?, ?)
			ON DUPLICATE KEY UPDATE payload = VALUES(payload), fetchedAt = VALUES(fetchedAt)`,
			day, dim, string(body), now.UnixMilli()); err != nil {
			log.Printf("⚠️ Clarity: gravar %s %q: %v", day, dim, err)
			return
		}
	}
}

var clarityHTTP = &http.Client{Timeout: 30 * time.Second}

// fetchClarity faz um pedido à API de exportação e devolve o JSON como veio, conferido (tem de ser uma lista).
func fetchClarity(token string, days int, dim string) ([]byte, int, error) {
	q := url.Values{"numOfDays": {fmt.Sprint(days)}}
	if dim != "" {
		q.Set("dimension1", dim)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, clarityEndpoint+"?"+q.Encode(), nil)
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	res, err := clarityHTTP.Do(req)
	if err != nil {
		return nil, 0, fmt.Errorf("o Clarity não respondeu: %w", err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if res.StatusCode != http.StatusOK {
		return nil, res.StatusCode, clarityStatusError(res.StatusCode, body)
	}
	var probe []json.RawMessage
	if json.Unmarshal(body, &probe) != nil {
		return nil, res.StatusCode, errors.New("o Clarity respondeu algo que não é a lista de métricas")
	}
	return body, res.StatusCode, nil
}

func clarityStatusError(status int, body []byte) error {
	switch status {
	case http.StatusUnauthorized:
		return errors.New("o Clarity recusou o token (CLARITY_API_TOKEN inválido ou revogado)")
	case http.StatusForbidden:
		return errors.New("o token do Clarity não tem acesso à exportação de dados deste projeto")
	case http.StatusTooManyRequests:
		return errors.New("passou do limite de 10 leituras por dia do Clarity; tenta de novo amanhã")
	}
	msg := strings.TrimSpace(string(body))
	if len(msg) > 200 {
		msg = msg[:200]
	}
	return fmt.Errorf("o Clarity respondeu %d: %s", status, msg)
}

// ---- leitura pelo admin --------------------------------------------------------------------------------------------

type clarityDayRow struct {
	Day       string          `json:"day"`
	Dimension string          `json:"dimension"`
	FetchedAt time.Time       `json:"fetchedAt"`
	Data      json.RawMessage `json:"data"`
}

func handleClarity(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if clarityToken() == "" {
		writeJSON(w, http.StatusOK, map[string]any{"configured": false})
		return
	}
	now := time.Now()
	from, to, err := period.Parse(r.URL.Query(), now, period.Opts{DefaultDays: 30, MaxDays: 3700})
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	days := []clarityDayRow{}
	if db != nil {
		rows, err := db.Query(`SELECT day, dimension, payload, fetchedAt FROM ClarityDay WHERE day >= ? AND day < ? ORDER BY day`,
			from.In(period.BRT).Format(period.Layout), to.In(period.BRT).Format(period.Layout))
		if err != nil {
			log.Printf("❌ Clarity: %v", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler os dados do Clarity"})
			return
		}
		defer rows.Close()
		for rows.Next() {
			var d clarityDayRow
			var payload string
			var at int64
			if rows.Scan(&d.Day, &d.Dimension, &payload, &at) != nil || !json.Valid([]byte(payload)) {
				continue
			}
			d.Data = json.RawMessage(payload)
			d.FetchedAt = time.UnixMilli(at).UTC()
			days = append(days, d)
		}
		if err := rows.Err(); err != nil {
			log.Printf("❌ Clarity: %v", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "não consegui ler os dados do Clarity"})
			return
		}
	}
	claritySync.Lock()
	state := map[string]any{"error": claritySync.lastErr}
	if !claritySync.lastAt.IsZero() {
		state["at"] = claritySync.lastAt.UTC()
	}
	claritySync.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"configured": true,
		"from":       from.In(period.BRT).Format(period.Layout),
		"to":         to.In(period.BRT).AddDate(0, 0, -1).Format(period.Layout),
		"days":       days,
		"sync":       state,
	})
}

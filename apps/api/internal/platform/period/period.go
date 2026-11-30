// Package period é o dia e o período da API: tudo no horário de Brasília, com fim exclusivo. Antes havia um BRT fixo
// (-3h) nos links, America/Sao_Paulo no GA4, UTC no Instagram e o fuso do servidor no resto; "hoje" mudava de dia às
// 21h no Instagram.
package period

import (
	"errors"
	"fmt"
	"net/url"
	"time"
	_ "time/tzdata" // a base de fusos vai no binário: o dia não depende da imagem do servidor
)

// Layout é o formato das datas nas rotas: AAAA-MM-DD.
const Layout = "2006-01-02"

// BRT é o fuso de Brasília (America/Sao_Paulo, sem horário de verão desde 2019). Sem a base de fusos no servidor
// (imagem mínima), cai para -3h fixo, que dá o mesmo dia.
var BRT = func() *time.Location {
	if loc, err := time.LoadLocation("America/Sao_Paulo"); err == nil {
		return loc
	}
	return time.FixedZone("BRT", -3*60*60)
}()

// Day é a meia-noite (em Brasília) do dia de t no Brasil.
func Day(t time.Time) time.Time {
	y, m, d := t.In(BRT).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, BRT)
}

// CalendarUTC é o mesmo dia do calendário de t, à meia-noite UTC (o que algumas APIs pedem como "dia").
func CalendarUTC(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// Opts de uma leitura de período.
type Opts struct {
	DefaultDays int // sem from e to: os últimos N dias, hoje incluído
	MaxDays     int // 0 = sem limite
}

// Parse lê from e to (dias no Brasil; to entra) e devolve [início, fim) à meia-noite de Brasília. Um fim depois de
// hoje vira hoje. Sem from e to: os últimos DefaultDays dias, até hoje.
func Parse(q url.Values, now time.Time, o Opts) (time.Time, time.Time, error) {
	end := Day(now).AddDate(0, 0, 1) // fim exclusivo: amanhã à meia-noite, hoje entra
	f, t := q.Get("from"), q.Get("to")
	if f == "" && t == "" {
		return end.AddDate(0, 0, -o.DefaultDays), end, nil
	}
	from, err1 := time.ParseInLocation(Layout, f, BRT)
	to, err2 := time.ParseInLocation(Layout, t, BRT)
	if err1 != nil || err2 != nil {
		return time.Time{}, time.Time{}, errors.New("datas inválidas: use from e to no formato AAAA-MM-DD")
	}
	to = to.AddDate(0, 0, 1)
	if to.After(end) {
		to = end
	}
	if !from.Before(to) {
		return time.Time{}, time.Time{}, errors.New("o início do período tem de ser antes do fim (e não depois de hoje)")
	}
	if o.MaxDays > 0 && Days(from, to) > o.MaxDays {
		return time.Time{}, time.Time{}, fmt.Errorf("período longo demais: até %d dias", o.MaxDays)
	}
	return from, to, nil
}

// Days conta os dias de [from, to) (dias de calendário, à prova de mudança de fuso).
func Days(from, to time.Time) int {
	return int(to.Sub(from).Hours()/24 + 0.5)
}

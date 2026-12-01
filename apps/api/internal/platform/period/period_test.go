package period

import (
	"net/url"
	"testing"
	"time"
)

func q(s string) url.Values { v, _ := url.ParseQuery(s); return v }

func TestParse(t *testing.T) {
	now := time.Date(2026, 11, 30, 15, 0, 0, 0, BRT)
	from, to, err := Parse(q("from=2026-11-01&to=2026-11-15"), now, Opts{DefaultDays: 28, MaxDays: 92})
	if err != nil || from.Format(Layout) != "2026-11-01" || to.Format(Layout) != "2026-11-16" {
		t.Fatalf("período: %v %v %v", from, to, err)
	}
	if _, to, _ := Parse(q("from=2026-11-20&to=2026-12-31"), now, Opts{}); to.Format(Layout) != "2026-12-01" {
		t.Errorf("fim no futuro vira hoje (exclusivo amanhã): %v", to)
	}
	if from, to, _ := Parse(q(""), now, Opts{DefaultDays: 7}); Days(from, to) != 7 || to.Format(Layout) != "2026-12-01" {
		t.Errorf("padrão: %v %v", from, to)
	}
	for _, bad := range []string{"from=x&to=2026-11-01", "from=2026-11-10&to=2026-11-01", "from=2026-01-01&to=2026-11-01"} {
		if _, _, err := Parse(q(bad), now, Opts{MaxDays: 92}); err == nil {
			t.Errorf("%s deveria falhar", bad)
		}
	}
}

// Às 22h de Brasília o UTC já virou o dia seguinte; o dia continua o do Brasil.
func TestDayNoBrasil(t *testing.T) {
	late := time.Date(2026, 12, 1, 1, 0, 0, 0, time.UTC) // 30/11 22h em Brasília
	if d := Day(late); d.Format(Layout) != "2026-11-30" {
		t.Errorf("dia: %v", d)
	}
	if c := CalendarUTC(Day(late)); c.Format(time.RFC3339) != "2026-11-30T00:00:00Z" {
		t.Errorf("calendário UTC: %v", c)
	}
}

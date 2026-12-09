package newsletter

import (
	"database/sql"
	"testing"
	"time"
)

func TestParseDT(t *testing.T) {
	want := time.Date(2026, 12, 9, 13, 54, 8, 0, time.UTC)
	cases := []struct {
		name string
		raw  sql.NullString
		want time.Time
	}{
		{"sem parseTime", sql.NullString{String: "2026-12-09 13:54:08", Valid: true}, want},
		{"sem parseTime com fracao", sql.NullString{String: "2026-12-09 13:54:08.500000", Valid: true}, want.Add(500 * time.Millisecond)},
		{"com parseTime RFC3339", sql.NullString{String: "2026-12-09T13:54:08Z", Valid: true}, want},
		{"nulo", sql.NullString{}, time.Time{}},
		{"vazio", sql.NullString{String: "", Valid: true}, time.Time{}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := parseDT(tc.raw)
			if !got.Equal(tc.want) {
				t.Fatalf("parseDT(%+v) = %v, esperado %v", tc.raw, got, tc.want)
			}
		})
	}
}

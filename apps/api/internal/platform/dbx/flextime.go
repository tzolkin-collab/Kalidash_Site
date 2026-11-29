package dbx

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// FlexTime lê RFC3339 ou só a data (2026-10-05) e escreve sempre RFC3339 em UTC.
type FlexTime struct{ time.Time }

func (t *FlexTime) UnmarshalJSON(b []byte) error {
	s := strings.Trim(string(b), `"`)
	if s == "" || s == "null" {
		t.Time = time.Time{}
		return nil
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02T15:04:05", "2006-01-02"} {
		if v, err := time.Parse(layout, s); err == nil {
			t.Time = v
			return nil
		}
	}
	return fmt.Errorf("data inválida: %q", s)
}

func (t FlexTime) MarshalJSON() ([]byte, error) { return json.Marshal(t.UTC().Format(time.RFC3339)) }

// PtrTime devolve nil para a data zero (vira NULL no banco e some do JSON).
func PtrTime(t *FlexTime) any {
	if t == nil || t.IsZero() {
		return nil
	}
	return t.Time
}

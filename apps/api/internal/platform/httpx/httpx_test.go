package httpx

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-sql-driver/mysql"
)

func TestErr(t *testing.T) {
	for _, c := range []struct {
		err    error
		status int
	}{
		{&mysql.MySQLError{Number: 1062}, http.StatusConflict},
		{fmt.Errorf("funil: %w", ErrNotFound), http.StatusNotFound},
		{fmt.Errorf("versão antiga: %w", ErrConflict), http.StatusConflict},
		{errors.New("qualquer"), http.StatusInternalServerError},
	} {
		rec := httptest.NewRecorder()
		Err(rec, c.err)
		if rec.Code != c.status {
			t.Errorf("%v: status %d, queria %d", c.err, rec.Code, c.status)
		}
		var body map[string]string
		if json.Unmarshal(rec.Body.Bytes(), &body) != nil || body["error"] == "" {
			t.Errorf("%v: corpo sem error: %s", c.err, rec.Body.String())
		}
	}
}

func TestIsDuplicateKey(t *testing.T) {
	if !IsDuplicateKey(errors.New("Error 1062: Duplicate entry 'x' for key 'slug'")) || IsDuplicateKey(nil) || IsDuplicateKey(errors.New("outro")) {
		t.Fatal("IsDuplicateKey errado")
	}
}

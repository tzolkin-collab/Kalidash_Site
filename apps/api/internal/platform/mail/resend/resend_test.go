package resend

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"kalidash-logs/internal/platform/mail"
)

func TestSend(t *testing.T) {
	var got map[string]any
	var idem string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/emails" || r.Header.Get("Authorization") != "Bearer k" {
			t.Errorf("pedido errado: %s %s", r.URL.Path, r.Header.Get("Authorization"))
		}
		idem = r.Header.Get("Idempotency-Key")
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"id":"em_1"}`))
	}))
	defer srv.Close()
	c := New("k", "Kalidash <oi@kalidash.com>", "resposta@kalidash.com")
	c.BaseURL = srv.URL
	id, err := c.Send(context.Background(), mail.Message{To: []string{"a@b.com"}, Subject: "Oi", HTML: "<p>x</p>", IdempotencyKey: "job-1"})
	if err != nil || id != "em_1" || idem != "job-1" {
		t.Fatalf("id=%q err=%v idem=%q", id, err, idem)
	}
	if got["from"] != "Kalidash <oi@kalidash.com>" || got["reply_to"] != "resposta@kalidash.com" {
		t.Fatalf("corpo: %v", got)
	}
}

func TestSendErrors(t *testing.T) {
	if _, err := New("", "x@y.com", "").Send(context.Background(), mail.Message{}); !mail.Retryable(err) {
		t.Fatal("sem chave deveria ser temporário")
	}
	for status, retry := range map[int]bool{422: false, 429: true, 503: true} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(status)
			_, _ = w.Write([]byte(`{"message":"domínio não verificado"}`))
		}))
		c := New("k", "x@y.com", "")
		c.BaseURL = srv.URL
		_, err := c.Send(context.Background(), mail.Message{To: []string{"a@b.com"}})
		srv.Close()
		if err == nil || mail.Retryable(err) != retry || !strings.Contains(err.Error(), "domínio não verificado") {
			t.Errorf("%d: err=%v retry=%v", status, err, mail.Retryable(err))
		}
	}
}

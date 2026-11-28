package materials

import (
	"bytes"
	"context"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"kalidash-logs/internal/platform/storage"
)

// fakeUploader guarda o que recebeu em vez de subir para o R2.
type fakeUploader struct{ got storage.Object }

func (f *fakeUploader) Put(_ context.Context, o storage.Object) (string, error) {
	f.got = o
	return "https://cdn.teste/" + o.Key, nil
}

func uploadReq(t *testing.T, name string) *http.Request {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, _ := mw.CreateFormFile("file", name)
	fw.Write([]byte("%PDF-1.4 teste"))
	mw.Close()
	r := httptest.NewRequest(http.MethodPost, "/api/materials/upload", &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	return r
}

func TestUploadUsaDependenciasInjetadas(t *testing.T) {
	// sem uploader: 503
	w := httptest.NewRecorder()
	New(nil, Deps{}).handleMaterialUpload(w, uploadReq(t, "guia.pdf"))
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("sem R2 deveria dar 503, deu %d", w.Code)
	}

	// limite estourado: 429, e a chave é por IP
	var key string
	up := &fakeUploader{}
	mod := New(nil, Deps{Uploader: func() storage.Uploader { return up }, Allow: func(k string, _ int) bool { key = k; return false }})
	w = httptest.NewRecorder()
	mod.handleMaterialUpload(w, uploadReq(t, "guia.pdf"))
	if w.Code != http.StatusTooManyRequests || !strings.HasPrefix(key, "upload:") {
		t.Fatalf("limite: %d %q", w.Code, key)
	}

	// liberado: sobe pelo uploader falso como anexo
	mod = New(nil, Deps{Uploader: func() storage.Uploader { return up }})
	w = httptest.NewRecorder()
	mod.handleMaterialUpload(w, uploadReq(t, "Guia Completo.pdf"))
	if w.Code != http.StatusOK || !strings.HasPrefix(up.got.Key, "materiais/") || !strings.Contains(up.got.ContentDisposition, "attachment") {
		t.Fatalf("upload: %d %s %+v", w.Code, w.Body.String(), up.got)
	}
}

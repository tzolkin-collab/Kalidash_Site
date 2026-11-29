// Package storage sobe arquivos para o Cloudflare R2 (compatível com S3). Quem sobe arquivo (imagens do blog,
// arquivos dos materiais) depende só da interface Uploader; o R2 é a implementação, trocável nos testes.
package storage

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

// CacheImmutable: o nome do arquivo nunca se repete, então o navegador e a CDN guardam para sempre.
const CacheImmutable = "public, max-age=31536000, immutable"

// Object é um arquivo pronto para subir.
type Object struct {
	Key                string
	Body               []byte
	ContentType        string
	ContentDisposition string // ex.: attachment; filename="x.pdf" (vazio = abre no navegador)
	CacheControl       string // vazio = CacheImmutable
}

// Uploader sobe um arquivo e devolve a URL pública dele.
type Uploader interface {
	Put(ctx context.Context, o Object) (url string, err error)
}

// Config do R2. Endpoint troca o endereço (MinIO, S3 ou servidor de teste); vazio = R2 da conta.
type Config struct {
	AccountID, AccessKey, SecretKey, Bucket, PublicURL, Endpoint string
}

// ConfigFromEnv lê R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL e R2_ENDPOINT.
func ConfigFromEnv() Config {
	return Config{
		AccountID: os.Getenv("R2_ACCOUNT_ID"), AccessKey: os.Getenv("R2_ACCESS_KEY_ID"), SecretKey: os.Getenv("R2_SECRET_ACCESS_KEY"),
		Bucket: os.Getenv("R2_BUCKET"), PublicURL: os.Getenv("R2_PUBLIC_URL"), Endpoint: os.Getenv("R2_ENDPOINT"),
	}
}

// R2 implementa Uploader.
type R2 struct {
	client    *s3.Client
	bucket    string
	publicURL string
}

var _ Uploader = (*R2)(nil)

// New monta o R2; ok=false quando falta alguma variável (o upload fica desligado).
func New(c Config) (*R2, bool) {
	// Com Endpoint próprio a conta do R2 não é necessária.
	if (c.Endpoint == "" && c.AccountID == "") || c.AccessKey == "" || c.SecretKey == "" || c.Bucket == "" || c.PublicURL == "" {
		return nil, false
	}
	opts := s3.Options{Region: "auto", Credentials: credentials.NewStaticCredentialsProvider(c.AccessKey, c.SecretKey, "")}
	if c.Endpoint != "" {
		opts.BaseEndpoint = aws.String(c.Endpoint)
		opts.UsePathStyle = true
	} else {
		opts.BaseEndpoint = aws.String(fmt.Sprintf("https://%s.r2.cloudflarestorage.com", c.AccountID))
	}
	return &R2{client: s3.New(opts), bucket: c.Bucket, publicURL: strings.TrimSuffix(c.PublicURL, "/")}, true
}

// Put sobe o objeto e devolve a URL pública.
func (r *R2) Put(ctx context.Context, o Object) (string, error) {
	in := &s3.PutObjectInput{
		Bucket:       aws.String(r.bucket),
		Key:          aws.String(o.Key),
		Body:         bytes.NewReader(o.Body),
		ContentType:  aws.String(o.ContentType),
		CacheControl: aws.String(firstNonEmpty(o.CacheControl, CacheImmutable)),
	}
	if o.ContentDisposition != "" {
		in.ContentDisposition = aws.String(o.ContentDisposition)
	}
	if _, err := r.client.PutObject(ctx, in); err != nil {
		return "", err
	}
	return r.publicURL + "/" + o.Key, nil
}

// RandomToken devolve n bytes aleatórios em hexadecimal, para chaves que nunca se repetem.
func RandomToken(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// UniqueKey monta "<prefixo>/<agora>-<aleatório>.<ext>".
func UniqueKey(prefix, ext string) string {
	return fmt.Sprintf("%s/%d-%s.%s", strings.TrimSuffix(prefix, "/"), time.Now().UnixNano(), RandomToken(4), ext)
}

func firstNonEmpty(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

// UploadsPerMinute: limite de uploads por IP (blog e Materiais dividem a mesma cota).
const UploadsPerMinute = 30

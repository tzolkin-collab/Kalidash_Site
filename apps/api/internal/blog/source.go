package blog

// POST /api/blog/image-source {"url": "https://..."}: devolve os bytes de uma imagem já publicada para o editor de
// imagem do admin recortar. O navegador não consegue sozinho: o R2 e o Sanity não liberam CORS para o admin, e o
// canvas recusa imagem de outra origem sem CORS (antes o "Cortar" falhava calado e só mexia no enquadramento).
//
// É uma busca feita pelo servidor a pedido do usuário, então é estreita: só blog:write (POST), limite por IP, só
// http/https, nunca endereço interno (loopback, rede privada, link-local, CGNAT; conferido no IP de cada conexão,
// inclusive depois de redirecionamento, o que também barra DNS que muda de resposta), tamanho e tempo limitados e
// só imagem aceita pelo conteúdo, com o mesmo limite de pixels do upload.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/storage"
	"net"
	"net/http"
	"net/url"
	"syscall"
	"time"
)

// maxSourceBytes: a foto original pode ser maior que o limite de upload; o editor reduz antes de subir.
const maxSourceBytes = 16 << 20

var errInternalAddr = errors.New("endereço interno não permitido")

// publicIP diz se o IP é da internet pública. Variável para os testes (o servidor de teste escuta em 127.0.0.1).
var publicIP = func(ip net.IP) bool {
	if ip == nil || ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() || ip.IsMulticast() ||
		ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsInterfaceLocalMulticast() {
		return false
	}
	if v4 := ip.To4(); v4 != nil {
		if v4[0] == 0 || (v4[0] == 100 && v4[1]&0xC0 == 64) { // 0.0.0.0/8 e CGNAT 100.64.0.0/10
			return false
		}
	}
	return true
}

var sharedSourceClient = newSourceClient()

func sourceClient() *http.Client { return sharedSourceClient }

func newSourceClient() *http.Client {
	dialer := &net.Dialer{
		Timeout: 5 * time.Second,
		// Control roda com o IP já resolvido, em toda conexão (inclusive a de um redirecionamento).
		Control: func(_, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			if !publicIP(net.ParseIP(host)) {
				return errInternalAddr
			}
			return nil
		},
	}
	transport := &http.Transport{
		Proxy:                 nil, // nunca por proxy do ambiente: a conferência acima tem de valer para o destino
		DialContext:           dialer.DialContext,
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 10 * time.Second,
		MaxIdleConns:          2,
		IdleConnTimeout:       30 * time.Second,
	}
	return &http.Client{
		Transport: transport,
		Timeout:   25 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 4 {
				return errors.New("redirecionamentos demais")
			}
			if req.URL.Scheme != "http" && req.URL.Scheme != "https" {
				return errors.New("redirecionamento para esquema não permitido")
			}
			return nil
		},
	}
}

func (mod *Module) handleBlogImageSource(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
		return
	}
	if !mod.deps.Allow("image-source:"+httpx.ClientIP(r), storage.UploadsPerMinute) {
		w.Header().Set("Retry-After", "60")
		http.Error(w, "Muitas imagens abertas em pouco tempo. Tente de novo em instantes.", http.StatusTooManyRequests)
		return
	}
	var in struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 8<<10)).Decode(&in); err != nil {
		http.Error(w, "Envie {\"url\": \"...\"}.", http.StatusBadRequest)
		return
	}
	u, err := url.Parse(in.URL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
		http.Error(w, "Endereço de imagem inválido (use http ou https).", http.StatusBadRequest)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		http.Error(w, "Endereço de imagem inválido.", http.StatusBadRequest)
		return
	}
	// Sem AVIF: o editor e a API não leem; quem negocia formato (Unsplash) manda JPEG/WebP.
	req.Header.Set("Accept", "image/webp,image/jpeg,image/png,image/gif;q=0.9,*/*;q=0.1")
	req.Header.Set("User-Agent", "Kalidash-Admin-ImageEditor/1.0")
	res, err := sourceClient().Do(req)
	if err != nil {
		if errors.Is(err, errInternalAddr) {
			http.Error(w, "Esse endereço não pode ser aberto pelo servidor.", http.StatusBadRequest)
			return
		}
		http.Error(w, "O site da imagem não respondeu.", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		http.Error(w, fmt.Sprintf("O site da imagem respondeu %d.", res.StatusCode), http.StatusBadGateway)
		return
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxSourceBytes+1))
	if err != nil {
		http.Error(w, "Não foi possível ler a imagem.", http.StatusBadGateway)
		return
	}
	if len(data) > maxSourceBytes {
		http.Error(w, "A imagem passa de 16 MB.", http.StatusRequestEntityTooLarge)
		return
	}
	contentType := sniffImage(data)
	if contentType == "" {
		http.Error(w, "Esse endereço não é uma imagem JPEG, PNG, GIF ou WebP.", http.StatusUnsupportedMediaType)
		return
	}
	if err := checkDimensions(data); err != nil {
		http.Error(w, err.Error(), http.StatusRequestEntityTooLarge)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
}

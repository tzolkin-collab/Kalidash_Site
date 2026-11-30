// Package meta é o cliente único da Graph API da Meta (anúncios, Instagram e API de Conversões). Antes eram três GETs
// escritos à mão (investimento, anúncios e Instagram), cada um com o próprio envelope de erro, e a CAPI com a URL fixa
// e outra variável de versão.
package meta

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"

	"kalidash-logs/internal/platform/remote"
)

// DefaultVersion é a versão da Graph usada quando o ambiente não diz outra.
const DefaultVersion = "v26.0"

// VersionFromEnv lê a versão da Graph de um lugar só: META_GRAPH_VERSION. META_ADS_GRAPH_VERSION é o nome antigo (só
// anúncios e Instagram o liam; a CAPI lia o outro) e ainda vale, com legacy=true para a subida avisar.
func VersionFromEnv() (version string, legacy bool) {
	if v := strings.TrimSpace(os.Getenv("META_GRAPH_VERSION")); v != "" {
		return v, false
	}
	if v := strings.TrimSpace(os.Getenv("META_ADS_GRAPH_VERSION")); v != "" {
		return v, true
	}
	return DefaultVersion, false
}

// Client fala com a Graph API com o token só no cabeçalho (nunca na URL).
type Client struct {
	Base, Version, Token string
	HTTP                 *http.Client
	// MaxPages limita a paginação de Pages (0 = 100).
	MaxPages int
}

// URL monta o endereço de um caminho da Graph ("act_1/insights", "123/events").
func (c *Client) URL(path string) string {
	return fmt.Sprintf("%s/%s/%s", strings.TrimRight(c.Base, "/"), c.Version, strings.TrimPrefix(path, "/"))
}

func (c *Client) http() *http.Client {
	if c.HTTP != nil {
		return c.HTTP
	}
	return http.DefaultClient
}

// Get lê um objeto (ou uma página só de uma lista) em out.
func (c *Client) Get(ctx context.Context, path string, q url.Values, out any) error {
	u := c.URL(path)
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	var raw json.RawMessage
	if err := c.get(ctx, u, &raw); err != nil {
		return err
	}
	if json.Unmarshal(raw, out) != nil {
		return errors.New("Meta: resposta inesperada")
	}
	return nil
}

// Pages percorre uma lista paginada, chamando each para cada item de "data". Para em MaxPages com erro (lista
// incompleta), em vez de devolver só parte dos números como se fosse tudo.
func (c *Client) Pages(ctx context.Context, path string, q url.Values, each func(json.RawMessage) error) error {
	limit := c.MaxPages
	if limit <= 0 {
		limit = 100
	}
	next := c.URL(path)
	if len(q) > 0 {
		next += "?" + q.Encode()
	}
	for page := 0; next != ""; page++ {
		if page >= limit {
			return errors.New("Meta: lista incompleta, escolha um período menor")
		}
		var body struct {
			Data   []json.RawMessage `json:"data"`
			Paging struct {
				Next string `json:"next"`
			} `json:"paging"`
		}
		if err := c.get(ctx, next, &body); err != nil {
			return err
		}
		for _, item := range body.Data {
			if err := each(item); err != nil {
				return err
			}
		}
		// O token vai só no cabeçalho: tira o access_token que a Meta repete no link da próxima página.
		next = remote.WithoutQueryParam(body.Paging.Next, "access_token")
	}
	return nil
}

// get faz o GET e confere o envelope de erro da Meta antes do status HTTP (a Meta explica o erro no corpo).
func (c *Client) get(ctx context.Context, u string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return errors.New("Meta: endereço inválido")
	}
	req.Header.Set("Authorization", "Bearer "+c.Token)
	var raw json.RawMessage
	err = remote.DoJSON(c.http(), req, &raw)
	if gerr := parseError(raw); gerr != nil {
		return gerr
	}
	if err != nil {
		return fmt.Errorf("Meta: %w", err)
	}
	if json.Unmarshal(raw, out) != nil {
		return errors.New("Meta: resposta inesperada")
	}
	return nil
}

// ---- erro ----

// Kind diz o que fazer com um erro da Meta.
type Kind string

const (
	KindAuth       Kind = "auth"       // token vencido, revogado ou inválido: gerar outro
	KindPermission Kind = "permission" // falta permissão no token ou no ativo
	KindRateLimit  Kind = "rate_limit" // limite de chamadas: esperar
	KindVersion    Kind = "version"    // versão da Graph aposentada
	KindInvalid    Kind = "invalid"    // parâmetro ou métrica que não existe para aquele objeto
	KindOther      Kind = "other"
)

// Error é o erro que a Meta devolve no corpo, já classificado.
type Error struct {
	Code    int    `json:"code"`
	Subcode int    `json:"error_subcode"`
	Message string `json:"message"`
	Kind    Kind   `json:"-"`
}

func (e *Error) Error() string {
	s := fmt.Sprintf("Meta (%d): %s", e.Code, e.Message)
	if hint := e.Hint(); hint != "" {
		s += ". " + hint
	}
	return s
}

// Hint é a ação em português para quem lê o erro na tela.
func (e *Error) Hint() string {
	switch e.Kind {
	case KindAuth:
		return "O token da Meta venceu ou foi revogado: gere um novo no Gerenciador de Negócios e troque na VPS."
	case KindPermission:
		return "O token não tem a permissão para este ativo: confira as permissões e os ativos atribuídos ao usuário do sistema."
	case KindRateLimit:
		return "A Meta limitou as chamadas: espere alguns minutos e atualize."
	case KindVersion:
		return "A versão da Graph API foi aposentada: suba META_GRAPH_VERSION na VPS."
	}
	return ""
}

// KindOf classifica pelo código da Meta.
func KindOf(code, subcode int) Kind {
	switch {
	case code == 190 || code == 102 || subcode == 463 || subcode == 467:
		return KindAuth
	case code == 10 || (code >= 200 && code <= 299):
		return KindPermission
	case code == 4 || code == 17 || code == 32 || code == 613 || (code >= 80000 && code <= 80014):
		return KindRateLimit
	case code == 2635:
		return KindVersion
	case code == 100:
		return KindInvalid
	}
	return KindOther
}

// IsKind diz se err é um erro da Meta do tipo k.
func IsKind(err error, k Kind) bool {
	var me *Error
	return errors.As(err, &me) && me.Kind == k
}

func parseError(raw []byte) *Error {
	if len(raw) == 0 {
		return nil
	}
	var env struct {
		Error *Error `json:"error"`
	}
	if json.Unmarshal(raw, &env) != nil || env.Error == nil {
		return nil
	}
	env.Error.Kind = KindOf(env.Error.Code, env.Error.Subcode)
	return env.Error
}

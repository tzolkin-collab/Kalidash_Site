// Package textconf guarda textos e chaves do site que o admin edita: cada texto tem um padrão (o que o site já
// mostrava), um limite e um tipo. O admin recebe a lista (Defs) e monta a tela sozinho; o site lê os valores já
// com o padrão no lugar do que estiver em branco. Usado pelos textos do blog (internal/blog) e pelos textos dos
// formulários do site (internal/siteforms).
package textconf

import (
	"fmt"
	"math"
	"strings"
	"unicode/utf8"
)

// Tipos de texto.
const (
	Text = "text" // uma linha
	Long = "long" // várias linhas
	Bool = "bool" // liga/desliga
	Int  = "int"  // número inteiro entre Min e Max
	Href = "href" // caminho do site ("/diagnostico") ou endereço https://
)

// Def é um texto editável. Max é o limite de caracteres (Text, Long, Href) ou o maior número (Int).
type Def struct {
	Key     string `json:"key"`
	Label   string `json:"label"`
	Hint    string `json:"hint,omitempty"`
	Group   string `json:"group,omitempty"`
	Kind    string `json:"kind"`
	Max     int    `json:"max,omitempty"`
	Min     int    `json:"min,omitempty"`
	Default any    `json:"default"`
}

// Values são os valores por chave (string, bool ou int).
type Values map[string]any

// Defaults devolve os padrões de cada texto.
func Defaults(defs []Def) Values {
	out := Values{}
	for _, d := range defs {
		out[d.Key] = d.Default
	}
	return out
}

// Merge põe o que foi salvo por cima dos padrões. Texto em branco volta ao padrão; valor do tipo errado (salvo por
// uma versão antiga) também; chave que não existe mais some.
func Merge(defs []Def, saved Values) Values {
	out := Defaults(defs)
	for _, d := range defs {
		v, ok := saved[d.Key]
		if !ok {
			continue
		}
		switch d.Kind {
		case Bool:
			if b, ok := v.(bool); ok {
				out[d.Key] = b
			}
		case Int:
			if n, ok := asInt(v); ok {
				out[d.Key] = clamp(n, d.Min, d.Max)
			}
		default:
			if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
				out[d.Key] = s
			}
		}
	}
	return out
}

// Clean confere o que veio do admin: chave conhecida, tipo certo, limite de tamanho e endereço válido. Tira os
// espaços das pontas. Texto vazio é aceito (volta ao padrão na leitura). Devolve a mensagem do 1º problema.
func Clean(defs []Def, in Values) (Values, string) {
	byKey := map[string]Def{}
	for _, d := range defs {
		byKey[d.Key] = d
	}
	out := Values{}
	for k, v := range in {
		d, ok := byKey[k]
		if !ok {
			return nil, fmt.Sprintf("texto desconhecido: %q", k)
		}
		switch d.Kind {
		case Bool:
			b, ok := v.(bool)
			if !ok {
				return nil, fmt.Sprintf("%s: use ligado ou desligado", d.Label)
			}
			out[k] = b
		case Int:
			n, ok := asInt(v)
			if !ok || n < d.Min || n > d.Max {
				return nil, fmt.Sprintf("%s: use um número de %d a %d", d.Label, d.Min, d.Max)
			}
			out[k] = n
		default:
			s, ok := v.(string)
			if !ok {
				return nil, fmt.Sprintf("%s: precisa ser texto", d.Label)
			}
			s = strings.TrimSpace(s)
			if d.Kind != Long {
				s = strings.Join(strings.Fields(s), " ")
			}
			if d.Max > 0 && utf8.RuneCountInString(s) > d.Max {
				return nil, fmt.Sprintf("%s passa de %d caracteres", d.Label, d.Max)
			}
			if d.Kind == Href && s != "" && !ValidHref(s) {
				return nil, fmt.Sprintf("%s: use um caminho do site (ex.: /diagnostico) ou um endereço https://", d.Label)
			}
			out[k] = s
		}
	}
	return out, ""
}

// ValidHref aceita caminho do próprio site ("/x", nunca "//x") ou endereço http(s) com host.
func ValidHref(s string) bool {
	if strings.ContainsAny(s, " \t\n\"'<>") {
		return false
	}
	if strings.HasPrefix(s, "/") {
		return !strings.HasPrefix(s, "//")
	}
	for _, p := range []string{"https://", "http://"} {
		if strings.HasPrefix(s, p) && len(s) > len(p) && !strings.HasPrefix(s[len(p):], "/") {
			return true
		}
	}
	return false
}

// asInt aceita o número como vem do JSON (float64) ou já inteiro.
func asInt(v any) (int, bool) {
	switch n := v.(type) {
	case int:
		return n, true
	case float64:
		if n != math.Trunc(n) {
			return 0, false
		}
		return int(n), true
	}
	return 0, false
}

func clamp(n, lo, hi int) int {
	if n < lo {
		return lo
	}
	if hi > 0 && n > hi {
		return hi
	}
	return n
}

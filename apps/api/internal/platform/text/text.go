// Package text tem as funções de texto usadas por vários módulos: slug, corte por caracteres, primeiro valor
// preenchido e checagem de URL.
package text

import (
	"crypto/sha256"
	"fmt"
	"html"
	"net/url"
	"regexp"
	"strings"
)

var (
	slugInvalidChars = regexp.MustCompile(`[^a-z0-9]+`)
	slugTrim         = regexp.MustCompile(`^-+|-+$`)
	slugReplacer     = strings.NewReplacer(
		"á", "a", "à", "a", "ã", "a", "â", "a", "ä", "a", "å", "a", "ā", "a", "ă", "a", "ą", "a",
		"é", "e", "è", "e", "ê", "e", "ë", "e", "ē", "e", "ĕ", "e", "ė", "e", "ę", "e", "ě", "e",
		"í", "i", "ì", "i", "î", "i", "ï", "i", "ĩ", "i", "ī", "i", "ĭ", "i", "į", "i",
		"ó", "o", "ò", "o", "õ", "o", "ô", "o", "ö", "o", "ø", "o", "ō", "o", "ŏ", "o", "ő", "o",
		"ú", "u", "ù", "u", "û", "u", "ü", "u", "ũ", "u", "ū", "u", "ŭ", "u", "ů", "u", "ű", "u", "ų", "u",
		"ç", "c", "ć", "c", "č", "c",
		"ñ", "n", "ń", "n", "ň", "n",
		"ß", "ss", "æ", "ae", "œ", "oe", "ł", "l", "đ", "d", "ð", "d", "þ", "th", "ı", "i",
	)
)

// Slugify: minúsculas primeiro (pega maiúsculas acentuadas, "Éxito na Operação" -> "exito-na-operacao"), troca
// letras acentuadas e o resto vira hífen. Só símbolos ou alfabetos sem mapeamento viram "artigo-<hash-curto>".
func Slugify(s string) string {
	normalized := slugReplacer.Replace(strings.ToLower(s))
	res := slugTrim.ReplaceAllString(slugInvalidChars.ReplaceAllString(normalized, "-"), "")
	if res == "" {
		h := sha256.Sum256([]byte(s))
		return fmt.Sprintf("artigo-%x", h[:4])
	}
	return res
}

// Trunc corta em max caracteres (runas, não bytes).
func Trunc(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max])
}

// FirstNonEmpty devolve o primeiro valor não vazio.
func FirstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

// IsHTTPURL aceita só http(s) com host e sem espaços ou caracteres de HTML.
func IsHTTPURL(s string) bool {
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && !strings.ContainsAny(s, " \t\r\n\"<>")
}

// Render troca {{chave}} pelos valores. No HTML o valor é escapado; no assunto vai como texto (sem quebra
// de linha). Chave desconhecida vira vazio, para nunca mandar "{{nome}}" para o lead.
func Render(text string, vars map[string]string, escape bool) string {
	var b strings.Builder
	for {
		i := strings.Index(text, "{{")
		if i < 0 {
			b.WriteString(text)
			break
		}
		j := strings.Index(text[i:], "}}")
		if j < 0 {
			b.WriteString(text)
			break
		}
		b.WriteString(text[:i])
		key := strings.ToLower(strings.TrimSpace(text[i+2 : i+j]))
		val := vars[key]
		if escape {
			val = html.EscapeString(val)
		} else {
			val = strings.NewReplacer("\r", " ", "\n", " ").Replace(val)
		}
		b.WriteString(val)
		text = text[i+j+2:]
	}
	return b.String()
}

// Atoi lê um inteiro não negativo (só dígitos, até ~1 bilhão); qualquer outra coisa devolve def.
func Atoi(s string, def int) int {
	n := 0
	if s == "" {
		return def
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return def
		}
		n = n*10 + int(r-'0')
		if n > 1<<30 {
			return def
		}
	}
	return n
}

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
		"ç", "c", "ć", "c", "č", "c", "ĉ", "c", "ċ", "c",
		"ñ", "n", "ń", "n", "ň", "n", "ņ", "n",
		"ý", "y", "ÿ", "y", "ŷ", "y",
		"ś", "s", "š", "s", "ş", "s", "ŝ", "s", "ș", "s",
		"ź", "z", "ž", "z", "ż", "z",
		"ğ", "g", "ĝ", "g", "ġ", "g", "ģ", "g",
		"ř", "r", "ŕ", "r", "ť", "t", "ţ", "t", "ț", "t", "ď", "d", "ľ", "l", "ĺ", "l", "ķ", "k", "ĵ", "j", "ĥ", "h",
		"ß", "ss", "æ", "ae", "œ", "oe", "ł", "l", "đ", "d", "ð", "d", "þ", "th", "ı", "i",
	)
	utmSeparators = regexp.MustCompile(`[\s+]+`)
	utmInvalid    = regexp.MustCompile(`[^a-z0-9_-]+`)
	keySeparators = regexp.MustCompile(`[_-]+`)
)

// Fold põe em minúsculas e tira os acentos ("Promoção" -> "promocao"). É a base do slug, da convenção de UTMs e
// dos códigos dos materiais. O admin e o site têm a mesma regra (shared/lib/utm.ts e lib/utm.ts), conferida pelos
// mesmos casos de testdata/utm_vectors.json.
func Fold(s string) string {
	return slugReplacer.Replace(strings.ToLower(s))
}

// NormalizeUTM é a convenção de UTMs de docs/tracking.md, aplicada ao gravar (lead, link curto, peça): sem espaço
// nas pontas, minúsculas, sem acento, espaço ou "+" (espaço codificado na URL) viram "_" e o que não for letra,
// número, "_" ou "-" sai. "Guia de IA" -> "guia_de_ia"; "Promoção!" -> "promocao".
func NormalizeUTM(v string) string {
	return utmInvalid.ReplaceAllString(utmSeparators.ReplaceAllString(Fold(strings.TrimSpace(v)), "_"), "")
}

// CampaignKey é a identidade de uma campanha para comparar nomes vindos de lugares diferentes (o nome da campanha
// na Meta ou no Google com o utm_campaign dos leads): a convenção acima e qualquer sequência de "_" ou "-" vira um
// "_" só. "Black-Friday", "black friday" e "black_friday" -> "black_friday".
func CampaignKey(v string) string {
	return strings.Trim(keySeparators.ReplaceAllString(NormalizeUTM(v), "_"), "_")
}

// SplitName separa o primeiro nome do resto ("Ana Maria Souza" -> "Ana", "Maria Souza"). É a regra de
// {{primeiro_nome}} nos e-mails, do firstname do HubSpot e do contato no Resend.
func SplitName(name string) (first, rest string) {
	parts := strings.Fields(name)
	if len(parts) == 0 {
		return "", ""
	}
	return parts[0], strings.Join(parts[1:], " ")
}

// Slugify: minúsculas primeiro (pega maiúsculas acentuadas, "Éxito na Operação" -> "exito-na-operacao"), troca
// letras acentuadas e o resto vira hífen. Só símbolos ou alfabetos sem mapeamento viram "artigo-<hash-curto>".
func Slugify(s string) string {
	normalized := Fold(s)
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
// de linha). Chave desconhecida vira vazio, para nunca mandar "{{nome}}" para o lead. Marcadores com três chaves
// ({{{RESEND_UNSUBSCRIBE_URL}}}, {{{FIRST_NAME|}}}) são do Resend e passam intactos: antes viravam "}" e o link de
// descadastro saía quebrado.
func Render(text string, vars map[string]string, escape bool) string {
	var b strings.Builder
	for {
		i := strings.Index(text, "{{")
		if i < 0 {
			b.WriteString(text)
			break
		}
		if strings.HasPrefix(text[i:], "{{{") {
			if k := strings.Index(text[i:], "}}}"); k >= 0 {
				b.WriteString(text[:i+k+3])
				text = text[i+k+3:]
				continue
			}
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
			if isURLAttrContext(b.String()) {
				val = sanitizeAttrURL(val)
			}
			val = html.EscapeString(val)
		} else {
			val = strings.NewReplacer("\r", " ", "\n", " ").Replace(val)
		}
		b.WriteString(val)
		text = text[i+j+2:]
	}
	return b.String()
}

// isURLAttrContext detecta se o ponto atual do HTML acabou de abrir um atributo href="..." ou src="...".
func isURLAttrContext(prefix string) bool {
	s := strings.TrimRight(prefix, " \t\r\n")
	if len(s) == 0 {
		return false
	}
	if last := s[len(s)-1]; last == '"' || last == '\'' {
		s = strings.TrimRight(s[:len(s)-1], " \t\r\n")
	}
	if len(s) == 0 || s[len(s)-1] != '=' {
		return false
	}
	s = strings.ToLower(strings.TrimRight(s[:len(s)-1], " \t\r\n"))
	for _, attr := range []string{"href", "src"} {
		if strings.HasSuffix(s, attr) {
			if len(s) == len(attr) {
				return true
			}
			prev := s[len(s)-len(attr)-1]
			if prev == ' ' || prev == '\t' || prev == '\n' || prev == '\r' || prev == '<' {
				return true
			}
		}
	}
	return false
}

// sanitizeAttrURL bloqueia esquemas executáveis (javascript:, vbscript:, data:) em href/src de e-mails.
func sanitizeAttrURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	// Remove caracteres de controle/espaços usados para ofuscar "java\tscript:".
	var clean strings.Builder
	for _, r := range trimmed {
		if r > 0x20 && r != 0x7f {
			clean.WriteRune(r)
		}
	}
	low := strings.ToLower(clean.String())
	if strings.HasPrefix(low, "javascript:") || strings.HasPrefix(low, "vbscript:") || strings.HasPrefix(low, "data:") {
		return ""
	}
	return raw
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

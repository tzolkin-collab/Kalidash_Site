package siteforms

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Field é uma pergunta do formulário. A ordem da lista é a ordem no site.
type Field struct {
	Key         string `json:"key"`
	Type        string `json:"type"`
	Label       string `json:"label"`
	Placeholder string `json:"placeholder,omitempty"`
	// Error: a mensagem quando a pessoa não responde (ou responde num formato que não serve).
	Error string `json:"error,omitempty"`
	// Short: o nome da pergunta na mensagem do lead ("Empresa: Kalidash"). Vazio = o próprio texto da pergunta.
	Short    string   `json:"short,omitempty"`
	Required bool     `json:"required"`
	Hidden   bool     `json:"hidden"`
	Options  []string `json:"options,omitempty"`
	// Step: a etapa onde a pergunta aparece (1 em diante), nos formulários em etapas.
	Step int `json:"step,omitempty"`
	// Só na leitura: Core = o envio precisa deste campo; Custom = pergunta criada no admin.
	Core   bool `json:"core,omitempty"`
	Custom bool `json:"custom,omitempty"`
}

const (
	maxFields  = 30
	maxOptions = 30
)

var customKeyRe = regexp.MustCompile(`^q_[a-z0-9]{4,16}$`)

func withOptions(t string) bool {
	return t == TypeSelect || t == TypeRadio || t == TypeCheckboxes
}

func validType(t string) bool {
	for _, ft := range FieldTypes {
		if ft.ID == t {
			return true
		}
	}
	return false
}

func newCustomKey() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return "q_" + hex.EncodeToString(b)
}

// mergeFields monta a lista que vale: a salva (na ordem dela) com as regras do catálogo por cima. Campo do
// catálogo que não está na lista salva entra no fim, como no padrão (é assim que um campo novo do código aparece);
// campo do envio (Core) nunca some, nunca fica escondido nem opcional e não muda de tipo.
func mergeFields(def Definition, saved []Field) []Field {
	defaults := map[string]Field{}
	for _, f := range def.Fields {
		defaults[f.Key] = f
	}
	out := []Field{}
	seen := map[string]bool{}
	if saved == nil {
		saved = def.Fields
	}
	for _, f := range saved {
		if seen[f.Key] {
			continue
		}
		d, isDefault := defaults[f.Key]
		switch {
		case isDefault:
			f.Custom = false
			if f.Error == "" {
				f.Error = d.Error
			}
		case def.AllowCustom && customKeyRe.MatchString(f.Key):
			f.Custom = true
		default:
			continue
		}
		if !validType(f.Type) {
			f.Type = TypeText
			if isDefault {
				f.Type = d.Type
			}
		}
		out = append(out, applyRules(def, f, d))
		seen[f.Key] = true
	}
	for _, d := range def.Fields {
		if !seen[d.Key] {
			out = append(out, applyRules(def, d, d))
		}
	}
	return out
}

// applyRules aplica o que não depende de quem editou: campos do envio e etapa dentro do formulário.
func applyRules(def Definition, f, d Field) Field {
	f.Core = def.isCore(f.Key)
	if f.Core {
		f.Type, f.Required, f.Hidden = d.Type, true, false
		if strings.TrimSpace(f.Label) == "" {
			f.Label = d.Label
		}
	}
	if def.Steps > 1 {
		if f.Step < 1 || f.Step > def.Steps {
			f.Step = max(1, min(def.Steps, d.Step))
		}
	} else {
		f.Step = 0
	}
	if !withOptions(f.Type) {
		f.Options = nil
	}
	return f
}

func tooLong(s string, n int) bool { return utf8.RuneCountInString(s) > n }

// cleanFields confere a lista que veio do admin e devolve a mensagem do 1º problema. Pergunta nova sem chave ganha
// uma (q_ + letras aleatórias).
func cleanFields(def Definition, in []Field) ([]Field, string) {
	if len(in) > maxFields {
		return nil, fmt.Sprintf("no máximo %d perguntas por formulário", maxFields)
	}
	defaults := map[string]bool{}
	for _, f := range def.Fields {
		defaults[f.Key] = true
	}
	out := make([]Field, 0, len(in))
	seen := map[string]bool{}
	for i, f := range in {
		f.Key = strings.TrimSpace(f.Key)
		f.Label = strings.TrimSpace(f.Label)
		f.Placeholder = strings.TrimSpace(f.Placeholder)
		f.Error = strings.TrimSpace(f.Error)
		f.Short = strings.TrimSpace(f.Short)
		f.Core, f.Custom = false, false
		name := f.Label
		if name == "" {
			name = fmt.Sprintf("a pergunta %d", i+1)
		}
		if f.Key == "" {
			f.Key = newCustomKey()
		}
		if !defaults[f.Key] {
			if !def.AllowCustom {
				return nil, "este formulário não aceita perguntas novas (as respostas não teriam para onde ir)"
			}
			if !customKeyRe.MatchString(f.Key) {
				return nil, fmt.Sprintf("campo desconhecido: %q", f.Key)
			}
			if f.Label == "" && f.Short == "" {
				return nil, fmt.Sprintf("a pergunta %d está sem texto", i+1)
			}
		}
		if seen[f.Key] {
			return nil, fmt.Sprintf("o campo %q aparece duas vezes", f.Key)
		}
		seen[f.Key] = true
		if !validType(f.Type) {
			return nil, fmt.Sprintf("%s: tipo de campo inválido (%q)", name, f.Type)
		}
		switch {
		case tooLong(f.Label, 200):
			return nil, fmt.Sprintf("%s: o texto da pergunta passa de 200 caracteres", name)
		case tooLong(f.Placeholder, 160):
			return nil, fmt.Sprintf("%s: o exemplo dentro do campo passa de 160 caracteres", name)
		case tooLong(f.Error, 160):
			return nil, fmt.Sprintf("%s: a mensagem de erro passa de 160 caracteres", name)
		case tooLong(f.Short, 60):
			return nil, fmt.Sprintf("%s: o nome no CRM passa de 60 caracteres", name)
		}
		if withOptions(f.Type) {
			opts := []string{}
			dup := map[string]bool{}
			for _, o := range f.Options {
				o = strings.Join(strings.Fields(o), " ")
				if o == "" || dup[strings.ToLower(o)] {
					continue
				}
				if tooLong(o, 120) {
					return nil, fmt.Sprintf("%s: a opção %q passa de 120 caracteres", name, o)
				}
				dup[strings.ToLower(o)] = true
				opts = append(opts, o)
			}
			if len(opts) == 0 {
				return nil, fmt.Sprintf("%s: escreva pelo menos uma opção", name)
			}
			if len(opts) > maxOptions {
				return nil, fmt.Sprintf("%s: no máximo %d opções", name, maxOptions)
			}
			f.Options = opts
		} else {
			f.Options = nil
		}
		if def.Steps > 1 && (f.Step < 1 || f.Step > def.Steps) {
			return nil, fmt.Sprintf("%s: escolha uma etapa de 1 a %d", name, def.Steps)
		}
		out = append(out, f)
	}
	return out, ""
}

// emptyStep devolve a 1ª etapa sem nenhuma pergunta à mostra (0 = todas têm), para não sair uma etapa em branco.
func emptyStep(def Definition, fields []Field) int {
	if def.Steps < 2 {
		return 0
	}
	has := make([]bool, def.Steps+1)
	for _, f := range fields {
		if !f.Hidden && f.Step >= 1 && f.Step <= def.Steps {
			has[f.Step] = true
		}
	}
	for s := 1; s <= def.Steps; s++ {
		if !has[s] {
			return s
		}
	}
	return 0
}

// visible é o que o site recebe: só as perguntas à mostra.
func visible(fields []Field) []Field {
	out := []Field{}
	for _, f := range fields {
		if !f.Hidden {
			out = append(out, f)
		}
	}
	return out
}

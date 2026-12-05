package siteforms

import (
	"regexp"
	"strconv"

	"kalidash-logs/internal/platform/textconf"
)

// MaxSteps é o máximo de etapas de um formulário em etapas.
const MaxSteps = 6

var stepKeyRe = regexp.MustCompile(`^step(\d+)(Title|Text)$`)

// withSteps devolve o formulário com n etapas (só nos que aceitam, StepsEditable): os textos "Etapa N: título/texto"
// acompanham a quantidade. Etapa nova nasce com o título "Etapa N" e sem texto. Fora da faixa ou sem mudança, devolve
// o próprio formulário. Pode ser chamada de novo sobre o resultado.
func withSteps(def Definition, n int) Definition {
	if !def.StepsEditable || n < 1 || n > MaxSteps || n == def.Steps {
		return def
	}
	defs := make([]textconf.Def, 0, len(def.TextDefs)+2*n)
	have := map[string]bool{}
	last := -1
	for _, d := range def.TextDefs {
		if m := stepKeyRe.FindStringSubmatch(d.Key); m != nil {
			if i, _ := strconv.Atoi(m[1]); i > n {
				continue
			}
			last = len(defs)
		}
		have[d.Key] = true
		defs = append(defs, d)
	}
	extra := []textconf.Def{}
	for i := 1; i <= n; i++ {
		s := strconv.Itoa(i)
		if !have["step"+s+"Title"] {
			extra = append(extra, textconf.Def{Key: "step" + s + "Title", Group: gSteps, Label: "Etapa " + s + ": título", Kind: textconf.Text, Max: 100, Default: "Etapa " + s})
		}
		if !have["step"+s+"Text"] {
			extra = append(extra, textconf.Def{Key: "step" + s + "Text", Group: gSteps, Label: "Etapa " + s + ": texto", Kind: textconf.Long, Max: 300, Default: ""})
		}
	}
	out := make([]textconf.Def, 0, len(defs)+len(extra))
	out = append(out, defs[:last+1]...)
	out = append(out, extra...)
	out = append(out, defs[last+1:]...)
	def.Steps, def.TextDefs = n, out
	return def
}

package siteforms

import "kalidash-logs/internal/platform/textconf"

// Catálogo dos formulários que o site desenha (levantamento de 02/12). Os padrões são o que o site já mostrava
// antes desta configuração existir; apps/site/src/lib/siteForms.ts repete os mesmos valores para quando a API não
// responde. Ficaram de fora, de propósito:
//   - o formulário de diagnóstico da home (apps/site/src/app/home/DiagnosticoForm.tsx): não aparece em nenhuma
//     página (os botões da home levam para /diagnostico);
//   - os formulários das páginas dos clientes (connect.js), que ficam no site de cada cliente e são rastreados em
//     Projetos conectados.

// Tipos de campo.
const (
	TypeText       = "text"
	TypeEmail      = "email"
	TypeTel        = "tel"
	TypeNumber     = "number"
	TypeTextarea   = "textarea"
	TypeSelect     = "select"
	TypeRadio      = "radio"
	TypeCheckboxes = "checkboxes"
)

// FieldTypes são os tipos aceitos, com o nome que o admin mostra.
var FieldTypes = []struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}{
	{TypeText, "Texto curto"}, {TypeTextarea, "Texto longo"}, {TypeEmail, "E-mail"}, {TypeTel, "Telefone"},
	{TypeNumber, "Número"}, {TypeSelect, "Lista suspensa (escolhe uma)"}, {TypeRadio, "Botões (escolhe um)"},
	{TypeCheckboxes, "Caixinhas (escolhe várias)"},
}

// Definition é um formulário do site.
type Definition struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Group: o lugar do site onde o formulário aparece (o admin separa a lista por ele).
	Group string `json:"group"`
	// Base: nos formulários criados no admin, o formulário do catálogo de onde vêm as regras e os textos padrão.
	Base string `json:"base,omitempty"`
	// Removable: formulário criado no admin (dá para renomear e excluir). Os do catálogo só voltam ao padrão.
	Removable bool     `json:"removable,omitempty"`
	Where     string   `json:"where"`
	Pages     []string `json:"pages"`
	// Steps: quantas etapas o formulário tem (0 = uma tela só). Cada campo diz a sua.
	Steps int `json:"steps"`
	// StepsEditable: o admin pode mudar a quantidade de etapas (de 1 a MaxSteps); o que vale fica em stored.Steps.
	StepsEditable bool `json:"stepsEditable,omitempty"`
	// AllowCustom: aceita perguntas novas. As respostas ficam com o lead (ou com a inscrição, na newsletter).
	AllowCustom bool `json:"allowCustom"`
	// Core: campos que o envio precisa (a API confere): não somem, não ficam opcionais e não mudam de tipo.
	Core []string `json:"core"`
	// Destination: para onde vão as respostas, em uma frase.
	Destination string `json:"destination"`
	// EditedElsewhere: o que deste formulário se edita em outra tela (título, botão...).
	EditedElsewhere *Elsewhere     `json:"editedElsewhere,omitempty"`
	Fields          []Field        `json:"-"`
	TextDefs        []textconf.Def `json:"-"`
}

// Lugares do site (Definition.Group).
const (
	GroupDiagnostico = "diagnostico"
	GroupBlog        = "blog"
	GroupMateriais   = "materiais"
)

// BaseMaterial é o formulário "Material": o padrão dos materiais e a base dos formulários criados no admin.
const BaseMaterial = "material"

// Regra "quem já deixou os dados não preenche de novo" (formulários de material; stored.Skip).
const (
	SkipOff     = ""        // sempre pede os dados
	SkipFull    = "full"    // pula para quem já deixou nome, e-mail e WhatsApp em outro formulário do site
	SkipContact = "contact" // pula também para quem só deixou nome e e-mail (inscrição no blog)
)

// Elsewhere aponta para a tela do admin onde ficam os outros textos do formulário.
type Elsewhere struct {
	Label string `json:"label"`
	Path  string `json:"path"`
}

func (d Definition) isCore(key string) bool {
	for _, k := range d.Core {
		if k == key {
			return true
		}
	}
	return false
}

const (
	gEditorial = "Painel ao lado do formulário"
	gSteps     = "Etapas"
	gButtons   = "Botões e mensagens"
	gSuccess   = "Depois do envio"
	gScreen    = "Textos da tela"
)

// contactFields: nome, e-mail e WhatsApp, os campos que todo lead do site precisa (a API confere os três).
func contactFields(step int) []Field {
	return []Field{
		{Key: "name", Type: TypeText, Step: step, Required: true, Label: "Nome e sobrenome", Placeholder: "Seu nome completo", Error: "Informe seu nome e sobrenome."},
		{Key: "email", Type: TypeEmail, Step: step, Required: true, Label: "E-mail corporativo", Placeholder: "voce@suaempresa.com.br", Error: "Informe um e-mail corporativo válido."},
		{Key: "phone", Type: TypeTel, Step: step, Required: true, Label: "WhatsApp com DDD", Placeholder: "(11) 99999-9999", Error: "Informe o WhatsApp com DDD (mínimo 10 dígitos)."},
	}
}

var diagnosticoGoals = []string{
	"Capacitar meu time em IA",
	"Estruturar uma agenda de IA e eficiência",
	"Acompanhar uma transformação em andamento",
	"Transformar um processo ou operação",
	"Conhecer a Kalidash",
}

// Catalog são os formulários, na ordem do admin.
var Catalog = []Definition{
	{
		ID:            "diagnostico",
		Group:         GroupDiagnostico,
		Name:          "Diagnóstico",
		Where:         "Na página /diagnostico, em 3 etapas. Quem clica em \"Diagnóstico\" no menu, na home ou no fim de um artigo cai aqui.",
		Pages:         []string{"/diagnostico"},
		Steps:         3,
		StepsEditable: true,
		AllowCustom:   true,
		Core:          []string{"name", "email", "phone"},
		Destination:   "Cada envio vira um lead em Leads (origem \"site-pagina-diagnostico\") e conta como conversão nos anúncios da Meta e no Google Analytics. Nome, e-mail e WhatsApp viram o contato do lead; as outras respostas aparecem no lead, em \"Respostas do formulário\".",
		Fields: append(contactFields(1), []Field{
			{Key: "company", Type: TypeText, Step: 2, Required: true, Label: "Nome da empresa", Placeholder: "Ex: Kalidash Tecnologia", Error: "Informe o nome da empresa.", Short: "Empresa"},
			{Key: "role", Type: TypeText, Step: 2, Required: true, Label: "Seu cargo", Placeholder: "Ex: Diretor de Operações / Head de TI", Error: "Informe o seu cargo.", Short: "Cargo"},
			{Key: "teamSize", Type: TypeText, Step: 2, Required: true, Label: "Nº de pessoas na equipe ou operação", Placeholder: "Ex: 15 pessoas (ou 50 a 100)", Error: "Informe o tamanho da equipe/operação.", Short: "Colaboradores na operação"},
			{Key: "goals", Type: TypeCheckboxes, Step: 3, Required: true, Label: "", Options: diagnosticoGoals, Error: "Selecione pelo menos um objetivo.", Short: "Objetivos"},
			{Key: "challenge", Type: TypeTextarea, Step: 3, Required: false, Label: "Conte um pouco sobre o momento ou principal desafio", Placeholder: "Ex: Queremos reduzir gargalos de atendimento e automatizar relatórios manuais...", Short: "Desafio informado"},
		}...),
		TextDefs: []textconf.Def{
			{Key: "eyebrow", Group: gEditorial, Label: "Frase pequena acima do título", Kind: textconf.Text, Max: 60, Default: "Diagnóstico Operacional"},
			{Key: "title", Group: gEditorial, Label: "Título", Kind: textconf.Text, Max: 140, Default: "Existe uma oportunidade de eficiência na sua operação."},
			{Key: "lead", Group: gEditorial, Label: "Texto", Kind: textconf.Long, Max: 400, Default: "Conte um pouco sobre o momento da sua empresa e vamos entender o desafio antes de propor qualquer solução."},
			{Key: "whatsappDirect", Group: gEditorial, Label: "Texto do link para o WhatsApp", Kind: textconf.Text, Max: 80, Default: "Prefere falar direto? Iniciar WhatsApp"},
			{Key: "step1Title", Group: gSteps, Label: "Etapa 1: título", Kind: textconf.Text, Max: 100, Default: "Seus dados de contato"},
			{Key: "step1Text", Group: gSteps, Label: "Etapa 1: texto", Kind: textconf.Long, Max: 300, Default: "Informe onde podemos enviar o diagnóstico e alinhar os próximos passos da sua operação."},
			{Key: "step2Title", Group: gSteps, Label: "Etapa 2: título", Kind: textconf.Text, Max: 100, Default: "Sobre a sua operação"},
			{Key: "step2Text", Group: gSteps, Label: "Etapa 2: texto", Kind: textconf.Long, Max: 300, Default: "Entendemos o porte e o contexto da sua empresa antes de qualquer conversa."},
			{Key: "step3Title", Group: gSteps, Label: "Etapa 3: título", Kind: textconf.Text, Max: 100, Default: "O que sua empresa busca hoje?"},
			{Key: "step3Text", Group: gSteps, Label: "Etapa 3: texto", Kind: textconf.Long, Max: 300, Default: "Selecione as frentes de inteligência e processos prioritárias para o seu momento."},
			{Key: "next", Group: gButtons, Label: "Botão para ir à próxima etapa", Kind: textconf.Text, Max: 40, Default: "Continuar"},
			{Key: "back", Group: gButtons, Label: "Botão para voltar uma etapa", Kind: textconf.Text, Max: 40, Default: "Voltar"},
			{Key: "submit", Group: gButtons, Label: "Botão de enviar", Kind: textconf.Text, Max: 50, Default: "Solicitar diagnóstico"},
			{Key: "sending", Group: gButtons, Label: "Botão enquanto envia", Kind: textconf.Text, Max: 50, Default: "Enviando solicitação…"},
			{Key: "error", Group: gButtons, Label: "Aviso se o envio falhar", Kind: textconf.Long, Max: 240, Default: "Não foi possível enviar sua solicitação no momento. Por favor, tente novamente ou fale pelo WhatsApp."},
			{Key: "successTitle", Group: gSuccess, Label: "Título", Kind: textconf.Text, Max: 120, Default: "Solicitação enviada com sucesso!"},
			{Key: "successText", Group: gSuccess, Label: "Texto", Hint: "Use **assim** para negrito.", Kind: textconf.Long, Max: 400, Default: "Nossa equipe entrará em contato em até **24 horas úteis** para confirmar os detalhes e agendar a sessão de diagnóstico."},
			{Key: "successHome", Group: gSuccess, Label: "Botão de voltar ao início", Kind: textconf.Text, Max: 40, Default: "Voltar para o início"},
			{Key: "successWhatsapp", Group: gSuccess, Label: "Botão do WhatsApp", Kind: textconf.Text, Max: 40, Default: "Falar agora no WhatsApp"},
		},
	},
	{
		ID:              "newsletter",
		Group:           GroupBlog,
		Name:            "Inscrição na newsletter",
		Where:           "Nos quatro pontos do blog que pedem o e-mail (topo e fim de cada artigo, fim da página /blog e o banner \"Material gratuito\" dos artigos) e em cada bloco \"Formulário\" colocado no meio de um artigo pelo editor.",
		Pages:           []string{"/blog"},
		Core:            []string{"name", "email"},
		AllowCustom:     true,
		Destination:     "Não vira lead: a pessoa entra na lista da newsletter (Newsletter > Inscritos), com o ponto de onde se inscreveu e as respostas das perguntas novas. No banner \"Material gratuito\", o material abre logo depois.",
		EditedElsewhere: &Elsewhere{Label: "O título, o texto, o botão e o liga/desliga de cada ponto ficam em Newsletter > CTAs do site.", Path: "/newsletter"},
		Fields: []Field{
			{Key: "name", Type: TypeText, Required: true, Label: "Nome e sobrenome", Placeholder: "Nome e sobrenome", Error: "Informe nome e sobrenome."},
			{Key: "email", Type: TypeEmail, Required: true, Label: "E-mail corporativo", Placeholder: "voce@empresa.com.br", Error: "Informe um e-mail válido."},
		},
		TextDefs: []textconf.Def{
			{Key: "sending", Group: gButtons, Label: "Botão enquanto envia", Kind: textconf.Text, Max: 40, Default: "Enviando…"},
			{Key: "error", Group: gButtons, Label: "Aviso se o envio falhar", Kind: textconf.Long, Max: 200, Default: "Não deu para concluir agora. Tente de novo em instantes."},
			{Key: "note", Group: gButtons, Label: "Frase abaixo do botão", Hint: "Escreva {privacidade} onde deve entrar o link da Política de Privacidade.", Kind: textconf.Long, Max: 240, Default: "Sem spam; você sai quando quiser. Veja a {privacidade}."},
			{Key: "privacyLabel", Group: gButtons, Label: "Texto do link de privacidade", Kind: textconf.Text, Max: 60, Default: "Política de Privacidade"},
		},
	},
	{
		ID:              "material-codigo",
		Group:           GroupMateriais,
		Name:            "Código do material",
		Where:           "Na página /materiais, onde a pessoa digita o código que viu no vídeo, no post ou na aula.",
		Pages:           []string{"/materiais"},
		Core:            []string{"code"},
		Destination:     "Não guarda nada. Só confere o código e abre o material certo.",
		EditedElsewhere: &Elsewhere{Label: "O título, o texto e o botão desta tela ficam em Materiais > Tela de código.", Path: "/materiais"},
		Fields: []Field{
			{Key: "code", Type: TypeText, Required: true, Label: "Código", Placeholder: "Seu código"},
		},
		TextDefs: []textconf.Def{
			{Key: "eyebrow", Group: gScreen, Label: "Frase pequena acima do título", Kind: textconf.Text, Max: 60, Default: "Materiais Kalidash"},
			{Key: "eyebrowLocked", Group: gScreen, Label: "Frase pequena acima do título, vindo de um material", Hint: "Aparece quando a pessoa abriu o link de um material com código e foi mandada para cá.", Kind: textconf.Text, Max: 60, Default: "Material com código"},
			{Key: "sending", Group: gButtons, Label: "Botão enquanto confere o código", Kind: textconf.Text, Max: 40, Default: "Conferindo…"},
		},
	},
	{
		// Formulário dos materiais (internal/materials, "Pedir dados antes de abrir"). Mesmo destino do Diagnóstico.
		ID:              "material",
		Group:           GroupMateriais,
		Name:            "Material",
		Where:           "Na página de cada material (/materiais/...), antes do conteúdo, quando o material está com \"Pedir dados antes de abrir\" ligado e não tem outro formulário escolhido. No material com código, aparece depois que a pessoa digita o código.",
		Pages:           []string{"/materiais"},
		AllowCustom:     true,
		Core:            []string{"name", "email", "phone"},
		Destination:     "Cada envio vira um lead em Leads (origem \"site-material-\" mais o endereço do material) e conta como conversão nos anúncios da Meta e no Google Analytics. O material abre na hora, e quem já preencheu não vê o formulário de novo naquele navegador. As respostas das perguntas que você criar aparecem no lead, em \"Respostas do formulário\".",
		EditedElsewhere: &Elsewhere{Label: "Para ligar, desligar ou trocar o formulário de um material, abra o material em Materiais e use \"Pedir dados antes de abrir\".", Path: "/materiais"},
		Fields:          contactFields(0),
		TextDefs: []textconf.Def{
			{Key: "eyebrow", Group: gScreen, Label: "Frase pequena acima do título", Kind: textconf.Text, Max: 60, Default: "Material gratuito"},
			{Key: "title", Group: gScreen, Label: "Título", Kind: textconf.Text, Max: 140, Default: "Preencha para abrir o material"},
			{Key: "text", Group: gScreen, Label: "Texto", Kind: textconf.Long, Max: 400, Default: "Deixe seus dados e o material abre na hora, aqui mesmo."},
			{Key: "submit", Group: gButtons, Label: "Botão de enviar", Kind: textconf.Text, Max: 50, Default: "Abrir o material"},
			{Key: "sending", Group: gButtons, Label: "Botão enquanto envia", Kind: textconf.Text, Max: 50, Default: "Abrindo…"},
			{Key: "error", Group: gButtons, Label: "Aviso se o envio falhar", Kind: textconf.Long, Max: 240, Default: "Não deu para enviar agora. Tente de novo em instantes."},
			{Key: "note", Group: gButtons, Label: "Frase abaixo do botão", Hint: "Escreva {privacidade} onde deve entrar o link da Política de Privacidade.", Kind: textconf.Long, Max: 240, Default: "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}."},
			{Key: "privacyLabel", Group: gButtons, Label: "Texto do link de privacidade", Kind: textconf.Text, Max: 60, Default: "Política de Privacidade"},
		},
	},
}

// customDef monta a definição de um formulário criado no admin: as regras e os textos padrão do "Material", com o
// nome que a pessoa deu.
func customDef(id, name string) Definition {
	def, _ := Find(BaseMaterial)
	def.ID, def.Name, def.Base, def.Removable = id, name, BaseMaterial, true
	def.Where = "Na página dos materiais em que você escolher este formulário (Materiais, abrir o material, \"Formulário\")."
	def.EditedElsewhere = &Elsewhere{Label: "Para usar este formulário, abra o material em Materiais e escolha em \"Formulário\".", Path: "/materiais"}
	return def
}

// materialKind: formulário que abre material (o padrão ou um criado no admin). Só eles têm a regra de pular.
func (d Definition) materialKind() bool { return d.ID == BaseMaterial || d.Base == BaseMaterial }

// Find devolve o formulário do catálogo.
func Find(id string) (Definition, bool) {
	for _, d := range Catalog {
		if d.ID == id {
			return d, true
		}
	}
	return Definition{}, false
}

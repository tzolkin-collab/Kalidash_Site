import type { SiteFormView } from "../lib/forms";

// Formulários de exemplo para o admin sem API (VITE_SEED_DEMO=1): o mesmo formato que GET /api/forms devolve.
// Só entram na tela quando a API não responde; o que a pessoa salva fica na memória da aba.
export const DEMO_FORMS: SiteFormView[] = [
  {
    "id": "diagnostico",
    "stepsEditable": true,
    "name": "Diagnóstico",
    "group": "diagnostico",
    "where": "Na página /diagnostico, em 3 etapas. Quem clica em \"Diagnóstico\" no menu, na home ou no fim de um artigo cai aqui.",
    "pages": [
      "/diagnostico"
    ],
    "steps": 3,
    "allowCustom": true,
    "core": [
      "name",
      "email",
      "phone"
    ],
    "destination": "Cada envio vira um lead em Leads (origem \"site-pagina-diagnostico\") e conta como conversão nos anúncios da Meta e no Google Analytics. Nome, e-mail e WhatsApp viram o contato do lead; as outras respostas aparecem no lead, em \"Respostas do formulário\".",
    "fields": [
      {
        "key": "name",
        "type": "text",
        "label": "Nome e sobrenome",
        "placeholder": "Seu nome completo",
        "error": "Informe seu nome e sobrenome.",
        "required": true,
        "hidden": false,
        "step": 1,
        "core": true
      },
      {
        "key": "email",
        "type": "email",
        "label": "E-mail corporativo",
        "placeholder": "voce@suaempresa.com.br",
        "error": "Informe um e-mail corporativo válido.",
        "required": true,
        "hidden": false,
        "step": 1,
        "core": true
      },
      {
        "key": "phone",
        "type": "tel",
        "label": "WhatsApp com DDD",
        "placeholder": "(11) 99999-9999",
        "error": "Informe o WhatsApp com DDD (mínimo 10 dígitos).",
        "required": true,
        "hidden": false,
        "step": 1,
        "core": true
      },
      {
        "key": "company",
        "type": "text",
        "label": "Nome da empresa",
        "placeholder": "Ex: Kalidash Tecnologia",
        "error": "Informe o nome da empresa.",
        "short": "Empresa",
        "required": true,
        "hidden": false,
        "step": 2
      },
      {
        "key": "role",
        "type": "text",
        "label": "Seu cargo",
        "placeholder": "Ex: Diretor de Operações / Head de TI",
        "error": "Informe o seu cargo.",
        "short": "Cargo",
        "required": true,
        "hidden": false,
        "step": 2
      },
      {
        "key": "teamSize",
        "type": "text",
        "label": "Nº de pessoas na equipe ou operação",
        "placeholder": "Ex: 15 pessoas (ou 50 a 100)",
        "error": "Informe o tamanho da equipe/operação.",
        "short": "Colaboradores na operação",
        "required": true,
        "hidden": false,
        "step": 2
      },
      {
        "key": "goals",
        "type": "checkboxes",
        "label": "",
        "error": "Selecione pelo menos um objetivo.",
        "short": "Objetivos",
        "required": true,
        "hidden": false,
        "options": [
          "Capacitar meu time em IA",
          "Estruturar uma agenda de IA e eficiência",
          "Acompanhar uma transformação em andamento",
          "Transformar um processo ou operação",
          "Conhecer a Kalidash"
        ],
        "step": 3
      },
      {
        "key": "challenge",
        "type": "textarea",
        "label": "Conte um pouco sobre o momento ou principal desafio",
        "placeholder": "Ex: Queremos reduzir gargalos de atendimento e automatizar relatórios manuais...",
        "short": "Desafio informado",
        "required": false,
        "hidden": false,
        "step": 3
      }
    ],
    "texts": {
      "back": "Voltar",
      "error": "Não foi possível enviar sua solicitação no momento. Por favor, tente novamente ou fale pelo WhatsApp.",
      "eyebrow": "Diagnóstico Operacional",
      "lead": "Conte um pouco sobre o momento da sua empresa e vamos entender o desafio antes de propor qualquer solução.",
      "next": "Continuar",
      "sending": "Enviando solicitação…",
      "step1Text": "Informe onde podemos enviar o diagnóstico e alinhar os próximos passos da sua operação.",
      "step1Title": "Seus dados de contato",
      "step2Text": "Entendemos o porte e o contexto da sua empresa antes de qualquer conversa.",
      "step2Title": "Sobre a sua operação",
      "step3Text": "Selecione as frentes de inteligência e processos prioritárias para o seu momento.",
      "step3Title": "O que sua empresa busca hoje?",
      "submit": "Solicitar diagnóstico",
      "successHome": "Voltar para o início",
      "successText": "Nossa equipe entrará em contato em até **24 horas úteis** para confirmar os detalhes e agendar a sessão de diagnóstico.",
      "successTitle": "Solicitação enviada com sucesso!",
      "successWhatsapp": "Falar agora no WhatsApp",
      "title": "Existe uma oportunidade de eficiência na sua operação.",
      "whatsappDirect": "Prefere falar direto? Iniciar WhatsApp"
    },
    "textDefs": [
      {
        "key": "eyebrow",
        "label": "Frase pequena acima do título",
        "group": "Painel ao lado do formulário",
        "kind": "text",
        "max": 60,
        "default": "Diagnóstico Operacional"
      },
      {
        "key": "title",
        "label": "Título",
        "group": "Painel ao lado do formulário",
        "kind": "text",
        "max": 140,
        "default": "Existe uma oportunidade de eficiência na sua operação."
      },
      {
        "key": "lead",
        "label": "Texto",
        "group": "Painel ao lado do formulário",
        "kind": "long",
        "max": 400,
        "default": "Conte um pouco sobre o momento da sua empresa e vamos entender o desafio antes de propor qualquer solução."
      },
      {
        "key": "whatsappDirect",
        "label": "Texto do link para o WhatsApp",
        "group": "Painel ao lado do formulário",
        "kind": "text",
        "max": 80,
        "default": "Prefere falar direto? Iniciar WhatsApp"
      },
      {
        "key": "step1Title",
        "label": "Etapa 1: título",
        "group": "Etapas",
        "kind": "text",
        "max": 100,
        "default": "Seus dados de contato"
      },
      {
        "key": "step1Text",
        "label": "Etapa 1: texto",
        "group": "Etapas",
        "kind": "long",
        "max": 300,
        "default": "Informe onde podemos enviar o diagnóstico e alinhar os próximos passos da sua operação."
      },
      {
        "key": "step2Title",
        "label": "Etapa 2: título",
        "group": "Etapas",
        "kind": "text",
        "max": 100,
        "default": "Sobre a sua operação"
      },
      {
        "key": "step2Text",
        "label": "Etapa 2: texto",
        "group": "Etapas",
        "kind": "long",
        "max": 300,
        "default": "Entendemos o porte e o contexto da sua empresa antes de qualquer conversa."
      },
      {
        "key": "step3Title",
        "label": "Etapa 3: título",
        "group": "Etapas",
        "kind": "text",
        "max": 100,
        "default": "O que sua empresa busca hoje?"
      },
      {
        "key": "step3Text",
        "label": "Etapa 3: texto",
        "group": "Etapas",
        "kind": "long",
        "max": 300,
        "default": "Selecione as frentes de inteligência e processos prioritárias para o seu momento."
      },
      {
        "key": "next",
        "label": "Botão para ir à próxima etapa",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 40,
        "default": "Continuar"
      },
      {
        "key": "back",
        "label": "Botão para voltar uma etapa",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 40,
        "default": "Voltar"
      },
      {
        "key": "submit",
        "label": "Botão de enviar",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 50,
        "default": "Solicitar diagnóstico"
      },
      {
        "key": "sending",
        "label": "Botão enquanto envia",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 50,
        "default": "Enviando solicitação…"
      },
      {
        "key": "error",
        "label": "Aviso se o envio falhar",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 240,
        "default": "Não foi possível enviar sua solicitação no momento. Por favor, tente novamente ou fale pelo WhatsApp."
      },
      {
        "key": "successTitle",
        "label": "Título",
        "group": "Depois do envio",
        "kind": "text",
        "max": 120,
        "default": "Solicitação enviada com sucesso!"
      },
      {
        "key": "successText",
        "label": "Texto",
        "hint": "Use **assim** para negrito.",
        "group": "Depois do envio",
        "kind": "long",
        "max": 400,
        "default": "Nossa equipe entrará em contato em até **24 horas úteis** para confirmar os detalhes e agendar a sessão de diagnóstico."
      },
      {
        "key": "successHome",
        "label": "Botão de voltar ao início",
        "group": "Depois do envio",
        "kind": "text",
        "max": 40,
        "default": "Voltar para o início"
      },
      {
        "key": "successWhatsapp",
        "label": "Botão do WhatsApp",
        "group": "Depois do envio",
        "kind": "text",
        "max": 40,
        "default": "Falar agora no WhatsApp"
      }
    ],
    "fieldTypes": [
      {
        "id": "text",
        "label": "Texto curto"
      },
      {
        "id": "textarea",
        "label": "Texto longo"
      },
      {
        "id": "email",
        "label": "E-mail"
      },
      {
        "id": "tel",
        "label": "Telefone"
      },
      {
        "id": "number",
        "label": "Número"
      },
      {
        "id": "select",
        "label": "Lista suspensa (escolhe uma)"
      },
      {
        "id": "radio",
        "label": "Botões (escolhe um)"
      },
      {
        "id": "checkboxes",
        "label": "Caixinhas (escolhe várias)"
      }
    ],
    "defaults": {
      "fields": [
        {
          "key": "name",
          "type": "text",
          "label": "Nome e sobrenome",
          "placeholder": "Seu nome completo",
          "error": "Informe seu nome e sobrenome.",
          "required": true,
          "hidden": false,
          "step": 1,
          "core": true
        },
        {
          "key": "email",
          "type": "email",
          "label": "E-mail corporativo",
          "placeholder": "voce@suaempresa.com.br",
          "error": "Informe um e-mail corporativo válido.",
          "required": true,
          "hidden": false,
          "step": 1,
          "core": true
        },
        {
          "key": "phone",
          "type": "tel",
          "label": "WhatsApp com DDD",
          "placeholder": "(11) 99999-9999",
          "error": "Informe o WhatsApp com DDD (mínimo 10 dígitos).",
          "required": true,
          "hidden": false,
          "step": 1,
          "core": true
        },
        {
          "key": "company",
          "type": "text",
          "label": "Nome da empresa",
          "placeholder": "Ex: Kalidash Tecnologia",
          "error": "Informe o nome da empresa.",
          "short": "Empresa",
          "required": true,
          "hidden": false,
          "step": 2
        },
        {
          "key": "role",
          "type": "text",
          "label": "Seu cargo",
          "placeholder": "Ex: Diretor de Operações / Head de TI",
          "error": "Informe o seu cargo.",
          "short": "Cargo",
          "required": true,
          "hidden": false,
          "step": 2
        },
        {
          "key": "teamSize",
          "type": "text",
          "label": "Nº de pessoas na equipe ou operação",
          "placeholder": "Ex: 15 pessoas (ou 50 a 100)",
          "error": "Informe o tamanho da equipe/operação.",
          "short": "Colaboradores na operação",
          "required": true,
          "hidden": false,
          "step": 2
        },
        {
          "key": "goals",
          "type": "checkboxes",
          "label": "",
          "error": "Selecione pelo menos um objetivo.",
          "short": "Objetivos",
          "required": true,
          "hidden": false,
          "options": [
            "Capacitar meu time em IA",
            "Estruturar uma agenda de IA e eficiência",
            "Acompanhar uma transformação em andamento",
            "Transformar um processo ou operação",
            "Conhecer a Kalidash"
          ],
          "step": 3
        },
        {
          "key": "challenge",
          "type": "textarea",
          "label": "Conte um pouco sobre o momento ou principal desafio",
          "placeholder": "Ex: Queremos reduzir gargalos de atendimento e automatizar relatórios manuais...",
          "short": "Desafio informado",
          "required": false,
          "hidden": false,
          "step": 3
        }
      ],
      "texts": {
        "back": "Voltar",
        "error": "Não foi possível enviar sua solicitação no momento. Por favor, tente novamente ou fale pelo WhatsApp.",
        "eyebrow": "Diagnóstico Operacional",
        "lead": "Conte um pouco sobre o momento da sua empresa e vamos entender o desafio antes de propor qualquer solução.",
        "next": "Continuar",
        "sending": "Enviando solicitação…",
        "step1Text": "Informe onde podemos enviar o diagnóstico e alinhar os próximos passos da sua operação.",
        "step1Title": "Seus dados de contato",
        "step2Text": "Entendemos o porte e o contexto da sua empresa antes de qualquer conversa.",
        "step2Title": "Sobre a sua operação",
        "step3Text": "Selecione as frentes de inteligência e processos prioritárias para o seu momento.",
        "step3Title": "O que sua empresa busca hoje?",
        "submit": "Solicitar diagnóstico",
        "successHome": "Voltar para o início",
        "successText": "Nossa equipe entrará em contato em até **24 horas úteis** para confirmar os detalhes e agendar a sessão de diagnóstico.",
        "successTitle": "Solicitação enviada com sucesso!",
        "successWhatsapp": "Falar agora no WhatsApp",
        "title": "Existe uma oportunidade de eficiência na sua operação.",
        "whatsappDirect": "Prefere falar direto? Iniciar WhatsApp"
      }
    },
    "customized": false,
    "skipAllowed": false,
    "skip": ""
  },
  {
    "id": "newsletter",
    "name": "Inscrição na newsletter",
    "group": "blog",
    "where": "Nos quatro pontos do blog que pedem o e-mail (topo e fim de cada artigo, fim da página /blog e o banner \"Material gratuito\" dos artigos) e em cada bloco \"Formulário\" colocado no meio de um artigo pelo editor.",
    "pages": [
      "/blog"
    ],
    "steps": 0,
    "allowCustom": true,
    "core": [
      "name",
      "email"
    ],
    "destination": "Não vira lead: a pessoa entra na lista da newsletter (Newsletter > Inscritos), com o ponto de onde se inscreveu e as respostas das perguntas novas. No banner \"Material gratuito\", o material abre logo depois.",
    "editedElsewhere": {
      "label": "O título, o texto, o botão e o liga/desliga de cada ponto ficam em Newsletter > CTAs do site.",
      "path": "/newsletter"
    },
    "fields": [
      {
        "key": "name",
        "type": "text",
        "label": "Nome e sobrenome",
        "placeholder": "Nome e sobrenome",
        "error": "Informe nome e sobrenome.",
        "required": true,
        "hidden": false,
        "core": true
      },
      {
        "key": "email",
        "type": "email",
        "label": "E-mail corporativo",
        "placeholder": "voce@empresa.com.br",
        "error": "Informe um e-mail válido.",
        "required": true,
        "hidden": false,
        "core": true
      }
    ],
    "texts": {
      "error": "Não deu para concluir agora. Tente de novo em instantes.",
      "note": "Sem spam; você sai quando quiser. Veja a {privacidade}.",
      "privacyLabel": "Política de Privacidade",
      "sending": "Enviando…"
    },
    "textDefs": [
      {
        "key": "sending",
        "label": "Botão enquanto envia",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 40,
        "default": "Enviando…"
      },
      {
        "key": "error",
        "label": "Aviso se o envio falhar",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 200,
        "default": "Não deu para concluir agora. Tente de novo em instantes."
      },
      {
        "key": "note",
        "label": "Frase abaixo do botão",
        "hint": "Escreva {privacidade} onde deve entrar o link da Política de Privacidade.",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 240,
        "default": "Sem spam; você sai quando quiser. Veja a {privacidade}."
      },
      {
        "key": "privacyLabel",
        "label": "Texto do link de privacidade",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 60,
        "default": "Política de Privacidade"
      }
    ],
    "fieldTypes": [
      {
        "id": "text",
        "label": "Texto curto"
      },
      {
        "id": "textarea",
        "label": "Texto longo"
      },
      {
        "id": "email",
        "label": "E-mail"
      },
      {
        "id": "tel",
        "label": "Telefone"
      },
      {
        "id": "number",
        "label": "Número"
      },
      {
        "id": "select",
        "label": "Lista suspensa (escolhe uma)"
      },
      {
        "id": "radio",
        "label": "Botões (escolhe um)"
      },
      {
        "id": "checkboxes",
        "label": "Caixinhas (escolhe várias)"
      }
    ],
    "defaults": {
      "fields": [
        {
          "key": "name",
          "type": "text",
          "label": "Nome e sobrenome",
          "placeholder": "Nome e sobrenome",
          "error": "Informe nome e sobrenome.",
          "required": true,
          "hidden": false,
          "core": true
        },
        {
          "key": "email",
          "type": "email",
          "label": "E-mail corporativo",
          "placeholder": "voce@empresa.com.br",
          "error": "Informe um e-mail válido.",
          "required": true,
          "hidden": false,
          "core": true
        }
      ],
      "texts": {
        "error": "Não deu para concluir agora. Tente de novo em instantes.",
        "note": "Sem spam; você sai quando quiser. Veja a {privacidade}.",
        "privacyLabel": "Política de Privacidade",
        "sending": "Enviando…"
      }
    },
    "customized": false,
    "skipAllowed": false,
    "skip": ""
  },
  {
    "id": "material-codigo",
    "name": "Código do material",
    "group": "materiais",
    "where": "Na página /materiais, onde a pessoa digita o código que viu no vídeo, no post ou na aula.",
    "pages": [
      "/materiais"
    ],
    "steps": 0,
    "allowCustom": false,
    "core": [
      "code"
    ],
    "destination": "Não guarda nada. Só confere o código e abre o material certo.",
    "editedElsewhere": {
      "label": "O título, o texto e o botão desta tela ficam em Materiais > Tela de código.",
      "path": "/materiais"
    },
    "fields": [
      {
        "key": "code",
        "type": "text",
        "label": "Código",
        "placeholder": "Seu código",
        "required": true,
        "hidden": false,
        "core": true
      }
    ],
    "texts": {
      "eyebrow": "Materiais Kalidash",
      "eyebrowLocked": "Material com código",
      "sending": "Conferindo…"
    },
    "textDefs": [
      {
        "key": "eyebrow",
        "label": "Frase pequena acima do título",
        "group": "Textos da tela",
        "kind": "text",
        "max": 60,
        "default": "Materiais Kalidash"
      },
      {
        "key": "eyebrowLocked",
        "label": "Frase pequena acima do título, vindo de um material",
        "hint": "Aparece quando a pessoa abriu o link de um material com código e foi mandada para cá.",
        "group": "Textos da tela",
        "kind": "text",
        "max": 60,
        "default": "Material com código"
      },
      {
        "key": "sending",
        "label": "Botão enquanto confere o código",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 40,
        "default": "Conferindo…"
      }
    ],
    "fieldTypes": [
      {
        "id": "text",
        "label": "Texto curto"
      },
      {
        "id": "textarea",
        "label": "Texto longo"
      },
      {
        "id": "email",
        "label": "E-mail"
      },
      {
        "id": "tel",
        "label": "Telefone"
      },
      {
        "id": "number",
        "label": "Número"
      },
      {
        "id": "select",
        "label": "Lista suspensa (escolhe uma)"
      },
      {
        "id": "radio",
        "label": "Botões (escolhe um)"
      },
      {
        "id": "checkboxes",
        "label": "Caixinhas (escolhe várias)"
      }
    ],
    "defaults": {
      "fields": [
        {
          "key": "code",
          "type": "text",
          "label": "Código",
          "placeholder": "Seu código",
          "required": true,
          "hidden": false,
          "core": true
        }
      ],
      "texts": {
        "eyebrow": "Materiais Kalidash",
        "eyebrowLocked": "Material com código",
        "sending": "Conferindo…"
      }
    },
    "customized": false,
    "skipAllowed": false,
    "skip": ""
  },
  {
    "id": "material",
    "name": "Material",
    "group": "materiais",
    "where": "Na página de cada material (/materiais/...), antes do conteúdo, quando o material está com \"Pedir dados antes de abrir\" ligado e não tem outro formulário escolhido. No material com código, aparece depois que a pessoa digita o código.",
    "pages": [
      "/materiais"
    ],
    "steps": 0,
    "allowCustom": true,
    "core": [
      "name",
      "email",
      "phone"
    ],
    "destination": "Cada envio vira um lead em Leads (origem \"site-material-\" mais o endereço do material) e conta como conversão nos anúncios da Meta e no Google Analytics. O material abre na hora, e quem já preencheu não vê o formulário de novo naquele navegador. As respostas das perguntas que você criar aparecem no lead, em \"Respostas do formulário\".",
    "editedElsewhere": {
      "label": "Para ligar, desligar ou trocar o formulário de um material, abra o material em Materiais e use \"Pedir dados antes de abrir\".",
      "path": "/materiais"
    },
    "fields": [
      {
        "key": "name",
        "type": "text",
        "label": "Nome e sobrenome",
        "placeholder": "Seu nome completo",
        "error": "Informe seu nome e sobrenome.",
        "required": true,
        "hidden": false,
        "core": true
      },
      {
        "key": "email",
        "type": "email",
        "label": "E-mail corporativo",
        "placeholder": "voce@suaempresa.com.br",
        "error": "Informe um e-mail corporativo válido.",
        "required": true,
        "hidden": false,
        "core": true
      },
      {
        "key": "phone",
        "type": "tel",
        "label": "WhatsApp com DDD",
        "placeholder": "(11) 99999-9999",
        "error": "Informe o WhatsApp com DDD (mínimo 10 dígitos).",
        "required": true,
        "hidden": false,
        "core": true
      }
    ],
    "texts": {
      "error": "Não deu para enviar agora. Tente de novo em instantes.",
      "eyebrow": "Material gratuito",
      "note": "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}.",
      "privacyLabel": "Política de Privacidade",
      "sending": "Abrindo…",
      "submit": "Abrir o material",
      "text": "Deixe seus dados e o material abre na hora, aqui mesmo.",
      "title": "Preencha para abrir o material"
    },
    "textDefs": [
      {
        "key": "eyebrow",
        "label": "Frase pequena acima do título",
        "group": "Textos da tela",
        "kind": "text",
        "max": 60,
        "default": "Material gratuito"
      },
      {
        "key": "title",
        "label": "Título",
        "group": "Textos da tela",
        "kind": "text",
        "max": 140,
        "default": "Preencha para abrir o material"
      },
      {
        "key": "text",
        "label": "Texto",
        "group": "Textos da tela",
        "kind": "long",
        "max": 400,
        "default": "Deixe seus dados e o material abre na hora, aqui mesmo."
      },
      {
        "key": "submit",
        "label": "Botão de enviar",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 50,
        "default": "Abrir o material"
      },
      {
        "key": "sending",
        "label": "Botão enquanto envia",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 50,
        "default": "Abrindo…"
      },
      {
        "key": "error",
        "label": "Aviso se o envio falhar",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 240,
        "default": "Não deu para enviar agora. Tente de novo em instantes."
      },
      {
        "key": "note",
        "label": "Frase abaixo do botão",
        "hint": "Escreva {privacidade} onde deve entrar o link da Política de Privacidade.",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 240,
        "default": "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}."
      },
      {
        "key": "privacyLabel",
        "label": "Texto do link de privacidade",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 60,
        "default": "Política de Privacidade"
      }
    ],
    "fieldTypes": [
      {
        "id": "text",
        "label": "Texto curto"
      },
      {
        "id": "textarea",
        "label": "Texto longo"
      },
      {
        "id": "email",
        "label": "E-mail"
      },
      {
        "id": "tel",
        "label": "Telefone"
      },
      {
        "id": "number",
        "label": "Número"
      },
      {
        "id": "select",
        "label": "Lista suspensa (escolhe uma)"
      },
      {
        "id": "radio",
        "label": "Botões (escolhe um)"
      },
      {
        "id": "checkboxes",
        "label": "Caixinhas (escolhe várias)"
      }
    ],
    "defaults": {
      "fields": [
        {
          "key": "name",
          "type": "text",
          "label": "Nome e sobrenome",
          "placeholder": "Seu nome completo",
          "error": "Informe seu nome e sobrenome.",
          "required": true,
          "hidden": false,
          "core": true
        },
        {
          "key": "email",
          "type": "email",
          "label": "E-mail corporativo",
          "placeholder": "voce@suaempresa.com.br",
          "error": "Informe um e-mail corporativo válido.",
          "required": true,
          "hidden": false,
          "core": true
        },
        {
          "key": "phone",
          "type": "tel",
          "label": "WhatsApp com DDD",
          "placeholder": "(11) 99999-9999",
          "error": "Informe o WhatsApp com DDD (mínimo 10 dígitos).",
          "required": true,
          "hidden": false,
          "core": true
        }
      ],
      "texts": {
        "error": "Não deu para enviar agora. Tente de novo em instantes.",
        "eyebrow": "Material gratuito",
        "note": "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}.",
        "privacyLabel": "Política de Privacidade",
        "sending": "Abrindo…",
        "submit": "Abrir o material",
        "text": "Deixe seus dados e o material abre na hora, aqui mesmo.",
        "title": "Preencha para abrir o material"
      }
    },
    "customized": false,
    "skipAllowed": true,
    "skip": ""
  },
  {
    "id": "mf_ab12cd34",
    "name": "Materiais para diretoria",
    "group": "materiais",
    "base": "material",
    "removable": true,
    "where": "Na página dos materiais em que você escolher este formulário (Materiais, abrir o material, \"Formulário\").",
    "pages": [
      "/materiais"
    ],
    "steps": 0,
    "allowCustom": true,
    "core": [
      "name",
      "email",
      "phone"
    ],
    "destination": "Cada envio vira um lead em Leads (origem \"site-material-\" mais o endereço do material) e conta como conversão nos anúncios da Meta e no Google Analytics. O material abre na hora, e quem já preencheu não vê o formulário de novo naquele navegador. As respostas das perguntas que você criar aparecem no lead, em \"Respostas do formulário\".",
    "editedElsewhere": {
      "label": "Para usar este formulário, abra o material em Materiais e escolha em \"Formulário\".",
      "path": "/materiais"
    },
    "fields": [
      {
        "key": "name",
        "type": "text",
        "label": "Nome e sobrenome",
        "placeholder": "Seu nome completo",
        "error": "Informe seu nome e sobrenome.",
        "required": true,
        "hidden": false,
        "core": true
      },
      {
        "key": "email",
        "type": "email",
        "label": "E-mail corporativo",
        "placeholder": "voce@suaempresa.com.br",
        "error": "Informe um e-mail corporativo válido.",
        "required": true,
        "hidden": false,
        "core": true
      },
      {
        "key": "phone",
        "type": "tel",
        "label": "WhatsApp com DDD",
        "placeholder": "(11) 99999-9999",
        "error": "Informe o WhatsApp com DDD (mínimo 10 dígitos).",
        "required": true,
        "hidden": false,
        "core": true
      }
    ],
    "texts": {
      "error": "Não deu para enviar agora. Tente de novo em instantes.",
      "eyebrow": "Material gratuito",
      "note": "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}.",
      "privacyLabel": "Política de Privacidade",
      "sending": "Abrindo…",
      "submit": "Abrir o material",
      "text": "Deixe seus dados e o material abre na hora, aqui mesmo.",
      "title": "Preencha para abrir o material"
    },
    "textDefs": [
      {
        "key": "eyebrow",
        "label": "Frase pequena acima do título",
        "group": "Textos da tela",
        "kind": "text",
        "max": 60,
        "default": "Material gratuito"
      },
      {
        "key": "title",
        "label": "Título",
        "group": "Textos da tela",
        "kind": "text",
        "max": 140,
        "default": "Preencha para abrir o material"
      },
      {
        "key": "text",
        "label": "Texto",
        "group": "Textos da tela",
        "kind": "long",
        "max": 400,
        "default": "Deixe seus dados e o material abre na hora, aqui mesmo."
      },
      {
        "key": "submit",
        "label": "Botão de enviar",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 50,
        "default": "Abrir o material"
      },
      {
        "key": "sending",
        "label": "Botão enquanto envia",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 50,
        "default": "Abrindo…"
      },
      {
        "key": "error",
        "label": "Aviso se o envio falhar",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 240,
        "default": "Não deu para enviar agora. Tente de novo em instantes."
      },
      {
        "key": "note",
        "label": "Frase abaixo do botão",
        "hint": "Escreva {privacidade} onde deve entrar o link da Política de Privacidade.",
        "group": "Botões e mensagens",
        "kind": "long",
        "max": 240,
        "default": "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}."
      },
      {
        "key": "privacyLabel",
        "label": "Texto do link de privacidade",
        "group": "Botões e mensagens",
        "kind": "text",
        "max": 60,
        "default": "Política de Privacidade"
      }
    ],
    "fieldTypes": [
      {
        "id": "text",
        "label": "Texto curto"
      },
      {
        "id": "textarea",
        "label": "Texto longo"
      },
      {
        "id": "email",
        "label": "E-mail"
      },
      {
        "id": "tel",
        "label": "Telefone"
      },
      {
        "id": "number",
        "label": "Número"
      },
      {
        "id": "select",
        "label": "Lista suspensa (escolhe uma)"
      },
      {
        "id": "radio",
        "label": "Botões (escolhe um)"
      },
      {
        "id": "checkboxes",
        "label": "Caixinhas (escolhe várias)"
      }
    ],
    "defaults": {
      "fields": [
        {
          "key": "name",
          "type": "text",
          "label": "Nome e sobrenome",
          "placeholder": "Seu nome completo",
          "error": "Informe seu nome e sobrenome.",
          "required": true,
          "hidden": false,
          "core": true
        },
        {
          "key": "email",
          "type": "email",
          "label": "E-mail corporativo",
          "placeholder": "voce@suaempresa.com.br",
          "error": "Informe um e-mail corporativo válido.",
          "required": true,
          "hidden": false,
          "core": true
        },
        {
          "key": "phone",
          "type": "tel",
          "label": "WhatsApp com DDD",
          "placeholder": "(11) 99999-9999",
          "error": "Informe o WhatsApp com DDD (mínimo 10 dígitos).",
          "required": true,
          "hidden": false,
          "core": true
        }
      ],
      "texts": {
        "error": "Não deu para enviar agora. Tente de novo em instantes.",
        "eyebrow": "Material gratuito",
        "note": "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}.",
        "privacyLabel": "Política de Privacidade",
        "sending": "Abrindo…",
        "submit": "Abrir o material",
        "text": "Deixe seus dados e o material abre na hora, aqui mesmo.",
        "title": "Preencha para abrir o material"
      }
    },
    "customized": true,
    "skipAllowed": true,
    "skip": "full"
  }
];

# ✍️ Conteúdo: Blog, Materiais, Formulários e Newsletter

**Objetivo:** tudo o que o site publica e tudo o que o site pergunta ao visitante, editado no admin sem mexer em código.

| Tela do admin | O que controla no site |
|---|---|
| **Blog** (`/blog`) | Artigos de `/blog` e `/blog/<endereço>` |
| **Materiais** (`/materiais`) | Páginas `/materiais/<endereço>`, com a tela de acesso de cada uma; `/materiais` sem código é a galeria de todos os publicados (sem link no menu, fora do Google, desde 16/12/2026). Onboarding em vídeo: [roteiro](../onboarding/materiais/roteiro.md) |
| **Formulários** (`/formularios`) | As perguntas e os textos de cada formulário do site |
| **Newsletter** (`/newsletter`) | Inscritos, edições e os quatro pontos do blog que pedem o e-mail |

## 📝 Formulários

A tela lista os formulários que o site já tem, separados pelo lugar onde aparecem. Não se cria formulário "solto": cada um pertence a uma página.

| Formulário | Onde aparece | Para onde vão as respostas | Perguntas novas |
|---|---|---|---|
| **Diagnóstico** | `/diagnostico`, em etapas | Lead em Leads (origem `site-pagina-diagnostico`) | Sim |
| **Material** | Página do material, antes do conteúdo | Lead em Leads (origem `site-material-<endereço>`) | Sim |
| **Código do material** | `/materiais` | Não guarda nada, só confere o código | Não |
| **Inscrição na newsletter** | Topo e fim do artigo, fim de `/blog`, banner "Material gratuito" | Lista de inscritos (não vira lead) | Sim |

- **Perguntas:** oito tipos (texto curto, texto longo, e-mail, telefone, número, lista suspensa, botões de uma escolha, caixinhas de várias). Até 30 por formulário. Dá para mudar o texto, o exemplo, o aviso de erro, a ordem, e dizer se é obrigatória.
- **Perguntas fixas:** as que o envio precisa não somem, não ficam opcionais e não mudam de tipo. Diagnóstico e Material: nome, e-mail e WhatsApp. Newsletter: nome e e-mail. Código: o código.
- **Etapas (só o Diagnóstico):** de 1 a 6. Cada pergunta diz em qual etapa fica.
- **Textos:** título, frases, botões, aviso de erro e a tela de depois do envio. Alguns textos ficam em outra tela e a própria página avisa onde (os títulos dos pontos do blog ficam em Newsletter > CTAs do site). Cada material pode trocar o título, o texto e o botão do formulário dele em Materiais > Entrega; em branco, valem os daqui.
- **Prévia:** o centro da tela mostra o formulário com o desenho da página onde ele aparece, em largura de computador ou de celular, com ou sem os avisos de erro. Clicar numa pergunta da prévia abre a pergunta.
- **Outros formulários de material:** a partir do "Material" dá para criar cópias com perguntas diferentes e escolher, em cada material, qual usar. As cópias podem ser renomeadas e excluídas; os quatro formulários originais só voltam ao padrão.
- **Quem já deixou os dados não preenche de novo** (formulários de material): três opções. *Sempre pedir*; *pular para quem já deixou nome, e-mail e WhatsApp* em outro formulário do site; *pular também para quem só deixou nome e e-mail* (inscrição no blog). Quando pula, o pedido do material entra no CRM igual, mas não dispara de novo o e-mail de boas-vindas nem o envio ao HubSpot se a pessoa já era lead.

### Onde as respostas aparecem
- **Diagnóstico e Material:** no lead, em "Respostas do formulário".
- **Newsletter:** em Newsletter > Inscritos, na coluna "Respostas" (só aparece quando alguém respondeu) e no CSV.
- As respostas das perguntas novas **não** vão para as automações de e-mail nem para o HubSpot. Os e-mails só conhecem a variável `nome`.

## 📦 Materiais

- **Acesso:** aberto, ou por **código** (o código vai no link; ninguém digita).
- **Pedir dados antes de abrir:** liga o formulário na página do material. Material por código sempre pede os dados.
- **Código (desde 04/12/2026):** ninguém digita código, e desde 13/12/2026 nem existe mais onde digitar. O código vai no link que a automação manda (`/materiais/<endereço>?codigo=agente7`; o editor mostra o link pronto para copiar, um por código) e a pessoa cai direto no formulário, com a capa e o nome do material no topo. O lead entra com a tag `Material`, a tag `Código agente7` e `customData.materialCode`, para filtrar quem veio por cada vídeo ou post. `/materiais?codigo=agente7` (links e vídeos antigos) descobre de qual material é o código e leva para lá; `/materiais` sem código é a galeria com todos os materiais publicados, inclusive os por código (call de 16/12/2026): quem entra por ela preenche o formulário e chega sem código ("Sem código" no painel de leads). Sem nenhum publicado, a galeria explica que o material abre pelo link recebido.
- **Tela de acesso deste material** (lateral > Entrega): título, texto e botão só deste material. Em branco, valem os do formulário escolhido — o campo mostra, como exemplo, o texto que vale hoje.
- **Imagem sem fundo** (abaixo da capa): capa em PNG/WebP transparente (mockup de e-book) aparece inteira, sobre um fundo claro, em vez de recortada em 16:9. Escolher um arquivo PNG/WebP já marca a opção; dá para desmarcar.
- **Prévia:** ao lado do texto, como no blog, nos dois estados — **Aberto** (o material liberado) e **Antes de abrir** (a tela que pede os dados, com o nome e a capa do material e os textos de Entrega). Clicar na prévia leva ao campo correspondente.
- **Qual formulário:** o "Material" ou uma das cópias criadas em Formulários.
- Material por código não entra no Google. A página publicada nunca leva o corpo, os arquivos nem os links: eles só chegam ao navegador depois de liberados.
- Quem já abriu não preenche de novo naquele navegador.

## 📰 Blog

- O editor de blocos grava o texto e a estrutura do artigo.
- **Artigos montados em HTML** (guias com calculadora, checklist, cartões, sumário, formulário de material): a maior parte das peças abre no editor como bloco (ver Peças de guia), mas calculadora, bloco de material, quadro do autor, chamada no meio do texto e negrito ou link dentro das peças o editor não guarda. O editor avisa numa faixa no topo e, enquanto o texto não for alterado, **salvar mantém o HTML original** (dá para mudar título, capa, categoria e SEO sem risco). Se o texto for alterado, a faixa avisa o que será perdido e oferece **Desfazer a mudança no texto**.
- No site: links do sumário dentro do texto levam ao título de mesmo nome; perguntas frequentes dentro de lista não ganham marcador; o título não fica escondido atrás do menu ao chegar por um link.
- Endereço que não existe mostra a página 404 do site, com saída para o início e para o blog.

### ✅ Guias longos remontados (03/12/2026)
Os cinco guias longos tinham sido salvos no editor de blocos em 02/12/2026, antes da proteção existir, e perderam calculadora, checklist, cartões, sumário e o formulário de material: `por-que-projetos-de-ia-falham`, `como-calcular-roi-de-ia`, `agentes-de-ia`, `chatgpt-vs-claude-vs-gemini`, `engenharia-de-prompt`. Em 03/12/2026 o HTML de cada um foi remontado e salvo de novo pelo MCP (`editar_artigo`), com o mesmo texto. A API não guarda versões de artigo: se acontecer de novo, o conserto é o mesmo.

Nenhum dos cinco tem material ligado (`gateMaterial` vazio), porque os PDFs ainda não estão cadastrados em Materiais. Até lá, o formulário do banner "Material gratuito" recebe o contato e avisa que a equipe envia o material.

## 📬 Newsletter

- **CTAs do site:** título, texto, botão e liga/desliga de cada um dos quatro pontos do blog.
- **Inscritos:** nome, e-mail, de onde se inscreveu e as respostas das perguntas novas.
- A inscrição dispara o evento `newsletter.inscrito` uma vez por pessoa.

## 🔧 Para quem desenvolve

- API: `apps/api/internal/siteforms` (catálogo em `catalog.go`; `GET/POST /api/forms`, `GET/PUT/DELETE /api/forms/{id}`, público em `GET /api/public/forms/{id}`). O site repete os padrões em `apps/site/src/lib/siteForms.ts` para quando a API não responde.
- Respostas da newsletter: coluna `NewsletterSignup.answers` (JSON), criada no boot da API.
- Prévia do admin: `apps/admin/src/features/forms/components/FormPreview.tsx` copia as medidas do CSS do site (`forms.css`, bloco `.fxs-*`). Mudou o desenho no site, muda lá.
- MCP: `listar_formularios`, `ver_formulario`, `criar_formulario`, `editar_formulario` (aceita `etapas`, `pular` e `nome`), `restaurar_formulario` (nas cópias, exclui); `criar_material`/`editar_material` aceitam `formId`; `listar_inscritos` devolve as respostas.
- Site local lendo a API de produção: ligar `SITE_TRACK_OFF=1` para `/api/track` não gravar sessões de teste (já está na configuração `kalidash-site-api-prod` de `.claude/launch.json`).
- Scripts de antes da pintura (cabeçalho, abertura do logo): `apps/site/src/app/components/PrePaintScripts.tsx`. Não colocar `<script>` direto no layout: o React acusa erro no console nas páginas 404.

## 🧱 Blocos do editor (blog e materiais)

- **Chamada com botão** (`/cta` ou `/chamada` no editor): frase em destaque, complemento e um botão com link, entre réguas douradas. Sai como `div.inline-cta` com `a.btn`, o mesmo desenho dos guias escritos em HTML. Sem link ou sem texto do botão, sai só a frase.
- **Linha divisória** (`/linha`): régua fina entre seções.
- **Citação:** no site, fio dourado à esquerda e corpo pouco maior que o texto (antes era do tamanho de um subtítulo).
- **Itens que abrem e fecham (FAQ):** no site começam sempre fechados, mesmo que tenham sido salvos abertos no editor (o sanitizador tira o `open`).
- **Formulário** (`/formulario`, só no blog): inscrição na newsletter no ponto do artigo em que o bloco for colocado, com frase pequena, título, frase de apoio e texto do botão próprios de cada bloco. As perguntas continuam vindo de Formulários > Newsletter. Sai como `div[data-block="form"]` e o site monta o formulário ali (`ArticleEnhancer`); a origem do envio é `<slug>-bloco1`, `<slug>-bloco2`… Ainda não existe em Materiais nem deixa escolher outro formulário.
- **Peças de guia** (blog e materiais, grupo "Peças de guia" no menu `/`): `/sumario`, `/resposta`, `/alerta`, `/cartoes`, `/passos`, `/erro`, `/comparacao`, `/checklist`, `/faq`, `/formula` e `/prompt`. No editor cada bloco tem o desenho da peça no site e a pessoa escreve direto nela; o nome do bloco, o botão de tirar e os de subir/descer item aparecem ao passar o mouse. Saem com o mesmo HTML dos guias escritos à mão (`div.answer`, `div.warn`, `div.cards`, `ol.steps`, `div.error-card`, `div.compare`, `ul.checklist`, `div.faq`, `div.formula`, `div.prompt`, `nav.toc`), e um texto que o agente escreveu com essas peças abre no editor já como blocos. O sumário se monta sozinho com os títulos grandes. Limites: o texto dentro da peça é simples (sem negrito nem link) e a calculadora e o bloco de material continuam só em HTML. Código em `apps/admin/src/features/blog/pages/guideBlocks.tsx`, desenho em `pages.css` (`.gp`).

### ✅ Ajustes de 05/12/2026

- **Tabelas no celular:** tabela de 2 colunas cabe na tela; tabela com cabeçalho e 3 colunas ou mais vira uma pilha (cada linha é um cartão, a primeira célula é o título e as outras levam o nome da coluna).
- **Sumário lateral no celular:** os tracinhos ficam dentro de uma pílula branca, em vez de soltos por cima do texto.
- **Barra do topo no celular:** ao rolar, a barra toma a cor da seção que está embaixo (antes era sempre branca).
- **Texto montado em HTML (guias):** o editor de **Materiais** ganhou a mesma proteção do Blog. Enquanto o texto não for mexido, salvar regrava o HTML original; se for mexido, aparece o aviso vermelho com "Desfazer a mudança no texto".
- **Agente (MCP):** a descrição do campo `body` de artigos e materiais agora traz o HTML exato das peças dos guias (resposta curta, alerta, cartões, passo a passo, erro e correção, comparação, tabela, checklist, perguntas frequentes, fórmula, prompt, chamada com botão, sumário). Antes só citava título, parágrafo, lista, imagem e link, por isso o agente da Carol entregava texto liso.

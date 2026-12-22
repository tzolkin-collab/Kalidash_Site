# Onboarding de Conteúdo: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a usar as telas de conteúdo do admin: **Blog** (`/blog`) e **Formulários**
(`/formularios`). Escrito em 21/12/2026 a partir do código de `apps/admin/src/features/blog`,
`apps/admin/src/features/forms`, `apps/site/src/app/blog`, `apps/api/internal/blog` e `apps/api/internal/siteforms`.

| | |
|---|---|
| **Para quem** | Quem escreve e publica no blog e quem decide o que os formulários do site perguntam (as duas telas pedem a permissão de escrever no blog) |
| **Ao final, a pessoa sabe** | navegar pelas abas e pela lista do blog, editar Galeria principal, Textos e Categorias, criar um artigo do título ao endereço, enquadrar a capa 16:9, montar o texto com os blocos e as peças de guia, usar o modo Lado a lado, lidar com o aviso de HTML avançado, ajustar o SEO, publicar e despublicar com segurança, oferecer um material no artigo, e editar perguntas, textos e regra de pular dos formulários, sabendo para onde vai cada envio |
| **Formato** | 16 vídeos (M0 a M15), 16:9, 1920×1080, um assunto por vídeo, de 20 segundos a 1 minuto cada |
| **Duração total** | 40 cenas, cerca de 9 minutos de narração e uns 11 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 8.000 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-04`). O mesmo id nomeia o arquivo de captura (`m3-04.mp4`) e o de áudio
(`audio/m3-04.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê: o `gerar-audio.mjs` pega
esses blocos daqui, então mudar a narração é mudar este arquivo.

Fora desta série, de propósito: e-mails, automações, a tela Newsletter e Materiais (que tem roteiro próprio em
`docs/onboarding/materiais/roteiro.md`).

---

## M0 · As duas telas e o caminho do conteúdo

### m0-01 · Abertura
- **Tela:** site, `www.kalidash.com/blog`, rolando devagar pelos cartões.
- **Na tela:** "Onboarding · Conteúdo"

```narracao id=m0-01
Este é o onboarding de Conteúdo da Kalidash: as telas Blog e Formulários do admin. Em vídeos curtos, você aprende a publicar artigos, oferecer materiais e configurar os formulários do site.
```

### m0-02 · O caminho
- **Tela:** quadro animado (OpenCut): Admin › Blog → Artigo publicado → Pedido de e-mail → Newsletter ou Leads.
- **Na tela:** os quatro passos acendendo um a um, no ritmo da voz.

```narracao id=m0-02
O caminho é simples. Você escreve no Blog e publica em kalidash ponto com, barra blog. Os pedidos de e-mail no artigo alimentam a newsletter ou viram lead no CRM, e a tela Formulários define quais perguntas o site faz.
```

---

## M1 · A lista do Blog

### m1-02 · As abas
- **Ação:** passar o mouse nas seis abas, da esquerda para a direita.
- **Na tela:** destacar cada aba enquanto a voz fala dela.

```narracao id=m1-02
No topo do Blog há seis abas. Galeria principal e Textos e blocos cuidam da página inteira, Categorias gerencia o cadastro, e Todos, Publicados e Rascunhos filtram os artigos com a contagem ao lado.
```

### m1-03 · As colunas
- **Tela:** aba **Todos**, com a lista cheia.
- **Ação:** passar o mouse em cada cabeçalho; no fim, clicar numa linha e voltar.

```narracao id=m1-03
Cada linha mostra título, endereço, status, autor, categorias e última atualização. A estrela amarela indica artigo em destaque. Clicar em qualquer parte da linha abre o artigo para edição.
```

---

## M2 · As outras abas: galeria, textos e categorias

### m2-01 · Galeria principal
- **Ação:** abrir a aba **Galeria principal**, clicar em **Editar Galeria Principal**; mostrar os três campos do cabeçalho e os modos no topo.
- **Na tela:** "Chapéu · Título principal · Descrição"

```narracao id=m2-01
A Galeria principal edita o topo da página barra blog. São três campos: o chapéu acima do título, o título principal em até duas linhas e a descrição à direita. Em cima ficam os modos Formulário, Lado a lado e Pré-visualizar.
```

### m2-02 · A ordem dos artigos
- **Ação:** trocar o artigo em destaque, subir e descer um artigo com as setas; sair sem salvar.
- **Na tela:** "Define a ordem, não quem aparece"

> Confirmado em `apps/api/internal/blog/blog.go` (`orderGallery`): a galeria define **a ordem**, não quem aparece —
> "nada é descartado". Artigo publicado fora dela entra depois dos curados, por data.

```narracao id=m2-02
Abaixo fica a ordem dos cartões, começando pelo destaque. Use as setas para reordenar. Mas atenção: essa lista define só a ordem, não quem aparece. Artigos publicados fora dela entram depois, por data. Para tirar do site, só despublicando.
```

### m2-03 · Textos e blocos
- **Ação:** abrir a aba **Textos e blocos**, rolar os grupos, apagar um campo e mostrar o texto cinza voltando; clicar em **Ver o blog**.
- **Na tela:** "Campo apagado = texto original"

```narracao id=m2-03
Em Textos e blocos ficam os textos globais do blog: rótulos, fim do artigo, relacionados e compartilhar. Campo apagado volta ao original em cinza, e Tudo no padrão restaura todos. Salvar aqui atualiza o site na próxima visita.
```

### m2-04 · Categorias
- **Ação:** abrir a aba **Categorias**; passar o mouse nas colunas; abrir **Nova categoria** e cancelar; mostrar as tags não cadastradas no fim da tela.

```narracao id=m2-04
Em Categorias você ordena os filtros do blog e escolhe quais aparecem. Renomear uma categoria atualiza os artigos; excluir tira do cadastro sem apagar nenhum artigo. No fim da tela, etiquetas soltas podem virar categoria com um clique.
```

---

## M3 · Criar o artigo: título, endereço, resumo e autor

### m3-01 · Novo artigo
- **Ação:** clicar em **Novo artigo**; rolar devagar a tela em branco, de cima a baixo.
- **Na tela:** "O editor é o artigo, não um formulário"

```narracao id=m3-01
Clique em Novo artigo. O editor já tem o formato do site: categoria, data, tempo de leitura, título, resumo, autor, capa e texto aparecem na mesma ordem em que o leitor vai ver.
```

### m3-03 · Título e resumo
- **Ação:** digitar o título e apertar Enter; digitar o resumo e apertar Enter.

```narracao id=m3-03
Escreva o título em uma linha e aperte Enter para ir ao resumo, que aparece no cartão do blog e no Google. Outro Enter leva direto ao texto.
```

### m3-04 · O endereço
- **Ação:** mostrar o campo depois de `/blog/` na barra de cima; digitar um endereço livre (visto verde) e um já usado (xis).
- **Na tela:** "Endereço antigo passa a levar para o novo"

```narracao id=m3-04
O endereço fica no topo, depois de barra blog. Em branco, ele nasce do título. O visto verde confirma disponibilidade; o xis avisa duplicidade ou nome reservado. Se mudar depois de publicado, o endereço antigo redireciona para o novo.
```

---

## M4 · A capa e o enquadramento

### m4-02 · O editor de imagem
- **Ação:** no editor, dar zoom, arrastar, girar, recomeçar; mostrar as faixas tracejadas e o rodapé com o tamanho do arquivo.
- **Na tela:** "16:9 · guias do computador e do celular"

```narracao id=m4-02
Ao subir a capa, abre o editor em dezesseis por nove, com guias de recorte para computador e celular. Ajuste zoom, posição ou giro, ou use a foto inteira. O rodapé avisa em laranja se a imagem ficar pequena demais e puder borrar no site.
```

### m4-03 · Depois que a capa está posta
- **Ação:** passar o mouse na capa e mostrar os quatro controles; mexer na **Faixa visível**; dar dois cliques na foto.

```narracao id=m4-03
Com a capa salva, o mouse revela os controles: Enquadrar, também acessível por dois cliques, Faixa visível para ajustar o ponto vertical do recorte, Trocar foto e Remover.
```

---

## M5 · O texto e o menu "/"

### m5-01 · Os blocos de sempre
- **Ação:** clicar no corpo, digitar "/" e rolar os primeiros grupos do menu.

```narracao id=m5-01
No corpo do artigo, digite barra para abrir o menu de blocos. Nos primeiros grupos ficam os elementos padrão: títulos, parágrafo, citação, listas, tabela, código, mídia e separador.
```

### m5-02 · Layout e Mídia
- **Ação:** rolar o menu até o grupo **Layout e Mídia** e passar o mouse nos cinco itens.
- **Na tela:** "O bloco já tem a cara do site"

```narracao id=m5-02
Abaixo fica Layout e Mídia, com blocos próprios da Kalidash: divisória, foto e texto, duas colunas, chamada com botão e formulário. Todos aparecem já com o visual do site para você editar direto neles.
```

---

## M6 · As peças de guia

### m6-01 · O grupo Peças de guia
- **Ação:** no menu "/", rolar até **Peças de guia** e passar o mouse nas onze peças.

```narracao id=m6-01
No mesmo menu barra fica Peças de guia, com onze blocos prontos: sumário, resposta curta, alerta, cartões, passo a passo, erro numerado, comparação, checklist, perguntas frequentes, fórmula e prompt com botão Copiar.
```

### m6-02 · Como se escreve dentro da peça
- **Ação:** inserir um **Passo a passo**; escrever dois passos; mostrar a barra com o nome do bloco, as setas de cada item, o botão de acrescentar e a lixeira.

```narracao id=m6-02
Você escreve direto dentro da peça, já no estilo do site. Ao passar o mouse, aparecem o nome do bloco, a lixeira e, nas peças de lista, as setas de ordem e o botão de acrescentar itens.
```

---

## M7 · Editar, lado a lado e pré-visualizar

### m7-01 · Os três modos
- **Ação:** clicar em **Editar**, **Lado a lado** e **Pré-visualizar**; voltar para Lado a lado e digitar uma frase vendo a prévia mudar.

```narracao id=m7-01
No topo do editor ficam três modos: Editar, Lado a lado e Pré-visualizar. Lado a lado é o mais prático, pois desenha o artigo como no site enquanto você escreve.
```

### m7-04 · HTML avançado
- **Tela:** um guia longo, escrito em HTML, com o aviso logo acima do texto.
- **Ação:** mudar uma letra do texto; mostrar o aviso ficando vermelho e clicar em **Desfazer**.
- **Na tela:** "Capa, título, categorias e SEO: seguro. Texto: cuidado."

```narracao id=m7-04
Artigos feitos em HTML avançado mostram um aviso acima do texto. Editar título, capa, categorias e SEO é seguro. Mas se alterar o texto, o aviso fica vermelho porque salvar sobrescreve o HTML original: clique em Desfazer antes de salvar.
```

---

## M8 · SEO e Google

### m8-01 · A prévia da busca
- **Ação:** clicar em **SEO & Google**; escrever título e descrição vendo os contadores e a prévia mudarem.
- **Na tela:** "60 e 160 caracteres"

```narracao id=m8-01
O botão SEO e Google abre a prévia de busca, com contadores para título até sessenta caracteres e descrição até cento e sessenta. Em branco, o site usa o título e o resumo do artigo.
```

### m8-03 · Esconder do Google
- **Ação:** marcar e desmarcar **Esconder do Google**; mostrar a linha "Última edição por…".

```narracao id=m8-03
A opção Esconder do Google tira o artigo da busca e do mapa do site, deixando o acesso só por link direto, ideal para campanhas. No rodapé aparece quem fez a última edição.
```

---

## M9 · Publicar, despublicar e excluir

### m9-01 · A chave e o Salvar
- **Ação:** clicar na pílula **Rascunho** para virar **Publicado**; clicar em **Salvar**; mostrar o subtítulo indo de "Alterações não salvas" para "Salvo agora".
- **Na tela:** "Ctrl+S também salva"

```narracao id=m9-01
Para publicar, troque a pílula de Rascunho para Publicado e clique em Salvar, ou aperte controle esse. O subtítulo confirma com Salvo agora e o site atualiza a página e o blog na hora.
```

### m9-04 · Tirar do ar, excluir, sair sem salvar
- **Ação:** voltar a pílula para Rascunho e salvar; abrir **Excluir** e cancelar; tentar sair com uma mudança e mostrar "Sair sem salvar?".
- **Na tela:** "Despublicar guarda tudo · Excluir não desfaz"

```narracao id=m9-04
Para tirar do ar sem perder nada, volte para Rascunho e salve. Já Excluir apaga do admin e do site, sem desfazer. E se tentar sair com edições pendentes, o admin avisa antes.
```

---

## M10 · O material no artigo e os pedidos de e-mail

### m10-01 · Material do banner
- **Ação:** clicar em **Material do banner**; escolher um material; mostrar a dica com o endereço e um material em rascunho marcado.

> O aviso "Este artigo ainda não tem o bloco Material gratuito" aparece em artigo escrito no editor de blocos, mas o
> site monta o banner mesmo assim (`ArticleEnhancer`, `buildGate`). A narração conta o que acontece de verdade; ver
> o relatório.

```narracao id=m10-01
Em Material do banner, na barra superior, você liga um material gratuito ao artigo. Materiais em rascunho vêm marcados para você publicar antes. Escolhido o material, o site monta o banner no fim do texto automaticamente.
```

### m10-02 · O que o leitor vê
- **Tela:** site, artigo com o banner, numa janela anônima.
- **Ação:** rolar até o bloco **Material gratuito**; no ambiente local, preencher nome e e-mail de teste e clicar no link que aparece.

```narracao id=m10-02
No site, o leitor vê o bloco Material gratuito com nome e e-mail. Ao preencher, ele entra na newsletter e recebe o link direto para abrir o material, sem precisar de código.
```

### m10-04 · O bloco Formulário no meio do artigo
- **Ação:** inserir o bloco **Formulário** pelo menu "/"; escrever título e botão; passar o mouse no link **Perguntas** da barra do bloco.
- **Na tela:** "As perguntas vêm de Formulários"

```narracao id=m10-04
Já o bloco Formulário coloca uma inscrição em qualquer ponto do texto, com título e botão próprios. As perguntas vêm de Formulários, em Inscrição na newsletter, acessada pelo link Perguntas, e cada bloco registra sua própria origem.
```

---

## M11 · Formulários: a lista

### m11-02 · Os três grupos
- **Ação:** passar o mouse no cabeçalho de cada grupo e nas etiquetas de destino.

```narracao id=m11-02
Em Formulários, os cartões se dividem por onde aparecem: página barra diagnóstico, Blog e Materiais. A etiqueta ao lado mostra o destino: Leads nos de diagnóstico e material, e Newsletter no do blog.
```

### m11-05 · Formulário novo e as landing pages
- **Ação:** clicar em **Novo formulário de material**, mostrar os dois campos e cancelar; apontar o quadro **Landing pages externas**.

```narracao id=m11-05
Só o grupo Materiais aceita criar formulário novo, partindo das perguntas originais ou copiando outro. E lembre: formulários de landing pages externas não ficam aqui, mas em Projetos conectados.
```

---

## M12 · As perguntas

### m12-01 · As três partes da tela
- **Ação:** abrir o **Formulário padrão dos materiais**; mostrar a lista, a prévia e o painel.

```narracao id=m12-01
Ao abrir um formulário, a tela se divide em três: lista de perguntas à esquerda, prévia do site no meio e painel de edição à direita, com Pergunta, Textos e Configurações.
```

### m12-03 · As perguntas fixas
- **Ação:** abrir a pergunta "Nome e sobrenome"; passar o mouse no cadeado **Pergunta fixa**; tentar desligar Obrigatória; apagar o campo Pergunta e mostrar o texto original voltando.
- **Na tela:** "Material: nome, e-mail, WhatsApp · Blog: nome e e-mail"

```narracao id=m12-03
Perguntas com cadeado são fixas: nome, e-mail e WhatsApp nos materiais; só nome e e-mail no blog. Elas não podem ser removidas nem ficar opcionais, mas você pode editar o texto: apagar o campo restaura o original.
```

### m12-04 · Criar uma pergunta
- **Ação:** clicar em **Adicionar pergunta**; escrever a pergunta; passar pelos oito tipos em **Como a pessoa responde**.

```narracao id=m12-04
Clique em Adicionar pergunta para criar campos novos. São oito formatos de resposta: texto curto, texto longo, e-mail, telefone, número, lista suspensa, botões de escolha única e caixinhas de múltipla escolha.
```

### m12-06 · Os ajustes de cada pergunta
- **Ação:** mostrar Obrigatória, Mostrar no site, a mensagem de erro e o campo do nome da resposta; arrastar uma pergunta pela alça e mover outra com as setas do teclado.
- **Na tela:** "Até 30 perguntas por formulário"

```narracao id=m12-06
Em cada pergunta você define se é obrigatória, se aparece no site, para esconder sem apagar, e a mensagem de erro. Nome da resposta no lead define o rótulo no CRM. Para reordenar, arraste pela alça ou use as setas.
```

---

## M13 · Os textos da tela de acesso e a regra de pular

### m13-02 · Os textos do material
- **Ação:** no formulário de material, escrever título e botão vendo a prévia mudar; mostrar o campo da frase de privacidade.
- **Na tela:** "{privacidade} = o link da Política"

```narracao id=m13-02
Na aba Textos ficam títulos, botões e avisos da tela de acesso; campo em branco volta ao original em cinza. Use privacidade entre chaves para o link da Política. Esse é o padrão caso o material não tenha texto próprio.
```

### m13-03 · Na newsletter é diferente
- **Ação:** abrir **Inscrição na newsletter**; mostrar o título mais claro na prévia e ler o rodapé.

```narracao id=m13-03
Na inscrição do blog é diferente: título e botão não ficam aqui, e sim na tela Newsletter, em CTAs do site. Nesta aba você ajusta só o texto de envio, falha e privacidade.
```

### m13-04 · Quem já deixou os dados
- **Ação:** abrir a aba **Configurações** de um formulário de material; passar o mouse nas três opções.

```narracao id=m13-04
Em Configurações dos materiais fica a regra de pular: sempre pedir os dados; pular para quem já deixou nome, e-mail e WhatsApp, entrando em Leads; ou pular também para inscritos do blog, que entram na Newsletter por não terem WhatsApp.
```

---

## M14 · Os envios e para onde vai o lead

> Este painel mostra nomes e e-mails reais. Gravar com dados de teste ou borrar na edição.

### m14-01 · Ver envios
- **Ação:** abrir **Ver envios**; passar o mouse nas três colunas; clicar em **Copiar e-mails** e mostrar "E-mails copiados"; clicar em **Abrir em Leads**.

```narracao id=m14-01
Na lista, Ver envios abre o painel lateral com os leads daquele formulário, trazendo dados, material, respostas extras e status. Copiar e-mails copia a lista sem repetidos, e Abrir em Leads leva direto ao CRM.
```

### m14-03 · A inscrição do blog não vira lead
- **Tela:** o cartão da newsletter na lista, com a contagem de inscritos.

```narracao id=m14-03
A inscrição do blog não vira lead: o contato entra na newsletter com a origem e as respostas extras. Por isso, o botão aqui é Ver inscritos.
```

### m14-04 · Salvar, descartar, voltar ao original, excluir
- **Ação:** clicar em **Salvar** e mostrar a mensagem; clicar em **Descartar**; abrir **Voltar ao original** e **Excluir formulário** e cancelar os dois; tentar voltar com uma mudança e mostrar "Sair sem salvar?".
- **Na tela:** "As respostas que já chegaram continuam guardadas"

```narracao id=m14-04
Salvar já aplica a mudança no site na hora, e Descartar desfaz. Voltar ao original restaura formulários do catálogo, e Excluir apaga os criados por você, mantendo os materiais no padrão. Em qualquer caso, as respostas já recebidas continuam guardadas.
```

---

## M15 · Antes de publicar

### m15-01 · Checklist do artigo
- **Na tela:** a checklist, um item por vez.

```narracao id=m15-01
Antes de publicar um artigo, confira seis pontos: título e resumo claros, endereço com visto verde, categoria principal, capa enquadrada, autor certo e chave de publicar ligada com Salvo agora confirmado.
```

### m15-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=m15-03
Pronto. Se surgir dúvida em qualquer passo, abra a Documentação no fim do menu do admin ou chame a equipe.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M1 e M3 a M9 | admin de produção, com um **artigo de teste em rascunho** (excluir no fim) | as telas são as de verdade e rascunho não aparece no site |
| M2 (Galeria principal, Textos e blocos, Categorias) | admin de produção, **sem salvar** | salvar aqui muda o blog no ar na hora; use Descartar ou saia sem salvar |
| M10 (o que o leitor vê, envio do banner) | admin, site e API locais (`pnpm dev`, API com banco de teste, ver `AGENTS.md` e `docs/ambientes/`) | o envio em produção cria inscrição real e manda conversão para a Meta e o GA4 |
| M11 a M14 | admin local, ou produção **sem clicar em Salvar** | o editor de formulários avisa "Salvo. Já vale no site": uma gravação muda o formulário do site de verdade |
| M14 (painel de envios) | local, ou produção com nomes e e-mails borrados | o painel mostra dados pessoais |
| M0 e M15 | quadros feitos no OpenCut | não são telas |

O modo **Lado a lado** do editor (M7) desenha exatamente o site sem publicar nada: é o plano B para as cenas do site
se o ambiente local não estiver de pé.

### 2. Captura (OBS)
- 1920×1080, 30 fps, tema claro do admin, zoom do navegador em 125%, barra de favoritos escondida, notificações do sistema desligadas.
- Um arquivo por cena, com o id no nome (`m5-02.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
- Mouse devagar; pausa de meio segundo antes de cada clique, para a edição ter onde cortar.
- Material de exemplo: um "Artigo de teste (onboarding)" em rascunho para criar e editar, e os artigos publicados para a lista. Para m7-04, um dos guias longos escritos em HTML — e não salve.
- Nos blocos e nas peças de guia, passe o mouse devagar: a barra com o nome do bloco e a lixeira só aparece no hover, e é ela que a voz descreve.

### 3. Voz (ElevenLabs)
O `gerar-audio.mjs` é o mesmo de todas as séries e fica na raiz do onboarding; a série é o primeiro argumento. Ele lê
os blocos `narracao` deste roteiro e grava um MP3 por cena em `conteudo/audio/` (fora do git).

```powershell
node docs/onboarding/gerar-audio.mjs conteudo --seco
```

O `--seco` só lista as cenas, os caracteres e a duração estimada, sem gastar crédito. Para gerar, as variáveis
`ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` precisam estar no `.env` da raiz (nunca no chat nem no git):

```powershell
node --env-file=.env docs/onboarding/gerar-audio.mjs conteudo --so m0-01
```

Gere primeiro uma cena só, ouça e ajuste voz e pronúncia; depois rode sem `--so` para o resto. Cenas que já têm MP3
são puladas; `--refazer` gera de novo. `--so m5` gera só o módulo 5. Modelo padrão: `eleven_multilingual_v2`
(troque com `ELEVENLABS_MODEL`). Siglas que a voz lê errado vão no mapa `PRONUNCIA` do script, não no texto daqui:
`SEO`, `CRM`, `PDF` e `PNG` já estão lá; nesta série, ouça também `HTML`.

Use a mesma voz de Materiais e de CRM, para as séries soarem iguais. E, mudando qualquer bloco `narracao` daqui,
rode `node docs/onboarding/transcricao.mjs conteudo`, senão a transcrição fica velha.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/mX-*.mp3` e as capturas `mX-*.mp4` do módulo. Na linha do tempo, cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio, nunca o contrário. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela" de cada cena) em fonte da marca, no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (o visto do endereço, os contadores do SEO e o cadeado da pergunta fixa).
6. Trilha opcional bem baixa, por volta de −24 dB, e sem trilha em m2-02, m9-04 e m14-04 (avisos).
7. Exportar MP4 H.264 1080p, nome `onboarding-conteudo-mX.mp4`.

### 5. Revisão antes de publicar os vídeos
- [ ] Nenhum nome, e-mail ou telefone real visível (atenção a m14-01).
- [ ] Os rótulos da tela batem com o que a voz fala (se o admin mudou, regravar a cena).
- [ ] Nenhum artigo de teste, formulário salvo por engano ou inscrição de teste sobrou em produção.
- [ ] Áudio sem cortes no começo e no fim de cada cena.
- [ ] Cada vídeo assistido inteiro por alguém que não conhece a tela.

### 6. Quando a tela mudar
Mudou um rótulo ou um fluxo do Blog ou de Formulários: ajuste o bloco `narracao` da cena aqui, rode
`gerar-audio.mjs --so <id> --refazer`, regrave a captura do mesmo id e troque os dois no projeto do OpenCut. O resto
do vídeo fica.

Duas cenas merecem olhada antes de cada regravação: **m2-02** (a Galeria principal define a ordem, não quem aparece) e
**m10-01** (o site monta o banner de material mesmo sem o bloco no texto, embora o admin avise o contrário). As duas
contam o que o código faz hoje; se o código mudar, elas mudam junto.

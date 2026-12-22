# Onboarding de Materiais: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a usar **Materiais** de ponta a ponta: criar no admin, divulgar o link com
código, ver o que o visitante vê e acompanhar os leads. Escrito em 18/12/2026 a partir do código de
`apps/admin/src/features/materials`, `apps/site/src/app/materiais` e `apps/api/internal/materials`.

| | |
|---|---|
| **Para quem** | Quem publica conteúdo (permissão de publicar no blog) e quem acompanha os leads e a divulgação |
| **Ao final, a pessoa sabe** | criar e publicar um material, usar o código como senha do material e mandar sempre o link com ele, medir cada rede pelo link da peça em Tráfego, conferir as duas telas do site, achar os leads por código, ligar o material ao formulário, ao e-mail automático e ao banner do blog |
| **Formato** | 11 vídeos (M0 a M10), 16:9, 1920×1080, um assunto por vídeo, cerca de 1 minuto cada |
| **Duração total** | 44 cenas, cerca de 9 minutos de narração e uns 12 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 7.600 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-02`). O mesmo id nomeia o arquivo de captura (`m3-02.mp4`) e o de áudio
(`audio/m3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê: o `gerar-audio.mjs` pega
esses blocos daqui, então mudar a narração é mudar este arquivo.

---

## M0 · O que é um material e o caminho do lead

### m0-01 · Abertura
- **Tela:** site, `www.kalidash.com/materiais` (a galeria), rolando devagar pelos cartões.
- **Na tela:** "Onboarding · Materiais"

```narracao id=m0-01
Este é o onboarding de Materiais da Kalidash: guias, planilhas ou modelos entregues em troca do contato. Aqui você aprende a criar, publicar, divulgar e acompanhar tudo até o CRM.
```

### m0-02 · O caminho
- **Tela:** quadro animado com cinco passos (fazer no OpenCut): Admin → Link com código → Formulário → Material aberto → Lead.
- **Na tela:** os cinco passos acendendo um a um, no ritmo da voz.

```narracao id=m0-02
O fluxo é direto: crie o material no admin, copie o link com código e divulgue. A pessoa preenche nome, e-mail e WhatsApp, e o material abre na hora.
```

### m0-03 · O que acontece sozinho
- **Tela:** o mesmo quadro, com três saídas a partir de "Formulário": Leads, E-mail, Analytics e Meta.
- **Na tela:** "Etiquetas Material + Código" · "E-mail Entrega do material" · "Conversão de inscrição"

```narracao id=m0-03
Três coisas acontecem sozinhas: o contato entra em Leads com as etiquetas Material e do código, recebe o e-mail com o link se a automação estiver ligada, e a conversão vai para o Google Analytics e a Meta.
```

### m0-04 · O código é a senha
- **Tela:** barra de endereço do navegador com `.../materiais/o-dia-que-o-claude-dominou-o-mercado?codigo=mercado26`, com o trecho do código destacado.
- **Na tela:** "Material por código só abre com o código."

```narracao id=m0-04
Regra central: no material por código, o código é a senha. Sem ele, não abre. Divulgue sempre o link com o código no final, ou a pessoa digita o código no site.
```

---

## M1 · A lista de Materiais

### m1-01 · Onde fica
- **Tela:** admin, barra lateral aberta, grupo **Conteúdo e conexões**.
- **Ação:** passar o mouse em Materiais e clicar.

```narracao id=m1-01
No admin, Materiais fica em Conteúdo e conexões. Você precisa da permissão de publicar no blog; sem ela, o menu não aparece.
```

### m1-02 · As colunas e a busca
- **Tela:** lista de Materiais com os três materiais publicados.
- **Ação:** passar o mouse nos cabeçalhos da lista e digitar um código existente na busca ("Buscar por título, endereço ou código…").
- **Na tela:** destacar cada coluna enquanto a voz fala dela.

```narracao id=m1-02
Cada linha mostra capa, título, endereço, acesso por código ou livre, leads, arquivos e status. A busca no topo filtra por título, endereço ou código, útil para achar códigos antigos.
```

### m1-04 · Ações da linha
- **Ação:** passar o mouse nos três ícones do fim da linha: copiar, abrir no site, excluir. Clicar em copiar e mostrar o "✓".

```narracao id=m1-04
No fim da linha ficam três ações: copiar o link, que já leva o primeiro código nos materiais por código, abrir no site, só para publicados, e excluir.
```

### m1-05 · Excluir é para sempre
- **Ação:** clicar na lixeira, mostrar a janela "Excluir material?" e clicar em **Cancelar**.
- **Na tela:** "Para tirar do ar: despublicar (M6)"

```narracao id=m1-05
Cuidado ao excluir: o material sai do site na hora, os links param de funcionar e não dá para desfazer. Para só tirar do ar, despublique. Mostramos no vídeo seis.
```

---

## M2 · Criar: título, resumo e capa

### m2-01 · Novo material
- **Tela:** lista de Materiais.
- **Ação:** clicar em **Novo material**; abrir a aba **Entrega** na lateral e mostrar o código já gerado.

```narracao id=m2-01
Clique em Novo material. Ele já nasce como Por código, com um código gerado. Todo material pede os dados antes de abrir.
```

### m2-02 · Título, endereço e resumo
- **Ação:** digitar o título; abrir a aba **SEO** e mostrar o endereço se formando; escrever o resumo no campo logo abaixo do título.
- **Na tela:** "O endereço fica fixo depois da primeira publicação"

```narracao id=m2-02
O endereço nasce do título, sem acentos e com hífens. Atenção: após a primeira publicação, o endereço fica fixo mesmo mudando o título, protegendo links divulgados. Abaixo vai o resumo, exibido no site, na galeria e no Google.
```

### m2-04 · Capa
- **Ação:** arrastar uma imagem para "Adicionar capa (opcional)"; no editor de imagem, enquadrar e concluir; mostrar os botões **Enquadrar**, **Trocar**, **Tirar** e o controle **Foco**.

```narracao id=m2-04
A capa é opcional. Arraste uma imagem ou cole o endereço e enquadre em dezesseis por nove. Depois dá para Enquadrar, Trocar, Tirar ou ajustar o Foco vertical.
```

### m2-05 · Imagem sem fundo
- **Ação:** trocar a capa por um mockup de e-book em PNG transparente; mostrar a caixa **Imagem sem fundo** marcada sozinha.
- **Na tela:** lado a lado: recortada em 16:9 × inteira sobre fundo claro.

```narracao id=m2-05
Para mockups em PNG sem fundo, deixe marcada a opção Imagem sem fundo, que já liga sozinha no PNG. Assim a imagem aparece inteira sobre fundo claro, em vez de cortada.
```

---

## M3 · O texto e a prévia

### m3-01 · O editor
- **Ação:** clicar no corpo, digitar "/" e rolar o menu de blocos.

```narracao id=m3-01
O corpo usa o mesmo editor do blog. Digite barra para abrir os blocos: títulos, listas, imagens, colunas, divisória e chamada com botão.
```

### m3-02 · Peças de guia
- **Ação:** no menu "/", ir ao grupo **Peças de guia** e inserir um **Passo a passo** e uma **Checklist**.

```narracao id=m3-02
Em Peças de guia ficam os blocos próprios dos nossos guias, como sumário, alerta, passo a passo, checklist, comparação e perguntas frequentes, já com o visual do site.
```

### m3-04 · Modos e estados da prévia
- **Ação:** alternar **Editar**, **Lado a lado** e **Pré-visualizar**; depois alternar **Aberto** e **Antes de abrir**; clicar no título do formulário na prévia e mostrar o editor levando ao campo da aba Entrega.

```narracao id=m3-04
No topo, alterne entre Editar, Lado a lado e Pré-visualizar. A prévia tem dois estados: Aberto, com o conteúdo liberado, e Antes de abrir, com o formulário e a capa pequena. Clicar na prévia leva direto ao campo certo.
```

### m3-05 · HTML avançado
- **Tela:** um material montado pelo agente, com a etiqueta **HTML avançado** no topo.
- **Ação:** mudar uma letra do texto; mostrar o aviso vermelho e clicar em **Desfazer**.

```narracao id=m3-05
A etiqueta HTML avançado indica que o material foi montado em HTML, geralmente pelo agente. Mudar capa, acesso, arquivos e SEO é seguro. Editar o texto troca pelo editor visual e perde peças; se errar, clique em Desfazer antes de salvar.
```

---

## M4 · Arquivos e links

### m4-01 · Enviar arquivos
- **Ação:** lateral, aba **Arquivos**, botão **Enviar**; escolher dois arquivos; mostrar "Enviando…".

```narracao id=m4-01
Na aba Arquivos, clique em Enviar e suba PDF, planilha, apresentação, ZIP, imagem, áudio ou vídeo, até cinquenta megas cada.
```

### m4-02 · Nome do botão e ordem
- **Ação:** renomear "guia_v3_final.pdf" para "Guia completo (PDF)"; subir o segundo arquivo com a seta.
- **Na tela:** "O nome vira o texto do botão de download"

```narracao id=m4-02
O nome do arquivo vira o botão de download, então use algo claro, como Guia completo em PDF. As setas ordenam e a lixeira remove.
```

### m4-03 · Links externos
- **Ação:** **Adicionar** em Links externos; preencher "Planilha no Drive" e um endereço.

```narracao id=m4-03
Em Links externos, adicione endereços do Notion, Drive, Figma ou vídeo. Cada link vira um botão no topo, junto com os downloads.
```

### m4-04 · Só depois de liberar
- **Tela:** prévia em **Aberto**, mostrando os botões "Baixar ↓" e "Abrir ↗".

```narracao id=m4-04
Arquivos e links só chegam ao navegador depois que a pessoa envia o formulário. Antes disso, a página publicada não carrega nada desse conteúdo.
```

---

## M5 · Entrega: acesso, códigos e formulário

### m5-01 · Por código ou livre
- **Ação:** aba **Entrega**; passar o mouse em **Por código**, alternar para **Livre** mostrando que o campo de códigos some e voltar para **Por código**.

```narracao id=m5-01
Na aba Entrega, Por código é o padrão: só abre com código e fica fora da galeria e do Google. Em Livre, os códigos somem e o material entra na galeria. Nos dois, o formulário é obrigatório: nada abre sem pedir dados.
```

### m5-02 · Códigos de acesso
- **Ação:** em **Códigos de acesso**, digitar `rh2027` e apertar Enter.
- **Na tela:** "Código = a senha do material"

```narracao id=m5-02
Em Códigos de acesso, digite a senha do material e aperte Enter. O admin limpa espaços e acentos, aceita de quatro a quarenta caracteres e cada código é único. Não marque a rede no código; use o link da peça em Tráfego.
```

### m5-03 · Links prontos
- **Ação:** mostrar **Links prontos**, um por código, com a contagem de leads; clicar em copiar no segundo.

```narracao id=m5-03
Links prontos traz um link por código, com a contagem de leads. Divulgue sempre esse link completo: sem o código, a pessoa cai na tela pedindo o código. Clique no ícone para copiar.
```

### m5-05 · Qual formulário
- **Ação:** abrir o seletor **Formulário**; passar o mouse em "Editar perguntas em Formulários ↗".

```narracao id=m5-05
Em Formulário, escolha quais perguntas fazer. O padrão pede nome, e-mail e WhatsApp. Para perguntas próprias, copie o formulário Material na tela Formulários e escolha a cópia aqui.
```

### m5-06 · Tela de acesso deste material
- **Ação:** mostrar o texto cinza nos campos **Título**, **Texto** e **Botão**; escrever um título próprio; clicar em **Ver na prévia**.
- **Na tela:** "Em branco = vale o texto do formulário"

```narracao id=m5-06
Abaixo você personaliza Título, Texto e Botão só deste material. O texto cinza mostra o que vale hoje; em branco, usa o do formulário. Clique em Ver na prévia para conferir.
```

---

## M6 · SEO, publicar e conferir

### m6-01 · Como aparece no Google e visibilidade
- **Ação:** aba **SEO**; mostrar a prévia do Google, os contadores 60 e 160, e **Esconder do Google** ligado com o aviso "automático em Por código".

```narracao id=m6-01
Na aba SEO ficam o endereço e a prévia do Google: título até sessenta caracteres e descrição até cento e sessenta. Em branco, valem título e resumo. Em Por código, Esconder do Google liga sozinha; em Livre, ative só para tirar das buscas.
```

### m6-03 · Publicar
- **Ação:** ligar a chave **Publicar** no topo; clicar em **Salvar**; mostrar a faixa "Salvo e publicado no site."

```narracao id=m6-03
Para publicar, ligue a chave Publicar no topo e clique em Salvar até aparecer Salvo e publicado no site. Desligada, o material fica em rascunho.
```

### m6-04 · Conferir no site
- **Ação:** clicar em **Ver no site**; abrir o link com código numa janela anônima e mostrar o formulário.

```narracao id=m6-04
Clique em Ver no site e teste numa janela anônima, como visitante novo. Se mostrar a versão antiga, espere um minuto e recarregue.
```

### m6-05 · Tirar do ar
- **Ação:** desligar a chave, salvar; tentar sair com uma mudança sem salvar e mostrar "Sair sem salvar?".

```narracao id=m6-05
Para tirar do ar sem perder nada, desligue a chave Publicar e salve. Se tentar sair sem salvar, o admin avisa antes.
```

---

## M7 · O que o visitante vê

> Gravar este módulo no ambiente local (ver Produção). Enviar o formulário em produção cria um lead real e manda
> conversão para a Meta e o GA4.

### m7-02 · A página, preencher e abrir
- **Tela:** navegador anônimo, link com código.
- **Ação:** rolar do cabeçalho até o formulário; preencher nome, e-mail e WhatsApp de teste; clicar no botão; mostrar a página abrindo no topo, com os downloads e o sumário lateral.

```narracao id=m7-02
No site, o link com código leva direto ao formulário, com título, resumo e capa pequena. A pessoa preenche nome, e-mail, WhatsApp e perguntas extras, envia e o material abre na hora com downloads, links e sumário lateral.
```

### m7-03 · Quem volta não preenche de novo
- **Ação:** fechar e abrir o mesmo link no mesmo navegador; o material abre direto.

```narracao id=m7-03
Voltando pelo mesmo navegador, o material abre direto. E, conforme a regra do formulário, quem já deixou dados em outro formulário do site também pode pular.
```

### m7-04 · A galeria
- **Tela:** `/materiais`, com os cartões "Preencher e liberar".

```narracao id=m7-04
A galeria em barra materiais não está no menu nem no Google, e mostra só os materiais livres. Quem tem um código digita em Abrir com código e cai direto no formulário.
```

### m7-05 · Links antigos
- **Ação:** abrir `/materiais?codigo=<código existente>` e ver o redirecionamento; depois um código inexistente e o aviso "Esse código não abre nenhum material".

```narracao id=m7-05
Links antigos com o código depois de barra materiais continuam funcionando e redirecionam para o material certo. Se o código não existir mais, aparece um aviso e o campo para tentar outro.
```

---

## M8 · Os leads de cada material

> Este painel mostra nomes e e-mails reais. Gravar com dados de teste ou borrar na edição.

### m8-01 · Abrir o painel
- **Ação:** na lista, clicar no número da coluna **Leads**; fechar; abrir um material e clicar em **Ver leads**.

```narracao id=m8-01
Para ver quem pediu, clique no número da coluna Leads ou em Ver leads, dentro do material. Os pedidos aparecem do mais recente ao mais antigo.
```

### m8-02 · Filtrar por código e copiar e-mails
- **Ação:** clicar em **Todos**, depois em cada código, depois em **Sem código**; clicar em **Copiar e-mails** ("E-mails copiados") e em **Abrir em Leads**.
- **Na tela:** "Qual post trouxe mais gente?"

```narracao id=m8-02
No topo, filtre por Todos, por cada código com sua contagem, ou por Sem código, para material livre e banner do blog. Copiar e-mails traz o filtro atual sem repetidos, e Abrir em Leads leva ao CRM.
```

### m8-04 · O lead no CRM
- **Tela:** ficha de um lead de material.
- **Ação:** destacar as etiquetas **Material** e **Código …**, a mensagem "Pediu o material … pelo código …" e **Respostas do formulário**.

```narracao id=m8-04
No CRM, o lead chega com as etiquetas Material e Código seguido do código, a mensagem indicando o material e o código, e as respostas extras em Respostas do formulário.
```

### m8-05 · Detalhes
- **Na tela:** "Arquivados não contam · Cuidado ao compartilhar a tela"

```narracao id=m8-05
Dois cuidados: leads arquivados não entram na contagem, e atenção ao gravar ou compartilhar a tela, porque esse painel mostra nomes e e-mails reais.
```

---

## M9 · O que trabalha junto com Materiais

### m9-01 · Formulários
- **Tela:** admin › **Formulários**, grupo de Materiais; abrir o "Material".

```narracao id=m9-01
Três telas trabalham junto com Materiais. Em Formulários, você edita até trinta perguntas e os textos padrão da tela de acesso. Nome, e-mail e WhatsApp são fixos.
```

### m9-02 · Quem já deixou os dados
- **Ação:** mostrar as três opções da regra de pular.

```narracao id=m9-02
Ali também fica a regra de pular: sempre pedir, pular quem já enviou nome, e-mail e WhatsApp no site, ou pular até quem só assinou o blog. Mesmo pulando, o lead entra no CRM.
```

### m9-03 · E-mail de entrega
- **Tela:** admin › **Automações**, fluxo **Entrega do material**.
- **Na tela:** `{{material}}` e `{{link_material}}`

```narracao id=m9-03
Em Automações, o fluxo Entrega do material manda o e-mail automático, uma vez por pessoa e por material. No modelo, use material para o título e link material para o endereço, entre chaves duplas.
```

### m9-04 · Banner do blog
- **Tela:** admin › **Blog**, um artigo com o banner; abrir "Material do banner" e escolher um material.

```narracao id=m9-04
No Blog, artigos com o banner Material gratuito permitem escolher o Material do banner. Quem preenche entra na newsletter e abre sem código. Sem material escolhido, o banner avisa que a equipe envia por e-mail.
```

---

## M10 · Antes de divulgar

### m10-01 · Checklist
- **Na tela:** a checklist, um item por vez.

```narracao id=m10-01
Antes de divulgar, confira cinco pontos: título e resumo claros, capa enquadrada, arquivos com nomes legíveis, link com código nos materiais por código, e chave Publicar ligada com salvamento confirmado.
```

### m10-02 · Erros comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=m10-02
Evite os cinco erros comuns: mandar link por código sem o código, usar código para marcar a rede em vez do link da peça em Tráfego, mudar o título achando que o endereço muda, excluir quando era para despublicar, e esquecer que material livre publicado aparece na galeria.
```

### m10-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=m10-03
Se travar em algum passo, abra a Documentação no fim do menu do admin ou chame a equipe. Bons materiais.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M1 a M6, M9 | admin de produção, com um material de teste em **rascunho** (excluir no fim) | as telas são as de verdade e rascunho não aparece no site |
| M7 e o envio do formulário | admin, site e API locais (`pnpm dev`, API com banco de teste, ver `CLAUDE.md` e `docs/ambientes/`) | o envio em produção cria lead real e manda conversão para a Meta e o GA4 |
| M8 | local, ou produção com nomes e e-mails borrados | o painel mostra dados pessoais |
| M0, M10 | quadros feitos no OpenCut | não são telas |

Os estados **Aberto** e **Antes de abrir** da prévia (m3-04) desenham exatamente o site, sem enviar nada: servem de
plano B para M7 se o ambiente local não estiver de pé.

### 2. Captura (OBS)
- 1920×1080, 30 fps, tema claro do admin, zoom do navegador em 125%, barra de favoritos escondida, notificações do sistema desligadas.
- Um arquivo por cena, com o id no nome (`m5-02.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
- Mouse devagar; pausa de meio segundo antes de cada clique, para a edição ter onde cortar.
- Material de exemplo: use os três publicados para a lista e um "Material de teste (onboarding)" para criar e editar.

### 3. Voz (ElevenLabs)
O `gerar-audio.mjs` lê os blocos `narracao` deste arquivo e grava um MP3 por cena em `audio/` (fora do git).

```powershell
node docs/onboarding/gerar-audio.mjs materiais --seco
```

O `--seco` só lista as cenas, os caracteres e a duração estimada, sem gastar crédito. Para gerar, as variáveis
`ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` precisam estar no `.env` da raiz (nunca no chat nem no git):

```powershell
node --env-file=.env docs/onboarding/gerar-audio.mjs materiais --so m0-01
```

Gere primeiro uma cena só, ouça e ajuste voz e pronúncia; depois rode sem `--so` para o resto. Cenas que já têm MP3
são puladas; `--refazer` gera de novo. `--so m3` gera só o módulo 3. Modelo padrão: `eleven_multilingual_v2`
(troque com `ELEVENLABS_MODEL`). Siglas que a voz lê errado vão no mapa `PRONUNCIA` do script, não no texto daqui.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/mX-*.mp3` e as capturas `mX-*.mp4` do módulo. Na linha do tempo, cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio, nunca o contrário. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela" de cada cena) em fonte da marca, no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (códigos, contadores, chaves).
6. Trilha opcional bem baixa, por volta de −24 dB, e sem trilha nos trechos de m1-05 e m8-05 (avisos).
7. Exportar MP4 H.264 1080p, nome `onboarding-materiais-mX.mp4`.

### 5. Revisão antes de publicar os vídeos
- [ ] Nenhum nome, e-mail ou telefone real visível.
- [ ] Os rótulos da tela batem com o que a voz fala (se o admin mudou, regravar a cena).
- [ ] Nenhum lead nem material de teste sobrou em produção.
- [ ] Áudio sem cortes no começo e no fim de cada cena.
- [ ] Cada vídeo assistido inteiro por alguém que não conhece a tela.

### 6. Quando a tela mudar
Mudou um rótulo ou um fluxo de Materiais: ajuste o bloco `narracao` da cena aqui, rode `gerar-audio.mjs --so <id>
--refazer`, regrave a captura do mesmo id e troque os dois no projeto do OpenCut. O resto do vídeo fica.

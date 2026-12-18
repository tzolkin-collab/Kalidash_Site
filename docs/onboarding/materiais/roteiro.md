# Onboarding de Materiais: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a usar **Materiais** de ponta a ponta: criar no admin, divulgar o link com
código, ver o que o visitante vê e acompanhar os leads. Escrito em 18/12/2026 a partir do código de
`apps/admin/src/features/materials`, `apps/site/src/app/materiais` e `apps/api/internal/materials`.

| | |
|---|---|
| **Para quem** | Quem publica conteúdo (permissão de publicar no blog) e quem acompanha os leads e a divulgação |
| **Ao final, a pessoa sabe** | criar e publicar um material, usar o código como senha do material e mandar sempre o link com ele, medir cada rede pelo link da peça em Tráfego, conferir as duas telas do site, achar os leads por código, ligar o material ao formulário, ao e-mail automático e ao banner do blog |
| **Formato** | 11 vídeos (M0 a M10), 16:9, 1920×1080, um assunto por vídeo, de 1 a 2 minutos cada |
| **Duração total** | 52 cenas, cerca de 13 minutos de narração e uns 17 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 10.700 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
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
Este é o onboarding de Materiais da Kalidash. Material é um guia, uma planilha ou um modelo que a gente entrega em troca do contato da pessoa. Em vídeos curtos, você vai aprender a criar, publicar, divulgar e acompanhar um material, do admin até o lead no CRM.
```

### m0-02 · O caminho
- **Tela:** quadro animado com cinco passos (fazer no OpenCut): Admin → Link com código → Formulário → Material aberto → Lead.
- **Na tela:** os cinco passos acendendo um a um, no ritmo da voz.

```narracao id=m0-02
O caminho é sempre o mesmo. Você cria o material no admin e copia o link com o código. Esse link vai para um post, um vídeo ou um e-mail. A pessoa clica, cai direto no formulário, preenche nome, e-mail e WhatsApp, e o material abre na hora, ali mesmo.
```

### m0-03 · O que acontece sozinho
- **Tela:** o mesmo quadro, com três saídas a partir de "Formulário": Leads, E-mail, Analytics e Meta.
- **Na tela:** "Etiquetas Material + Código" · "E-mail Entrega do material" · "Conversão de inscrição"

```narracao id=m0-03
Enquanto isso, três coisas acontecem sozinhas. O contato entra em Leads com a etiqueta Material e a etiqueta do código. Se a automação estiver ligada, a pessoa recebe um e-mail com o link do material. E a conversão é registrada no Google Analytics e na Meta. Você só acompanha.
```

### m0-04 · O código é a senha
- **Tela:** barra de endereço do navegador com `.../materiais/o-dia-que-o-claude-dominou-o-mercado?codigo=mercado26`, com o trecho do código destacado.
- **Na tela:** "Material por código só abre com o código."

```narracao id=m0-04
Uma regra que vale para tudo o que vem a seguir: no material por código, o código é a senha. Sem ele, o material não abre. Por isso o link que você divulga já leva o código no final, e quem tiver só o código pode digitá-lo no site.
```

---

## M1 · A lista de Materiais

### m1-01 · Onde fica
- **Tela:** admin, barra lateral aberta, grupo **Conteúdo e conexões**.
- **Ação:** passar o mouse em Materiais e clicar.

```narracao id=m1-01
No admin, o menu Materiais fica no grupo Conteúdo e conexões. Para ver esse menu, seu acesso precisa ter permissão de publicar no blog. Sem ela, a tela não aparece para você.
```

### m1-02 · As colunas
- **Tela:** lista de Materiais com os três materiais publicados.
- **Ação:** passar o mouse em cada cabeçalho, da esquerda para a direita.
- **Na tela:** destacar cada coluna enquanto a voz fala dela.

```narracao id=m1-02
Cada linha é um material. A primeira coluna mostra a capa, o título e o endereço no site. Acesso diz se ele é por código ou livre, e quais códigos ele tem. Leads mostra quantas pessoas já pediram. Depois vêm o número de arquivos, se está publicado ou em rascunho, e a data da última mudança.
```

### m1-03 · Busca
- **Ação:** digitar um código existente na busca ("Buscar por título, endereço ou código…").

```narracao id=m1-03
A busca encontra por título, por endereço ou por código. É útil quando alguém pergunta de qual material é o código que está num vídeo antigo.
```

### m1-04 · Ações da linha
- **Ação:** passar o mouse nos três ícones do fim da linha: copiar, abrir no site, excluir. Clicar em copiar e mostrar o "✓".

```narracao id=m1-04
No fim da linha ficam três ações. Copiar o link, que já vem com o primeiro código quando o material é por código. Abrir no site, que só aparece para os publicados. E excluir.
```

### m1-05 · Excluir é para sempre
- **Ação:** clicar na lixeira, mostrar a janela "Excluir material?" e clicar em **Cancelar**.
- **Na tela:** "Para tirar do ar: despublicar (M6)"

```narracao id=m1-05
Cuidado com o excluir. O material sai do site na hora, os links com código param de funcionar e não dá para desfazer. Se a ideia é só tirar do ar, despublique. A gente vê como no vídeo seis.
```

---

## M2 · Criar: título, resumo e capa

### m2-01 · Novo material
- **Tela:** lista de Materiais.
- **Ação:** clicar em **Novo material**; abrir a aba **Entrega** na lateral e mostrar o código já gerado.

```narracao id=m2-01
Clique em Novo material. O editor já abre como material por código, com um código gerado. Ou seja: por padrão, todo material novo só abre com o código e, como todos, pede os dados antes de abrir.
```

### m2-02 · Título e endereço
- **Ação:** digitar o título; abrir a aba **SEO** e mostrar o endereço se formando.
- **Na tela:** "O endereço fica fixo depois da primeira publicação"

```narracao id=m2-02
Escreva o título. O endereço do material nasce dele, sem acentos e com hífens. Atenção: depois da primeira publicação, o endereço fica fixo, mesmo que você mude o título. Isso protege os links que já foram divulgados.
```

### m2-03 · Resumo
- **Ação:** escrever o resumo no campo logo abaixo do título.

```narracao id=m2-03
Logo abaixo vai o resumo: uma ou duas frases sobre o que a pessoa leva. Ele aparece embaixo do título no site, no cartão da galeria e no resultado do Google.
```

### m2-04 · Capa
- **Ação:** arrastar uma imagem para "Adicionar capa (opcional)"; no editor de imagem, enquadrar e concluir; mostrar os botões **Enquadrar**, **Trocar**, **Tirar** e o controle **Foco**.

```narracao id=m2-04
A capa é opcional, mas faz diferença. Arraste uma imagem ou cole um endereço. No editor de imagem, ajuste o enquadramento em dezesseis por nove. Depois, dá para enquadrar de novo, trocar, tirar ou mexer no foco vertical.
```

### m2-05 · Imagem sem fundo
- **Ação:** trocar a capa por um mockup de e-book em PNG transparente; mostrar a caixa **Imagem sem fundo** marcada sozinha.
- **Na tela:** lado a lado: recortada em 16:9 × inteira sobre fundo claro.

```narracao id=m2-05
Se a capa for um mockup de e-book em PNG sem fundo, deixe marcada a opção Imagem sem fundo. Ela já vem marcada quando você escolhe um PNG. Assim, a imagem aparece inteira, sobre um fundo claro, em vez de cortada.
```

---

## M3 · O texto e a prévia

### m3-01 · O editor
- **Ação:** clicar no corpo, digitar "/" e rolar o menu de blocos.

```narracao id=m3-01
O corpo do material usa o mesmo editor do blog. Digite barra para abrir o menu de blocos: títulos, listas, imagens, foto e texto lado a lado, duas colunas, linha divisória e chamada com botão.
```

### m3-02 · Peças de guia
- **Ação:** no menu "/", ir ao grupo **Peças de guia** e inserir um **Passo a passo** e uma **Checklist**.

```narracao id=m3-02
No grupo Peças de guia estão os blocos dos nossos guias: sumário, resposta curta, alerta, cartões, passo a passo, erro e correção, comparação, checklist, perguntas frequentes, fórmula e prompt. Cada peça já aparece no editor com o desenho do site.
```

### m3-03 · Editar, lado a lado, pré-visualizar
- **Ação:** clicar em **Editar**, depois **Lado a lado**, depois **Pré-visualizar**; voltar para **Lado a lado** e digitar uma frase vendo a prévia mudar.

```narracao id=m3-03
No topo, escolha como trabalhar: Editar, Lado a lado ou Pré-visualizar. Lado a lado mostra o site desenhando o material enquanto você escreve.
```

### m3-04 · Os dois estados da prévia
- **Ação:** alternar **Aberto** e **Antes de abrir**; clicar no título do formulário na prévia e mostrar o editor levando ao campo da aba Entrega.

```narracao id=m3-04
Quando o material pede dados, a prévia tem dois estados. Aberto mostra o material liberado, com arquivos e texto. Antes de abrir mostra a tela do formulário, com a capa pequena e o nome do material, do jeito que a pessoa vai ver. Clique em qualquer parte da prévia, e o editor leva você até o campo certo.
```

### m3-05 · HTML avançado
- **Tela:** um material montado pelo agente, com a etiqueta **HTML avançado** no topo.
- **Ação:** mudar uma letra do texto; mostrar o aviso vermelho e clicar em **Desfazer**.

```narracao id=m3-05
Se aparecer a etiqueta HTML avançado, o material foi montado em HTML, geralmente pelo agente. Mudar capa, acesso, arquivos e SEO é seguro. Mexer no texto troca o HTML pelo editor visual, e algumas peças se perdem. Se isso acontecer sem querer, clique em Desfazer antes de salvar.
```

---

## M4 · Arquivos e links

### m4-01 · Enviar arquivos
- **Ação:** lateral, aba **Arquivos**, botão **Enviar**; escolher dois arquivos; mostrar "Enviando…".

```narracao id=m4-01
Na lateral, abra a aba Arquivos. Clique em Enviar e escolha um ou vários arquivos: PDF, planilha, apresentação, ZIP, imagem, áudio ou vídeo, até cinquenta megas cada.
```

### m4-02 · Nome do botão e ordem
- **Ação:** renomear "guia_v3_final.pdf" para "Guia completo (PDF)"; subir o segundo arquivo com a seta.
- **Na tela:** "O nome vira o texto do botão de download"

```narracao id=m4-02
O nome de cada arquivo vira o texto do botão de download no site. Troque o nome técnico por algo claro, como Guia completo em PDF. As setas mudam a ordem, e a lixeira tira o arquivo da lista.
```

### m4-03 · Links externos
- **Ação:** **Adicionar** em Links externos; preencher "Planilha no Drive" e um endereço.

```narracao id=m4-03
Em Links externos, adicione endereços do Notion, do Drive, do Figma ou de um vídeo. Cada link vira um botão no topo do material, junto com os downloads.
```

### m4-04 · Só depois de liberar
- **Tela:** prévia em **Aberto**, mostrando os botões "Baixar ↓" e "Abrir ↗".

```narracao id=m4-04
Quando o material pede dados, arquivos e links só chegam ao navegador depois que a pessoa preenche o formulário. A página publicada não carrega nada disso antes.
```

---

## M5 · Entrega: acesso, códigos e formulário

### m5-01 · Por código ou livre
- **Ação:** aba **Entrega**; passar o mouse em **Por código** e em **Livre**.

```narracao id=m5-01
A aba Entrega define quem abre o material. Por código é o padrão: o material só abre com o código, não aparece na galeria e fica fora do Google. Livre abre sem código e aparece na galeria. Nos dois, a pessoa preenche os dados antes de abrir.
```

### m5-02 · Códigos de acesso
- **Ação:** em **Códigos de acesso**, digitar `rh2027` e apertar Enter.
- **Na tela:** "Código = a senha do material"

```narracao id=m5-02
Os códigos de acesso são a senha do material. Para criar um, digite em Códigos de acesso e aperte Enter. O admin tira espaços e acentos sozinho. Use de quatro a quarenta letras ou números, e lembre que cada código pertence a um material só. A rede de onde a pessoa veio não vai no código: ela é medida pelo link da peça, em Tráfego.
```

### m5-03 · Links prontos
- **Ação:** mostrar **Links prontos**, um por código, com a contagem de leads; clicar em copiar no segundo.

```narracao id=m5-03
Embaixo aparecem os links prontos, um por código, com quantos leads já entraram por cada um. É esse link, com o código no final, que você divulga: sem o código, a pessoa cai na tela que pede o código. Clique no ícone para copiar.
```

### m5-04 · Livre
- **Ação:** escolher **Livre** e mostrar que o campo de códigos some; voltar para **Por código**.

```narracao id=m5-04
Se escolher Livre, o campo de códigos some: o material abre sem código e aparece na galeria. Mesmo assim, a pessoa preenche o formulário antes e vira lead. Não existe material que abra sem pedir os dados.
```

### m5-05 · Qual formulário
- **Ação:** abrir o seletor **Formulário**; passar o mouse em "Editar perguntas em Formulários ↗".

```narracao id=m5-05
Em Formulário, escolha quais perguntas o material faz. O padrão pede nome, e-mail e WhatsApp. Se você precisa de perguntas próprias, crie uma cópia do formulário Material na tela Formulários e escolha a cópia aqui.
```

### m5-06 · Tela de acesso deste material
- **Ação:** mostrar o texto cinza nos campos **Título**, **Texto** e **Botão**; escrever um título próprio; clicar em **Ver na prévia**.
- **Na tela:** "Em branco = vale o texto do formulário"

```narracao id=m5-06
Por último, a tela de acesso deste material: título, texto e botão só dele. O texto cinza dentro de cada campo é o que vale hoje. Deixe em branco para usar o do formulário. Use Ver na prévia para conferir.
```

---

## M6 · SEO, publicar e conferir

### m6-01 · Como aparece no Google
- **Ação:** aba **SEO**; mostrar a prévia do Google e os contadores 60 e 160.

```narracao id=m6-01
Na aba SEO, você vê o endereço e uma prévia de como o material aparece no Google. O título pode ter até sessenta caracteres, e a descrição, até cento e sessenta. Em branco, valem o título e o resumo.
```

### m6-02 · Esconder do Google
- **Ação:** mostrar **Esconder do Google** ligado e o aviso "automático em Por código".

```narracao id=m6-02
A chave Esconder do Google fica ligada sozinha em material por código, porque ele só abre com o código. Em material livre, ligue se ele não deve aparecer nas buscas.
```

### m6-03 · Publicar
- **Ação:** ligar a chave **Publicar** no topo; clicar em **Salvar**; mostrar a faixa "Salvo e publicado no site."

```narracao id=m6-03
Para publicar, ligue a chave no topo e clique em Salvar. A mensagem Salvo e publicado no site confirma. Sem a chave, o material fica como rascunho e não aparece em lugar nenhum.
```

### m6-04 · Conferir no site
- **Ação:** clicar em **Ver no site**; abrir o link com código numa janela anônima e mostrar o formulário.

```narracao id=m6-04
Clique em Ver no site e confira numa janela anônima, que é como um visitante novo vê. Se o site ainda mostrar a versão antiga, espere um minuto e recarregue.
```

### m6-05 · Tirar do ar
- **Ação:** desligar a chave, salvar; tentar sair com uma mudança sem salvar e mostrar "Sair sem salvar?".

```narracao id=m6-05
Para tirar do ar, desligue a chave e salve. O material sai do site, mas nada se perde. E, se você tentar sair do editor sem salvar, o admin avisa antes.
```

---

## M7 · O que o visitante vê

> Gravar este módulo no ambiente local (ver Produção). Enviar o formulário em produção cria um lead real e manda
> conversão para a Meta e o GA4.

### m7-01 · A página do material
- **Tela:** navegador anônimo, link com código.
- **Ação:** rolar devagar do cabeçalho até o formulário.

```narracao id=m7-01
Agora o outro lado. A pessoa clica no link com código e cai direto na página do material: um cabeçalho escuro com o título e o resumo e, logo abaixo, o formulário, com a capa pequena ao lado, como um produto numa página de compra.
```

### m7-02 · Preencher e abrir
- **Ação:** preencher nome, e-mail e WhatsApp de teste; clicar no botão; mostrar a página abrindo no topo, com os downloads e o sumário lateral.

```narracao id=m7-02
Ela preenche nome, e-mail, WhatsApp e as perguntas do formulário escolhido, e clica no botão. O material abre na hora: botões para baixar os arquivos, botões dos links e o texto com o sumário lateral, igual aos guias do blog.
```

### m7-03 · Quem volta não preenche de novo
- **Ação:** fechar e abrir o mesmo link no mesmo navegador; o material abre direto.

```narracao id=m7-03
Se ela voltar pelo mesmo navegador, o material abre direto, sem formulário. E, dependendo da regra do formulário, quem já deixou os dados em outro formulário do site também pode abrir sem preencher de novo.
```

### m7-04 · A galeria
- **Tela:** `/materiais`, com os cartões "Preencher e liberar".

```narracao id=m7-04
Existe também a galeria, no endereço barra materiais. Ela não tem link no menu do site e não aparece no Google, e mostra só os materiais livres. Os por código ficam de fora, mas quem tem o código digita no campo Abrir com código e cai direto no formulário do material.
```

### m7-05 · Links antigos
- **Ação:** abrir `/materiais?codigo=<código existente>` e ver o redirecionamento; depois um código inexistente e o aviso "Esse código não abre nenhum material".

```narracao id=m7-05
Links antigos, com o código depois de barra materiais, continuam funcionando: o site descobre de qual material é o código e leva até ele. Se o código não existe mais, a pessoa vê um aviso e o campo para tentar outro código.
```

---

## M8 · Os leads de cada material

> Este painel mostra nomes e e-mails reais. Gravar com dados de teste ou borrar na edição.

### m8-01 · Abrir o painel
- **Ação:** na lista, clicar no número da coluna **Leads**; fechar; abrir um material e clicar em **Ver leads**.

```narracao id=m8-01
Para ver quem pediu o material, clique no número da coluna Leads, na lista, ou em Ver leads, dentro do material. Abre um painel com todos os pedidos, do mais recente para o mais antigo.
```

### m8-02 · Filtrar por código
- **Ação:** clicar em **Todos**, depois em cada código, depois em **Sem código**.
- **Na tela:** "Qual post trouxe mais gente?"

```narracao id=m8-02
Os botões no topo filtram por código: todos, cada código com a sua contagem, e Sem código, para quem abriu um material livre ou entrou pelo banner do blog. É assim que você vê quantas pessoas entraram com cada código.
```

### m8-03 · Copiar e-mails
- **Ação:** clicar em **Copiar e-mails**, mostrar "E-mails copiados"; clicar em **Abrir em Leads**.

```narracao id=m8-03
Copiar e-mails copia a lista do filtro atual, sem repetidos, pronta para colar numa campanha. Abrir em Leads leva você para o CRM.
```

### m8-04 · O lead no CRM
- **Tela:** ficha de um lead de material.
- **Ação:** destacar as etiquetas **Material** e **Código …**, a mensagem "Pediu o material … pelo código …" e **Respostas do formulário**.

```narracao id=m8-04
No CRM, o lead chega com a etiqueta Material e com a etiqueta Código, seguida do código. A mensagem diz qual material a pessoa pediu e por qual código, e as respostas extras ficam em Respostas do formulário.
```

### m8-05 · Detalhes
- **Na tela:** "Arquivados não contam · Cuidado ao compartilhar a tela"

```narracao id=m8-05
Dois detalhes. Leads arquivados não entram nessa contagem. E cuidado ao gravar ou compartilhar a tela: esse painel mostra nomes e e-mails de verdade.
```

---

## M9 · O que trabalha junto com Materiais

### m9-01 · Formulários
- **Tela:** admin › **Formulários**, grupo de Materiais; abrir o "Material".

```narracao id=m9-01
Três telas trabalham junto com Materiais. A primeira é Formulários. Lá você edita as perguntas, até trinta por formulário, e os textos padrão da tela de acesso. Nome, e-mail e WhatsApp são fixos e não saem.
```

### m9-02 · Quem já deixou os dados
- **Ação:** mostrar as três opções da regra de pular.

```narracao id=m9-02
Ainda em Formulários fica a regra de quem já deixou os dados. Sempre pedir. Pular para quem já deixou nome, e-mail e WhatsApp em outro formulário do site. Ou pular até para quem só se inscreveu no blog. Quando pula, o pedido entra no CRM do mesmo jeito.
```

### m9-03 · E-mail de entrega
- **Tela:** admin › **Automações**, fluxo **Entrega do material**.
- **Na tela:** `{{material}}` e `{{link_material}}`

```narracao id=m9-03
A segunda é Automações. O fluxo Entrega do material manda um e-mail quando alguém pede um material, uma vez por pessoa e por material. No modelo do e-mail, use material para o título e link material para o endereço, os dois entre chaves duplas.
```

### m9-04 · Banner do blog
- **Tela:** admin › **Blog**, um artigo com o banner; abrir "Material do banner" e escolher um material.

```narracao id=m9-04
A terceira é o Blog. Num artigo que tem o banner Material gratuito, escolha qual material o banner entrega. Quem deixa nome e e-mail ali entra na newsletter e abre o material sem código. Sem material escolhido, o banner avisa que a equipe envia por e-mail.
```

### m9-05 · Resumo
- **Tela:** quadro com as quatro telas e uma frase de cada.

```narracao id=m9-05
Em resumo: Materiais guarda o conteúdo e os códigos, Formulários decide as perguntas, Automações manda o e-mail e o Blog oferece o material dentro dos artigos.
```

---

## M10 · Antes de divulgar

### m10-01 · Checklist
- **Na tela:** a checklist, um item por vez.

```narracao id=m10-01
Antes de divulgar qualquer material, confira cinco coisas. Título e resumo claros. Capa enquadrada. Arquivos com nomes legíveis. O link com o código, no material por código. E a chave de publicar ligada, com o salvar confirmado.
```

### m10-02 · Erros comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=m10-02
Agora, os erros mais comuns. Mandar o link de um material por código sem o código: a pessoa fica presa na tela que pede o código. Usar o código para marcar a rede, que é papel do link da peça em Tráfego. Mudar o título achando que o endereço muda junto. Excluir quando era para despublicar. E esquecer que todo material livre publicado aparece na galeria.
```

### m10-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=m10-03
Pronto. Se travar em algum passo, abra a Documentação, no fim do menu do admin, ou chame a equipe. Bons materiais e boas conversões.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M1 a M6, M9 | admin de produção, com um material de teste em **rascunho** (excluir no fim) | as telas são as de verdade e rascunho não aparece no site |
| M7 e o envio do formulário | admin, site e API locais (`pnpm dev`, API com banco de teste, ver `CLAUDE.md` e `docs/ambientes/`) | o envio em produção cria lead real e manda conversão para a Meta e o GA4 |
| M8 | local, ou produção com nomes e e-mails borrados | o painel mostra dados pessoais |
| M0, m9-05, M10 | quadros feitos no OpenCut | não são telas |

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
node docs/onboarding/materiais/gerar-audio.mjs --seco
```

O `--seco` só lista as cenas, os caracteres e a duração estimada, sem gastar crédito. Para gerar, as variáveis
`ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` precisam estar no `.env` da raiz (nunca no chat nem no git):

```powershell
node --env-file=.env docs/onboarding/materiais/gerar-audio.mjs --so m0-01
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

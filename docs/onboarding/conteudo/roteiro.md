# Onboarding de Conteúdo: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a usar as telas de conteúdo do admin: **Blog** (`/blog`) e **Formulários**
(`/formularios`). Escrito em 21/12/2026 a partir do código de `apps/admin/src/features/blog`,
`apps/admin/src/features/forms`, `apps/site/src/app/blog`, `apps/api/internal/blog` e `apps/api/internal/siteforms`.

| | |
|---|---|
| **Para quem** | Quem escreve e publica no blog e quem decide o que os formulários do site perguntam (as duas telas pedem a permissão de escrever no blog) |
| **Ao final, a pessoa sabe** | achar e filtrar os artigos, criar um artigo do título ao endereço, enquadrar a capa, montar o texto com os blocos e as peças de guia, trabalhar com a prévia lado a lado, assinar o artigo, ajustar o SEO, publicar e despublicar com segurança, oferecer um material dentro do artigo, saber onde o blog pede e-mail, e editar as perguntas, os textos e a regra de pular de cada formulário, sabendo para onde vai cada envio |
| **Formato** | 16 vídeos (M0 a M15), 16:9, 1920×1080, um assunto por vídeo, de 1 a 3 minutos cada |
| **Duração total** | 67 cenas, cerca de 24 minutos de narração e uns 31 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 20.000 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-02`). O mesmo id nomeia o arquivo de captura (`m3-02.mp4`) e o de áudio
(`audio/m3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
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
Este é o onboarding de Conteúdo da Kalidash: as telas Blog e Formulários do admin. Em vídeos curtos, você vai aprender a escrever e publicar um artigo, montar as peças do texto, oferecer um material dentro do artigo e decidir o que cada formulário do site pergunta.
```

### m0-02 · O caminho
- **Tela:** quadro animado (OpenCut): Admin › Blog → Artigo publicado → Pedido de e-mail → Newsletter ou Leads.
- **Na tela:** os quatro passos acendendo um a um, no ritmo da voz.

```narracao id=m0-02
O caminho é este. Você escreve o artigo no Blog e liga a chave de publicar: ele aparece em kalidash ponto com, barra blog. Quem lê encontra pedidos de e-mail no artigo, e quem deixa os dados entra na lista da newsletter ou, nos formulários de material e de diagnóstico, vira lead no CRM. A tela Formulários é onde você decide quais perguntas cada um desses formulários faz.
```

### m0-03 · As duas telas e quem entra nelas
- **Tela:** admin, barra lateral aberta no grupo **Conteúdo e conexões**.
- **Ação:** passar o mouse em Blog e em Formulários.
- **Na tela:** "Permissão: escrever no blog"

```narracao id=m0-03
Duas telas, dois papéis. Blog guarda os artigos, as categorias e os textos do blog. Formulários guarda as perguntas e os textos de todo formulário que o site desenha. As duas ficam no grupo Conteúdo e conexões do menu, e as duas pedem a permissão de escrever no blog: sem ela, esses itens nem aparecem na barra lateral.
```

---

## M1 · A lista do Blog

### m1-01 · Onde fica
- **Tela:** admin, barra lateral.
- **Ação:** clicar em **Blog**; mostrar o cabeçalho e o botão **Novo artigo**.

```narracao id=m1-01
Comece pelo menu. No grupo Conteúdo e conexões, clique em Blog. A tela se chama Blog, com o subtítulo Artigos e guias publicados no blog da Kalidash, e o botão Novo artigo fica no canto direito.
```

### m1-02 · As abas
- **Ação:** passar o mouse nas seis abas, da esquerda para a direita.
- **Na tela:** destacar cada aba enquanto a voz fala dela.

```narracao id=m1-02
No topo há seis abas. Galeria principal e Textos e blocos cuidam da página do blog inteira. Categorias mostra quantas categorias existem. Todos, Publicados e Rascunhos filtram os artigos, cada uma com a contagem ao lado. Todos é a que abre primeiro.
```

### m1-03 · As colunas
- **Tela:** aba **Todos**, com a lista cheia.
- **Ação:** passar o mouse em cada cabeçalho; no fim, clicar numa linha e voltar.

```narracao id=m1-03
Na lista, cada linha é um artigo. A primeira coluna traz o título e, embaixo, o endereço, começando por barra blog. Uma estrela amarela antes do título quer dizer artigo em destaque. Depois vêm o status, publicado ou rascunho, o autor, as categorias e a data da última mudança. Clicar em qualquer parte da linha abre o artigo.
```

### m1-04 · Busca e categorias
- **Ação:** digitar um endereço na busca; limpar; clicar num botão de categoria e depois em **Todas as categorias**.

```narracao id=m1-04
A busca encontra por título, por endereço ou por categoria. Logo ao lado ficam os botões das categorias cadastradas, mais o botão Todas as categorias. A busca, a categoria e a aba escolhida funcionam juntas.
```

### m1-05 · Rodapé, lista vazia e erro
- **Ação:** mudar "Por página" para 20; filtrar por algo que não existe e mostrar o estado vazio.
- **Na tela:** "Erro? Tentar de novo antes de recomeçar"

```narracao id=m1-05
No rodapé da lista você escolhe quantos artigos ver por página: dez, vinte ou cinquenta. Se o filtro não achar nada, aparece Nenhum artigo. E se a lista não vier do servidor, aparece um aviso vermelho com o botão Tentar de novo: clique nele antes de achar que alguma coisa se perdeu.
```

---

## M2 · As outras abas: galeria, textos e categorias

### m2-01 · Galeria principal
- **Ação:** abrir a aba **Galeria principal**, clicar em **Editar Galeria Principal**; mostrar os três campos do cabeçalho e os modos no topo.
- **Na tela:** "Chapéu · Título principal · Descrição"

```narracao id=m2-01
A aba Galeria principal é o topo da página barra blog. Clique em Editar Galeria Principal. O cabeçalho tem três campos: o chapéu, que é a frase pequena acima do título; o título principal, que você quebra em duas linhas com Enter; e a descrição institucional, que aparece na coluna da direita. Em cima ficam os modos Formulário, Lado a lado e Pré-visualizar.
```

### m2-02 · A ordem dos artigos
- **Ação:** trocar o artigo em destaque, subir e descer um artigo com as setas; sair sem salvar.
- **Na tela:** "Define a ordem, não quem aparece"

> Confirmado em `apps/api/internal/blog/blog.go` (`orderGallery`): a galeria define **a ordem**, não quem aparece —
> "nada é descartado". Artigo publicado fora dela entra depois dos curados, por data.

```narracao id=m2-02
Mais abaixo fica a ordem dos cartões. O primeiro é o artigo em destaque, e você troca por qualquer publicado. As setas sobem e descem cada artigo. E entenda bem o que essa lista é: ela diz em que ordem os artigos aparecem, não quais aparecem. Artigo publicado que não estiver aqui entra no site do mesmo jeito, depois dos que você ordenou, pela data. Para tirar do site, só despublicando.
```

### m2-03 · Textos e blocos
- **Ação:** abrir a aba **Textos e blocos**, rolar os grupos, apagar um campo e mostrar o texto cinza voltando; clicar em **Ver o blog**.
- **Na tela:** "Campo apagado = texto original"

```narracao id=m2-03
A aba Textos e blocos tem os textos que valem para o blog inteiro: rótulos, estados vazios, o bloco do fim do artigo, os artigos relacionados e o compartilhar. Campo apagado volta ao texto original, o que aparece em cinza dentro dele, e o botão Tudo no padrão devolve todos de uma vez. Salvar aqui avisa o site, que mostra a mudança na próxima visita de cada página.
```

### m2-04 · Categorias
- **Ação:** abrir a aba **Categorias**; passar o mouse nas colunas; abrir **Nova categoria** e cancelar; mostrar as tags não cadastradas no fim da tela.

```narracao id=m2-04
Em Categorias ficam Cases, Posts e as outras. A tabela mostra a ordem dos botões no topo do blog, o endereço da página própria de cada categoria, a descrição, quantos artigos ela tem e se o botão dela aparece ou fica oculto na barra de filtros. Renomear uma categoria atualiza os artigos que usavam o nome antigo. Excluir tira do cadastro, mas não apaga artigo nenhum. E as etiquetas que só existem dentro de artigos aparecem no fim da tela, para você transformar em categoria com um clique.
```

---

## M3 · Criar o artigo: título, endereço, resumo e autor

### m3-01 · Novo artigo
- **Ação:** clicar em **Novo artigo**; rolar devagar a tela em branco, de cima a baixo.
- **Na tela:** "O editor é o artigo, não um formulário"

```narracao id=m3-01
Clique em Novo artigo. A tela de edição não é um formulário: é o artigo no formato do site, com a categoria, a data, o tempo de leitura, o título, o resumo, o autor, a capa e o texto, na mesma ordem em que o leitor vai ver.
```

### m3-02 · Categoria e a linha de cima
- **Ação:** abrir o seletor de categoria principal; digitar duas categorias no campo de etiqueta; escrever um parágrafo e mostrar o tempo de leitura mudando.

```narracao id=m3-02
Na primeira linha você escolhe a categoria principal, que é a que aparece no cartão e no topo do artigo. Ao lado, o campo com o ícone de etiqueta aceita categorias extras separadas por vírgula, e a primeira da lista é sempre a principal. A data e o tempo de leitura, calculado pelo tamanho do texto, o próprio admin preenche.
```

### m3-03 · Título e resumo
- **Ação:** digitar o título e apertar Enter; digitar o resumo e apertar Enter.

```narracao id=m3-03
Escreva o título. Ele é de uma linha só: apertar Enter leva você para o resumo. O resumo é a frase que aparece embaixo do título, no cartão da lista e no resultado do Google. Do resumo, Enter leva ao começo do texto.
```

### m3-04 · O endereço
- **Ação:** mostrar o campo depois de `/blog/` na barra de cima; digitar um endereço livre (visto verde) e um já usado (xis).
- **Na tela:** "Endereço antigo passa a levar para o novo"

```narracao id=m3-04
O endereço fica na barra de cima, depois de barra blog. Deixe em branco e ele nasce do título, sem acentos e com hífens. Enquanto você digita, o admin confere: o visto verde quer dizer disponível, e o xis avisa que o endereço já é de outro artigo ou é reservado pelo sistema. Diferente dos materiais, aqui o endereço pode mudar depois de publicado: o antigo passa a levar para o novo, então nenhum link divulgado se perde.
```

### m3-05 · O autor
- **Ação:** abrir o seletor de autor e escolher outra pessoa da equipe.

```narracao id=m3-05
Embaixo do resumo fica o autor. A lista traz a equipe cadastrada no admin, e o cargo Kalidash Intelligence é fixo. Escolha quem assina antes de publicar: é esse nome que aparece na coluna Autor da lista e no topo do artigo, no site.
```

---

## M4 · A capa e o enquadramento

### m4-01 · Adicionar a capa
- **Ação:** arrastar uma imagem para **Adicionar foto de capa**; desfazer e mostrar também o clique e a colagem de um endereço.

```narracao id=m4-01
A capa entra logo depois do autor, exatamente onde o site a mostra. Arraste uma imagem para a área Adicionar foto de capa, cole com controle vê, clique para escolher no computador ou cole um endereço de imagem.
```

### m4-02 · O editor de imagem
- **Ação:** no editor, dar zoom, arrastar, girar, recomeçar; mostrar as faixas tracejadas e o rodapé com o tamanho do arquivo.
- **Na tela:** "16:9 · guias do computador e do celular"

```narracao id=m4-02
Qualquer uma dessas formas abre o editor de imagem. A capa sai em dezesseis por nove, e as faixas tracejadas mostram o que o artigo recorta no computador e no celular. Dá para dar zoom, arrastar, girar, recomeçar o enquadramento e trocar por outra foto. O rodapé diz o tamanho final do arquivo e avisa em laranja quando a foto vai sair pequena demais e ficar borrada no site. Usar a foto inteira sobe a imagem sem cortar.
```

### m4-03 · Depois que a capa está posta
- **Ação:** passar o mouse na capa e mostrar os quatro controles; mexer na **Faixa visível**; dar dois cliques na foto.

```narracao id=m4-03
Com a capa posta, os controles aparecem sobre ela. Enquadrar abre o editor de novo, e dois cliques na foto fazem o mesmo. Faixa visível escolhe qual parte da foto aparece, de zero no topo a cem na base. Trocar foto troca o arquivo, e Remover tira a capa.
```

### m4-04 · Os limites do arquivo
- **Na tela:** "JPEG, PNG, GIF ou WebP · até 8 MB · mínimo 1200 px"

```narracao id=m4-04
Dois limites. A imagem precisa ser JPEG, PNG, GIF ou WebP, de no máximo oito megas; arquivo SVG não é aceito. E a capa deve ter pelo menos mil e duzentos pixels de largura, senão ela sai borrada no artigo, no computador.
```

---

## M5 · O texto e o menu "/"

### m5-01 · Os blocos de sempre
- **Ação:** clicar no corpo, digitar "/" e rolar os primeiros grupos do menu.

```narracao id=m5-01
Agora o texto. Clique no corpo do artigo e digite barra para abrir o menu de blocos. Nos grupos de cima estão os blocos de sempre: títulos, subtítulos, parágrafo, citação, listas numeradas, com marcadores e de verificação, tabela, bloco de código, imagem, vídeo, áudio, arquivo e separador.
```

### m5-02 · Layout e Mídia
- **Ação:** rolar o menu até o grupo **Layout e Mídia** e passar o mouse nos cinco itens.
- **Na tela:** "O bloco já tem a cara do site"

```narracao id=m5-02
Rolando um pouco vem o grupo Layout e Mídia, que é nosso: linha divisória, foto e texto lado a lado, duas colunas de conteúdo, chamada com botão e formulário. Cada um desses blocos aparece no editor já com o desenho que vai ter no site, e você escreve dentro dele, sem caixa de formulário nenhuma.
```

### m5-03 · Foto e texto lado a lado
- **Ação:** inserir o bloco, pôr uma foto, trocar o lado, testar as três larguras, escrever etiqueta, título, texto e legenda.

```narracao id=m5-03
Veja o bloco Foto e texto. Na barra dele você troca a foto de lado e escolhe quanto da largura ela ocupa: trinta e cinco, quarenta e cinco ou cinquenta por cento. A foto tem legenda opcional, e do outro lado ficam a etiqueta, o título e o texto. A lixeira da barra tira o bloco inteiro.
```

### m5-04 · Duas colunas e chamada com botão
- **Ação:** inserir os dois blocos; testar as larguras das colunas; deixar o link da chamada vazio e depois preencher.
- **Na tela:** "Sem link, o botão não sai no site"

```narracao id=m5-04
Duas colunas de conteúdo funciona igual, com duas etiquetas, dois títulos e dois textos, e três larguras: meio a meio, sessenta e quarenta, ou quarenta e sessenta. Já a chamada com botão é aquela faixa entre réguas douradas, com uma frase em destaque, um complemento opcional, o texto do botão e o link. Sem link, o botão não sai no site.
```

### m5-05 · Foto no meio do texto
- **Ação:** inserir o bloco **Imagem**, clicar na foto e usar **Cortar e girar** na barra de formatação.

```narracao id=m5-05
Para uma foto no meio do texto, use o bloco Imagem. Clique nela e, na barra que aparece em cima, o último botão é Cortar e girar: ele abre o mesmo editor de imagem das capas, só que aceitando qualquer proporção, porque no texto o site mostra a foto inteira.
```

---

## M6 · As peças de guia

### m6-01 · O grupo Peças de guia
- **Ação:** no menu "/", rolar até **Peças de guia** e passar o mouse nas onze peças.

```narracao id=m6-01
No mesmo menu barra existe o grupo Peças de guia, com as onze peças dos nossos guias: sumário, resposta curta, alerta, cartões lado a lado, passo a passo, erro numerado, comparação, checklist, perguntas frequentes, fórmula e prompt com botão Copiar.
```

### m6-02 · Como se escreve dentro da peça
- **Ação:** inserir um **Passo a passo**; escrever dois passos; mostrar a barra com o nome do bloco, as setas de cada item, o botão de acrescentar e a lixeira.

```narracao id=m6-02
Nenhuma delas é um formulário. A peça aparece com as cores, as réguas e as letras do site, e você escreve direto nela. Passe o mouse e aparecem o nome do bloco e a lixeira; nas peças de lista, aparecem também as setas de subir e descer de cada item e o botão de acrescentar outro passo, outro cartão ou outra pergunta.
```

### m6-03 · As duas peças que trabalham sozinhas
- **Ação:** inserir um **Sumário** num texto sem Título 2 e mostrar o aviso; acrescentar dois Títulos 2 e ver a lista se montar; inserir uma **Checklist** e mostrá-la na prévia.

```narracao id=m6-03
Duas peças trabalham sozinhas. O sumário se monta com os títulos grandes do texto, os de nível dois: enquanto não houver nenhum, ele avisa isso ali mesmo no editor. E a checklist, no site, conta os itens que a pessoa marca e muda a frase do rodapé conforme ela avança.
```

---

## M7 · Editar, lado a lado e pré-visualizar

### m7-01 · Os três modos
- **Ação:** clicar em **Editar**, **Lado a lado** e **Pré-visualizar**; voltar para Lado a lado e digitar uma frase vendo a prévia mudar.

```narracao id=m7-01
No alto do editor há três modos: Editar, Lado a lado e Pré-visualizar. Lado a lado é o mais útil: o site desenha o artigo na metade direita enquanto você escreve na esquerda.
```

### m7-02 · A prévia leva até o campo
- **Ação:** em **Pré-visualizar**, clicar no título da prévia (o editor volta para Lado a lado e foca o título); clicar num parágrafo e mostrar a piscada do bloco.

```narracao id=m7-02
A prévia não é só para olhar. Clique em qualquer parte dela e o editor leva você ao campo certo: no título, ele pula para o campo de título; num parágrafo, ele põe o cursor naquele bloco e dá uma piscada nele. Se você estiver em Pré-visualizar, o clique volta para Lado a lado sozinho.
```

### m7-03 · A assinatura do autor
- **Ação:** no fim do texto, inserir uma foto pequena e, abaixo, o nome em negrito e a bio; mostrar na prévia virando a assinatura com a foto redonda.
- **Na tela:** "Foto pequena + nome em negrito + bio"

```narracao id=m7-03
Não existe bloco de autor, e mesmo assim dá para assinar o artigo. Ponha no fim do texto uma foto pequena e, logo abaixo, o nome em negrito e a bio: o site junta as três coisas numa assinatura, com a foto redonda ao lado do nome. Para ele não confundir isso com qualquer imagem seguida de um negrito, a foto precisa ter o nome da pessoa na descrição, ou ser pequena e estar mesmo no fim do texto, sem título nem outra imagem depois.
```

### m7-04 · HTML avançado
- **Tela:** um guia longo, escrito em HTML, com o aviso logo acima do texto.
- **Ação:** mudar uma letra do texto; mostrar o aviso ficando vermelho e clicar em **Desfazer**.
- **Na tela:** "Capa, título, categorias e SEO: seguro. Texto: cuidado."

```narracao id=m7-04
Se o artigo foi escrito em HTML próprio, como os guias longos, aparece um aviso logo acima do texto. Mexer em título, capa, categorias e SEO é seguro. Se você mudar o texto, o aviso fica vermelho dizendo que salvar agora substitui o HTML original, e algumas peças se perdem no caminho. Nesse caso, clique em Desfazer antes de salvar.
```

---

## M8 · SEO e Google

### m8-01 · A prévia da busca
- **Ação:** clicar em **SEO & Google**; escrever título e descrição vendo os contadores e a prévia mudarem.
- **Na tela:** "60 e 160 caracteres"

```narracao id=m8-01
O botão SEO e Google, na barra de cima, abre a prévia da busca. Título até sessenta caracteres, descrição até cento e sessenta, e o contador ao lado de cada campo. Em branco, valem o título e o resumo do artigo. Embaixo, a prévia mostra como o artigo aparece no Google.
```

### m8-02 · Compartilhamento e canônica
- **Ação:** mostrar os campos **Imagem de compartilhamento** e **URL canônica**.

```narracao id=m8-02
No mesmo quadro ficam mais dois campos. Imagem de compartilhamento é a foto que aparece no WhatsApp e no LinkedIn, em mil e duzentos por seiscentos e trinta; em branco, o site usa a capa. A URL canônica só é preenchida quando o artigo já foi publicado em outro site antes.
```

### m8-03 · Esconder do Google
- **Ação:** marcar e desmarcar **Esconder do Google**; mostrar a linha "Última edição por…".

```narracao id=m8-03
Por último, a caixa Esconder do Google. Marcada, o artigo sai da busca e do mapa do site, e só abre por link direto: é o que você usa num artigo feito para uma campanha específica. O rodapé do quadro também mostra quem editou o artigo por último.
```

---

## M9 · Publicar, despublicar e excluir

### m9-01 · A chave e o Salvar
- **Ação:** clicar na pílula **Rascunho** para virar **Publicado**; clicar em **Salvar**; mostrar o subtítulo indo de "Alterações não salvas" para "Salvo agora".
- **Na tela:** "Ctrl+S também salva"

```narracao id=m9-01
Publicar é uma chave só. Na barra de cima, a pílula mostra Rascunho ou Publicado, e um clique troca. Depois, clique em Salvar, ou aperte controle esse. O subtítulo da tela acompanha: Alterações não salvas enquanto você escreve, Salvo agora quando grava.
```

### m9-02 · Destaque
- **Ação:** ligar e desligar **Destaque**; mostrar a estrela aparecendo na lista.

> Confirmado em `applyGalleryHybridOrder`: com a Galeria principal já salva (o caso normal), a ordem do site é a dos
> cartões de lá; o destaque só manda enquanto a galeria nunca foi curada.

```narracao id=m9-02
Ao lado fica Destaque, que põe a estrela amarela na lista do admin. Mas repare: quem decide a ordem do blog, no site, é a Galeria principal. O destaque só sobe o artigo enquanto a galeria não tiver uma ordem salva. Montada a galeria, é lá que você muda a posição.
```

### m9-03 · Conferir no site
- **Ação:** abrir `www.kalidash.com/blog/<endereço>` numa janela anônima; mostrar o botão **Ver o blog** da aba Textos e blocos.
- **Na tela:** "O editor não tem botão de abrir o site"

```narracao id=m9-03
Salvar avisa o site na hora, e ele regenera a página do artigo, a lista do blog, as páginas de categoria e o mapa do site. O editor não tem botão de abrir o site: confira em kalidash ponto com, barra blog, ou use o botão Ver o blog, na aba Textos e blocos. Se ainda aparecer a versão antiga, espere um minuto e recarregue.
```

### m9-04 · Tirar do ar, excluir, sair sem salvar
- **Ação:** voltar a pílula para Rascunho e salvar; abrir **Excluir** e cancelar; tentar sair com uma mudança e mostrar "Sair sem salvar?".
- **Na tela:** "Despublicar guarda tudo · Excluir não desfaz"

```narracao id=m9-04
Para tirar do ar, volte a pílula para Rascunho e salve: o artigo some do site e nada se perde. Excluir é outra coisa. O botão vermelho, no topo, abre a pergunta Excluir este artigo, e confirmar tira do admin e do site, sem desfazer. E, se você tentar sair com alterações não salvas, o admin pergunta antes: dá para continuar editando ou sair sem salvar.
```

---

## M10 · O material no artigo e os pedidos de e-mail

### m10-01 · Material do banner
- **Ação:** clicar em **Material do banner**; escolher um material; mostrar a dica com o endereço e um material em rascunho marcado.

> O aviso "Este artigo ainda não tem o bloco Material gratuito" aparece em artigo escrito no editor de blocos, mas o
> site monta o banner mesmo assim (`ArticleEnhancer`, `buildGate`). A narração conta o que acontece de verdade; ver
> o relatório.

```narracao id=m10-01
Um artigo pode entregar um material. Na barra de cima, o botão Material do banner abre a lista dos materiais, e você escolhe qual deles este artigo entrega. A dica embaixo do campo mostra o endereço que vai abrir, e material em rascunho vem marcado, com o aviso de publicar antes em Materiais. Com um material escolhido, o site monta o banner no fim do texto mesmo que o bloco não esteja escrito ali.
```

### m10-02 · O que o leitor vê
- **Tela:** site, artigo com o banner, numa janela anônima.
- **Ação:** rolar até o bloco **Material gratuito**; no ambiente local, preencher nome e e-mail de teste e clicar no link que aparece.

```narracao id=m10-02
No site, esse banner é o bloco Material gratuito: o nome do material, o resumo e um pedido de nome e e-mail. Quem preenche entra na lista da newsletter e recebe ali mesmo um link que abre o material direto, sem pedir código, porque os dados já foram deixados.
```

### m10-03 · Sem material escolhido
- **Tela:** artigo com o banner e nenhum material escolhido.

```narracao id=m10-03
Sem material escolhido, o banner continua funcionando: ele pede o e-mail e avisa que a equipe envia o material. Esse texto de reserva fica na aba Textos e blocos, não aqui.
```

### m10-04 · O bloco Formulário no meio do artigo
- **Ação:** inserir o bloco **Formulário** pelo menu "/"; escrever título e botão; passar o mouse no link **Perguntas** da barra do bloco.
- **Na tela:** "As perguntas vêm de Formulários"

```narracao id=m10-04
Dentro do texto, o bloco Formulário põe um pedido de inscrição no ponto que você escolher. Ele tem frase pequena, título, texto e botão próprios, e o que está em cinza é o que o site mostra quando o campo fica vazio. As perguntas, essas não são daqui: vêm de Formulários, Inscrição na newsletter, e o link Perguntas, na barra do bloco, leva direto para lá. Cada bloco leva o próprio número na origem da inscrição, então dá para ver qual lugar do artigo converteu mais.
```

### m10-05 · Onde o blog pede e-mail
- **Tela:** quadro (OpenCut) com os quatro lugares fixos e o bloco no meio do texto.
- **Na tela:** "Topo do artigo · fim do artigo · fim do /blog · banner de material"

```narracao id=m10-05
Somando tudo, o blog pede e-mail em quatro lugares fixos: no topo do artigo, no fim do artigo, no fim da página barra blog e no banner de material. Mais um para cada bloco Formulário que você puser no texto. O título, o texto, o botão e o liga-desliga desses quatro lugares ficam na tela Newsletter, em CTAs do site, que é assunto de outro onboarding.
```

---

## M11 · Formulários: a lista

### m11-01 · Onde fica
- **Ação:** clicar em **Formulários** no menu; mostrar o cabeçalho.

```narracao id=m11-01
Vamos para a segunda tela. No mesmo grupo do menu, clique em Formulários. O título é Formulários do site, com o subtítulo Diagnóstico, newsletter e captura de materiais.
```

### m11-02 · Os três grupos
- **Ação:** passar o mouse no cabeçalho de cada grupo e nas etiquetas de destino.

```narracao id=m11-02
Os formulários vêm separados pelo lugar do site onde aparecem. Página barra diagnóstico, em cima à esquerda; Blog, à direita; e Materiais, embaixo. A etiqueta ao lado de cada grupo diz para onde vão as respostas: Leads nos de diagnóstico e de material, Newsletter no do blog.
```

### m11-03 · O cartão de cada formulário
- **Ação:** passar o mouse num cartão do grupo Materiais e ler as etiquetas.

```narracao id=m11-03
Cada cartão mostra uma miniatura do formulário, quantas perguntas aparecem no site, quantas etapas ele tem e quantos materiais o usam. As etiquetas dizem se ele está Original, Alterado ou Criado por você, e se tem regra de pular. A data do fim é a última edição.
```

### m11-04 · Envios e inscritos
- **Ação:** clicar em **Ver envios** num formulário de material e fechar; mostrar **Ver inscritos** no cartão da newsletter.

```narracao id=m11-04
No rodapé do cartão fica a contagem. Nos formulários que viram lead, o botão Ver envios abre a lista dos leads que entraram por aquele formulário. No do blog, no lugar dele há a contagem de inscritos e o botão Ver inscritos, que leva para a tela Newsletter.
```

### m11-05 · Formulário novo e as landing pages
- **Ação:** clicar em **Novo formulário de material**, mostrar os dois campos e cancelar; apontar o quadro **Landing pages externas**.

```narracao id=m11-05
Só o grupo Materiais aceita formulário novo. O botão Novo formulário de material pede um nome e de onde começar: das três perguntas originais ou de uma cópia de outro formulário de material. E repare no quadro do fim da tela: formulário de landing page de cliente não fica aqui, e sim em Projetos conectados.
```

---

## M12 · As perguntas

### m12-01 · As três partes da tela
- **Ação:** abrir o **Formulário padrão dos materiais**; mostrar a lista, a prévia e o painel.

```narracao id=m12-01
Abra um formulário. A tela tem três partes: à esquerda, a lista das perguntas na ordem; no meio, a prévia de como fica no site; à direita, o painel com as abas Pergunta, Textos e Configurações.
```

### m12-02 · A prévia
- **Ação:** marcar **Avisos de erro**; trocar entre computador e celular; clicar numa pergunta da prévia e ver o painel abrir nela.

```narracao id=m12-02
A prévia usa o desenho da página onde o formulário aparece, com as mesmas cores e medidas do site. Em cima dela, a caixa Avisos de erro mostra as mensagens de erro de cada pergunta, e os dois ícones trocam entre computador e celular. Clicar numa pergunta da prévia abre essa pergunta no painel da direita. Nos formulários em etapas, a prévia ainda tem uma aba por etapa e a de depois do envio.
```

### m12-03 · As perguntas fixas
- **Ação:** abrir a pergunta "Nome e sobrenome"; passar o mouse no cadeado **Pergunta fixa**; tentar desligar Obrigatória; apagar o campo Pergunta e mostrar o texto original voltando.
- **Na tela:** "Material: nome, e-mail, WhatsApp · Blog: nome e e-mail"

```narracao id=m12-03
Algumas perguntas têm um cadeado e a marca Pergunta fixa. São as que o envio precisa: nos formulários de material, nome, e-mail e WhatsApp; na inscrição do blog, só nome e e-mail, porque ali não se pede telefone. Pergunta fixa não sai, não fica opcional e não muda de tipo. O texto dela, sim: apague o campo Pergunta e ele volta ao original.
```

### m12-04 · Criar uma pergunta
- **Ação:** clicar em **Adicionar pergunta**; escrever a pergunta; passar pelos oito tipos em **Como a pessoa responde**.

```narracao id=m12-04
Para criar uma pergunta, clique em Adicionar pergunta, no fim da lista. Em Como a pessoa responde há oito tipos: texto curto, texto longo, e-mail, telefone, número, lista suspensa, botões de escolher um e caixinhas de escolher vários.
```

### m12-05 · As opções
- **Ação:** escolher **Botões**; escrever duas opções usando Enter; subir, duplicar e tirar uma.

```narracao id=m12-05
Nos três tipos de escolha aparece a lista de opções. Enter cria a próxima, e cada linha tem subir, descer, duplicar e tirar. São até trinta opções por pergunta.
```

### m12-06 · Os ajustes de cada pergunta
- **Ação:** mostrar Obrigatória, Mostrar no site, a mensagem de erro e o campo do nome da resposta; arrastar uma pergunta pela alça e mover outra com as setas do teclado.
- **Na tela:** "Até 30 perguntas por formulário"

```narracao id=m12-06
Nos ajustes de cada pergunta: Obrigatória; Mostrar no site, que esconde sem apagar; e a mensagem de erro. O campo Nome da resposta no lead é o rótulo com que a resposta chega no CRM, por exemplo Empresa; em branco, vale o texto da pergunta. A ordem você muda arrastando pela alça, ou com as setas do teclado. São até trinta perguntas por formulário.
```

---

## M13 · Os textos da tela de acesso e a regra de pular

### m13-01 · A aba Textos
- **Ação:** abrir a aba **Textos** e rolar os grupos.
- **Na tela:** "Em branco = o texto original"

```narracao id=m13-01
A aba Textos tem os textos da tela, não as perguntas. A regra é a mesma do resto do admin: campo em branco usa o texto original, que aparece em cinza dentro dele.
```

### m13-02 · Os textos do material
- **Ação:** no formulário de material, escrever título e botão vendo a prévia mudar; mostrar o campo da frase de privacidade.
- **Na tela:** "{privacidade} = o link da Política"

```narracao id=m13-02
No formulário de material, esses textos são a tela de acesso: a frase pequena acima do título, o título, o texto, o botão de enviar, o botão enquanto envia, o aviso se o envio falhar e a frase abaixo do botão. Nessa última, escreva a palavra privacidade entre chaves onde deve entrar o link da Política de Privacidade. E lembre que cada material pode ter título, texto e botão próprios, escritos lá em Materiais: o que você escreve aqui é o padrão de todos.
```

### m13-03 · Na newsletter é diferente
- **Ação:** abrir **Inscrição na newsletter**; mostrar o título mais claro na prévia e ler o rodapé.

```narracao id=m13-03
Na inscrição do blog é diferente: o título e o botão não estão aqui. A prévia mostra esse título mais claro, e o rodapé explica que ele é editado em Newsletter, em CTAs do site. Nesta aba ficam só o botão enquanto envia, o aviso de falha e a frase de privacidade.
```

### m13-04 · Quem já deixou os dados
- **Ação:** abrir a aba **Configurações** de um formulário de material; passar o mouse nas três opções.

```narracao id=m13-04
Na aba Configurações, só nos formulários de material, fica a regra de quem já deixou os dados. São três opções. Sempre pedir os dados: todo mundo preenche. Pular para quem já deixou nome, e-mail e WhatsApp em outro formulário do site: essa pessoa abre direto, e o pedido entra em Leads do mesmo jeito, sem as perguntas extras. E pular também para quem só se inscreveu no blog: como aí falta o WhatsApp, esse pedido entra na lista da Newsletter, não em Leads.
```

---

## M14 · Os envios e para onde vai o lead

> Este painel mostra nomes e e-mails reais. Gravar com dados de teste ou borrar na edição.

### m14-01 · Ver envios
- **Ação:** abrir **Ver envios**; passar o mouse nas três colunas; clicar em **Copiar e-mails** e mostrar "E-mails copiados"; clicar em **Abrir em Leads**.

```narracao id=m14-01
Voltando à lista, o botão Ver envios abre um painel lateral com os leads daquele formulário, do mais recente para o mais antigo. Cada linha traz o nome, o e-mail, a data, o material e o código quando houver, as duas primeiras respostas extras e o status do lead. Copiar e-mails copia a lista inteira, sem repetidos, e Abrir em Leads leva ao CRM.
```

### m14-02 · Para onde vão as respostas
- **Ação:** na aba **Configurações**, mostrar os blocos **Onde aparece**, **Materiais que usam** e **Para onde vão as respostas**.

```narracao id=m14-02
Quem recebe o quê está escrito na própria tela. Ainda em Configurações, o bloco Para onde vão as respostas explica em uma frase: nos formulários de material, cada envio vira um lead com a origem do material, conta como conversão na Meta e no Google Analytics, e as perguntas que você criou aparecem no lead, em Respostas do formulário.
```

### m14-03 · A inscrição do blog não vira lead
- **Tela:** o cartão da newsletter na lista, com a contagem de inscritos.

```narracao id=m14-03
A inscrição do blog não vira lead. A pessoa entra na lista da newsletter, com o ponto de onde se inscreveu e as respostas das perguntas novas. Por isso, nesse formulário, o painel de envios dá lugar ao botão Ver inscritos.
```

### m14-04 · Salvar, descartar, voltar ao original, excluir
- **Ação:** clicar em **Salvar** e mostrar a mensagem; clicar em **Descartar**; abrir **Voltar ao original** e **Excluir formulário** e cancelar os dois; tentar voltar com uma mudança e mostrar "Sair sem salvar?".
- **Na tela:** "As respostas que já chegaram continuam guardadas"

```narracao id=m14-04
Para terminar: Salvar grava, e a mensagem Salvo, já vale no site confirma. Descartar devolve o formulário como ele estava. Formulário do catálogo tem Voltar ao original, que apaga as perguntas que você criou e devolve textos, ordem e etapas. Formulário criado por você tem Excluir, e os materiais que o usavam passam a pedir o padrão. Nos dois casos, as respostas que já chegaram continuam guardadas. E, se você tentar sair com mudanças não salvas, o admin pergunta antes, como no editor de artigos.
```

---

## M15 · Antes de publicar

### m15-01 · Checklist do artigo
- **Na tela:** a checklist, um item por vez.

```narracao id=m15-01
Antes de publicar um artigo, confira seis coisas. Título e resumo claros. Endereço conferido, com o visto verde. Categoria principal escolhida. Capa enquadrada e larga o bastante. O autor certo. E a chave de publicar ligada, com o Salvo agora confirmado.
```

### m15-02 · Erros comuns
- **Na tela:** os erros, um por vez.

```narracao id=m15-02
Agora, os erros mais comuns. Escrever o artigo inteiro e esquecer a chave de publicar. Excluir quando era para despublicar. Mudar o texto de um artigo em HTML avançado sem olhar o aviso vermelho. Escolher o material do banner e deixar o material em rascunho. Procurar em Formulários o título da inscrição do blog, que está em Newsletter. E criar uma pergunta sem conferir com que nome a resposta chega no CRM.
```

### m15-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=m15-03
Pronto. Se travar em algum passo, abra a Documentação, no fim do menu do admin, ou chame a equipe. Bons textos e boas conversões.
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
| M0, m10-05, M15 | quadros feitos no OpenCut | não são telas |

O modo **Lado a lado** do editor (M7) desenha exatamente o site sem publicar nada: é o plano B para as cenas do site
se o ambiente local não estiver de pé.

### 2. Captura (OBS)
- 1920×1080, 30 fps, tema claro do admin, zoom do navegador em 125%, barra de favoritos escondida, notificações do sistema desligadas.
- Um arquivo por cena, com o id no nome (`m5-03.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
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
`SEO`, `CRM`, `PDF` e `PNG` já estão lá; nesta série, ouça também `HTML`, `JPEG`, `GIF`, `WebP` e `SVG`.

Use a mesma voz de Materiais e de CRM, para as séries soarem iguais. E, mudando qualquer bloco `narracao` daqui,
rode `node docs/onboarding/transcricao.mjs conteudo`, senão a transcrição fica velha.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/mX-*.mp3` e as capturas `mX-*.mp4` do módulo. Na linha do tempo, cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio, nunca o contrário. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela" de cada cena) em fonte da marca, no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (o visto do endereço, os contadores do SEO, o cadeado da pergunta fixa, as larguras dos blocos).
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

Duas cenas merecem olhada antes de cada regravação: **m9-02** (o destaque só manda enquanto a Galeria principal não
tiver ordem salva) e **m10-01** (o site monta o banner de material mesmo sem o bloco no texto, embora o admin avise o
contrário). As duas contam o que o código faz hoje; se o código mudar, elas mudam junto.

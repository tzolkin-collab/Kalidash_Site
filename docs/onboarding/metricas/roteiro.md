# Onboarding de Métricas: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a ler os números do admin: a **Dashboard** (`/dashboard`), o **Analytics**
(`/analytics` e suas abas) e o **Tráfego** (`/trafego`, orgânico e pago). Escrito em 21/12/2026 a partir do código de
`apps/admin/src/features/dashboard`, `apps/admin/src/features/analytics`, `apps/admin/src/features/traffic` e das rotas
de `apps/api` que alimentam essas telas.

| | |
|---|---|
| **Para quem** | Quem acompanha resultado: Carol, Iago e César. Tráfego pede a permissão de publicar no blog; os números do site pedem a permissão Ver métricas do site |
| **Ao final, a pessoa sabe** | qual tela responde cada pergunta, ler o resumo do período e personalizar a Dashboard, acompanhar visitas e comportamento no Analytics, ver até onde cada visita chega e quem parou no formulário, comparar campanhas e canais, achar onde o funil perde gente, conferir se dá para confiar nos números, medir cada link e cada peça em Tráfego e ler as contas, campanhas e criativos do tráfego pago |
| **Formato** | 11 vídeos (M0 a M10), 16:9, 1920×1080, um assunto por vídeo, de 1 a 4 minutos cada |
| **Duração total** | 59 cenas, cerca de 25 minutos de narração e uns 32 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 20.400 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-02`). O mesmo id nomeia o arquivo de captura (`m3-02.mp4`) e o de áudio
(`audio/m3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê: o `gerar-audio.mjs` pega
esses blocos daqui, então mudar a narração é mudar este arquivo.

---

## M0 · Três telas, três perguntas

### m0-01 · Abertura
- **Tela:** admin, barra lateral no topo, com Dashboard, Analytics e Tráfego em destaque.
- **Na tela:** "Onboarding · Métricas"

```narracao id=m0-01
Este é o onboarding de Métricas da Kalidash. Em vídeos curtos, você vai aprender a ler as três telas de número do admin: Dashboard, Analytics e Tráfego. Elas ficam juntas, no topo do menu, e cada uma responde a uma pergunta diferente.
```

### m0-02 · Quem responde o quê
- **Tela:** quadro com as três telas lado a lado (fazer no OpenCut), cada uma com a sua pergunta.
- **Na tela:** "Dashboard: quanto · Analytics: de onde · Tráfego: o que divulgamos"

```narracao id=m0-02
A Dashboard responde quanto: valor ganho, oportunidades em aberto, leads novos e o que precisa de ação hoje. O Analytics responde de onde: quantas pessoas visitam o site, por qual caminho chegaram e até onde foram. O Tráfego responde o que a gente divulgou: cada link, cada peça e cada anúncio, com o que trouxe de volta.
```

### m0-03 · Sessão, lead, oportunidade
- **Tela:** quadro com três degraus: Sessão → Lead → Oportunidade.
- **Na tela:** "Sessão = visita · Lead = deixou contato · Oportunidade = negócio"

```narracao id=m0-03
Três palavras aparecem o tempo todo. Sessão é uma visita ao site: uma pessoa chegou, viu páginas e foi embora. Lead é quem deixou o contato num formulário. Oportunidade é o negócio que nasce desse lead e anda pelo funil. Guarde essa ordem: o Analytics vive nas sessões, a Dashboard vive nos leads e nas oportunidades.
```

### m0-04 · De onde vem cada número
- **Tela:** quadro com cinco fontes: Google Analytics, Microsoft Clarity, rastreador do site, Meta, CRM.
- **Na tela:** as cinco fontes acendendo uma a uma.

```narracao id=m0-04
E os números não vêm todos do mesmo lugar. As visitas vêm do Google Analytics. O comportamento dentro da página vem do Microsoft Clarity. O caminho de cada visita até o formulário vem do rastreador do nosso próprio site. Os anúncios e o Instagram vêm da Meta. E os leads, as vendas e o faturamento vêm do nosso CRM. Quando uma dessas fontes não está ligada, a tela avisa, em vez de inventar número.
```

---

## M1 · Dashboard: o resumo do período

### m1-01 · O período manda em tudo
- **Tela:** admin, `/dashboard`.
- **Ação:** clicar em cada chip de período, terminando em **Este mês**.
- **Na tela:** "Este mês · Últimos 30 dias · Últimos 90 dias · Este ano · Tudo"

```narracao id=m1-01
Abra a Dashboard. Antes de olhar qualquer número, repare na fileira de botões de período: este mês, últimos trinta dias, últimos noventa dias, este ano e tudo. O que você escolher aí vale para a tela inteira. Se aparecer um aviso dizendo que uma oportunidade ganha não tem data de fechamento, é porque ela só entra em Tudo.
```

### m1-02 · Resumo do período
- **Ação:** passar o mouse nos quatro números do bloco **Resumo do período**.
- **Na tela:** destacar cada número enquanto a voz fala dele.

```narracao id=m1-02
O primeiro bloco é o Resumo do período, com quatro números. Valor ganho é o que foi fechado no período, com a variação contra o período anterior e um mini gráfico das últimas doze semanas. Em aberto é a soma de tudo que ainda está em andamento. Previsão ponderada multiplica cada oportunidade pela probabilidade da etapa em que ela está. E Leads novos conta quem entrou no período.
```

### m1-03 · Atenção
- **Ação:** passar o mouse nos quatro quadros de **Atenção** e clicar em **Tarefas atrasadas**.
- **Na tela:** "Colorido = tem coisa a fazer"

```narracao id=m1-03
Logo abaixo vem o bloco Atenção, que só fica colorido quando há algo a resolver: tarefas atrasadas, leads aguardando contato, leads que ninguém abriu ainda e tarefas que vencem em sete dias. Quando está tudo em dia, ele fica neutro. Clicar em qualquer um desses quadros leva direto para a lista correspondente.
```

### m1-04 · Funil por etapa
- **Ação:** abrir o seletor de funil no bloco **Funil por etapa** e trocar de funil.
- **Na tela:** "Etapa de lead conta leads; as outras, oportunidades"

```narracao id=m1-04
O Funil por etapa mostra quanta gente está em cada etapa do funil que você escolher no seletor do canto. Uma coisa importante: nas etapas de lead, o número embaixo é a quantidade de leads; nas etapas seguintes, é o valor das oportunidades.
```

### m1-05 · Os outros blocos de vendas e leads
- **Ação:** rolar por **Criadas e ganhas por semana**, **Maiores oportunidades abertas** e **Origem dos leads**.

```narracao id=m1-05
Descendo, estão os blocos de apoio. Criadas e ganhas por semana mostra o ritmo das últimas oito semanas. Maiores oportunidades abertas lista as cinco maiores em andamento. E Origem dos leads mostra de qual fonte veio cada lead do período.
```

### m1-06 · Quando aparece um traço
- **Tela:** Dashboard com o admin sem o servidor, mostrando traços e a frase "Aparece com o servidor conectado".
- **Na tela:** "Traço = não leu, não é zero"

```narracao id=m1-06
Se em vez de um número você vir um traço, não é zero: é que aquele dado não foi lido. Embaixo do traço, a tela diz o motivo, e quase sempre é o servidor desconectado. Atualize a página ou clique em Atualizar, no topo.
```

---

## M2 · Dashboard: os números do site e a personalização

### m2-01 · Site · resumo
- **Ação:** rolar até o bloco **Site · resumo** e passar o mouse nos quatro números.
- **Na tela:** "Visitantes · Sessões · Páginas vistas · Visita → lead"

```narracao id=m2-01
Na Dashboard também há um grupo de blocos do site, que vêm do Google Analytics. O Site resumo traz visitantes, sessões, páginas vistas e, no fim, a conversão de visita para lead: quantos leads do site vieram para cada cem visitas. Essa conta usa só os leads que chegaram pelo site, sem outbound e sem projetos conectados.
```

### m2-02 · Os outros blocos do site
- **Ação:** mostrar **Visitantes por dia**, **Origem do tráfego**, **Páginas mais vistas** e **Origem / mídia**.

```narracao id=m2-02
Ao lado dele ficam quatro blocos: visitantes por dia, em colunas; origem do tráfego, com as sessões por canal; páginas mais vistas; e origem barra mídia, que mostra o par de onde a pessoa veio, como google orgânico ou instagram referência.
```

### m2-03 · Quando o Google Analytics não está ligado
- **Tela:** bloco do site com o estado **Google Analytics não conectado**.
- **Na tela:** "Sem permissão · Sem servidor · GA4 não conectado"

```narracao id=m2-03
Esses blocos têm estados próprios. Podem dizer que você não tem permissão, e aí é pedir a permissão Ver métricas do site a um administrador. Podem dizer que o servidor está desconectado. Ou podem dizer que o Google Analytics não está conectado, que é coisa de configuração da nossa equipe. Nos blocos menores o aviso é curto, e a explicação completa fica no Site resumo.
```

### m2-04 · Personalizar
- **Ação:** clicar em **Personalizar**; arrastar um bloco; puxar a borda para redimensionar; clicar em **Concluir**.
- **Na tela:** "O layout é só seu"

```narracao id=m2-04
A Dashboard é sua. Clique em Personalizar, no canto de cima, e você pode arrastar os blocos para onde quiser e puxar a borda ou o canto para mudar o tamanho. Esse layout fica guardado no seu navegador: ninguém mais o vê, e mexer nele não muda a Dashboard dos outros.
```

### m2-05 · Adicionar widget
- **Ação:** em **Personalizar**, clicar em **Adicionar widget**; rolar os grupos; adicionar e tirar um.
- **Na tela:** "Vendas · Site · Leads · Tarefas · Atividade"

```narracao id=m2-05
Em Adicionar widget abre uma lista com tudo que cabe na Dashboard, separada em cinco grupos: Vendas, Site, Leads, Tarefas e Atividade. Cada linha explica o que o bloco mostra, e os botões Adicionar e Tirar fazem ele aparecer ou sumir na hora.
```

### m2-06 · Gráficos e modelos prontos
- **Ação:** arrastar uma métrica da bandeja para um espaço vazio; soltar outra em cima de um gráfico; aplicar um **Modelo pronto** e clicar em **Desfazer**; salvar uma visão.
- **Na tela:** "Arrastar na grade: gráfico novo · Soltar num gráfico: comparar"

```narracao id=m2-06
Ainda no modo Personalizar aparece uma bandeja de métricas. Arraste uma para um espaço vazio da grade e ela vira um gráfico; solte em cima de um gráfico que já existe e as duas métricas são comparadas. Em Adicionar gráfico dá para montar um do zero. Os Modelos prontos trocam a Dashboard inteira de uma vez, com um Desfazer logo ao lado, e Salvar visão atual guarda o arranjo com um nome, para você voltar a ele num clique. Restaurar padrão devolve tudo ao arranjo de fábrica.
```

---

## M3 · Analytics: Visão geral

### m3-01 · As seis abas e os dois filtros
- **Tela:** admin, `/analytics`.
- **Ação:** passar o mouse nas seis abas e depois nos dois filtros do canto.
- **Na tela:** "Visão geral · Sessões · Tempo real · Campanhas · Funil · Rastreamento"

```narracao id=m3-01
O Analytics tem seis abas: Visão geral, Sessões, Tempo real, Campanhas, Funil e Rastreamento. No canto de cima ficam dois filtros que valem para quase todas elas. Período funciona igual ao da Dashboard. E Atribuição escolhe de quem é o crédito pelo lead: primeiro toque é quem trouxe a pessoa pela primeira vez, último toque é a campanha que estava na frente quando ela preencheu o formulário. O padrão é primeiro toque, porque o nosso ciclo de venda é longo.
```

### m3-02 · Visitas ao site
- **Ação:** clicar em **Visitas** e depois em **Visitantes**, vendo o gráfico trocar.
- **Na tela:** "Visitas = idas ao site · Visitantes = pessoas"

```narracao id=m3-02
O primeiro painel conta as visitas ao site. Visitas é quantas vezes o site foi acessado; visitantes é quantas pessoas diferentes fizeram isso. Clique num dos dois e o gráfico abaixo passa a mostrar aquele número, dia a dia. Ao lado ficam visitas engajadas e o tempo médio de cada visita, com a variação contra o período anterior.
```

### m3-03 · De onde vêm e quais páginas
- **Ação:** mostrar as duas listas lado a lado, **De onde vêm** e **Páginas mais vistas**.

```narracao id=m3-03
Logo abaixo, duas listas. De onde vêm mostra as visitas por canal, com os nomes já traduzidos: busca orgânica, direto, social orgânico, social pago, sites que indicam. E ao lado ficam as páginas mais vistas do período. Quando o Google Analytics não está ligado, essa segunda lista vira páginas de entrada, ou seja, por onde a pessoa chegou.
```

### m3-04 · Até onde a visita chega
- **Ação:** mostrar os quatro degraus e clicar em **Ver as visitas**.
- **Na tela:** "Visitou → CTA → Formulário → Enviou"

```narracao id=m3-04
Depois vem Até onde a visita chega, em quatro degraus: visitou, clicou num botão de ação, começou um formulário e enviou. Cada degrau mostra quantas visitas chegaram ali e quanto isso representa do degrau anterior. Embaixo, uma frase diz quantas pessoas começaram um formulário e não enviaram. Esses números vêm do rastreador do nosso próprio site, e o botão Ver as visitas leva para a aba Sessões.
```

### m3-05 · Como as pessoas usam o site
- **Ação:** passar o mouse nos seis números do Clarity e depois na tabela por página.
- **Na tela:** "Microsoft Clarity · raiva, sem efeito, voltaram"

```narracao id=m3-05
O bloco seguinte, Como as pessoas usam o site, vem do Microsoft Clarity e mostra seis coisas: rolagem média, tempo ativo, cliques de raiva, cliques sem efeito, quem voltou logo e erros de script. Cliques de raiva são vários cliques seguidos no mesmo ponto. Sem efeito é clicar em algo que não reage. Voltaram é sair da página e voltar em segundos. Passando de dez por cento das sessões, ou de cinco por cento nos erros de script, o número fica destacado: vale abrir a gravação lá no Clarity, pelo link do canto.
```

### m3-06 · O que cada canal gerou
- **Ação:** mostrar a tabela de canais e clicar numa linha para filtrar; clicar em **Comparar campanhas**.
- **Na tela:** "Leads · Qualificados · Pipeline · Receita"

```narracao id=m3-06
O último bloco fecha a conta: o que cada canal gerou em leads, qualificados, pipeline e receita. Se o investimento em mídia estiver conectado, aparecem também o valor investido, o custo por qualificado e o retorno. A regra aqui é importante: a tabela conta os leads criados no período e o que eles geraram depois, mesmo que a venda tenha vindo bem mais tarde. Clicar num canal filtra as outras abas por ele.
```

---

## M4 · Analytics: Sessões

### m4-01 · O que é esta aba
- **Tela:** `/analytics/sessoes`.
- **Na tela:** "As visitas, uma a uma"

```narracao id=m4-01
A aba Sessões mostra as visitas ao site uma a uma, do jeito que o nosso próprio rastreador gravou, e não o Google Analytics. Os leads em si ficam na Dashboard e no CRM; aqui a gente olha a visita. Esta aba tem o filtro de canal dela mesma, embaixo, então o filtro de canal do topo não vale aqui.
```

### m4-02 · Os quatro números e os leads parciais
- **Ação:** passar o mouse em sessões, visitantes e tempo médio; clicar em **Leads parciais**.
- **Na tela:** "Lead parcial: começou o formulário e não enviou"

```narracao id=m4-02
No topo, quatro números: sessões, visitantes com quantos estavam na primeira visita, tempo médio com as páginas por visita e, por último, leads parciais. Lead parcial é quem começou a preencher um formulário e não enviou. Clicar nele já filtra a lista de visitas lá embaixo só nesses casos.
```

### m4-03 · O funil da visita
- **Ação:** passar o mouse nos quatro degraus do funil e ler a nota de baixo.
- **Na tela:** "O que foi digitado não é gravado"

```narracao id=m4-03
Abaixo vem o mesmo funil de quatro degraus, agora com as barras. A nota embaixo explica cada um: visitou é abrir qualquer página; CTA é clicar num botão de diagnóstico, WhatsApp, e-mail ou download; formulário é começar a preencher; e enviou é virar lead ou se inscrever. Vale dizer para a equipe: o que a pessoa digita no formulário não é gravado. A gente só sabe até onde ela foi.
```

### m4-04 · Canais da visita
- **Ação:** clicar numa linha da tabela **Canais** para filtrar e depois em **Limpar canal**.
- **Na tela:** "Visita → envio, por canal"

```narracao id=m4-04
A tabela Canais mostra de onde vieram as visitas e até onde cada canal leva: sessões, quantas clicaram em CTA, quantas começaram formulário, quantas enviaram e a conversão de visita para envio. Clicar numa linha filtra a lista de visitas por aquele canal.
```

### m4-05 · Campanhas, páginas e formulários
- **Ação:** mostrar os três cartões lado a lado.

```narracao id=m4-05
Em seguida, três cartões. Campanhas lista as visitas por utm campaign. Páginas de entrada mostra por onde as pessoas chegaram. E Formulários mostra quantos começaram cada formulário do site, com quantos enviaram e quantos pararam no caminho.
```

### m4-06 · A lista de visitas e a ficha
- **Ação:** alternar os filtros **Todas**, **Leads parciais**, **Enviaram** e **No site agora**; clicar numa visita e abrir a ficha.
- **Na tela:** "Clique na linha para abrir a ficha"

```narracao id=m4-06
Por fim, a lista de visitas, da mais recente para a mais antiga, com início, canal, página de entrada, quantas páginas, duração, até onde foi e aparelho. Os botões acima filtram por todas, leads parciais, quem enviou e quem está no site agora, cada um com a sua contagem. Clique em qualquer linha para abrir a ficha daquela visita, com o caminho que a pessoa fez.
```

---

## M5 · Analytics: Tempo real

### m5-01 · Quem está no site agora
- **Tela:** `/analytics/tempo-real`.
- **Ação:** mostrar o painel **No site agora** e clicar num visitante.
- **Na tela:** "Atualiza a cada 15 segundos"

```narracao id=m5-01
A aba Tempo real relê os números a cada quinze segundos, enquanto a aba estiver aberta. O primeiro painel é No site agora: quem mexeu no site nos últimos cinco minutos, com a página em que está, o canal e o aparelho. Clique numa pessoa para abrir a ficha da visita dela.
```

### m5-02 · Leads de agora
- **Ação:** mostrar os números dos trinta minutos e as duas barras.

```narracao id=m5-02
O painel seguinte conta os leads: quantos entraram nos últimos trinta minutos, quantos nas últimas vinte e quatro horas e quantos cliques em links de divulgação aconteceram desde que você abriu a tela. Os dois gráficos de barra ao lado mostram isso minuto a minuto e hora a hora.
```

### m5-03 · Os três cartões
- **Ação:** mostrar **Últimos leads**, **Canais nas últimas 24 horas** e **Links clicados**.

```narracao id=m5-03
Embaixo, três cartões: os últimos leads que chegaram, os canais das últimas vinte e quatro horas e os links de divulgação mais clicados, com quantos cliques novos entraram agora há pouco. Use esta aba no dia de lançar uma campanha, para ver a coisa acontecendo. Para analisar, volte para a Visão geral.
```

---

## M6 · Analytics: Campanhas

### m6-01 · Os três seletores
- **Tela:** `/analytics/campanhas`.
- **Ação:** passar o mouse em **Tipo**, **Agrupar por** e **Métrica**.
- **Na tela:** "Tipo · Agrupar por · Métrica"

```narracao id=m6-01
A aba Campanhas serve para comparar. Ela tem três seletores no topo. Tipo separa pagas e orgânicas. Agrupar por troca o que está sendo comparado: campanha, canal, peça orgânica ou página de entrada. E Métrica escolhe por qual número comparar: pipeline gerado, receita ganha, leads ou qualificados.
```

### m6-02 · Barras e evolução
- **Ação:** clicar num item da lista de barras e ver o gráfico ao lado mudar; clicar em **ver todos**.

```narracao id=m6-02
Do lado esquerdo ficam as barras, com cada item e a fatia dele no total. Clique em um e o gráfico da direita passa a mostrar só a evolução daquele item no período, com o período anterior tracejado. O link ver todos desfaz essa escolha.
```

### m6-03 · O relatório completo
- **Ação:** rolar a tabela inteira para o lado, mostrando as colunas.
- **Na tela:** "Investimento · Custo/qualificado · Retorno · Lead → venda"

```narracao id=m6-03
Abaixo vem o relatório completo, em tabela. Além de leads, qualificados, pipeline e receita, ele traz a conversão de lead para venda e, quando o investimento em mídia está conectado, o valor investido, o custo por qualificado e o retorno. Uma linha que gastou dinheiro e não trouxe nenhum lead fica marcada com um aviso.
```

### m6-04 · Leads sem campanha
- **Ação:** mostrar a nota "X leads sem campanha ficam fora desta quebra".
- **Na tela:** "Anúncio sem UTM não aparece aqui"

```narracao id=m6-04
Repare na nota ao lado do título do relatório: ela diz quantos leads ficaram de fora porque não tinham campanha nenhuma. Esse é o preço de divulgar um link sem UTM: o lead entra, mas ninguém sabe de onde ele veio. Para cliques e leads link por link, há um atalho no fim da página que leva para o Tráfego.
```

---

## M7 · Analytics: Funil e Rastreamento

### m7-01 · O funil do CRM
- **Tela:** `/analytics/funil`.
- **Ação:** trocar o pipeline no seletor; apontar a etapa marcada como a maior queda.
- **Na tela:** "A maior queda é o ponto a atacar"

```narracao id=m7-01
A aba Funil olha o caminho dentro do CRM, etapa por etapa, no pipeline que você escolher. A frase do topo diz quantos leads chegaram até a última etapa, e aponta entre quais duas etapas está a maior queda, que é o ponto a atacar. Em cada etapa, o número grande é quem já passou por ali e o pequeno é quem está parado ali agora.
```

### m7-02 · Conversão por canal
- **Ação:** mostrar a tabela colorida, com as etapas nas colunas.

```narracao id=m7-02
Abaixo, o mesmo funil quebrado por canal, com as etapas nas colunas e a cor mais forte onde há mais gente. É aqui que você vê que um canal traz muito lead e nenhum avança, enquanto outro traz pouco e fecha. A última coluna mostra o valor ganho de cada canal.
```

### m7-03 · Fontes do site
- **Tela:** `/analytics/rastreamento`.
- **Ação:** passar o mouse nas três linhas de **Fontes do site**.
- **Na tela:** "Conectado · Não conectado · Com erro"

```narracao id=m7-03
A aba Rastreamento responde uma pergunta só: dá para confiar nos números? Ela começa pelas fontes do site, com o estado de cada uma: os relatórios do Google Analytics, o Microsoft Clarity e o nosso rastreador de sessões. Cada linha diz se está conectada, não conectada ou com erro, e o que isso muda no que você vê nas outras abas.
```

### m7-04 · Qualidade dos dados
- **Ação:** passar o mouse em **Sem origem**, **Com UTM** e **Com cookie da Meta**.
- **Na tela:** "Sem origem acima de 30% = leitura não confiável"

```narracao id=m7-04
Depois vem a qualidade dos dados, contando só os leads que chegaram pelo site. Sem origem é quanta gente chegou sem UTM e sem referência nenhuma: passando de trinta por cento, a leitura por canal deixa de ser confiável e a tela avisa. Com UTM é o contrário, quem chegou por um link bem marcado. E com cookie da Meta é quem tem os identificadores que melhoram a correspondência lá no gerenciador.
```

### m7-05 · Envio de conversões
- **Ação:** mostrar a lista de camadas, os **Últimos erros** e os links de **Conferir na fonte**.

```narracao id=m7-05
O último bloco mostra o que o nosso sistema avisou à Meta e ao Google Analytics nos últimos trinta dias, camada por camada, e se o investimento de cada plataforma está conectado. Quando algum envio falha, o erro aparece embaixo, com a data. E os três links do rodapé abrem o gerenciador de eventos da Meta, o Google Analytics e o Clarity, para conferir na fonte.
```

---

## M8 · Tráfego: Orgânico

### m8-01 · As abas do Tráfego
- **Tela:** `/trafego`.
- **Ação:** passar o mouse em **Orgânico** e **Pago**, e na sub-barra **Geral**, **Links** e **Instagram**.
- **Na tela:** "Orgânico: Geral · Links · Instagram"

```narracao id=m8-01
O Tráfego tem duas abas grandes: Orgânico, que é o que a gente publica sem pagar, e Pago, que são os anúncios. Dentro de Orgânico há três sub-abas: Geral, que compara os canais; Links, onde os links nascem; e Instagram, lido direto da Meta. Esse menu só aparece para quem tem a permissão de publicar no blog.
```

### m8-02 · Geral: o período e as cinco métricas
- **Ação:** abrir o calendário, escolher um preset e aplicar; clicar em cada métrica.
- **Na tela:** "Até 92 dias · compara com o período anterior"

```narracao id=m8-02
Comece pelo Geral. O botão de período abre um calendário com atalhos de sete, catorze, vinte e oito e noventa dias, este mês e o mês passado, e também deixa clicar o primeiro e o último dia à mão. Vale até noventa e dois dias, e a comparação é sempre com o mesmo número de dias logo antes. As cinco métricas ao lado são alcance no Instagram, visitas ao perfil, cliques nos links, leads dos links e inscrições pelos links. Clique numa delas para ela virar o gráfico.
```

### m8-03 · Geral: a tabela de canais
- **Ação:** abrir um canal na tabela e mostrar as peças e os lugares dentro dele.
- **Na tela:** "Clique → lead, por canal e por lugar"

```narracao id=m8-03
Abaixo vem a tabela de canais, com links, cliques, variação, leads, inscrições e a conversão de clique para lead. Repare que leads e inscrições são coisas diferentes: lead é quem pediu diagnóstico ou contato, inscrição é quem entrou na newsletter ou pegou um material, e só o primeiro entra na conta de clique para lead. Clique na seta de um canal e ele se abre, mostrando as peças publicadas ali e, dentro de cada peça, cada lugar separado.
```

### m8-04 · Links: avulso ou peça
- **Tela:** `/trafego/links`.
- **Ação:** ler a explicação do topo e passar o mouse nos dois botões.
- **Na tela:** "Avulso: lugar fixo · Peça: arte que vai ao ar"

```narracao id=m8-04
A sub-aba Links é onde os links nascem, e ela tem duas formas de divulgar. Um link avulso fica parado num lugar fixo: o link da bio, a assinatura do e-mail, o status do WhatsApp. Uma peça é a arte ou o vídeo que vai ao ar, e ela ganha um link curto para cada lugar onde for publicada. Nos dois casos, o clique e o lead voltam para esta tela.
```

### m8-05 · Novo link avulso
- **Ação:** clicar em **Novo link avulso**, escolher o lugar, o destino e o tema; mostrar o endereço que vai ser gravado.
- **Na tela:** "Onde fica · Para onde leva · Tema"

```narracao id=m8-05
Em Novo link avulso você responde três coisas: onde o link vai ficar, para onde ele leva e qual é o tema. O destino pode ser uma página do site, um artigo, um material ou a página de um projeto conectado. Quando é material por código, o link já sai com o código, porque sem ele o material não abre. O tema é o que junta links diferentes na mesma comparação. Embaixo, a tela mostra exatamente o endereço que vai ser gravado.
```

### m8-06 · Os presets de anúncio
- **Ação:** no seletor **Onde o link vai ficar**, abrir o grupo **Anúncio pago** e mostrar as quatro opções.
- **Na tela:** "Meta · Google · TikTok · YouTube"

```narracao id=m8-06
Nesse mesmo seletor, no fim da lista, há um grupo chamado Anúncio pago, com quatro atalhos prontos: Meta Ads para Instagram e Facebook, Google Ads na pesquisa, TikTok Ads e YouTube Ads em vídeo. Use um deles quando o link for para dentro de um anúncio: as UTMs já saem na convenção certa, e o sistema passa a reconhecer aquele clique como mídia paga.
```

### m8-07 · O mesmo link duas vezes
- **Ação:** repetir lugar, destino e tema de um link que já existe e mostrar o aviso.
- **Na tela:** "Dois links iguais racham os cliques"

```narracao id=m8-07
Se você tentar criar um link igual a outro que já existe, mesmo lugar, mesmo destino e mesmo tema, a tela avisa e não deixa salvar. Isso é de propósito: dois links iguais rachariam os cliques entre eles, e nenhuma das duas metades diria a verdade.
```

### m8-08 · A peça e os links dela
- **Ação:** abrir uma peça; copiar um link, a legenda com o link e o link completo; gerar link para outro lugar; colar o endereço de uma publicação.
- **Na tela:** "Copiar link · Copiar legenda e link · Copiar link completo"

```narracao id=m8-08
Abrindo uma peça, você vê os cliques e os leads dela e a lista de links para publicar, um por lugar. Cada um tem três botões de copiar: o link curto, a legenda já com o link no fim e o link completo com as UTMs à mostra, para onde o curto não serve. O seletor Outro lugar gera um link novo para um lugar que ainda não tem. Depois de publicar, cole o endereço do post ali embaixo, para a equipe saber onde a peça foi ao ar.
```

### m8-09 · Desativar e arquivar
- **Ação:** clicar em **desativar** num link e cancelar; mostrar **Arquivar criativo**.
- **Na tela:** "Desativar: o link curto vai para a home"

```narracao id=m8-09
Dois cuidados no fim. Desativar um link faz quem clicar nele cair na home do site, sem UTM, e aquele clique deixa de contar. Arquivar a peça tira ela desta lista, mas os links já publicados continuam funcionando. Nos dois casos a tela pede confirmação antes.
```

### m8-10 · Instagram
- **Tela:** `/trafego/instagram`.
- **Ação:** mostrar o perfil, o resumo dos vinte e oito dias, a tabela de posts e abrir um post com comentários.
- **Na tela:** "Lido da Meta · nada é alterado lá"

```narracao id=m8-10
A sub-aba Instagram lê o perfil direto da Meta e não altera nada lá. No topo ficam os seguidores e o resumo da conta inteira nos últimos vinte e oito dias: alcance, visualizações, contas engajadas, interações, visitas ao perfil e novos seguidores. Abaixo vêm os posts recentes, com alcance, curtidas, comentários, salvos, compartilhamentos e engajamento, e os que passaram de uma vez e meia a média aparecem marcados como acima da média. Clique num post para ver a legenda e os comentários. Com mais de um perfil, o seletor Todos os perfis compara um ao lado do outro. E um traço no lugar do número quer dizer que a Meta não entregou aquele dado.
```

---

## M9 · Tráfego: Pago

### m9-01 · O que esta tela é
- **Tela:** `/trafego/pago`.
- **Ação:** mostrar a sub-barra, o seletor de período, o de conta e o selo "Meta · lido às".
- **Na tela:** "Leitura, não gerenciador"

```narracao id=m9-01
A aba Pago lê os anúncios que já existem no gerenciador da Meta: nada é criado nem alterado por aqui. No topo ficam as duas sub-abas, Campanhas e Criativos, o período, que vai de hoje até os últimos noventa dias, e o seletor de conta de anúncio, que começa em Todas as contas. Ao lado, o selo diz a que horas a leitura foi feita.
```

### m9-02 · Dados de exemplo
- **Tela:** Pago com o selo **Dados de exemplo**.
- **Na tela:** "Frasco = números inventados"

```narracao id=m9-02
Se aparecer o selo Dados de exemplo, com o desenho de um frasco, a conta da Meta não está conectada nesta API: contas, anúncios e números são inventados, só para mostrar como a tela fica. Isso nunca acontece por engano quando há conta conectada: erro de leitura vira aviso vermelho, e não número falso.
```

### m9-03 · Os seis números do topo
- **Ação:** passar o mouse nos seis itens do resumo.
- **Na tela:** "Gasto · Faturamento · Lucro · ROAS · Vendas · Leads"

```narracao id=m9-03
O resumo tem seis números. Gasto é o investido. Faturamento é o valor das oportunidades ganhas. Lucro é o faturamento menos o gasto em mídia, sem impostos nem outros custos, com a margem logo abaixo. ROAS é faturamento dividido por gasto. Vendas traz o custo por venda embaixo, e Leads traz o custo por lead. Repare de onde vem cada um: gasto e impressões são da Meta; venda, faturamento e lead são do nosso CRM.
```

### m9-04 · Visão geral das contas
- **Ação:** mostrar a tabela de contas e clicar numa delas.
- **Na tela:** "Clique numa conta para ver só ela"

```narracao id=m9-04
Com Todas as contas e mais de uma conta conectada, aparece a visão geral das contas, uma linha por conta, com gasto, leads, custo por lead, vendas, faturamento, retorno e CTR. Clicar numa conta passa a tela inteira a mostrar só ela. Conta sem entrega no período aparece marcada, e conta que não deu para ler mostra o erro na própria linha.
```

### m9-05 · Campanhas: níveis e colunas
- **Ação:** trocar o nível; clicar no nome de uma campanha para descer um nível; trocar o conjunto de colunas; abrir **Colunas**; baixar o CSV.
- **Na tela:** "Contas → Campanhas → Conjuntos → Anúncios"

```narracao id=m9-05
A sub-aba Campanhas é uma tabela em quatro níveis: contas, campanhas, conjuntos e anúncios. Clicar no nome de uma linha desce para o nível de baixo já filtrado por ela, e os chips que aparecem mostram onde você está. Há busca por nome ou ID, filtro de ativas e pausadas e três conjuntos de colunas prontos: Resumo, Anúncio e Funil. Em Colunas dá para montar o seu, que fica guardado. O botão CSV baixa o que está na tela, ou só as linhas marcadas. As chavinhas de ligar e pausar ficam desligadas de propósito: mexer no anúncio é no gerenciador da Meta.
```

### m9-06 · Criativos
- **Ação:** mostrar o alerta de criativos sem lead, clicar em **Mostrar só eles** e abrir um criativo.
- **Na tela:** "Gastou e não trouxe lead"

```narracao id=m9-06
A sub-aba Criativos vira a conta do avesso: uma linha por peça, somando todos os anúncios e contas em que ela roda, em ranking. No topo, quando há criativo que gastou e não trouxe nenhum lead, aparece um alerta com o total desperdiçado e um botão para ver só eles. Clicando numa peça, o painel mostra os IDs dela no Meta e onde está rodando, anúncio por anúncio. E quando a mesma peça foi juntada só pelo nome, a tela avisa: aí vale conferir se é mesmo a mesma arte.
```

---

## M10 · A rotina e os erros comuns

### m10-01 · A rotina da semana
- **Tela:** quadro com quatro passos (fazer no OpenCut).
- **Na tela:** "Segunda: Dashboard → Analytics → Tráfego"

```narracao id=m10-01
Juntando tudo, uma rotina simples para a semana. Comece pela Dashboard, no período deste mês, para ver quanto entrou e o que está atrasado. Passe para o Analytics, na Visão geral, para ver se as visitas e os canais mudaram. Abra o Funil se algum canal trouxe muito lead e pouca venda. E termine no Tráfego, para ver qual peça e qual anúncio trouxeram essa gente.
```

### m10-02 · Por que os números não batem
- **Na tela:** os três motivos, um por vez.

```narracao id=m10-02
E uma pergunta que sempre volta: por que o número daqui não bate com o de lá? Três motivos, quase sempre. Primeiro, o período: a Dashboard e o Analytics usam atalhos diferentes do Tráfego, e o Instagram fecha o dia só no dia seguinte. Segundo, a janela: a tabela de canais conta os leads criados no período e o que eles geraram depois, enquanto o tráfego pago conta o gasto do período. Terceiro, a fonte: visita do Google Analytics, sessão do nosso rastreador e alcance da Meta são medidas diferentes, e não deviam bater mesmo.
```

### m10-03 · Checklist e fechamento
- **Tela:** admin, menu **Documentação**.
- **Na tela:** "Período · Atribuição · Fonte"

```narracao id=m10-03
Antes de levar qualquer número para uma reunião, confira três coisas: qual período está escolhido, qual atribuição está escolhida e de qual fonte aquele número veio. Se a aba Rastreamento estiver avisando que há muito lead sem origem, diga isso junto com o número. E se travar em alguma tela, abra a Documentação, no fim do menu do admin, ou chame a equipe. Bons números e boas decisões.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M1, M2, M3, M6, M7 | admin de produção, com a permissão Ver métricas do site | são as telas de verdade, e os números do site só aparecem com o Google Analytics conectado |
| M4, M5 | admin de produção, com os nomes borrados na edição | a lista de visitas e os últimos leads mostram dados de pessoas reais |
| M8, M9 | admin de produção, com a permissão de publicar no blog | o menu Tráfego só aparece com ela; os anúncios vêm da conta da Meta conectada |
| M0, m2-06, M10 | quadros feitos no OpenCut | não são telas |

Cenas que dependem de um estado raro (m1-06, com o traço; m2-03, com o Google Analytics não conectado; m9-02, com os
dados de exemplo) podem ser gravadas no admin local sem a API: as telas mostram exatamente esses avisos. Não vale
inventar o estado em edição.

Em m8-05 a m8-09, crie um link avulso e uma peça de teste e desative os dois no fim: link publicado de verdade com
tema de teste polui a comparação do Geral. Em M9, nada precisa de cuidado: a tela só lê.

### 2. Captura (OBS)
- 1920×1080, 30 fps, tema claro do admin, zoom do navegador em 125%, barra de favoritos escondida, notificações do sistema desligadas.
- Um arquivo por cena, com o id no nome (`m4-06.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
- Mouse devagar; pausa de meio segundo antes de cada clique, para a edição ter onde cortar.
- Tabela larga (o relatório de Campanhas, as colunas do Pago): role na horizontal devagar, uma vez só, em vez de ir e voltar.
- Gráfico que anima ao entrar: espere ele terminar antes de mexer o mouse, senão o corte pega o desenho pela metade.

### 3. Voz (ElevenLabs)
O `gerar-audio.mjs` é o mesmo de todas as séries e fica na raiz do onboarding; a série é o primeiro argumento. Ele lê
os blocos `narracao` deste roteiro e grava um MP3 por cena em `metricas/audio/` (fora do git).

```powershell
node docs/onboarding/gerar-audio.mjs metricas --seco
```

O `--seco` só lista as cenas, os caracteres e a duração estimada, sem gastar crédito. Para gerar, as variáveis
`ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` precisam estar no `.env` da raiz (nunca no chat nem no git):

```powershell
node --env-file=.env docs/onboarding/gerar-audio.mjs metricas --so m0-01
```

Gere primeiro uma cena só, ouça e ajuste voz e pronúncia; depois rode sem `--so` para o resto. Cenas que já têm MP3
são puladas; `--refazer` gera de novo. `--so m4` gera só o módulo 4. Modelo padrão: `eleven_multilingual_v2`
(troque com `ELEVENLABS_MODEL`). Siglas que a voz lê errado vão no mapa `PRONUNCIA` do script, não no texto daqui:
nesta série, confira **CTA**, **CTR**, **ROAS**, **CPL**, **CPA**, **UTM**, **CRM** e **ID**.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/mX-*.mp3` e as capturas `mX-*.mp4` do módulo. Na linha do tempo, cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio, nunca o contrário. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela" de cada cena) em fonte da marca, no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (chips de período, seletor de atribuição, chavinhas do Pago, variação nas tabelas).
6. Nome e e-mail de pessoa real: borrar em M4 e M5 antes de exportar, inclusive nos quadros parados do começo e do fim da cena.
7. Trilha opcional bem baixa, por volta de −24 dB, e sem trilha em m7-04, m8-07 e m9-02 (avisos).
8. Exportar MP4 H.264 1080p, nome `onboarding-metricas-mX.mp4`.

### 5. Revisão antes de publicar os vídeos
- [ ] Nenhum nome, e-mail, telefone ou valor de cliente visível.
- [ ] Os rótulos da tela batem com o que a voz fala (se o admin mudou, regravar a cena).
- [ ] Nenhum link nem peça de teste ficou ativo em produção.
- [ ] Nenhum ID de conta de anúncio ou token aparece legível na tela.
- [ ] Áudio sem cortes no começo e no fim de cada cena.
- [ ] Cada vídeo assistido inteiro por alguém que não conhece a tela.

### 6. Quando a tela mudar
Mudou um rótulo, uma coluna ou uma aba: ajuste o bloco `narracao` da cena aqui, rode `gerar-audio.mjs --so <id>
--refazer`, regrave a captura do mesmo id e troque os dois no projeto do OpenCut. O resto do vídeo fica.

Estas telas mudam mais que as outras, então vale conferir antes de cada regravação: os nomes das abas do Analytics
(`features/analytics/pages/Analytics.tsx`), o catálogo de blocos da Dashboard (`features/dashboard/components/widgets.tsx`),
as colunas do tráfego pago (`features/traffic/lib/paidMedia.ts`) e os presets de anúncio
(`features/traffic/lib/paidPresets.ts`). A transcrição em `transcricao.md` precisa ser atualizada junto.

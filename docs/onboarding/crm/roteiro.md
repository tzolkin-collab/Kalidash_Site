# Onboarding de CRM: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a tocar o comercial no Kalidash de ponta a ponta: receber e triar o lead,
abrir e conduzir a oportunidade, cumprir as tarefas da etapa, manter pessoas e empresas em ordem e fechar como ganho
ou perdido. Escrito em 21/12/2026 a partir do código de `apps/admin/src/features/crm`,
`apps/admin/src/features/workflow` e `apps/admin/src/features/docs/data/teamDocs.ts`.

| | |
|---|---|
| **Para quem** | Quem atende e negocia (Carol, Iago e César) e quem acompanha o funil |
| **Ao final, a pessoa sabe** | triar a fila de Leads, qualificar ou descartar com motivo, abrir e editar a ficha da oportunidade, mover o card no quadro, entender por que uma etapa travou, usar Tarefas como lista do dia, manter Pessoas, Empresas e Clientes sem duplicar e fechar como ganho ou perdido |
| **Formato** | 10 vídeos (C0 a C9), 16:9, 1920×1080, um assunto por vídeo, de 1 a 3 minutos cada |
| **Duração total** | 51 cenas, cerca de 15 minutos de narração e uns 20 de vídeo com as pausas |
| **Custo de voz** | cerca de 12.000 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs` de Materiais apontado para este roteiro), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`c3-02`). O mesmo id nomeia o arquivo de captura (`c3-02.mp4`) e o de áudio
(`audio/c3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê.

> **Dados reais.** Quase toda tela desta série mostra nome, e-mail, telefone e valor de gente de verdade. Grave com a
> base local ou borre na edição, e confira a lista de revisão no fim antes de publicar qualquer vídeo.

---

## C0 · O caminho do contato

### c0-01 · Abertura
- **Tela:** admin, `/leads`, lista cheia, rolando devagar.
- **Na tela:** "Onboarding · CRM"

```narracao id=c0-01
Este é o onboarding do CRM da Kalidash. Aqui vive todo o comercial: quem chegou, quem está em negociação e quem virou cliente. Em dez vídeos curtos você vai aprender a tocar esse caminho do começo ao fim, sem planilha paralela.
```

### c0-02 · As três paradas
- **Tela:** quadro animado com três caixas: Lead, Oportunidade, Cliente.
- **Na tela:** as três caixas acendendo uma a uma.

```narracao id=c0-02
O contato passa por três paradas. Primeiro ele é um lead: alguém que chegou e ainda está em triagem. Quando faz sentido conversar, ele vira oportunidade, com valor e etapa de negociação. E, se a negociação fecha, ele vira cliente, com o histórico inteiro preservado.
```

### c0-03 · De onde vem o lead
- **Tela:** o mesmo quadro, com duas setas entrando em Lead: site e equipe.
- **Na tela:** "Inbound: fonte" · "Outbound: equipe"

```narracao id=c0-03
Todo lead nasce de um de dois lugares. Ou de uma fonte, quando a pessoa preenche um formulário do site, de um material ou de uma landing page conectada, e isso a gente chama de inbound. Ou de alguém da equipe, que cadastra o contato à mão em prospecção, e isso é outbound.
```

### c0-04 · A regra de ouro
- **Tela:** a tela de Leads, com o cursor parado.
- **Na tela:** "Se não está no Kalidash, não existe."

```narracao id=c0-04
E uma regra vale para tudo o que vem a seguir: se o contato aconteceu, ele mora aqui dentro. Conversa que ficou só no WhatsApp ou na cabeça de alguém não entra nos números, não dispara tarefa de etapa e não aparece para o resto do time.
```

---

## C1 · A fila de Leads

### c1-01 · Onde fica e o que é
- **Tela:** admin, barra lateral, grupo **CRM**.
- **Ação:** clicar em **Leads**.

```narracao id=c1-01
No menu lateral, no grupo CRM, o primeiro item é Leads. Esta é a fila de quem ainda não virou oportunidade. O subtítulo da tela já resume: todo lead nasce de uma fonte ou de alguém da equipe, e clicando nele você abre a ficha para editar campo a campo.
```

### c1-02 · As três abas
- **Ação:** passar por **Ativos**, **Qualificados** e **Descartados**, mostrando o número de cada aba.

```narracao id=c1-02
No topo há três abas, cada uma com a sua contagem. Ativos é a fila de trabalho, quem ainda espera triagem. Qualificados são os que já viraram oportunidade. Descartados são os que não entram em negociação. A aba Ativos é a que você abre todo dia.
```

### c1-03 · As colunas
- **Ação:** passar o mouse em cada cabeçalho, da esquerda para a direita.
- **Na tela:** destacar cada coluna enquanto a voz fala dela.

```narracao id=c1-03
Cada linha é um lead. A primeira coluna traz o nome, a empresa vinculada logo abaixo e o e-mail. Depois vêm a etapa e o funil em que ele está, a origem, o dono, o valor estimado, as tags e a data em que entrou. Uma bolinha antes do nome marca o lead que ninguém abriu ainda.
```

### c1-04 · Buscar e filtrar
- **Ação:** digitar um nome na busca; depois abrir cada filtro: pipeline, inbound e outbound, tag e responsável; marcar **Mostrar arquivados** e desmarcar.

```narracao id=c1-04
A busca encontra por nome, e-mail, fonte ou dono. Ao lado, os filtros recortam a fila por funil, por inbound ou outbound, por tag e por responsável, inclusive os sem responsável. A caixa Mostrar arquivados traz de volta quem você tirou da fila. Quem só enxerga os próprios leads não vê o filtro de responsável.
```

### c1-05 · Qualificar e descartar na linha
- **Ação:** passar o mouse no botão **Qualificar** de uma linha e no ícone de descartar ao lado; clicar em Qualificar e mostrar o aviso que aparece no topo.
- **Na tela:** "Qualificar = vira oportunidade"

```narracao id=c1-05
No fim de cada linha ficam as duas decisões da triagem. Qualificar leva o contato para a primeira etapa aberta do funil, e ele vira uma oportunidade com todo o histórico junto. O xis ao lado descarta, e o sistema pede o motivo. Nos dois casos uma faixa no topo confirma o que aconteceu.
```

---

## C2 · A ficha do lead

### c2-01 · Abrir a ficha
- **Ação:** clicar numa linha da lista; mostrar o painel lateral abrindo.

```narracao id=c2-01
Clique em qualquer lugar da linha e a ficha abre na lateral. É aqui que você trabalha o lead: tudo o que está na ficha é editável no próprio campo, sem tela de edição separada.
```

### c2-02 · Os campos
- **Ação:** percorrer os campos do topo: funil e etapa, contato, empresa, origem, dono, valor estimado e tags.

```narracao id=c2-02
No topo ficam o funil e a etapa, o contato, a empresa, a origem, o dono e o valor estimado. No seletor de empresa existe a opção de cadastrar uma nova ali mesmo: você digita o nome e ela é criada e vinculada na hora, sem sair da ficha.
```

### c2-03 · Mensagem e respostas do formulário
- **Ação:** rolar a ficha de um lead vindo do site até **Mensagem** e **Respostas do formulário**.

```narracao id=c2-03
Mais abaixo aparece a mensagem que a pessoa escreveu e, quando o lead veio de um formulário, o bloco Respostas do formulário, com cada pergunta e a resposta dela. Nada disso se perde quando o lead vira oportunidade: a oportunidade herda tudo.
```

### c2-04 · Anotações e histórico
- **Ação:** escrever uma anotação curta e salvar; rolar até o histórico e abrir um grupo.

```narracao id=c2-04
As anotações são a memória da conversa: escreva ali o resumo de cada contato, para que qualquer pessoa do time entenda o caso sem perguntar. Logo abaixo vem o histórico, que junta as mudanças e as anotações de leads e oportunidades de todos os funis, agrupadas por funil, e dá para abrir e fechar cada grupo.
```

### c2-05 · As ações do rodapé
- **Ação:** mostrar **Qualificar**, **Descartar**, **Arquivar**; num lead já qualificado, mostrar a faixa que leva à oportunidade; num descartado, mostrar **Restaurar**.
- **Na tela:** "Arquivar tira da fila · Restaurar traz de volta"

```narracao id=c2-05
No rodapé estão as ações. Qualificar e Descartar são as mesmas da lista. Arquivar tira o lead da fila sem descartar, e Desarquivar devolve. Num lead já qualificado, uma faixa avisa que ele virou oportunidade e leva você até ela. Num descartado, Restaurar traz o contato de volta para a fila quando ele reaparece.
```

---

## C3 · Adicionar um lead à mão

### c3-01 · Quando usar
- **Ação:** clicar em **Adicionar lead** e mostrar o painel abrindo.

```narracao id=c3-01
O botão Adicionar lead, no topo da tela, é para a prospecção: alguém que você conheceu num evento, uma indicação, uma conversa que começou no WhatsApp. O painel avisa: é um cadastro curto, e o sistema acha ou cria a pessoa e vincula ou cria a empresa sem duplicar.
```

### c3-02 · O essencial
- **Ação:** preencher nome, e-mail e telefone; abrir o seletor de funil e o de responsável.

```narracao id=c3-02
Preencha nome, e-mail e telefone, escolha o funil e, se quiser, o responsável. Se você deixar sem responsável, o lead entra na fila para quem pegar primeiro, ou para a regra de distribuição do funil, quando ela estiver ligada.
```

### c3-03 · A origem é obrigatória
- **Ação:** tentar salvar sem origem e mostrar o aviso; escolher a origem e mostrar o aviso sumir.
- **Na tela:** "Sem origem o lead não pode ser criado."

```narracao id=c3-03
Um campo não dá para pular: a origem. Sem ela o lead não é criado, porque é a origem que diz de onde essa pessoa veio e alimenta a atribuição depois. Se o funil escolhido não tem nenhuma fonte ligada, o painel avisa e manda conectar uma em Configurações das pipelines.
```

### c3-04 · Empresa, CNPJ e CPF
- **Ação:** digitar o nome da empresa sem CNPJ e mostrar a dica; digitar um CNPJ já existente e mostrar o aviso de vínculo; digitar um CPF inválido e mostrar o erro.
- **Na tela:** "Sem CNPJ a empresa fica em análise"

```narracao id=c3-04
A empresa é opcional, mas repare na dica: sem CNPJ, ela fica em análise, para lembrar o time de completar o cadastro antes de faturar. Se o CNPJ que você digitar já existir, o sistema avisa de qual empresa é e vincula o lead a ela, em vez de criar uma repetida. E documento digitado errado é recusado na hora, com a mensagem de CPF ou CNPJ inválido.
```

---

## C4 · Oportunidades: o quadro

### c4-01 · Onde fica
- **Ação:** clicar em **Oportunidades** no menu; mostrar o quadro carregando.

```narracao id=c4-01
Lead qualificado vira oportunidade, e oportunidade vive aqui. Esta tela tem duas visões, Kanban e Lista, no botão do topo. O Kanban é o quadro: uma coluna por etapa, um card por negociação.
```

### c4-02 · Escolher o funil
- **Ação:** abrir o seletor de funil; mostrar **Visão Geral (Todas)**, a lista em **Suas pipelines** e o item **Criar nova Pipeline**.

```narracao id=c4-02
No alto, o seletor escolhe o funil. Visão Geral mostra as oportunidades de todas as pipelines juntas, e abaixo ficam os seus funis, um a um. Do mesmo seletor dá para criar uma pipeline nova, quando uma frente de trabalho precisa de etapas próprias.
```

### c4-03 · O card
- **Ação:** passar o mouse num card; apontar título, valor, prioridade, tags, responsável e o clipe da proposta.
- **Na tela:** "O clipe = proposta em PDF anexada"

```narracao id=c4-03
Cada card mostra o título da negociação, o valor em reais, a prioridade, as tags e quem é o responsável. Um clipe no card quer dizer que já existe proposta em PDF anexada. Card parado tempo demais ganha destaque, segundo o limite de dias que a etapa tiver configurado.
```

### c4-04 · Arrastar e fechar
- **Ação:** arrastar um card para a etapa seguinte; depois arrastar para a faixa de fechamento e mostrar **Fechar negócio**.
- **Na tela:** "Arraste o card para encerrar. Fechado sai do quadro."

```narracao id=c4-04
Para avançar, arraste o card para a coluna seguinte. Para encerrar, arraste até a faixa de fechamento: ali você marca o negócio como ganho ou perdido, e o card sai do quadro. Os fechados continuam acessíveis no botão Fechadas.
```

### c4-05 · Quando a etapa trava
- **Ação:** arrastar um card para uma etapa com trava e mostrar a janela de etapa bloqueada, com a tarefa que falta; fechar.
- **Na tela:** "Trava de etapa = requisito pendente"

```narracao id=c4-05
Se o card não entra na coluna e uma janela avisa que a etapa está bloqueada, não é erro. É uma trava: aquela etapa exige algo antes, em geral uma tarefa concluída. A janela diz exatamente o que falta. Conclua o requisito e o card passa.
```

### c4-06 · Buscar, filtrar e a visão Lista
- **Ação:** digitar na busca; usar os filtros de estágio, tag e responsável; trocar para **Lista**.

```narracao id=c4-06
A busca encontra por nome, contato ou tag, e os filtros recortam por estágio, por tag e por quem responde pela negociação. Quando o quadro fica cheio, troque para Lista: as mesmas oportunidades em tabela, boas para conferir valor e etapa de muita gente de uma vez.
```

---

## C5 · A ficha da oportunidade

### c5-01 · Abrir e editar
- **Ação:** clicar num card; mostrar a ficha; clicar no campo **Valor**, digitar e confirmar.

```narracao id=c5-01
Clique no card e a ficha abre. As propriedades ficam juntas no topo: etapa, valor, prioridade, origem, previsão, responsável, contato, empresa e tags. Para corrigir o valor, clique no próprio campo, digite e confirme. É esse valor que o Dashboard soma.
```

### c5-02 · Trocar a etapa de dentro da ficha
- **Ação:** abrir o seletor de etapa e mudar; mostrar o histórico registrando a mudança.

```narracao id=c5-02
A etapa muda de três jeitos: arrastando o card no quadro, pelo seletor aqui dentro ou pelos botões do rodapé da ficha. Qualquer um dos três vale a mesma coisa, e toda mudança fica registrada no histórico, com data e autor.
```

### c5-03 · Registrar o que aconteceu
- **Ação:** usar os botões **Anotação**, **Ligação** e **E-mail**; escrever uma anotação e salvar.

```narracao id=c5-03
Abaixo das propriedades você registra o andamento: anotação para o resumo da conversa, ligação para a chamada feita e e-mail para a troca de mensagens. Enquanto não houver nenhum, a ficha avisa que ainda não há registro de e-mail.
```

### c5-04 · A proposta
- **Ação:** abrir o bloco **Proposta**, anexar um PDF de exemplo e mostrar o clipe aparecendo no card; depois **Remover**.

```narracao id=c5-04
No bloco Proposta vai o PDF que você mandou para o cliente. Anexado, ele fica junto da negociação para sempre, e o clipe aparece no card do quadro. Remover tira o arquivo, mas a negociação continua.
```

### c5-05 · Ganho ou perdido
- **Ação:** clicar em **Marcar como ganho**; depois, em outra oportunidade, **Marcar como perdido** e escolher o motivo.
- **Na tela:** "Perdido pede motivo"

```narracao id=c5-05
Fechou? Marcar como ganho grava a data real do ganho e soma o valor no indicador de valor ganho do Dashboard, dentro do período. Não fechou? Marcar como perdido pede o motivo, e é esse motivo que depois mostra onde a gente perde negócio: preço, prazo, concorrente ou perfil.
```

### c5-06 · Descartar não é perder
- **Tela:** quadro comparando lead descartado e oportunidade perdida.
- **Na tela:** "Descartar: nem devia negociar · Perder: negociou e não fechou"

```narracao id=c5-06
Não confunda os dois encerramentos. Descartar é do lead: o contato nem deveria entrar em negociação, como um teste, uma vaga de emprego ou alguém fora do perfil. Perder é da oportunidade: houve negociação de verdade e o cliente escolheu não fechar. Só a perda entra na análise comercial.
```

---

## C6 · Tarefas

### c6-01 · As três visões
- **Ação:** abrir **Tarefas** no menu; alternar **Lista**, **Calendário** e **Por status**.

```narracao id=c6-01
Tarefas é a lista do dia do time. Ela tem três visões no canto: Lista, boa para prioridade e prazo; Calendário, para enxergar a semana; e Por status, em colunas, para ver o que está em aberto e o que já saiu.
```

### c6-02 · Os recortes rápidos
- **Ação:** clicar em **Em aberto**, **Para hoje**, **Atrasadas**, **Bloqueando etapa** e **Exigidas para avançar funil**.
- **Na tela:** "Comece por Atrasadas e Para hoje"

```narracao id=c6-02
Os recortes rápidos no topo poupam filtro: em aberto, para hoje, atrasadas, bloqueando etapa e exigidas para avançar o funil. Comece o dia pelas atrasadas e pelas de hoje, e feche o dia conferindo se alguma tarefa sua está travando o funil de outra pessoa.
```

### c6-03 · De onde vem cada tarefa
- **Ação:** abrir o filtro de origem e mostrar **Manual**, **Requisito de etapa** e **Passo do ciclo**.

```narracao id=c6-03
As tarefas chegam de três lugares. Manual é a que alguém criou. Requisito de etapa é a que a configuração do funil exige para o negócio passar. E passo do ciclo é a que o fluxo da etapa cria sozinho. O filtro de origem separa as três.
```

### c6-04 · Criar uma tarefa
- **Ação:** criar uma tarefa; usar os atalhos de prazo **Hoje**, **Amanhã**, **+3 dias** e **+7 dias**; escolher o registro ligado e o responsável.

```narracao id=c6-04
Para criar, escolha o título, o responsável e o prazo, com os atalhos de hoje, amanhã, três dias e sete dias. Ligue a tarefa ao registro de que ela trata, o lead ou a oportunidade, para que ela apareça também na ficha e no histórico dele.
```

### c6-05 · Bloqueia etapa
- **Ação:** marcar **Bloqueia etapa** numa tarefa nova e mostrar o aviso de qual etapa e funil ela trava.
- **Na tela:** "Impede entrar · Impede sair"

```narracao id=c6-05
A caixa Bloqueia etapa é a que dá dente às travas. Marcada, o painel diz qual etapa e qual funil ficam presos a esta tarefa: impede entrar, quando o negócio não chega àquela etapa sem ela, ou impede sair, quando não avança de lá sem ela. Use com cuidado: trava demais emperra o time.
```

### c6-06 · Concluir e filtrar
- **Ação:** concluir uma tarefa; usar a busca e os filtros de tag e responsável; clicar em **Limpar filtros**.

```narracao id=c6-06
Concluir é o círculo na frente da tarefa. Se ela era requisito de etapa, o negócio passa a andar no mesmo instante. A busca procura por tarefa, registro ou tag, e Limpar filtros devolve a lista inteira quando você se perder nos recortes.
```

---

## C7 · Pessoas, Empresas e Clientes

### c7-01 · Duas abas, um cadastro só
- **Ação:** abrir **Pessoas & Empresas**; alternar as abas **Pessoas** e **Empresas**.

```narracao id=c7-01
Pessoas e Empresas é o cadastro do CRM. São duas abas da mesma tela. Pessoa se liga a empresa, e empresa mostra as pessoas ligadas a ela, com cargo e marcação de contato padrão. É um vínculo de mão dupla: arrumou de um lado, arrumou dos dois.
```

### c7-02 · O que a ficha mostra
- **Ação:** abrir uma pessoa; percorrer dados cadastrais, vínculos, oportunidades e a aba **Histórico**.

```narracao id=c7-02
A ficha é enxuta de propósito: dados cadastrais, vínculos, as oportunidades relacionadas e a aba Histórico, que puxa as mudanças e as anotações de todos os funis. Tarefa não mora aqui: ela fica no card da negociação e na tela Tarefas.
```

### c7-03 · Ciclo de vida
- **Ação:** abrir o filtro **Ciclo de vida** e passar por Lead, Em negociação, Cliente e Inativo.

```narracao id=c7-03
Cada pessoa e cada empresa tem um ciclo de vida, e ele anda quase sempre sozinho. Lead é quem chegou. Em negociação é quem tem oportunidade aberta. Cliente é quem já fechou pelo menos uma vez. Inativo é o cliente que parou, e esse você marca à mão.
```

### c7-04 · Empresa em análise
- **Ação:** filtrar **Empresas sem CNPJ**; abrir uma empresa em análise e preencher o CNPJ.
- **Na tela:** "CNPJ preenchido = sai de análise"

```narracao id=c7-04
A etiqueta Em análise marca a empresa que ainda está sem CNPJ. O filtro de empresas sem CNPJ junta todas elas num lugar só, para o time limpar o cadastro. Assim que o CNPJ completo entra, a empresa sai de análise e qualquer tarefa de informar CNPJ nos leads e oportunidades ligados é concluída sozinha.
```

### c7-05 · CPF e LGPD
- **Ação:** mostrar um CPF mascarado na ficha e o botão de revelar.
- **Na tela:** "Revelar fica no log de auditoria"

```narracao id=c7-05
Documento de pessoa física é dado sensível. O CPF é guardado criptografado e aparece mascarado na tela. Só gerente e administrador podem revelar, e toda revelação fica registrada no log de auditoria, com quem viu e quando. Não copie CPF para fora do sistema.
```

### c7-06 · A tela Clientes
- **Ação:** abrir **Clientes**; mostrar as colunas Cliente, Tipo, Documento, Contato padrão, Oportunidades, Valor ganho e Cliente desde; clicar em **Adicionar cliente existente** e mostrar a opção de cliente de antes do sistema.

```narracao id=c7-06
Clientes é a lista de quem já comprou. Cada linha mostra o tipo, o documento, o contato padrão, quantas oportunidades teve, o valor ganho e desde quando é cliente. Quem já era cliente antes do sistema entra pelo botão de adicionar cliente existente, com a marca de legado, para o histórico não começar do zero.
```

---

## C8 · Configurações das pipelines

> Módulo de gestão. Vendedor vê o funil, mas quem mexe nessas configurações é gerente ou administrador.

### c8-01 · Onde fica
- **Ação:** em Oportunidades, clicar na engrenagem **Configurações das pipelines**; mostrar as abas **Geral**, **Etapas**, **Campos personalizados** e **Tags**.

```narracao id=c8-01
A engrenagem ao lado do seletor de funil abre as configurações da pipeline. São quatro abas: Geral, Etapas, Campos personalizados e Tags. É aqui que se decide como o funil se comporta para todo mundo, então mexa com calma.
```

### c8-02 · A pipeline padrão
- **Ação:** mostrar a marca **Default** na pipeline principal e o aviso de que ela não pode ser arquivada.
- **Na tela:** "Default: é nela que o site entrega"

```narracao id=c8-02
Uma das pipelines tem a marca Default. É nela que o formulário principal do site entrega os leads, por isso ela não pode ser arquivada nem excluída e precisa manter sempre pelo menos uma etapa do tipo lead. As outras pipelines podem ser arquivadas quando a frente acaba.
```

### c8-03 · As etapas
- **Ação:** na aba **Etapas**, clicar numa etapa; mostrar nome, cor, tipo, probabilidade e limite de estagnação.

```narracao id=c8-03
A aba Etapas é a linha do tempo do funil. Clicando numa etapa você escolhe o nome, a cor, e o tipo: lead para a triagem, aberta para a negociação, ganha para o fechamento e perdida para o encerramento. A probabilidade da etapa alimenta a previsão ponderada do Dashboard, e o limite de dias é o que faz o card parado chamar atenção.
```

### c8-04 · Requisitos e travas
- **Ação:** na mesma janela, abrir a regra da etapa e mostrar os três efeitos.
- **Na tela:** "Só pendência · Impede entrar · Impede sair"

```narracao id=c8-04
Ainda na etapa ficam os requisitos. Só pendência avisa, mas deixa passar. Impede entrar não deixa o negócio chegar àquela etapa sem o requisito cumprido. Impede sair não deixa avançar de lá. Repare que impedir a entrada na primeira etapa não trava nada, porque o lead já nasce nela, e o próprio campo avisa isso.
```

### c8-05 · Fontes de entrada
- **Ação:** abrir **Fontes de entrada**; mostrar a fonte ligada, a chave e o exemplo de envio; clicar em **Copiar**.

```narracao id=c8-05
Em fontes de entrada você vê e liga as fontes daquele funil: o formulário do site, um material, uma landing page conectada. Sem fonte ligada, o cadastro de lead à mão reclama. É aqui também que mora a chave e o exemplo de envio para quem for conectar uma página de fora.
```

### c8-06 · Campos personalizados e tags
- **Ação:** abrir **Campos personalizados** e mostrar o inspetor de fontes; depois a aba **Tags** com o catálogo.

```narracao id=c8-06
Campos personalizados é o que as páginas de fora mandam além do básico, como segmento ou tamanho de equipe: o inspetor mostra o que já chegou e o que ainda não foi mapeado. E a aba Tags é o catálogo da casa, para a equipe inteira usar a mesma etiqueta em vez de inventar três nomes para a mesma coisa.
```

---

## C9 · A rotina e os erros comuns

### c9-01 · A rotina do dia
- **Na tela:** a rotina, um item por vez.

```narracao id=c9-01
Juntando tudo, a rotina é curta. De manhã, dez minutos limpando a fila de leads novos: conferir empresa, telefone e origem, e qualificar ou descartar com motivo. De manhã e de tarde, olhar as tarefas atrasadas e as de hoje. Durante as negociações, manter valor, etapa e anotações em dia. E, no fim do dia, conferir os cards parados tempo demais.
```

### c9-02 · Os erros mais comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=c9-02
Agora os erros que mais aparecem. Deixar a negociação sem valor e estranhar que o Dashboard não some. Descartar um lead quando era caso de perder a oportunidade, ou o contrário. Criar tag para o que já é campo, como etapa, origem ou prioridade. Cadastrar a mesma empresa duas vezes em vez de usar a que o sistema sugere pelo CNPJ. E deixar valor de teste numa oportunidade marcada como ganha, porque o Dashboard lê o que está no banco.
```

### c9-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=c9-03
Pronto. Se travar em algum passo, abra a Documentação, no fim do menu do admin: ela tem o mesmo conteúdo em texto, com busca. E, se a dúvida for de regra do funil, fale com quem cuida das pipelines antes de mudar qualquer coisa. Boas vendas.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| C1 a C7 | admin local com a base de teste (`pnpm dev` e a API com `TEST_DSN`) | as telas mostram nome, e-mail, telefone e valor de clientes reais |
| C8 | admin de produção, sem salvar nada | configuração de funil é leitura; qualquer alteração vale para o time inteiro |
| C0, c5-06, C9 | quadros feitos no OpenCut | não são telas |

Se gravar alguma cena em produção, borre nome, e-mail, telefone e valor na edição antes de exportar.

### 2. Captura (OBS)
- 1920×1080, 30 fps, tema claro do admin, zoom do navegador em 125%, barra de favoritos escondida, notificações do sistema desligadas.
- Um arquivo por cena, com o id no nome (`c5-02.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
- Mouse devagar; pausa de meio segundo antes de cada clique, para a edição ter onde cortar.
- Para c4-05 (etapa travada), deixe uma tarefa de requisito em aberto numa etapa com "Impede entrar" antes de gravar.

### 3. Voz (ElevenLabs)
A narração sai dos blocos `narracao` deste arquivo, com o mesmo gerador de Materiais
(`docs/onboarding/materiais/gerar-audio.mjs`). Para conferir cenas, caracteres e duração sem gastar crédito:

```powershell
node docs/onboarding/transcricao.mjs --seco
```

Depois gere uma cena só, ouça, e então o resto. Use a mesma voz de Materiais, para a série inteira soar igual.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/cX-*.mp3` e as capturas `cX-*.mp4` do módulo; cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela") no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (bolinha de não lido, clipe da proposta, caixa Bloqueia etapa).
6. Trilha opcional por volta de −24 dB, e sem trilha em c7-05 (LGPD) e c8-04 (travas).
7. Exportar MP4 H.264 1080p, nome `onboarding-crm-cX.mp4`.

### 5. Revisão antes de publicar os vídeos
- [ ] Nenhum nome, e-mail, telefone, CPF, CNPJ ou valor real visível.
- [ ] Os rótulos da tela batem com o que a voz fala (se o admin mudou, regravar a cena).
- [ ] Nenhum lead, oportunidade ou tarefa de teste sobrou em produção.
- [ ] Nenhuma configuração de pipeline salva por engano durante a gravação de C8.
- [ ] Cada vídeo assistido inteiro por alguém que não conhece a tela.

### 6. Quando a tela mudar
Mudou um rótulo ou um fluxo do CRM: ajuste o bloco `narracao` da cena aqui, gere o áudio daquele id de novo, regrave a
captura do mesmo id e troque os dois no projeto do OpenCut. O resto do vídeo fica.

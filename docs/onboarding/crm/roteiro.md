# Onboarding de CRM: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a tocar o comercial no Kalidash de ponta a ponta: receber e triar o lead,
abrir e conduzir a oportunidade, cumprir as tarefas da etapa, manter pessoas e empresas em ordem e fechar como ganho
ou perdido. Escrito em 21/12/2026 a partir do código de `apps/admin/src/features/crm`,
`apps/admin/src/features/workflow` e `apps/admin/src/features/docs/data/teamDocs.ts`.

| | |
|---|---|
| **Para quem** | Quem atende e negocia (Carol, Iago e César) e quem acompanha o funil |
| **Ao final, a pessoa sabe** | triar a fila de Leads, qualificar ou descartar com motivo, abrir e editar a ficha da oportunidade, mover o card no quadro, entender por que uma etapa travou, usar Tarefas como lista do dia, manter Pessoas, Empresas e Clientes sem duplicar e fechar como ganho ou perdido |
| **Formato** | 10 vídeos (C0 a C9), 16:9, 1920×1080, um assunto por vídeo, de 30 segundos a 1 minuto e meio cada |
| **Duração total** | 45 cenas, cerca de 9 minutos de narração e uns 11 de vídeo com as pausas |
| **Custo de voz** | cerca de 8.000 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs` da raiz do onboarding), OpenCut (montagem) |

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
Este é o CRM da Kalidash. É aqui que fica todo o comercial, desde a pessoa que acabou de chegar até quem já virou cliente. São dez vídeos curtos, e no fim você toca o fluxo inteiro sem precisar de planilha por fora.
```

### c0-02 · As três paradas
- **Tela:** quadro animado com três caixas: Lead, Oportunidade, Cliente.
- **Na tela:** as três caixas acendendo uma a uma.

```narracao id=c0-02
Todo contato passa por três paradas. Primeiro ele é um lead, alguém que chegou e ainda está em triagem. Quando faz sentido conversar, vira oportunidade, com valor e etapa de negociação. E quando fecha, vira cliente, levando o histórico inteiro junto.
```

### c0-03 · De onde vem o lead
- **Tela:** o mesmo quadro, com duas setas entrando em Lead: site e equipe.
- **Na tela:** "Inbound: fonte" · "Outbound: equipe"

```narracao id=c0-03
Um lead chega de dois jeitos. Ou a pessoa preencheu um formulário do site ou de uma landing page, e a gente chama isso de inbound. Ou alguém da equipe cadastrou o contato em prospecção, e isso é outbound.
```

### c0-04 · A regra de ouro
- **Tela:** a tela de Leads, com o cursor parado.
- **Na tela:** "Se não está no Kalidash, não existe."

```narracao id=c0-04
Uma regra vale para todos os vídeos: se o contato aconteceu, ele entra aqui. A conversa que fica só no WhatsApp não conta nos números, não gera tarefa, e o resto do time nem fica sabendo dela.
```

---

## C1 · A fila de Leads

### c1-01 · Onde fica e o que é
- **Tela:** admin, barra lateral, grupo **CRM**.
- **Ação:** clicar em **Leads**.

```narracao id=c1-01
No menu lateral, dentro de CRM, abra Leads. Esta é a fila de quem ainda não virou oportunidade. Clique em qualquer linha para abrir a ficha do contato.
```

### c1-02 · As três abas
- **Ação:** passar por **Ativos**, **Qualificados** e **Descartados**, mostrando o número de cada aba.

```narracao id=c1-02
No topo você vê três abas. Ativos é a sua fila de triagem do dia. Qualificados mostra quem já virou oportunidade. E Descartados guarda quem não vai entrar em negociação.
```

### c1-05 · Qualificar e descartar na linha
- **Ação:** passar o mouse no botão **Qualificar** de uma linha e no ícone de descartar ao lado; clicar em Qualificar e mostrar o aviso que aparece no topo.
- **Na tela:** "Qualificar = vira oportunidade"

```narracao id=c1-05
No fim de cada linha ficam as duas decisões da triagem. Qualificar leva o lead para a primeira etapa aberta do funil, já como oportunidade e com o histórico todo. O xis descarta o lead, e o sistema pede o motivo.
```

---

## C2 · A ficha do lead

### c2-02 · Os campos
- **Ação:** percorrer os campos do topo: funil e etapa, contato, empresa, origem, dono, valor estimado e tags.

```narracao id=c2-02
Na ficha do lead você edita tudo clicando no próprio campo: funil, etapa, contato, empresa, origem, dono, valor estimado e tags. Se a empresa ainda não existe, dá para criar e vincular ali mesmo, no seletor.
```

### c2-03 · Mensagem e respostas do formulário
- **Ação:** rolar a ficha de um lead vindo do site até **Mensagem** e **Respostas do formulário**.

```narracao id=c2-03
Mais abaixo ficam a Mensagem e as Respostas do formulário, com tudo o que a pessoa escreveu no site. Quando o lead vira oportunidade, essas informações vão junto.
```

### c2-04 · Anotações e histórico
- **Ação:** escrever uma anotação curta e salvar; rolar até o histórico e abrir um grupo.

```narracao id=c2-04
Depois de cada conversa, escreva uma anotação curta. Assim qualquer pessoa do time entende o caso sem precisar te perguntar. Logo abaixo, o histórico mostra as mudanças e as notas de todos os funis por onde o contato passou, separadas por funil.
```

### c2-05 · As ações do rodapé
- **Ação:** mostrar **Qualificar**, **Descartar**, **Arquivar**; num lead já qualificado, mostrar a faixa que leva à oportunidade; num descartado, mostrar **Restaurar**.
- **Na tela:** "Arquivar tira da fila · Restaurar traz de volta"

```narracao id=c2-05
No rodapé ficam três botões: Qualificar, Descartar e Arquivar. Arquivar tira o lead da fila sem descartar. Num lead já qualificado, a faixa leva direto para a oportunidade. E num descartado, Restaurar devolve o contato para a fila.
```

---

## C3 · Adicionar um lead à mão

### c3-01 · Quando usar
- **Ação:** clicar em **Adicionar lead** e mostrar o painel abrindo.

```narracao id=c3-01
Use Adicionar lead quando o contato veio de prospecção, de uma indicação ou do WhatsApp. O cadastro é rápido. O sistema procura a pessoa e a empresa e só cria o que ainda não existe, então nada fica duplicado.
```

### c3-02 · O essencial
- **Ação:** preencher nome, e-mail e telefone; abrir o seletor de funil e o de responsável.

```narracao id=c3-02
Preencha nome, e-mail e telefone, e escolha o funil. O responsável é opcional. Se você deixar vazio, o lead vai para a fila livre ou segue a regra de distribuição daquele funil.
```

### c3-03 · A origem é obrigatória
- **Ação:** tentar salvar sem origem e mostrar o aviso; escolher a origem e mostrar o aviso sumir.
- **Na tela:** "Sem origem o lead não pode ser criado."

```narracao id=c3-03
A origem é obrigatória, porque é ela que diz de onde veio cada negócio. Sem origem, o lead não é criado. Se o funil ainda não tiver nenhuma fonte ligada, o painel pede para você conectar uma em Configurações das pipelines.
```

### c3-04 · Empresa, CNPJ e CPF
- **Ação:** digitar o nome da empresa sem CNPJ e mostrar a dica; digitar um CNPJ já existente e mostrar o aviso de vínculo; digitar um CPF inválido e mostrar o erro.
- **Na tela:** "Sem CNPJ a empresa fica em análise"

```narracao id=c3-04
A empresa é opcional. Se você informar uma empresa sem CNPJ, ela fica em análise até o cadastro ser completado. Se o CNPJ já existir, o sistema avisa e vincula à empresa que já está lá. E CPF ou CNPJ inválido é recusado na hora.
```

---

## C4 · Oportunidades: o quadro

### c4-01 · Onde fica
- **Ação:** clicar em **Oportunidades** no menu; mostrar o quadro carregando.

```narracao id=c4-01
Todo lead qualificado vira oportunidade e aparece nesta tela. No topo você escolhe como quer ver: em Kanban, com uma coluna para cada etapa, ou em Lista, como uma tabela.
```

### c4-02 · Escolher o funil
- **Ação:** abrir o seletor de funil; mostrar **Visão Geral (Todas)**, a lista em **Suas pipelines** e o item **Criar nova Pipeline**.

```narracao id=c4-02
O seletor do topo escolhe o funil. Visão Geral junta as oportunidades de todos eles. Em Suas pipelines você abre um funil de cada vez. E é ali também que fica o botão Criar nova Pipeline.
```

### c4-03 · O card
- **Ação:** passar o mouse num card; apontar título, valor, prioridade, tags, responsável e o clipe da proposta.
- **Na tela:** "O clipe = proposta em PDF anexada"

```narracao id=c4-03
Cada card mostra o título, o valor, a prioridade, as tags e o responsável. O clipe avisa que tem uma proposta em PDF anexada. E o card que ficou parado mais tempo do que a etapa permite aparece em destaque.
```

### c4-04 · Arrastar e fechar
- **Ação:** arrastar um card para a etapa seguinte; depois arrastar para a faixa de fechamento e mostrar **Fechar negócio**.
- **Na tela:** "Arraste o card para encerrar. Fechado sai do quadro."

```narracao id=c4-04
Para avançar uma oportunidade, arraste o card para a próxima etapa. Para encerrar, arraste até a faixa Fechar negócio e marque como ganho ou perdido. O card sai do quadro, mas continua disponível em Fechadas.
```

### c4-05 · Quando a etapa trava
- **Ação:** arrastar um card para uma etapa com trava e mostrar a janela de etapa bloqueada, com a tarefa que falta; fechar.
- **Na tela:** "Trava de etapa = requisito pendente"

```narracao id=c4-05
Às vezes o card volta sozinho, com o aviso de etapa bloqueada. Não é erro. Essa etapa exige uma tarefa concluída antes. A janela mostra o que está faltando. Conclua a tarefa e o card passa.
```

---

## C5 · A ficha da oportunidade

### c5-01 · Abrir e editar
- **Ação:** clicar num card; mostrar a ficha; clicar no campo **Valor**, digitar e confirmar.

```narracao id=c5-01
Clique no card para abrir a ficha da oportunidade. No topo ficam etapa, valor, prioridade, origem, previsão, responsável, contato, empresa e tags, e você edita cada um no próprio campo. Mantenha o Valor certo, porque é ele que o Dashboard soma.
```

### c5-03 · Registrar o que aconteceu
- **Ação:** usar os botões **Anotação**, **Ligação** e **E-mail**; escrever uma anotação e salvar.

```narracao id=c5-03
Abaixo das propriedades você registra o que aconteceu, como Anotação, Ligação ou E-mail. Tudo fica guardado no histórico da negociação, e o time acompanha por ali.
```

### c5-04 · A proposta
- **Ação:** abrir o bloco **Proposta**, anexar um PDF de exemplo e mostrar o clipe aparecendo no card; depois **Remover**.

```narracao id=c5-04
No bloco Proposta você anexa o PDF que mandou para o cliente. O arquivo fica guardado nessa negociação e acende o clipe no card. Se você clicar em Remover, sai só o PDF.
```

### c5-05 · Ganho ou perdido
- **Ação:** clicar em **Marcar como ganho**; depois, em outra oportunidade, **Marcar como perdido** e escolher o motivo.
- **Na tela:** "Perdido pede motivo"

```narracao id=c5-05
Quando o negócio fecha, marque como ganho. O sistema registra a data e soma o valor no ganho do Dashboard. Quando não fecha, marque como perdido e informe o motivo. É esse motivo que mostra onde a gente está perdendo negócio.
```

### c5-06 · Descartar não é perder
- **Tela:** quadro comparando lead descartado e oportunidade perdida.
- **Na tela:** "Descartar: nem devia negociar · Perder: negociou e não fechou"

```narracao id=c5-06
Cuidado para não misturar descartar com perder. Descartar é para o lead que nem deveria ter entrado em negociação, como um teste ou alguém fora do perfil. Perder é para a oportunidade que foi negociada e não fechou. Só a perda entra na análise comercial.
```

---

## C6 · Tarefas

### c6-01 · As três visões
- **Ação:** abrir **Tarefas** no menu; alternar **Lista**, **Calendário** e **Por status**.

```narracao id=c6-01
Tarefas é a lista do dia do time, e você pode ver de três jeitos. Lista ajuda a priorizar pelos prazos. Calendário mostra a semana. E Por status organiza tudo em colunas.
```

### c6-02 · Os recortes rápidos
- **Ação:** clicar em **Em aberto**, **Para hoje**, **Atrasadas**, **Bloqueando etapa** e **Exigidas para avançar funil**.
- **Na tela:** "Comece por Atrasadas e Para hoje"

```narracao id=c6-02
Os recortes do topo filtram com um clique: Em aberto, Para hoje, Atrasadas, Bloqueando etapa e Exigidas para avançar funil. Comece pelas atrasadas e pelas de hoje. Depois veja se alguma tarefa sua está travando o negócio de outra pessoa.
```

### c6-03 · De onde vem cada tarefa
- **Ação:** abrir o filtro de origem e mostrar **Manual**, **Requisito de etapa** e **Passo do ciclo**.

```narracao id=c6-03
Uma tarefa pode nascer de três lugares. Manual é a que alguém da equipe criou. Requisito de etapa é a que o funil exige para o negócio andar. E Passo do ciclo é a que o fluxo cria sozinho.
```

### c6-04 · Criar uma tarefa
- **Ação:** criar uma tarefa; usar os atalhos de prazo **Hoje**, **Amanhã**, **+3 dias** e **+7 dias**; escolher o registro ligado e o responsável.

```narracao id=c6-04
Ao criar uma tarefa, dê um título, escolha o responsável e defina o prazo. Os atalhos ajudam: Hoje, Amanhã, mais três dias ou mais sete dias. E vincule sempre ao lead ou à oportunidade, para a tarefa aparecer na ficha e no histórico.
```

### c6-05 · Bloqueia etapa
- **Ação:** marcar **Bloqueia etapa** numa tarefa nova e mostrar o aviso de qual etapa e funil ela trava.
- **Na tela:** "Impede entrar · Impede sair"

```narracao id=c6-05
A caixa Bloqueia etapa faz a tarefa travar o funil enquanto não for concluída. Com Impede entrar, o negócio não chega naquela etapa. Com Impede sair, ele não avança dela. Quando a tarefa é concluída, o negócio é liberado na hora.
```

---

## C7 · Pessoas, Empresas e Clientes

### c7-01 · Duas abas, um cadastro só
- **Ação:** abrir **Pessoas & Empresas**; alternar as abas **Pessoas** e **Empresas**.

```narracao id=c7-01
Pessoas e Empresas é o cadastro, dividido em duas abas. A pessoa fica ligada à empresa, com cargo e contato padrão. Esse vínculo vale para os dois lados: o que você atualiza em uma ficha aparece na outra.
```

### c7-02 · O que a ficha mostra
- **Ação:** abrir uma pessoa; percorrer dados cadastrais, vínculos, oportunidades e a aba **Histórico**.

```narracao id=c7-02
A ficha reúne os dados cadastrais, os vínculos, as oportunidades e a aba Histórico, que junta todos os funis. As tarefas não ficam aqui. Elas ficam na negociação e na tela Tarefas.
```

### c7-03 · Ciclo de vida
- **Ação:** abrir o filtro **Ciclo de vida** e passar por Lead, Em negociação, Cliente e Inativo.

```narracao id=c7-03
O ciclo de vida quase sempre anda sozinho. Quem chegou é Lead. Quem tem oportunidade aberta está Em negociação. E depois do primeiro ganho, vira Cliente. O único que você marca à mão é Inativo.
```

### c7-04 · Empresa em análise
- **Ação:** filtrar **Empresas sem CNPJ**; abrir uma empresa em análise e preencher o CNPJ.
- **Na tela:** "CNPJ preenchido = sai de análise"

```narracao id=c7-04
A empresa cadastrada sem CNPJ fica Em análise. Para limpar o cadastro, use o filtro Empresas sem CNPJ. Assim que você preenche o CNPJ, a empresa sai de análise e as tarefas de informar CNPJ são concluídas sozinhas.
```

### c7-05 · CPF e LGPD
- **Ação:** mostrar um CPF mascarado na ficha e o botão de revelar.
- **Na tela:** "Revelar fica no log de auditoria"

```narracao id=c7-05
O CPF é um dado sensível, por isso fica criptografado e aparece mascarado. Só gerente e administrador podem revelar, e cada vez que alguém revela fica registrado no log de auditoria. Nunca copie um CPF para fora do sistema.
```

### c7-06 · A tela Clientes
- **Ação:** abrir **Clientes**; mostrar as colunas Cliente, Tipo, Documento, Contato padrão, Oportunidades, Valor ganho e Cliente desde; clicar em **Adicionar cliente existente** e mostrar a opção de cliente de antes do sistema.

```narracao id=c7-06
A tela Clientes lista quem já fechou negócio, com tipo, documento, contato padrão, oportunidades, valor ganho e data. Para quem já era cliente antes do sistema, use Adicionar cliente existente. Ele entra com a marca de legado.
```

---

## C8 · Configurações das pipelines

> Módulo de gestão. Vendedor vê o funil, mas quem mexe nessas configurações é gerente ou administrador.

### c8-01 · Onde fica
- **Ação:** em Oportunidades, clicar na engrenagem **Configurações das pipelines**; mostrar as abas **Geral**, **Etapas**, **Campos personalizados** e **Tags**.

```narracao id=c8-01
Em Oportunidades, a engrenagem abre as Configurações das pipelines. São quatro abas: Geral, Etapas, Campos personalizados e Tags. O que muda aqui muda para o time inteiro, por isso só gerente ou administrador edita.
```

### c8-02 · A pipeline padrão
- **Ação:** mostrar a marca **Default** na pipeline principal e o aviso de que ela não pode ser arquivada.
- **Na tela:** "Default: é nela que o site entrega"

```narracao id=c8-02
A pipeline marcada como Default é a que recebe os leads do site. Por isso ela não pode ser arquivada nem excluída, e precisa ter sempre uma etapa do tipo lead. As outras pipelines podem ser arquivadas.
```

### c8-03 · As etapas
- **Ação:** na aba **Etapas**, clicar numa etapa; mostrar nome, cor, tipo, probabilidade e limite de estagnação.

```narracao id=c8-03
Na aba Etapas você define o nome, a cor e o tipo de cada etapa: lead, aberta, ganha ou perdida. A probabilidade entra na previsão ponderada do Dashboard. E o limite de dias é o que faz o card parado aparecer em destaque.
```

### c8-04 · Requisitos e travas
- **Ação:** na mesma janela, abrir a regra da etapa e mostrar os três efeitos.
- **Na tela:** "Só pendência · Impede entrar · Impede sair"

```narracao id=c8-04
Um requisito de etapa pode funcionar de três jeitos. Só pendência avisa, mas não trava. Impede entrar não deixa o negócio chegar na etapa. Impede sair não deixa ele avançar. Um detalhe: impedir a entrada na primeira etapa não trava nada, porque o lead já nasce nela.
```

### c8-05 · Fontes de entrada
- **Ação:** abrir **Fontes de entrada**; mostrar a fonte ligada, a chave e o exemplo de envio; clicar em **Copiar**.

```narracao id=c8-05
Em Fontes de entrada você liga os formulários e as landing pages ao funil. Enquanto o funil não tiver uma fonte ligada, ninguém consegue cadastrar lead à mão nele. É ali também que ficam a chave e o exemplo de envio para as integrações.
```

### c8-06 · Campos personalizados e tags
- **Ação:** abrir **Campos personalizados** e mostrar o inspetor de fontes; depois a aba **Tags** com o catálogo.

```narracao id=c8-06
Campos personalizados serve para guardar os dados extras que chegam das páginas externas, e o inspetor de fontes mostra quais são. Já a aba Tags tem o catálogo único da equipe, para ninguém criar duas etiquetas para a mesma coisa.
```

---

## C9 · A rotina e os erros comuns

### c9-01 · A rotina do dia
- **Na tela:** a rotina, um item por vez.

```narracao id=c9-01
A rotina do dia é simples. De manhã, limpe a fila de leads: qualifique ou descarte com motivo. Depois veja as tarefas atrasadas e as de hoje. Ao longo do dia, mantenha valor, etapa e anotações atualizados. E antes de sair, dê uma olhada nos cards parados.
```

### c9-02 · Os erros mais comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=c9-02
Cinco erros aparecem bastante. Deixar oportunidade sem valor. Confundir descartar lead com perder negócio. Criar tag para o que já é um campo. Cadastrar a empresa de novo, em vez de vincular pelo CNPJ. E marcar teste como ganho, o que suja os números do Dashboard.
```

### c9-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=c9-03
Se bater dúvida, abra a Documentação, no fim do menu. Está tudo lá em texto, com busca. E antes de mudar qualquer regra do funil, fale com quem cuida das pipelines. Boas vendas.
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
- Um arquivo por cena, com o id no nome (`c5-01.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
- Mouse devagar; pausa de meio segundo antes de cada clique, para a edição ter onde cortar.
- Para c4-05 (etapa travada), deixe uma tarefa de requisito em aberto numa etapa com "Impede entrar" antes de gravar.

### 3. Voz (ElevenLabs)
A narração sai dos blocos `narracao` deste arquivo, com o mesmo gerador de Materiais
(`docs/onboarding/gerar-audio.mjs crm`). Para conferir cenas, caracteres e duração sem gastar crédito:

```powershell
node docs/onboarding/gerar-audio.mjs crm --seco
```

Depois gere uma cena só, ouça, e então o resto. Use a mesma voz de Materiais, para a série inteira soar igual.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/cX-*.mp3` e as capturas `cX-*.mp4` do módulo; cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela") no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (clipe da proposta, caixa Bloqueia etapa).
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

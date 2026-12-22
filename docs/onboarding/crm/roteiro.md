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
Este é o CRM da Kalidash: onde fica todo o comercial, de quem chegou até quem virou cliente. Em dez vídeos curtos, você aprende o fluxo inteiro sem planilha paralela.
```

### c0-02 · As três paradas
- **Tela:** quadro animado com três caixas: Lead, Oportunidade, Cliente.
- **Na tela:** as três caixas acendendo uma a uma.

```narracao id=c0-02
O contato passa por três paradas: lead, ainda em triagem; oportunidade, já em negociação com valor e etapa; e cliente, quando fecha, mantendo todo o histórico.
```

### c0-03 · De onde vem o lead
- **Tela:** o mesmo quadro, com duas setas entrando em Lead: site e equipe.
- **Na tela:** "Inbound: fonte" · "Outbound: equipe"

```narracao id=c0-03
Todo lead nasce de dois jeitos. Inbound, quando chega por um formulário do site ou landing page. Ou outbound, quando alguém da equipe cadastra em prospecção.
```

### c0-04 · A regra de ouro
- **Tela:** a tela de Leads, com o cursor parado.
- **Na tela:** "Se não está no Kalidash, não existe."

```narracao id=c0-04
Regra de ouro: se o contato aconteceu, entra aqui. Conversa que fica só no WhatsApp não conta nos números, não dispara tarefas e some para o resto do time.
```

---

## C1 · A fila de Leads

### c1-01 · Onde fica e o que é
- **Tela:** admin, barra lateral, grupo **CRM**.
- **Ação:** clicar em **Leads**.

```narracao id=c1-01
No menu lateral, em CRM, abra Leads. Aqui fica a fila de quem ainda não virou oportunidade. Clicando em qualquer linha, você abre a ficha do contato.
```

### c1-02 · As três abas
- **Ação:** passar por **Ativos**, **Qualificados** e **Descartados**, mostrando o número de cada aba.

```narracao id=c1-02
No topo ficam três abas: Ativos, sua fila diária de triagem; Qualificados, que já viraram oportunidade; e Descartados, que não entram em negociação.
```

### c1-05 · Qualificar e descartar na linha
- **Ação:** passar o mouse no botão **Qualificar** de uma linha e no ícone de descartar ao lado; clicar em Qualificar e mostrar o aviso que aparece no topo.
- **Na tela:** "Qualificar = vira oportunidade"

```narracao id=c1-05
No fim da linha ficam as duas decisões da triagem. Qualificar leva o lead para a primeira etapa aberta do funil, já como oportunidade e com todo o histórico. O xis descarta e exige motivo.
```

---

## C2 · A ficha do lead

### c2-02 · Os campos
- **Ação:** percorrer os campos do topo: funil e etapa, contato, empresa, origem, dono, valor estimado e tags.

```narracao id=c2-02
Na ficha do lead, você edita tudo direto no campo: funil, etapa, contato, empresa, origem, dono, valor estimado e tags. No seletor de empresa, dá para criar e vincular uma nova na hora.
```

### c2-03 · Mensagem e respostas do formulário
- **Ação:** rolar a ficha de um lead vindo do site até **Mensagem** e **Respostas do formulário**.

```narracao id=c2-03
Mais abaixo ficam a Mensagem e o bloco Respostas do formulário, com tudo o que a pessoa preencheu no site. Quando o lead vira oportunidade, ela herda tudo isso.
```

### c2-04 · Anotações e histórico
- **Ação:** escrever uma anotação curta e salvar; rolar até o histórico e abrir um grupo.

```narracao id=c2-04
Use as anotações para resumir cada conversa, assim o time entende o caso sem perguntar. Logo abaixo, o histórico reúne mudanças e notas de todos os funis, agrupados por funil.
```

### c2-05 · As ações do rodapé
- **Ação:** mostrar **Qualificar**, **Descartar**, **Arquivar**; num lead já qualificado, mostrar a faixa que leva à oportunidade; num descartado, mostrar **Restaurar**.
- **Na tela:** "Arquivar tira da fila · Restaurar traz de volta"

```narracao id=c2-05
No rodapé ficam Qualificar, Descartar e Arquivar, que tira o lead da fila sem descartar. Em leads qualificados, a faixa leva direto à oportunidade; em descartados, Restaurar devolve o contato para a fila.
```

---

## C3 · Adicionar um lead à mão

### c3-01 · Quando usar
- **Ação:** clicar em **Adicionar lead** e mostrar o painel abrindo.

```narracao id=c3-01
Use Adicionar lead para prospecção, indicações ou contatos vindos do WhatsApp. É um cadastro rápido: o sistema encontra ou cria a pessoa e a empresa automaticamente, sem duplicar.
```

### c3-02 · O essencial
- **Ação:** preencher nome, e-mail e telefone; abrir o seletor de funil e o de responsável.

```narracao id=c3-02
Preencha nome, e-mail, telefone e escolha o funil. O responsável é opcional: se ficar vazio, o lead vai para a fila livre ou segue a regra de distribuição do funil.
```

### c3-03 · A origem é obrigatória
- **Ação:** tentar salvar sem origem e mostrar o aviso; escolher a origem e mostrar o aviso sumir.
- **Na tela:** "Sem origem o lead não pode ser criado."

```narracao id=c3-03
A origem é obrigatória: sem ela o lead não é criado, pois alimenta a atribuição. Se o funil não tiver fonte ligada, o painel pede para conectar uma em Configurações das pipelines.
```

### c3-04 · Empresa, CNPJ e CPF
- **Ação:** digitar o nome da empresa sem CNPJ e mostrar a dica; digitar um CNPJ já existente e mostrar o aviso de vínculo; digitar um CPF inválido e mostrar o erro.
- **Na tela:** "Sem CNPJ a empresa fica em análise"

```narracao id=c3-04
A empresa é opcional, mas sem CNPJ ela fica em análise até completar o cadastro. Se o CNPJ já existir, o sistema avisa e vincula em vez de duplicar. CPF ou CNPJ inválido é recusado na hora.
```

---

## C4 · Oportunidades: o quadro

### c4-01 · Onde fica
- **Ação:** clicar em **Oportunidades** no menu; mostrar o quadro carregando.

```narracao id=c4-01
Lead qualificado vira oportunidade e aparece aqui. No topo você alterna entre Kanban, com uma coluna por etapa, e Lista, em formato de tabela.
```

### c4-02 · Escolher o funil
- **Ação:** abrir o seletor de funil; mostrar **Visão Geral (Todas)**, a lista em **Suas pipelines** e o item **Criar nova Pipeline**.

```narracao id=c4-02
No seletor do topo você escolhe o funil. Visão Geral junta todas as oportunidades, Suas pipelines separa cada frente, e ali mesmo dá para Criar nova Pipeline.
```

### c4-03 · O card
- **Ação:** passar o mouse num card; apontar título, valor, prioridade, tags, responsável e o clipe da proposta.
- **Na tela:** "O clipe = proposta em PDF anexada"

```narracao id=c4-03
O card resume título, valor, prioridade, tags e responsável. O clipe indica proposta em PDF anexada, e cards parados além do limite da etapa ganham destaque.
```

### c4-04 · Arrastar e fechar
- **Ação:** arrastar um card para a etapa seguinte; depois arrastar para a faixa de fechamento e mostrar **Fechar negócio**.
- **Na tela:** "Arraste o card para encerrar. Fechado sai do quadro."

```narracao id=c4-04
Arraste o card para avançar de etapa. Para encerrar, arraste até a faixa Fechar negócio e marque como ganho ou perdido. O card sai do quadro, mas segue acessível em Fechadas.
```

### c4-05 · Quando a etapa trava
- **Ação:** arrastar um card para uma etapa com trava e mostrar a janela de etapa bloqueada, com a tarefa que falta; fechar.
- **Na tela:** "Trava de etapa = requisito pendente"

```narracao id=c4-05
Se o card voltar com o aviso de etapa bloqueada, não é erro: existe uma trava exigindo uma tarefa concluída antes. A janela mostra o que falta; conclua o requisito e o card passa.
```

---

## C5 · A ficha da oportunidade

### c5-01 · Abrir e editar
- **Ação:** clicar num card; mostrar a ficha; clicar no campo **Valor**, digitar e confirmar.

```narracao id=c5-01
Clique no card para abrir a ficha. Etapa, valor, prioridade, origem, previsão, responsável, contato, empresa e tags ficam no topo e editam no próprio campo. É esse Valor que o Dashboard soma.
```

### c5-03 · Registrar o que aconteceu
- **Ação:** usar os botões **Anotação**, **Ligação** e **E-mail**; escrever uma anotação e salvar.

```narracao id=c5-03
Abaixo das propriedades você registra o andamento em Anotação, Ligação ou E-mail. Tudo fica salvo no histórico da negociação para o time acompanhar.
```

### c5-04 · A proposta
- **Ação:** abrir o bloco **Proposta**, anexar um PDF de exemplo e mostrar o clipe aparecendo no card; depois **Remover**.

```narracao id=c5-04
No bloco Proposta você anexa o PDF enviado ao cliente. O arquivo fica preso à negociação e acende o clipe no card. Remover tira só o PDF.
```

### c5-05 · Ganho ou perdido
- **Ação:** clicar em **Marcar como ganho**; depois, em outra oportunidade, **Marcar como perdido** e escolher o motivo.
- **Na tela:** "Perdido pede motivo"

```narracao id=c5-05
Fechou? Marcar como ganho registra a data real e soma no valor ganho do Dashboard. Não fechou? Marcar como perdido exige o motivo, mostrando onde perdemos negócio.
```

### c5-06 · Descartar não é perder
- **Tela:** quadro comparando lead descartado e oportunidade perdida.
- **Na tela:** "Descartar: nem devia negociar · Perder: negociou e não fechou"

```narracao id=c5-06
Não misture os dois. Descartar é para lead que nem deveria negociar, como teste ou fora do perfil. Perder é oportunidade negociada que não fechou, e só ela entra na análise comercial.
```

---

## C6 · Tarefas

### c6-01 · As três visões
- **Ação:** abrir **Tarefas** no menu; alternar **Lista**, **Calendário** e **Por status**.

```narracao id=c6-01
Tarefas é a lista do dia do time. Alterne entre Lista para priorizar prazos, Calendário para ver a semana, e Por status para acompanhar em colunas.
```

### c6-02 · Os recortes rápidos
- **Ação:** clicar em **Em aberto**, **Para hoje**, **Atrasadas**, **Bloqueando etapa** e **Exigidas para avançar funil**.
- **Na tela:** "Comece por Atrasadas e Para hoje"

```narracao id=c6-02
Os recortes no topo aceleram o dia: Em aberto, Para hoje, Atrasadas, Bloqueando etapa e Exigidas para avançar funil. Comece pelas atrasadas e de hoje, e cheque se está travando alguém.
```

### c6-03 · De onde vem cada tarefa
- **Ação:** abrir o filtro de origem e mostrar **Manual**, **Requisito de etapa** e **Passo do ciclo**.

```narracao id=c6-03
As tarefas têm três origens: Manual, criada pela equipe; Requisito de etapa, exigida pelas travas do funil; e Passo do ciclo, gerada automaticamente pelo fluxo.
```

### c6-04 · Criar uma tarefa
- **Ação:** criar uma tarefa; usar os atalhos de prazo **Hoje**, **Amanhã**, **+3 dias** e **+7 dias**; escolher o registro ligado e o responsável.

```narracao id=c6-04
Ao criar, defina título, responsável e prazo pelos atalhos Hoje, Amanhã, mais três ou mais sete dias. Vincule sempre ao lead ou à oportunidade para aparecer na ficha e no histórico.
```

### c6-05 · Bloqueia etapa
- **Ação:** marcar **Bloqueia etapa** numa tarefa nova e mostrar o aviso de qual etapa e funil ela trava.
- **Na tela:** "Impede entrar · Impede sair"

```narracao id=c6-05
Marcar Bloqueia etapa trava o funil até a tarefa ser concluída: Impede entrar barra a chegada à etapa, e Impede sair trava o avanço. Conclua a tarefa e o negócio libera na hora.
```

---

## C7 · Pessoas, Empresas e Clientes

### c7-01 · Duas abas, um cadastro só
- **Ação:** abrir **Pessoas & Empresas**; alternar as abas **Pessoas** e **Empresas**.

```narracao id=c7-01
Pessoas e Empresas centraliza o cadastro em duas abas. O vínculo é de mão dupla, com cargo e contato padrão: atualizou de um lado, atualizou nos dois.
```

### c7-02 · O que a ficha mostra
- **Ação:** abrir uma pessoa; percorrer dados cadastrais, vínculos, oportunidades e a aba **Histórico**.

```narracao id=c7-02
A ficha reúne dados cadastrais, vínculos, oportunidades e a aba Histórico de todos os funis. Tarefas não moram aqui: ficam na negociação e na tela Tarefas.
```

### c7-03 · Ciclo de vida
- **Ação:** abrir o filtro **Ciclo de vida** e passar por Lead, Em negociação, Cliente e Inativo.

```narracao id=c7-03
O ciclo de vida anda quase sempre sozinho: Lead para quem chegou, Em negociação com oportunidade aberta e Cliente após o primeiro ganho. Só Inativo você marca à mão.
```

### c7-04 · Empresa em análise
- **Ação:** filtrar **Empresas sem CNPJ**; abrir uma empresa em análise e preencher o CNPJ.
- **Na tela:** "CNPJ preenchido = sai de análise"

```narracao id=c7-04
Empresa sem CNPJ fica Em análise. Use o filtro Empresas sem CNPJ para limpar o cadastro: assim que o CNPJ entra, ela sai de análise e conclui sozinha as tarefas de informar CNPJ.
```

### c7-05 · CPF e LGPD
- **Ação:** mostrar um CPF mascarado na ficha e o botão de revelar.
- **Na tela:** "Revelar fica no log de auditoria"

```narracao id=c7-05
CPF é dado sensível: fica criptografado e mascarado. Só gerente e administrador podem revelar, e cada acesso vai para o log de auditoria. Nunca copie CPF para fora do sistema.
```

### c7-06 · A tela Clientes
- **Ação:** abrir **Clientes**; mostrar as colunas Cliente, Tipo, Documento, Contato padrão, Oportunidades, Valor ganho e Cliente desde; clicar em **Adicionar cliente existente** e mostrar a opção de cliente de antes do sistema.

```narracao id=c7-06
Clientes lista quem já fechou, com tipo, documento, contato padrão, oportunidades, valor ganho e data. Quem já comprava antes do sistema entra em Adicionar cliente existente, com marca de legado.
```

---

## C8 · Configurações das pipelines

> Módulo de gestão. Vendedor vê o funil, mas quem mexe nessas configurações é gerente ou administrador.

### c8-01 · Onde fica
- **Ação:** em Oportunidades, clicar na engrenagem **Configurações das pipelines**; mostrar as abas **Geral**, **Etapas**, **Campos personalizados** e **Tags**.

```narracao id=c8-01
A engrenagem em Oportunidades abre Configurações das pipelines, com quatro abas: Geral, Etapas, Campos personalizados e Tags. Como vale para todo o time, só gerente ou administrador edita.
```

### c8-02 · A pipeline padrão
- **Ação:** mostrar a marca **Default** na pipeline principal e o aviso de que ela não pode ser arquivada.
- **Na tela:** "Default: é nela que o site entrega"

```narracao id=c8-02
A pipeline marcada como Default recebe os leads do site. Por isso não pode ser arquivada nem excluída e precisa manter sempre uma etapa do tipo lead. As demais podem ser arquivadas.
```

### c8-03 · As etapas
- **Ação:** na aba **Etapas**, clicar numa etapa; mostrar nome, cor, tipo, probabilidade e limite de estagnação.

```narracao id=c8-03
Em Etapas você configura nome, cor e tipo: lead, aberta, ganha ou perdida. A probabilidade alimenta a previsão ponderada do Dashboard, e o limite de dias destaca cards parados.
```

### c8-04 · Requisitos e travas
- **Ação:** na mesma janela, abrir a regra da etapa e mostrar os três efeitos.
- **Na tela:** "Só pendência · Impede entrar · Impede sair"

```narracao id=c8-04
Os requisitos têm três efeitos: Só pendência avisa sem travar; Impede entrar barra a chegada; e Impede sair barra o avanço. Impedir entrada na primeira etapa não trava, porque o lead já nasce nela.
```

### c8-05 · Fontes de entrada
- **Ação:** abrir **Fontes de entrada**; mostrar a fonte ligada, a chave e o exemplo de envio; clicar em **Copiar**.

```narracao id=c8-05
Em Fontes de entrada você liga formulários e landing pages ao funil. Sem fonte ligada, não dá para cadastrar lead à mão. Ali também ficam a chave e o exemplo de envio para integrações.
```

### c8-06 · Campos personalizados e tags
- **Ação:** abrir **Campos personalizados** e mostrar o inspetor de fontes; depois a aba **Tags** com o catálogo.

```narracao id=c8-06
Campos personalizados mapeia dados extras das páginas externas pelo inspetor de fontes. Já a aba Tags mantém o catálogo único da equipe, evitando etiquetas repetidas para a mesma coisa.
```

---

## C9 · A rotina e os erros comuns

### c9-01 · A rotina do dia
- **Na tela:** a rotina, um item por vez.

```narracao id=c9-01
A rotina é simples. De manhã, limpe a fila de leads, qualificando ou descartando com motivo. Olhe as tarefas atrasadas e de hoje, mantenha valor, etapa e notas em dia, e revise cards parados no fim do dia.
```

### c9-02 · Os erros mais comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=c9-02
Evite cinco erros comuns: deixar oportunidade sem valor, confundir descartar lead com perder negócio, criar tag para o que já é campo, duplicar empresa em vez de vincular pelo CNPJ e marcar teste como ganho, sujando o Dashboard.
```

### c9-03 · Fechamento
- **Tela:** admin, menu **Documentação**.

```narracao id=c9-03
Se bater dúvida, consulte a Documentação no fim do menu, com tudo em texto e busca. E antes de mudar regras do funil, fale com quem cuida das pipelines. Boas vendas.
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

# Onboarding de Conexões e Conta: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a ligar uma landing page ao CRM e a cuidar da própria conta: **Projetos
conectados**, **Configurações** (perfil, equipe, permissões, tokens, agentes, notificações) e a **Documentação** de
dentro do admin. Escrito em 21/12/2026 a partir do código de `apps/admin/src/features/projects`,
`apps/admin/src/features/settings`, `apps/admin/src/features/access`, `apps/admin/src/features/docs`,
`apps/admin/src/features/analytics/pages/analytics/Tracking.tsx` e `apps/api` (`connect_script.js`,
`connect_ingest.go`, `connect_projects.go`, `auth_google.go`, `auth_store.go`).

| | |
|---|---|
| **Para quem** | Quem conecta LPs e sites (permissão de gerenciar tokens: Admin e Gerente) e quem cuida da equipe e dos acessos (Admin) |
| **Ao final, a pessoa sabe** | entrar com a conta Google e entender o que o seu perfil abre, conectar uma landing page pelo `connect.js`, cadastrar os formulários rastreados, emitir e revogar a chave do snippet, testar a conexão e achar o lead, convidar e desativar gente da equipe, ajustar permissão por pessoa, conectar um agente por MCP, mexer em som, notificações e tema, e achar a ajuda dentro do próprio admin |
| **Formato** | 14 vídeos (M0 a M13), 16:9, 1920×1080, um assunto por vídeo, de 1 a 2 minutos e meio cada |
| **Duração total** | 62 cenas, cerca de 23 minutos de narração e uns 30 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 18.800 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-02`). O mesmo id nomeia o arquivo de captura (`m3-02.mp4`) e o de áudio
(`audio/m3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê: o `gerar-audio.mjs` pega
esses blocos daqui, então mudar a narração é mudar este arquivo.

---

## M0 · O que são conexões e conta

### m0-01 · Abertura
- **Tela:** admin, barra lateral aberta, com o cursor parado em **Projetos conectados**.
- **Na tela:** "Onboarding · Conexões e conta"

```narracao id=m0-01
Este é o onboarding de Conexões e conta do Kalidash. Aqui a gente cuida de duas coisas: ligar uma página de fora ao CRM, para os formulários dela virarem lead, e cuidar da sua conta e da equipe. Em vídeos curtos, você vai aprender a conectar uma landing page, emitir e revogar chaves, convidar gente, ajustar permissões e achar a ajuda dentro do próprio admin.
```

### m0-02 · O caminho de um lead que vem de fora
- **Tela:** quadro animado com cinco passos (fazer no OpenCut): Página de fora → connect.js → chave do snippet → API do Kalidash → Lead no funil.
- **Na tela:** os cinco passos acendendo um a um, no ritmo da voz.

```narracao id=m0-02
O caminho é sempre o mesmo. A página de fora tem uma tag do connect.js com a chave daquele projeto. Quando alguém envia o formulário, o script lê os campos e manda para a API do Kalidash. A API confere a chave e o endereço da página e cria um lead no funil que você escolheu, com a fonte do projeto. A página não muda de aparência e o envio normal dela continua funcionando.
```

### m0-03 · Onde essas telas ficam no menu
- **Tela:** admin, barra lateral, destacando **Projetos conectados** (grupo Conteúdo e conexões), **Documentação** (grupo Ajuda) e o cartão da pessoa no rodapé da barra.
- **Ação:** passar o mouse em cada um dos três.
- **Na tela:** "Projetos conectados · Documentação · seu nome = Configurações"

```narracao id=m0-03
Três lugares, três vídeos. Projetos conectados fica no grupo Conteúdo e conexões. Documentação fica no grupo Ajuda, no fim do menu. E as Configurações não têm item próprio: você chega nelas clicando no seu nome, no rodapé da barra lateral.
```

---

## M1 · Entrar e o que você enxerga

### m1-01 · Entrar com a conta Google
- **Tela:** tela de entrada em `admin.kalidash.com`, com o logo e o título "Entrar no Kalidash".
- **Ação:** clicar em **Entrar com Google** e escolher a conta.
- **Na tela:** "Sem senha do Kalidash: só a conta Google"

```narracao id=m1-01
O Kalidash não tem senha própria. Na tela de entrada você clica em Entrar com Google e escolhe a conta do e-mail que foi convidado. Repare no aviso: acesso só para a equipe. Depois que entra, a sessão dura sete dias a partir do último uso.
```

### m1-02 · Quando o acesso é negado
- **Tela:** a página "Acesso negado", vinda do servidor, com o link "Voltar ao login".
- **Na tela:** "Peça a um Admin para convidar o seu e-mail"

```narracao id=m1-02
Se a conta não estiver na equipe, ou se ela foi desativada, a resposta é esta tela: acesso negado, esta conta não faz parte da equipe do Kalidash, peça a um Admin para convidar o seu e-mail. Não é erro do sistema. Quem resolve é um Admin, na aba Equipe e acessos.
```

### m1-03 · Sem conexão com o servidor
- **Tela:** a tela "Sem conexão com o servidor", com o botão **Tentar de novo**.
- **Na tela:** "Nada aparece sem confirmar quem você é"

```narracao id=m1-03
Se o servidor não responder, aparece esta outra tela: sem conexão com o servidor. O admin não abre pela metade nem mostra dados antigos; sem confirmar quem você é, ele não mostra nada. Tente de novo pelo botão e, se insistir, avise a equipe técnica.
```

### m1-04 · Perfis e o que acontece quando falta permissão
- **Tela:** lado a lado, a barra lateral de um Admin e a de um Vendedor, com os itens que somem marcados; depois a tela "Sem permissão para projetos".
- **Na tela:** "Admin · Gerente · Vendedor"

```narracao id=m1-04
Existem três perfis. Admin vê tudo, inclusive equipe, permissões e tokens. Gerente opera o CRM, os funis, o blog, as automações e os projetos conectados. Vendedor trabalha os próprios leads e oportunidades. Quando o seu perfil não abre uma tela, ela some do menu, ou abre dizendo sem permissão, como nesta de projetos, que pede a permissão de gerenciar tokens. Não insista: peça a um Admin.
```

---

## M2 · Projetos conectados: a lista

### m2-01 · Para que serve esta tela
- **Tela:** admin, menu **Projetos conectados** recém-aberto.
- **Ação:** clicar no item do menu e esperar a lista carregar.

```narracao id=m2-01
Projeto conectado é uma landing page ou um site que a Kalidash lança e que manda os formulários para cá. Cada envio vira um lead no funil escolhido, com a fonte daquele projeto. O que padroniza isso é o snippet, não a tecnologia do site: pode ser WordPress, Next ou HTML puro.
```

### m2-02 · As três abas
- **Ação:** clicar em **Projetos**, **Integrações** e **Chaves de API**, voltando para Projetos.
- **Na tela:** "Projetos · Integrações · Chaves de API"

```narracao id=m2-02
A tela tem três abas. Projetos é a lista dos sites conectados. Integrações explica como instalar o script e traz um formulário de teste para copiar. Chaves de API é a mesma lista de tokens que fica em Configurações: o que você emitir aqui aparece lá, e o contrário também.
```

### m2-03 · O cartão de um projeto
- **Tela:** a lista com os projetos; um fechado e um aberto.
- **Ação:** clicar no cabeçalho de um projeto para abrir e fechar; apontar os dois selos da direita.
- **Na tela:** "Sem chave = não entra lead"

```narracao id=m2-03
Cada linha é um projeto, com o nome e o endereço. À direita ficam dois selos: quantas chaves ativas ele tem e quantos formulários estão cadastrados. Os dois precisam estar lá. Sem chave, nenhum envio é aceito. Sem formulário, o script não observa nada na página.
```

### m2-04 · Os números e os detalhes
- **Ação:** com o projeto aberto, passar o mouse nos quatro cartões de número e depois na lista de detalhes embaixo.
- **Na tela:** destacar "Entra em" e "Origens aceitas"

```narracao id=m2-04
Aberto, o projeto mostra quatro números: quantos envios já chegaram, quando foi o último, a fonte que fica no lead e em qual funil e coluna ele entra. Mais abaixo vêm o site, as origens aceitas, a stack, a descrição e as chaves do projeto, com um atalho para emitir ou revogar. Se a lista estiver vazia, a tela convida a conectar o primeiro projeto.
```

---

## M3 · Conectar uma landing page

### m3-01 · Conectar projeto
- **Tela:** aba Projetos.
- **Ação:** clicar em **Conectar projeto** e deixar o painel lateral aberto.

```narracao id=m3-01
Para conectar uma página nova, clique em Conectar projeto. Abre um painel do lado. Ele já avisa o que vem depois: salvar aqui é só o começo, porque ainda falta cadastrar o formulário e emitir a chave do snippet.
```

### m3-02 · Nome e endereço
- **Ação:** escrever o nome do projeto e colar a URL; mostrar o aviso embaixo do campo.
- **Na tela:** "Só envios vindos deste endereço são aceitos"

```narracao id=m3-02
Primeiro o nome do projeto, que é como ele aparece na lista e nos relatórios. Depois a URL, com agá tê tê pê esse. Preste atenção no aviso embaixo do campo: só envios vindos deste endereço são aceitos. É isso que impede que alguém copie a sua chave e mande leads de outro site.
```

### m3-03 · Funil, coluna e fonte do lead
- **Ação:** abrir o seletor **Funil dos leads**, depois **Coluna de entrada**, e escrever a **Fonte do lead**.
- **Na tela:** "Vazio: a fonte vira o nome do projeto"

```narracao id=m3-03
Agora escolha o funil dos leads e a coluna de entrada: é para onde cada envio vai cair. A lista só oferece colunas de lead; se o funil não tiver nenhuma, a tela avisa. Em Fonte do lead você escreve como essa origem aparece no lead. Deixando vazio, ela vira o nome do projeto.
```

### m3-04 · Conversões de mídia
- **Ação:** passar o mouse na dica do campo e marcar e desmarcar a caixa.
- **Na tela:** "LP da Kalidash: ligado · LP de cliente: desligado"

```narracao id=m3-04
Esta caixa decide se cada lead do projeto vira conversão no Pixel da Meta e no Google Analytics da Kalidash. Ligue só nas landing pages do próprio Kalidash. Em projeto de cliente, que tem pixel próprio, deixe desligada, senão a conversão vai parar na conta errada.
```

### m3-05 · Origens extras, stack, descrição e salvar
- **Ação:** escrever uma origem extra, preencher stack e descrição e clicar em **Conectar**; mostrar o projeto novo aberto na lista.
- **Na tela:** "Uma origem por linha"

```narracao id=m3-05
Se a mesma página também responde por outro endereço, como um domínio de pré-visualização, coloque em Outras origens aceitas, uma por linha. Stack e descrição são para a equipe se achar depois. Clique em Conectar e o projeto já abre na lista, ainda sem chave e sem formulário. É o que a gente resolve nos próximos dois vídeos.
```

---

## M4 · Formulários rastreados

### m4-01 · Adicionar formulário
- **Tela:** projeto aberto, seção **Formulários rastreados** vazia.
- **Ação:** ler o aviso de vazio e clicar em **Adicionar formulário**.

```narracao id=m4-01
Com o projeto aberto, desça até Formulários rastreados. Enquanto não houver nenhum, a tela avisa: o connect.js não observa nada neste projeto. Clique em Adicionar formulário.
```

### m4-02 · Nome e seletor
- **Ação:** escrever o nome e colar o seletor; mostrar o mesmo seletor no HTML da página ao lado.
- **Na tela:** "#form-contato"

```narracao id=m4-02
O nome é para você, e ele também entra como etiqueta no lead. O seletor é o endereço do formulário dentro da página: o identificador, como cerquilha form-contato, ou a classe dele. Vale também para formulário que só aparece depois, dentro de uma janela, porque o script fica observando a página.
```

### m4-03 · Campos: deixe no automático
- **Ação:** abrir a lista de campos e mostrar os sete campos com o texto "automático"; preencher um só.
- **Na tela:** "Nome, e-mail, telefone, empresa, cargo, interesse, mensagem"

```narracao id=m4-03
Embaixo vêm sete campos: nome, e-mail, telefone, empresa, cargo, interesse e mensagem. Deixe todos vazios na maioria das vezes: o script acha sozinho pelo nome dos campos da página, em português e em inglês. Só preencha quando a página usar nomes diferentes do normal.
```

### m4-04 · Caixa de consentimento
- **Ação:** escrever o seletor da caixa de aceite e salvar o formulário.
- **Na tela:** "Desmarcada, o script não envia"

```narracao id=m4-04
Se a página tiver uma caixa de aceite, informe o seletor dela aqui. Com isso, quando a pessoa não marcar a caixa, o connect.js simplesmente não manda nada. Salve e o formulário aparece na tabela, com o seletor, os campos mapeados e quantos envios já chegaram por ele.
```

### m4-05 · O que o script leva junto
- **Tela:** quadro com três colunas (fazer no OpenCut): Campos · Atribuição · Eventos.
- **Na tela:** "Primeiro toque e último toque"

```narracao id=m4-05
Além dos campos, cada envio leva a atribuição. O script guarda no navegador da pessoa o primeiro toque, com a primeira campanha, a página de entrada e de onde ela veio, e o último toque, com a campanha mais recente, por noventa dias. Vão junto o endereço da página, se é celular ou computador, e os identificadores de clique do Google e da Meta. E o script também dispara, se a página tiver, o evento da Meta, do Analytics e do Clarity, com o mesmo identificador do envio, para o lead não ser contado duas vezes.
```

---

## M5 · A chave do snippet, a instalação e o teste

### m5-01 · A aba Chaves de API
- **Ação:** clicar na aba **Chaves de API** e percorrer as colunas da tabela.
- **Na tela:** "Token · Escopos · Último uso · Validade · Criado"

```narracao id=m5-01
A aba Chaves de API lista os tokens da organização. Cada linha mostra o nome, o pedaço visível do token, o que ele pode fazer, quando foi usado pela última vez, a validade e quem criou. Chave de projeto ainda traz, embaixo do nome, de qual projeto é o snippet.
```

### m5-02 · Criar a chave do snippet
- **Ação:** clicar em **Criar token**, escrever o nome e trocar o tipo de chave para **Snippet de um projeto**.
- **Na tela:** "Servidor ou automação × Snippet de um projeto"

```narracao id=m5-02
Clique em Criar token e dê um nome que você reconheça depois. Em Tipo de chave, escolha Snippet de um projeto. É a chave que vai dentro do HTML: ela só cria lead daquele projeto e nunca lê nada. A outra opção, Servidor ou automação, a gente vê no vídeo nove.
```

### m5-03 · Projeto, ambiente e validade
- **Ação:** escolher o projeto, trocar o ambiente para Teste e voltar para Produção; abrir o seletor de validade.
- **Na tela:** "Chave de teste: o lead entra com a etiqueta Teste"

```narracao id=m5-03
Escolha o projeto e o ambiente. Produção é a chave de verdade. Teste serve para conferir a instalação: os leads entram marcados com a etiqueta Teste, e você apaga depois. A validade pode ser nunca expira, trinta dias, noventa, um ano ou até uma data. Para uma página que vai ficar no ar, deixe nunca expira e revogue quando precisar.
```

### m5-04 · Copie agora
- **Ação:** clicar em **Criar token** e mostrar a janela com o token e a tag pronta; clicar em **Copiar**.
- **Na tela:** "Aparece uma vez só"

```narracao id=m5-04
Criado, o token aparece numa janela, com a tag do script já montada embaixo. Copie agora: por segurança ele não é mostrado de novo. Guarde num cofre de senhas, ou cole direto na página. Se perder, não tem como recuperar: você revoga e cria outro.
```

### m5-05 · Instalar na página
- **Tela:** aba **Integrações**, seção "Como conectar uma página (connect.js)".
- **Ação:** ler os quatro passos e mostrar a tag colada antes do fim do corpo do HTML.
- **Na tela:** "Antes do fim do body"

```narracao id=m5-05
A aba Integrações tem o passo a passo e as regras. A tag vai antes do fechamento do corpo da página. O script não toca no seu HTML nem no seu CSS e não impede o envio normal do formulário. E tem limite: dez envios por minuto por visitante e sessenta por chave, para ninguém usar a sua página como torneira de spam.
```

### m5-06 · Testar de verdade
- **Ação:** copiar o **Formulário de teste** da aba Integrações, colar numa página de teste, enviar e abrir **Leads** para achar o lead.
- **Na tela:** "O campo website é a armadilha para robôs"

```narracao id=m5-06
Para testar, copie o formulário de teste que está nesta mesma aba, cole numa página com a chave de teste instalada e envie. Repare no campo chamado website: ele fica invisível para pessoas e serve de armadilha. Se vier preenchido, o envio é descartado como robô. Dando certo, o lead aparece em Leads em segundos, com as etiquetas do projeto, do formulário e a etiqueta Teste.
```

### m5-07 · Revogar e desconectar
- **Ação:** revogar uma chave de teste (janela "Revogar token") e abrir a janela **Desconectar projeto**, cancelando no fim.
- **Na tela:** "Revogar e desconectar não se desfazem"

```narracao id=m5-07
Duas ações sem volta. Revogar um token corta o acesso de quem usa aquele token na hora, e não dá para desfazer: só criar outro. Desconectar o projeto faz o script e as chaves dele pararem de aceitar envios na hora; os leads que já chegaram ficam, e as chaves continuam na lista para você revogar uma a uma. Nos dois casos, leia a janela antes de confirmar.
```

---

## M6 · Configurações: a sua conta

### m6-01 · Como chegar
- **Tela:** admin, rodapé da barra lateral.
- **Ação:** clicar no cartão com o seu nome; mostrar as oito abas de Configurações.
- **Na tela:** "Perfil · Equipe · Permissões · Tokens · MCP · Notificações · Webhooks · Auditoria"

```narracao id=m6-01
Clique no seu nome, no rodapé da barra lateral, para abrir as Configurações. São oito abas: meu perfil, equipe e acessos, permissões, tokens de API, MCP e agentes, notificações, webhooks e auditoria. O que o seu perfil não abre aparece dizendo sem permissão.
```

### m6-02 · Foto de perfil
- **Ação:** clicar no ícone da câmera, escolher uma imagem e depois mostrar o botão **Remover foto**.
- **Na tela:** "A foto vale só neste navegador"

```narracao id=m6-02
Em Meu perfil, o primeiro cartão é você. Dá para carregar uma foto pelo ícone da câmera, ou remover a que está lá. Uma ressalva importante: essa foto fica guardada só neste navegador, não no servidor. Em outro computador, o que aparece é a foto da sua conta Google.
```

### m6-03 · Conta conectada
- **Ação:** apontar o cartão **Conta Conectada**, com o logo do Google, o selo Conectada e o seu e-mail.
- **Na tela:** "Login SSO"

```narracao id=m6-03
Logo abaixo fica a conta conectada, com o logo do Google, o selo de conectada e o e-mail que você usa para entrar. É só informação: não há senha para trocar aqui, nem como ligar outra conta. Quem muda o e-mail de alguém é um Admin, convidando o novo e desativando o antigo.
```

### m6-04 · Sessão e segurança
- **Ação:** ler o cartão **Sessão & Segurança** e clicar em **Sair**.
- **Na tela:** "7 dias a partir do último uso"

```narracao id=m6-04
O último cartão é Sessão e segurança. A sessão dura sete dias a partir do último uso e termina quando você sai. Se um Admin mudar o seu perfil ou desativar o seu acesso, vale na hora, sem esperar a sessão acabar. O botão Sair está aqui e também no rodapé da barra lateral.
```

---

## M7 · Equipe e convites

### m7-01 · A tabela da equipe
- **Tela:** aba **Equipe e acessos**.
- **Ação:** percorrer as colunas: Pessoa, Perfil, Status, Último acesso.
- **Na tela:** "Ativo · Convite enviado · Desativado"

```narracao id=m7-01
A aba Equipe e acessos lista quem tem acesso. Cada linha mostra a pessoa com a foto e o e-mail, o perfil num seletor, o status e o último acesso. O status é consequência: quem nunca entrou aparece como convite enviado, quem já entrou aparece como ativo, e quem foi desativado aparece como desativado.
```

### m7-02 · Convidar uma pessoa
- **Ação:** clicar em **Convidar pessoa**, preencher nome, e-mail e perfil, e clicar em **Enviar convite**.
- **Na tela:** "Ela entra com a conta Google do mesmo e-mail"

```narracao id=m7-02
Para dar acesso a alguém, clique em Convidar pessoa e preencha nome, e-mail e perfil. O e-mail tem que ser exatamente o da conta Google dela, porque é por ele que o Kalidash vai reconhecê-la na entrada. Se o e-mail já estiver na equipe, a tela avisa e não deixa repetir.
```

### m7-03 · O convite não manda e-mail
- **Tela:** a linha nova na tabela, com o status "Convite enviado" e o último acesso em "Nunca".
- **Na tela:** "Avise a pessoa você mesmo"

```narracao id=m7-03
Um detalhe que economiza confusão: apesar do nome do botão, nada é enviado por e-mail. O convite só libera aquele endereço para entrar. Mande você mesmo o endereço do admin para a pessoa e peça que ela entre com o Google. O status vira ativo sozinho no primeiro acesso dela.
```

### m7-04 · Trocar o perfil
- **Ação:** abrir o seletor de perfil de alguém e trocar de Vendedor para Gerente; passar o mouse num seletor desligado.
- **Na tela:** "Você não muda o seu próprio perfil"

```narracao id=m7-04
Para trocar o perfil de alguém, basta usar o seletor da linha. Alguns ficam travados de propósito, e a dica do mouse diz o motivo: você não pode mudar o seu próprio perfil, o último Admin não pode deixar de ser Admin, e a conta Admin principal é definida no servidor.
```

### m7-05 · Desativar e os tokens que ficam
- **Ação:** clicar na lixeira de alguém que criou tokens; mostrar a janela "Desativar pessoa" com a lista de tokens; cancelar.
- **Na tela:** "Os tokens são da organização"

```narracao id=m7-05
Quem sai da equipe é desativado, não apagado: assim o histórico continua fazendo sentido. Se a pessoa tiver criado tokens de API, a janela lista quais e avisa o principal: os tokens são da organização e continuam valendo depois que ela sai. Revogue na aba Tokens de API o que não deve mais funcionar. Para voltar atrás, a mesma linha ganha o botão de reativar.
```

---

## M8 · Permissões por pessoa

### m8-01 · A aba Permissões
- **Tela:** aba **Permissões**, com a lista de pessoas à esquerda.
- **Ação:** clicar em duas pessoas; apontar a bolinha de quem tem ajustes.
- **Na tela:** "A bolinha = permissões diferentes do perfil"

```narracao id=m8-01
A aba Permissões é o ajuste fino. À esquerda ficam as pessoas, com o perfil embaixo do nome; a bolinha marca quem tem permissões diferentes do perfil padrão. Clicando numa delas, a direita mostra tudo o que ela pode fazer hoje, e o contador diz quantas permissões de quantas ela tem.
```

### m8-02 · Perfil base
- **Ação:** clicar nos três cartões de perfil, mostrando o número de permissões de cada um.
- **Na tela:** "Trocar o perfil descarta os ajustes"

```narracao id=m8-02
Comece pelo perfil base: Admin, Gerente ou Vendedor. Cada cartão diz em uma linha o que aquele perfil faz e quantas permissões ele tem. Um clique já define o conjunto inteiro. Atenção: escolher outro perfil descarta os ajustes individuais daquela pessoa.
```

### m8-03 · O que a pessoa pode fazer
- **Ação:** percorrer o resumo por área, com as barrinhas.

```narracao id=m8-03
Abaixo vem o resumo em português, por área: o que ela pode fazer no CRM, no conteúdo, no Analytics, na equipe. A barrinha do lado mostra o quanto daquela área está liberado. É por aqui que se confere rápido se o acesso está grande ou pequeno demais, sem ler permissão por permissão.
```

### m8-04 · Ajustar uma permissão
- **Ação:** abrir um grupo, ligar uma permissão (aparece "Extra") e desligar outra (aparece "Removida"); usar **Marcar todas**.
- **Na tela:** "Extra = a mais · Removida = a menos"

```narracao id=m8-04
Em Ajustar permissões, cada interruptor é uma permissão, agrupada por área, e dá para marcar o grupo todo de uma vez. O que foge do perfil base fica etiquetado: Extra é o que você deu a mais, Removida é o que você tirou. Assim, meses depois, ainda dá para ver o que foi mexido à mão.
```

### m8-05 · Salvar e o que não dá para mexer
- **Ação:** mostrar a barra "alterações não salvas", clicar em **Salvar permissões** e ler o aviso verde; depois abrir a própria pessoa e mostrar o cadeado.
- **Na tela:** "Vale na próxima chamada da pessoa"

```narracao id=m8-05
Enquanto houver mudança, uma barra avisa quantas alterações não estão salvas, com Descartar e Salvar permissões. Salvando, a mudança vale na próxima vez que a pessoa usar o sistema. Em alguns casos a tela fica só de leitura, e a faixa com cadeado explica: você não pode mudar o seu próprio acesso, a conta Admin principal é definida no servidor, e pessoa desativada precisa ser reativada antes.
```

---

## M9 · Tokens de API e agentes de IA

### m9-01 · Token de servidor
- **Tela:** aba **Tokens de API**.
- **Ação:** clicar em **Criar token**, deixar o tipo em **Servidor ou automação** e usar os atalhos de escopo.
- **Na tela:** "Somente leitura · Leitura e escrita do CRM · Tudo que posso"

```narracao id=m9-01
O outro tipo de token é o de servidor ou automação: serve para o Zapier, o n8n ou um script falarem com a API. Aqui você escolhe permissão por permissão, ou usa os atalhos: somente leitura, leitura e escrita do CRM, ou tudo que posso. E é literal: um token nunca tem mais permissão do que a pessoa que o criou.
```

### m9-02 · Como usar e quando revogar
- **Ação:** mostrar o exemplo de chamada na seção **Como usar**; depois revogar um token pela janela.
- **Na tela:** "403 = falta permissão · 401 = token inválido"

```narracao id=m9-02
A seção Como usar mostra o exemplo de chamada, com o token no cabeçalho de autorização. Se faltar a permissão certa, a API responde erro quatrocentos e três; se o token for inválido, expirado ou revogado, quatrocentos e um. Token que não é mais usado se revoga: a coluna Último uso ajuda a achar os esquecidos, e os revogados e expirados ficam escondidos numa lista à parte.
```

### m9-03 · MCP e agentes: o endereço
- **Tela:** aba **MCP e agentes**, cartão do endereço do servidor.
- **Ação:** copiar o endereço; depois clicar em **Copiar prompt**.
- **Na tela:** "Um prompt que configura o agente sozinho"

```narracao id=m9-03
A aba MCP e agentes liga assistentes de inteligência artificial ao CRM. O primeiro cartão traz o endereço do servidor e se ele está ligado. Você pode colar esse endereço no agente como um conector, ou clicar em Copiar prompt e colar o texto pronto no Claude, no ChatGPT ou em outro que aceite MCP: ele se configura sozinho.
```

### m9-04 · A tela de permitir acesso
- **Tela:** a tela de consentimento, com o logo do agente, o do Kalidash e a lista do que ele poderá fazer.
- **Ação:** mostrar o endereço de destino e os botões Recusar e Permitir acesso.
- **Na tela:** "Confira o endereço antes de permitir"

```narracao id=m9-04
Na primeira vez, o agente abre esta tela dentro do Kalidash. Ela mostra quem está pedindo, para qual endereço vai o acesso e o que ele vai poder fazer, sempre em seu nome e com as suas permissões. Confira o endereço: se o nome do agente não combinar com ele, a tela avisa em vermelho. Tudo o que o agente gravar fica no histórico com o nome dele e o seu.
```

### m9-05 · Agentes, chamadas e ferramentas
- **Ação:** percorrer **Agentes conectados**, **Últimas chamadas** e a busca de **Ferramentas**; revogar um agente.
- **Na tela:** "Consulta · Grava · Apaga ou desfaz · Sai do Kalidash"

```narracao id=m9-05
Mais abaixo você acompanha o que está conectado. Agentes conectados mostra cada um com o logo do provedor, quem aprovou e quando foi usado, com o botão de revogar: revogou, corta na hora. Últimas chamadas mostra as cinquenta mais recentes, com o agente, em nome de quem, qual ferramenta e se deu certo. E a lista de ferramentas diz o que cada uma faz e de que tipo ela é: consulta, grava, apaga, ou sai do Kalidash.
```

---

## M10 · Notificações, som, tema, webhooks e auditoria

### m10-01 · Sons de alerta
- **Tela:** aba **Notificações**.
- **Ação:** clicar em **Testar som** e ligar e desligar a chave.

```narracao id=m10-01
Na aba Notificações, o primeiro cartão são os sons de alerta: um sinal curto quando chegam erros, avisos ou notificações. Use o botão Testar som antes de decidir. A chave vale só para este navegador, então quem usa o admin em dois computadores precisa ligar nos dois.
```

### m10-02 · Notificações do navegador
- **Ação:** ligar a chave, aceitar a permissão do navegador e clicar em **Testar notificação**; mostrar os selos de estado.
- **Na tela:** "Permitido · Aguardando permissão · Bloqueado no navegador"

```narracao id=m10-02
O segundo cartão são as notificações do navegador, que aparecem quando o painel está em segundo plano. Ao ligar a chave, o navegador pede permissão, e o selo ao lado mostra em que pé está: permitido, aguardando permissão ou bloqueado. Se estiver bloqueado, libere nas permissões do site e tente de novo. O botão Testar notificação confirma que chegou.
```

### m10-03 · O que não se desliga
- **Ação:** apontar o terceiro cartão e depois o sino na barra lateral.
- **Na tela:** "Erros · Avisos · Notificações"

```narracao id=m10-03
O terceiro cartão lembra o que não se desliga: a caixa do sino, na barra lateral, recebe sempre as três categorias. Erros, quando falta acesso ou conexão. Avisos, quando uma regra do sistema barrou o que você tentou fazer. E notificações, o acompanhamento do negócio. O som e o aviso do navegador são só o enfeite em cima disso.
```

### m10-04 · Tema claro e escuro
- **Ação:** clicar em **Usar tema escuro** na barra lateral e depois voltar ao claro.
- **Na tela:** "Volta ao claro quando você recarrega"

```narracao id=m10-04
O tema não fica em Configurações: fica na barra lateral, logo acima do seu nome. Um clique em Usar tema escuro e a tela inteira troca. Hoje essa escolha não é guardada: ao recarregar a página, o admin volta ao tema claro. Se você grava vídeo ou tira print, grave no claro, que é o padrão.
```

### m10-05 · Webhooks e Auditoria
- **Ação:** abrir a aba **Webhooks**, mostrar as duas seções, e depois a aba **Auditoria** com a busca.
- **Na tela:** "Webhooks: peça ajuda antes de criar"

```narracao id=m10-05
Faltam duas abas. Webhooks é por onde outra ferramenta avisa o Kalidash, ou o Kalidash avisa outra ferramenta, por exemplo uma compra paga no checkout virando venda no funil. É configuração técnica: antes de criar uma, fale com quem cuida da integração, e lembre que o endereço gerado é a credencial. Auditoria é só leitura: quem fez o quê e quando, com uma busca por pessoa, ação ou alvo. É onde se confere uma mudança que ninguém assume.
```

---

## M11 · Integrações: onde se vê que estão ligadas

### m11-01 · Isso não fica em Configurações
- **Tela:** admin, menu **Analytics**, aba **Rastreamento**.
- **Ação:** abrir Analytics e clicar na aba Rastreamento.
- **Na tela:** "Analytics › Rastreamento"

```narracao id=m11-01
Uma dúvida comum: onde se ligam o Google Analytics, o Clarity, a Meta e o Google Ads? Não é em Configurações. As chaves dessas contas ficam no servidor, com quem cuida da infraestrutura, justamente para não circularem pelo painel. O que o admin mostra é se cada uma está respondendo, e isso fica em Analytics, na aba Rastreamento.
```

### m11-02 · Fontes do site
- **Ação:** percorrer a seção **Fontes do site**, com os logos e os estados.
- **Na tela:** "Conectado · Não conectado · Com erro"

```narracao id=m11-02
A primeira seção são as fontes do site, cada linha com o logo do serviço. Relatórios do Google Analytics, Microsoft Clarity e o rastreador de sessões do próprio Kalidash. Ao lado de cada um fica o estado: conectado, não conectado ou com erro, e a explicação em uma frase. Não conectado quer dizer que falta a chave daquele serviço na API, não que o serviço esteja quebrado.
```

### m11-03 · Envio de conversões e investimento
- **Ação:** percorrer **Envio de conversões**, as linhas de investimento da Meta e do Google e a lista de últimos erros, se houver.

```narracao id=m11-03
Mais abaixo vem o envio de conversões: o que o CRM avisou à Meta e ao Google Analytics nos últimos trinta dias, com o estado de cada caminho e os últimos erros, quando existem. E as duas linhas de investimento dizem se o gasto da Meta e o do Google Ads estão entrando nas contas de custo por lead e retorno. Se aparecer não conectado, aquele gasto está de fora.
```

### m11-04 · Conferir na fonte
- **Ação:** clicar nos links do rodapé da seção, que abrem o Gerenciador de Eventos, o GA4 e o Clarity.
- **Na tela:** "Divergiu? Confira na fonte"

```narracao id=m11-04
No fim da seção há atalhos para conferir na fonte: o Gerenciador de Eventos da Meta, o Google Analytics e o Clarity. Quando um número do admin não bate com o da plataforma, é por aí que se começa. As outras conexões do sistema, como a conta de envio de e-mail, o HubSpot e o armazenamento das imagens, aparecem nas telas que as usam, não aqui.
```

---

## M12 · A Documentação dentro do admin

### m12-01 · Onde fica
- **Tela:** admin, menu **Documentação**, no grupo Ajuda.
- **Ação:** abrir e mostrar o cabeçalho "Kalidash Docs" e a árvore de capítulos.

```narracao id=m12-01
O admin tem a própria documentação, no fim do menu, no grupo Ajuda. É a resposta para quase toda dúvida de tela: capítulos à esquerda, o texto no meio e, à direita, os títulos da página em que você está.
```

### m12-02 · Guia da Equipe e API & Devs
- **Ação:** alternar entre as duas abas do topo e mostrar os capítulos mudando.
- **Na tela:** "Guia da Equipe · API & Devs"

```narracao id=m12-02
No topo há duas trilhas. Guia da Equipe é a sua: como operar cada tela, em português e por área. API e Devs é para quem programa, com rotas, permissões e exemplos de código. Se um capítulo parecer técnico demais, confira se você não trocou de trilha sem querer.
```

### m12-03 · Buscar e filtrar
- **Ação:** apertar Ctrl K, buscar "connect.js", abrir um resultado e clicar em **Copiar link**; depois usar as pastilhas de área.
- **Na tela:** "Ctrl K"

```narracao id=m12-03
O jeito rápido é a busca: control K de qualquer lugar da documentação. Procure pelo nome da tela, por uma permissão ou até por connect.js. No Guia da Equipe ainda dá para filtrar por área, e cada capítulo mostra o tempo de leitura. Achou a resposta de alguém? O botão Copiar link copia o endereço daquele trecho para mandar no chat.
```

---

## M13 · Antes de sair

### m13-01 · Checklist de uma página conectada
- **Na tela:** a checklist, um item por vez.

```narracao id=m13-01
Antes de considerar uma página conectada, confira seis coisas. Projeto criado com a URL certa. Funil e coluna de entrada escolhidos. Formulário cadastrado com o seletor da página. Chave do snippet emitida para esse projeto. Tag instalada antes do fechamento do corpo. E um envio de teste que apareceu em Leads.
```

### m13-02 · Erros comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=m13-02
Agora os erros mais comuns. Instalar a tag num endereço que não está nas origens aceitas: a API recusa e nenhum lead entra. Esquecer de cadastrar o formulário, e o script ficar olhando para nada. Ligar conversões de mídia em projeto de cliente, mandando a conversão para a conta errada. Fechar a janela do token sem copiar. E achar que o convite avisa a pessoa por e-mail, quando quem avisa é você.
```

### m13-03 · Fechamento
- **Tela:** admin, menu **Documentação** aberto.

```narracao id=m13-03
Pronto. Conexão de página, conta, equipe e permissões em um lugar só. Se travar em algum passo, abra a Documentação, no fim do menu, ou chame a equipe. Boas conexões.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M2, M6, M10, M11, M12 | admin de produção, só olhando | são telas de leitura ou de preferência; nada que grave dado de cliente |
| M3, M4, M5 | admin de produção com um projeto "LP de teste (onboarding)", desconectado no fim, e uma página de teste com a chave `kld_test_` | é a única forma de mostrar o fluxo inteiro; a chave de teste marca os leads com a etiqueta **Teste**, que se apaga depois |
| M7, M8, M9 | admin local com o login ligado, ou produção com os e-mails borrados | as telas mostram e-mails reais da equipe, e um convite feito ao vivo em produção libera acesso de verdade |
| M1 | local: a tela de entrada, a de acesso negado (entrar com uma conta fora da equipe) e a de sem conexão (API desligada) | em produção não dá para forçar esses três estados |
| M0, m4-05, M13 | quadros feitos no OpenCut | não são telas |

Nunca deixe em quadro o conteúdo de um token nem de uma chave de assinatura. Nas cenas m5-04 e m9-01, borre tudo
depois do prefixo `kld_live_` ou `kld_test_` na edição, mesmo que o token já tenha sido revogado.

### 2. Captura (OBS)
- 1920×1080, 30 fps, tema claro do admin, zoom do navegador em 125%, barra de favoritos escondida, notificações do sistema desligadas.
- Um arquivo por cena, com o id no nome (`m5-02.mp4`). Grave cada cena com 2 s de sobra no começo e no fim.
- Mouse devagar; pausa de meio segundo antes de cada clique, para a edição ter onde cortar.
- Nas cenas de permissão (M1 e M8), tenha duas sessões abertas em navegadores diferentes (um Admin e um Vendedor) para gravar o antes e o depois sem esperar login.

### 3. Voz (ElevenLabs)
O `gerar-audio.mjs` é o mesmo de todas as séries e fica na raiz do onboarding; a série é o primeiro argumento. Ele lê
os blocos `narracao` deste roteiro e grava um MP3 por cena em `conexoes/audio/` (fora do git).

```powershell
node docs/onboarding/gerar-audio.mjs conexoes --seco
```

O `--seco` só lista as cenas, os caracteres e a duração estimada, sem gastar crédito. Para gerar, as variáveis
`ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID` precisam estar no `.env` da raiz (nunca no chat nem no git):

```powershell
node --env-file=.env docs/onboarding/gerar-audio.mjs conexoes --so m0-01
```

Gere primeiro uma cena só, ouça e ajuste voz e pronúncia; depois rode sem `--so` para o resto. Cenas que já têm MP3
são puladas; `--refazer` gera de novo. `--so m5` gera só o módulo 5. Modelo padrão: `eleven_multilingual_v2`
(troque com `ELEVENLABS_MODEL`). Siglas que a voz lê errado vão no mapa `PRONUNCIA` do script, não no texto daqui —
nesta série valem ao menos `CRM`, `MCP`, `API`, `CSS`, `HTML`, `URL` e `LP`.

### 4. Montagem (OpenCut)
1. Um projeto por módulo, 16:9, 1920×1080.
2. Importe `audio/mX-*.mp3` e as capturas `mX-*.mp4` do módulo. Na linha do tempo, cada áudio embaixo da captura de mesmo id, em ordem.
3. A voz manda no tempo: corte ou acelere a captura para caber no áudio, nunca o contrário. Respiro de 0,3 s entre cenas.
4. Texto sobreposto (o "Na tela" de cada cena) em fonte da marca, no terço inferior, até 6 palavras.
5. Zoom suave no ponto do clique quando o elemento for pequeno (selos do projeto, interruptores de permissão, selos de estado do Rastreamento).
6. Trilha opcional bem baixa, por volta de −24 dB, e sem trilha nos trechos de m5-07, m7-05 e m10-05 (avisos).
7. Exportar MP4 H.264 1080p, nome `onboarding-conexoes-mX.mp4`.

### 5. Revisão antes de publicar os vídeos
- [ ] Nenhum token, chave de assinatura ou endereço de webhook legível em quadro nenhum.
- [ ] Nenhum e-mail, nome ou telefone real da equipe ou de lead visível.
- [ ] Os rótulos da tela batem com o que a voz fala (se o admin mudou, regravar a cena).
- [ ] Nenhum projeto, chave ou lead de teste sobrou em produção (projeto desconectado, chave de teste revogada, leads com a etiqueta Teste apagados).
- [ ] Áudio sem cortes no começo e no fim de cada cena.
- [ ] Cada vídeo assistido inteiro por alguém que não conhece a tela.

### 6. Quando a tela mudar
Mudou um rótulo ou um fluxo: ajuste o bloco `narracao` da cena aqui, rode `gerar-audio.mjs --so <id> --refazer`,
regrave a captura do mesmo id e troque os dois no projeto do OpenCut. O resto do vídeo fica. Três cenas descrevem
comportamento que pode ser corrigido a qualquer momento — a foto de perfil que só vale no navegador (m6-02), o tema
que não é guardado (m10-04) e o convite que não manda e-mail (m7-03): quando qualquer um deles mudar, refaça a cena
e o trecho correspondente da transcrição.

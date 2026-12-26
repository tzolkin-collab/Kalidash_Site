# Onboarding de Conexões e Conta: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a ligar uma landing page ao CRM e a cuidar da própria conta: **Projetos
conectados**, **Configurações** (perfil, equipe, permissões, tokens, agentes, notificações, webhooks) e a
**Documentação** de dentro do admin. Escrito em 21/12/2026 a partir do código de `apps/admin/src/features/projects`,
`apps/admin/src/features/settings`, `apps/admin/src/features/access`, `apps/admin/src/features/docs`,
`apps/admin/src/features/analytics/pages/analytics/Tracking.tsx` e `apps/api` (`connect_script.js`,
`connect_ingest.go`, `connect_projects.go`, `auth_google.go`, `auth_store.go`).

| | |
|---|---|
| **Para quem** | Quem conecta LPs e sites (permissão de gerenciar tokens: Admin e Gerente) e quem cuida da equipe e dos acessos (Admin) |
| **Ao final, a pessoa sabe** | entrar com a conta Google e entender o que o seu perfil abre, conectar uma landing page pelo `connect.js`, cadastrar formulários rastreados, emitir e revogar a chave do snippet, testar a captura e achar o lead, convidar e desativar gente da equipe, ajustar permissões por pessoa, criar tokens e conectar agentes por MCP, configurar notificações e webhooks, e achar a ajuda dentro do próprio admin |
| **Formato** | 14 vídeos (M0 a M13), 16:9, 1920×1080, um assunto por vídeo, de 20 segundos a 1 minuto e meio cada |
| **Duração total** | 36 cenas, cerca de 9 minutos de narração e uns 12 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 7.700 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-02`). O mesmo id nomeia o arquivo de captura (`m3-02.mp4`) e o de áudio
(`audio/m3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê: o `gerar-audio.mjs` pega
esses blocos daqui, então mudar a narração é mudar este arquivo.

---

## M0 · O que são conexões e conta

### m0-01 · Abertura
- **Tela:** admin, barra lateral aberta, destacando **Projetos conectados**, **Documentação** e o seu nome no rodapé.
- **Na tela:** "Onboarding · Conexões e conta"

```narracao id=m0-01
Este é o onboarding de Conexões e conta do Kalidash. Aqui você aprende a ligar landing pages ao CRM, gerenciar equipe, permissões e chaves, e achar a Documentação no fim do menu. Suas Configurações abrem clicando no seu nome, no rodapé.
```

### m0-02 · O caminho de um lead que vem de fora
- **Tela:** quadro animado com cinco passos (fazer no OpenCut): Página de fora → connect.js → chave do snippet → API do Kalidash → Lead no funil.
- **Na tela:** os cinco passos acendendo um a um, no ritmo da voz.

```narracao id=m0-02
O caminho é sempre igual: a página carrega o connect.js com a chave do projeto. No envio do formulário, o script manda os dados à API, que valida chave e origem e cria o lead no funil escolhido, sem mudar o visual da página.
```

---

## M1 · Entrar e o que você enxerga

### m1-01 · Entrar com a conta Google
- **Tela:** tela de entrada em `admin.kalidash.com`, com o logo e o título "Entrar no Kalidash".
- **Ação:** clicar em **Entrar com Google** e escolher a conta.
- **Na tela:** "Sem senha do Kalidash: só a conta Google"

```narracao id=m1-01
O Kalidash não tem senha própria: entre com o Google usando o e-mail convidado. A sessão dura sete dias desde o último uso. Se der acesso negado, peça a um Admin para convidar ou reativar sua conta.
```

### m1-04 · Perfis e o que acontece quando falta permissão
- **Tela:** lado a lado, a barra lateral de um Admin e a de um Vendedor, com os itens que somem marcados; depois a tela "Sem permissão para projetos".
- **Na tela:** "Admin · Gerente · Vendedor"

```narracao id=m1-04
São três perfis: Admin vê tudo; Gerente opera CRM, blog, automações e projetos conectados; Vendedor trabalha os próprios leads. Telas fora do seu perfil somem do menu ou avisam sem permissão, como Projetos, que pede gerenciar tokens.
```

---

## M2 · Projetos conectados: a lista

### m2-01 · Para que serve esta tela
- **Tela:** admin, menu **Projetos conectados** recém-aberto, mostrando as três abas.
- **Ação:** clicar no item do menu e passar o mouse nas abas **Projetos**, **Integrações** e **Chaves de API**.
- **Na tela:** "Projetos · Integrações · Chaves de API"

```narracao id=m2-01
Projeto conectado é qualquer LP ou site — WordPress, Next ou HTML — que envia formulários ao CRM pelo snippet. São três abas: Projetos lista os sites, Integrações mostra a instalação e Chaves de API gerencia os tokens.
```

### m2-03 · O cartão de um projeto
- **Tela:** a lista com os projetos; um fechado e um aberto.
- **Ação:** abrir um projeto; apontar os selos da direita, os cartões de resumo e as origens aceitas.
- **Na tela:** "Sem chave = não entra lead"

```narracao id=m2-03
Cada projeto traz dois selos obrigatórios à direita: chaves ativas e formulários cadastrados. Sem chave, nenhum envio entra; sem formulário, o script não observa nada. Abrindo o cartão, você vê total de envios, funil de entrada e origens aceitas.
```

---

## M3 · Conectar uma landing page

### m3-02 · Nome e endereço
- **Tela:** aba Projetos; clicar em **Conectar projeto** para abrir o painel lateral.
- **Ação:** escrever nome, colar a URL, mostrar o aviso embaixo e preencher **Outras origens aceitas**.
- **Na tela:** "Só envios vindos deste endereço são aceitos"

```narracao id=m3-02
Clique em Conectar projeto, dê um nome e cole a URL com agá tê tê pê esse. Só envios dessa origem são aceitos. Havendo domínio extra ou preview, coloque em Outras origens aceitas, uma por linha.
```

### m3-03 · Funil, coluna e fonte do lead
- **Ação:** abrir **Funil dos leads**, escolher **Coluna de entrada** e preencher **Fonte do lead**.
- **Na tela:** "Vazio: a fonte vira o nome do projeto"

```narracao id=m3-03
Escolha o funil e a coluna de entrada — a lista só traz colunas de lead. Em Fonte do lead, defina como a origem aparece no CRM; vazio, assume o nome do projeto.
```

### m3-04 · Conversões de mídia
- **Ação:** marcar e desmarcar **Conversões de mídia** e clicar em **Conectar**.
- **Na tela:** "LP da Kalidash: ligado · LP de cliente: desligado"

```narracao id=m3-04
Conversões de mídia decide se cada lead dispara evento no Pixel da Meta e no Analytics da Kalidash. Ligue só nas LPs próprias; em projeto de cliente, deixe desligado. Clique em Conectar — depois, cadastre o formulário e emita a chave.
```

---

## M4 · Formulários rastreados

### m4-02 · Nome e seletor
- **Tela:** projeto aberto, seção **Formulários rastreados**.
- **Ação:** clicar em **Adicionar formulário**, escrever o nome e colar o seletor; mostrar o HTML ao lado.
- **Na tela:** "#form-contato"

```narracao id=m4-02
No projeto aberto, clique em Adicionar formulário. O nome vira etiqueta no lead. O seletor é o ID ou classe no HTML, como cerquilha form-contato — funciona até em formulários que abrem dentro de janelas.
```

### m4-03 · Campos: deixe no automático
- **Ação:** mostrar os sete campos em "automático", preencher o seletor da caixa de consentimento e salvar.
- **Na tela:** "Campos no automático · Caixa de aceite"

```narracao id=m4-03
Os sete campos — nome, e-mail, telefone, empresa, cargo, interesse e mensagem — funcionam no automático; só preencha se o HTML fugir do padrão. Se houver caixa de aceite, informe o seletor: desmarcada, não envia.
```

### m4-05 · O que o script leva junto
- **Tela:** quadro com três colunas (fazer no OpenCut): Campos · Atribuição · Eventos.
- **Na tela:** "Primeiro toque e último toque · 90 dias"

```narracao id=m4-05
Além dos campos, o connect.js envia primeiro e último toque por noventa dias, endereço da página, dispositivo e cliques do Google e da Meta. Também dispara os eventos da Meta, Analytics e Clarity com o mesmo identificador, sem duplicar o lead.
```

---

## M5 · A chave do snippet, a instalação e o teste

### m5-02 · Criar a chave do snippet
- **Tela:** aba **Chaves de API**.
- **Ação:** clicar em **Criar token**, escolher **Snippet de um projeto**, selecionar o projeto, ambiente e validade.
- **Na tela:** "Snippet · Produção ou Teste"

```narracao id=m5-02
Em Chaves de API, clique em Criar token e escolha Snippet de um projeto: vai no HTML, só cria lead e nunca lê nada. Defina o projeto, ambiente Produção ou Teste — que aplica a etiqueta Teste — e validade.
```

### m5-04 · Copie agora
- **Ação:** clicar em **Criar token** e mostrar a janela com o token e a tag pronta; clicar em **Copiar**.
- **Na tela:** "Aparece uma vez só"

```narracao id=m5-04
Criado, o token e a tag pronta aparecem uma única vez. Copie agora e guarde num cofre de senhas ou cole direto na página. Se perder, não há como recuperar: é preciso revogar e criar outro.
```

### m5-05 · Instalar na página
- **Tela:** aba **Integrações**, seção "Como conectar uma página (connect.js)".
- **Ação:** mostrar a tag colada antes do fim do corpo do HTML.
- **Na tela:** "Antes do fim do body"

```narracao id=m5-05
Na aba Integrações está o passo a passo: cole a tag antes do fim do body. O script não altera o visual nem o envio normal, e limita spam a dez envios por minuto por visitante e sessenta por chave.
```

### m5-06 · Testar de verdade
- **Ação:** copiar o **Formulário de teste** da aba Integrações, colar numa página com a chave de teste, enviar e abrir **Leads**.
- **Na tela:** "Campo website = armadilha para robôs"

```narracao id=m5-06
Para testar, copie o formulário de teste na aba Integrações, cole numa página com a chave de teste e envie. O campo invisível website barra robôs. Em segundos, o lead chega em Leads com as etiquetas do projeto, formulário e Teste.
```

### m5-07 · Revogar e desconectar
- **Ação:** revogar uma chave de teste e abrir **Desconectar projeto**, cancelando no fim.
- **Na tela:** "Revogar e desconectar não se desfazem"

```narracao id=m5-07
Duas ações sem volta: revogar um token corta o acesso na hora. Desconectar o projeto bloqueia novos envios imediatamente, mas preserva os leads já recebidos — depois, revogue as chaves dele uma a uma.
```

---

## M6 · Configurações: a sua conta

### m6-01 · Como chegar
- **Tela:** admin, rodapé da barra lateral.
- **Ação:** clicar no cartão com o seu nome; mostrar as oito abas de Configurações.
- **Na tela:** "Perfil · Equipe · Permissões · Tokens · MCP · Notificações · Webhooks · Auditoria"

```narracao id=m6-01
Clique no seu nome, no rodapé da barra lateral, para abrir as Configurações. São oito abas: perfil, equipe, permissões, tokens, MCP, notificações, webhooks e auditoria. O que o seu perfil não libera aparece bloqueado.
```

### m6-04 · Sessão e segurança
- **Tela:** aba **Meu perfil**, mostrando foto, **Conta Conectada** e **Sessão & Segurança**.
- **Ação:** percorrer os três cartões e apontar o botão **Sair**.
- **Na tela:** "Foto local · Google SSO · Sessão de 7 dias"

```narracao id=m6-04
Em Meu perfil, a foto vale só neste navegador; em outro, aparece a do Google. O login é Google SSO, sem senha. A sessão dura sete dias, mas troca de perfil ou desativação feita por um Admin vale na hora.
```

---

## M7 · Equipe e convites

### m7-02 · Convidar uma pessoa
- **Tela:** aba **Equipe e acessos**.
- **Ação:** clicar em **Convidar pessoa**, preencher nome, e-mail e perfil, liberar o acesso e mostrar o status "Aguardando 1º acesso" (nenhum e-mail é enviado: avise a pessoa).
- **Na tela:** "O convite não manda e-mail: avise você mesmo"

```narracao id=m7-02
Em Equipe e acessos, clique em Convidar pessoa com nome, perfil e o e-mail exato do Google. Atenção: o sistema não envia e-mail, apenas libera o acesso. Mande o link do admin; o status vira Ativo no primeiro login.
```

### m7-04 · Trocar o perfil
- **Ação:** abrir o seletor de perfil de alguém e trocar de Vendedor para Gerente; passar o mouse num seletor travado.
- **Na tela:** "Você não muda o seu próprio perfil"

```narracao id=m7-04
Troque o perfil de alguém pelo seletor da linha. Alguns vêm travados por segurança: você não altera o próprio perfil, o último Admin não pode deixar de ser Admin e a conta Admin principal é definida no servidor.
```

### m7-05 · Desativar e os tokens que ficam
- **Ação:** clicar na lixeira de alguém que criou tokens; mostrar a janela "Desativar pessoa" com a lista de tokens; cancelar.
- **Na tela:** "Os tokens são da organização"

```narracao id=m7-05
Quem sai é desativado, não apagado, preservando histórico e permitindo reativação. Atenção: tokens criados por essa pessoa pertencem à organização e seguem ativos — revogue em Tokens de API o que não deve continuar.
```

---

## M8 · Permissões por pessoa

### m8-02 · Perfil base
- **Tela:** aba **Permissões**, lista de pessoas à esquerda e cartões de perfil à direita.
- **Ação:** selecionar uma pessoa (apontar a bolinha de ajustes) e clicar nos cartões de perfil.
- **Na tela:** "Trocar o perfil descarta os ajustes"

```narracao id=m8-02
Em Permissões, escolha a pessoa à esquerda — a bolinha marca quem tem ajustes individuais. Comece pelo perfil base: Admin, Gerente ou Vendedor. Um clique define o pacote inteiro, mas atenção: trocar o perfil descarta os ajustes anteriores.
```

### m8-04 · Ajustar uma permissão
- **Ação:** abrir um grupo em **Ajustar permissões**, ligar uma permissão ("Extra") e desligar outra ("Removida").
- **Na tela:** "Extra = a mais · Removida = a menos"

```narracao id=m8-04
Abaixo, em Ajustar permissões, ligue ou desligue itens por área ou marque o grupo inteiro. O que foge do perfil base ganha etiqueta Extra ou Removida, deixando claro depois o que foi alterado à mão.
```

### m8-05 · Salvar e o que não dá para mexer
- **Ação:** clicar em **Salvar permissões**; depois abrir a própria conta e mostrar o cadeado.
- **Na tela:** "Vale na próxima chamada da pessoa"

```narracao id=m8-05
Clique em Salvar permissões e a mudança vale na próxima ação da pessoa. Quando a tela abrir só de leitura com cadeado, é proteção: não dá para editar o próprio acesso, o Admin principal ou uma pessoa desativada.
```

---

## M9 · Tokens de API e agentes de IA

### m9-01 · Token de servidor
- **Tela:** aba **Tokens de API**.
- **Ação:** clicar em **Criar token**, deixar em **Servidor ou automação**, usar os atalhos de escopo e mostrar **Último uso**.
- **Na tela:** "Nunca tem mais permissão do que quem criou"

```narracao id=m9-01
Em Tokens de API, o tipo Servidor ou automação conecta Zapier, n8n ou scripts. Escolha os escopos ou atalhos — o token nunca tem mais permissão do que quem criou. Use Último uso para revogar tokens esquecidos.
```

### m9-03 · MCP e agentes: o endereço
- **Tela:** aba **MCP e agentes**, cartão do endereço do servidor.
- **Ação:** copiar o endereço e clicar em **Copiar prompt**.
- **Na tela:** "Um prompt que configura o agente sozinho"

```narracao id=m9-03
Em MCP e agentes você liga assistentes como Claude ou ChatGPT ao CRM. Copie o endereço do servidor ou clique em Copiar prompt para configurar sozinho. No primeiro uso, confira o endereço e aprove com suas permissões.
```

### m9-05 · Agentes, chamadas e ferramentas
- **Ação:** percorrer **Agentes conectados**, **Últimas chamadas** e **Ferramentas**; mostrar o botão de revogar.
- **Na tela:** "Consulta · Grava · Apaga · Sai do Kalidash"

```narracao id=m9-05
Mais abaixo, Agentes conectados lista quem está ligado e permite revogar na hora. Últimas chamadas traz as cinquenta ações mais recentes, com agente e responsável. E Ferramentas explica o que cada uma faz: consulta, grava, apaga ou sai do Kalidash.
```

---

## M10 · Notificações, webhooks e auditoria

### m10-02 · Notificações do navegador
- **Tela:** aba **Notificações**.
- **Ação:** testar o som, ligar notificações do navegador, clicar em **Testar notificação** e apontar o sino na barra lateral.
- **Na tela:** "Som e alerta: só neste navegador"

```narracao id=m10-02
Em Notificações você liga som e avisos do navegador — ambos valem só neste navegador e têm botão de teste. O sino na barra lateral nunca desliga e concentra erros, avisos e notificações do negócio.
```

### m10-05 · Webhooks e Auditoria
- **Ação:** abrir **Webhooks**, mostrar as duas seções, e depois abrir **Auditoria** com a busca.
- **Na tela:** "Webhooks: a URL gerada é a credencial"

```narracao id=m10-05
Webhooks permitem receber eventos externos — como compra paga virando venda no funil — ou avisar outros sistemas. Alinhe com quem cuida da integração antes de criar e trate a URL como credencial. Auditoria é só leitura: mostra quem fez o quê e quando.
```

---

## M11 · Integrações: onde se vê que estão ligadas

### m11-01 · Isso não fica em Configurações
- **Tela:** admin, menu **Analytics**, aba **Rastreamento**.
- **Ação:** abrir **Analytics › Rastreamento** e percorrer fontes do site, envio de conversões e investimento.
- **Na tela:** "Analytics › Rastreamento"

```narracao id=m11-01
Google Analytics, Clarity, Meta e Google Ads ficam no servidor, não em Configurações. Para conferir se estão respondendo — fontes do site, conversões e investimento — abra Analytics, aba Rastreamento, com atalhos direto para cada plataforma.
```

---

## M12 · A Documentação dentro do admin

### m12-02 · Guia da Equipe e API & Devs
- **Tela:** admin, menu **Documentação** (grupo Ajuda).
- **Ação:** abrir a tela e alternar entre **Guia da Equipe** e **API & Devs**.
- **Na tela:** "Guia da Equipe · API & Devs"

```narracao id=m12-02
No fim do menu, em Ajuda, fica a Documentação do admin. Duas trilhas no topo: Guia da Equipe, em português por tela, e API e Devs, técnica, com rotas, permissões e exemplos de código.
```

### m12-03 · Buscar e filtrar
- **Ação:** apertar Ctrl K, buscar "connect.js", abrir um resultado e clicar em **Copiar link**; mostrar os filtros por área.
- **Na tela:** "Ctrl K"

```narracao id=m12-03
Aperte control K em qualquer página para buscar por tela, permissão ou connect.js. No Guia da Equipe dá para filtrar por área, e Copiar link envia o trecho exato no chat.
```

---

## M13 · Antes de sair

### m13-01 · Checklist de uma página conectada
- **Na tela:** a checklist, um item por vez.

```narracao id=m13-01
Antes de liberar uma página, confira seis itens: projeto com URL certa, funil e coluna de entrada, formulário cadastrado, chave do snippet emitida, tag antes do fim do body e envio de teste chegando em Leads.
```

### m13-02 · Erros comuns
- **Na tela:** os cinco erros, um por vez.

```narracao id=m13-02
Evite cinco erros comuns: instalar fora das origens aceitas, esquecer de cadastrar o formulário, ligar conversões de mídia em LP de cliente, fechar o token sem copiar e achar que o convite manda e-mail sozinho.
```

### m13-03 · Fechamento
- **Tela:** admin, menu **Documentação** aberto.

```narracao id=m13-03
Pronto: páginas conectadas, conta, equipe e permissões no lugar. Se travar em algum passo, abra a Documentação no fim do menu ou chame a equipe. Boas conexões.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M2, M6, M10, M11, M12 | admin de produção, só olhando | são telas de leitura ou de preferência; nada que grave dado de cliente |
| M3, M4, M5 | admin de produção com um projeto "LP de teste (onboarding)", desconectado no fim, e uma página de teste com a chave `kld_test_` | é a única forma de mostrar o fluxo inteiro; a chave de teste marca os leads com a etiqueta **Teste**, que se apaga depois |
| M7, M8, M9 | admin local com o login ligado, ou produção com os e-mails borrados | as telas mostram e-mails reais da equipe, e um convite feito ao vivo em produção libera acesso de verdade |
| M1 | local: a tela de entrada e a comparação de perfis (Admin e Vendedor) | em produção não dá para forçar a tela de entrada e a de sem permissão ao mesmo tempo |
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
regrave a captura do mesmo id e troque os dois no projeto do OpenCut. O resto do vídeo fica. Duas cenas descrevem
comportamento que pode ser corrigido a qualquer momento — a foto de perfil que só vale no navegador (m6-04) e o
convite que não manda e-mail (m7-02): quando qualquer um deles mudar, refaça a cena e o trecho correspondente da
transcrição.

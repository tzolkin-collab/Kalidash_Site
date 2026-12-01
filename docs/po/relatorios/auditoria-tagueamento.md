# Auditoria do tagueamento e dos sistemas ligados a ele (30/11/2026)

Branch `claude/system-audit-refactor-270013`, sobre `origin/main` (1388b54). Pedido: achar o que está duplicado ou
reimplementado de jeitos diferentes, o que é frágil e o que mostra o mesmo dado de dois jeitos, e deixar uma solução
só, a mais completa, sem perder nada. Escopo: tagueamento orgânico e pago, UTMs, Clarity, GA4, APIs da Meta e do
Google, Instagram, Materiais, newsletter e e-mail, e as telas que mostram esses dados.

- **Levantamento:** 196 achados em 8 áreas, cada um com evidência (arquivo:linha), impacto e ação. Ficam em
  [auditoria-tagueamento-achados.md](auditoria-tagueamento-achados.md), como estavam **antes** das correções.
- **Aplicado:** 9 commits, um por bloco, e um com as decisões do dono (seção 4). Todos com tipos, testes e build verdes.
- **Este documento:** o que mudou, o que cada feature resolve hoje, o que ficou para depois (e por quê) e o que o dono
  decidiu em 30/11.

## 1. Como ler a branch

| Commit | Bloco |
|---|---|
| 00f1838, 9c732b3, 51f7fa8, ff7d286 | **Base, anterior à auditoria.** Trabalho do Tráfego e do Instagram que estava só na árvore de trabalho (PR 5). Foi salvo para a auditoria partir do estado real. |
| 5f42e0a | Uma regra para UTM, nome e origem da newsletter (API) |
| f3c2871 | Leads por link numa regra só; inscrições separadas de leads (API e Tráfego) |
| 48d447c | Limitador de taxa único e bugs de entrada, HubSpot e e-mail (API) |
| 596adc1 | Cliente único da Meta, cache único e dia do Brasil (API) |
| d426fdd | Migrações num pacote só; worker que sobrevive a pane (API) |
| ce965d0 | UTM, HTTP, variação e dia do Brasil numa regra só (admin) |
| 09eeba7 | Uma regra de canal, campanha e toque em todas as telas (admin) |
| 37a195b | Miniatura, logo, ordenação, popover e carregamento de gráfico num componente só (admin) |
| d91bfb0 | Site e connect.js com a regra da API, primeiro toque inteiro e GTM fora do preview |
| Último da branch | Decisões do dono (30/11): aviso de privacidade, newsletter em lista própria, material do banner do blog, escopo do Analytics e todas as contas da Meta |

Cada commit explica no corpo o que mudou e por quê.

## 2. O que mudou, por tema

### 2.1 Uma convenção de UTM em todas as pontas

**Antes:** havia **seis** regras diferentes:

| Onde | Regra |
|---|---|
| API (`connect_ingest`) | Tratava `+` e mantinha acento. |
| Admin, links | Tirava acento. |
| Admin, investimento | Cópia da regra dos links. |
| Admin, Pago | Apagava separador: `black_friday` = `blackfriday`. |
| Site | Só baixava a caixa. |
| connect.js | Só baixava a caixa. |

Por isso "Promoção" virava `promoção` no navegador e `promocao` no CRM. A junção lead → link e lead → campanha
divergia sem dar erro.

**Agora:** uma regra só (minúsculas, sem acento, espaço ou `+` viram `_`, só `a-z 0-9 _ -`):

| Ponta | Onde está a regra |
|---|---|
| API | `text.NormalizeUTM` |
| Admin | `shared/lib/utm.ts` |
| Site | `lib/trackingCore.ts` |
| connect.js | Trecho `utm:begin … utm:end` |

As quatro são conferidas pelos **mesmos casos** (`apps/api/internal/platform/text/testdata/utm_vectors.json`):
`text_test.go`, `admin/tests/utm.test.ts` e `site/test-unit/trackingCore.test.ts`, que testa também o connect.js.

**Campanha:** grafias da mesma campanha somam numa linha (`campaignKey`: `Black-Friday` = `black_friday`), com a
grafia mais usada como nome. O gasto da segunda grafia não some mais.

### 2.2 Canal, campanha e toque: uma regra para todas as telas

**Antes:** cada tela decidia o canal e o toque do seu jeito:

| Tela | Como decidia |
|---|---|
| Analytics | Primeiro toque |
| Dashboard | Atribuição crua |
| Pago | Último toque |
| Orgânico | Fim do `utm_content` |

**Agora:** `analytics/lib/channels.ts` decide o canal, a campanha e a peça, e todas as telas usam essas funções.

- **"Sem origem"** = nenhuma pista em nenhum toque. Quem descobriu o site direto e voltou por anúncio deixou de ligar
  o aviso "coloque UTM" e conta como **Direto (descoberta)**, um canal à parte.
- **Primeiro toque completo** (d91bfb0). O site e o connect.js passam a mandar, e a API a aceitar:
  - `first_utm_content` e `first_utm_term`;
  - `first_click`, o tipo do clique de anúncio;
  - `first_referrer`, o site da primeira visita.

  Antes só iam fonte, meio e campanha. Uma busca no Google ou um anúncio com autotag na primeira visita virava
  "Direto" quando a pessoa voltava pela newsletter. O admin já lia `first_utm_content`, mas ninguém o mandava.
- **Meios da convenção numa lista só** (`OWN_MEDIUMS`), a mesma do cadastro de lugares. `community` deixa de virar
  Indicação ou Meta Ads.
- **Dashboard:**
  - "Leads por campanha" usa a regra do Analytics.
  - Os gráficos de leads ganham a dimensão **Canal**.
  - "Visita → lead" conta só os leads do site.
- **Funil:** as etapas antigas `PROPOSAL` e `NEGOTIATION` voltam a aparecer no funil e nos gráficos. Antes contavam
  como abertas no KPI e sumiam do funil.

### 2.3 Orgânico: links, peças e lugares

- **Leads por link:** a lista e o período usam o mesmo casamento lead → link, e a atribuição é exclusiva (o link mais
  recente leva o lead). Antes todo link com as mesmas 4 UTMs ganhava o mesmo lead: contagem duplicada.
- **Inscrições à parte:** newsletter e material vão para "Inscrições", não para "Leads". A taxa clique → lead fica só
  com diagnóstico e contato.
- **Cliques:** o total e o dia somam na mesma transação. Sem os números do período, os cartões ficam vazios (antes
  mostravam o total como se fosse do período).
- **Funções recuperadas** da página antiga: "Copiar link completo" e "desativar link".
- **Lugares fixos:** a lista do admin é conferida por teste contra os `presetPlaces` da API.
- **Compartilhar do blog** (d91bfb0): cada rede recebe o link com UTM e o clique dispara `share` no GA4 e
  `article_shared` no dataLayer e no Clarity (tabela na seção 2 do [tracking.md](../../tracking.md)). Antes ia a URL
  crua: quem chegava pelo WhatsApp caía em "Direto / sem origem".
- **Newsletter:** o tema do artigo (slug com `_`) é o mesmo `utm_campaign` do orgânico, e a edição vai em
  `utm_content`. O mesmo artigo deixou de virar duas campanhas.

### 2.4 Pago, Meta e Instagram (API)

- **Cliente da Graph** (`internal/platform/meta`): um só, no lugar de três GETs escritos à mão e da URL fixa da CAPI.
  O erro vem tipado e traz a ação em português: token vencido, permissão, limite de chamadas, versão aposentada,
  métrica inválida.
- **Versão da Graph:** uma só, `META_GRAPH_VERSION`. `META_ADS_GRAPH_VERSION` ainda vale, com aviso na subida.
- **Cache** (`internal/platform/ttlcache`): um só, com TTL de acerto e de erro e um voo só por chave. Antes eram
  quatro caches, sem deduplicação de leitura simultânea.
- **Dia do Brasil** (`internal/platform/period`): o "até ontem" do Instagram virava o dia corrente depois das 21h.
- **Anúncios:** falha ao ler a estrutura não esvazia mais a tela. Anúncios reprovados ou em análise aparecem como tal.
- **Subida da API:** o log lista o estado de cada integração (Meta Ads, Google Ads, CAPI, GA4 MP, GA4 Data).

### 2.5 Site e LPs conectadas (connect.js)

- **GTM:**
  - Sai do layout e passa a ser carregado pelo mesmo componente das outras tags (`Analytics.tsx`).
  - Respeita `/preview` e `/admin`: antes quem editava no admin passava pelas tags extras do GTM (remarketing,
    LinkedIn Insight ou Hotjar, as que estiverem lá).
  - Os ids só entram nos scripts inline se estiverem no formato de cada ferramenta.
  - O comentário do código, que mandava pôr o GA4 no GTM (o contrário da decisão de 26/11), foi corrigido.
- **`ga_session_id`:**
  - Vem do cookie da propriedade ou do primeiro `_ga_<ID>` válido. Sem ele, o `generate_lead` do servidor chegava ao
    GA4 como "(not set)", e com o GA4 pelo GTM nunca saía.
  - O connect.js passa a mandá-lo (`data-ga-id` opcional).
- **connect.js:**
  - **Clarity:** só marca `lead_submitted` depois das mesmas regras da API. Antes, envio de robô virava conversão.
  - **Configuração:** a última fica guardada e a página observa os formulários na hora. Se a API falhar, tenta de
    novo em 1 s, 3 s e 9 s.
  - **Envio antes da configuração:** guarda uma cópia e manda quando ela chega. Antes, **o lead se perdia sem aviso**
    com a API lenta ou fora.
- **Formulários:**
  - Sai o estado "unconfigured", que nunca acontecia.
  - O proxy lê `LEAD_UPSTREAM_URL`, só do servidor. Aceita o nome antigo `NEXT_PUBLIC_LEAD_ENDPOINT`, cujo prefixo
    sugeria que ia para o navegador.

### 2.6 E-mail, newsletter e HubSpot

- **Origem da newsletter:** `newsletter.ParseSource` lê a origem `blog-newsletter-<lugar>[-<slug>]`. Antes ela era
  relida por prefixo em 7 lugares, com regras diferentes. O admin usa o espelho `shared/lib/signup.ts`, conferido pelos
  mesmos casos.
- **Slug de guia longo:** a origem vai até 200 caracteres. Antes era cortada em 60 e o material pedido se perdia.
- **`TrackingEvent`:** grava `CompleteRegistration` na inscrição. Antes gravava "Lead" para tudo, e a saúde do rastreio
  contava inscrição como lead.
- **HubSpot:** as UTMs iam vazias quando a atribuição vinha do banco (no backfill).
- **`text.Render`:** não apaga mais `{{{RESEND_UNSUBSCRIBE_URL}}}`, e o teste da newsletter não ganha um segundo
  rodapé.
- **Modelos de e-mail:** apagar um modelo usado por uma edição ainda não enviada dá 409. Antes o rascunho ficava sem
  conteúdo, sem aviso.
- **E-mail ao contato da oportunidade:** exige remetente configurado. O remetente de teste fica só no "Enviar teste".

### 2.7 Plataforma da API

- **Limitador de taxa** (`internal/platform/ratelimit`): um só no lugar de quatro cópias. O "10 por hora" do e-mail de
  teste contava por minuto.
- **Migrações** (`internal/platform/migrate`): um pacote no lugar de cinco versões de "acrescentar coluna se faltar".
- **Workers** (`outbox.Every`): uma pane numa volta vai para o log e a próxima volta roda. Antes derrubava a API.
- **Editar lead** (PUT): preserva as chaves de sistema do `customData` (atribuição, origem, correspondência) quando a
  tela manda o objeto sem elas.
- **IDs:** todos saem do gerador único (`dbx.NewID`).

### 2.8 Admin: componentes compartilhados

| Antes | Agora |
|---|---|
| Três regras de variação; "−0%" em vermelho | `format.ts` + `Delta`: a cor segue o número mostrado |
| Fetch, espera e leitura de erro em cada tela | `shared/api/http.ts` (limite de espera, paginação) |
| Data no fuso do navegador | `shared/lib/day.ts` (America/Sao_Paulo) no Orgânico, Pago e investimento |
| 4 miniaturas de mídia (2 escondiam a imagem mexendo no DOM, 1 sem tratar falha) | `MediaThumb` (sem referrer, com fallback) |
| Logo de rede montado em cada tela | `NetworkLogo` + `ProviderLogo` em shared: marca ou foto da conta em toda lista de canais |
| Cabeçalho ordenável e comparador escritos 3 vezes | `SortHeader` + `lib/sort`: Campanhas, Criativos e Instagram, sem valor sempre no fim |
| "Fechar ao clicar fora / Esc" em 7 popovers (o seletor não fechava com Esc) | `useDismiss` |
| "Carregando gráfico…" solto no Dashboard, bloco vazio no Analytics | `ChartFallback`: guarda a altura e usa o carregamento padrão |

### 2.9 O que saiu (e onde está a versão que ficou)

- **Tabela "Links orgânicos" de Analytics > Campanhas.** Repetia o Tráfego, sem período e com outra contagem. Fica
  Tráfego › Orgânico.
- **14 widgets de exemplo com números inventados**, a galeria de demonstração e a rota `/demonstracao`.
- **Código morto:**
  - API: `buildLinkStats`/`statDays` e `creativeLeads`.
  - Admin: cópias de `ProviderLogo` e `initials`.
  - Site: `GoogleTagManager.tsx`, o estado "unconfigured" e o CSS dele.

## 3. Leitura por feature: resolve o problema?

| Feature | Hoje | Falta |
|---|---|---|
| UTMs | Uma regra em API, admin, site e LPs, com os mesmos casos de teste. | O GA4 ainda lê a URL como veio: a convenção vale na criação do link (o admin já gera os links certos). |
| Atribuição (primeiro e último toque) | Uma regra de canal e campanha. O primeiro toque vai completo desde 30/11. | Leads anteriores a 30/11 não têm peça nem pistas do primeiro toque (não dá para recuperar). Preferência de toque compartilhada entre telas (hoje: Dashboard e Analytics no primeiro, Pago no último). |
| Orgânico (links, peças, lugares) | Leads por link sem duplicar e inscrições à parte. Links completos e desativar voltaram. | A relação link → peça → lugar ainda é convenção de texto no `utm_content` (O4). O link curto não passa o código adiante: o lead é ligado ao link pelas UTMs (B16). |
| Pago (Meta) | Todas as contas de anúncio que o token alcança, com visão geral por conta. Cliente, cache e erros únicos. Um lead casa com um anúncio pelo último toque. | Cliques de campanha e de anúncio com significados diferentes (A12). |
| Instagram | Visão geral de todos os perfis. Período livre, dia do Brasil e erros com a causa. | A busca de perfis olha as páginas do token e só a conta de anúncio de `META_AD_ACCOUNT_ID`, não todas. Contagem de respostas e listas leem só a primeira página (🟡 HIPÓTESE de impacto baixo, A17). |
| GA4 | No código. Pelo servidor quando configurado, agora com a sessão. | Ninguém confere se o navegador e o servidor usam a mesma propriedade (B10). Nova tentativa que recebe "duplicate" não dispara GA4 (B24). |
| Clarity | Tags de UTM e conversão só depois da validação (site e LPs). | O site só liga o Clarity com a variável definida (B6; em produção vem do `next.config`). |
| connect.js | Não perde lead sem configuração, mesma regra de UTM e sessão do GA4. | A lógica de atribuição ainda está escrita duas vezes (site em TS, LPs em ES5): só a regra de UTM é conferida por teste (B1). |
| Newsletter | Lista própria, fora do funil de vendas. Tema da campanha igual ao do orgânico e origem lida num lugar só. | O descadastro no Resend/HubSpot não volta para o Kalidash (E10). A edição não mostra resultado (E23). Os leads criados por inscrição antes de 30/11 continuam no CRM. |
| Materiais | Um conceito só: o módulo Materiais. O banner do artigo entrega um material escolhido no editor, com link direto. Entrega por código, com limite de tentativas. | Liberar e baixar não geram evento (B21). Não aparecem como destino nos links (E22). |
| Consentimento (LGPD) | Aviso no site: continuar navegando é concordar, com link para a política. | Sem Consent Mode: as tags carregam desde a primeira página, como antes. 🟡 HIPÓTESE: o texto do aviso e o da política ainda não passaram por revisão jurídica. |

## 4. Decisões do dono (30/11) e o que foi feito

1. **Consentimento (LGPD)** (B22). *Decisão:* continuar navegando é concordar.
   - Aviso fixo no rodapé do site (`PrivacyNotice.tsx`): diz quais ferramentas medem (Google Analytics, Meta e
     Microsoft Clarity) e leva à Política de Privacidade.
   - "Entendi" esconde o aviso neste navegador. Sem armazenamento (aba anônima, dados bloqueados), ele volta a cada
     página.
   - Fica fora de `/preview` e `/admin`, pela mesma regra das tags (`lib/untracked.ts`, uma lista só).
   - As tags continuam carregando desde a primeira página.
2. **Newsletter no funil de vendas.** *Decisão:* a inscrição vai para a lista da newsletter.
   - Tabelas próprias: `NewsletterSubscriber` (uma linha por e-mail) e `NewsletterSignup` (uma por inscrição, com
     origem, campanha e material).
   - A inscrição não cria mais Lead nem passa pelo funil. Admin > Newsletter lê a lista da API.
   - Na subida, as inscrições antigas que só estavam no CRM são copiadas para a lista (uma vez por lead), sem apagar
     nem mudar o lead. Esses leads antigos podem ser arquivados no CRM quando a equipe quiser.
3. **"Material gratuito" do blog × módulo Materiais** (E21). *Decisão:* fica o módulo Materiais. Blog e Materiais
   continuam separados: é o artigo que aponta para o material, nunca o contrário.
   - **Editor do blog:** novo botão **Material do banner**, que escolhe um material do módulo. O rascunho aparece
     marcado e há aviso quando o artigo ainda não tem o bloco.
   - **Site:** quem se cadastra no banner entra na lista da newsletter e recebe um link especial que abre o material
     direto, sem a tela de código, porque os dados já foram coletados.
   - **Segurança:** a API só emite o link quando um artigo publicado oferece aquele material. Sem essa trava, qualquer
     um mandaria a origem de um material com código e o levaria sem o código.
   - O link não conta no limite de tentativas de código. Quando vem pelo endereço (`#acesso=`), sai da barra assim que
     é lido.
   - Sem material escolhido, ou com o material despublicado, o banner volta ao aviso de envio pela equipe.
4. **Quem vê Analytics.** *Decisão:* um escopo só, `analytics:read`, em `/api/analytics/*` e `/api/site-metrics`.
   Além de unificar, isso **fecha um vazamento**: `leads:read` era satisfeito por `leads:own`, então o Vendedor via
   todo o Analytics (investimento, anúncios, Instagram, inscrições). Admin e Gestor já têm `analytics:read`.
5. **Várias contas da Meta.** *Decisão:* ler todas, como o Instagram, com visão geral dos perfis nos dois.
   - **API:** lê todas as contas de anúncio que o token alcança (`me/adaccounts`). `META_AD_ACCOUNT_ID` fica opcional
     e entra sempre. Cada conta tem cache próprio e é lida em paralelo (3 por vez).
   - **Falhas:** uma conta que falha vira aviso com o nome dela, e as outras seguem. Erro só quando todas falham. O
     investimento do Analytics soma as contas da mesma forma.
   - **Moedas:** contas em moedas diferentes geram aviso, à parte dos erros de leitura.
   - **Pago:** com "Todas as contas", a **visão geral das contas** mostra cada conta com gasto, leads, CPL, vendas,
     faturamento, ROAS e CTR. A conta sem entrega aparece zerada e a que falhou mostra o erro. Clicar filtra a tela.
   - **Instagram:** a opção **Todos os perfis** abre a visão geral de cada perfil: seguidores, alcance com variação
     contra o período anterior, visualizações, contas engajadas, interações, visitas e novos seguidores.
     - A faixa de totais soma só o que soma entre perfis. Alcance e contas engajadas contariam a mesma pessoa duas
       vezes.
     - É o padrão quando há mais de um perfil e nada escolhido. Com um perfil só, abre o perfil.
6. **O que já tinha sido aplicado:** confirmado (convenção da newsletter, link copiado como Indicação, saída dos
   widgets de exemplo e da tabela de links, Dashboard no primeiro toque).

## 5. Ficou para depois

Achados conferidos e não aplicados nesta rodada: grandes demais para fazer sem a decisão da seção 4, ou de risco maior
que o ganho sem um banco para testar a integração. Códigos do levantamento entre parênteses.

**Rastreio (site e LPs)**
- Payload do diagnóstico montado à mão em duas telas, com empresa, cargo e objetivos num texto livre (B14).
- `trackLead` e `trackSignup` quase iguais, e o servidor decide por conta própria qual evento disparar (B4).
- `_fbc` montado em três lugares (B18).
- Validação de e-mail e telefone copiada em 5 lugares (B13 e ingest A17).
- CTAs de WhatsApp sem evento (B20).
- `kld_attr` sem versão (B26).
- Recaptura só quando muda o caminho (B25).
- Disparo otimista no connect.js (B12).

**Entrada de leads**
- `handlePublicLead` e `handleConnectLead` repetem o pipeline (ingest A2).
- Lead manual fora do `IngestLead` (ingest A3).
- Caminho legado `saveLead` (ingest A4 / data-model A17).
- `interest` × `interesse` (ingest A11).
- `event_id` inválido trocado em silêncio (ingest A24).
- Datas em hora local e UTC misturadas (ingest A22).

**Modelo de dados e workers**
- Eventos de domínio por três mecanismos (data-model A2; o passo seguinte é mandar as conversões pela outbox).
- Colunas duplicadas legado/novo (data-model A15).
- Política de falha do schema (data-model A11).
- Retenção das tabelas de log e fila (data-model A22).
- Módulos criados a cada chamada (data-model A24).
- Idempotência do envio do HubSpot.
- Desligamento gracioso dos workers.

**API de analytics**
- Três trocas de token do Google e clientes HTTP avulsos (A14).
- Tokens da Meta espalhados (A3).

**Admin**
- Clique → lead sem base mínima no Tráfego (o Analytics usa 5) (A3 ui).
- Janelas do CRM no Dashboard e no Analytics no fuso do navegador.
- Padrão de carregamento reescrito em cada tela (A12 ui).
- Centavos → R$ de três jeitos (A17 ui).
- Tráfego dependendo de CSS do Analytics (A11 ui).
- Medidas de oportunidade por canal (A4 analytics).

**E-mail**
- Lista de inscritos calculada no servidor e na tela (E9).
- Quatro dialetos de variável de modelo (E13; o bug de apagar `{{{…}}}` já foi corrigido).
- `/api/emails/send` sem chamador (E20).
- Separar nome e tirar acento no admin e em Materiais (E24, E25; na API já é uma função só).

## 6. Problemas que já existiam (não mexidos)

- **Site, `tsc --noEmit`:** na primeira rodada, 3 erros em `HomePage.tsx`, `SitePage.tsx` e `ProductPage.tsx`, por
  duas versões de `@types/react` instaladas juntas. Na rodada final (30/11) passa sem erro. O `next build` passa.
- **Site, ESLint:** 1 erro em `DiagnosticoClient.tsx:46` (setState dentro de efeito, na leitura de `?interesse=`).
- **Admin, oxlint:** 3 erros de regra de hooks em `blog/pages/articleCardBlock.tsx` (editor do blog). Os avisos caíram
  de 42 para 37.
- **API:** `gofmt -l` aponta quase todos os arquivos por causa do fim de linha CRLF da cópia de trabalho; o código está
  formatado.

## 7. Verificação

| App | O que rodou | Resultado |
|---|---|---|
| API | `go vet ./...`, `go test ./...` | OK |
| Admin | `tsc -b`, `node --test` (257 testes), `oxlint`, `vite build` | OK; lint com 3 erros já existentes (seção 6) |
| Site | `tsc --noEmit`, `node --test test-unit` (4 testes novos), `next build` | OK (o `tsc` voltou a passar) |
| Navegador, admin (modo demonstração) | Pago › Campanhas e Criativos | Ordenação por nome (A→Z), por número (maior primeiro) e "sem valor no fim" nos dois sentidos; caixa de marcar tudo no cabeçalho; popover de colunas fecha com Esc e clique fora; miniatura cai no ícone do formato |
| Navegador, site | Artigo e `/diagnostico` | Links de compartilhar com a UTM de cada rede; copiar link com `referral`; `share` no GA4 e `article_shared` no dataLayer; `?utm_campaign=Promoção Março` gravado como `promocao_marco`, com o `gclid` intacto |
| Navegador, site | Aviso de privacidade | Aparece na primeira visita, com o link da política; "Entendi" esconde e lembra |
| Navegador, admin (respostas da API simuladas) | Pago › Todas as contas | Visão geral com 4 contas: a sem entrega zerada, a que falhou com o erro; clicar filtra o resumo pela conta |
| Navegador, admin (respostas da API simuladas) | Instagram › Todos os perfis | Totais só do que soma, variação do alcance (+27% / −25%), perfil com números incompletos marcado, perfil que falhou com o erro; clicar abre o perfil e o seletor continua lá se a leitura falhar |
| Navegador, admin (modo demonstração) | Blog › Material do banner e Newsletter | Lista os materiais com o rascunho marcado e os avisos; a Newsletter mostra os inscritos de exemplo sem a API |

Testes de integração (MySQL) não rodaram: não há banco na máquina, e o `go test` os pula sem `TEST_DSN`. O
repositório não tem CI. Antes do merge, rodar com um MySQL de teste:
`TEST_DSN=... go test ./...` em `apps/api`.

## 8. Ao publicar

- **Site (Vercel):** trocar `NEXT_PUBLIC_LEAD_ENDPOINT` por `LEAD_UPSTREAM_URL`. O nome antigo continua funcionando até
  a troca. O bloqueio do runbook (WP3b) continua valendo.
- **API:** `META_GRAPH_VERSION` no lugar de `META_ADS_GRAPH_VERSION`. O antigo continua valendo, com aviso no log.
- **LPs conectadas:** opcional, `data-ga-id="G-…"` na tag do connect.js, para a sessão do GA4 sair do cookie certo.
- **GTM:** nada muda para as tags extras. Elas podem ouvir o novo evento `article_shared`.
- **Acessos:** quem não é Admin nem Gestor e via o Analytics por ter `leads:read` precisa ganhar **Ver Analytics**
  (`analytics:read`) em Acessos. O Vendedor deixa de ver o Analytics, que é a correção do item 4.
- **Meta:** o token (`META_ADS_ACCESS_TOKEN`, com `ads_read`) passa a ler todas as contas de anúncio atribuídas ao
  usuário do sistema. Para tirar uma conta da leitura, retire-a do usuário do sistema no Gerenciador de Negócios.
- **Banco:** a subida da API cria `NewsletterSubscriber`, `NewsletterSignup` e a coluna `Article.gateMaterial`, e copia
  as inscrições antigas para a lista. Nada é apagado.

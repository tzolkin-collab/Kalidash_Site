# Rastreamento (tracking) do Kalidash

> Fonte de verdade do rastreamento: UTMs, eventos, Meta (Pixel + API de Conversões), GA4, Clarity e conversões
> offline. Decisão de 26/11/2026: **GA4 e Meta Pixel ficam direto no código, não no GTM.**

## 1. Decisão: GA4 e Pixel direto no código, GTM só para extras

| O quê | Onde | Por quê |
|---|---|---|
| GA4 (gtag.js) | `apps/site/src/app/components/Analytics.tsx` (`NEXT_PUBLIC_GA_MEASUREMENT_ID`) | O código sabe, a cada envio, se o GA4 já saiu pelo servidor (`serverSide.ga4`) e não repete no navegador. |
| Meta Pixel | idem (`NEXT_PUBLIC_META_PIXEL_ID`) | O `event_id` de cada envio é gerado no código e precisa ser o mesmo no Pixel e na API de Conversões. |
| Microsoft Clarity | idem (`NEXT_PUBLIC_CLARITY_PROJECT_ID`) | Recebe as UTMs como tags e os eventos de conversão do código. |
| GTM | idem (`NEXT_PUBLIC_GTM_ID`) | **Só tags extras** (LinkedIn Insight, Google Ads remarketing, Hotjar etc.), lendo o dataLayer (`lead_form_submitted`, `newsletter_signup`, `material_signup`, `article_shared`). |

**Regra:** nunca crie tag de GA4 (Configuração ou Evento) nem de Meta Pixel dentro do GTM. Com o código já carregando
os dois, cada visita e cada conversão contariam em dobro, e a deduplicação por `event_id` não vale para a tag do GTM.

Todas as tags, GTM inclusive, saem do mesmo componente (`Analytics.tsx`), que é dono da lista de rotas fora do rastreio
(`/preview`, a pré-visualização embutida no admin, e `/admin`): quem edita no admin não entra em audiência de
remarketing nem é gravado. Os ids só entram nos scripts se estiverem no formato da ferramenta (`G-…`, `GTM-…`, números
do Pixel, id do Clarity).

**Quem é medido** (`apps/site/src/lib/trackingScope.ts`):

- **`*.vercel.app` fica fora de tudo.** Produção também responde em `kalidash-site-one.vercel.app`, e essas visitas
  (quase sempre a equipe, vinda do painel da Vercel) apareciam no GA4 como `vercel.com / referral` e no Clarity. O
  endereço continua no ar, porque a pré-visualização do admin e a revalidação usam ele; só não é medido.
- **Tráfego da equipe.** Abra o site uma vez com `?interno=1` em cada navegador da equipe (ex.:
  `https://www.kalidash.com/?interno=1`); `?interno=0` desmarca. O navegador fica marcado por um ano (cookie
  `kld_internal`). Marcado, só o GA4 carrega, com `traffic_type=internal`; Pixel, Clarity, GTM e as sessões do nosso
  banco não rodam. Para o GA4 tirar essas visitas dos relatórios, ative o filtro em **Administrador → Filtros de dados →
  Tráfego interno** (ele nasce em "Teste": troque para "Ativo"). O filtro só vale dali para frente.

## 2. Convenção de UTMs

Todos os links de campanha seguem esta convenção. A API grava as UTMs já normalizadas (minúsculas, sem acento,
espaço ou `+` → `_`, só `a-z 0-9 _ -`; a mesma regra no site, no `connect.js` e no admin, conferida pelos mesmos casos
em `apps/api/internal/platform/text/testdata/utm_vectors.json`), mas
**o GA4 lê a URL como ela veio**: `Instagram` e `instagram` viram duas origens no GA4. Por isso a convenção vale na
criação do link, não só na gravação.

- Tudo em **minúsculas**, sem acento, sem espaço (use `_`) e sem caracteres especiais além de `_` e `-`.
- Os cinco parâmetros: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`.
- Ids de clique (`gclid`, `fbclid`, `gbraid`, `wbraid`) são colocados pelas plataformas: **não edite**.

| Canal | `utm_source` | `utm_medium` | `utm_campaign` | `utm_content` |
|---|---|---|---|---|
| Meta Ads (Instagram/Facebook) | `meta` | `paid_social` | `{{campaign.name}}` | `{{ad.id}}` (e `utm_term={{adset.id}}`) |
| Google Ads | `google` | `cpc` | `<tema>_<aaaamm>` | `<grupo>` |
| LinkedIn Ads | `linkedin` | `paid_social` | `<tema>_<aaaamm>` | `<anuncio>` |
| Orgânico Instagram (bio, stories, "comente aqui") | `instagram` | `social` | `<tema>` | `bio` \| `stories` \| `comentario` \| `dm` |
| Orgânico LinkedIn | `linkedin` | `social` | `<tema>` | `post` \| `comentario` \| `perfil` |
| WhatsApp (lista, grupo, 1:1, status) | `whatsapp` | `messaging` | `<tema>` | `lista` \| `grupo` \| `direto` \| `status` |
| YouTube (descrição) | `youtube` | `social` | `<tema>` | `descricao` |
| TikTok (bio) | `tiktok` | `social` | `<tema>` | `bio` |
| Assinatura de e-mail | `email` | `email` | `<tema>` | `assinatura` |
| Newsletter | `newsletter` | `email` | `<tema do artigo>` (slug com `_`, o mesmo do orgânico) | `edicao_<N>` na edição mensal; vazio na edição feita de um artigo |
| Compartilhar do blog (botões do artigo) | `whatsapp` \| `linkedin` \| `x` | `messaging` (WhatsApp) \| `social` | `<tema do artigo>` | `compartilhar` |
| Copiar link do artigo | `compartilhamento` | `referral` | `<tema do artigo>` | `copiar_link` |

Os botões de compartilhar montam esses links sozinhos (`apps/site/src/lib/trackingCore.ts`, `shareUrl`) e disparam
`share` no GA4 (`method`, `item_id` = slug), `article_shared` no dataLayer e no Clarity. Quem chega pelo link conta
como "WhatsApp", "Orgânico · LinkedIn/X" ou "Indicação", não como "Direto / sem origem" (o WhatsApp quase nunca manda
referrer). O canonical do artigo continua sem UTM.

**Meta Ads: cole no anúncio** (Gerenciador de Anúncios > anúncio > Rastreamento > Parâmetros de URL):

`utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.id}}&utm_term={{adset.id}}`

O nome da campanha liga o lead ao investimento; o ID do anúncio liga o lead ao criativo em Tráfego > Pago. Anúncios
antigos com `utm_source={{site_source_name}}` (`fb`, `ig`, `an`, `msg`) também contam como Meta Ads.

**Orgânico: não monte à mão.** Use o admin, **Links de divulgação** (seção 2.1): ele gera os links de todos os canais
orgânicos acima já na convenção. Para separar duas peças do mesmo tema, o campo "Peça" vira o fim do `utm_content`
(ex.: `stories_reels_01`).

Exemplo (link do "comente aqui" no Instagram que leva ao material):
`https://kalidash.com.br/blog/guia-ia?utm_source=instagram&utm_medium=social&utm_campaign=material_ia&utm_content=comentario`

### 2.1 Links de divulgação (tagueamento orgânico)

Admin > **Links de divulgação** (`apps/admin/src/features/traffic/pages/traffic/Organic.tsx`, quem edita o blog). Escolha o conteúdo em
"Para onde o link leva": o **site Kalidash** é o padrão (página fixa, artigo ou material publicado) e, abaixo, os
**projetos conectados** (seção 6). Confira o tema (`utm_campaign`, vem do slug ou do nome do projeto) e copie, por canal:

- **Link curto** `kalidash.com.br/l/<código>`: para bio, stories e WhatsApp. O site (`apps/site/src/app/l/[code]/route.ts`)
  pergunta à API (`GET /api/public/links/<código>`) e redireciona (302) para a página com as UTMs; o tracking do site
  guarda a atribuição normalmente e o referrer original (Instagram, LinkedIn) segue junto. Código desconhecido ou
  arquivado leva para a home. Robôs de prévia (WhatsApp, LinkedIn, Instagram) seguem o link mas não contam clique.
- **Link completo** com as UTMs: o mesmo destino, para onde o endereço não aparece (botão, e-mail).

Os links ficam na tabela `CampaignLink` (`apps/api/campaign_links.go`): o mesmo destino com as mesmas UTMs reaproveita
o mesmo código. A aba "Links criados" mostra cliques e leads (leads cuja última campanha bate com a do link). O destino é
um caminho do próprio site ou o endereço completo de um projeto conectado: a API (`normalizeDestination`) só aceita
endereço externo cuja origem o projeto aceitaria para lead (`Project.originAllowed`: a origem do URL e as origens extras,
com curinga de subdomínio), e o `/l/` só redireciona para `http(s)`. Outro domínio é recusado (o link curto não vira
redirecionamento aberto). Página do site já é rastreada pelo próprio site; o link com UTM é o que falta para quem vai
direto à LP de um projeto. O lead da LP conta no link pelo mesmo caminho (o `connect.js` grava as UTMs do último toque
em `customData.attribution`, como o site). Projeto sem funil aparece na lista com aviso: o clique conta, o lead é
recusado.

## 3. Atribuição (o que é guardado e quando)

Site (`apps/site/src/lib/tracking.ts`) e LPs (`apps/api/connect_script.js`) usam a mesma lógica, guardada no
`localStorage` do domínio (`kld_attr`) na primeira página vista, antes de qualquer navegação:

- **Último toque**: `utm_*` e ids de clique. Troca inteiro quando chega uma nova campanha; expira em 90 dias. Uma
  visita que chega de outro site sem UTM (busca, indicação) também troca o último toque, que passa a ser esse site
  (vai como `referrer` no envio), como o "último clique não direto" do GA4. Visita direta mantém o que estava. Só a
  primeira página de cada carregamento conta como chegada, porque o `document.referrer` não muda na navegação interna
  do Next. Regra em `trackingCore.nextLastTouch`, a mesma no `connect.js`, conferida pelos mesmos casos. Até 05/12 a
  campanha antiga valia por 90 dias, e uma conversão vinda da busca contava para o anúncio de semanas antes.
- **Primeiro toque**: `first_utm_source/medium/campaign/content/term`, `first_click` (o tipo do clique de anúncio da
  primeira visita: `gclid`, `gbraid`, `wbraid` ou `fbclid`), `first_referrer` (o site de onde veio a primeira visita),
  `landing_page`, `first_seen_at`. Gravado uma vez, nunca muda. Até 30/11 só iam fonte, meio e campanha: a peça do
  orgânico (`utm_content`) e a descoberta por anúncio sem UTM ou por busca se perdiam quando a pessoa voltava depois
  por outra campanha.
- **Referrer externo** da sessão (`sessionStorage`, `kld_referrer`).
- No envio também vão `page_url`, `device`, `_fbp`, `_fbc` (cookie do Pixel ou montado do `fbclid` guardado),
  `ga_client_id` e `ga_session_id`. O `ga_session_id` vem do cookie `_ga_<ID>` da propriedade quando o id é conhecido
  (`NEXT_PUBLIC_GA_MEASUREMENT_ID` no site, `data-ga-id` no `connect.js`); sem ele, do primeiro `_ga_<ID>` válido. Sem
  sessão, o `generate_lead` do servidor chega ao GA4 como "(not set)".

A API guarda só as chaves conhecidas (`attributionKeys`, `apps/api/connect_ingest.go`) em `Lead.customData.attribution`,
e o IP, o navegador e o `event_id` do envio em `Lead.customData.match` (usados nas conversões offline).

## 4. Eventos

Cada envio de formulário tem um `event_id` (UUID gerado no navegador, repetido nas novas tentativas). A tabela
`TrackingEvent` garante **1 lead e 1 conversão por `event_id`** (clique duplo, nova tentativa, reenvio).

| Momento | Meta (Pixel + CAPI, mesmo `event_id`) | GA4 (uma camada só) | dataLayer | Clarity |
|---|---|---|---|---|
| Diagnóstico / contato no site | `Lead` | `generate_lead` | `lead_form_submitted` | `lead_submitted` |
| Formulário de LP (`connect.js`) | `Lead` | `generate_lead` | `lead_form_submitted` | `lead_submitted` |
| Newsletter do blog | `CompleteRegistration` (`content_category: newsletter`) | `sign_up` (`method: newsletter`) | `newsletter_signup` | `newsletter_signup` |
| Material gratuito (banner do artigo) | `CompleteRegistration` (`content_category: material`) | `sign_up` (`method: material`) | `material_signup` | `material_signup` |
| Formulário da página do material (`/materiais/<slug>`, fonte `site-material-<slug>`) | `CompleteRegistration` (`content_category: material`) | `sign_up` (`method: material`) | `material_signup` | `material_signup` |
| Clique no WhatsApp (botão flutuante, Home, menu) | `Contact` (só navegador, sem `event_id`; `content_category` = lugar do botão) | `contact` (`method: whatsapp`, `placement`) | `whatsapp_click` | `whatsapp_click` |
| Lead qualificado no CRM (offline) | `QualifiedLead` (`system_generated`, valor estimado) | `qualify_lead` | — | — |
| Oportunidade em etapa Ganha (offline) | `Purchase` (`system_generated`, valor, BRL) | `close_convert_lead` | — | — |

**PageView do Pixel na navegação do site:** o `fbq('init')` já conta a primeira página; cada troca de rota do Next
(caminho **ou** query, ex.: `/blog?categoria=x`) dispara um `PageView` a mais. Antes da auditoria de 05/12 só a troca
de caminho contava. O GA4 conta sozinho (`page_view` com histórico do navegador).

**Sessões do nosso banco (`/api/track`):** o tracker manda só o caminho e, da query, apenas `utm_*`, `gclid`,
`gbraid`, `wbraid` e `fbclid` (`originSearch` em `sessionCore.ts`). E-mail, token ou qualquer outro parâmetro da URL
não sai do navegador; a API, de todo modo, grava só as UTMs e um "1" para o clique.

- **GA4, uma camada só**: com `GA4_MEASUREMENT_ID` + `GA4_API_SECRET` na API, o evento sai do servidor (Measurement
  Protocol, com o `client_id` do navegador) e a resposta avisa o navegador para não repetir. Sem eles, sai do gtag.
- **Robô (honeypot)**: com o campo escondido `website` preenchido, a API responde `{"ok":true,"ignored":true}` sem
  gravar, e o site não dispara Pixel, GA4, dataLayer, Clarity nem o `lead` da sessão. O site só conta conversão
  quando a resposta traz o `eventId` gravado (antes o robô virava `Lead` só do navegador, sem par na CAPI).
- **`Lead` é só diagnóstico/contato**: inscrição não é Lead, para as campanhas que otimizam por Lead não se misturarem.
  Desde 30/11 a inscrição também não vira Lead no CRM: vai para a lista da newsletter (Admin > Newsletter), com a
  origem, as UTMs e o material pedido. O material do banner é escolhido no editor do artigo (**Material do banner**) e
  quem se cadastra recebe um link que abre o material direto.
- **Consentimento (LGPD)**: continuar navegando é concordar (decisão de 30/11). O aviso do site
  (`apps/site/src/app/components/PrivacyNotice.tsx`) informa e leva à política; as tags carregam desde a primeira
  página, fora de `/preview` e `/admin`.
  Para campanhas de material, crie na Meta uma **conversão personalizada**: evento `CompleteRegistration` com o filtro
  `content_category` = `material`.
- **Conversões offline** (`apps/api/offline_conversions.go`): só leads INBOUND e fora do modo de teste, uma vez por lead
  e por etapa (`qualified-<lead>`, `won-<oportunidade>`). Lead de projeto conectado só entra se o projeto tiver
  "Conversões de mídia" ligado. Oportunidade sem valor vai como `Purchase` com `value` 0 (a Meta recusa sem valor).
  `OFFLINE_CONVERSIONS=0` desliga.

## 5. Correspondência (nota de qualidade da Meta)

Todo evento da API de Conversões leva: `em` e `external_id` (hash do e-mail), `ph`, `fn`, `ln`, `country` (com hash),
`client_ip_address`, `client_user_agent`, `fbp` e `fbc`. O proxy do site (`apps/site/src/app/api/leads/route.ts`) repassa
o IP (`X-Forwarded-For`) e o navegador (`X-Client-User-Agent`) do visitante para a API.

Para subir a nota: pedir cidade/estado/CEP nos formulários (`ct`, `st`, `zp`) e conferir a nota no Gerenciador de Eventos
(Meta > Gerenciador de Eventos > conjunto de dados > Visão geral > evento > Qualidade da correspondência).

## 6. LPs conectadas (`connect.js`)

```html
<script src="https://API/connect.js" data-key="kld_live_..." data-ga-id="G-XXXX" defer></script>
```

- `data-ga-id` é opcional: diz qual propriedade do GA4 a LP usa, para o `ga_session_id` sair do cookie certo.
- **Configuração** (`/api/connect/config`, os formulários observados): a última que chegou fica guardada no
  `localStorage` da LP (`kld_cfg_<fim da chave>`), e a página observa os formulários sem esperar a API. Se a API falhar,
  tenta de novo em 1 s, 3 s e 9 s; chave recusada (401/403) apaga a guardada. Envio feito antes de qualquer
  configuração chegar guarda uma cópia do formulário (até 5) e é mandado quando ela chega, se a página ainda estiver
  aberta (o comum em LP com envio por AJAX). Antes o lead se perdia sem aviso.

- **Conversões de mídia (opt-in por projeto)**: em Projetos > Editar projeto, "Conversões de mídia". Ligado, cada lead
  do projeto vira `Lead` (e depois `QualifiedLead`/`Purchase`) no Pixel e no GA4 **do Kalidash** pelo servidor. Padrão
  desligado: LP de cliente com pixel próprio não pode cair nas campanhas do Kalidash. Desligado, a API não manda nada e
  responde `serverSide` vazio (o `connect.js` ainda dispara o Pixel/gtag que a própria página carregar).
- **Um evento por lead**: o mesmo formulário reenviado com os mesmos dados em até 10 minutos (clique duplo, nova
  tentativa) reaproveita o `event_id`; a API responde `duplicate` e não grava o 2º lead nem a 2ª conversão, e o Pixel
  não dispara de novo. Envio que a API recusaria (honeypot preenchido, sem nome, sem contato válido) não dispara Pixel,
  GA4 nem o `lead_submitted` do Clarity (antes o Clarity marcava antes da validação, e robô virava conversão).
- A LP **não deve disparar o próprio `Lead`** no envio do formulário: o `connect.js` já dispara o Pixel com o
  `event_id` e a API manda o mesmo evento pelo servidor. Disparar de novo conta em dobro.
- `data-pixel="off"` / `data-ga="off"` na tag desligam o disparo no navegador (o servidor continua mandando).
- Chave de teste (`kld_test_`) grava o lead com a tag *Teste* e não manda nada para a mídia.
- O Clarity só é usado se a LP já o carrega (o `connect.js` não instala).
- Evento para a página: `window` `kalidash:lead` com `{ ok, status, form, eventId }`.
- **Link de divulgação para a LP**: todo projeto conectado ativo aparece em Tráfego > Orgânico, "Para onde o link
  leva", grupo "Projetos conectados" (seção 2.1). O link curto do site leva à LP com as UTMs; o `connect.js` as guarda.

## 7. Variáveis

| App | Variável | Para quê |
|---|---|---|
| site | `NEXT_PUBLIC_GA_MEASUREMENT_ID` | GA4 no navegador |
| site | `NEXT_PUBLIC_META_PIXEL_ID` | Pixel no navegador |
| site | `NEXT_PUBLIC_CLARITY_PROJECT_ID` | Clarity (opcional em produção: `apps/site/next.config.ts` já aplica o fallback `zk8398z5in` quando `VERCEL_ENV=production`) |
| site | `NEXT_PUBLIC_GTM_ID` | GTM, só para tags extras (seção 1; opcional — ausente em produção em 09/12/2026) |
| site | `TRACKING_ENABLED` | `1` liga as tags fora do deploy de produção (local, prévia), com os ids das variáveis |
| site | `LEAD_UPSTREAM_URL` | Destino do proxy `/api/leads` (só servidor). Vazio: `API_URL` + `/api/public/leads` (modo ativo em produção em 09/12/2026). Aceita o nome antigo `NEXT_PUBLIC_LEAD_ENDPOINT` até o ambiente trocar |
| api | `META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN` | API de Conversões |
| api | `META_TEST_EVENT_CODE` | Validar na aba "Testar eventos" (apague depois) |
| api | `GA4_MEASUREMENT_ID`, `GA4_API_SECRET` | GA4 pelo servidor (Measurement Protocol) |
| api | `OFFLINE_CONVERSIONS` | `0` desliga as conversões offline |

**Só produção:** o `next.config.ts` do site só repassa os ids de GA4, Pixel, Clarity e GTM no deploy de produção da
Vercel (`VERCEL_ENV=production`). No local e nas prévias as tags não carregam, mesmo com os ids no `.env.local` ou
herdados da Vercel (antes as visitas de `localhost` entravam no GA4 e no Pixel reais; o `*.vercel.app` também fica fora pela regra do endereço, acima). Para testar as
tags fora da produção, `TRACKING_ENABLED=1` com ids **de teste**.

## 8. Como verificar

1. **Navegador**: abra o site com UTMs, envie um formulário e confira em DevTools > Application > Local Storage
   (`kld_attr`) e na aba Network o corpo do `POST /api/leads` (`event_id` e `attribution`).
2. **Meta**: preencha `META_TEST_EVENT_CODE` na API e veja o evento chegar em "Testar eventos", com "Navegador" e
   "Servidor" deduplicados.
3. **GA4**: DebugView (Admin > DebugView) ou o relatório Tempo real.
4. **Banco**: `SELECT name, source, origin, metaStatus, ga4Status, lastError FROM TrackingEvent ORDER BY createdAt DESC LIMIT 20;`
   (`sent` = entregue, `skipped` = camada sem configuração, `failed` = ver `lastError`). `origin` diz qual API gravou
   (`API_ENV@máquina`, ou só a máquina sem `API_ENV`; vazio = antes de 05/12/2026). A saúde do rastreio devolve
   `origins` (eventos por origem no período): mais de uma origem = outra API (local, teste) gravando no mesmo banco
   com outra configuração, como a que mostrou GA4 entregue e CAPI pulada na auditoria de 05/12.

## 9. Analytics (admin, `/analytics`)

Página só de leitura. Canais, campanhas e receita são
calculados no admin a partir dos leads e oportunidades (`apps/admin/src/features/analytics/lib/channels.ts` e
`acquisitionMetrics.ts`; o Dashboard, os gráficos configuráveis e o Tráfego usam as mesmas funções);
a saúde das conversões vem de `GET /api/analytics/tracking-health` (SELECT agregado em `TrackingEvent`, escopo
`leads:read`).

**O que cada número conta**

- **Coorte**: leads criados no período (arquivados ficam fora) e tudo o que geraram depois, mesmo que a venda feche
  fora da janela. A oportunidade do lead vem de `convertedOpportunityId` ou do `leadId` da oportunidade.
- **Pipeline gerado**: soma do valor das oportunidades da coorte. **Receita ganha**: só as em etapa ganha.
- **Qualificados**: lead com status `QUALIFIED` ou com oportunidade fora da etapa de lead.
- **Ciclo**: mediana de dias entre a criação do lead e o ganho.
- **Taxas** só aparecem com 5 casos ou mais; abaixo disso, "—". Comparação: mesma duração imediatamente antes.

**Regra de canais** (primeira que bater): Outbound → Projeto conectado → Google Ads (`gclid`/`gbraid`/`wbraid` ou
`cpc`) → Meta Ads (`paid_social`) → Orgânico · rede (`social`; `fbclid` sozinho também é orgânico, porque a Meta o
põe em links de post) → Comunidade · rede (`community`: grupo VIP, Telegram, Discord) → WhatsApp (`messaging`) →
E-mail e newsletter (`email`) → Busca orgânica (referrer de buscador) → Indicação (outro referrer) → Direto / sem
origem. Os meios da convenção ficam numa lista só (`OWN_MEDIUMS` em `channels.ts`), a mesma do cadastro de lugares.

- **Primeiro toque** (padrão) usa `first_utm_*`; sem UTM na primeira visita, o `first_click` (anúncio do Google ou
  link da Meta) e o `first_referrer` (busca, rede social, outro site), com a mesma regra do último toque. Se a
  descoberta não deixou pista nenhuma e a campanha veio depois, o lead conta como **Direto (descoberta)**, que não é
  "sem origem". Lead antigo sem primeiro toque gravado
  usa o último. É também a regra do Dashboard ("Leads por campanha" e gráficos por campanha ou canal).
- **Último toque** usa as UTMs do momento do formulário. O Pago (Tráfego) liga lead a anúncio sempre pelo último
  toque: o `utm_content` do último clique leva o ID do anúncio.
- **Campanha**: grafias da mesma campanha somam numa linha só (`Black-Friday` = `black_friday`; regra em
  `apps/admin/src/shared/lib/utm.ts`, a mesma da API), com a grafia mais usada como nome.
- **Sem origem** = lead do site sem nenhuma pista em nenhum toque (UTM, id de clique ou referrer de outro site); o
  número é o mesmo nos dois toques. Acima de 30% dos leads do site liga o aviso: a leitura por canal deixa de ser
  confiável.

**Investimento em mídia** (`GET /api/analytics/spend?from=AAAA-MM-DD&to=AAAA-MM-DD`, `apps/api/analytics_spend.go`):
gasto por campanha lido na hora da Meta (Marketing API, insights por campanha) e do Google Ads (Google Ads API,
GAQL em `googleAds:searchStream`), com cache de 15 minutos em memória e nada gravado. Cada plataforma entra sozinha
quando as variáveis dela existem (lista em `apps/api/.env.example`); uma que falha mostra o erro e não derruba a
outra.

- A campanha da plataforma casa com o `utm_campaign` do lead pelo nome normalizado (sem acento, minúsculo, `_` no
  lugar de espaço). Por isso o nome da campanha no gerenciador precisa ser o mesmo do `utm_campaign`, ou o anúncio
  usa a UTM dinâmica do nome da campanha.
- Com investimento, o resumo ganha **Investimento** e **Custo por lead qualificado** (com o retorno, receita ÷
  investimento); canais e campanhas ganham investimento, custo por qualificado e retorno.
- Campanha ou canal com gasto e nenhum lead no período aparece com zero leads e o aviso "Gastou sem trazer lead".
- Versões: Graph API da Meta `v26.0` e Google Ads API `v26` por padrão (`META_GRAPH_VERSION`, uma só para anúncios,
  Instagram e API de Conversões; `GOOGLE_ADS_API_VERSION`). As duas plataformas aposentam versões; ao ver erro de
  versão, suba o número. `META_ADS_GRAPH_VERSION` é o nome antigo e ainda vale, com aviso na subida.

**Próxima etapa**: o campo opcional "Como você conheceu a Kalidash?" para comparar a origem declarada com a
rastreada.

## 10. Sessões do site (primeira parte, no nosso banco)

Desde 01/12 o site grava cada visita na tabela `SiteSession`, no modelo do rastreamento do Natal: páginas vistas e o
tempo em cada uma, CTAs clicados, etapas de formulário, rolagem e conversão. É o que alimenta **Analytics > Sessões**
(canais, campanhas, funil visita → CTA → formulário → envio, leads parciais e a ficha de cada visita) e o "No site
agora" do **Tempo real**. Os leads continuam na Dashboard e no CRM.

- **Caminho**: `apps/site/src/lib/sessionTracker.ts` → `POST /api/track` (Next, mesma origem) → `POST
  /api/public/track` (`apps/api/site_sessions.go`, pública, limite de 120 lotes/min por IP, 16 KB). Leitura:
  `GET /api/analytics/sessions?from&to` (até 3000 por período, `?live=1` para os últimos 5 minutos) e
  `GET /api/analytics/sessions/{id}`, escopo `analytics:read`.
- **Ids**: visitante aleatório em `localStorage` (`kld_vid`) e sessão em `localStorage` (`kld_sess`), nova depois de
  30 minutos parada. Sem cookie e sem IP gravado (o IP só passa pelo limite de taxa).
- **Formulários**: entram com `data-track-form="nome"` no `<form>`; o foco no primeiro campo marca `form_start`.
  Etapas de formulário longo: `trackFormStep(form, etapa)`; erros de validação: `trackFormError(form, campos)`.
  **Nunca** o que foi digitado: só o nome do formulário, da etapa e dos campos com erro. Lead parcial = começou e
  não enviou. O envio (`form_submit`) é avisado pelo próprio formulário com `trackFormSubmit(form)`, depois da
  validação dele. Até 05/12 o `submit` do documento contava também os envios barrados pela validação, e o formulário
  de material contava duas vezes. Formulário novo com `data-track-form` precisa chamar `trackFormSubmit`.
- **CTAs** contados sozinhos: links para `/diagnostico` (ou `#diagnostico`), WhatsApp (`wa.me`, `wa.link`,
  `whatsapp.com`; menos o compartilhar), e-mail e download. O clique no WhatsApp também dispara `Contact`/`contact`
  (seção 4). Outro botão entra com `data-cta="rótulo"`.
- **Origem da visita**: UTMs e ids de clique (só "teve clique") da primeira página com campanha e o site que mandou
  (sem a busca). O canal é calculado no admin com a mesma regra dos leads (`lib/sessions.ts` → `channels.ts`), no
  último toque da visita.
- **Lead ↔ visita**: o envio leva `session_id` na atribuição e a sessão guarda o `event_id` do envio; a ficha mostra
  o lead quando ele está carregado no admin.
- Robôs e pré-visualizações de link (user-agent) não viram sessão. `/preview` e `/admin` ficam fora, como as tags.

## 11. GA4 e Clarity lidos no admin (Visão geral do Analytics)

A Visão geral do Analytics é o site primeiro: visitas e origem, comportamento nas páginas, até onde a visita chega e,
no fim, o que cada canal gerou. Três fontes, cada uma lida por conta própria (`pages/analytics/useSiteSources.ts`):

| Fonte | O que traz | Desde quando | Liga com |
|---|---|---|---|
| Google Analytics 4 (`/api/site-metrics`, `internal/sitemetrics`) | visitas, visitantes, engajamento, tempo médio, canais, páginas mais vistas | todo o histórico da propriedade | `GA4_PROPERTY_ID` + `GA4_SERVICE_ACCOUNT` na API (conta de serviço como Leitor da propriedade) |
| Microsoft Clarity (`/api/analytics/clarity`, `clarity.go`) | rolagem, tempo ativo, cliques de raiva e sem efeito, voltas rápidas, erros de script, por página | o dia em que o token entrou | `CLARITY_API_TOKEN` na API |
| Rastreador de sessões (seção 10) | funil visita → CTA → formulário → envio, leads parciais | 01/12/2026 | já ligado |

- Sem o GA4, o painel de visitas usa o rastreador de sessões e diz isso na tela, com o passo a passo para ligar.
- **Clarity só entrega as últimas 72 h e 10 leituras por dia por projeto.** A API guarda uma foto por dia em
  `ClarityDay`: logo depois da meia-noite de Brasília lê as últimas 24 h três vezes (total, por URL, por canal) e grava
  como o dia que terminou. Teto nosso de 6 leituras por dia; 401/403/429 param as tentativas até o dia seguinte. Dias
  anteriores ao token não voltam pela API (ficam no painel do Clarity).
- A resposta do Clarity é gravada como veio e lida no admin (`lib/clarity.ts`), tolerante a número em texto e a nomes
  de campo diferentes. Os percentuais (`sessionsWithMetricPercentage`) vêm de 0 a 100. 🟡 HIPÓTESE: os nomes dos campos
  de rolagem, tempo e páginas populares seguem o padrão do exemplo da documentação; conferir com a primeira foto real.
- **Estado em 09/12/2026:** no site (`www.kalidash.com`), o script do Clarity já está ativo em produção com o projeto `zk8398z5in` (`apps/site/next.config.ts`). Para a Visão geral do Analytics ler os dados no admin e validar a primeira foto real em `ClarityDay`, falta confirmar `CLARITY_API_TOKEN` (e `GA4_PROPERTY_ID` + `GA4_SERVICE_ACCOUNT` para o GA4) no EasyPanel.
- Rastreamento › Fontes do site mostra se cada fonte está conectada.

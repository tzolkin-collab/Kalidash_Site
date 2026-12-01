# Levantamento da auditoria do tagueamento: achados (30/11/2026)

> Levantamento feito **antes** das correções, em 8 áreas e 196 achados, cada um com evidência (arquivo:linha), impacto
> e ação. As linhas citadas são da base da auditoria (51f7fa8) e podem ter mudado. O que foi aplicado, o que ficou
> para depois e o que precisa de decisão estão em [auditoria-tagueamento.md](auditoria-tagueamento.md). Os códigos
> (O, A, B, E) se repetem entre áreas: cite junto com a área (ex.: "ingest A2").

# auditar:organic-links

Hoje o tráfego orgânico funciona assim. A equipe cadastra uma peça (Creative, ID "cr"+6) em Tráfego > Orgânico > Links (Organic.tsx). Para cada lugar marcado (14 fixos em CHANNELS no admin, mais os OrganicPlace cadastrados), o admin cria um CampaignLink com utm_content="<lugar>_<idPeça>" e um código curto /l/<código>. O site resolve o código em /api/public/links/{code}, que soma o clique em CampaignLink.clicks e em CampaignLinkClickDay. A tela Geral (OrganicOverview) usa /api/blog/links/stats (cliques por dia e leads por data de criação, casados pelas 4 UTMs) e reagrupa tudo no admin por rede, peça e lugar. A antiga página Links.tsx já não existe: /links redireciona para /trafego/links (App.tsx:175). Só os docs e os comentários ainda falam dela. A feature resolve o básico: link curto, UTM na convenção, peça e lugar. Mas a mesma peça mostra números diferentes conforme a tela. A tela Links conta leads no navegador por utm_content e depende do que o usuário pode ver no CRM. A Geral conta na API pelas 4 UTMs. O total de cliques e os cliques por dia são duas fontes que podem divergir. A relação link→peça→lugar é só convenção de string, lida por três funções diferentes. A lista de lugares fixos está duplicada entre Go e TS. Leads de newsletter e de material entram somados aos de diagnóstico. Peça arquivada faz os links dela aparecerem como "Links sem peça". Por fim, ao migrar a página antiga perderam-se funções (link avulso, link completo, arquivar link).

## [O1-leads-por-link-2-regras] (duplicata/alta/M) Leads por peça contados de 2 jeitos: API (4 UTMs) vs admin creativeLeads (sufixo de utm_content sobre leadsStore)
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:77: leads: creativeLeads(leads, c.id).length (leads = useStore(leadsStore), linha 56)
  - apps/admin/src/features/traffic/lib/creativeRules.ts:53-60: filtra só por attribution.utm_content terminando em _<id>, ignorando source/medium/campaign
  - apps/admin/src/features/traffic/lib/creativeRules.ts:50: belongsTo = utmContent === id || endsWith(`_${id}`)
  - apps/api/campaign_links.go:467-475: LeadCounts agrupa por source+medium+campaign+content e exige utm_campaign NOT NULL
  - apps/api/campaign_link_stats.go:178-181: leads do período casados por utmKey (4 UTMs)
  - apps/admin/src/features/crm/lib/crmSync.ts:56: leadsStore vem de /api/crm/leads
  - apps/api/crm_leads.go:181-184: /api/crm/leads aplica ownRestriction (leads:own → só os do usuário); LeadCounts/LeadDays não aplicam escopo
- variantes: A) API LeadCounts/LeadDays (campaign_links.go:467, campaign_link_stats.go:247): roda no servidor, não depende da permissão de CRM do usuário, tem versão por período e exclui leads de links inativos. É a melhor. B) admin creativeLeads (creativeRules.ts:53): baixa todos os leads no navegador, depende do escopo leads:own e do modo local/demo, só olha utm_content. Nada de B precisa ser preservado além do agrupamento por peça, que passa a ser feito na API pelo creativeId.
- impacto: A mesma peça mostra um número de leads no card da tela Links e outro no card da Geral (Canal > peça). Divergem quando o usuário tem leads:own ou não tem leads:read (o store fica vazio ou com dados de demo), quando o lead chegou com o mesmo utm_content mas outra source/campaign (link longo editado à mão), ou quando falta utm_campaign. A equipe perde confiança no número.
- ação: Uma fonte só, na API: um matcher de atribuição (ex.: organicAttribution.go ou internal/organic/attribution.go) com uma função leadsByLink(from,to) que casa pelas 4 UTMs com atribuição exclusiva (um lead conta para um link só). O GET /api/blog/links (total), o /stats (período) e um novo agrupamento por peça (creativeId) usam essa função. Apagar creativeLeads e o uso de leadsStore em Organic.tsx: o card da peça soma l.leads dos links dela, vindo da API. Da variante pior, preservar a tolerância a utm_content sem campanha só se for decisão explícita (hoje é acidental).
- arquivos: apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/admin/src/features/traffic/lib/creatives.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/tests/creatives.test.ts

## [O2-leadcounts-duplica-por-utmkey] (bug/media/P) LeadCounts dá o mesmo total a todos os links ativos com as mesmas 4 UTMs; /stats conta uma vez só
- evidência:
  - apps/api/campaign_links.go:231-235: for i := range list { n := counts[list[i].key()]; list[i].Leads = &n } (todo link com a mesma chave recebe o total)
  - apps/api/campaign_links.go:84-88: utmKey não inclui utm_term nem destination
  - apps/api/campaign_links.go:163-165: fingerprint inclui destination e utm_term (dois links ativos podem ter a mesma utmKey)
  - apps/api/campaign_link_stats.go:180: add(ids[0], ...) // mesmas UTMs: o lead conta uma vez, no primeiro link
  - apps/admin/src/features/traffic/lib/organicCompare.ts:98 e 144: soma l.leads por rede/peça (dobra quando há chave repetida)
- impacto: Links antigos com o mesmo tema e lugar e destino diferente (fluxo da página Links antiga), ou com utm_term diferente, inflam o total de leads na Geral quando /stats falha (fallback para totais), em Analytics > Campanhas e no card da peça. O mesmo lead aparece em dois links.
- ação: Mover a regra de atribuição exclusiva de buildLinkStatsRange (campaign_link_stats.go:146-181) para o matcher único do achado O1 e usá-la também no GET /api/blog/links. Decidir se utm_term entra na utmKey (hoje o fingerprint e a chave de lead discordam). Teste com dois links de mesma utmKey.
- arquivos: apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/api/campaign_links_test.go

## [O3-clicks-total-vs-clickday] (duplicata/media/M) Cliques guardados duas vezes: CampaignLink.clicks (total) e CampaignLinkClickDay (por dia), sem transação
- evidência:
  - apps/api/campaign_links.go:445: UPDATE CampaignLink SET clicks = clicks + 1, lastClickAt = ?
  - apps/api/campaign_links.go:448: CountClickDay em outra instrução; erro só vai para o log
  - apps/api/campaign_link_stats.go:14-16: cliques de antes da tabela ficam só no total; clicksSince avisa
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:77 e 289: tela Links usa l.clicks (total)
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:92,140 e Realtime.tsx:107: usam o total
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:101-102: Geral usa o ClickDay via inPeriod
- variantes: ClickDay é melhor: permite período, comparação e gráfico. Preservar do total: lastClickAt (usado no Tempo real) e os cliques antigos à tabela por dia, via backfill.
- impacto: "Cliques" da tela Links, de Analytics > Campanhas e do Tempo real não batem com a soma dos períodos da Geral (cliques antigos e falhas parciais). São dois contadores para manter.
- ação: ClickDay como fonte única. Migração única: inserir para cada link uma linha com (clicks - SUM(ClickDay)) no dia de createdAt, ou numa coluna legacyClicks. O total vira SUM(ClickDay), calculado na consulta (ou mantido como cache atualizado na mesma transação, com INSERT...ON DUPLICATE e UPDATE juntos). lastClickAt pode continuar no CampaignLink, atualizado na mesma transação.
- arquivos: apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/api/campaign_links_test.go

## [O4-convencao-utm-content-string] (fragil/alta/M) Relação link→peça→lugar só existe como string em utm_content, interpretada por 3 funções com regras diferentes
- evidência:
  - apps/admin/src/features/traffic/lib/creativeRules.ts:50: belongsTo: endsWith(`_${id}`)
  - apps/admin/src/features/traffic/lib/organicCompare.ts:85-88: placeOf: content === c.content || startsWith(`${c.content}_`)
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:35: channelOfLink: igualdade exata `${c.content}_${id}`
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:69: utm_content montado como `${ch.content}_${extra}`
  - apps/api/creatives.go:131-132 (newCreativeID sem "_") e organic_places.go:56-58 (placeSlugRe sem "_"): a convenção é garantida só por regex, e CampaignLink não tem colunas creativeId/placeId (campaign_links.go:37-56)
- impacto: Qualquer link com utm_content fora do padrão (o "Peça" livre da página antiga, como stories_reels_01 dos docs) cai em "Outro lugar" ou "Sem peça". As três funções podem discordar sobre o mesmo link. A API não sabe a que peça ou lugar pertence um link, então não consegue agregar por peça no servidor.
- ação: Adicionar creativeId e placeId (nuláveis) ao CampaignLink, gravados no POST /api/blog/links quando o link nasce de uma peça ou lugar. A API devolve esses campos no JSON. Backfill com um parser único em Go (parseOrganicContent(source, content) → place, creativeId). No admin, apagar belongsTo, channelOfLink e o parsing de placeOf: tudo passa a ler l.creativeId e l.placeId. A convenção de string continua só como formato da UTM, gerada num lugar só.
- arquivos: apps/api/campaign_links.go, apps/api/creatives.go, apps/api/organic_places.go, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx

## [O5-lugares-fixos-duplicados] (duplicata/media/M) Lugares fixos: CHANNELS no TS e presetPlaces no Go, duas listas mantidas à mão; OrganicPlace só guarda os extras
- evidência:
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:29-44: CHANNELS (14 lugares)
  - apps/api/organic_places.go:62-68: presetPlaces (os mesmos 14 rede|lugar, copiados)
  - apps/api/organic_places.go:14-15: o comentário admite a cópia de CHANNELS
  - apps/admin/src/features/traffic/lib/placeRules.ts:33-36: mergeChannels junta fixos e cadastrados no cliente
  - docs/tracking.md:28-39: terceira cópia da tabela
- variantes: OrganicPlace (tabela) é melhor: tem foto e medium, pode ser editada sem deploy e a API a conhece. CHANNELS traz a ordem curada e os ids usados por placementTip (creativeRules.ts:63-68) e DEFAULT_CHANNELS (Organic.tsx:24), que precisam ser preservados.
- impacto: Um lugar fixo novo exige editar TS, Go e docs. Se um esquecer, a API deixa cadastrar uma duplicata, ou o admin mostra um lugar que a API não conhece. Outras telas (Analytics) não veem os lugares, porque a lista mora no admin.
- ação: OrganicPlace como fonte única: semear os 14 lugares fixos na tabela (coluna builtin=1, sem arquivar) no ensureOrganicPlaceSchema. GET /api/blog/places devolve todos. Apagar presetPlaces (a unicidade já vem de uq_place_utm) e CHANNELS. useChannels só lê a API, e mergeChannels deixa de existir. Preservar de CHANNELS a ordem de exibição (coluna position) e o id estável usado em placementTip/DEFAULT_CHANNELS (coluna slug).
- arquivos: apps/api/organic_places.go, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/placeRules.ts, apps/admin/src/features/traffic/lib/places.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, docs/tracking.md

## [O6-normalizeUTM-divergente] (bug/media/P) normalizeUTM diverge entre API e admin: o tema da peça é gravado diferente do utm_campaign dos links dela
- evidência:
  - apps/api/connect_ingest.go:223-225: API só faz minúsculas, trim e espaço/+ → _ (mantém acento e símbolos)
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:58-60: admin tira acento e remove tudo fora de [a-z0-9_-]
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:188: createCreative envia o campaign cru
  - apps/api/creatives.go:104: Campaign: clean(normalizeUTM(in.Campaign), 120) (normalização da API)
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:68: links da peça usam o normalizeUTM do admin
- variantes: A versão do admin é a melhor (sem acento e sem símbolos, segura em URL). A da API deve adotá-la, porque é ela quem grava o lead e a peça.
- impacto: Tema "Gestão de IA": a peça fica com campaign "gestão_de_ia" e os links com utm_campaign "gestao_de_ia". O card mostra um tema que não existe nos relatórios de Analytics, e o filtro por campanha não acha a peça. UTMs que chegam de fora (anúncio, link longo) com acento ficam com acento no lead, e as do admin, sem.
- ação: Uma regra só, na API: normalizeUTM em Go passa a tirar acento (golang.org/x/text/unicode/norm ou uma tabela simples) e a remover o que não for [a-z0-9_-], igual ao admin. O admin mantém só uma cópia para pré-visualização (o "Vai como:") e não manda valor já normalizado como verdade. Teste de paridade com os mesmos casos nos dois lados (connect_test.go:582 e um teste TS). Migração: normalizar Creative.campaign existente.
- arquivos: apps/api/connect_ingest.go, apps/api/creatives.go, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/api/connect_test.go

## [O7-newsletter-utm-campaign-diferente] (duplicata/media/M) Newsletter monta o link do artigo à mão, com utm_campaign = slug com hífen; o orgânico usa slug com underscore
- evidência:
  - apps/admin/src/features/email/lib/newsletterApi.ts:172: ?utm_source=newsletter&utm_medium=email&utm_campaign=${encodeURIComponent(a.slug)}
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:172: campanha sugerida para artigo = normalizeUTM(art.slug.replace(/-/g, '_'))
  - docs/tracking.md:39: Newsletter → utm_campaign <slug do artigo>
- impacto: O mesmo artigo vira duas campanhas ("guia-ia" pela newsletter e "guia_ia" pelo orgânico), que não se somam em Analytics > Campanhas. O clique da newsletter não é contado (não passa por link curto) e não aparece em Tráfego.
- ação: Um construtor único de UTM e de campanha por conteúdo: campaignFor(destination) (slug→underscore) num módulo compartilhado do admin, ou melhor, na API. A newsletter passa a pedir um CampaignLink (source newsletter, medium email, placeId "newsletter", content = id da edição) e usa o link curto ou o link longo devolvido pela API. Assim ganha contagem de clique e entra no Geral como canal "Newsletter".
- arquivos: apps/admin/src/features/email/lib/newsletterApi.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, docs/tracking.md

## [O8-leads-newsletter-misturados] (modelo-errado/alta/M) "Leads dos links" soma inscrições de newsletter e materiais com leads de diagnóstico
- evidência:
  - apps/api/public_leads.go:328-338: saveLeadV2 grava attribution em todo formulário, inclusive newsletter (tags Newsletter, formSource blog-newsletter*)
  - apps/api/campaign_links.go:474: LeadCounts: WHERE archivedAt IS NULL AND utm_campaign IS NOT NULL (sem olhar formSource)
  - apps/api/campaign_link_stats.go:255: LeadDays com o mesmo filtro
  - apps/api/crm_newsletter.go:12-13: o próprio sistema já distingue newsletter por formSource LIKE 'blog-newsletter%' ou pela tag Newsletter
- impacto: A taxa clique→lead e a comparação entre canais ficam infladas por inscrições baratas: um canal que só gera inscrição parece tão bom quanto um que gera diagnóstico. O dono não sabe qual peça traz oportunidade de verdade.
- ação: No matcher único (O1), devolver contagem por tipo: leads (diagnóstico e contato), inscrições (newsletter) e materiais, a partir de customData.formSource, reaproveitando isNewsletter e o prefixo de material que já existem. No Geral e nos cards, mostrar "Leads" (sem newsletter) e "Inscrições" separados, ou um filtro. A regra de classificar formSource fica num lugar só, compartilhada com crm_newsletter.go.
- arquivos: apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/api/crm_newsletter.go, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx

## [O9-peca-arquivada-vira-sem-peca] (bug/media/P) Peça arquivada: os links continuam ativos, mas aparecem como "Links sem peça" na Geral
- evidência:
  - apps/api/creatives.go:200-201: "DELETE arquiva (os links curtos continuam valendo)"
  - apps/api/creatives.go:140: listCreatives filtra archivedAt IS NULL
  - apps/admin/src/features/traffic/lib/organicCompare.ts:139: creatives.find(...) ?? null → linha "Sem peça"
  - apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx:43-44: rótulo "Sem peça" / "Links avulsos"
- impacto: Arquivar uma peça antiga (para limpar a galeria) faz o histórico dela virar "avulso" no relatório do período. Perde-se a comparação entre peças justamente quando ela é mais útil, em retrospectiva.
- ação: Separar "arquivado" de "existe": a API de stats (ou um GET /api/blog/creatives?archived=1) devolve também as peças arquivadas que têm links no período, marcadas como archived. Com creativeId no link (O4), o agrupamento usa o id e mostra a peça com selo "arquivada".
- arquivos: apps/api/creatives.go, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx

## [O10-lugar-arquivado-vira-outro-lugar] (fragil/baixa/P) Lugar cadastrado arquivado (ou fora da lista) faz os links dele virarem "Outro lugar" e a rede perder o nome e a foto
- evidência:
  - apps/api/organic_places.go:112: listOrganicPlaces só devolve ativos
  - apps/admin/src/features/traffic/lib/organicCompare.ts:87: ch?.place ?? 'Outro lugar'; linha 91: rede vira cap(source)
  - apps/admin/src/features/traffic/lib/placeRules.ts:46-47: networkImage depende do lugar estar na lista
- impacto: O histórico de um lugar desativado deixa de ser identificável no Geral.
- ação: Com placeId no link (O4), o relatório faz join com OrganicPlace incluindo arquivados (nome, rede, foto) e marca "arquivado". A lista de cadastro continua só com os ativos.
- arquivos: apps/api/organic_places.go, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/traffic/lib/places.ts

## [O11-funcoes-perdidas-pagina-links] (lacuna/media/M) A migração da página Links antiga para Tráfego > Links perdeu: link avulso (sem peça), link completo com UTMs e arquivar link
- evidência:
  - apps/admin/src/App.tsx:175-176: /links só redireciona para Traffic view=links
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:75-81: fullUrl exportada e sem nenhum uso
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:132-135: archiveLink exportada e sem nenhum uso (DELETE /api/blog/links/{id} sem tela)
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:37-39: todo link nasce de uma peça (linkFor)
  - docs/tracking.md:64: promete "Link completo... para botão, e-mail"
  - docs/tracking.md:57 e 67: citam apps/admin/src/pages/Links.tsx e a aba "Links criados", que não existem
- impacto: Não dá para criar o link fixo da bio para a home sem inventar uma peça falsa. Não dá para tirar do ar um link errado. Quem precisa da URL longa (botão, e-mail, newsletter) monta à mão, e a convenção quebra. A documentação manda a equipe para uma tela que não existe.
- ação: Na tela Links: 1) "Link avulso" (destino + lugar, sem peça; creativeId nulo); 2) botão "Copiar link completo" em cada link, usando fullUrl; 3) "Desativar link" usando archiveLink. Atualizar docs/tracking.md §2.1 e os comentários de campaign_links.go:20 e apps/site/src/app/l/[code]/route.ts:3. Se alguma dessas funções for descartada de propósito, apagar fullUrl/archiveLink e a rota DELETE.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/traffic/lib/campaignLinks.ts, docs/tracking.md, apps/api/campaign_links.go, apps/site/src/app/l/[code]/route.ts

## [O12-clique-spoofavel] (fragil/media/P) Contagem de clique confia em X-Client-IP/X-Client-User-Agent num endpoint público, e a deduplicação é só em memória
- evidência:
  - apps/api/auth_scopes.go:188-191: GET /api/public/links/ é aberto (sem autenticação)
  - apps/api/campaign_links.go:301-303: ua e ip vêm dos headers X-Client-* do pedido, sem conferir que quem chama é o site
  - apps/api/campaign_links.go:331-335: clickSeen/clickMin em mapa do processo (zera ao reiniciar e não é compartilhado entre instâncias)
  - apps/api/campaign_links.go:326-329: teto de 60 cliques/min por código
- impacto: Qualquer um consegue chamar a API direto, trocar X-Client-IP a cada pedido e somar até 60 cliques por minuto por link (cerca de 86 mil por dia), o que distorce a taxa clique→lead e a comparação entre canais. Com mais de uma instância ou após um deploy, a deduplicação de 10 minutos falha.
- ação: Exigir um segredo compartilhado entre o site e a API (header X-Site-Key) para aceitar os X-Client-*. Sem ele, usar o IP real do pedido e não contar clique (só resolver). Opcional: deduplicação persistente (tabela ou Redis, já na stack) com TTL de 10 minutos.
- arquivos: apps/api/campaign_links.go, apps/api/auth_scopes.go, apps/site/src/app/l/[code]/route.ts

## [O13-leadcounts-full-scan-polling] (fragil/baixa/M) GET /api/blog/links faz varredura total de Lead com JSON_EXTRACT a cada chamada, e o Tempo real chama a cada 15 s
- evidência:
  - apps/api/campaign_links.go:231 e 467-475: LeadCounts sem filtro de data em todo GET da lista
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:18 e 59: relê listLinks a cada 15 s
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:74 e 81: a Geral chama listLinks (com LeadCounts) e /stats (com LeadDays), duas varreduras por abertura
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:38: mais uma chamada
- impacto: O custo cresce linearmente com a base de leads e a carga se repete com uma aba aberta. A Geral paga por leads totais que nem usa quando /stats responde.
- ação: Separar a lista (metadados + cliques) das contagens: GET /api/blog/links?counts=0 para quem só precisa dos links (Realtime, Geral). Coluna gerada e indexada com utm_campaign/utm_content de customData.attribution no Lead, ou gravar a atribuição em colunas próprias na ingestão. Contagens sempre pelo matcher único (O1) com janela de datas.
- arquivos: apps/api/campaign_links.go, apps/api/crm_schema.go, apps/admin/src/features/analytics/pages/analytics/Realtime.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx

## [O14-links-organicos-em-analytics] (duplicata/baixa/P) Analytics > Campanhas tem uma tabela "Links orgânicos" (desde a criação) que repete, pior, a Geral do Tráfego
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:92: topLinks pelos totais, ignora o período da página (useAcquisition.ts:28 tem period '90d')
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:140: "Cliques no link curto e leads com as mesmas UTMs, desde a criação"
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:185-249: mesma informação por período, com comparação, peças e lugares
- variantes: A Geral (OrganicOverview) é melhor: tem período, anterior, peça e lugar. De Campanhas, preservar apenas a visibilidade dentro de Analytics, como link ou resumo.
- impacto: Dois lugares mostram cliques e leads por link com números diferentes (total vs período) na mesma navegação, e um deles ignora o filtro de período da própria página.
- ação: Trocar a tabela de Campanhas por um resumo de uma linha (total do período via /api/blog/links/stats com o período da página) com link para /trafego. Ou remover a seção e deixar a Geral como dona do dado.
- arquivos: apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts

## [O15-codigo-morto-orgânico] (morto/baixa/P) Código sem uso em produção: buildLinkStats/statDays (?days=), byPlace, share, ChannelPreset.tip, DELETE /api/blog/places
- evidência:
  - apps/api/campaign_link_stats.go:119-123: buildLinkStats só é chamado por campaign_link_stats_test.go:31
  - apps/api/campaign_link_stats.go:83 e 94-99: caminho ?days=7|14|28 (o admin só manda from/to: campaignLinks.ts:116)
  - apps/admin/src/features/traffic/lib/organicCompare.ts:105 (byPlace) e 115 (share): só usados em tests/organicCompare.test.ts
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:27: campo tip em ChannelPreset nunca preenchido; as dicas estão em placementTip (creativeRules.ts:63-68), chaveadas por id
  - apps/api/organic_places.go:180-199: DELETE /api/blog/places/{id} sem chamada no admin (places.ts:17-19 só lista e cria)
- impacto: É superfície para manter e testar, e engana quem lê, que pensa que existe filtro por days ou tela para arquivar lugar.
- ação: Apagar buildLinkStats e statDays, ajustando o teste para buildLinkStatsRange. Apagar byPlace e share (ou usar byPlace se a Geral ganhar a visão por lugar). Mover as dicas para o próprio lugar (coluna tip em OrganicPlace, ver O5) e apagar placementTip, ou apagar o campo tip. Para o DELETE de lugar: criar a ação "Arquivar lugar" na tela, ou remover a rota.
- arquivos: apps/api/campaign_link_stats.go, apps/api/campaign_link_stats_test.go, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/tests/organicCompare.test.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/api/organic_places.go

## [O16-helpers-ui-duplicados] (duplicata/baixa/P) Formatadores e helpers copiados entre telas: signed, toneOf, pct, int, formatLabel, placeToChannel inline, cliente HTTP request()
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:38-51 e ChannelCreatives.tsx:10-18: signed, toneOf, pct, int idênticos
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:15: mais um pct; apps/admin/src/features/analytics/components/format.ts:5: pct com outra regra de casas decimais
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:31 e ChannelCreatives.tsx:12: formatLabel duplicado
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:321: reescreve placeToChannel (placeRules.ts:28-30) à mão
  - apps/admin/src/features/traffic/lib/creatives.ts:33-41 e places.ts:8-16: request() idêntico; campaignLinks.ts:87-93 tem um terceiro errorOf
- impacto: A mesma variação aparece formatada de jeitos diferentes entre Analytics e Tráfego, e cada correção precisa ser feita em vários arquivos.
- ação: Usar features/analytics/components/format.ts (ou shared/lib/format) como fonte única de pct/int/signed/toneOf. formatLabel vai para creatives.ts. Organic.tsx:321 usa placeToChannel(p). Um cliente único da área (traffic/lib/api.ts, com request e errorOf) usado por campaignLinks, creatives e places, ou o apiFetch/errorOf de shared/api/http.ts, que já existe.
- arquivos: apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/traffic/lib/creatives.ts, apps/admin/src/features/traffic/lib/places.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/analytics/components/format.ts

## [O17-periodo-regras-duplicadas] (duplicata/baixa/G) Regras de período e fuso duplicadas entre Go e TS, e três modelos de Period no admin
- evidência:
  - apps/admin/src/features/traffic/lib/period.ts:10 MAX_DAYS = 92 e apps/api/campaign_link_stats.go:86 maxStatDays = 92 (copiado)
  - apps/admin/src/features/traffic/lib/period.ts:17 todayBR (UTC−3) e apps/api/campaign_link_stats.go:41 brt; LeadDays usa CONVERT_TZ '-03:00' (linha 253)
  - apps/admin/src/features/traffic/lib/period.ts:4 Period {from,to}; apps/admin/src/features/traffic/lib/paidMedia.ts:94 Period '7d'|...; apps/admin/src/features/dashboard/lib/salesMetrics.ts:7 Period 'month'|'30d'|...
- impacto: Mudar o limite ou o fuso exige editar em vários lugares. Orgânico, Pago e Analytics usam seletores e semânticas de período diferentes, e o usuário não consegue comparar Orgânico e Pago no mesmo intervalo.
- ação: Adotar period.ts ({from,to} + PeriodPicker) como modelo único de período do admin, convertendo os presets de Pago e Analytics para ele. A API expõe o limite (ex.: maxDays em /stats) ou o admin trata o 400. Uma constante de fuso por camada.
- arquivos: apps/admin/src/features/traffic/lib/period.ts, apps/admin/src/features/traffic/lib/paidMedia.ts, apps/admin/src/features/dashboard/lib/salesMetrics.ts, apps/api/campaign_link_stats.go

## [O18-api-trafego-em-namespace-blog] (modelo-errado/baixa/G) Recursos de Tráfego (links, peças, lugares) moram em /api/blog/* com escopo blog:* e can.manageBlog
- evidência:
  - apps/api/campaign_links.go:217-219, creatives.go:135-136, organic_places.go:99-100: rotas /api/blog/links, /api/blog/creatives, /api/blog/places
  - apps/api/auth_scopes.go:224: /api/blog/ → escopos de blog
  - apps/admin/src/App.tsx:175-179: Tráfego exige can.manageBlog
- impacto: Quem cuida de tráfego precisa de permissão de editar o blog, e quem edita o blog vê contagens agregadas de leads de toda a base (LeadCounts sem escopo). O modelo de permissão não reflete a área.
- ação: Criar o namespace /api/traffic/{links,creatives,places,stats} com escopos traffic:read/traffic:write, mantendo /api/blog/* como alias temporário. No admin, uma permissão can.manageTraffic. Isso agrupa os três arquivos num pacote internal/organic (Link, Creative, Place, Attribution), em linha com internal/blog e internal/materials.
- arquivos: apps/api/campaign_links.go, apps/api/creatives.go, apps/api/organic_places.go, apps/api/campaign_link_stats.go, apps/api/auth_scopes.go, apps/admin/src/App.tsx, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/creatives.ts, apps/admin/src/features/traffic/lib/places.ts

## [O19-ids-sem-retry-e-collation] (fragil/baixa/P) IDs de peça e lugar sem nova tentativa em colisão; tabelas novas fora do alinhamento de collation; listas limitadas a 500 em silêncio
- evidência:
  - apps/api/creatives.go:183-190: INSERT com newCreativeID() sem retry em duplicate key (CampaignLink tenta 5 vezes: campaign_links.go:420-435)
  - apps/api/organic_places.go:168-173: "pl"+newLinkCode(6) sem retry
  - apps/api/collation.go:25-35: apiTables lista Creative, mas não CampaignLink, CampaignLinkClickDay nem OrganicPlace
  - apps/api/campaign_links.go:390: List LIMIT 500 (também usado por /stats em campaign_link_stats.go:133); creatives.go:140 LIMIT 500
- impacto: Uma colisão rara vira erro 500 ao salvar. Um JOIN futuro de CampaignLink/OrganicPlace com tabelas do Prisma dá "Illegal mix of collations" (já aconteceu em 17/11). Depois de 500 links, os mais antigos somem da lista e das estatísticas sem aviso.
- ação: Extrair um insertWithFreshID(gen, exec) usado por links, peças e lugares. Incluir as três tabelas em apiTables. Paginação ou filtro por período na lista. As stats não devem depender de List() limitado: consultar os ids ativos direto.
- arquivos: apps/api/creatives.go, apps/api/organic_places.go, apps/api/campaign_links.go, apps/api/collation.go, apps/api/campaign_link_stats.go

## [O20-geral-contagem-pecas-e-fallback] (bug/baixa/P) Geral: "N links de M peças" conta todas as peças, mesmo sem link; no fallback sem /stats os totais parecem do período
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:185: data.creatives.length (todas as peças ativas)
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:101: sem stats, current = data.links (totais desde a criação) dentro do painel "Orgânico no período"
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:104: reordena networks com um critério diferente do que group() já aplicou (organicCompare.ts:101)
- impacto: O texto do resumo engana, e quando /stats falha o painel mostra totais históricos como se fossem do período (só uma nota pequena avisa).
- ação: Contar as peças distintas presentes nos links do período (via creativeId, O4). No fallback, esconder as métricas de período e mostrar só o aviso. Deixar a ordenação só em organicCompare.
- arquivos: apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/lib/organicCompare.ts

## [O21-site-pages-hardcoded] (fragil/baixa/M) Páginas de destino e o tema delas fixos no admin (SITE_PAGES), separados das rotas reais do site
- evidência:
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:47-55: SITE_PAGES com path e campaign escritos à mão
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:170-172: o tema vem de SITE_PAGES ou do slug do artigo
  - apps/api/campaign_links.go:113-154: a API aceita qualquer caminho, sem checar se a página existe
- impacto: Uma página renomeada ou nova no site exige deploy do admin, e um link pode apontar para uma página que não existe mais (o redirecionamento leva a um 404 do site).
- ação: Uma fonte única de destinos: a API expõe GET /api/traffic/destinations (páginas fixas + artigos publicados, com a campanha sugerida calculada por campaignFor, ver O7), usada pela tela de peças e pela newsletter.
- arquivos: apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/api/campaign_links.go


# auditar:api-analytics

Hoje a API lê cinco fontes externas, cada uma no próprio arquivo e cada uma com o próprio cliente HTTP, cache, parser de período e tratamento de erro:
(1) /api/analytics/spend (analytics_spend.go): gasto por campanha da Meta (insights level=campaign) e do Google Ads (GAQL searchStream). Cache de 15 min.
(2) /api/analytics/ads (analytics_ads.go): insights da Meta por anúncio e por dia, mais a estrutura e o criativo de cada anúncio. Cache próprio.
(3) /api/analytics/instagram e /comments (analytics_instagram.go): perfil, posts, insights e lista de contas, por igGet. Dois caches próprios.
(4) /api/site-metrics (internal/sitemetrics): GA4 Data API com JWT de conta de serviço feito à mão. Cache de 10 min e vocabulário de período próprio (month|30d|90d|year|all).
(5) /api/analytics/tracking-health (analytics.go): lê a tabela TrackingEvent, que guarda os envios da CAPI e do GA4 MP feitos por tracking.go com outro cliente HTTP, outra variável de versão da Graph e URL fixa.

Para o usuário, a função é atendida: só leitura, nada gravado, uma plataforma que falha não derruba a outra e erros não vazam token. A organização, porém, tem problemas:
- Três implementações de GET na Graph, além do POST da CAPI.
- Quatro caches TTL diferentes, todos sem singleflight.
- Seis jeitos de ler período (BRT fixo, America/Sao_Paulo, UTC, horário local do navegador). Por isso "últimos 7 dias" cobre janelas diferentes em Links, Instagram, Pago e Dashboard, e os números não batem entre telas.
- Três normalizações de nome de campanha divergentes entre API e admin.
- Duas variáveis para a versão da Graph e três tokens da Meta sem um status único de integrações.
- Escopo de permissão incoerente: /api/analytics/* pede leads:read, /api/site-metrics pede analytics:read.

Proposta, sem perder nada:
- internal/platform/meta: um Client com Get, Pages e Post, erro tipado e config única de versão e tokens.
- internal/platform/google: TokenSource com cache, para refresh token e conta de serviço, e um tradutor de erro comum a Ads e GA4.
- internal/platform/period: uma regra BRT, com fim exclusivo, presets e limites.
- internal/platform/ttlcache: TTL, TTL curto para erro, fresh, singleflight e limite de tamanho.
- Uma chave canônica de campanha calculada na API e devolvida nas respostas.

## [A1-meta-client-triplicado] (duplicata/alta/M) Três clientes GET da Graph API da Meta, mais um quarto para POST (CAPI)
- evidência:
  - apps/api/analytics_ads.go:68-104 metaPages: paginação, token só no cabeçalho, trata erro de NewRequest, tira access_token do paging.next, limita páginas
  - apps/api/analytics_spend.go:250-291 metaSpend: reimplementa o mesmo laço de paginação e o mesmo envelope de erro inline e ignora o erro de NewRequest (`req, _ :=` na linha 257)
  - apps/api/analytics_instagram.go:137-162 igGet: GET de objeto único, monta a URL com metaGraphBase/Version, envelope de erro tipado graphError (131-134)
  - apps/api/tracking.go:289-305 postJSON e 400-402 metaEndpoint: URL fixa "https://graph.facebook.com" (não usa metaGraphBase), cliente trackingHTTP próprio (247)
- variantes: metaPages (analytics_ads.go:68) é a melhor para listas: trata erro de NewRequest, limita páginas e remove o access_token do link seguinte. igGet (analytics_instagram.go:137) é a melhor para objeto único: decodifica em RawMessage, checa o envelope de erro antes do status e tem o tipo graphError nomeado. Do metaSpend não há nada a preservar além da mensagem de lista incompleta. Da CAPI, preservar o retry (429/5xx repete, 4xx não, tracking.go:303) e o access_token no corpo do POST.
- impacto: Uma correção (nova versão da Graph, tratamento de token expirado, rate limit, redação de URL) precisa ser feita em 3-4 lugares, e as variantes já divergem: metaSpend engole erro de NewRequest e a CAPI ignora metaGraphBase, então não dá para apontar os testes para uma Meta falsa do mesmo jeito.
- ação: Criar internal/platform/meta com `type Client struct{Base, Version, Token string; HTTP *http.Client}` e os métodos `Get(ctx, path, q, out)` (vem do igGet), `Pages(ctx, path, q, each func(json.RawMessage) error)` (vem do metaPages, com MaxPages) e `PostJSON(ctx, path, body)` (CAPI, com a semântica de retry de postJSON). metaSpend passa a chamar Pages. igGet e metaPages viram chamadas ao Client. metaEndpoint usa Client.Base. Manter metaGraphBase como seam de teste via campo Base.
- arquivos: apps/api/analytics_ads.go, apps/api/analytics_spend.go, apps/api/analytics_instagram.go, apps/api/tracking.go, apps/api/internal/platform/meta (novo)

## [A2-graph-version-duas-envs] (fragil/media/P) Versão da Graph API definida por duas variáveis e com o padrão repetido
- evidência:
  - apps/api/tracking.go:52 GraphVersion lê META_GRAPH_VERSION; 56-58 padrão "v26.0"
  - apps/api/analytics_spend.go:61 MetaVersion lê META_ADS_GRAPH_VERSION; 70-72 padrão "v26.0" repetido
  - apps/api/analytics_instagram.go:121 o Instagram pega a versão emprestada de loadSpendConfig().MetaVersion
  - docs/tracking.md:201-202 documenta só META_ADS_GRAPH_VERSION
- impacto: Quando a Meta aposentar a v26, quem subir META_ADS_GRAPH_VERSION corrige Tráfego e Instagram, mas a CAPI continua na versão antiga e passa a falhar em silêncio: as conversões viram `failed` na TrackingEvent. Ou o contrário. Ninguém percebe que existem duas variáveis.
- ação: Uma variável só (META_GRAPH_VERSION, aceitando META_ADS_GRAPH_VERSION como alias legado e logando um aviso), lida uma vez em platform/meta.Config. Remover os dois padrões literais. Atualizar docs/tracking.md.
- arquivos: apps/api/tracking.go, apps/api/analytics_spend.go, apps/api/analytics_instagram.go, docs/tracking.md

## [A3-config-tokens-espalhados] (modelo-errado/media/M) Três tokens da Meta, configs acopladas e status de integração espalhado em cinco flags `configured`
- evidência:
  - apps/api/tracking.go:51 META_CAPI_ACCESS_TOKEN; apps/api/analytics_spend.go:59 META_ADS_ACCESS_TOKEN; apps/api/analytics_instagram.go:121-124 META_INSTAGRAM_ACCESS_TOKEN com fallback para o de anúncios
  - apps/api/analytics_instagram.go:193 e 235 listIGUsers chama loadSpendConfig().MetaAccount: o Instagram depende da config de investimento
  - apps/api/analytics_spend.go:152-176 logSpendConfig loga só Meta Ads e Google Ads; não loga Instagram, CAPI nem GA4 Data
  - Flags configured separadas: analytics.go:32 (meta/ga4 da CAPI/MP), analytics_spend.go:42, analytics_ads.go:49 (cat linha 157), analytics_instagram.go:83, internal/sitemetrics/site_metrics.go:72
  - apps/api/analytics_spend.go:55 envStr local, enquanto internal/platform/env/env.go só tem Int e tracking.go usa strings.TrimSpace(os.Getenv) direto
- impacto: Ninguém responde num lugar só se a Meta está ligada: 'Meta' quer dizer três coisas (CAPI, Ads, Instagram), cada tela mostra o próprio 'não configurado' e o log da subida omite metade. Trocar o token de anúncios muda o Instagram sem aviso, por causa do fallback.
- ação: platform/meta.Config com os campos Ads{Token, Account}, Instagram{Token, UserID} (fallback explícito e logado), CAPI{PixelID, Token, TestCode} e Version, carregado por uma função. Mover envStr para platform/env.Str. Um único logIntegrations() na subida cobrindo Meta Ads, Instagram, CAPI, GA4 MP, GA4 Data e Google Ads, só com nomes das variáveis que faltam. Opcional: GET /api/integrations/status com o mapa único, que as telas consultam em vez de cada relatório repetir configured.
- arquivos: apps/api/tracking.go, apps/api/analytics_spend.go, apps/api/analytics_instagram.go, apps/api/analytics.go, apps/api/internal/sitemetrics/site_metrics.go, apps/api/internal/platform/env/env.go

## [A4-cache-quatro-implementacoes] (duplicata/alta/M) Quatro caches TTL em memória escritos à mão, com regras diferentes
- evidência:
  - apps/api/analytics_spend.go:103-139 cachedSpend: genérico com callback; erro fica 1 min pelo truque de recuar o timestamp (130); zera tudo acima de 200 itens (133)
  - apps/api/analytics_ads.go (handleAnalyticsAds) adsMu/adsCache nas linhas 62-65; TTL escolhido no handler: spendTTL ou 1 min se Error; zera acima de 50; tudo inline no handler
  - apps/api/analytics_instagram.go:522-528 igCache e o cache global igAccounts; 536-559 cachedAccounts; 582-607 cachedInstagram com fresh=1; zera acima de 20 (602)
  - apps/api/internal/sitemetrics/site_metrics.go:41 TTL de 10 min (os outros usam 15); 396-445 siteCache sem cache de erro e sem limite
- variantes: cachedSpend é a melhor forma: função reutilizável com callback, já separada do handler. Preservar dos outros: a escolha explícita de TTL de erro (ads e Instagram; mais legível que o truque do timestamp), o fresh=1 do Instagram e do site-metrics, a chave incluindo a conta (spend e ads) e o contexto destacado com timeout (ads 60s, spend 45s).
- impacto: Cada tela reage diferente a falha e a carga. O GA4 fora do ar refaz a chamada a cada carregamento da Dashboard, porque o erro não é cacheado. Ads e Instagram têm a lógica de cache misturada com o handler, difícil de testar. O TTL muda entre telas sem motivo.
- ação: internal/platform/ttlcache: `Cache[T]` com `Get(key string, opts{TTL, ErrTTL, Fresh bool}, fetch func(ctx) (T, error)) (T, error, fetchedAt)`. Inclui singleflight (ver A5), limite de itens com despejo do mais antigo (não zerar tudo) e contexto destacado com timeout (o padrão atual 'o resultado vai para o cache mesmo que a aba feche'). Spend, ads, Instagram (conta, mídia e resumo separados, ver A11) e site-metrics passam a usá-lo. Um TTL padrão (15 min) e ErrTTL de 1 min para todos, com exceção documentada.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/analytics_instagram.go, apps/api/internal/sitemetrics/site_metrics.go, apps/api/internal/platform/ttlcache (novo)

## [A5-sem-singleflight] (bug/media/P) Pedidos iguais e simultâneos disparam leituras duplicadas nas plataformas
- evidência:
  - apps/api/analytics_spend.go:119-125 confere o cache, solta o lock e chama fetch() sem marcar 'em andamento'
  - apps/api/analytics_ads.go handleAnalyticsAds: lê adsCache, solta o lock e chama fetchMetaAds com contexto de 60s
  - apps/api/analytics_instagram.go:584-597 cachedInstagram: o mesmo padrão; 664 handleInstagramComments chama reportFor, que pode disparar um igRead em paralelo ao de handleInstagram
  - grep por singleflight no apps/api não encontra nada
- impacto: Duas abas, um duplo clique em 'atualizar' (fresh=1) ou um clique em comentários enquanto o relatório carrega fazem duas ou mais leituras completas, que no Instagram passam de 90 chamadas cada. Isso consome a cota da Meta (rate limit por app/conta) e faz as duas respostas demorarem.
- ação: Embutir golang.org/x/sync/singleflight (ou um map[key]*call próprio) no ttlcache de A4. Com fresh=1, o pedido entra no mesmo voo em andamento em vez de abrir outro.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/analytics_instagram.go, apps/api/internal/platform/ttlcache (novo)

## [A6-periodo-seis-parsers] (duplicata/alta/M) Período e datas lidos de seis jeitos, com dois fusos BRT e limites repetidos
- evidência:
  - apps/api/campaign_link_stats.go:91-117 parseStatsPeriod: BRT, fim exclusivo, corta no dia de hoje, máximo de 92 dias (maxStatDays 86), presets 7/14/28 (statDays 83)
  - apps/api/campaign_link_stats.go:41 `brt = time.FixedZone("BRT", -3h)` x internal/sitemetrics/site_metrics.go:211-214 time.LoadLocation("America/Sao_Paulo") com fallback
  - apps/api/analytics_spend.go:185-197 handleSpend: time.Parse em UTC, sem corte em hoje, limite de 37 meses; dateLayout declarado aqui (178) e usado pelo pacote todo
  - apps/api/analytics_ads.go handleAnalyticsAds (linhas 267-269): outro time.Parse, outro limite de 92 dias (metaAdsMaxDays, linha 57) e outra mensagem de erro
  - apps/api/analytics_instagram.go:113-118 igConfig.days() repete os presets 7/14/28; 637-646 reaproveita parseStatsPeriod e converte para meia-noite UTC; 491 igRead corta em now.UTC().Truncate(24h)
  - apps/api/analytics.go:90-95 tracking-health: days até 365, padrão 30, time.Now() do servidor
  - apps/api/internal/sitemetrics/site_metrics.go:210-241 siteRanges: enum month|30d|90d|year|all, sem from/to
- variantes: parseStatsPeriod é a melhor base: valida, usa BRT e fim exclusivo, corta no futuro e tem mensagens em pt-BR. Preservar: o limite de 37 meses da Meta (handleSpend 191-197), o corte 'até ontem' do Instagram (a Meta fecha o dia depois), o fatiamento em 30 dias do Instagram (igMaxSpan 111), o período anterior de mesmo tamanho e o 'mês até hoje contra o mesmo trecho do mês passado' de siteRanges (233-239).
- impacto: Cada tela valida o período de um jeito (limite, mensagem, fuso, inclusão de hoje) e a Dashboard nem aceita o calendário que Analytics e Tráfego usam. Mudar a regra, por exemplo o máximo de dias, exige caçar seis lugares.
- ação: internal/platform/period com `var BRT` (LoadLocation e fallback para FixedZone), `type Range{From, To time.Time}` (BRT, To exclusivo), `Parse(q url.Values, now, Opts{MaxDays, Presets []int, AllowToday, AllowFuture}) (Range, error)`, `Preset(name)` para month/30d/90d/year/all, e os métodos `Previous()`, `Days()`, `FromDate()`, `ToDateInclusive()`, `UTCDates()`, `Chunks(n)` (substitui o laço de igAccountSummary). dateLayout passa a ser period.Layout. Spend, ads, Instagram, tracking-health e site-metrics passam a usar Parse; site-metrics aceita também from/to.
- arquivos: apps/api/campaign_link_stats.go, apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/analytics_instagram.go, apps/api/analytics.go, apps/api/internal/sitemetrics/site_metrics.go, apps/api/internal/platform/period (novo)

## [A7-janelas-divergentes-entre-telas] (fragil/alta/M) O mesmo 'últimos N dias' cobre janelas diferentes em Links, Instagram, Pago e Dashboard
- evidência:
  - apps/api/campaign_link_stats.go:92 `today := brDay(now).AddDate(0, 0, 1)`: Links inclui hoje, em BRT
  - apps/api/analytics_instagram.go:491 `until := now.UTC().Truncate(24 * time.Hour)`: o Instagram exclui hoje e corta em UTC, então entre 21h e 24h BRT o 'ontem' UTC já é o dia corrente no Brasil
  - apps/api/analytics_spend.go:185-186 e analytics_ads.go:267-268 usam a data que o admin manda, calculada no fuso do navegador (apps/admin/src/features/traffic/lib/paidMedia.ts:99 isoDay com getDate() local)
  - apps/api/internal/sitemetrics/site_metrics.go:215-217 GA4 em America/Sao_Paulo, incluindo hoje
  - Comentários contraditórios: analytics_instagram.go:644 diz 'a Meta conta o dia pela meia-noite UTC', mas 400-401 diz 'meia-noite no fuso da conta' e 417 compensa com end.Add(-12h)
- impacto: Quem compara cliques de links, alcance do Instagram, investimento e visitas do GA4 'nos últimos 7 dias' vê números de janelas diferentes, com e sem hoje e com fusos distintos, e conclui que algo está quebrado. 🟡 HIPÓTESE: se a Meta fecha o dia do Instagram em outro fuso (o próprio código desconfia, por causa do -12h), mandar since/until em meia-noite UTC pega dias parciais nas pontas.
- ação: Com o pacote period (A6), definir uma política por fonte, explícita e testada: Links e GA4 incluem hoje; Meta Ads usa as datas da conta; Instagram vai até ontem. Todo relatório devolve `from`, `to` e `closedThrough` (último dia fechado), para a tela mostrar 'dados até dd/mm'. O admin manda sempre datas BRT, não do navegador. Validar com a Meta o fuso real do end_time dos insights do IG e corrigir o comentário errado.
- arquivos: apps/api/analytics_instagram.go, apps/api/campaign_link_stats.go, apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/internal/sitemetrics/site_metrics.go, apps/admin/src/features/traffic/lib/paidMedia.ts

## [A8-normalizacao-campanha-tres-regras] (bug/alta/M) Nome de campanha normalizado por três regras diferentes (API x Analytics x Tráfego Pago)
- evidência:
  - apps/api/connect_ingest.go:218-225 normalizeUTM na gravação: minúsculas, trim, espaço/+ vira '_'; MANTÉM acentos e pontuação
  - apps/admin/src/features/analytics/lib/spend.ts:22-24 campaignKey (casamento do gasto com utm_campaign): tira acento, espaço vira '_', remove tudo fora de [a-z0-9_-]
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:57-60 normalizeUTM do admin: cópia literal de campaignKey, com o comentário 'Mesma convenção da API (normalizeUTM)', o que é falso porque a API não tira acento
  - apps/admin/src/features/traffic/lib/paidJoin.ts:13-14 key: remove TODOS os separadores ([^a-z0-9]+ vira ''), com o comentário 'Mesma comparação da API para UTMs', também falso
  - apps/api/analytics_spend.go:28 o comentário diz que o admin casa campanha com utm_campaign 'pelo nome normalizado', mas a API não devolve chave nenhuma
- variantes: campaignKey (spend.ts:22) é a melhor regra de identidade: tira acento e segue a convenção dos links (docs/tracking.md). Da variante do paidJoin, preservar a tolerância a separadores ('-' x '_' x espaço): a chave canônica deve colapsar todos em '_'. Do normalizeUTM da API, preservar a regra de '+' virar separador (URL-encoded).
- impacto: A mesma campanha casa num lugar e não no outro. Campanha 'Black-Friday' na Meta com leads em utm_campaign=black_friday: paidJoin casa (vira 'blackfriday' nos dois lados), campaignKey não ('black-friday' ≠ 'black_friday'). Tráfego > Pago credita os leads ao anúncio, Analytics > Campanhas mostra 'gastou sem trazer lead'. Leads gravados com acento ('promoção') ficam diferentes dos links do admin ('promocao') nos relatórios por UTM da API (utmKey em campaign_links.go:84 compara cru).
- ação: Uma chave canônica só, em Go (internal/platform/text: `CampaignKey(s)`, sem acento, minúscula, separadores [\s+_-] colapsados em '_'), usada em normalizeUTM na gravação (com migração ou backfill das UTMs já gravadas) e devolvida como campo `key` em spendCampaign e adRow (campaignKey/adKey). O admin compara por esse campo e apaga campaignKey, o normalizeUTM duplicado e o key do paidJoin. Corrigir os dois comentários falsos.
- arquivos: apps/api/connect_ingest.go, apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/internal/platform/text/text.go, apps/admin/src/features/analytics/lib/spend.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/paidJoin.ts

## [A9-erro-plataforma-sem-tipo] (duplicata/media/P) Envelope de erro da Meta decodificado em três lugares, sem distinguir token expirado, permissão e rate limit; Google com dois tratamentos
- evidência:
  - apps/api/analytics_ads.go:79-95 (metaPages) struct anônima Error{Message, Code}
  - apps/api/analytics_spend.go:271-282 (metaSpend) a mesma struct anônima repetida
  - apps/api/analytics_instagram.go:131-134 graphError e 149-154 o terceiro parse
  - grep por 'Code ==', '190', 'OAuthException' e 'error_subcode' no apps/api: nenhum tratamento por código
  - apps/api/analytics_instagram.go (igRead, perto de 515) avisa sempre 'Confira se o token tem instagram_manage_insights', qualquer que seja a causa
  - apps/api/internal/sitemetrics/site_metrics.go:254-269 traduz o PERMISSION_DENIED do GA4 em mensagem acionável; apps/api/analytics_spend.go:383-388 (doJSON), usado pelo Google Ads, devolve 'HTTP 400: <300 chars de JSON cru>'
- variantes: igGet tem o melhor parse: tipo nomeado e checagem do envelope antes do status HTTP. ga4BatchRun tem a melhor mensagem ao usuário (diz o que fazer). Unir as duas coisas.
- impacto: Token vencido (190), permissão faltando (10/200), limite de chamadas (4/17/32/613) e versão aposentada aparecem todos como o texto cru da Meta, ou como um aviso errado no Instagram. Para o Google Ads o usuário vê JSON truncado. Ninguém sabe se deve trocar o token ou esperar.
- ação: Em platform/meta: `type Error struct{Code, Subcode int; Message string; Kind ErrKind}` com Kind ∈ {Auth, Permission, RateLimit, Version, Invalid, Other} e `UserMessage()` em pt-BR com a ação (renovar token, dar permissão X, aguardar). Em platform/google: o mesmo para status/reason do Google (reaproveitar a tradução do GA4 e aplicar ao Google Ads). As telas passam a receber `errorKind` além do texto.
- arquivos: apps/api/analytics_ads.go, apps/api/analytics_spend.go, apps/api/analytics_instagram.go, apps/api/internal/sitemetrics/site_metrics.go, apps/api/internal/platform/meta (novo), apps/api/internal/platform/google (novo)

## [A10-ig-erros-engolidos] (fragil/media/P) Insights do Instagram engolem qualquer erro e caem para listas menores de métricas
- evidência:
  - apps/api/analytics_instagram.go:340-374 igMetrics: `if err := igGet(...); err != nil { continue }` (349-351), qualquer erro (timeout, rate limit, token) é tratado como 'métrica não existe para esse tipo de post'
  - apps/api/analytics_instagram.go:393 tenta 3 listas por post, sequencialmente, para 30 posts (igMediaLimit 30, concorrência 6)
  - apps/api/analytics_instagram.go:402-420 igDailyReach devolve nil em qualquer erro
  - apps/api/analytics_instagram.go:459-470 igSummarySpan: got == nil vira o aviso genérico
- impacto: Num rate limit, o post aparece sem visualizações ou alcance como se a Meta não entregasse a métrica, e cada falha ainda gera mais duas chamadas (piora o limite). O gráfico diário some sem explicação.
- ação: igMetrics só cai para a próxima lista quando o erro é de métrica inválida (Graph code 100, via meta.Error.Kind == Invalid). Os outros erros interrompem e voltam para o relatório como Warning com a causa. Guardar por tipo de mídia qual lista funcionou (cache curto), para não testar três listas a cada post.
- arquivos: apps/api/analytics_instagram.go

## [A11-ig-cache-modelo-errado] (bug/media/M) Comentários do Instagram refazem a leitura inteira do período padrão; os posts são cacheados por período sem depender dele
- evidência:
  - apps/api/analytics_instagram.go:653-672 handleInstagramComments chama reportFor(c, account, false) (664) sem ler days/from/to, então c.Days=0 e From/To zero
  - apps/api/analytics_instagram.go:583 a chave `UserID|days()|From|To` vira 'id|28||', diferente da chave que a tela usou com período do calendário
  - apps/admin/src/features/traffic/lib/instagramApi.ts:26-29 o relatório manda from/to; os comentários mandam só media e account
  - apps/api/analytics_instagram.go:290-318 igReadMedia lê sempre os últimos 30 posts, independentemente do período, mas o resultado (com os insights de cada post) fica dentro do igReport cacheado por período
- impacto: Com período personalizado, o primeiro clique em comentários dispara uma leitura completa: perfil, 30 posts, até 90 chamadas de insights e dois resumos de período, até 60s, só para validar o ID do post. Cada troca de período relê os mesmos 30 posts e os insights deles.
- ação: Separar três entradas de cache: conta (perfil e lista de contas, por token), mídia (posts e insights, por conta) e resumo (por conta e período). handleInstagramComments valida o ID contra o cache de mídia da conta (ou, na falta dele, só lê a lista de mídia, sem insights).
- arquivos: apps/api/analytics_instagram.go

## [A12-spend-e-ads-mesma-fonte] (duplicata/media/M) Insights da Meta lidos duas vezes (campanha e anúncio), com 'cliques' de significados diferentes e campos mortos
- evidência:
  - apps/api/analytics_spend.go:242-293 metaSpend: insights level=campaign, campo `clicks` (todos os cliques, 246)
  - apps/api/analytics_ads.go metaAdRows (linhas 164-257): insights level=ad diários com `inline_link_clicks` (linha 171), gravados em Clicks (203) com o comentário 'cliques no link'
  - apps/api/analytics_spend.go:34-36 spendCampaign.Impressions e Clicks: no admin aparecem só no tipo (apps/admin/src/features/analytics/lib/spend.ts:8); nenhuma tela lê
  - Caches e paginadores separados: spendCache (analytics_spend.go:112-115) e adsCache (analytics_ads.go:62-65), com chaves diferentes para a mesma conta e o mesmo período
- variantes: metaAdRows é a mais completa (estrutura, criativo, ações, formato). metaSpend só precisa do agregado por campanha e cobre períodos longos (até 37 meses). Preservar esse alcance no leitor único, com level=campaign quando o período passar de 92 dias.
- impacto: Duas chamadas à mesma API e dois caches para o mesmo período. Se um dia a tela de Campanhas mostrar 'cliques', o número vai divergir do de Tráfego > Pago, porque os cliques de spend incluem cliques no perfil, curtidas etc. Payload inútil em toda resposta.
- ação: Um leitor de insights em platform/meta, `Insights(ctx, account, level, from, to, fields, timeIncrement)`, usado pelos dois handlers. Padronizar 'clicks' = inline_link_clicks em todos os níveis. Remover impressions/clicks de spendCampaign ou trocá-los pela mesma semântica. Avaliar derivar o gasto Meta por campanha das linhas de anúncio quando o período for ≤92 dias, para ter uma fonte e um cache só.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/admin/src/features/analytics/lib/spend.ts

## [A13-ads-estrutura-derruba-relatorio] (fragil/media/P) Falha ao ler a estrutura dos anúncios descarta os números de insights já lidos
- evidência:
  - apps/api/analytics_ads.go metaAdRows (laço de lotes nas linhas 222-240): `if err != nil { return nil, "", err }` depois que os rows de insights já foram montados
  - No mesmo arquivo (linhas 242-245), anúncio apagado é tratado com degradação: 'os números continuam, sem estrutura'
- impacto: Um erro passageiro num dos lotes de 50 anúncios (timeout, rate limit) deixa a tela de Tráfego > Pago vazia com erro, embora gasto, impressões e cliques estejam disponíveis. O código já sabe degradar para anúncio apagado.
- ação: Em erro de estrutura, devolver os rows sem estrutura (status PAUSED e formato padrão, como para anúncio apagado) e um Warning no adsReport. Cachear com o TTL de erro (1 min) para tentar de novo logo.
- arquivos: apps/api/analytics_ads.go

## [A14-google-oauth-e-http-clients] (duplicata/baixa/M) Três trocas de token Google e quatro clientes HTTP ad hoc; doJSON genérico mora no arquivo de spend
- evidência:
  - apps/api/analytics_spend.go:297-313 googleAccessToken (refresh token do Ads) sem cache: troca o token a cada falta de cache
  - apps/api/internal/sitemetrics/site_metrics.go:118-191 ga4AccessToken com cache até expirar (melhor)
  - apps/api/auth_google.go:104 exchangeCode com outro `&http.Client{Timeout: 10s}`
  - Clientes: spendHTTP (analytics_spend.go:84, usado também por Instagram e ads apesar do nome), trackingHTTP (tracking.go:247), ga4HTTP (site_metrics.go:160)
  - apps/api/analytics_spend.go:367-433 doJSON, redactURL, withoutQueryParam, atoi64 e toCentsStr são utilitários de plataforma; ga4BatchRun (site_metrics.go:245) usa http.NewRequest sem contexto e não os reaproveita
- variantes: ga4AccessToken é a melhor: cacheia, confere o e-mail da conta e renova um minuto antes de expirar. googleAccessToken só contribui com o grant refresh_token. doJSON é melhor que o tratamento inline do ga4BatchRun, porque redige a URL; da variante do GA4, preservar a tradução de PERMISSION_DENIED (ver A9).
- impacto: Utilitários de infraestrutura presos a uma feature: o Instagram depende de analytics_spend.go para fazer HTTP. O GA4 não respeita cancelamento nem timeout de contexto. O token do Google Ads é refeito sem necessidade.
- ação: internal/platform/google: interface `TokenSource` com duas implementações (RefreshToken para o Ads e ServiceAccountJWT para o GA4), ambas com o cache de ga4AccessToken. internal/platform/apiclient (ou httpx): `DoJSON(ctx, client, req, out)` com redactURL e limite de corpo, mais withoutQueryParam, atoi64 e toCentsStr. ga4BatchRun passa a receber ctx. Um cliente HTTP por plataforma, criado no pacote dela.
- arquivos: apps/api/analytics_spend.go, apps/api/internal/sitemetrics/site_metrics.go, apps/api/auth_google.go, apps/api/tracking.go, apps/api/internal/platform/google (novo), apps/api/internal/platform/httpx/httpx.go

## [A15-escopo-analytics-incoerente] (modelo-errado/media/P) Escopos de permissão: /api/analytics/* pede leads:read, /api/site-metrics pede analytics:read
- evidência:
  - apps/api/auth_scopes.go:197-198 `/api/analytics/` vira leads:read, com o comentário desatualizado 'só leitura de envios de conversão (analytics.go)', embora a rota cubra investimento, anúncios e Instagram
  - apps/api/auth_scopes.go:218-219 /api/site-metrics vira analytics:read
  - apps/api/auth_scopes.go:56 analytics:read descrito só como 'métricas do site (Google Analytics) na Dashboard'
- impacto: Quem tem analytics:read e não tem leads:read vê o GA4, mas não o investimento nem o Instagram. Quem tem leads:read para trabalhar o CRM vê gasto de mídia e insights do Instagram sem ter recebido permissão de relatórios. O modelo de permissão não reflete as telas.
- ação: Rotas de leitura de plataforma (spend, ads, instagram, site-metrics) passam para analytics:read. tracking-health fica em analytics:read ou leads:read, por decisão do dono. Atualizar a descrição do escopo para 'Ver relatórios de tráfego e mídia (GA4, Meta, Google Ads, Instagram)' e corrigir o comentário.
- arquivos: apps/api/auth_scopes.go

## [A16-uma-conta-de-anuncios] (modelo-errado/baixa/P) Uma conta de anúncios só, mas o modelo e a tela fingem várias; Tráfego Pago só cobre a Meta
- evidência:
  - apps/api/analytics_spend.go:60 META_AD_ACCOUNT_ID único; apps/api/analytics_ads.go (linha 165) consulta um único act_
  - apps/api/analytics_ads.go adRow (linhas 21-23) carrega AccountID e AccountName em toda linha
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx (o useMemo de accounts, após a linha 60) monta um filtro de conta a partir dos dados, que só pode ter uma
  - apps/api/analytics_spend.go:315-361 o Google Ads só existe em nível de campanha; não há leitura por anúncio para Tráfego > Pago
- impacto: O filtro de conta na tela nunca tem mais de uma opção (representação inútil) e cada linha repete o mesmo nome de conta. O investimento do Google aparece em Analytics, mas não em Tráfego > Pago, então a mesma pergunta ('quanto gastei') tem respostas diferentes conforme a tela.
- ação: Decidir: aceitar META_AD_ACCOUNT_IDS (lista), com cache por conta e o filtro fazendo sentido, ou tirar AccountID/AccountName das linhas (manter no cabeçalho do relatório) e remover o filtro. Registrar como lacuna o Google Ads por anúncio/grupo em Tráfego > Pago, ou deixar claro na tela que ela é só Meta.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/admin/src/features/traffic/pages/traffic/Paid.tsx

## [A17-ig-replies-e-listas-sem-paginacao] (fragil/baixa/P) Contagem de respostas e listas de contas do Instagram leem só a primeira página
- evidência:
  - apps/api/analytics_instagram.go:692 `replies{id}` e 701 `cm.Replies = int64(len(d.Replies.Data))`: conta só a primeira página do edge replies
  - apps/api/analytics_instagram.go:196, 212, 227 e 252 listas com limit 100/50 e sem seguir paging.next (me/accounts, me/businesses, edges de portfólio)
  - apps/api/analytics_instagram.go:177-187 uma chamada de perfil por conta, sequencial, dentro do mesmo contexto de 45s de cachedAccounts
- impacto: Comentários com muitas respostas mostram um número menor que o real. Portfólios com mais de 100 contas ou páginas perdem contas sem aviso. A listagem fica lenta com muitas contas.
- ação: Usar meta.Client.Pages (A1) nas listas. Nas respostas, 🟡 HIPÓTESE: verificar se o edge replies aceita summary/total_count; se não aceitar, paginar até um teto ou mostrar 'N+'. Paralelizar as leituras de perfil com o mesmo semáforo de igMediaInsights.
- arquivos: apps/api/analytics_instagram.go

## [A18-status-meta-colapsado] (fragil/baixa/P) Status efetivo da Meta reduzido a ACTIVE/PAUSED
- evidência:
  - apps/api/analytics_ads.go activeOrPaused (linhas 157-162): qualquer valor diferente de ACTIVE vira PAUSED (DELETED, ARCHIVED, WITH_ISSUES, PENDING_REVIEW, DISAPPROVED, CAMPAIGN_PAUSED, ADSET_PAUSED, IN_PROCESS)
- impacto: Anúncio reprovado ou com problema aparece como 'pausado', e quem gerencia não vê que precisa agir. A tela tem os dados, mas a API joga fora.
- ação: Mapear para um enum pequeno e explícito (active, paused, review, rejected, issue, archived), devolvendo também o valor bruto (statusRaw) para tooltip. O admin ajusta a tipagem Status em paidMedia.ts.
- arquivos: apps/api/analytics_ads.go, apps/admin/src/features/traffic/lib/paidMedia.ts


# auditar:admin-ui-shared

O admin tem um núcleo compartilhado pequeno: shared/lib/format.ts (moeda e data), shared/components/ui.tsx (CustomSelect, Tabs, ErrorBanner, EmptyState, SidePanel), LoadingState e api/http.ts. Quase tudo o que as telas de dados precisam (KPI com variação, tabela ordenável, miniatura, logo de rede, seletor de período, formatação de %, variação e centavos) foi escrito de novo dentro de cada feature. Tráfego importa peças de Analytics (Segmented, Section, BrandLogo, TrendChart, analytics.css) e do Dashboard (Delta, que mora num módulo de 545 linhas). Os helpers int/pct/signed/toneOf aparecem copiados em 3 arquivos do Tráfego, e com casas decimais diferentes em Analytics, no Pago e no Dashboard. Por isso a mesma métrica ("Clique → lead", "% de variação") sai diferente de uma tela para outra, e a variação "+0%" aparece pintada de verde. Há 4 seletores de período com 4 tipos `Period` incompatíveis e duas definições de "hoje" (fuso fixo do Brasil contra o fuso do navegador). Há 4 jeitos de mostrar miniatura de mídia, e alguns não tratam a falha da imagem. Há 3 jeitos de resolver o logo de uma rede: a foto cadastrada para uma rede própria aparece no Tráfego mas não no Analytics. Também conferi a premissa da tarefa: não existe um Segmented 7/14/28 no Analytics. O Analytics usa um <select> nativo com PERIODS do Dashboard (Este mês, 30d, 90d, Este ano, Tudo). No geral as telas resolvem o problema do usuário, mas a mesma regra muda de tela para tela e o acoplamento entre features é alto. A proposta é criar shared/lib/format.ts (números), shared/lib/period.ts, shared/lib/useResource.ts, shared/api/http.ts com timeout e shared/components/data/* (MetricTabs, Delta, SortHeader, MediaThumb, NetworkLogo, PeriodPicker, ChartFallback). Assim cada regra fica num lugar só.

## [A1-num-format] (duplicata/media/M) Helpers int/pct/signed/toneOf copiados e com precisão divergente entre telas
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx:10-18 — int, pct (1 casa), signed, toneOf locais
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:38-39,46-51 — int (null→'—'), pct, signed, toneOf idênticos aos de ChannelCreatives
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:14-15 — int e pct de novo
  - apps/admin/src/features/analytics/components/format.ts:5 — pct com 1 casa só abaixo de 10% (v<0.1?1:0)
  - apps/admin/src/features/traffic/pages/traffic/paidFormat.ts:7 — pct com 2 casas abaixo de 10%
  - apps/admin/src/features/dashboard/components/widgets.tsx:81 percent (0 casas), :185 signedPct, :275 intPt, :311 % inline
  - apps/admin/src/features/dashboard/components/ChartView.tsx:19,32 — int (Intl) e pct; FunnelShape.tsx:25 pct = Math.round
  - apps/admin/src/features/dashboard/components/AnalyticsChartGallery.tsx:65 — `pct` que recebe valor já em % (não fração), mesmo nome com semântica diferente
- variantes: Melhor: analytics/components/format.ts, que tem precisão adaptativa, `share` com base mínima e `times`, e paidFormat.show, que formata por tipo de métrica (kind). Preservar do Tráfego/Instagram o null/undefined → '—' em int. Preservar de signed o sinal '−' tipográfico e o '0%' sem sinal. Preservar de ChartView o `fmt` por unidade ('dias').
- impacto: A mesma taxa aparece com casas diferentes conforme a tela: 0,125 vira '12,5%' no Tráfego e '13%' no Analytics; no Pago 0,05 vira '5%' com 2 casas e no Dashboard '5%' sem casas. Quem mantém precisa lembrar qual cópia editar, e o `pct` da galeria recebe a unidade errada se for reaproveitado.
- ação: Criar em shared/lib/format.ts: formatInt(v: number|null|undefined) (null→'—'), formatPct(ratio|null, {adaptive?}) com a regra adaptativa de analytics/format.ts (1 casa abaixo de 10%) como padrão, formatSignedPct(c) com o '−' tipográfico, formatTimes e toneOfChange (ver A2). paidFormat.show passa a delegar a essas funções. Apagar as cópias locais de ChannelCreatives, OrganicOverview, Instagram, widgets (percent, signedPct, intPt), ChartView e FunnelShape. Renomear o pct da galeria para formatGrowthPct ou fazê-lo receber fração.
- arquivos: apps/admin/src/shared/lib/format.ts, apps/admin/src/features/analytics/components/format.ts, apps/admin/src/features/traffic/pages/traffic/paidFormat.ts, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/components/ChartView.tsx, apps/admin/src/features/dashboard/components/FunnelShape.tsx, apps/admin/src/features/dashboard/components/AnalyticsChartGallery.tsx

## [A2-variacao-tom] (bug/media/P) Variação calculada 3 vezes e tom (verde/vermelho) incoerente com o número mostrado
- evidência:
  - apps/admin/src/features/traffic/lib/organicCompare.ts:52-55 — change(current, previous) aceita undefined
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:278 — deltaPct(cur, prev), mesma fórmula
  - apps/admin/src/features/dashboard/components/widgets.tsx:276 — ratio(cur, prev|undefined), terceira cópia
  - apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx:13-18 e OrganicOverview.tsx:46-51 — signed arredonda para inteiro, mas toneOf usa c>0 exato
  - apps/admin/src/features/dashboard/components/widgets.tsx:185-191 — Delta usa limiar ±0,0005 mas signedPct também arredonda para inteiro
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:242 — linha de Total mostra a variação sem data-tone, as linhas acima têm
- variantes: change (organicCompare) é a melhor: trata undefined e previous<=0. O Delta do Dashboard é o melhor componente: tem seta, texto de 'Sem base' e 'Sem comparação em Tudo'. Isso precisa ser preservado e também usado nas células de tabela do Tráfego.
- impacto: Uma variação de +0,4% aparece como '+0%' pintado de verde na tabela de canais e nos lugares (toneOf → 'up'). No Delta, +0,3% aparece como '+0%' com seta para cima. O usuário lê crescimento onde não há. Cada tela compara com uma função diferente.
- ação: Uma função só, changeRatio(cur, prev): number|null, em shared/lib/metrics.ts (base: organicCompare.change, que aceita undefined). Um toneOfChange(c) que decide o tom pelo valor ARREDONDADO que vai para a tela (Math.round(c*100) === 0 → neutro). Mover Delta de dashboard/components/widgets.tsx para shared/components/data/Delta.tsx e criar um <ChangeCell> para as tabelas (texto + data-tone), usado inclusive no tfoot.
- arquivos: apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/analytics/pages/analytics/Overview.tsx

## [A3-conversao-regra] (fragil/media/P) 'Clique → lead' tem duas regras: sem base mínima no Tráfego, com MIN_BASE=5 no Analytics
- evidência:
  - apps/admin/src/features/traffic/lib/organicCompare.ts:41 — conversion = leads/clicks para qualquer base
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:12,53 — rate só devolve número com base >= 5
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:224 e ChannelCreatives.tsx:73 — pct(conversion(...))
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:151 — pct(rate(l.leads, l.clicks)) com o mesmo rótulo 'Clique → lead'
- variantes: rate+share do Analytics é a regra mais honesta (mostra '1 de 3' abaixo da base). Preservar do Tráfego a exibição do número mesmo com pouca base, porque a equipe quer ver o link novo. O merge mostra '1 de 2' ou o % com o aviso.
- impacto: Um link com 2 cliques e 1 lead aparece com '50%' no Tráfego > Geral e com '—' no Analytics > Campanhas, sob o mesmo rótulo. As telas não batem, e a regra estatística (não concluir com base pequena) vale numa tela e na outra não.
- ação: Uma função clickToLead(clicks, leads) em shared/lib/metrics.ts, que devolve {value, reliable}: mostra o número e marca como pouco confiável abaixo de MIN_BASE (tooltip SMALL), em vez de esconder num lugar e mostrar no outro. MIN_BASE sai de acquisitionMetrics para o mesmo módulo.
- arquivos: apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/analytics/components/format.ts, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx

## [A4-links-no-analytics] (modelo-errado/media/M) Tabela 'Links orgânicos' no Analytics duplica o Tráfego > Geral, ignora o período e manda para a aba errada
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:140-158 — tabela de links 'desde a criação', dentro de uma página em que tudo segue o período do cabeçalho
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:147 — logo por providerOfSource(...) ?? '' (sem a foto do lugar cadastrado)
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:157 — 'Criar criativo' navega para '/trafego' (Geral), mas o cadastro fica em '/trafego/links' (OrganicOverview.tsx:187 usa '/trafego/links')
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:101-102,164-166 — o Tráfego já tem cliques e leads por período (loadLinkStats + inPeriod) e por canal/lugar
- impacto: Os mesmos cliques e leads de link aparecem em duas telas com escopos diferentes (total desde a criação contra período), com regras de conversão diferentes (A3) e logos diferentes (A6). O botão leva para a aba sem o formulário.
- ação: Trocar a seção por um card-resumo que reaproveita loadLinkStats(período do Analytics) + byNetwork de organicCompare, com link para /trafego/links. Ou remover a seção e deixar só o atalho. Se a tabela ficar, ela usa os mesmos módulos do Tráfego (NetworkLogo, clickToLead, período).
- arquivos: apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/traffic/lib/organicCompare.ts

## [A5-links-erro-vira-vazio] (bug/media/P) Falha ao ler os links no Analytics vira 'Nenhum link criado'
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:38 — listLinks().then(setLinks).catch(() => setLinks([]))
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:157 — com lista vazia mostra 'Nenhum link criado. Cada post ganha um link curto…'
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:60,157 — o Tempo real trata o mesmo caso com linksFailed e uma mensagem própria
- impacto: Sem permissão ou com a API fora, o usuário lê que não criou nenhum link e é induzido a criar de novo. O erro some.
- ação: Guardar linksError em useAcquisition (ou usar o useResource de A12) e mostrar ErrorBanner com retry na seção, como o Realtime já faz.
- arquivos: apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx

## [A6-logo-rede] (duplicata/media/M) Três resoluções de logo de rede; a foto da rede cadastrada some no Analytics
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:26-30 — logoOf: marca → foto do lugar (networkImage) → iniciais, com override de imagem
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:214-216 — o mesmo ternário reescrito inline, sem o override
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:147 e Realtime.tsx:159 — <BrandLogo provider={providerOfSource(src) ?? ''}>, sem foto do lugar
  - apps/admin/src/features/analytics/components/SourceLogo.tsx:9-11 — BrandLogo é só ProviderLogo com PROVIDER_LOGO[provider]; ChannelLogo :14-24 resolve por chave de canal e cai num ícone neutro (Megaphone) para org_<rede própria>
  - apps/admin/src/features/access/components/ProviderLogo.tsx:2,13 — primitivo genérico morando na feature de acesso MCP e importando initials de crm/lib/people
- variantes: Melhor: logoOf do Organic.tsx, a única com a cadeia completa marca → foto cadastrada → iniciais. Preservar do ChannelLogo o favicon do domínio do projeto conectado e os ícones neutros por canal sem dono (outbound, busca, e-mail, direto).
- impacto: Uma rede própria (ex.: Telegram com foto enviada em 'Cadastrar lugar') mostra a foto no Tráfego e as iniciais ou um megafone no Analytics. Quem adiciona uma rede precisa mexer em três lugares. Tráfego e Analytics dependem de um componente da feature Acesso.
- ação: Mover ProviderLogo para shared/components/ProviderLogo.tsx, com initials em shared/lib. Em brandLogos.ts, criar resolveNetworkLogo({source|channelKey, image?, places?}) que devolve {logoUri|domain|icon}. Criar shared/components/data/NetworkLogo.tsx, que substitui logoOf, o ternário do OrganicOverview, os BrandLogo com '' e o ChannelLogo (que passa a receber a lista de lugares para achar a foto). BrandLogo fica como alias fino ou é apagado.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/analytics/components/SourceLogo.tsx, apps/admin/src/features/analytics/lib/brandLogos.ts, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/analytics/pages/analytics/Realtime.tsx, apps/admin/src/features/access/components/ProviderLogo.tsx, apps/admin/src/features/traffic/lib/placeRules.ts

## [A7-midia-miniatura] (duplicata/media/M) Quatro implementações de miniatura de mídia, algumas sem tratar falha de imagem
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:41-50 — Media (estado failed, texto '<formato> sem imagem', classe tr-media)
  - apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx:20-29 — Thumb, quase igual a Media, com 'Links sem peça' para creative null (classe og-card-media)
  - apps/admin/src/features/traffic/pages/traffic/PaidCreatives.tsx:81-84 e Instagram.tsx:144-147 — tr-thumb com ícone por formato e onError mutando o DOM (e.currentTarget.hidden = true)
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:273 — <img src={p.thumbnail}> sem onError e sem referrerPolicy, enquanto Instagram.tsx:146 usa referrerPolicy='no-referrer' para a mesma URL
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:78 (ig-avatar) e :184 (ig-cover) — <img> sem fallback em caso de erro
  - apps/admin/src/features/traffic/pages/traffic/traffic.css:11-13,104-108,156,201 — .tr-media, .og-card-media, .og-post img e .tr-thumb (este definido duas vezes, linhas 104-105 e 108)
- variantes: Media/Thumb (estado React) são melhores que o onError que muta o DOM. Preservar do tr-thumb o ícone de formato visível quando não há imagem. Preservar de Thumb o caso creative=null ('Links sem peça'). Preservar de Media o data-format, que dá o aspect-ratio por formato.
- impacto: Se a imagem falhar, o comportamento muda conforme a tela: texto de fallback, ícone, imagem quebrada ou nada. Em 'Posts do período' a mesma miniatura do Instagram é pedida sem no-referrer, ao contrário da aba Instagram. Quatro CSS fazem a mesma caixa.
- ação: Criar shared/components/data/MediaThumb.tsx: {src?, fallback: ReactNode (texto ou ícone), variant: 'card'|'row'|'cover'|'avatar', alt?}. Ele controla o estado failed (como Media/Thumb), sempre aplica loading='lazy' e referrerPolicy='no-referrer', e mostra o fallback por cima do ícone (como o tr-thumb). Substituir Media, Thumb, os tr-thumb, og-post, ig-avatar e ig-cover. Juntar o CSS numa classe .media-thumb com modificadores.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/PaidCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/traffic.css

## [A8-seletor-periodo] (duplicata/alta/G) Quatro seletores de período, quatro tipos `Period` incompatíveis e quatro padrões
- evidência:
  - apps/admin/src/features/dashboard/pages/Dashboard.tsx:49,231-235 — chips com PERIODS (salesMetrics.ts:7-15: month/30d/90d/year/all), padrão 'month'
  - apps/admin/src/features/analytics/pages/Analytics.tsx:52-57 — <select> nativo com os mesmos PERIODS; useAcquisition.ts:28 padrão '90d' (não há Segmented 7/14/28 no Analytics)
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:33,74-76 — CustomSelect com PAID_PERIODS (paidMedia.ts:94-97: today/yesterday/7d/14d/30d/90d), padrão '30d'
  - apps/admin/src/features/traffic/pages/traffic/PeriodPicker.tsx:11-109 + traffic/lib/period.ts:14 — calendário com atalhos, intervalo livre, MAX_DAYS=92; OrganicOverview.tsx:63 padrão 28 dias
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:247-257 — periodWindows (período anterior por mês/ano de calendário) só para o tipo do Dashboard
- variantes: Melhor: PeriodPicker + traffic/lib/period.ts (funções puras testadas em tests/period.test.ts, intervalo livre, limite e texto de comparação). Preservar de PERIODS os atalhos 'Este ano' e 'Tudo' (período aberto, sem comparação). Preservar de PAID_PERIODS 'Hoje' e 'Ontem'. Preservar de periodWindows a comparação por mês e ano de calendário.
- impacto: Ao ir do Analytics para o Tráfego o usuário perde o período e encontra outro controle, outras opções e outro padrão. O Pago não tem intervalo personalizado nem 'Este mês'. O Analytics não tem 7/14 dias nem intervalo livre. O <select> nativo do Analytics destoa do CustomSelect do resto. Cada tela calcula o período anterior de um jeito.
- ação: Criar shared/lib/period.ts (a partir de traffic/lib/period.ts) com Period = {from,to} e presets(today, {include: ['today','yesterday','7','14','28','30','90','month','lastMonth','year','all']}) parametrizáveis. Incluir previousOf(period, rule: 'same-length'|'calendar'), que absorve periodWindows. Mover PeriodPicker para shared/components/PeriodPicker.tsx com a prop presets. Usar nas 4 telas e, opcionalmente, guardar o período escolhido num store compartilhado ou na URL.
- arquivos: apps/admin/src/features/traffic/lib/period.ts, apps/admin/src/features/traffic/pages/traffic/PeriodPicker.tsx, apps/admin/src/features/traffic/lib/paidMedia.ts, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/dashboard/lib/salesMetrics.ts, apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/pages/Dashboard.tsx, apps/admin/src/features/analytics/pages/Analytics.tsx, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts

## [A9-hoje-fuso] (fragil/baixa/P) Duas definições de 'hoje': fuso fixo do Brasil contra fuso do navegador
- evidência:
  - apps/admin/src/features/traffic/lib/period.ts:24 — todayBR = agora − 3h (UTC−3 fixo)
  - apps/admin/src/features/traffic/lib/paidMedia.ts:99-107 — isoDay/periodDays com a data local do navegador
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:21 — ymd local para a janela de investimento
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:247-250 — periodWindows com o `now` local
- impacto: Com o navegador fora do horário de Brasília (viagem ou máquina em UTC), 'Últimos 7 dias' do Pago e do Orgânico cobrem dias diferentes, e os números não batem entre as abas da mesma tela de Tráfego.
- ação: Uma fonte só para 'hoje' e 'dia AAAA-MM-DD' (todayBR/dayKey) em shared/lib/period.ts, usada por paidMedia, useAcquisition e periodWindows. Se a regra for o dia da conta de anúncio, documentar e expor isso como parâmetro, não como acaso do navegador.
- arquivos: apps/admin/src/features/traffic/lib/period.ts, apps/admin/src/features/traffic/lib/paidMedia.ts, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/dashboard/lib/commercialMetrics.ts

## [A10-kpi-strip] (duplicata/media/M) Faixa de KPIs com quatro representações (an-metric, tr-summary, StatCard, dash-hero)
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:53-60 — botões an-metric (role=tab) com valor + Delta que trocam o gráfico
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:156-166 — a mesma marcação an-metrics copiada, com estados extras ('Lendo o Instagram', 'A Meta dá até 30 dias')
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:86-94 e Instagram.tsx:101-108 — <dl className='tr-summary'> com título e linha extra
  - apps/admin/src/shared/components/ui.tsx:210-218 — StatCard; widgets.tsx:222-228 — dash-hero com Delta e Spark
- variantes: Melhor: as abas an-metric do OrganicOverview, que já tratam carregando, sem dados e limite da API. Preservar de tr-summary a linha secundária (ex.: 'Margem' abaixo de 'Lucro', 'CPL' abaixo de 'Leads').
- impacto: Quatro estilos de cartão-número para o mesmo conceito. O Pago e o Instagram não têm variação contra o período anterior porque o componente deles não suporta. Mudar a aparência dos KPIs exige mexer em quatro marcações.
- ação: shared/components/data/MetricTabs.tsx ({metrics: {id,label,value,prev?,state?}[], chosen, onChoose}), extraído de Overview/OrganicOverview com o Delta de A2. StatCard ganha `delta` e `extra`, e substitui tr-summary e o card do hero. Os textos de estado do OrganicOverview viram a prop `state`.
- arquivos: apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/shared/components/ui.tsx, apps/admin/src/features/dashboard/components/widgets.tsx

## [A11-acoplamento-features] (fragil/media/M) Tráfego depende de componentes e CSS de Analytics e de Dashboard
- evidência:
  - apps/admin/src/features/traffic/pages/Traffic.tsx:7 — import '../../analytics/pages/analytics/analytics.css' para ter an-table, an-num, an-panel, an-seg
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:15-22 — BrandLogo, Section, TrendChart (analytics) e Delta de dashboard/components/widgets.tsx
  - apps/admin/src/features/traffic/pages/traffic/PaidCampaigns.tsx:5-6, PaidCreatives.tsx:6-7, Instagram.tsx:4-5 — Segmented e BrandLogo de analytics
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:8 — Delta importado do módulo de widgets (545 linhas, com catálogo e lazy imports da galeria)
- impacto: Mudar o CSS ou um componente do Analytics quebra o Tráfego sem aviso. Importar Delta puxa o módulo inteiro do catálogo de widgets para outros pontos do app. As dependências apontam entre features em vez de para shared.
- ação: Criar shared/components/data/ com Segmented, Section, Card, BarList (hoje em analytics/components/parts.tsx), Delta, TrendChart, MetricTabs, NetworkLogo e MediaThumb. Mover as classes genéricas (an-table, an-num, an-seg, an-panel, an-metric, an-card) para um data.css em shared, importado uma vez no app. Analytics e Tráfego passam a importar só de shared.
- arquivos: apps/admin/src/features/traffic/pages/Traffic.tsx, apps/admin/src/features/analytics/components/parts.tsx, apps/admin/src/features/analytics/components/TrendChart.tsx, apps/admin/src/features/analytics/components/SourceLogo.tsx, apps/admin/src/features/analytics/pages/analytics/analytics.css, apps/admin/src/features/dashboard/components/widgets.tsx

## [A12-async-estado] (duplicata/media/M) Padrão de carregamento {key, report, error} + flag `live` reescrito em cada tela
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:36-49 — loaded {key, report, error}, requestKey e attempt
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:34-57 — o mesmo, mantendo o relatório anterior enquanto carrega (linha 50)
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:72-93 — três useEffect com `live`, igLoaded {key, report}
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:170-179 — PostPanel com {id, list, error}
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:53-59 — spend com `live`; :38 sem tratar erro (A5)
  - mensagens de fallback divergentes: Organic.tsx:32 'Erro desconhecido.' contra 'erro' em minúscula em Paid.tsx:43, Instagram.tsx:44, OrganicOverview.tsx:76, Realtime.tsx:69
- variantes: Melhor: Instagram.tsx, que usa chave por requisição, mantém o dado anterior durante a troca de conta e tem retry. Preservar do OrganicOverview a regra de 'complemento' (o Instagram falhar não derruba a página).
- impacto: Cada tela reimplementa cancelamento, retry, descarte de resposta velha e mensagem de erro, com detalhes diferentes. O usuário pode ver o texto cru 'erro'. Um esquecimento (como em A5) esconde a falha.
- ação: shared/lib/useResource.ts: useResource(key, loader, {keepPrevious?}) → {data, error, loading, stale, reload}, com o guard de chave e o cancelamento. errorMessage(e, fallback) em shared/lib, com o texto amigável. Migrar Paid, Instagram, PostPanel, OrganicOverview e useAcquisition.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/analytics/pages/analytics/Realtime.tsx

## [A13-http-bypass] (duplicata/media/M) Leitura de erro, timeout e paginação da API reimplementados fora de shared/api/http.ts
- evidência:
  - apps/admin/src/shared/api/http.ts:1-3 — 'Toda chamada passa por aqui'; request() e errorOf() já existem
  - apps/admin/src/features/analytics/lib/analyticsApi.ts:12-18,23-29,36-44 — três cópias do parse de {error}; timeout de 75 s em loadAds
  - apps/admin/src/features/traffic/lib/instagramApi.ts:6-16 — getJSON com timeout e parse de erro próprios
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:95-99,115-119,121-127 — fetch cru com credentials
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:23-33 — fetchLeads paginado por X-Total-Count com fetch cru, cópia de crmSync.ts:66-76 (fetchAll)
- variantes: Melhor: http.ts (request/errorOf). Preservar de loadAds e getJSON o timeout com mensagem orientando o usuário ('escolha um período menor').
- impacto: Mudanças de autenticação, cabeçalho ou formato de erro precisam ser repetidas em cada lib. O timeout e a mensagem 'A API não respondeu.' estão em três lugares com textos diferentes.
- ação: Adicionar timeoutMs (com a mensagem de timeout) a request() e criar fetchAllPages<T>(path) em shared/api/http.ts. analyticsApi, instagramApi, campaignLinks e Realtime passam a usar request/fetchAllPages. crmSync também usa fetchAllPages.
- arquivos: apps/admin/src/shared/api/http.ts, apps/admin/src/features/analytics/lib/analyticsApi.ts, apps/admin/src/features/traffic/lib/instagramApi.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/analytics/pages/analytics/Realtime.tsx, apps/admin/src/features/crm/lib/crmSync.ts

## [A14-tabela-ordenavel] (duplicata/baixa/P) Cabeçalho ordenável e comparador 'nulos no fim' escritos três vezes
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/PaidCampaigns.tsx:68,80-84 — comparador null-last, sortButton e sorted (aria-sort)
  - apps/admin/src/features/traffic/pages/traffic/PaidCreatives.tsx:36-40,64-70 — o mesmo comparador e o mesmo botão inline
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:122-133 — dois cabeçalhos inline com a mesma lógica de alternar desc
- variantes: Melhor: PaidCampaigns, que tem aria-sort por coluna, regra 'nome começa asc' e coluna não-métrica (budget).
- impacto: O comportamento de ordenação (primeiro clique desc, nulos no fim, aria-sort) pode divergir entre tabelas vizinhas, e cada tabela nova copia o código de novo.
- ação: shared/components/data/SortHeader.tsx + useSort<T>(initial, {firstDesc}) + compareNullsLast(a, b, desc) em shared/lib. As três tabelas passam a usá-los.
- arquivos: apps/admin/src/features/traffic/pages/traffic/PaidCampaigns.tsx, apps/admin/src/features/traffic/pages/traffic/PaidCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx

## [A15-dismiss-hook] (duplicata/baixa/P) Fechar ao clicar fora / Esc reimplementado em cada popover
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/PeriodPicker.tsx:28-35 — mousedown + Escape
  - apps/admin/src/features/traffic/pages/traffic/PaidCampaigns.tsx:45-52 — mousedown + Escape
  - apps/admin/src/shared/components/ui.tsx:17-25 (CustomSelect, sem Esc) e :114 (InfoPop)
  - apps/admin/src/shared/components/ColumnPicker.tsx:25, NotificationBell.tsx:37, ViewSettingsPopover.tsx:37 — mais cópias
- impacto: Alguns popovers fecham com Esc e outros não (o CustomSelect não fecha). A acessibilidade fica inconsistente.
- ação: shared/lib/useDismiss(ref, open, onClose), com mousedown fora + Escape, aplicado a todos.
- arquivos: apps/admin/src/shared/components/ui.tsx, apps/admin/src/features/traffic/pages/traffic/PeriodPicker.tsx, apps/admin/src/features/traffic/pages/traffic/PaidCampaigns.tsx, apps/admin/src/shared/components/ColumnPicker.tsx, apps/admin/src/shared/components/NotificationBell.tsx, apps/admin/src/shared/components/ViewSettingsPopover.tsx

## [A16-loading-vazio] (duplicata/baixa/P) Fallbacks de carregamento e estados vazios feitos à mão ao lado de LoadingState/EmptyState
- evidência:
  - apps/admin/src/features/dashboard/components/widgets.tsx:158,433,512, ChartWidget.tsx:38, DashboardDemo.tsx:13 — <div className='page-loading'>Carregando gráfico…</div> (5 cópias)
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:62, Campaigns.tsx:129, OrganicOverview.tsx:168 — <div className='an-chart-wait' /> (fallback vazio, outro padrão)
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:193 — 'Lendo os comentários…' em <p className='tr-hint' role='status'>, em vez de LoadingState compact
  - Vazios: EmptyState (ui.tsx:250), .an-none (analytics.css:47), .an-empty (:138), .og-cards-empty (traffic.css:214), <tr><td colSpan> em PaidCampaigns.tsx:192, PaidCreatives.tsx:98, Instagram.tsx:158
- variantes: LoadingState é o melhor: mensagens em sequência, role=status e modo compact. O an-chart-wait tem uma qualidade a preservar: reservar a altura do gráfico para a página não pular.
- impacto: Carregar um gráfico mostra texto no Dashboard e um bloco vazio no Analytics e no Tráfego. Vazio e erro têm cinco aparências. O padrão 'LoadingState' anunciado no commit 51f7fa8 não chegou aos Suspense nem aos painéis.
- ação: shared/components/ChartFallback.tsx (reserva a altura e usa LoadingState compact) para todo Suspense de gráfico. EmptyState ganha variant='inline' (substitui an-none, an-empty e og-cards-empty) e há um <TableEmptyRow colSpan>. Migrar o 'Lendo os comentários…' para LoadingState compact.
- arquivos: apps/admin/src/shared/components/LoadingState.tsx, apps/admin/src/shared/components/ui.tsx, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/components/ChartWidget.tsx, apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx

## [A17-centavos-moeda] (duplicata/baixa/P) Centavos → R$ convertido de três jeitos e dois formatadores compactos diferentes
- evidência:
  - apps/admin/src/features/analytics/components/format.ts:4 — money(cents) = formatCurrency(round(cents)/100)
  - apps/admin/src/features/traffic/pages/traffic/paidFormat.ts:6 — show(v,'money') repete a mesma conversão
  - apps/admin/src/features/dashboard/components/widgets.tsx:222-224,372-379,426,440,446,457 — formatCurrency(x/100) inline, cerca de 12 vezes
  - apps/admin/src/features/analytics/components/format.ts:11-12 — compact com Intl notation 'compact'; ChartView.tsx:24-28 — axis próprio com 'mil'/'mi'
- impacto: A convenção 'campo *Cents' depende de cada chamador lembrar do /100. Um esquecimento mostra um valor 100× maior. Eixos de gráfico de dinheiro saem 'R$ 1,2 mil' no Dashboard e 'R$ 1,2 mil' com outro arredondamento ou símbolo no Analytics.
- ação: formatCents(cents) e formatCompact(v, {money, cents}) em shared/lib/format.ts. money, show('money') e os inline do Dashboard passam a chamar formatCents. ChartView e TrendChart usam o mesmo formatCompact.
- arquivos: apps/admin/src/shared/lib/format.ts, apps/admin/src/features/analytics/components/format.ts, apps/admin/src/features/traffic/pages/traffic/paidFormat.ts, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/components/ChartView.tsx, apps/admin/src/features/analytics/components/TrendChart.tsx

## [A18-datas-curtas] (duplicata/baixa/P) Datas curtas formatadas inline com resultados diferentes ('12 nov.' vs '12 nov' vs '12/11')
- evidência:
  - apps/admin/src/features/analytics/components/format.ts:13 — dayLabel tira o ponto ('12 nov')
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:16-17 — day e short mantêm o ponto ('12 de nov.')
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:41-43 — at, short ('12/11'), dayBefore; :274 toLocaleDateString inline nos posts
  - apps/admin/src/features/traffic/lib/period.ts:61 — fmt próprio; apps/admin/src/shared/lib/format.ts:46-61 formatDate/formatDateTime já tratam o fuso de 'AAAA-MM-DD'
- impacto: A mesma data aparece em três formatos na mesma área (Tráfego). A correção de fuso de 'AAAA-MM-DD', que já existe em formatDate, é refeita à mão com T12:00:00 em vários lugares.
- ação: Adicionar formatDayShort(iso|ms) e formatDayNumeric(iso) a shared/lib/format.ts, reaproveitando o parse local de formatDate. Remover day, short, at e dayLabel locais.
- arquivos: apps/admin/src/shared/lib/format.ts, apps/admin/src/features/analytics/components/format.ts, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/lib/period.ts

## [A19-labels-erro-locais] (duplicata/baixa/P) formatLabel e o carimbo 'lido às' copiados entre arquivos
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:31 e ChannelCreatives.tsx:12 — o mesmo formatLabel = FORMATS.find(...)?.label
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:72 e Instagram.tsx:90 — o mesmo selo 'Lido da Meta… Atualiza a cada 15 minutos · lido às HH:MM' (Realtime.tsx:111-112 usa HH:MM:SS)
- impacto: Uma correção feita numa cópia não chega na outra, e o horário de leitura aparece em formatos diferentes.
- ação: Exportar formatLabel de traffic/lib/creatives.ts. Criar shared/components/data/SourceStamp.tsx ({provider, name, fetchedAt, cadence}).
- arquivos: apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/traffic/lib/creatives.ts, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx

## [A20-exemplos-no-dashboard] (modelo-errado/media/P) Widgets com números inventados podem ser colocados no Dashboard real, contrariando a própria regra
- evidência:
  - apps/admin/src/features/dashboard/pages/DashboardDemo.tsx:6-7 — a galeria mora em rota própria 'para nunca ficar ao lado das métricas reais'
  - apps/admin/src/features/dashboard/components/widgets.tsx:68-69,150-155,540-542 — grupo 'Exemplos' no catálogo com SeriesDemo/OtherDemo da galeria
  - apps/admin/src/features/dashboard/components/DemoWidgets.tsx:1-29 e AnalyticsChartGallery.tsx (671 linhas) + analytics-chart-gallery.css (168) — o código de demonstração entra no catálogo de produção
- impacto: O usuário pode montar um Dashboard com gráficos de dados falsos ao lado dos reais, protegido só por um selo 'Exemplo'. O ChartBuilder/ChartWidget já cobre o caso de gráfico personalizado com dado real.
- ação: Tirar o grupo 'Exemplos' de WIDGETS e GROUPS e apagar DemoWidgets.tsx. Manter a galeria só na rota /dashboard/demonstracao como estudo, ou removê-la se o ChartBuilder já oferecer os tipos de gráfico úteis. Migrar layouts salvos que tenham widgets 'ex-*' (dashboardLayout deve ignorar ids desconhecidos).
- arquivos: apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/components/DemoWidgets.tsx, apps/admin/src/features/dashboard/components/AnalyticsChartGallery.tsx, apps/admin/src/features/dashboard/lib/dashboardLayout.ts

## [A21-graficos-recharts] (duplicata/baixa/M) Três wrappers de recharts com tema (eixo, tooltip, grade) próprio
- evidência:
  - apps/admin/src/features/analytics/components/TrendChart.tsx:19-41 — linha + área com tooltip customizado
  - apps/admin/src/features/dashboard/components/ChartView.tsx:30-40 — TICK, TOOLTIP e eixo próprios
  - apps/admin/src/features/dashboard/components/RealCharts.tsx:8-20 — ColumnsChart com outro conjunto de estilos de tick e tooltip
- impacto: Gráficos do Dashboard, do Analytics e do Tráfego ficam com fontes, margens e tooltips diferentes. Ajustes de tema precisam ser feitos três vezes.
- ação: shared/components/charts/theme.ts (TICK, GRID, TOOLTIP, formatadores de eixo de A17), usado por TrendChart, ChartView e ColumnsChart. TrendChart (série atual contra anterior) vai para shared/components/charts.
- arquivos: apps/admin/src/features/analytics/components/TrendChart.tsx, apps/admin/src/features/dashboard/components/ChartView.tsx, apps/admin/src/features/dashboard/components/RealCharts.tsx

## [A22-instagram-sem-periodo] (lacuna/baixa/P) Aba Instagram presa em 28 dias, embora a API aceite período
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:42 — loadInstagram(account, attempt > 0) sem período
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:100 — 'Conta inteira de … (últimos 28 dias)'
  - apps/admin/src/features/traffic/lib/instagramApi.ts:22-25 — loadInstagram aceita {from,to} e a API devolve também o período anterior
  - apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx:89 — o Geral já passa o período
- impacto: No Geral o alcance segue o calendário escolhido, mas na aba Instagram, ao lado, o número é de outro período e não tem variação. Os números das duas abas não batem.
- ação: Usar o PeriodPicker compartilhado (A8) na aba Instagram, passando o período a loadInstagram. Mostrar a variação com o MetricTabs/StatCard + Delta (A10).
- arquivos: apps/admin/src/features/traffic/pages/traffic/Instagram.tsx

## [A23-pago-sem-comparacao] (lacuna/baixa/M) Resumo do Pago sem comparação com o período anterior
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:41 — loadAds(days.from, days.to) só do período atual
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:86-94 — tr-summary sem variação
  - Orgânico (OrganicOverview.tsx:163) e Analytics (Overview.tsx:58) mostram Delta contra o período anterior
- impacto: O Tráfego compara orgânico com o período anterior, mas o pago não. Não dá para ver se o investimento ou o CPL piorou.
- ação: Depois de A8 (previousOf) e A10 (StatCard com delta), buscar também a janela anterior (ou o backend devolver previous, como o Instagram e as stats de links fazem) e mostrar a variação no resumo.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/analytics/lib/analyticsApi.ts


# auditar:ingest-conversions

Hoje um lead entra no CRM por três caminhos com regras diferentes. (1) POST /api/public/leads (public_leads.go): o site, a newsletter e o "material gratuito" do blog passam por um proxy Next (site/src/app/api/leads/route.ts). Com CRM_API=1, o handler chama saveLeadV2, que chama connectDB.IngestLead; sem a flag, cai no saveLead legado, que cria Opportunity + Note. (2) POST /api/connect/leads (connect_ingest.go): LPs com connect.js ou API com token, que também acabam em IngestLead. (3) POST /api/crm/leads (crm_leads.go): criação manual pelo admin, que grava direto com saveLeadRecord e pula IngestLead. MCP só lê leads. Os caminhos 1 e 2 repetem honeypot, idempotência por event_id (TrackingEvent), limpeza da atribuição, dados de correspondência (match) e disparo da conversão. A conversão (Meta CAPI + GA4 MP) sai por um único sender (deliverConversion), mas o evento é montado em quatro lugares, com fonte, interesse e navegador (UA) diferentes. O envio roda numa goroutine com sleep, sem fila: um restart perde a entrega. HubSpot e e-mails já usam outbox transacional, que é a variante boa. A TrackingEvent mistura idempotência da entrada com status de entrega, não tem leadId nem payload e registra a inscrição da newsletter como "Lead". A regra de UTM existe em 6 variantes (Go, site, connect.js e 3 no admin); a da API não tira acento, ao contrário do que diz o doc. A classificação newsletter/material é feita por prefixo de string em cerca de 10 lugares e trunca o slug do material em 60 caracteres. As UTMs nunca chegam ao HubSpot por causa de um type assertion. Resolve o problema básico (o lead entra e a conversão sai uma vez por event_id), mas com regras divergentes entre camadas, contagens que não batem (saúde do tracking, Newsletter x Analytics) e entrega não durável. Proposta: um serviço único de entrada (LeadIntake, sobre IngestLead) e um despachante único de conversões e integrações via outbox (platform/outbox), alimentado por eventos de domínio.

## [A1-utm-normalize-6x] (duplicata/alta/M) Normalização de UTM implementada 6 vezes com regras diferentes; a da API não segue a convenção documentada
- evidência:
  - apps/api/connect_ingest.go:218-225 normalizeUTM: minúsculas, trim, [\s+]+ vira _ (mantém acento e caractere especial)
  - apps/site/src/lib/tracking.ts:47 v.toLowerCase().replace(/\s+/g,'_') (sem trim, sem '+', mantém acento)
  - apps/api/connect_script.js:86 mesma regra do site (cópia)
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:57-60 'Mesma convenção da API (normalizeUTM) e sem acento': NFD + remove [^a-z0-9_-]
  - apps/admin/src/features/analytics/lib/spend.ts:22-23 campaignKey idêntica à de campaignLinks.ts
  - apps/admin/src/features/traffic/lib/paidJoin.ts:14 key remove tudo que não é [a-z0-9] (terceira regra)
  - docs/tracking.md:24 a convenção pede 'minúsculas, sem acento, sem espaço ... sem caracteres especiais além de _ e -'
  - apps/api/campaign_links.go:200-204 e apps/api/creatives.go:104 gravam com a normalizeUTM da API (com acento)
- variantes: Go (connect_ingest.go:223): trim e '+', mas mantém acento. Site/connect.js: só espaço. Admin campaignLinks/spend: a melhor, cobre acento, especial, trim e '+'. paidJoin: remove até '_' e '-'. No merge, ficar com a do admin e preservar da Go o tratamento de '+' (já coberto).
- impacto: Um link com utm_campaign=Promoção é gravado no lead como 'promoção', mas o investimento casa por 'promocao' (spend.ts), e o gerador do admin produz 'promocao'. Lead e gasto não se encontram, e o link criado pelo admin não casa com o lead que chega com acento. Cada camada conta a mesma campanha de um jeito.
- ação: Fonte única em Go: apps/api/internal/attribution.NormalizeUTM com a regra do admin (NFD sem acento, trim, [\s+]+ vira _, remove [^a-z0-9_-]), que é a mais completa e a que está no doc. normalizeUTM em connect_ingest.go, campaign_links.go e creatives.go passam a chamar esse pacote. No JS, um módulo compartilhado (packages/ ou gerado no build) usado por site/lib/tracking.ts, connect_script.js e admin (campaignLinks.ts, spend.ts). paidJoin.ts fica com uma chave própria e documentada, só se for intencional para nomes de campanha da plataforma. Teste de tabela com os mesmos casos nas duas linguagens.
- arquivos: apps/api/connect_ingest.go, apps/api/campaign_links.go, apps/api/creatives.go, apps/site/src/lib/tracking.ts, apps/api/connect_script.js, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/analytics/lib/spend.ts, apps/admin/src/features/traffic/lib/paidJoin.ts

## [A2-intake-duplicado] (duplicata/alta/G) handlePublicLead e handleConnectLead repetem todo o pipeline de entrada com pequenas divergências
- evidência:
  - apps/api/public_leads.go:229-233 honeypot; connect_ingest.go:288-291 honeypot (com website/_hp)
  - apps/api/public_leads.go:240-259 acquireEvent/Claim/claimDone; connect_ingest.go:311-326 o mesmo bloco copiado
  - apps/api/public_leads.go:272-274 e connect_ingest.go:384-386 MarkLeadSaved copiado
  - apps/api/public_leads.go:262-265 UA de X-Client-User-Agent com fallback; connect_ingest.go:362 só User-Agent
  - apps/api/public_leads.go:336 cleanAttribution(..., true) e connect_ingest.go:355 cleanAttribution(..., false) (interest só num caminho)
  - apps/api/public_leads.go:249 Claim(..., in.Source) e connect_ingest.go:318 Claim(..., 'connect:'+p.ID): fonte da TrackingEvent em formatos diferentes
  - apps/api/public_leads.go:242, connect_ingest.go:152-155 e 391-393: serverSide calculado em três lugares
- variantes: Público: tem UA do proxy e interest, mas fonte em texto livre. Connect: tem projeto, formulário, modo teste e opt-in de mídia (mediaOn). A melhor base é o IngestLead (transacional, outbox de e-mail e HubSpot). O serviço único soma as duas.
- impacto: Qualquer correção (normalização, consentimento, novo campo de atribuição, regra de idempotência) precisa ser feita duas vezes e já divergiu: interest, UA, fonte. O mesmo lead tem dados diferentes conforme o formulário de origem.
- ação: Criar o serviço LeadIntake (arquivo lead_intake.go, depois internal/intake): Intake(Submission{Channel: site|connect|api|manual, Kind: lead|newsletter|material, Project, Form, Contact, Message, Attribution, Consent, EventID, Client{IP,UA}}) (Result, error). Ele faz normalizeEventID, inflight, Claim, IngestLead, MarkLeadSaved, gravação do match e enfileiramento da conversão. Os handlers ficam só com transporte: CORS/origem, auth do token, limite de taxa, parse e honeypot. saveLeadV2 vira um adaptador fino de leadInput para Submission. Manter de cada variante: do público, o UA via X-Client-User-Agent e o interest; do connect, projectId/formId/env/tokenId e o modo test.
- arquivos: apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/connect_projects.go, apps/api/tracking.go

## [A3-lead-manual-fora-do-ingest] (lacuna/media/M) POST /api/crm/leads cria lead sem passar pelo IngestLead (sem pessoa, sem automação, sem HubSpot, sem histórico no servidor)
- evidência:
  - apps/api/crm_leads.go:213-264 POST valida e chama saveLeadRecord direto
  - apps/api/crm_leads.go:130-136 saveLeadRecord: INSERT sem vincular nem criar Contact por e-mail
  - apps/api/connect_projects.go:459-473 só o IngestLead deduplica e cria a pessoa
  - apps/api/connect_projects.go:499-516 só o IngestLead enfileira lead.criado e o HubSpot
  - apps/admin/src/features/crm/components/NewPartyPanels.tsx:66 o histórico 'create' é escrito no cliente; connect_projects.go:524-528 no servidor
  - apps/api/mcp.go:116 buscar_leads documenta status NEW/CONTACTED/QUALIFIED/DISQUALIFIED, mas crm_leads.go:47 só aceita ACTIVE/QUALIFIED/DISCARDED (o filtro é ignorado em silêncio, crm_leads.go:182)
- impacto: Lead cadastrado à mão não recebe o e-mail de boas-vindas, não vai ao HubSpot, não se liga à pessoa existente e entra com UTMs fora da convenção. O MCP filtra por status que não existem e devolve todos os leads.
- ação: Fazer o POST de /api/crm/leads chamar LeadIntake com Channel=manual (sem claim de conversão, sem limite de taxa), reaproveitando a deduplicação de pessoa e o outbox. Mover a escrita do histórico 'create' para o servidor em todos os caminhos. Corrigir a descrição do status no MCP para ACTIVE|QUALIFIED|DISCARDED, de preferência lida de leadStatuses.
- arquivos: apps/api/crm_leads.go, apps/api/connect_projects.go, apps/api/mcp.go, apps/admin/src/features/crm/components/NewPartyPanels.tsx

## [A4-saveLead-legado] (morto/media/P) Caminho legado saveLead/attributionNote (Opportunity INBOUND + Note) e comentários/docs que ainda o descrevem como atual
- evidência:
  - apps/api/public_leads.go:286-296 leadSaver escolhe saveLead quando CRM_API!=1
  - apps/api/public_leads.go:353-409 attributionNote e saveLead
  - docs/ambientes/api.env.example:30 e docs/ambientes/pre-producao.md:108 CRM_API=1 nos ambientes
  - apps/api/public_leads.go:19-23 comentário 'só cria Contact + Opportunity (INBOUND) + Note' (desatualizado)
  - apps/api/connect_ingest.go:15-17 'POST /api/public/leads continua como está até o WP3' (desatualizado)
  - docs/ARCHITECTURE.md:32 e apps/admin/src/features/projects/components/ProjectsLive.tsx:335 dizem que a captura pública cria oportunidade INBOUND
- impacto: Código que não roda em nenhum ambiente documentado, mas precisa ser mantido e testado. Se a flag cair, a inscrição da newsletter vira 'Diagnóstico — Nome' no funil, sem a tag Newsletter e fora de newsletterSubscribers (que lê só a tabela Lead). Docs e tela enganam quem mantém.
- ação: Apagar saveLead, attributionNote, saveLegacyFn e o ramo de leadSaver. A captura pública passa a exigir CRM_API=1, ou responde 503 com mensagem clara. Atualizar os comentários de public_leads.go e connect_ingest.go, ARCHITECTURE.md:32 e o texto de ProjectsLive.tsx:335. Remover os testes do legado.
- arquivos: apps/api/public_leads.go, apps/api/connect_ingest.go, docs/ARCHITECTURE.md, apps/admin/src/features/projects/components/ProjectsLive.tsx, apps/api/public_leads_test.go

## [A5-hubspot-utm-type-assert] (bug/alta/P) As UTMs nunca chegam ao HubSpot: leadHubspotProps faz type assertion para map[string]any, mas a entrada grava map[string]string
- evidência:
  - apps/api/crm_hubspot.go:42 if attr, ok := in.Custom["attribution"].(map[string]any); ok {
  - apps/api/public_leads.go:336-337 custom["attribution"] = cleanAttribution(...) (map[string]string)
  - apps/api/connect_ingest.go:355-357 custom["attribution"] = attr (map[string]string)
  - apps/api/connect_projects.go:512 leadHubspotProps(in, ...) recebe o inboundLead vivo (antes de virar JSON)
  - apps/api/crm_hubspot_test.go:12 o teste usa map[string]any e esconde o bug
  - apps/api/crm_hubspot.go:125-133 o backfill também não inclui atribuição (Custom só com formSource)
- impacto: As propriedades kalidash_utm_source/medium/campaign criadas no HubSpot (internal/hubspot/hubspot.go:123-125) ficam sempre vazias. Filtros e fluxos por campanha no HubSpot não funcionam, e o backfill não conserta.
- ação: Tipar a atribuição: o inboundLead ganha Attribution attribution.Attribution (struct ou map[string]string), e leadHubspotProps lê esse campo. O backfill lê customData.attribution do banco. Corrigir o teste para usar o tipo real gravado pela entrada.
- arquivos: apps/api/crm_hubspot.go, apps/api/connect_projects.go, apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/crm_hubspot_test.go

## [A6-trackingevent-nome-errado] (bug/media/P) TrackingEvent grava name='Lead' para inscrição de newsletter/material, que sai como CompleteRegistration
- evidência:
  - apps/api/public_leads.go:249 tracking.Claim(eventID, "Lead", in.Source) antes de saber o tipo
  - apps/api/public_leads.go:275-280 newsletter usa buildSignupConversion
  - apps/api/tracking.go:237 ev.Name = "CompleteRegistration"
  - apps/api/analytics.go:40 GROUP BY name na saúde do tracking
  - apps/admin/src/features/analytics/lib/trackingHealth.ts:11 tem rótulo CompleteRegistration: 'Cadastro' que nunca aparece
  - apps/api/tracking_test.go:22 o store em memória ignora o name (bug sem teste)
- impacto: A saúde do tracking soma inscrições como 'Lead'. O número de Leads entregues à Meta/GA4 aparece inflado e o de cadastros fica zerado, o que diverge do Gerenciador de Eventos da Meta.
- ação: No LeadIntake, decidir o tipo (Lead ou CompleteRegistration) antes do Claim e gravar o nome do evento de conversão real. Melhor ainda: TrackingEvent.kind (lead|newsletter|material) separado do nome por destino (ver A9). Teste que confere o name gravado.
- arquivos: apps/api/public_leads.go, apps/api/tracking.go, apps/api/tracking_test.go

## [A7-pending-eterno-connect] (bug/media/P) Lead de LP sem conversões de mídia (ou com chave de teste) deixa a TrackingEvent em 'pending' para sempre
- evidência:
  - apps/api/connect_ingest.go:318 Claim cria a linha (metaStatus/ga4Status 'pending' por padrão, tracking.go:110-112)
  - apps/api/connect_ingest.go:392 só chama dispatchConversion se mediaOn(tok, p)
  - apps/api/tracking.go:253-255 só o deliverConversion marca 'skipped'
  - apps/api/analytics.go:40-53 a saúde conta por status
- impacto: A tela de saúde mostra entregas 'pendentes' que nunca vão sair, misturadas com pendências reais. O status da conversão deixa de servir de alarme.
- ação: Separar a idempotência da entrada da entrega (A9). Enquanto isso, quando !mediaOn, marcar os dois canais como 'disabled' ou 'skipped' logo depois do MarkLeadSaved.
- arquivos: apps/api/connect_ingest.go, apps/api/tracking.go

## [A8-despacho-sem-outbox] (fragil/alta/G) Conversões (Meta/GA4) e Resend saem em goroutine com sleep, enquanto HubSpot e e-mail já usam outbox transacional
- evidência:
  - apps/api/tracking.go:243-245 dispatchConversion = go deliverConversion(...)
  - apps/api/tracking.go:271-287 retrySend com time.Sleep de 0/2/8 s dentro da goroutine
  - apps/api/offline_conversions.go:103-118 dispatchOffline também em goroutine
  - apps/api/internal/newsletter/newsletter_resend.go:95-108 Dispatch para o Resend em goroutine, só log em caso de falha
  - apps/api/internal/newsletter/newsletter_editions.go:604-629 sync da newsletter com estado em memória
  - apps/api/internal/hubspot/hubspot.go:270-280 Enqueue no outbox, dentro da transação do lead (connect_projects.go:509-515)
  - apps/api/modules.go:91-93 enqueueEmailEvent no outbox de automations; existe internal/platform/outbox (Queue.Claim) usado por hubspot e automations
- variantes: Goroutine (tracking.go, newsletter_resend.go): imediata, mas volátil. Outbox (hubspot.go, automations): durável, transacional, com retry e tela de retry. Melhor: outbox. Preservar da goroutine a classificação retry/não-retry de postJSON (tracking.go:289-305) e os payloads metaPayload/ga4Payload.
- impacto: Um deploy ou restart no meio do retry perde a conversão (fica 'pending' sem retomada). Não existe reprocessamento nem replay. A inscrição que falhar no Resend só fica no log. São três estilos de worker para o mesmo problema.
- ação: Despachante único: tabela ConversionJob (eventId, leadId, destination meta|ga4|resend, payload JSON, status, attempts, runAt, lastError) consumida por um worker com internal/platform/outbox.Queue. O job entra na mesma transação do IngestLead (como HubSpot e e-mail) e, para o offline, na transação do qualify/move. sendMetaCAPI/sendGA4MP/postJSON viram adaptadores de destino (interface Destination{Send(job) (retry bool, err error)}). O Resend vira mais um destino. Remover dispatchConversion/dispatchOffline e o retrySend com sleep.
- arquivos: apps/api/tracking.go, apps/api/offline_conversions.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/connect_projects.go, apps/api/lead_lifecycle.go, apps/api/main.go

## [A9-trackingevent-modelo] (modelo-errado/media/M) TrackingEvent mistura idempotência da entrada com status de entrega, sem leadId nem payload, e o offline reutiliza 'leadSaved'
- evidência:
  - apps/api/tracking.go:104-118 colunas: eventId, name, source, leadSaved, metaStatus/metaAttempts, ga4Status/ga4Attempts, lastError (sem leadId nem payload)
  - apps/api/offline_conversions.go:116 _ = tracking.MarkLeadSaved(ev.EventID) 'marca como processado' (coluna com sentido trocado)
  - apps/api/tracking.go:166-169 coluna escolhida por string (channel == 'ga4'); um destino novo exige ALTER TABLE
  - apps/api/public_leads.go:339-341 o event_id fica só em Lead.customData.match.event_id (ligação inversa e frágil)
- impacto: Não dá para mostrar no lead se a conversão saiu, nem reenviar um evento com falha. Um novo destino (Google Ads offline, TikTok) exige coluna nova. O offline depende de uma coluna chamada 'leadSaved'.
- ação: Dividir em IntakeEvent(eventId PK, leadId, channel, kind, createdAt), a idempotência da entrada, e ConversionJob/ConversionDelivery (eventId, destination, status, attempts, payload, lastError, nextRunAt), uma linha por destino (A8). Para eventos offline, IntakeEvent.kind=qualified|won com leadId/opportunityId. A saúde do tracking (analytics.go) passa a agregar ConversionDelivery. Migração: copiar metaStatus/ga4Status para duas linhas por evento.
- arquivos: apps/api/tracking.go, apps/api/offline_conversions.go, apps/api/analytics.go, apps/api/collation.go

## [A10-conversion-builder-4x] (duplicata/media/M) Evento de conversão montado de 4 jeitos, com fonte, interesse e navegador divergentes entre o Lead e o offline do mesmo lead
- evidência:
  - apps/api/tracking.go:211-218 buildConversion (Source = in.Source, Attr com interest)
  - apps/api/tracking.go:234-240 buildSignupConversion
  - apps/api/connect_ingest.go:398-402 literal conversionEvent (Source = 'Projeto — Formulário')
  - apps/api/offline_conversions.go:72-90 offlineEvent (Source = formSource || formName || SourceName, sem o nome do projeto)
  - apps/api/tracking.go:212 recalcula cleanAttribution, já feito em public_leads.go:336
- impacto: Para um lead de LP, o Lead sai com lead_source 'Projeto — Form' e o QualifiedLead/Purchase com 'Form'. Relatórios por lead_source na Meta/GA4 não juntam as etapas. Há três lugares para manter quando um campo de correspondência mudar.
- ação: Uma função conversionFromLead(l LeadDTO, kind ConversionKind, value *float64) conversionEvent que lê sempre o lead gravado (customData.attribution, match, formSource/project). kind define o nome Meta/GA4, o action_source e o Extra (content_category). O LeadIntake chama essa função depois do IngestLead, e o offline chama a mesma. Fonte canônica: 'Projeto — Formulário' ou formSource do site, gravada uma vez no lead (customData.leadSource).
- arquivos: apps/api/tracking.go, apps/api/connect_ingest.go, apps/api/offline_conversions.go, apps/api/public_leads.go

## [A11-interest-vs-interesse] (duplicata/baixa/P) Mesmo conceito com duas chaves: attribution.interest (site) e customData.interesse (connect); só a primeira chega à Meta/GA4
- evidência:
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:155 attribution.interest = interest
  - apps/api/connect_ingest.go:229-233 cleanAttribution só mantém 'interest' com withInterest=true (caminho público)
  - apps/api/connect_ingest.go:350-354 connect grava custom['interesse'] (fora da atribuição)
  - apps/api/tracking.go:370 e 433 metaPayload/ga4Payload leem só ev.Attr['interest']
- impacto: O interesse informado nas LPs nunca vai para a mídia nem para o offline. Filtros e conversões personalizadas por interesse só funcionam para o site.
- ação: Um campo canônico no Submission (Interest) gravado em customData.interest, fora da atribuição, que é de origem de tráfego e não de formulário. conversionFromLead (A10) lê esse campo. Migração de leitura: aceitar interesse/attribution.interest nos leads antigos.
- arquivos: apps/api/connect_ingest.go, apps/api/public_leads.go, apps/api/tracking.go, apps/site/src/app/diagnostico/DiagnosticoClient.tsx

## [A12-classificacao-por-prefixo] (fragil/alta/M) Classificação newsletter/material por prefixo de string repetida em cerca de 10 lugares, com regras diferentes no admin
- evidência:
  - apps/api/public_leads.go:84 isNewsletter = HasPrefix(source, 'blog-newsletter')
  - apps/api/tracking.go:222-227 signupKind HasPrefix(... '-material')
  - apps/api/crm_newsletter.go:13 formSource LIKE 'blog-newsletter%' OR tag Newsletter; :29 HasPrefix '-material'
  - apps/api/crm_hubspot.go:33-38 '-material' e :138 isNewsletter(x.form)
  - apps/api/internal/newsletter/newsletter_resend.go:46 HasPrefix(Source+'-material')
  - apps/api/public_leads.go:412-417 emailEventForSource; connect_projects.go:500-503 e 511 default 'lead.criado' recalculado duas vezes
  - apps/admin/src/features/email/pages/Newsletter.tsx:54-63 formSource com fallback de regex em sourceName + tag Newsletter
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:160-164 lê customData.source (a API nunca grava) e ignora a tag Newsletter
- impacto: A página Newsletter e o Analytics contam inscrições de jeitos diferentes (tag x sem tag; sourceName com PUBLIC_LEAD_SOURCE fixo quebra o fallback). Qualquer renomeação de placement no site quebra HubSpot, Resend, automação e relatórios em silêncio.
- ação: Classificar uma vez, na entrada: o Submission traz Kind (lead|newsletter|material), Placement e MaterialSlug como campos próprios do corpo, gravados em customData.signup = {kind, placement, material}, e Lead.tags inclui Newsletter/Material. Um único pacote Go (internal/intake/kind.go) expõe Kind e EmailEvent(kind). crm_newsletter.go, crm_hubspot.go, newsletter_resend.go e tracking.go leem o campo. O admin (Newsletter.tsx, acquisitionMetrics.ts) lê customData.signup.kind, e o prefixo fica só como compatibilidade para leads antigos, num helper.
- arquivos: apps/api/public_leads.go, apps/api/tracking.go, apps/api/crm_newsletter.go, apps/api/crm_hubspot.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/connect_projects.go, apps/admin/src/features/email/pages/Newsletter.tsx, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/site/src/app/blog/NewsletterSignup.tsx

## [A13-slug-material-truncado] (bug/media/P) Slug do material vai embutido no source e é cortado em 60 caracteres
- evidência:
  - apps/site/src/app/blog/NewsletterSignup.tsx:52 source = `blog-newsletter-${placement}-${origem}`
  - apps/site/src/app/blog/ArticleEnhancer.tsx:130-133 placement='material' origem={slug} (slug do artigo)
  - apps/api/public_leads.go:92 in.Source = clean(in.Source, 60) (prefixo de 25 caracteres sobra 35 para o slug)
  - apps/api/tracking.go:108 TrackingEvent.source VARCHAR(60)
  - apps/api/crm_hubspot.go:34 kalidash_material deriva do source truncado
- impacto: Artigo com slug longo gera material errado no HubSpot (kalidash_material) e na página Newsletter, e dois artigos com o mesmo começo viram o mesmo material. A equipe manda o material errado ou não acha qual foi pedido.
- ação: O site manda material (slug ou Material.id) e placement em campos próprios. O source vira só 'blog-newsletter-<placement>' (resolvido junto com A12). Validar o slug contra a tabela Material ou Article.
- arquivos: apps/site/src/app/blog/NewsletterSignup.tsx, apps/site/src/app/blog/ArticleEnhancer.tsx, apps/api/public_leads.go, apps/api/crm_hubspot.go

## [A14-dois-conceitos-de-material] (modelo-errado/media/G) O 'material gratuito' do blog é uma inscrição na newsletter com envio manual; o módulo Materiais entrega por código sem capturar lead
- evidência:
  - apps/admin/src/features/email/pages/Newsletter.tsx:26 'blog-newsletter-material-<slug> ... (a equipe manda o material)'
  - apps/site/src/app/blog/ArticleEnhancer.tsx:134 'A equipe da Kalidash vai mandar ... para o seu e-mail'
  - apps/api/internal/materials/materials.go:25-31 Materiais: páginas de entrega FREE/CODE
  - apps/api/internal/materials/materials.go:621-675 handleMaterialUnlock libera por código, sem criar lead nem registrar quem pediu
  - apps/api/tracking.go:220-240 conversão 'material' sem nenhum vínculo com a tabela Material
- impacto: O pedido de material não aponta para um Material, não é entregue automaticamente e depende de alguém olhar a lista. Quem destrava um material por código não vira lead nem conversão. Há dois sistemas para o mesmo objetivo e nenhum completo.
- ação: Unificar: pedido de material = LeadIntake com Kind=material e MaterialID (FK para Material). A entrega sai por evento de automação 'material.pedido' (outbox de automations) com o link /materiais/<slug> e os arquivos. O unlock por código pode, opcionalmente, pedir e-mail (modo LEAD no Material.access) e passar pelo mesmo intake. A conversão material usa content_name = Material.slug.
- arquivos: apps/api/internal/materials/materials.go, apps/api/public_leads.go, apps/api/tracking.go, apps/site/src/app/blog/ArticleEnhancer.tsx, apps/site/src/app/blog/NewsletterSignup.tsx

## [A15-newsletter-no-funil] (modelo-errado/media/G) Cada inscrição na newsletter cria um Lead novo na etapa de entrada do funil de vendas
- evidência:
  - apps/api/public_leads.go:301-315 publicLeadTarget ignora o tipo: mesmo funil e etapa LEAD para diagnóstico e newsletter
  - apps/api/connect_projects.go:481-486 INSERT de Lead sem deduplicar lead (só a pessoa)
  - apps/api/crm_newsletter.go:19-35 deduplicação de inscritos só na leitura
  - apps/api/public_leads.go:328-333 newsletter só troca mensagem e tags
- impacto: O funil de vendas e as métricas de leads (dashboard, conversão por etapa) ficam inflados por inscritos que não pediram contato. A mesma pessoa inscrita em três artigos vira três leads para triar.
- ação: Rotear por tipo: newsletter/material vira Contact + inscrição (tabela Subscription: contactId, list, source, status, unsubscribedAt), sem Lead. Se o produto exigir Lead, usar funil/etapa próprios (PUBLIC_NEWSLETTER_PIPELINE_ID) e upsert por pessoa+kind. newsletterSubscribers passa a ler Subscription.
- arquivos: apps/api/public_leads.go, apps/api/connect_projects.go, apps/api/crm_newsletter.go, apps/api/internal/newsletter/module.go

## [A16-atribuicao-editavel-no-put] (fragil/alta/M) Atribuição e dados de correspondência moram em customData opaco e o PUT do admin substitui tudo
- evidência:
  - apps/api/crm_leads.go:300-367 PUT valida e grava l.CustomData inteiro (saveLeadRecord crm_leads.go:139-143)
  - apps/admin/src/features/crm/lib/crmSync.ts:89-94 o admin envia o objeto do lead inteiro por PUT a partir do snapshot local
  - apps/api/offline_conversions.go:73, 79, 82, 88 o offline confia em customData.test, projectId, match e attribution
  - apps/api/crm_leads.go:228-264 o POST manual aceita origin INBOUND e customData livre, que entram no offline
  - apps/api/campaign_link_stats.go:248-256 relatórios via JSON_EXTRACT sem índice
- impacto: Um snapshot antigo no admin apaga ou reescreve a atribuição e o match. Remover 'test' de um lead de teste manda QualifiedLead/Purchase para o pixel real. Lead manual marcado INBOUND sem origem de anúncio ensina errado a campanha. Os relatórios ficam lentos conforme a tabela cresce.
- ação: Atribuição server-owned e imutável: tabela LeadAttribution (leadId PK, first_* e last_* como colunas, click ids, ga ids, match ip/ua, eventId, consent), ou ao menos chaves reservadas em customData (attribution, match, test, projectId, signup) que o PUT preserva do registro atual. O offline só aceita leads com IntakeEvent de canal site/connect (não manual). Índices em utm_campaign/created para link stats.
- arquivos: apps/api/crm_leads.go, apps/api/offline_conversions.go, apps/api/campaign_link_stats.go, apps/api/connect_projects.go, apps/admin/src/features/crm/lib/crmSync.ts

## [A17-validacao-contato-4x] (duplicata/media/M) Validação e normalização de contato em quatro regras; telefone guardado cru e deduplicação só por e-mail
- evidência:
  - apps/api/public_leads.go:87-107 nome com 2 palavras, e-mail obrigatório, telefone 10-15 (opcional na newsletter), nome até 120
  - apps/api/connect_ingest.go:293-309 nome obrigatório, e-mail ou telefone, telefone 8-15, nome até 255
  - apps/api/crm_leads.go:51-68 e-mail ou telefone, sem regra de telefone
  - apps/api/connect_script.js:203-209 acceptable() espelha o connect
  - apps/api/tracking.go:315-321 normPhone (DDI 55 para 10/11 dígitos) só no payload da Meta
  - apps/api/connect_projects.go:460-465 pessoa casada só por e-mail (lead só com telefone sempre cria Contact novo)
- impacto: O mesmo telefone é aceito num formulário e recusado em outro. Telefones em formatos variados impedem deduplicar e casar no HubSpot. Leads só com WhatsApp duplicam pessoas.
- ação: Pacote internal/contact: Normalize(name, email, phone) (E.164 com DDI padrão configurável) e Validate(policy), com políticas site-diagnostico/newsletter/connect/manual. Gravar o telefone normalizado no Lead/Contact (manter o cru em customData se precisar). IngestLead casa pessoa por e-mail e, sem e-mail, por telefone E.164. normPhone passa a usar o mesmo normalizador.
- arquivos: apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/crm_leads.go, apps/api/tracking.go, apps/api/connect_projects.go, apps/api/connect_script.js

## [A18-identidade-cliente-3x] (fragil/media/M) IP e navegador do visitante resolvidos de 3 jeitos; X-Forwarded-For repassado do cliente pode ser falsificado
- evidência:
  - apps/api/public_leads.go:261-265 X-Client-User-Agent e ClientIP (X-Forwarded-For)
  - apps/api/connect_ingest.go:362 só User-Agent
  - apps/api/campaign_links.go:301-302 X-Client-IP e depois ClientIP
  - apps/site/src/app/api/leads/route.ts:35-39 o proxy repassa o x-forwarded-for recebido do navegador
  - apps/api/internal/platform/httpx (ClientIP) pega o primeiro item de X-Forwarded-For
  - apps/site/src/app/api/leads/route.ts:16-18 o proxy chama sem Origin, então a checagem de origem (public_leads.go:199-208) não protege nada; materials.go:580-583 já reconhece o problema do IP falsificável
- impacto: O limite de 5 leads/min por IP é contornável trocando o cabeçalho, e o IP mandado à Meta (client_ip_address) pode ser inventado. A checagem de origem da rota pública passa a impressão de proteção que não existe.
- ação: Uma função clientIdentity(r) (IP, UA) que só confia nos cabeçalhos X-Client-IP/X-Client-User-Agent vindos de um proxy autenticado (segredo compartilhado SITE_PROXY_SECRET), e senão usa RemoteAddr/último salto confiável. O proxy do site manda X-Client-IP (como /l/[code] já faz) em vez de repassar o XFF. Documentar que a rota pública depende de honeypot + limite + segredo do proxy, não de Origin.
- arquivos: apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/campaign_links.go, apps/api/internal/platform/httpx, apps/site/src/app/api/leads/route.ts, apps/site/src/app/l/[code]/route.ts

## [A19-connectjs-sem-session] (lacuna/media/M) connect.js não manda ga_session_id e duplica toda a captura de atribuição do site (inclusive o _fbc, que também é montado no servidor)
- evidência:
  - apps/api/connect_script.js:153-162 manda _fbp, _fbc e ga_client_id, sem ga_session_id
  - apps/site/src/lib/tracking.ts:148-150 o site manda ga_session_id
  - apps/api/tracking.go:424-428 o GA4 MP só põe session_id se vier
  - apps/api/connect_script.js:72-162 e apps/site/src/lib/tracking.ts:1-150 mesmo algoritmo (último/primeiro toque, TTL de 90 dias, referrer) copiado
  - apps/api/connect_script.js:158, apps/site/src/lib/tracking.ts:145 e apps/api/tracking.go:325-338 fbc montado em três lugares
- impacto: A conversão generate_lead das LPs cai no GA4 sem a sessão e perde a origem (vira direct/not set). Duas cópias da lógica de atribuição tendem a divergir, como já divergiram no session_id.
- ação: Gerar connect.js e site/lib/tracking.ts de um único módulo de captura (packages/attribution, empacotado como IIFE para o snippet e ESM para o site), incluindo ga_session_id. O servidor mantém fbcFor só como fallback. Teste de contrato: as chaves enviadas pelos dois são iguais a attributionKeys.
- arquivos: apps/api/connect_script.js, apps/site/src/lib/tracking.ts, apps/api/tracking.go, apps/api/connect_ingest.go

## [A20-consentimento-descartado] (lacuna/media/P) O consentimento enviado pelo connect.js é descartado; nenhuma entrada registra base LGPD
- evidência:
  - apps/api/connect_script.js:239 body.context = { submittedAt, consent }
  - apps/api/connect_ingest.go:274-282 a struct de entrada não tem 'context' (o campo é ignorado no decode)
  - apps/api/connect_projects.go:469 Contact criado sem lgpdBasis/lgpdAt (colunas existem: crm_people.go:176)
- impacto: Não há prova de consentimento para os leads de LP nem para a newsletter. A tela de pessoas mostra a base LGPD vazia para todo inbound.
- ação: O Submission do LeadIntake ganha Consent{given bool, at, text/selector}. O IngestLead preenche Contact.lgpdBasis ('consentimento' ou 'legítimo interesse' por kind) e lgpdAt e guarda o consent na atribuição server-owned (A16).
- arquivos: apps/api/connect_ingest.go, apps/api/connect_projects.go, apps/api/public_leads.go, apps/api/connect_script.js

## [A21-fanout-espalhado] (fragil/media/G) Efeitos pós-evento espalhados em chamadas soltas, com mecanismos diferentes e lacunas (HubSpot não sabe da qualificação nem da etapa do lead)
- evidência:
  - apps/api/main.go:250-254 no ganho: emitOpportunityWon (outbox de e-mail), emitOpportunityWonConversion (goroutine) e emitHubspotOpportunityStage (outbox), em sequência
  - apps/api/lead_lifecycle.go:365 o qualify só emite a conversão offline
  - apps/api/crm_leads.go:300-367 o PUT que muda a etapa do lead não emite nada para o HubSpot
  - apps/api/connect_projects.go:504-515 nomes 'lead.criado'/'newsletter.inscrito' como literais; crm_hubspot.go:89-93 'etapa.mudou'/'oportunidade.ganha'; crm_automations.go:35 'oportunidade.ganha'
- impacto: Cada novo consumidor (ex.: Google Ads offline) exige editar todos os handlers. Hoje kalidash_etapa no HubSpot fica parada depois que o lead muda de etapa ou é qualificado. Os nomes de evento são strings livres em vários arquivos.
- ação: Eventos de domínio tipados (lead.created, lead.stage_changed, lead.qualified, opportunity.stage_changed, opportunity.won) gravados uma vez, na transação, numa tabela DomainEvent (outbox). Assinantes registrados: automations (e-mail), hubspot, conversions (A8). Constantes de evento num só pacote. Os handlers só publicam.
- arquivos: apps/api/main.go, apps/api/lead_lifecycle.go, apps/api/crm_leads.go, apps/api/connect_projects.go, apps/api/crm_hubspot.go, apps/api/crm_automations.go, apps/api/offline_conversions.go

## [A22-fuso-createdAt] (fragil/baixa/P) Datas gravadas ora em hora local (time.Now) ora em UTC, mas os relatórios assumem UTC
- evidência:
  - apps/api/connect_projects.go:457 now := time.Now() no INSERT do Lead
  - apps/api/tracking.go:132 e 158 TrackingEvent usa time.Now().UTC()
  - apps/api/campaign_link_stats.go:244-253 LeadDays: 'createdAt é gravado em UTC' e CONVERT_TZ('+00:00','-03:00')
  - apps/api/main.go:71-76 a DSN vem do ambiente (o loc/TZ não é fixado no código)
- impacto: Se o container ou a DSN não estiverem em UTC, os leads por dia do Orgânico deslocam 3 horas (leads da noite caem no dia seguinte) e não batem com os cliques. É uma suposição implícita, sem garantia no código.
- ação: Padronizar: toda gravação usa um clock único em UTC (platform/clock.Now().UTC()) e a DSN exige loc=UTC&parseTime=true (validar no boot e falhar se não). Revisar os INSERTs do IngestLead e do saveLeadRecord.
- arquivos: apps/api/connect_projects.go, apps/api/crm_leads.go, apps/api/tracking.go, apps/api/main.go, apps/api/campaign_link_stats.go

## [A23-newsletter-tres-verdades] (lacuna/baixa/M) Quem é inscrito vive em três lugares (Lead do CRM, segmento do Resend, inscrição do HubSpot) e o descadastro não volta
- evidência:
  - apps/api/crm_newsletter.go:11-38 inscritos = leads com formSource/tag
  - apps/api/internal/newsletter/newsletter_resend.go:55-58 o Resend guarda o 'unsubscribed' e o CRM não sabe
  - apps/api/connect_projects.go:512 o HubSpot recebe subscribe=true em newsletter.inscrito
  - nenhum handler de descadastro/webhook no código (grep 'unsubscrib' só acha o rodapé em newsletter_editions.go:328-367)
- impacto: A página Newsletter do admin conta e exporta quem já saiu da lista, e o sync manual reenvia contatos ao Resend. Não há como saber o tamanho real da base.
- ação: Com a tabela Subscription (A15) como fonte da verdade, receber os webhooks de descadastro do Resend e do HubSpot para marcar unsubscribedAt. newsletterSubscribers filtra status=active, e os destinos (Resend/HubSpot) são alimentados pelo despachante (A8).
- arquivos: apps/api/crm_newsletter.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/internal/newsletter/newsletter_editions.go, apps/admin/src/features/email/pages/Newsletter.tsx

## [A24-event-id-silencioso] (fragil/baixa/P) event_id inválido é trocado por um novo em silêncio, e falha no MarkLeadSaved abre caminho para lead duplicado
- evidência:
  - apps/api/tracking.go:73-83 normalizeEventID gera 'srv-...' quando o id não casa ^[A-Za-z0-9_-]{8,64}$
  - apps/api/public_leads.go:272-274 e connect_ingest.go:384-386 erro no MarkLeadSaved só vai ao log
  - apps/api/tracking.go:148-151 sem leadSaved, o reenvio vira claimRetry e grava de novo
- impacto: Um navegador com id fora do padrão perde a idempotência (cada nova tentativa gera um lead) e a deduplicação Pixel x CAPI na Meta (ids diferentes). Uma falha pontual no UPDATE gera lead e conversão em dobro no reenvio.
- ação: No LeadIntake: registrar e expor métrica quando o id é substituído. Gravar IntakeEvent.leadId dentro da mesma transação do IngestLead (o claim vira parte da tx), eliminando o passo MarkLeadSaved separado.
- arquivos: apps/api/tracking.go, apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/connect_projects.go


# auditar:email-links

Como funciona hoje: as inscrições do site entram como Lead (origem "blog-newsletter-<lugar>[-<origem>]"). Uma transação grava ao mesmo tempo o EmailJob (internal/automations) e o HubspotJob, e o Dispatch manda o contato para o segmento do Resend. As edições da newsletter (internal/newsletter) usam um EmailTemplate (o mesmo editor de E-mails) e saem por Resend Broadcasts. Os fluxos prontos (internal/automations) enviam pelo Resend ou pedem ao HubSpot que envie. O crm_automations.go não é um segundo módulo de automação: é o adaptador do CRM (emitOpportunityWon, leadStopReason, resendSendJob). O segundo motor de automação de verdade fica no navegador (shared/lib/events.ts + features/email/mocks/automations.ts), com um "email.enviar" que só finge enviar.

Tagueamento: o servidor não tagueia nada. As UTMs existem em dois lugares só: no botão do articleEmailHTML (admin, com campanha = slug com hífen) e nos placeholders escritos à mão do edicao-mensal.html (campanha = edicao-[N], e o logo sai sem UTM). As automações, o /api/emails/send, os links do corpo dos artigos, os links dos Materiais e os botões de compartilhar do blog saem sem UTM. Para piorar, o mesmo artigo recebe utm_campaign "agentes_de_ia" no Orgânico e "agentes-de-ia" na newsletter, e as duas docs também se contradizem.

A URL do site é montada em vários lugares: o SITE_URL do admin cai em localhost se a variável faltar, e já apontou para o domínio .vercel.app; o do site cai em kalidash.com; o template fixa kalidash.com; campaign_links, os rótulos e o channels.ts falam em kalidash.com.br.

Há quatro dialetos de variáveis (text.Render, toResendVars, HUBSPOT_VARS e o fill do editor), três invólucros do Resend com regras diferentes para "configurado" e dois endpoints de teste.

O pedido de "material gratuito" no blog é atendido à mão pela equipe, sem nenhuma ligação com o módulo Materiais, que entrega por código e não capta lead.

Conclusão: a feature atende o envio, mas não a medição. Não dá para saber quais leads cada edição, automação ou compartilhamento trouxe, e as campanhas se dividem no Analytics.

## [E1-taguear-saida-inexistente] (lacuna/alta/M) Não existe um 'taguear link de saída' no servidor: só o botão do artigo e o template feito à mão levam UTM
- evidência:
  - apps/admin/src/features/email/lib/newsletterApi.ts:172 - só o botão do articleEmailHTML recebe utm_source=newsletter&utm_medium=email&utm_campaign=<slug>
  - apps/admin/src/features/email/lib/newsletterApi.ts:162-165 - links internos do corpo do artigo ('/...') viram SITE_URL+href SEM UTM
  - apps/admin/src/features/email/templates/edicao-mensal.html:51 - logo <a href="https://kalidash.com"> sem UTM; linhas 76,81,101,110 UTMs digitadas à mão com placeholder [N]
  - apps/api/internal/automations/automations.go:322-324 - processJob só faz text.Render e envia: nenhum link é tagueado
  - apps/api/internal/newsletter/newsletter_editions.go:348-354 - toBroadcastHTML troca variáveis e põe rodapé, não toca nos links
  - apps/api/main.go:405 - /api/emails/send manda o HTML como veio
  - apps/site/src/app/blog/ShareButtons.tsx:27,83,97,111 - compartilhar (WhatsApp/LinkedIn/X/copiar) usa a URL crua do artigo
  - grep por utm_/SITE_URL em apps/api/internal/{blog,newsletter,automations} não retorna nada
- impacto: Cliques vindos de e-mails automáticos, do corpo das edições, do logo e de compartilhamentos chegam como 'Direto' ou como referrer (o WhatsApp não manda referrer). Não dá para atribuir lead a edição, a fluxo ou a compartilhamento, e a disciplina de UTM depende de alguém lembrar de trocar [N].
- ação: Criar um único serviço no Go: internal/platform/outbound (ou linktag), com Tag(url, utm) e TagHTML(html, policy). Ele só tagueia os hosts do próprio site (site.IsOwnHost, movido de campaign_links.go:157), normaliza com o normalizeUTM único (E3), pula mailto:, {{...}} e o link de descadastro, e não sobrescreve utm_* que já existam. Política por canal declarada em um só lugar: newsletter (source=newsletter, medium=email, campaign=<chave da edição>, content=<slot/caminho>), automação (source=kalidash ou email, medium=email, campaign=<id do fluxo>), 1:1 do CRM, compartilhamento (source=whatsapp|linkedin|x, medium=messaging|social, content=share). Aplicar no envio real e no teste da newsletter (newsletter_editions.go:357/526), no processJob (automations.go:323), no /api/emails/send e numa rota pública que o ShareButtons consome (ou num util TS gerado a partir da mesma tabela). Depois tirar a UTM do articleEmailHTML e as UTMs fixas do edicao-mensal.html, que passa a ter só links limpos. Atualizar docs/tracking.md §2 com as linhas novas.
- arquivos: apps/api/internal/platform/outbound/ (novo), apps/api/campaign_links.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/automations/automations.go, apps/api/main.go, apps/admin/src/features/email/lib/newsletterApi.ts, apps/admin/src/features/email/templates/edicao-mensal.html, apps/site/src/app/blog/ShareButtons.tsx, docs/tracking.md

## [E2-campanha-newsletter-divergente] (duplicata/alta/P) O utm_campaign do mesmo artigo sai de três jeitos (slug com hífen, slug com _ e edicao-[N]), e as docs se contradizem
- evidência:
  - apps/admin/src/features/email/lib/newsletterApi.ts:172 - utm_campaign=${encodeURIComponent(a.slug)} -> 'agentes-de-ia'
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:172 - normalizeUTM(art.slug.replace(/-/g, '_')) -> 'agentes_de_ia'
  - apps/admin/src/features/email/templates/edicao-mensal.html:76 - utm_campaign=edicao-[N]
  - docs/tracking.md:39 - Newsletter: utm_campaign=<slug do artigo>
  - docs/newsletter/README.md:49 - utm_campaign=edicao-[N]
- variantes: (a) Orgânico (Organic.tsx:172): normaliza e troca hífen por _. É o MELHOR para 'tema', porque casa com CampaignLink e com os relatórios. (b) articleEmailHTML: slug cru com encodeURIComponent, sem normalizeUTM. (c) template mensal: chave por edição (boa para medir a edição, ruim para comparar o tema). No merge: o 'tema' (utm_campaign) segue a regra do Orgânico, e a identidade da edição/slot vai para utm_content (ou utm_term), sem perder nenhuma das duas dimensões.
- impacto: No Analytics e na aba Campanhas, o mesmo artigo vira duas ou três campanhas ('agentes_de_ia' do Orgânico, 'agentes-de-ia' da newsletter, 'edicao-3'). A comparação por tema e a contagem de leads por link (LeadCounts por utmKey) não batem.
- ação: Ter uma função única campaignForArticle(slug) = normalizeUTM(slug com '-'->'_'), no Go (outbound) e espelhada no TS a partir da mesma regra. A newsletter passa a usar campaign=<tema> + content=edicao_<aaaamm>_<slot>, ou campaign=newsletter_<aaaamm> + content=<tema>. Escolher UMA convenção e corrigir as duas docs.
- arquivos: apps/admin/src/features/email/lib/newsletterApi.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/email/templates/edicao-mensal.html, docs/tracking.md, docs/newsletter/README.md

## [E3-normalizeUTM-duas-regras] (duplicata/media/P) normalizeUTM tem duas implementações diferentes (TS tira acento e símbolos, Go não), apesar do comentário dizer 'mesma convenção'
- evidência:
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:57-60 - NFD, tira acento, [^a-z0-9_-] removido; comentário 'Mesma convenção da API (normalizeUTM)'
  - apps/api/connect_ingest.go:223-225 - só ToLower + TrimSpace + espaço/'+' -> '_'
  - apps/api/campaign_links.go:198-203 - toLink usa a versão Go
- variantes: A versão TS é a MELHOR (segue docs/tracking.md:24: sem acento, sem caracteres especiais). A Go não tira acento, então 'educação' gravado pela API e 'educacao' gerado pelo admin viram campanhas diferentes. Da Go, preservar o tratamento de '+' como espaço (a TS já faz) e o corte por tamanho do clean().
- impacto: UTM vinda de anúncio ou link manual com acento é gravada diferente da gerada pelo admin, e os relatórios que casam pelo nome normalizado se dividem.
- ação: Levar a regra da TS para internal/platform/text (NormalizeUTM), usada por connect_ingest, campaign_links e o novo outbound. O TS mantém uma cópia com teste de paridade (os mesmos vetores nos dois testes).
- arquivos: apps/api/connect_ingest.go, apps/api/campaign_links.go, apps/api/internal/platform/text/text.go, apps/admin/src/features/traffic/lib/campaignLinks.ts

## [E4-site-url-espalhado] (fragil/alta/M) A URL do site é montada em vários lugares, com padrões diferentes: localhost, .vercel.app, kalidash.com e kalidash.com.br
- evidência:
  - apps/admin/src/shared/lib/site.ts:3-5 - SITE_URL = VITE_SITE_URL ?? 'http://localhost:3000' (usado para o iframe, os links curtos E os links da newsletter)
  - docs/runbooks/publicar-pr1.md:14,58 - VITE_SITE_URL já esteve em https://kalidash-site-one.vercel.app e 'precisa mudar' para www.kalidash.com
  - apps/site/src/lib/siteUrl.ts:2 e apps/site/src/app/layout.tsx:24 - padrão https://kalidash.com
  - apps/admin/src/features/email/templates/edicao-mensal.html:51,110 - https://kalidash.com fixo
  - apps/api/campaign_links.go:22,156-160 - comentário e siteHost falam em kalidash.com.br (aceita os dois)
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:84 - rótulo 'kalidash.com.br/l/abc123'
  - apps/admin/src/features/analytics/lib/channels.ts:152 - base 'https://kalidash.com.br'
  - apps/admin/src/features/blog/pages/Blog.tsx:1454 - prévia SERP 'kalidash.com.br › blog'
  - apps/admin/src/features/materials/pages/Materials.tsx:23 - siteLink com o SITE_URL do admin
- impacto: Uma edição gerada a partir de um artigo com o VITE_SITE_URL errado manda a lista inteira para localhost ou para o preview .vercel.app (que pode nem rodar o tracking de produção). O domínio que aparece nas telas (.com.br) não é o canônico do site (.com), e o template fixo não acompanha uma troca de domínio.
- ação: Ter uma fonte única: SITE_URL na API (env), exposta em /api/public/config ou nas configurações e consumida pelo admin para links que saem. Separar SITE_PREVIEW_URL (iframe) de SITE_PUBLIC_URL (links, links curtos, newsletter). Um módulo Go internal/platform/site com URL() e IsOwnHost() (sai de campaign_links.go:157), usado por outbound, campaign_links e newsletter. Os templates usam um placeholder {{site_url}}, resolvido no envio. Alinhar rótulos e prévias com o domínio canônico.
- arquivos: apps/admin/src/shared/lib/site.ts, apps/site/src/lib/siteUrl.ts, apps/api/campaign_links.go, apps/api/internal/platform/site/ (novo), apps/admin/src/features/email/templates/edicao-mensal.html, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/blog/pages/Blog.tsx

## [E5-dois-motores-de-automacao] (duplicata/alta/M) Dois motores de automação: o do servidor (internal/automations, real) e o do navegador (events.ts + mocks), que simula 'email.enviar' nos mesmos gatilhos
- evidência:
  - apps/admin/src/shared/lib/events.ts:12-13 - 'Motor de eventos do protótipo... Tudo em memória, sem servidor'
  - apps/admin/src/shared/lib/events.ts:135-136 - case 'email.enviar': return 'E-mail enviado (simulado)'
  - apps/admin/src/features/email/mocks/automations.ts:61 - 'Resumo por e-mail ao ganhar' (oportunidade.ganha -> email.enviar)
  - apps/admin/src/features/email/mocks/templates.ts:14 - template de ciclo de vida 'lead.criado' -> email.enviar 'Boas-vindas (Inbound)'
  - apps/admin/src/features/email/pages/Automations.tsx:26 - TEMPLATE_NAMES fixos (não são os EmailTemplate reais)
  - apps/api/internal/automations/automations.go:113-123 - fluxos reais lead-boas-vindas, lead-follow-up, newsletter-boas-vindas, cliente-boas-vindas nos MESMOS eventos
  - apps/admin/src/shared/lib/events.ts:2 - shared/ importa features/email/mocks (dependência invertida)
  - apps/api/crm_automations.go:15-16 - é o adaptador CRM->automations, NÃO um segundo módulo
- variantes: O servidor (internal/automations) é o MELHOR: outbox na transação, idempotência, worker, reenvio e HubSpot. O do navegador some ao recarregar e não roda para lead vindo do site. Do navegador, preservar: o catálogo EVENTS/ACTIONS (visão do produto) e as ações sem equivalente no servidor (ciclo.definir, tarefa.criar/concluir, tag.adicionar, notificar.equipe), que precisam ir para o servidor (workflow) ou continuar explicitamente como 'protótipo'. Remover dele a ação email.enviar e apontar para os fluxos do servidor.
- impacto: Na tela Automações aparecem 'Resumo por e-mail ao ganhar' (ativo, falso) e 'Boas-vindas ao cliente' (real) para o mesmo evento: o usuário acha que tem dois e-mails, ou que um que não existe está rodando. Templates de ciclo de vida citam modelos de e-mail que não existem no EmailTemplate.
- ação: Tirar email.enviar de ACTIONS, de mocks/templates.ts e do TEMPLATE_NAMES. Na aba 'Automações no navegador', mostrar os fluxos de e-mail do servidor como fonte única. Mover o catálogo de eventos para o servidor (E6) e servir as labels. Mover mocks/automations.ts e mocks/templates.ts (que são de workflow/ciclo de vida) para features/workflow e tirar de shared/ o import de feature. Renomear crm_automations.go para crm_email_bridge.go e levar o resendSendJob para a fiação de mail (E11).
- arquivos: apps/admin/src/shared/lib/events.ts, apps/admin/src/features/email/mocks/automations.ts, apps/admin/src/features/email/mocks/templates.ts, apps/admin/src/features/email/pages/Automations.tsx, apps/api/crm_automations.go

## [E6-eventos-como-string-solta] (fragil/media/P) Nomes de evento ('lead.criado', 'newsletter.inscrito', 'oportunidade.ganha', 'etapa.mudou') e seus rótulos repetidos como string em seis lugares ou mais
- evidência:
  - apps/api/connect_projects.go:501-512 - event := in.EmailEvent / 'lead.criado'; ev == 'newsletter.inscrito'
  - apps/api/public_leads.go:411-416 - emailEventForSource
  - apps/api/crm_hubspot.go:49,90-92,131-139 - mesmas strings; backfill recalcula o evento inline (duplica emailEventForSource)
  - apps/api/crm_automations.go:35 - 'oportunidade.ganha'
  - apps/api/internal/automations/automations.go:114-121 - Flows com Event + EventLabel
  - apps/api/internal/hubspot/hubspot.go:107-113 - hubspotProps.Event
  - apps/admin/src/features/email/lib/hubspotApi.ts:31-36 - EVENT_PT (rótulos de novo)
  - apps/admin/src/features/email/mocks/automations.ts:12-33 - EVENTS com rótulos de novo
- impacto: Um erro de digitação ou uma renomeação faz o fluxo parar de disparar em silêncio (Enqueue só filtra f.Event != ev.Event). Os rótulos divergem entre as telas.
- ação: Criar internal/events com constantes tipadas (LeadCreated, NewsletterSubscribed, OpportunityWon, StageChanged) e o rótulo pt-BR. Usar nos dois Enqueue (automations e hubspot) e no CRM. O backfillHubspot passa a chamar emailEventForSource. O admin recebe os rótulos da API (GET /api/email/automations já devolve eventLabel) em vez de ter EVENT_PT.
- arquivos: apps/api/internal/events/ (novo), apps/api/connect_projects.go, apps/api/public_leads.go, apps/api/crm_hubspot.go, apps/api/crm_automations.go, apps/api/internal/automations/automations.go, apps/api/internal/hubspot/hubspot.go, apps/admin/src/features/email/lib/hubspotApi.ts

## [E7-contrato-da-origem-parseado-em-todo-lugar] (duplicata/alta/M) O formato 'blog-newsletter-<lugar>[-material-<slug>]' é montado no site e reinterpretado em sete lugares, com regras diferentes
- evidência:
  - apps/site/src/app/blog/NewsletterSignup.tsx:52 - monta `blog-newsletter-${placement}${origem ? `-${origem}` : ''}`
  - apps/api/public_leads.go:82-84 - isNewsletter = HasPrefix
  - apps/api/tracking.go:220-225 - signupKind: HasPrefix(newsletterSource+'-material')
  - apps/api/crm_hubspot.go:31-38 - extrai kalidash_material com TrimPrefix
  - apps/api/crm_newsletter.go:13 - SQL LIKE 'blog-newsletter%' OR tag; :29 HasPrefix '-material'
  - apps/api/internal/newsletter/newsletter_resend.go:44 - HasPrefix(Source+'-material')
  - apps/admin/src/features/email/pages/Newsletter.tsx:28,54-77 - PREFIX + formSource com fallback regex no sourceName + lerInscricao (lugar/material)
- variantes: Newsletter.tsx:65-77 (lerInscricao) é a variante mais completa: lugar, material, página e utm, e ainda tem fallback para sourceName. As do Go cobrem só pedaços. No merge, levar o parse completo para o servidor e preservar o fallback de sourceName.
- impacto: Mudar o nome de um lugar ou criar um novo (ex.: inscrição pelos Materiais) exige mexer em sete pontos em duas linguagens. Uma divergência faz o segmento do Resend, a propriedade do HubSpot, a conversão (content_category) e a tela contarem coisas diferentes.
- ação: Criar newsletter.ParseSource(source) (placement, material string, ok bool) num só lugar, chamado no ingest. Gravar campos estruturados em customData (signup: {placement, material}) e fazer todos (tracking, HubSpot, Resend, SQL e tela) lerem esses campos em vez de reparsear. O site envia placement e material separados no POST.
- arquivos: apps/api/internal/newsletter/module.go, apps/api/public_leads.go, apps/api/tracking.go, apps/api/crm_hubspot.go, apps/api/crm_newsletter.go, apps/api/internal/newsletter/newsletter_resend.go, apps/admin/src/features/email/pages/Newsletter.tsx, apps/site/src/app/blog/NewsletterSignup.tsx

## [E8-origem-truncada-60] (bug/media/P) A origem é cortada em 60 caracteres: slug de artigo com mais de 35 caracteres chega truncado como 'material pedido'
- evidência:
  - apps/api/public_leads.go:97 - in.Source = clean(in.Source, 60)
  - apps/api/public_leads.go:62-63 - clean corta por runas
  - 'blog-newsletter-material-' tem 25 caracteres; apps/site/src/app/blog/ArticleEnhancer.tsx:133 usa origem={slug} do artigo
  - apps/api/internal/blog/blog.go:85 - slug VARCHAR(255)
  - apps/admin/src/features/email/pages/Newsletter.tsx:74,263 - material = resto da origem; tituloDoSlug mostra o slug cortado
  - apps/api/crm_hubspot.go:34 - kalidash_material vai cortado para o HubSpot
- impacto: Na tela 'Pediram material', a equipe vê um material com nome cortado ou errado e pode mandar o material errado. A propriedade de entrega no HubSpot não casa com o artigo.
- ação: Resolvido por E7: material como campo próprio (id ou slug do artigo/Material, validado) e não como sufixo da origem. Enquanto isso não sai, subir o limite da origem e validar o slug contra Article/Material.
- arquivos: apps/api/public_leads.go, apps/site/src/app/blog/NewsletterSignup.tsx, apps/site/src/app/blog/ArticleEnhancer.tsx

## [E9-lista-de-inscritos-calculada-duas-vezes] (duplicata/media/M) A lista e a contagem de inscritos são calculadas no servidor (sync) e de novo no cliente (tela), com regras levemente diferentes
- evidência:
  - apps/api/crm_newsletter.go:11-38 - newsletterSubscribers: formSource LIKE ou tag, dedupe por e-mail, 'material vence'
  - apps/admin/src/features/email/pages/Newsletter.tsx:54-63 - isNewsletterLead com fallback regex em sourceName (o servidor não tem)
  - apps/admin/src/features/email/pages/Newsletter.tsx:119-153 - dedupe e stats no navegador sobre o leadsStore inteiro
  - apps/admin/src/features/email/components/NewsletterEditions.tsx:112 - 'Sincronizando ... de ${nl.sync.total}' (total do servidor)
- variantes: O servidor é a fonte certa (alimenta o Resend). O cliente é mais rico (lugares, páginas, utm, materiais, primeira/última inscrição) e tem o fallback de sourceName. No merge, um endpoint GET /api/email/newsletter/subscribers devolve o modelo rico, e o sync usa a mesma função.
- impacto: O card 'Inscritos' e o total do sync podem divergir. A tela depende de baixar todos os leads (crmSync pagina 500 por vez) só para contar inscritos.
- ação: Mover lerInscricao e a agregação para o Go (newsletter + crm_newsletter), expor /api/email/newsletter/subscribers (paginado, com stats e CSV) e fazer Newsletter.tsx consumir esse endpoint. O runNewsletterSync e o backfill do HubSpot usam a mesma consulta.
- arquivos: apps/api/crm_newsletter.go, apps/api/internal/newsletter/newsletter_editions.go, apps/admin/src/features/email/pages/Newsletter.tsx, apps/admin/src/features/email/lib/newsletterApi.ts

## [E10-descadastro-nao-volta] (lacuna/media/M) O descadastro no Resend/HubSpot não volta para o Kalidash: a tela conta como inscrito quem já saiu
- evidência:
  - apps/api/internal/newsletter/newsletter_resend.go:56-58 - só evita reinscrever; nenhum webhook ou leitura de 'unsubscribed'
  - grep por unsubscrib/webhook do Resend em apps/api: só o rodapé e o token
  - apps/admin/src/features/email/pages/Newsletter.tsx:197 - 'Inscritos' = leads com a origem/tag, sem estado de assinatura
- impacto: O número de inscritos é maior que a audiência real. A taxa de crescimento e o CSV exportado incluem descadastrados (risco de LGPD se a lista for reimportada em outro lugar).
- ação: Guardar o estado de assinatura no lead (customData.newsletter: subscribed|unsubscribed, at), atualizado por um webhook do Resend (contact.updated) ou por um sync periódico do segmento, e pelo tipo de assinatura no HubSpot. A tela e o CSV filtram por esse estado.
- arquivos: apps/api/internal/newsletter/newsletter_resend.go, apps/api/crm_newsletter.go, apps/admin/src/features/email/pages/Newsletter.tsx

## [E11-tres-wrappers-resend] (duplicata/media/P) Três invólucros do Resend no main e dois no newsletter, com regras diferentes de remetente e de 'configurado'
- evidência:
  - apps/api/emails.go:26-33 - resendSend: se faltar RESEND_FROM_EMAIL usa 'onboarding@resend.dev'
  - apps/api/main.go:405 - o MESMO resendSend usado para e-mail real ao contato da oportunidade
  - apps/api/crm_automations.go:57-59 - resendSendJob (com idempotência)
  - apps/api/modules.go:40-48 - resendJobMailer só adapta o resendSendJob para mail.Sender
  - apps/api/internal/newsletter/newsletter_editions.go:420-422 resendJSON e newsletter_resend.go:51-54 resendDo
  - apps/api/main.go:378 - checa Configured() (só a chave); automations.go:611 e newsletter_editions.go:160 checam CanSend() (chave + remetente)
- variantes: internal/platform/mail/resend.Client já é o cliente único e implementa mail.Sender: é o MELHOR. resendSend é o pior (remetente de teste que o Resend só entrega ao dono da conta, aplicado também a cliente). Preservar do resendSend só a ideia de remetente de teste para o envio de teste, como configuração explícita.
- impacto: Sem RESEND_FROM_EMAIL, o /api/emails/send diz que está configurado e tenta mandar e-mail a cliente com remetente de teste (falha no Resend), enquanto Automações diz 'não configurado'. Cada ponto de troca nos testes é uma variável global diferente.
- ação: Injetar um só mail.Sender (resend.FromEnv()) por Deps em todos os módulos e no main. Nos testes, trocar por um Sender falso. Apagar resendSend, resendSendJob e resendJobMailer. Ter um único Health(): {canSend, from, reason} usado pelas três telas.
- arquivos: apps/api/emails.go, apps/api/crm_automations.go, apps/api/modules.go, apps/api/main.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/newsletter/newsletter_resend.go

## [E12-dois-envios-de-teste] (duplicata/media/M) Dois envios de teste com regras diferentes: /api/emails/test (editor) e /api/email/newsletter/editions/{id}/test
- evidência:
  - apps/api/emails.go:35-77 - limite de 10/h, destinatário = sessão, prefixo vem do cliente
  - apps/admin/src/features/email/Emails.tsx:200-210 - variáveis preenchidas NO NAVEGADOR (regex [a-z_]) e assunto 'Teste: '
  - apps/api/internal/newsletter/newsletter_editions.go:380-415 - sem limite, variáveis no servidor (text.Render), assunto '[Teste] ', rodapé de descadastro
- variantes: O da newsletter é melhor no conteúdo (renderização no servidor, igual ao envio real). O do editor é melhor na proteção (rate limit e validação de assunto). No merge: um POST /api/email/templates/{id}/test (e o da edição chama o mesmo), com renderização e tagueamento do servidor (E1/E13) e o rate limit do emails.go.
- impacto: O teste do editor não mostra o e-mail que o lead vai receber (variáveis e links resolvidos diferente) e o da newsletter pode ser disparado sem limite.
- ação: Unificar num handler em internal/automations (dono do EmailTemplate) que recebe templateId ou o HTML em edição. Reaproveitar o pipeline render -> outbound.TagHTML -> rodapé, com allowRateLimit por e-mail. Emails.tsx deixa de preencher variáveis no cliente.
- arquivos: apps/api/emails.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/automations/automations.go, apps/admin/src/features/email/Emails.tsx

## [E13-quatro-dialetos-de-variavel] (fragil/media/M) Variáveis de modelo em quatro dialetos, e o text.Render apaga qualquer {{...}}, inclusive o {{{RESEND_UNSUBSCRIBE_URL}}}
- evidência:
  - apps/api/internal/platform/text/text.go:68-93 - Render troca todo '{{x}}' (chave desconhecida vira vazio)
  - apps/api/internal/automations/automations.go:322-323 - automação com template que tenha {{{RESEND_UNSUBSCRIBE_URL}}} (ex.: o mensal, tag Newsletter) vira href="}"
  - apps/api/internal/newsletter/newsletter_editions.go:331-345 - toResendVars com troca de marcadores \x00 para proteger {{{ }}}
  - apps/admin/src/features/email/lib/monthlyEdition.ts:8-11 - HUBSPOT_VARS no TS (a newsletter do HubSpot)
  - apps/api/internal/hubspot/hubspot_send.go:17-20,48-53 - HubSpot transacional usa {{ custom.nome }}
  - apps/admin/src/features/email/Emails.tsx:201-204 - fill no cliente só [a-z_]
  - apps/api/internal/automations/automations.go:613 - lista de variáveis fixa
- impacto: Escolher o modelo mensal (feito para broadcast) num fluxo de boas-vindas à newsletter gera um link de descadastro quebrado. Um template com variável do HubSpot vira texto vazio no Resend. Prévia (cliente) e envio (servidor) divergem.
- ação: Criar internal/email/render com um vocabulário canônico ({{nome}}, {{primeiro_nome}}, {{email}}, {{oportunidade}}, {{site_url}}, {{descadastro}}) e adaptadores por destino: Kalidash (preenche), Resend Broadcast (traduz para {{{FIRST_NAME|}}} e {{{RESEND_UNSUBSCRIBE_URL}}}), HubSpot (contact.firstname, unsubscribe_link, custom.*). O Render passa a preservar tokens que não são do vocabulário e a recusar ou alertar na gravação do template. A conversão para o HubSpot sai do TS e vai para o servidor.
- arquivos: apps/api/internal/platform/text/text.go, apps/api/internal/email/render/ (novo), apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/automations/automations.go, apps/admin/src/features/email/lib/monthlyEdition.ts, apps/admin/src/features/email/Emails.tsx

## [E14-teste-newsletter-nao-fiel] (bug/baixa/P) O teste da edição põe um segundo rodapé de descadastro que o envio real não tem
- evidência:
  - apps/api/internal/newsletter/newsletter_editions.go:348-354 - envio real: só adiciona rodapé se NÃO houver o token
  - apps/api/internal/newsletter/newsletter_editions.go:357-364 - teste: troca o token por '#' e depois só verifica `data-unsubscribe`, então template com link próprio (edicao-mensal.html:122) ganha rodapé extra
- impacto: Quem confere o teste vê dois 'Cancelar inscrição' e pode editar o template à toa. O teste deixa de ser a prova do envio.
- ação: Calcular 'tem descadastro' antes de trocar o token (a mesma função nos dois caminhos) ou gerar o teste a partir do toBroadcastHTML, substituindo os tokens do Resend no fim.
- arquivos: apps/api/internal/newsletter/newsletter_editions.go

## [E15-broadcast-reenvio-duplo] (fragil/media/P) Falha de rede depois do /send marca a edição como FAILED e permite enviar de novo: risco de mandar a newsletter duas vezes
- evidência:
  - apps/api/internal/newsletter/newsletter_editions.go:459-465 - erro de transporte no /broadcasts/{id}/send vira erro comum
  - apps/api/internal/newsletter/newsletter_editions.go:530-531 - status FAILED
  - apps/api/internal/newsletter/newsletter_editions.go:270,517 - FAILED pode ser editado e reenviado, e cria um NOVO broadcast
  - apps/api/internal/hubspot/hubspot_send.go:66-72 - variante melhor: transportError.mayHaveArrived impede reenvio automático e pede conferência
- variantes: O tratamento do HubSpot (mayHaveArrived) é o MELHOR e deve ser levado para o newsletter: status 'UNKNOWN/VERIFICAR' com o broadcastId guardado, e consulta GET /broadcasts/{id} antes de permitir reenviar.
- impacto: Um timeout no envio da edição pode fazer a equipe clicar de novo e mandar a mesma edição duas vezes para toda a lista. Ficam broadcasts órfãos no Resend.
- ação: Distinguir 'recusado' de 'sem resposta'. No segundo caso, gravar o status VERIFY com o broadcastId e consultar o estado no Resend antes de liberar outro envio. Reaproveitar o broadcastId existente em vez de criar outro.
- arquivos: apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/platform/mail/resend/resend.go

## [E16-agendada-nunca-vira-enviada] (lacuna/media/M) Edição agendada fica 'Agendada' para sempre e não pode ser cancelada
- evidência:
  - apps/api/internal/newsletter/newsletter_editions.go:533 - único lugar que grava SCHEDULED; grep não acha nada que passe para SENT
  - apps/api/internal/newsletter/newsletter_editions.go:120-127 - não há rota de cancelar ou reagendar
  - apps/admin/src/features/email/components/NewsletterEditions.tsx:155 - mostra 'Sai <data>' mesmo depois da data
- impacto: A lista de edições mente sobre o que saiu, e um agendamento errado só se cancela direto no painel do Resend.
- ação: Criar um reconciliador (no worker de e-mail existente) que consulta GET /broadcasts/{id} das edições SCHEDULED vencidas e grava SENT/sentAt, e uma rota de cancelamento (DELETE no broadcast agendado) que volta a edição para DRAFT.
- arquivos: apps/api/internal/newsletter/newsletter_editions.go, apps/admin/src/features/email/components/NewsletterEditions.tsx, apps/admin/src/features/email/lib/newsletterApi.ts

## [E17-template-apagado-em-uso-pela-edicao] (bug/baixa/P) Apagar um EmailTemplate só confere uso em automações, não em edições da newsletter
- evidência:
  - apps/api/internal/automations/automations.go:505-513 - DELETE checa só EmailAutomation.templateId
  - apps/api/internal/newsletter/newsletter_editions.go:39,316-325 - NewsletterEdition.templateId; o erro 'o modelo desta edição foi apagado' só aparece na hora de enviar
  - apps/api/main.go:374 - automationsModule().EnsureSchema(newsletter.Schema): o schema de um módulo depende de tabela de outro
- impacto: Um rascunho de edição perde o conteúdo em silêncio, e a equipe descobre só ao clicar em Enviar.
- ação: Fazer o DELETE perguntar a uma lista de 'consumidores' do template (hook nas Deps: newsletter registra a checagem) ou usar FK. Tornar explícito o dono do EmailTemplate (um módulo internal/email/templates usado por automations e newsletter).
- arquivos: apps/api/internal/automations/automations.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/main.go

## [E18-boas-vindas-em-dobro-hubspot] (fragil/media/M) Com o HubSpot ligado, o mesmo lead pode receber boas-vindas do fluxo do Kalidash E do fluxo do HubSpot: não há trava
- evidência:
  - apps/api/connect_projects.go:504 e :512 - a mesma transação enfileira EmailJob (automations) e HubspotJob
  - apps/api/internal/hubspot/hubspot.go:107-110 - propriedades orientadas a 'Boas-vindas... entra quando a propriedade fica conhecida'
  - apps/api/internal/automations/automations.go:148-198 - Enqueue não sabe se o HubSpot está tratando o mesmo evento
  - apps/api/internal/newsletter/newsletter_resend.go:96 e newsletter_editions.go:474,579 - a regra 'HubSpot ligado muda o motor' existe só para a newsletter, não para os fluxos
  - apps/admin/src/features/email/pages/Newsletter.tsx:181,203,229 e Automations.tsx (subtitle) - o mesmo if hubspotOn espalhado
- impacto: 🟡 HIPÓTESE (depende da configuração): se a equipe monta o fluxo no HubSpot como a tela orienta e deixa ligado o 'lead-boas-vindas' do Kalidash, o lead recebe dois e-mails de boas-vindas.
- ação: Criar uma estratégia de provedor única (EmailProvider: Resend | HubSpot) decidida num lugar e injetada nos módulos. Ao ligar o HubSpot, marcar cada fluxo como 'quem envia: Kalidash | HubSpot' e impedir os dois para o mesmo evento (validação no PUT de /api/email/automations/{id}, mais um aviso na tela).
- arquivos: apps/api/internal/automations/automations.go, apps/api/internal/hubspot/hubspot.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/modules.go, apps/admin/src/features/email/pages/Automations.tsx, apps/admin/src/features/email/pages/Newsletter.tsx

## [E19-ganho-sem-outbox] (fragil/media/M) Os efeitos de 'oportunidade ganha' estão espalhados em três emissores, fora da transação, cada um refazendo a consulta
- evidência:
  - apps/api/main.go:249-253 - emitOpportunityWon, emitOpportunityWonConversion e emitHubspotOpportunityStage depois do UPDATE
  - apps/api/crm_automations.go:20-40 - enfileira com db (não tx), melhor esforço
  - apps/api/crm_hubspot.go:67-99 - consulta Opportunity+Contact de novo
  - apps/api/offline_conversions.go:157-175 - outra consulta
  - apps/api/connect_projects.go:498-515 - lead.criado É outbox na mesma transação (variante melhor)
- variantes: O caminho de lead.criado (outbox na transação) é o MELHOR. O de ganho perde o e-mail e o HubSpot se a API cair entre o UPDATE e o enqueue.
- impacto: Um ganho registrado pode ficar sem e-mail ao cliente, sem 'cliente desde' no HubSpot e sem conversão offline. Cada novo efeito exige mexer no handler.
- ação: Criar um despachante de eventos de domínio (events.OpportunityWon{ID, email, nome}) emitido na transação do move, com assinantes (automations.Enqueue, hubspot.Enqueue, conversões) gravando no próprio outbox. Uma consulta só monta o payload.
- arquivos: apps/api/main.go, apps/api/crm_automations.go, apps/api/crm_hubspot.go, apps/api/offline_conversions.go

## [E20-legacy-emails-send] (morto/media/P) /api/emails/send (e-mail 1:1 por oportunidade) não tem chamador no admin e fica fora de todas as regras novas
- evidência:
  - apps/api/main.go:358-418 - handleSendEmail; grep em apps/admin e apps/studio não acha chamador (só testes e auth_scopes.go:242)
  - apps/api/main.go:405 - usa resendSend (remetente de teste como fallback)
  - apps/api/main.go:413-414 - erro do INSERT da Note ignorado
  - apps/api/main.go:417 - escreve JSON com Fprintf sem Content-Type
  - docs/ARCHITECTURE.md:27 - 'Parcial... provisório'
- impacto: Superfície de envio a cliente sem template, sem idempotência, sem tagueamento e sem registro garantido na timeline, mantida só por compatibilidade.
- ação: Decidir: (a) apagar a rota, o escopo emails:send e os testes, ou (b) reescrever em internal/automations como 'enviar modelo para contato' (EmailTemplate + render + outbound.TagHTML + mail.Sender com IdempotencyKey + Note na mesma transação) e ligar no LeadSheet/OpportunitySheet. Não manter as duas.
- arquivos: apps/api/main.go, apps/api/emails.go, apps/api/auth_scopes.go, docs/ARCHITECTURE.md

## [E21-material-pedido-vs-materiais] (modelo-errado/alta/G) O 'Material gratuito' do blog (entrega manual por e-mail) e o módulo Materiais (entrega por página com código) resolvem o mesmo problema sem se falar
- evidência:
  - apps/site/src/app/blog/ArticleEnhancer.tsx:130-136 - captura com placement='material', origem=slug do ARTIGO, 'A equipe da Kalidash vai mandar'
  - apps/admin/src/features/email/pages/Newsletter.tsx:200 - 'A equipe envia o material por e-mail' (trabalho manual)
  - apps/api/internal/materials/materials.go:25-37 - Materiais FREE/CODE em /materiais/<slug>, sem captura de lead
  - apps/site/src/app/materiais/MaterialGate.tsx:12-21 - desbloqueio por código, nenhum POST de lead
  - apps/api/internal/automations/automations.go:113-123 - não existe fluxo 'material pedido'
  - apps/api/internal/hubspot/hubspot.go:119-120 - só o HubSpot tem gatilho kalidash_material; no Resend não há entrega automática
- impacto: Cada pedido de material vira tarefa manual (e com nome truncado, E8). Quem baixa um Material não vira lead. A equipe mantém dois cadastros de 'material' (o bloco no HTML do artigo e o Material).
- ação: Fazer o bloco do blog referenciar um Material (materialId/slug no gate). Criar o fluxo pronto 'material-entrega' (evento material.pedido) que envia um modelo com o link tagueado para /materiais/<slug> e o código, se houver. Opcional: captura de lead (nome e e-mail) no Material FREE/CODE com a mesma origem estruturada (E7). A aba 'Pediram material' mostra o Material e o status da entrega (EmailJob).
- arquivos: apps/site/src/app/blog/ArticleEnhancer.tsx, apps/site/src/app/blog/NewsletterSignup.tsx, apps/api/internal/automations/automations.go, apps/api/internal/materials/materials.go, apps/site/src/app/materiais/MaterialGate.tsx, apps/admin/src/features/email/pages/Newsletter.tsx

## [E22-materiais-fora-dos-links-de-divulgacao] (lacuna/media/P) Materiais não aparecem como destino nos links de divulgação, e o admin só oferece o link cru
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:220-223 - destino = SITE_PAGES + artigos publicados; nada de /materiais
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:47-55 - SITE_PAGES sem /materiais
  - apps/admin/src/features/materials/pages/Materials.tsx:23,106,353 - 'Abrir no site' com siteLink sem UTM nem link curto
- impacto: O conteúdo mais divulgado em vídeo e post (material com código) sai sem UTM nem link curto, e a atribuição de leads e cliques dos materiais se perde.
- ação: Incluir os Materiais publicados (e /materiais) no seletor de destino do Orgânico, com tema = normalizeUTM(slug). No editor do Material, botão 'Gerar links de divulgação' que reaproveita linkInputFor e createLink.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/materials/pages/Materials.tsx

## [E23-edicao-sem-resultado] (lacuna/media/M) A edição da newsletter não mostra resultado (cliques ou leads), embora o sistema já conte leads por UTM
- evidência:
  - apps/api/internal/newsletter/newsletter_editions.go:35-55 - NewsletterEdition sem chave de campanha
  - apps/admin/src/features/email/components/NewsletterEditions.tsx:132 - colunas Edição/Modelo/Público/Status/Quando
  - apps/api/campaign_links.go:467-474 - LeadCounts por (source, medium, campaign, content) já existe para os links
- impacto: A pergunta 'esta edição trouxe leads?' fica sem resposta na tela da própria edição. Só é possível respondê-la cavando o Analytics, e nem isso dá se a campanha estiver escrita de três jeitos (E2).
- ação: Gravar na edição a utm_campaign/content aplicada pelo outbound (E1) e reaproveitar o LeadCounts (extraído para um serviço de atribuição compartilhado) para mostrar leads e diagnósticos por edição e por fluxo de automação.
- arquivos: apps/api/internal/newsletter/newsletter_editions.go, apps/api/campaign_links.go, apps/admin/src/features/email/components/NewsletterEditions.tsx

## [E24-split-de-nome-duplicado] (duplicata/baixa/P) A separação primeiro nome/sobrenome está reimplementada em seis lugares
- evidência:
  - apps/api/internal/hubspot/hubspot.go:261-268 - SplitName
  - apps/api/internal/newsletter/newsletter_resend.go:41-43
  - apps/api/internal/newsletter/newsletter_editions.go:404-407
  - apps/api/internal/automations/automations.go:174-178
  - apps/api/tracking.go:350
  - apps/admin/src/features/email/Emails.tsx:201
- variantes: hubspot.SplitName é a melhor (função pura e testável). Levar para internal/platform/text.
- impacto: Uma regra nova (ex.: ignorar 'Dr.', capitalizar) precisa ser feita seis vezes, e {{primeiro_nome}} pode sair diferente no teste e no envio.
- ação: Criar text.SplitName e usar nos módulos. O cliente para de calcular (o render é do servidor, E12/E13).
- arquivos: apps/api/internal/platform/text/text.go, apps/api/internal/hubspot/hubspot.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/automations/automations.go, apps/api/tracking.go

## [E25-slugify-e-acentos-duplicados] (duplicata/baixa/P) slugify e remoção de acento reimplementados no admin (3x) e no módulo Materiais, com resultados diferentes do servidor
- evidência:
  - apps/api/internal/platform/text/text.go:31-40 - Slugify do servidor (sem limite de 120)
  - apps/admin/src/features/materials/pages/Materials.tsx:25-26 - slugify com .slice(0,120) (a prévia do endereço diverge para título longo)
  - apps/admin/src/features/blog/pages/Blog.tsx:659-665 - clientSlugify
  - apps/admin/src/features/workflow/pages/PipelineSettings.tsx:35 - slugify com '_'
  - apps/api/internal/materials/materials.go:130-155 - normalizeCode refaz a tabela de acentos (só áàâãä/éèêë/... e ç) em vez de usar o slugReplacer do text
- impacto: A prévia do endereço no admin pode mostrar um slug diferente do que a API grava. Códigos com acentos fora da lista curta (ex.: 'å', 'ñ') não casam.
- ação: Criar text.Fold (tirar acento) no Go, usado por Slugify, normalizeCode e NormalizeUTM. No admin, um shared/lib/slug.ts único, sem corte diferente do servidor (ou a API devolve o slug previsto via /slug-available, que o blog já tem).
- arquivos: apps/api/internal/platform/text/text.go, apps/api/internal/materials/materials.go, apps/admin/src/features/materials/pages/Materials.tsx, apps/admin/src/features/blog/pages/Blog.tsx

## [E26-comentarios-e-restos-mortos] (morto/baixa/P) Seções vazias e referências a arquivos que não existem mais (pós-modularização)
- evidência:
  - apps/api/internal/automations/automations.go:200 - cabeçalho '---- modelo → e-mail ----' vazio; :209 comentário 'sendError diz se...' sem código
  - apps/admin/src/features/email/lib/emailApi.ts:5 - 'apps/api/email_automations.go' (não existe)
  - apps/api/internal/hubspot/hubspot_send.go:16 - 'email_automations.go'
  - apps/admin/src/features/email/lib/newsletterApi.ts:7 - 'apps/api/newsletter_editions.go' (está em internal/newsletter)
  - apps/admin/src/features/email/components/HubspotPanel.tsx:10 e lib/hubspotApi.ts:5 - 'apps/api/hubspot.go'
  - apps/admin/src/features/materials/pages/Materials.tsx:20 e lib/materials.ts:3 - 'apps/api/materials.go'
  - apps/api/internal/newsletter/newsletter_resend.go:20 - '(emails.go)'
  - docs/tracking.md:57 - 'apps/admin/src/pages/Links.tsx' (não existe; virou traffic/Organic)
- impacto: Quem mantém o código é levado a arquivos inexistentes, e as seções vazias sugerem código que sumiu.
- ação: Apagar os cabeçalhos órfãos e corrigir os caminhos nos comentários e no docs/tracking.md para internal/<módulo>/... e features/traffic/pages/traffic/Organic.tsx.
- arquivos: apps/api/internal/automations/automations.go, apps/api/internal/hubspot/hubspot_send.go, apps/admin/src/features/email/lib/emailApi.ts, apps/admin/src/features/email/lib/newsletterApi.ts, apps/admin/src/features/email/components/HubspotPanel.tsx, apps/admin/src/features/email/lib/hubspotApi.ts, apps/admin/src/features/materials/pages/Materials.tsx, apps/admin/src/features/materials/lib/materials.ts, apps/api/internal/newsletter/newsletter_resend.go, docs/tracking.md


# auditar:admin-analytics

Hoje o Analytics (features/analytics) monta uma coorte de leads criados no período a partir dos stores do CRM e calcula canal, campanha, pipeline e receita no navegador. channels.ts é a regra de canal, acquisitionMetrics.ts agrega e spend.ts cruza o gasto de /api/analytics/spend (Meta e Google por campanha) com o utm_campaign. O Dashboard (dashboard/lib) tem um segundo motor só dele: salesMetrics, commercialMetrics, dashboardMetrics, chartData e funnelData. Esse motor não usa channels.ts: mostra "origem" pelo sourceName do formulário, campanha pela regra último→primeiro toque e um funil por etapa atual. O Pago (traffic) lê outro endpoint da Meta (/api/analytics/ads, por anúncio e dia), cruza com os leads no último toque fixo, inclui arquivados e normaliza campanha de um terceiro jeito. Resultado: o mesmo dado (leads por campanha, origem, conversão, ciclo, funil, variação contra o período anterior, "últimos 30 dias") aparece com números diferentes em telas vizinhas. As regras de identidade (UTM, campanha, período, etapa antiga, toque) estão espalhadas e não batem entre si, e cada tela formata %, inteiro e variação do seu jeito. A feature resolve parte do problema: a lógica do Analytics é a mais completa e é a que deve sobrar. Mas o dono não consegue confiar que "leads da campanha X" é o mesmo número no Dashboard, no Analytics, no Pago e no Orgânico. Também há bugs concretos: "Sem origem" conta leads que têm UTM, o medium community vira "Indicação" ou até Meta Ads, e o gasto de campanha é perdido quando o nome varia.

## [A1-sem-origem-com-utm] (bug/alta/P) "Sem origem" (qualidade do tracking) conta leads que têm UTM quando o toque é o primeiro
- evidência:
  - apps/admin/src/features/analytics/lib/channels.ts:127 — no primeiro toque, sem first_utm e com utm_* no último toque, devolve UNTRACKED_KEY ('direto')
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:186 — quality(): untracked = site.filter(o => o.channel.key === UNTRACKED_KEY), usando o canal do toque escolhido
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:187 — withUtm conta utm_source || first_utm_source: o mesmo lead entra em 'Com UTM' e em 'Sem origem'
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:77 — q = quality(all), com 'all' calculado com o touch da tela
  - apps/admin/src/features/analytics/pages/analytics/Tracking.tsx:25 — texto: 'sem UTM nem referrer'
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:213 — readout manda 'coloque UTM em todo anúncio' quando o alerta liga
- impacto: No modo padrão (primeiro toque), todo lead que descobriu o site direto e voltou por campanha soma em 'Sem origem'. Isso pode ligar o alerta de 30% e mandar a equipe 'colocar UTM' em anúncios que já têm. 'Com UTM' + 'Sem origem' pode passar de 100%. Ao trocar o toque, o número de qualidade muda, e não deveria.
- ação: Separar duas ideias que hoje usam a mesma chave: 'descoberta direta' (um canal do primeiro toque) e 'sem rastreio' (nenhuma pista em nenhum toque). Criar em channels.ts um hasTracking(attribution) que olha utm_*/first_utm_*, gclid/fbclid e referrer externo. quality() deve usar só essa função, sem depender do touch. O canal 'Direto (descoberta)' continua existindo no primeiro toque, com chave própria (ex.: 'direto_descoberta'), diferente de 'direto'.
- arquivos: apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/analytics/pages/analytics/Tracking.tsx, apps/admin/tests/acquisitionMetrics.test.ts

## [A2-toque-divergente] (fragil/alta/M) Primeiro e último toque decididos de jeito diferente em cada tela (Dashboard, Analytics, Pago, Orgânico, API)
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:29 — Analytics: touch 'first' por padrão, com seletor
  - apps/admin/src/features/analytics/lib/channels.ts:142 — campaignOf('first') usa só first_utm_campaign quando há primeiro toque (sem cair no último)
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:177 — Dashboard 'Leads por campanha': utm_campaign (último) || first_utm_campaign
  - apps/admin/src/features/dashboard/lib/chartData.ts:83 — gráfico configurável leads-created: a mesma regra último→primeiro, copiada
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:54 — Pago: outcomes(..., 'last') fixo, sem aviso na tela
  - apps/admin/src/features/traffic/lib/creativeRules.ts:11 — Orgânico: creativeLeads só pelo utm_content do último toque
  - apps/api/campaign_links.go:76 e apps/api/campaign_link_stats.go:251 — leads por link: último toque
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:273 — a tabela 'Links orgânicos' (último toque, desde a criação) fica abaixo da quebra por campanha no toque da tela
- impacto: 'Leads da campanha X' dá um número no Dashboard, outro no Analytics (padrão), outro no Pago e outro na lista de links. Nenhuma tela diz qual regra usou, e o dono não sabe em qual confiar.
- ação: Criar uma fonte única do toque: um módulo de atribuição (ex.: features/attribution/touch.ts) com campaignOf/contentOf/channelOf(lead, touch). A preferência de toque fica num store compartilhado (o padrão segue a decisão de docs/tracking.md, primeiro toque). Dashboard, gráficos, Pago e Orgânico leem essa preferência e mostram um selo 'primeiro/último toque'. Na API, a contagem de leads por link fica como 'último toque' explícito no rótulo, ou ganha ?touch=. Do Dashboard, manter o fallback útil 'Fonte: <utm_source>' para lead sem campanha, como opção do campaignOf.
- arquivos: apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/lib/chartData.ts, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx

## [A3-campanha-duplicada-dashboard] (duplicata/media/P) Leads por campanha implementado três vezes (Analytics, Dashboard widget, gráfico configurável), com leitura crua da atribuição
- evidência:
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:131 — byCampaign via campaignOf (com toque, pipeline, receita, gasto)
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:171-182 — leadCampaigns: lê customData.attribution na mão, com helper 'text' próprio (linha 168)
  - apps/admin/src/features/dashboard/lib/chartData.ts:80-93 — leads-created: a mesma regra de leadCampaigns copiada, com outro 'text' (linha 46)
  - apps/admin/src/features/analytics/lib/channels.ts:27 — attributionOf já existe e é a forma certa de ler a atribuição
  - apps/admin/src/features/dashboard/components/widgets.tsx:470 — widget 'Leads por campanha'
- variantes: Melhor: acquisitionMetrics.byCampaign + channels.campaignOf. Usa a atribuição limpa (attributionOf), respeita o toque e traz pipeline, receita e gasto. Piores: commercialMetrics.leadCampaigns e chartData (só contagem, regra último→primeiro fixa, leitura crua). Preservar delas: o rótulo 'Fonte: <utm_source>' e o balde 'Sem campanha' para lead sem utm_campaign, e o recorte por período da Dashboard.
- impacto: Mudar a regra de campanha exige mexer em três lugares, e eles já divergem do Analytics.
- ação: Apagar leadCampaigns e o bloco de campanha do chartData. Os dois passam a chamar campaignOf(lead, touch, { fallbackSource: true }) do módulo de atribuição. Toda leitura de customData.attribution passa por attributionOf, inclusive em creativeRules.creativeLeads.
- arquivos: apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/lib/chartData.ts, apps/admin/src/features/dashboard/pages/Dashboard.tsx, apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/traffic/lib/creativeRules.ts

## [A4-origem-sourceName-vs-canal] (modelo-errado/alta/M) "Origem" do lead tem três taxonomias: canal (Analytics), nome do formulário (Dashboard e gráficos) e canal do GA4 (Dashboard)
- evidência:
  - apps/admin/src/features/analytics/lib/channels.ts:114 — channelOf: canal de aquisição (UTM, clique, referrer)
  - apps/admin/src/features/dashboard/lib/dashboardMetrics.ts:49-64 — leadOrigins agrupa por l.sourceName (o nome do formulário ou da LP)
  - apps/admin/src/features/dashboard/components/widgets.tsx:530-535 — widget 'Origem dos leads' ('De onde vêm os leads do período, por fonte') usa leadOrigins
  - apps/admin/src/features/dashboard/lib/chartData.ts:88 — dimensão 'source' (rótulo 'Origem') dos gráficos = shortSource(sourceName)
  - apps/admin/src/features/dashboard/lib/chartSpec.ts:72 — OPP_DIMS só tem owner/pipeline/stage: não dá para ver pipeline ou receita por canal ou campanha no Dashboard
  - apps/admin/src/features/dashboard/components/widgets.tsx:266-272 — CHANNEL_PT: taxonomia de canal do GA4 para o widget 'Origem do tráfego'
- impacto: O Dashboard diz 'Origem: Site — diagnostico' e o Analytics diz 'Meta Ads' para o mesmo lead. Os dois respondem a perguntas diferentes (onde entrou e como chegou), mas com o mesmo nome. O dono não consegue montar no Dashboard um gráfico de 'pipeline por canal', que é a pergunta principal.
- ação: Dar nomes certos às duas coisas: 'Formulário de entrada' (sourceName) e 'Canal' (channelOf). Em chartSpec, adicionar as dimensões 'channel' e 'channelGroup' (via channelOf) para leads-created e para as medidas de oportunidade (won-value, opp-created, open-value), ligando a oportunidade ao lead pelo mesmo join do Analytics. O widget 'Origem dos leads' passa a mostrar o canal por padrão, mantendo o outbound por pessoa (que leadOrigins já faz). Mapear o canal do GA4 para ChannelGroup em channels.ts (ex.: GA4_GROUP: 'Paid Social' → 'pago').
- arquivos: apps/admin/src/features/dashboard/lib/dashboardMetrics.ts, apps/admin/src/features/dashboard/lib/chartSpec.ts, apps/admin/src/features/dashboard/lib/chartData.ts, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/analytics/lib/channels.ts

## [A5-identidade-campanha] (fragil/alta/M) Nome de campanha comparado de 5 jeitos (cru, toLowerCase, campaignKey, normalizeUTM, key do paidJoin) e a API usa um sexto
- evidência:
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:131-135 — byCampaign agrupa pela string crua de utm_campaign
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:67 — o filtro do item clicado compara com toLowerCase()
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:96 — campaignChannel com toLowerCase()
  - apps/admin/src/features/analytics/lib/spend.ts:22-24 — campaignKey: sem acento, '_' no lugar de espaço, remove o que não é [a-z0-9_-]
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:61-63 — normalizeUTM: o MESMO regex de campaignKey (duplicado)
  - apps/admin/src/features/traffic/lib/paidJoin.ts:13-14 — key: remove TODOS os separadores, com o comentário falso 'Mesma comparação da API para UTMs'
  - apps/api/connect_ingest.go:223-225 — a API grava só em minúsculas e com espaço→'_' (não tira acento)
  - apps/admin/src/features/analytics/lib/spend.ts:106-107 — mergeCampaigns: o gasto entra na primeira linha com a mesma chave e é apagado (spend.delete), então a segunda fica sem gasto
- impacto: 'diagnóstico' (URL manual) e 'diagnostico' (link do admin) viram duas linhas de campanha, e o gasto vai só para uma delas. Ao clicar uma linha, o gráfico mostra a soma das duas. 'teste-1' e 'teste_1' casam no Pago e não casam no Analytics.
- ação: Uma função única utmKey(), exportada de um módulo de atribuição compartilhado (ex.: shared/lib/utm.ts) e espelhada na API (normalizeUTM em Go tira acento igual), com teste de contrato dos dois lados. byCampaign agrupa por utmKey(campaign) e usa como rótulo a grafia mais frequente. Campaigns, campaignChannel, spend.mergeCampaigns e paidJoin usam essa mesma chave. Apagar campaignKey, normalizeUTM local e paidJoin.key.
- arquivos: apps/admin/src/features/analytics/lib/spend.ts, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/traffic/lib/paidJoin.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/api/connect_ingest.go

## [A6-medium-community] (lacuna/media/P) Medium 'community' oferecido no cadastro de lugar é desconhecido para a regra de canais e pode virar Meta Ads
- evidência:
  - apps/admin/src/features/traffic/lib/placeRules.ts:47 — PLACE_MEDIUMS inclui { id: 'community', label: 'Comunidade ou grupo' }
  - apps/api/organic_places.go:60 — a API aceita community
  - apps/admin/src/features/analytics/lib/channels.ts:71 — OWN_MEDIUM = social|messaging|email|organic|referral (sem community)
  - apps/admin/src/features/analytics/lib/channels.ts:75 — fonte fb/ig/an/msg + medium fora de OWN_MEDIUM ⇒ Meta Ads (pago)
  - apps/admin/src/features/analytics/lib/channels.ts:88 — senão vira outro_<source>, grupo 'indicacao' ('Indicação (sites)')
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:32-33 — o filtro 'Orgânicas' não inclui 'indicacao'
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:140 — byOrganicPiece só considera organico/mensagem
  - docs/tracking.md:28-39 — a tabela de convenção não tem community
- impacto: Um link criado para um grupo ou comunidade (Telegram, Discord, grupo VIP) aparece como 'Indicação (outros sites)', some de 'Orgânicas' e de 'Peça orgânica'. Se a rede tiver UTM 'fb' ou 'ig', o lead conta como mídia paga e entra no custo por qualificado.
- ação: Criar um registro único de mediums (medium → grupo de canal + rótulo), usado por placeRules (opções do cadastro), channels.ts (OWN_MEDIUM e grupo) e docs. community vai para o grupo 'mensagem' (ou um grupo 'comunidade' novo, que isKind trata como orgânico). OWN_MEDIUM sai desse registro, para nunca mais divergir. Acrescentar community na tabela de docs/tracking.md.
- arquivos: apps/admin/src/features/traffic/lib/placeRules.ts, apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, docs/tracking.md, apps/admin/tests/channelsMeta.test.ts

## [A7-peca-organica-dupla] (duplicata/media/M) Leads por peça orgânica calculados de dois jeitos (Analytics por utm_content cru, Tráfego por criativo) e com toques misturados
- evidência:
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:138-145 — byOrganicPiece: o canal vem do toque escolhido, mas content = utm_content || first_utm_content e campanha = último || primeiro (toques misturados)
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:144 — chave = canal|campanha|utm_content cru ('stories_<id>'): a mesma peça em lugares diferentes vira várias linhas, com o ID como rótulo
  - apps/admin/src/features/traffic/lib/creativeRules.ts:4-13 — belongsTo/creativeLeads: agrupa por ID do criativo (sufixo _<id>), só no último toque
  - apps/admin/src/features/traffic/lib/organicCompare.ts:62-70 — byCreative: soma por criativo e separa por lugar
- variantes: Melhor modelo: o do Tráfego (criativo → lugares, via belongsTo), que entende a convenção lugar_peça. O do Analytics tem a vantagem de trazer pipeline, receita e o toque, e isso precisa ser preservado.
- impacto: O Analytics mostra 'Orgânico · Instagram · tema · stories_ab12' e o Tráfego mostra 'Criativo X: 3 leads'. Os números não batem e o rótulo do Analytics é ilegível. No primeiro toque, o canal de um toque fica rotulado com a peça do outro.
- ação: Criar parseContent(utm_content) → { place, creativeId } no módulo de atribuição (junto com belongsTo). byOrganicPiece passa a usar contentOf(lead, touch) e campaignOf(lead, touch) do mesmo toque, e agrupa por creativeId, com o nome do criativo quando houver lista de criativos e quebra por lugar. creativeLeads reaproveita as mesmas funções e o toque compartilhado.
- arquivos: apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/admin/src/features/traffic/lib/organicCompare.ts

## [A8-untagged-nota] (bug/baixa/P) A nota 'N leads sem campanha ficam fora' subestima no primeiro toque
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx:98 — untagged = leads sem utm_campaign E sem first_utm_campaign
  - apps/admin/src/features/analytics/lib/channels.ts:142 — campaignOf('first') devolve '' para lead com primeiro toque sem campanha, mesmo que haja utm_campaign no último
- impacto: No modo padrão, leads que ficaram fora da quebra por campanha não aparecem na contagem do aviso.
- ação: untagged = base.filter(o => !campaignOf(o.lead, a.touch)).length, a mesma função que o agrupamento usa.
- arquivos: apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx

## [A9-pago-arquivados] (bug/media/P) O Pago soma leads arquivados no cruzamento com a Meta
- evidência:
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:54 — joinCrm(report.rows, outcomes(leads, ...)): todos os leads do store
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:62 — cohort() tira archivedAt (é o que o Analytics usa)
  - apps/api/campaign_links.go:466 — a contagem de leads por link também tira os arquivados
  - apps/admin/src/features/traffic/lib/paidJoin.ts:33-35 — joinCrm só filtra por dia
- impacto: Lead arquivado (teste, duplicado, spam) infla os leads, o CPL e as vendas do Pago, e o Pago não bate com o Analytics nem com o Orgânico.
- ação: Paid passa cohort(leads, window do período) para outcomes, ou joinCrm recebe só leads ativos. Melhor: joinCrm aceitar Outcome[] já filtrado pelo módulo de atribuição.
- arquivos: apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/traffic/lib/paidJoin.ts

## [A10-periodos] (duplicata/media/G) Três modelos de período e três fusos para 'últimos 30 dias'
- evidência:
  - apps/admin/src/features/dashboard/lib/salesMetrics.ts:7-15 e 41-49 — Period 'month|30d|90d|year|all'; '30d' = agora − 30×24h (relógio local)
  - apps/admin/src/features/traffic/lib/paidMedia.ts:94-112 — Period 'today|yesterday|7d…90d'; '30d' = 30 dias de calendário incluindo hoje (dia local do navegador)
  - apps/admin/src/features/traffic/lib/period.ts:4-18 — Period {from,to} no dia do Brasil (UTC−3), presets 7/14/28/90/mês/mês passado
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:21 — ymd() duplica paidMedia.isoDay
  - apps/admin/src/features/traffic/lib/paidJoin.ts:34 — dia do lead no fuso do navegador; apps/api/campaign_link_stats.go:255 usa −03:00
  - apps/admin/src/features/analytics/pages/Analytics.tsx:3 — Analytics importa PERIODS do Dashboard
- impacto: Dashboard, Analytics, Pago e Orgânico mostram 'Últimos 30 dias' com janelas diferentes, e um lead da madrugada cai em dias diferentes conforme o fuso de quem abre. A contagem por dia não fecha com a API.
- ação: Criar shared/lib/period.ts a partir de traffic/lib/period.ts (o modelo melhor: intervalo de dias no Brasil, presets e período anterior). Exportar toWindow(range) em ms, prevRange(range) e os presets de cada tela. salesMetrics.periodStart, commercialMetrics.periodWindows, paidMedia.periodDays/isoDay e useAcquisition.ymd passam a usar esse módulo. Usar o mesmo PeriodPicker (traffic/pages/traffic/PeriodPicker.tsx) nas quatro telas. Preservar o 'Tudo' do Dashboard/Analytics e o 'Ontem' do Pago como presets.
- arquivos: apps/admin/src/features/traffic/lib/period.ts, apps/admin/src/features/dashboard/lib/salesMetrics.ts, apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/traffic/lib/paidMedia.ts, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/traffic/lib/paidJoin.ts, apps/admin/src/features/analytics/pages/Analytics.tsx, apps/admin/src/features/traffic/pages/traffic/Paid.tsx

## [A11-variacao-delta] (duplicata/media/P) Variação contra o período anterior implementada 3× e formatada 4×
- evidência:
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:278 — deltaPct (prev > 0)
  - apps/admin/src/features/dashboard/components/widgets.tsx:276 — ratio (a mesma regra, aceita undefined)
  - apps/admin/src/features/traffic/lib/organicCompare.ts:52-55 — change (a mesma regra)
  - apps/admin/src/features/dashboard/components/widgets.tsx:185 — signedPct; apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx:13-17 e OrganicOverview.tsx:46-50 — signed() idênticas entre si; apps/admin/src/features/dashboard/components/AnalyticsChartGallery.tsx:65 — pct com sinal que espera o valor já ×100
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:5,8 — o Analytics importa deltaPct do commercialMetrics e o componente Delta de dashboard/components/widgets.tsx (arquivo de 545 linhas)
- variantes: Melhor: deltaPct (puro, testado) + o componente Delta (seta, tom, 'sem base', 'sem comparação em Tudo'). Preservar o toneOf/data-tone das tabelas do Orgânico.
- impacto: A mesma variação aparece com regra de arredondamento e sinal diferentes ('−8%' com sinal tipográfico em um lugar, contrato ×100 em outro). Mudar a regra de 'sem base' exige mexer em quatro lugares.
- ação: Mover deltaPct para shared/lib/compare.ts (como change(cur, prev)) e Delta para shared/components/Delta.tsx, com formatSignedPct em shared/lib/format.ts. Apagar ratio, organicCompare.change, os dois signed() e signedPct. O demo da galeria usa o mesmo formatador.
- arquivos: apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/shared/lib/format.ts

## [A12-formatacao-numeros] (duplicata/media/M) %, inteiro, dinheiro em centavos e '×' formatados de 8+ jeitos
- evidência:
  - apps/admin/src/features/analytics/components/format.ts:4-9 — money(cents), pct (1 casa abaixo de 10%), times
  - apps/admin/src/features/traffic/pages/traffic/paidFormat.ts:4-10 — show(): dinheiro em centavos, pct com 2 casas abaixo de 10%, times com 2 casas
  - apps/admin/src/features/dashboard/components/widgets.tsx:81 — percent (0 casas); 275 intPt; 311 % inline com 1 casa
  - apps/admin/src/features/dashboard/components/ChartView.tsx:19,32 — int e pct próprios; FunnelShape.tsx:25 — pct com Math.round
  - apps/admin/src/features/traffic/pages/traffic/Instagram.tsx:14-15, OrganicOverview.tsx:38-39, ChannelCreatives.tsx:10-11 — int/pct copiados
  - apps/admin/src/shared/lib/format.ts:2-6 — só formatCurrency em reais existe no shared
- variantes: O melhor modelo é o MetricKind de paidMedia ('money'|'int'|'pct'|'times') com um formatador único. O pct do Analytics tem a melhor legibilidade (1 casa abaixo de 10%). O int do Instagram tem o '—' para ausente (o número que a Meta não entrega não vira 0), e isso precisa ser preservado.
- impacto: A mesma taxa (CTR, conversão) aparece com 0, 1 ou 2 casas conforme a tela. Quem mantém repete o helper em cada página.
- ação: Em shared/lib/format.ts: formatCents, formatInt (com '—' para null ou undefined), formatPct (regra única de casas), formatTimes, formatSignedPct e formatMetric(value, kind). Apagar analytics/components/format.ts (manter SMALL/share como helpers de taxa), paidFormat.ts e os int/pct locais das páginas.
- arquivos: apps/admin/src/shared/lib/format.ts, apps/admin/src/features/analytics/components/format.ts, apps/admin/src/features/traffic/pages/traffic/paidFormat.ts, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/components/ChartView.tsx, apps/admin/src/features/dashboard/components/FunnelShape.tsx, apps/admin/src/features/traffic/pages/traffic/Instagram.tsx, apps/admin/src/features/traffic/pages/traffic/OrganicOverview.tsx, apps/admin/src/features/traffic/pages/traffic/ChannelCreatives.tsx

## [A13-helpers-genericos] (duplicata/media/M) Janela, mediana, top-N+Outros, rótulo dd/mm, segunda-feira, 'leads novos', 'ganhas no período' e 'tarefa atrasada' copiados entre módulos
- evidência:
  - inWindow: apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:55, apps/admin/src/features/dashboard/lib/commercialMetrics.ts:14, apps/admin/src/features/dashboard/lib/dashboardMetrics.ts:9 (inPeriod)
  - mediana: acquisitionMetrics.ts:107-109 (inline), commercialMetrics.ts:30-35, chartData.ts:306 (quantile)
  - top-N + 'Outros': commercialMetrics.ts:22 (topRows), chartData.ts:141 (topWithOthers), dashboardMetrics.ts:60-63 (inline, 'Outras')
  - rótulo dd/mm: commercialMetrics.ts:111 e 215, chartData.ts:132; segunda-feira: commercialMetrics.ts:107 e chartData.ts:119
  - leads novos: commercialMetrics.ts:274 (leadsBetween), dashboardMetrics.ts:37 (newInPeriod), acquisitionMetrics.ts:62 (cohort)
  - ganhas na janela: apps/admin/src/features/dashboard/lib/salesMetrics.ts:66-79 (salesMetrics), commercialMetrics.ts:47, 71, 260 (wonByOwner, salesCycle, wonBetween), chartData.ts:74
  - dashboardMetrics.ts:77 isTaskOverdue = apps/admin/src/features/workflow/lib/taskAlerts.ts:43 isOverdue (idêntico)
- impacto: Cada correção de borda (data inválida, futuro, inclusivo ou exclusivo) precisa ser feita várias vezes. salesMetrics conta ganhas sem data em 'Tudo' e wonBetween não conta: o herói e o KPI 'Valor ganho' podem divergir.
- ação: Criar shared/lib/stats.ts (median, quantile, topWithOthers com rótulo configurável) e shared/lib/time.ts (inWindow, mondayOf, ddmm). Em salesMetrics, uma única wonIn(opps, pipelines, window, { includeUndated }) usada por salesMetrics, wonByOwner, salesCycle, wonBetween e chartData. Um newLeads(leads, window) a partir de cohort(). Apagar isTaskOverdue e usar o de workflow.
- arquivos: apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/lib/dashboardMetrics.ts, apps/admin/src/features/dashboard/lib/chartData.ts, apps/admin/src/features/dashboard/lib/salesMetrics.ts, apps/admin/src/features/workflow/lib/taskAlerts.ts

## [A14-join-lead-oportunidade] (duplicata/media/P) Ligação lead→oportunidade feita duas vezes, e a segunda não filtra isLead/isSample
- evidência:
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:68-77 — outcomes: mapas byId/byLead ignorando isLead e isSample
  - apps/admin/src/features/analytics/lib/analyticsSeries.ts:70-71 — funnel: refaz byId/byLead com TODAS as oportunidades
  - apps/admin/src/features/analytics/lib/analyticsSeries.ts:79-82 — usa esse opp para a posição na etapa, enquanto won/hasOpp vêm do Outcome
- impacto: O funil do Analytics pode posicionar o lead pela oportunidade de exemplo ou de lead enquanto o resumo usa a oportunidade real, e a soma do funil não fecha com 'Pipeline gerado'.
- ação: O Outcome passa a carregar opp (e stage resolvido). funnel() usa o.opp e não recebe mais opps. Uma única função linkOpportunity(lead, index) no módulo de atribuição, usada também pelo join do Dashboard proposto em A4.
- arquivos: apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/analytics/lib/analyticsSeries.ts, apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/analytics/pages/analytics/FunnelView.tsx

## [A15-etapa-legada] (bug/media/P) Etapa antiga resolvida de 3 jeitos: PROPOSAL/NEGOTIATION conta como aberta no KPI e some do funil
- evidência:
  - apps/admin/src/features/dashboard/lib/salesMetrics.ts:18-25 — LEGACY inclui PROPOSAL (40%) e NEGOTIATION (60%) como OPEN
  - apps/admin/src/features/workflow/lib/stages.ts:20-31 — legacyStage só conhece WON/LOST/QUALIFICATION/INBOUND
  - apps/admin/src/features/dashboard/lib/funnelData.ts:31-32 — funnelRows descarta quando resolveStage não acha etapa
  - apps/admin/src/features/dashboard/lib/chartData.ts:61 — dimensão etapa vira 'Sem etapa'
  - apps/admin/src/features/analytics/lib/analyticsSeries.ts:82 — o funil do Analytics usa index.get(opp.stage) ?? firstOpen (um terceiro comportamento)
- impacto: Uma oportunidade antiga em PROPOSAL entra em 'Oportunidades abertas' e na 'Previsão ponderada' do Dashboard, mas não aparece no 'Funil por etapa' nem no gráfico por etapa. Os totais não fecham.
- ação: Uma só resolução: workflow/lib/stages.resolveStage passa a cobrir PROPOSAL/NEGOTIATION, mapeando para a etapa OPEN de nome correspondente ou para a primeira aberta, e devolve kind + probability. salesMetrics.stageInfo vira um wrapper dela (a tabela LEGACY sai daqui, mantendo as probabilidades como fallback). O funil do Analytics usa a etapa resolvida.
- arquivos: apps/admin/src/features/dashboard/lib/salesMetrics.ts, apps/admin/src/features/workflow/lib/stages.ts, apps/admin/src/features/dashboard/lib/funnelData.ts, apps/admin/src/features/analytics/lib/analyticsSeries.ts, apps/admin/tests/stages.test.ts, apps/admin/tests/salesMetrics.test.ts

## [A16-dois-funis] (modelo-errado/media/M) Dois funis com o mesmo nome e semânticas diferentes (fotografia por etapa atual × coorte 'chegou até')
- evidência:
  - apps/admin/src/features/dashboard/lib/funnelData.ts:18-35 — funnelRows: leads ativos e oportunidades parados em cada etapa agora (sem período)
  - apps/admin/src/features/analytics/lib/analyticsSeries.ts:66-90 — funnel: coorte do período, 'chegou até' = está nesta etapa ou depois
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:96 — card 'Funil' no Analytics
  - apps/admin/src/features/dashboard/components/widgets.tsx:173 — mais um 'Funil · conversão' de demonstração
- impacto: O dono vê 'Funil' no Dashboard e no Analytics com números diferentes para o mesmo pipeline, sem explicação. As duas leituras são úteis, mas a falta de nome as faz parecer erro.
- ação: Juntar num módulo funnel.ts com mode 'agora' (fotografia, Dashboard) e 'coorte' (Analytics), a mesma resolução de etapa (A15) e o mesmo join (A14). Títulos explícitos: 'Onde estão agora' × 'Até onde os leads do período chegaram'. O widget do Dashboard pode oferecer o modo coorte com o período da Dashboard.
- arquivos: apps/admin/src/features/dashboard/lib/funnelData.ts, apps/admin/src/features/analytics/lib/analyticsSeries.ts, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/analytics/pages/analytics/Overview.tsx

## [A17-conversao-qualificacao] (modelo-errado/media/M) "Conversão", "qualificados" e "taxa de qualificação" com definições diferentes entre Dashboard e Analytics
- evidência:
  - apps/admin/src/features/dashboard/pages/Dashboard.tsx:143 — conversion = ganhas ÷ TODAS as oportunidades, em todo o histórico (ignora o período)
  - apps/admin/src/features/dashboard/components/widgets.tsx:380 — KPI 'Taxa de conversão' ('Ganhas sobre o total')
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:87-97 e widgets.tsx:451 — 'Taxa de vitória' = ganhas ÷ (ganhas + perdidas): o KPI que de fato mede conversão
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:87 — Analytics: qualificado = status QUALIFIED OU oportunidade fora da etapa de lead
  - apps/admin/src/features/dashboard/lib/dashboardMetrics.ts:34 e 42 — Dashboard: qualificado = só status QUALIFIED; qualifiedRate sobre todos os leads de todo o histórico
  - apps/admin/src/features/dashboard/components/widgets.tsx:463 — o card mostra essa taxa ao lado do seletor de período
  - apps/admin/src/features/crm/lib/leadFlow.ts:172 — oportunidade isSample criada localmente: o Dashboard conta, o Analytics exclui (acquisitionMetrics.ts:72)
- impacto: 'Taxa de conversão' cai conforme as oportunidades abertas crescem (o denominador inclui as abertas) e não muda com o período. 'Qualificados' do Dashboard ≠ 'Qualificados' do Analytics para os mesmos leads.
- ação: Glossário único de métricas em código (ex.: shared/metrics/definitions.ts) com isQualified(lead, opp), isCountedOpp e winRate. Apagar o KPI kpi-conversion (redundante com 'Taxa de vitória') ou redefini-lo como lead → venda da coorte (o rate de acquisitionMetrics, com MIN_BASE). qualifiedRate passa a usar a coorte do período e a regra do Analytics. Filtrar isSample nos dois lados.
- arquivos: apps/admin/src/features/dashboard/pages/Dashboard.tsx, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/lib/dashboardMetrics.ts, apps/admin/src/features/dashboard/lib/salesMetrics.ts, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts

## [A18-ciclo] (duplicata/baixa/P) "Ciclo de venda" com duas origens de data (oportunidade criada × lead criado)
- evidência:
  - apps/admin/src/features/dashboard/lib/commercialMetrics.ts:71-82 — salesCycle: opp.created_at → wonAt, das ganhas no período
  - apps/admin/src/features/dashboard/lib/chartData.ts:288-299 — deals (dispersão e box plot): também opp.created_at
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:93 — cycleDays: lead.createdAt → wonAt (coorte); docs/tracking.md:177 documenta essa
- impacto: Dashboard e Analytics mostram um 'ciclo mediano' diferente para as mesmas vendas, ambos com o nome 'ciclo'.
- ação: Uma função cycleDays(from, wonAt) em shared/metrics, com dois nomes explícitos: 'Ciclo da oportunidade' (Dashboard) e 'Do lead à venda' (Analytics). Mediana via shared/lib/stats (A13).
- arquivos: apps/admin/src/features/dashboard/lib/commercialMetrics.ts, apps/admin/src/features/dashboard/lib/chartData.ts, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/dashboard/components/widgets.tsx

## [A19-visita-lead] (fragil/media/P) "Visita → lead" divide todos os leads (outbound, projetos, importados) pelas sessões do GA4
- evidência:
  - apps/admin/src/features/dashboard/components/widgets.tsx:304 — leads = d.hero.newLeads
  - apps/admin/src/features/dashboard/pages/Dashboard.tsx:174 — newLeads = leadsBetween (todos os leads não arquivados)
  - apps/admin/src/features/dashboard/components/widgets.tsx:311 — conv = leads ÷ sessions
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:185 — quality() já sabe separar os leads do site (sem outbound e sem projeto)
- impacto: Um outbound ou lead de LP conectada infla a conversão do site. A taxa sobe sem o site melhorar.
- ação: Contar só os leads inbound do site, com o mesmo filtro de quality() (exportar siteLeads(outcomes)). Mostrar 'X leads do site em Y sessões'.
- arquivos: apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/pages/Dashboard.tsx, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts

## [A20-ga4-so-no-dashboard] (modelo-errado/media/M) Os dados do site (GA4: sessões, canais, origem/mídia) só existem no Dashboard; o Analytics não tem visitas
- evidência:
  - apps/admin/src/features/dashboard/pages/Dashboard.tsx:80 — o Dashboard busca /api/site-metrics
  - apps/admin/src/features/dashboard/components/widgets.tsx:352-362 — SITE_WIDGETS: resumo, visitantes por dia, 'Origem do tráfego' (canal GA4), 'Origem / mídia', páginas
  - apps/admin/src/features/dashboard/components/widgets.tsx:266-273 — CHANNEL_PT/sourcePt: tradução de canal do GA4 que mora no componente
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:166 — o Analytics declara que 'o admin ainda não coleta' visitantes (eles existem no Dashboard)
  - apps/admin/src/features/analytics/pages/analytics/Tracking.tsx:66-71 — Rastreamento só põe links para o GA4 e o Clarity
- impacto: A tela que responde 'de onde vem o resultado' não sabe quantas visitas cada canal trouxe, então não calcula visita → lead por canal. O Dashboard tem duas taxonomias de canal (GA4 e formulário) sem nenhuma relação com a do Analytics.
- ação: Mover o loader e o tipo SiteMetrics para features/analytics/lib (siteMetricsApi.ts). Mapear o canal do GA4 para ChannelGroup em channels.ts. No Analytics, a aba Visão geral ganha sessões por grupo de canal ao lado de leads (visita → lead por grupo), e Rastreamento mostra o estado da conexão GA4 Data API. O Dashboard mantém os widgets de site consumindo o mesmo lib, sem tradução própria.
- arquivos: apps/admin/src/features/dashboard/pages/Dashboard.tsx, apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/analytics/pages/analytics/Tracking.tsx

## [A21-meta-lida-duas-vezes] (duplicata/media/G) A Meta é lida por dois endpoints (gasto por campanha × anúncio por dia), com caches, limites, avisos de moeda e cruzamentos diferentes
- evidência:
  - apps/api/analytics_spend.go:242-250 — metaSpend: insights level=campaign (Analytics)
  - apps/api/analytics_ads.go:164-165 e 262-290 — anúncio por dia, outro cache (adsCache), limite de 92 dias (Pago)
  - apps/admin/src/features/analytics/lib/analyticsApi.ts:22 e 34 — loadSpend e loadAds
  - apps/admin/src/features/analytics/lib/spend.ts:54-59 currencyNote × apps/admin/src/features/traffic/pages/traffic/Paid.tsx:84 (aviso de moeda refeito)
  - apps/admin/src/features/analytics/lib/spend.ts:97 (cruza por nome de campanha) × apps/admin/src/features/traffic/lib/paidJoin.ts:37-38 (por ID do anúncio, ou campanha + nome do anúncio)
- variantes: Melhor fonte para a Meta: /ads (granular, com estrutura, criativo e dia), da qual o gasto por campanha sai por soma. O cruzamento do paidJoin (por ID do anúncio) é o mais confiável. Do /spend, preservar o Google Ads (que só existe lá) e o cruzamento por nome para anúncios antigos sem ID.
- impacto: 'Investimento' do Analytics e 'Gasto' do Pago, no mesmo período, podem divergir (caches de 15 min separados, fusos, limites). São duas chamadas à Meta e duas regras de cruzamento para manter.
- ação: Na API, o gasto da Meta em /spend sai da mesma leitura cacheada de /ads, somada por campanha. Um único fetch da Meta, com chave de cache compartilhada. No admin, criar paidAttribution.ts: cruza lead↔anúncio por utm_content = ad.id e, sem isso, por utmKey da campanha (A5). spend.ts e paidJoin.ts usam esse módulo. Um único currencyNote.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/admin/src/features/analytics/lib/spend.ts, apps/admin/src/features/traffic/lib/paidJoin.ts, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/analytics/lib/analyticsApi.ts

## [A22-multiconta-fake] (lacuna/baixa/M) O Pago tem seletor de conta e agrupamento de criativo entre contas, mas a API lê uma única conta da Meta
- evidência:
  - apps/api/analytics_spend.go:60 — MetaAccount = um META_AD_ACCOUNT_ID
  - apps/api/analytics_ads.go:165 — base act_<conta única>
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:58 e 77-80 — 'Todas as contas' + lista de contas
  - apps/admin/src/features/traffic/lib/paidMedia.ts:159-191 — creativeGroups: agrupamento 'inclusive entre contas'
  - apps/admin/src/features/traffic/lib/paidSample.ts:259 — só o exemplo tem duas contas
- impacto: Com dados reais, o seletor de conta tem uma opção só e o recurso 'mesmo criativo em outra conta' nunca dispara. A tela promete algo que a integração não entrega.
- ação: Decidir: ou a API aceita uma lista em META_AD_ACCOUNT_ID (separada por vírgula), iterando no metaAdRows e no metaSpend, ou o admin esconde o seletor e o selo 'entre contas' quando houver uma conta.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/traffic/pages/traffic/PaidCreatives.tsx

## [A23-cliente-http-duplicado] (duplicata/media/P) Cliente HTTP reimplementado 5× apesar de shared/api/http.ts ('Toda chamada passa por aqui')
- evidência:
  - apps/admin/src/shared/api/http.ts:1-3, 16, 34 — apiFetch/request/errorOf
  - apps/admin/src/features/analytics/lib/analyticsApi.ts:11-45 — três cópias de fetch + leitura de {error}
  - apps/admin/src/features/traffic/lib/instagramApi.ts:6-16 — getJSON com timeout
  - apps/admin/src/features/traffic/lib/places.ts:10-18 — request próprio
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:23-33 — fetchLeads paginado, a mesma coisa que apps/admin/src/features/crm/lib/crmSync.ts:69-73
- impacto: A política de erro, timeout e cabeçalho fica espalhada. Realtime puxa todos os leads a cada 15 s por um caminho que não atualiza o leadsStore, e as outras abas continuam com o store velho.
- ação: Acrescentar timeoutMs ao ApiInit e usar request<T>() em analyticsApi, instagramApi e places. Realtime reaproveita o loader paginado de crmSync, ou um refresh do leadsStore, em vez de ter seu próprio fetch.
- arquivos: apps/admin/src/shared/api/http.ts, apps/admin/src/features/analytics/lib/analyticsApi.ts, apps/admin/src/features/traffic/lib/instagramApi.ts, apps/admin/src/features/traffic/lib/places.ts, apps/admin/src/features/analytics/pages/analytics/Realtime.tsx, apps/admin/src/features/crm/lib/crmSync.ts

## [A24-24h-e-dominio-duplicados] (duplicata/baixa/P) 'Últimas 24 horas' e o domínio do projeto conectado calculados em dois lugares do Analytics
- evidência:
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:41 — recentBuckets sobre o leadsStore
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:88-91 — a mesma conta sobre o fetch próprio
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:106-115 — projectDomain
  - apps/admin/src/features/analytics/pages/analytics/Realtime.tsx:100 — channelDomain (a mesma regra)
- impacto: Os dois cards de 24 h podem mostrar números diferentes porque leem fontes diferentes.
- ação: Uma função projectDomainOf(lead) em brandLogos ou channels. Com A23 resolvido, os dois cards leem o mesmo store.
- arquivos: apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/analytics/pages/analytics/Realtime.tsx, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/analytics/lib/brandLogos.ts

## [A25-chaves-de-canal] (fragil/baixa/P) Chave de canal com rótulos diferentes (o groupBy fica com o primeiro rótulo que aparecer)
- evidência:
  - apps/admin/src/features/analytics/lib/channels.ts:82 — org_facebook = 'Orgânico · Facebook'
  - apps/admin/src/features/analytics/lib/channels.ts:134 — fbclid sem referrer: a mesma chave org_facebook com 'Orgânico · Facebook/Instagram'
  - apps/admin/src/features/analytics/lib/channels.ts:88 — outro_<source>: o mesmo key para mediums diferentes, com o medium no rótulo
  - apps/admin/src/features/analytics/lib/channels.ts:82-83 — WhatsApp com medium social vira org_whatsapp (organico); com messaging vira 'whatsapp' (mensagem)
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:120 — groupBy usa o rótulo do primeiro Outcome visto
- impacto: O nome da linha de canal muda conforme a ordem dos leads, e o WhatsApp se divide em duas linhas conforme o medium do lugar cadastrado.
- ação: Em channels.ts, uma tabela CHANNEL_DEF (key → label, group, provider). fromUtm e fromReferrer devolvem só a key e o rótulo sai da tabela. WhatsApp é sempre 'whatsapp', qualquer que seja o medium.
- arquivos: apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/analytics/lib/brandLogos.ts

## [A26-tabelas-de-rede] (duplicata/baixa/M) Fonte→rede, plataforma→canal e plataforma→logo espalhados em várias tabelas e strings montadas
- evidência:
  - apps/admin/src/features/analytics/lib/channels.ts:38-41 — NETWORK
  - apps/admin/src/features/analytics/lib/brandLogos.ts:26 — ALIAS {ig, fb, twitter}
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:28-43 — CHANNELS com network e source
  - apps/admin/src/features/analytics/lib/brandLogos.ts:36-43 — providerOfChannel com ifs por key
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:106 e Campaigns.tsx:80 — `${platform}_ads` montado na mão em vez de PLATFORM_CHANNEL
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:120 e Tracking.tsx:52 — p === 'google' ? 'google_ads' : p
- impacto: Uma rede nova (ex.: Telegram, Kwai) precisa ser registrada em 3 ou 4 lugares, e uma esquecida perde logo ou canal.
- ação: Um registro único de fontes (source → nome da rede, aliases, provider de logo, medium padrão), de onde saem NETWORK, ALIAS, CHANNELS e os logos. Usar PLATFORM_CHANNEL + providerOfChannel em vez de montar strings.
- arquivos: apps/admin/src/features/analytics/lib/channels.ts, apps/admin/src/features/analytics/lib/brandLogos.ts, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/analytics/pages/analytics/Campaigns.tsx, apps/admin/src/features/analytics/pages/analytics/Tracking.tsx

## [A27-saude-offline] (fragil/baixa/P) Linha 'Conversões offline' escolhe uma camada por heurística e ignora os campos configured/offline da API
- evidência:
  - apps/admin/src/features/analytics/lib/trackingHealth.ts:46-49 — offLayer = 'meta' se houver qualquer envio Meta, senão ga4: falhas offline do GA4 somem quando a Meta entregou
  - apps/api/analytics.go:39-53 — cada evento tem metaStatus e ga4Status; a API devolve as duas camadas
  - apps/api/analytics.go:31-32 — configured e offline (OFFLINE_CONVERSIONS) no relatório
  - apps/admin/src/features/analytics/lib/analyticsApi.ts:9 — o tipo declara configured e offline, mas nenhuma tela os usa
  - apps/admin/src/features/analytics/lib/trackingHealth.ts:56 — sem envios, diz 'Quando houver, o CRM avisa a Meta e o GA4' mesmo com as conversões offline desligadas
- impacto: A linha offline mostra 'Entregando' com o GA4 falhando, e a tela promete envio que está desligado no servidor.
- ação: A linha offline mostra Meta e GA4 lado a lado (status de cada camada) e usa health.offline para dizer 'desligado'. Se o configured não for usado de propósito (o banco é compartilhado), remover o campo do tipo para não enganar.
- arquivos: apps/admin/src/features/analytics/lib/trackingHealth.ts, apps/admin/src/features/analytics/lib/analyticsApi.ts, apps/admin/src/features/analytics/pages/analytics/Tracking.tsx

## [A28-widgets-exemplo] (morto/baixa/P) 14 widgets 'Exemplos' com números inventados repetem visuais que o gráfico configurável já faz com dado real
- evidência:
  - apps/admin/src/features/dashboard/components/widgets.tsx:154 — grupo 'Exemplos': 'Números de demonstração, não do CRM'
  - apps/admin/src/features/dashboard/components/widgets.tsx:167-183 e 541-542 — SERIES e OTHERS (rosca, funil, radial, dispersão, pareto, heatmap, treemap, box plot, além de radar, cascata e sankey)
  - apps/admin/src/features/dashboard/components/AnalyticsChartGallery.tsx:46-47 — séries CURRENT/PREVIOUS fixas (671 linhas)
  - apps/admin/src/App.tsx:141 — rota /dashboard/demonstracao
  - apps/admin/src/features/dashboard/lib/chartSpec.ts:26-41 — VISUALS reais: donut, bars, pareto, treemap, sunburst, heatmap, scatter, boxplot, radial, funnel
  - apps/admin/src/features/dashboard/components/widgets.tsx:180 — o demo 'Treemap · pipeline: Origem → campanha' promete uma quebra que o motor real não faz (leads-created é só contagem, sem dimensão de canal para oportunidade)
- impacto: O catálogo do Dashboard mistura widgets falsos com reais, e o dono pode montar um painel com dado inventado. São cerca de 700 linhas e um bundle de Recharts só para demonstração.
- ação: Apagar os exemplos que têm equivalente real (rosca, funil, radial, dispersão, pareto, heatmap, treemap, box plot, linha, área, colunas). Manter radar, cascata e sankey só se houver medida real planejada, senão apagar também. Avaliar remover AnalyticsChartGallery e DashboardDemo. A promessa 'pipeline por origem → campanha' passa a ser real via A4.
- arquivos: apps/admin/src/features/dashboard/components/widgets.tsx, apps/admin/src/features/dashboard/components/DemoWidgets.tsx, apps/admin/src/features/dashboard/components/AnalyticsChartGallery.tsx, apps/admin/src/features/dashboard/pages/DashboardDemo.tsx, apps/admin/src/App.tsx

## [A29-dependencias-invertidas] (fragil/media/G) Dependências entre features invertidas: o Analytics depende do Dashboard, o Tráfego depende do Analytics, e há um import circular de tipo
- evidência:
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:5 — importa stageInfo/toCents de dashboard/lib/salesMetrics
  - apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts:6-7 — Period e periodWindows do Dashboard
  - apps/admin/src/features/analytics/pages/analytics/Overview.tsx:8 — componente Delta de dashboard/components/widgets.tsx
  - apps/admin/src/features/analytics/lib/analyticsApi.ts:3 importa MetaRow de traffic/lib/paidJoin, e paidJoin.ts:1-2 importa de analytics/lib (ciclo)
  - apps/admin/src/features/traffic/pages/traffic/Paid.tsx:8-12 e Instagram.tsx:4-5 — o Tráfego usa analytics/components (SourceLogo, parts.Segmented) e analytics/lib
  - apps/admin/src/features/workflow/pages/Tasks.tsx:3 — pipelineStats mora em dashboard/lib, mas só o workflow usa
- impacto: Não existe dono claro das regras de domínio: mexer no Dashboard quebra o Analytics, e o Pago carrega a lib inteira do Analytics. Isso viola a responsabilidade única pedida e dificulta testar cada tela isolada.
- ação: Extrair camadas: shared/metrics (estágio, dinheiro em centavos, período, comparação, estatística), features/attribution (channels, campaign/content/touch, utmKey, outcomes/cohort, paidAttribution) e shared/components (BrandLogo/ChannelLogo, Segmented, BarList, Delta). Analytics, Dashboard e Tráfego passam a consumir essas camadas e nunca uns aos outros. Mover loadAds e AdsReport para traffic/lib, e pipelineStats para workflow/lib.
- arquivos: apps/admin/src/features/analytics/lib/acquisitionMetrics.ts, apps/admin/src/features/analytics/lib/analyticsApi.ts, apps/admin/src/features/analytics/pages/analytics/useAcquisition.ts, apps/admin/src/features/analytics/pages/analytics/Overview.tsx, apps/admin/src/features/traffic/lib/paidJoin.ts, apps/admin/src/features/traffic/pages/traffic/Paid.tsx, apps/admin/src/features/dashboard/lib/pipelineStats.ts, apps/admin/src/features/workflow/pages/Tasks.tsx

## [A30-docs-desatualizadas] (fragil/baixa/P) docs/tracking.md descreve um caminho e uma ordem da regra de canais que não batem com o código
- evidência:
  - docs/tracking.md:166 — cita apps/admin/src/lib/channels.ts (hoje apps/admin/src/features/analytics/lib/channels.ts)
  - docs/tracking.md:179-182 — ordem: Google Ads (gclid ou cpc) antes de Meta Ads (paid_social)
  - apps/admin/src/features/analytics/lib/channels.ts:129-131 — o código avalia a UTM antes de gclid/gbraid/wbraid (lead com utm social e gclid vira orgânico, não Google Ads)
  - apps/admin/src/features/analytics/lib/channels.ts:70-75 — regra META_PLACEMENT (fb/ig/an/msg) só aparece de passagem na doc (linha 44)
- impacto: Quem segue a doc para conferir um número chega a outra conclusão e não acha o arquivo citado.
- ação: Atualizar a seção 9 junto com A6 e A25: caminho certo, ordem real (UTM → clique → referrer) e a tabela de mediums gerada a partir do registro único (ou citando-o).
- arquivos: docs/tracking.md


# auditar:data-model

Hoje o esquema nasce na subida: initDB (main.go:87-114) chama uns 15 ensure*Schema, um de cada jeito: CREATE IF NOT EXISTS e ADD COLUMN com checagem em information_schema (crm, workflow, auth), ALTER que trata o erro "Duplicate column" pelo texto (blog, Opportunity.wonAt), MODIFY condicional (connect). Uns derrubam a API (Fatal), outros só vão para o log. As rotas ficam numa SEGUNDA lista, em main() (main.go:424-464). Há registros escondidos: Instagram dentro de spend, Tag dentro de workflow, DDL do MCP dentro do registro de rota, NewsletterEdition criada pelo módulo de automações. A collation usa uma terceira lista à mão, que já está incompleta (collation.go:24-36). Os módulos de internal/* seguem um padrão bom (New(db, Deps), EnsureSchema, Register, StartWorker, Tables). Arquivos soltos no pacote main fazem a mesma coisa com variáveis globais. Background: só EmailJob e HubspotJob passam pelo outbox (internal/platform/outbox: Claim seguro entre instâncias, AfterFailure, Every). Conversões Meta/GA4 (lead, QualifiedLead, Purchase), contato no Resend, sincronização da newsletter e revalidate do site saem em goroutines soltas, com nova tentativa só em memória. A TrackingEvent registra o status, mas ninguém reenvia. Os dados de atribuição ficam só em Lead.customData (JSON, sem índice) e são agregados 4 vezes de 4 jeitos (API LeadCounts, API LeadDays, admin creativeLeads, admin acquisitionMetrics). Cliques ficam em duas tabelas que não batem (CampaignLink.clicks e CampaignLinkClickDay). Peça e lugar se ligam ao link só pela string do utm_content. Conclusão: as features funcionam no caminho feliz, mas não resolvem por completo "medir e devolver conversão" (envios se perdem num restart, telas mostram números diferentes para o mesmo link). Organização proposta: (1) um registro de módulos (interface com Name, Enabled, Tables, EnsureSchema, Register, Workers) numa lista só, que gera também a lista da collation; (2) internal/platform/migrate com AddColumn, Modify e AddIndex idempotentes; (3) um outbox genérico (tabela OutboxJob com topic, chave única e payload) e handlers por tópico: email.send, hubspot.upsert, meta.capi, ga4.mp, resend.contact, site.revalidate. Os eventos de domínio (lead.criado, lead.qualificado, oportunidade.ganha, etapa.mudou) gravam na mesma transação da mudança; (4) novos módulos internal/: tracking (TrackingEvent + conversões), traffic (CampaignLink, ClickDay, Creative, OrganicPlace, stats), attribution (colunas geradas/tabela e uma consulta única de leads por UTM/peça), analytics/ads (cliente Meta + cache único); (5) internal/platform/cache (TTL + singleflight) e internal/platform/ratelimit (janela deslizante) substituindo as 4 cópias de cada.

## [A1-conversoes-fora-do-outbox] (modelo-errado/alta/G) Conversões Meta/GA4, contato no Resend e revalidate saem em goroutines sem persistência: a TrackingEvent é um outbox sem worker
- evidência:
  - apps/api/tracking.go:243-245 dispatchConversion = go deliverConversion(...)
  - apps/api/tracking.go:249-269 deliverConversion: 2 goroutines, retrySend em memória
  - apps/api/tracking.go:271-287 retryDelays {0, 2s, 8s} com time.Sleep dentro da goroutine; depois de 3 tentativas fica 'failed' para sempre
  - apps/api/tracking.go:105-117 TrackingEvent tem metaStatus/ga4Status 'pending' por padrão, sem índice de status e sem nenhum leitor que reenvie (grep: só analytics.go:40 e 63 leem a tabela)
  - apps/api/offline_conversions.go:103-105 dispatchOffline = go deliverOffline(...)
  - apps/api/offline_conversions.go:107-118 deliverOffline: Claim e logo MarkLeadSaved ('marca como processado') ANTES de enviar; se o processo cair no meio, o Purchase/QualifiedLead nunca sai, porque o reenvio cai em claimDone
  - apps/api/internal/newsletter/newsletter_resend.go:103-107 contato no Resend em goroutine solta, só log se falhar
  - apps/api/internal/newsletter/newsletter_editions.go:598-600 sincronização em massa em goroutine com estado em memória (syncNow), sem coordenação entre instâncias
  - apps/api/revalidate.go:23-41 aviso ao site em goroutine, sem nova tentativa
  - apps/api/internal/platform/outbox/outbox.go:60-107 já existe Claim seguro, AfterFailure e Every; só EmailJob e HubspotJob usam
- impacto: Um deploy ou restart durante um envio perde a conversão: o lead fica 'pending' para sempre na Saúde do tracking, e a Meta/GA4 deixa de receber Lead, QualifiedLead ou Purchase. A campanha otimiza com menos sinal do que de fato aconteceu. Erro 5xx da Meta por mais de 10 s vira 'failed' definitivo, sem reenvio pela tela, ao contrário de EmailJob e HubspotJob, que têm retry de 1 min a 2 h e reenvio manual. Quem mantém tem dois modelos de fila para a mesma necessidade.
- ação: Criar um tópico de outbox por canal (meta.capi, ga4.mp, resend.contact, site.revalidate) usando internal/platform/outbox (Claim + AfterFailure + Every). Opção A, preferida: uma tabela genérica OutboxJob (id, topic, idempotencyKey UNIQUE, payload JSON, status, attempts, runAt, lockedAt, lastError, result, createdAt, sentAt), com um handler por tópico registrado num dispatcher único. EmailJob e HubspotJob migram para ela ou ficam como views de compatibilidade. Opção B, menor: uma tabela ConversionJob (eventId, channel) com o mesmo formato de EmailJob. A TrackingEvent fica só com a idempotência da captura (eventId, name, source, leadSaved) e ganha um 'processedAt' para as offline, no lugar de reaproveitar leadSaved. O status por canal passa a vir dos jobs (a saúde do tracking lê por topic/status). O payload deve ser o conversionEvent já montado (com IP/UA/attr), para o reenvio ser idêntico. Preservar: event_id fixo (qualified-<lead>, won-<opp>), a dedupe da Meta, o 'skipped' quando a camada não está configurada e a regra 4xx = não repetir (postJSON em tracking.go:289-305, que vira mail.Retryable/SendError).
- arquivos: apps/api/tracking.go, apps/api/offline_conversions.go, apps/api/analytics.go, apps/api/public_leads.go, apps/api/revalidate.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/internal/newsletter/newsletter_editions.go, apps/api/internal/platform/outbox/outbox.go

## [A2-eventos-de-dominio-3-jeitos] (duplicata/alta/G) O mesmo evento de domínio vai para e-mail, HubSpot e Meta/GA4 por três mecanismos diferentes (na transação, depois do commit e em goroutine), com lacunas
- evidência:
  - apps/api/connect_projects.go:504-517 lead.criado: EmailJob e HubspotJob na MESMA transação do lead (outbox correto)
  - apps/api/main.go:249-254 oportunidade.ganha: emitOpportunityWon, emitOpportunityWonConversion e emitHubspotOpportunityStage depois do UPDATE, fora de transação
  - apps/api/crm_automations.go:34-39 enqueueEmailEvent(db, ...) sem tx: se falhar, só log
  - apps/api/crm_hubspot.go:96 hubspot.Enqueue(db, ...) sem tx
  - apps/api/lead_lifecycle.go:365 emitLeadQualified depois do qualifyTx, sem HubSpot e sem e-mail
  - apps/api/crm_leads.go:337-355 PUT do lead que muda etapa/funil não emite etapa.mudou para o HubSpot (só a oportunidade emite, crm_hubspot.go:90)
  - apps/api/internal/hubspot/hubspot.go:113-118 a propriedade kalidash_etapa promete 'Fluxo por etapa do funil', mas só oportunidades a alimentam
- impacto: O mesmo 'ganho' pode gravar o EmailJob e não o HubspotJob, ou o contrário (sem atomicidade). A etapa do lead no HubSpot fica parada enquanto o lead anda no funil do Kalidash, então fluxos por etapa não disparam para leads. Cada novo destino (Google Ads offline, WhatsApp) exige editar N pontos de chamada.
- ação: Criar internal/events (ou crm/events) com Emit(tx, Event{Name, EntityKind, EntityID, ...}). Ele grava na mesma transação uma linha por assinante no OutboxJob (achado A1). Assinantes declarados num lugar só: automations (e-mail), hubspot (props), tracking (meta/ga4 offline), newsletter (resend). Pontos de emissão: IngestLead (já em tx), qualifyTx, handleMoveOpportunity (colocar o UPDATE e o Emit numa tx) e o PUT do lead quando etapa/funil mudam (novo etapa.mudou para leads). Preservar: as chaves de idempotência fluxo:entidade:id de EmailJob (automations.go:183), a regra newerSentProps do HubSpot (hubspot.go:423-445) e o filtro INBOUND/teste/projeto das offline (offline_conversions.go:72-89).
- arquivos: apps/api/main.go, apps/api/crm_automations.go, apps/api/crm_hubspot.go, apps/api/offline_conversions.go, apps/api/lead_lifecycle.go, apps/api/crm_leads.go, apps/api/connect_projects.go, apps/api/modules.go

## [A3-leads-por-utm-4-implementacoes] (duplicata/alta/M) Leads por UTM/peça calculados 4 vezes, com regras divergentes (contagem duplicada entre links e utm_term ignorado)
- evidência:
  - apps/api/campaign_links.go:467-490 LeadCounts: agrupa Lead por (source, medium, campaign, content), tudo o histórico
  - apps/api/campaign_links.go:231-235 cada link recebe counts[key]: dois links ativos com as mesmas 4 UTMs (destino ou utm_term diferentes; o fingerprint em campaign_links.go:163-166 inclui destino e term) mostram o MESMO total cada um, contando o lead em dobro na lista
  - apps/api/campaign_link_stats.go:178-181 LeadDays/buildLinkStats: o mesmo lead conta só no primeiro link (ids[0]); a regra é diferente da lista
  - apps/admin/src/features/traffic/lib/creativeRules.ts:7-14 creativeLeads: no navegador, filtra TODOS os leads da store pelo sufixo do utm_content
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:77 leads por criativo = creativeLeads(leads, id); cliques = soma de l.clicks
  - apps/admin/src/features/analytics/lib/acquisitionMetrics.ts:137-142 Orgânico por peça: outra agregação no admin, com fallback para first_utm_content
- impacto: A coluna Leads da lista de links, o Orgânico > Geral (período), o painel do criativo e o Analytics mostram números diferentes para a mesma peça. A lista infla quando há links com UTMs repetidas. O admin precisa baixar todos os leads (crmSync.fetchAll) para contar por criativo.
- ação: Uma fonte única no servidor: um módulo attribution com LeadsBy(filter{from,to,linkId|creativeId|placeId|utm}) que devolve contagens por link, peça, lugar e dia, sempre com a mesma regra (último toque, arquivados fora, um lead conta num único link: o de match exato, incluindo utm_term, e só então o primeiro por createdAt). Usar em /api/blog/links, /links/stats e numa nova /api/blog/creatives/stats; o admin passa a só exibir. Manter de cada variante: o período e o anterior com o dia em BRT (campaign_link_stats.go), o fallback first_utm_* de acquisitionMetrics como métrica 'primeiro toque' separada, e a regra belongsTo (id puro ou sufixo _id) até existir a coluna creativeId (achado A6).
- arquivos: apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx, apps/admin/src/features/analytics/lib/acquisitionMetrics.ts

## [A4-cliques-em-duas-tabelas] (duplicata/media/P) CampaignLink.clicks e CampaignLinkClickDay guardam o mesmo clique em dois UPDATEs sem transação, e as telas usam um ou outro
- evidência:
  - apps/api/campaign_links.go:445 UPDATE CampaignLink SET clicks = clicks + 1, lastClickAt
  - apps/api/campaign_links.go:448 em seguida CountClickDay; cada falha só vai ao log, não há transação
  - apps/api/campaign_link_stats.go:215 INSERT ... ON DUPLICATE KEY UPDATE clicks = clicks + 1
  - apps/api/campaign_link_stats.go:13-16 o comentário admite que cliques anteriores à tabela diária ficam 'só no total'
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:77 painel do criativo soma l.clicks (total histórico), enquanto o Orgânico > Geral usa ClickDays por período
- impacto: O total da lista e a soma por dia divergem para sempre: histórico antigo, ou uma das escritas que falhou. A pessoa vê '120 cliques' num lugar e '87' no outro para o mesmo link.
- ação: CampaignLinkClickDay vira a fonte da verdade. Migração única: para cada link com clicks > SUM(ClickDay), inserir a diferença num dia de referência (DATE(createdAt) ou uma coluna CampaignLink.clicksBefore com o legado, exibida como 'antes de <clicksSince>'). Depois: Resolve só faz o INSERT ... ON DUPLICATE KEY. Total = SUM(clicks) (a lista usa um LEFT JOIN agregado) e lastClickAt = MAX(day), ou um único UPDATE na mesma tx. Remover o incremento de CampaignLink.clicks. Preservar o filtro de robôs e a deduplicação (campaign_links.go:301-306, 337-375).
- arquivos: apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/admin/src/features/traffic/pages/traffic/Organic.tsx

## [A5-atribuicao-em-json-sem-indice] (fragil/media/M) A atribuição só existe em Lead.customData (JSON), lida com JSON_EXTRACT em consultas quentes; a tabela Lead não tem índice de createdAt, archivedAt nem convertedOpportunityId
- evidência:
  - apps/api/crm_schema.go:84-113 Lead: índices só em (pipelineId, stageId, status), personId e companyId; customData JSON NULL
  - apps/api/campaign_links.go:468-475 GET /api/blog/links varre Lead inteira com 4 JSON_EXTRACT a cada requisição
  - apps/api/campaign_link_stats.go:248-256 stats: JSON_EXTRACT + CONVERT_TZ + filtro de createdAt sem índice
  - apps/api/crm_newsletter.go:12-14 inscritos: JSON_EXTRACT ... LIKE 'blog-newsletter%' OR JSON_CONTAINS(tags, '"Newsletter"')
  - apps/api/crm_hubspot.go:105-107 backfill com JSON_EXTRACT
  - apps/api/offline_conversions.go:138 WHERE convertedOpportunityId = ? (sem índice) em todo movimento para Ganho
  - apps/api/offline_conversions.go:79-88 projectId, match e attribution lidos do JSON
- impacto: Cada abertura da tela Links e cada troca de período fazem scan completo com parse de JSON. Isso cresce linearmente com os leads e não aproveita índice. Uma mudança de chave no JSON (ex.: utm_content → content) quebra as contagens em silêncio, sem erro de compilação.
- ação: Adicionar colunas geradas STORED em Lead: utmSource, utmMedium, utmCampaign, utmContent, utmTerm (AS customData->>'$.attribution.utm_*'), formSource e projectId, com índices (archivedAt, createdAt), (utmCampaign, utmContent) e convertedOpportunityId, via o migrador único (achado A10). Alternativa mais limpa: uma tabela LeadTouch (leadId, touch FIRST|LAST, source, medium, campaign, content, term, gclid, fbclid, landing, linkId, creativeId, placeId, at), gravada em IngestLead na mesma tx. As consultas de A3 passam a usar as colunas. O JSON continua guardando o bruto (match, cookies).
- arquivos: apps/api/crm_schema.go, apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/api/crm_newsletter.go, apps/api/connect_projects.go, apps/api/offline_conversions.go

## [A6-peca-e-lugar-ligados-por-string] (modelo-errado/media/M) Creative e OrganicPlace não têm chave em CampaignLink: o vínculo é a convenção '<lugar>_<idDaPeça>' no utm_content, reinterpretada em vários pontos
- evidência:
  - apps/api/creatives.go:14-16 'O ID entra no fim do utm_content dos links curtos da peça'
  - apps/api/creatives.go:131-132 newCreativeID sem '_' só para o sufixo funcionar
  - apps/api/campaign_links.go:38-57 CampaignLink: nenhuma coluna creativeId/placeId
  - apps/api/organic_places.go:56-58 o slug do lugar não pode ter '_' porque ele separa lugar e peça
  - apps/admin/src/features/traffic/lib/creativeRules.ts:4 belongsTo = endsWith('_'+id)
  - apps/admin/src/features/traffic/lib/organicCompare.ts:14-15 placeOf: startsWith(content+'_')
  - apps/admin/src/features/traffic/pages/traffic/Organic.tsx:35 channelOfLink: igualdade de string ch.content+'_'+id
- impacto: Renomear o slug de um lugar, uma peça com utm_content digitado à mão ou um lugar cujo slug é prefixo de outro (ex.: 'grupo' e 'grupo-vip') já basta para o clique ou o lead ir para a peça ou o lugar errado. Não dá para perguntar ao banco 'cliques da peça X' sem LIKE.
- ação: Adicionar CampaignLink.creativeId e CampaignLink.placeId (NULL, indexados), preenchidos no POST /api/blog/links (o admin já sabe a peça e o lugar ao criar: linkInputFor em campaignLinks.ts:63-72). Backfill único que aplica belongsTo/placeOf aos links existentes. O utm_content continua com a mesma convenção (é o que chega ao GA4/Meta), mas deixa de ser a chave interna. Para leads: no redirect /l/<code>, propagar o código do link (ex.: kl=<code>) para o site guardar em attribution.link_code. Assim o lead aponta para o link por id, não por 4 UTMs (resolve a ambiguidade do A3).
- arquivos: apps/api/campaign_links.go, apps/api/creatives.go, apps/api/organic_places.go, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/creativeRules.ts, apps/admin/src/features/traffic/lib/organicCompare.ts, apps/admin/src/features/traffic/pages/traffic/Organic.tsx

## [A7-lugares-fixos-duplicados] (duplicata/media/P) Os lugares fixos existem em código no admin (CHANNELS) e de novo na API (presetPlaces), fora da tabela OrganicPlace
- evidência:
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:28-43 CHANNELS hardcoded
  - apps/api/organic_places.go:62-68 presetPlaces hardcoded com as mesmas 14 combinações
  - apps/api/organic_places.go:87-89 recusa por presetPlaces
  - apps/admin/src/features/traffic/lib/creativeRules.ts:17-22 placementTip por id fixo ('ig-bio', 'ig-stories'...)
- variantes: (1) apps/admin/src/features/traffic/lib/campaignLinks.ts:28-43 CHANNELS: rede, nome, source, medium e content; é a variante mais completa (tem nome legível e id usado em placementTip). (2) apps/api/organic_places.go:63-68 presetPlaces: só 'source|content', para recusar cadastro repetido. (3) A tabela OrganicPlace (organic_places.go:25-38), só com os cadastrados. Melhor: uma lista única na tabela, preservando nome, medium e dica (tip) do admin.
- impacto: Adicionar ou renomear um lugar fixo exige mudar dois apps em sincronia. Se só um mudar, a API aceita duplicar um lugar fixo ou o admin mostra um lugar que a API não conhece.
- ação: Semear os 14 fixos em OrganicPlace com builtIn=1 (INSERT IGNORE no EnsureSchema do futuro módulo traffic) e colunas tip e sortOrder. GET /api/blog/places devolve fixos + cadastrados; o arquivamento de builtIn é recusado. Apagar CHANNELS e presetPlaces; placementTip passa a ler p.tip. Preservar os ids legíveis ('ig-bio') como id dos fixos, para não quebrar placementTip nem os testes.
- arquivos: apps/api/organic_places.go, apps/admin/src/features/traffic/lib/campaignLinks.ts, apps/admin/src/features/traffic/lib/creativeRules.ts

## [A8-registro-de-modulos-espalhado] (fragil/media/G) Esquema, rotas e workers registrados em listas separadas, com registros escondidos e padrões diferentes (internal/* com Module vs arquivos soltos com globais)
- evidência:
  - apps/api/main.go:87-114 lista de ensure*Schema (com flags)
  - apps/api/main.go:424-464 outra lista de register*/Register, que precisa repetir as mesmas flags
  - apps/api/analytics_spend.go:146 registerInstagramRoutes escondido dentro de registerAnalyticsSpendRoutes
  - apps/api/workflow_schema.go:94 e 171 tagsModule().EnsureSchema()/Register escondidos dentro de workflow (Tag só existe com WORKFLOW_API=1)
  - apps/api/mcp_oauth.go:519-520 DDL (ensureMCPOAuthSchema) dentro do registro de rota, depois de alignCollations
  - apps/api/main.go:98 automationsModule().EnsureSchema(newsletter.Schema): a tabela da newsletter é criada pelo módulo de automações
  - apps/api/main.go:108-111 CampaignLink, ClickDay, Creative e OrganicPlace sempre ligados, mas leem a tabela Lead, que só existe com CRM_API=1 (crm_schema.go:19)
  - flags: os.Getenv("CRM_API")=="1" (crm_schema.go:19), EMAIL_AUTOMATIONS=="1" (automations.go:39), HubSpot por presença de token (hubspot.go:44), auth ligado por padrão
  - apps/api/internal/*/module.go: var Tables em automations:77, blog:64, hubspot:54, materials:61, newsletter:77 e tags:35, que ninguém lê (grep \.Tables sem uso)
- impacto: Criar ou desligar uma feature exige editar 2-3 listas. Esquecer uma gera tabela sem rota, rota sem tabela ou tabela fora da collation (achado A9). Quem lê main.go não encontra Instagram, Tag ou MCP OAuth.
- ação: Definir em internal/platform/module uma interface Module { Name() string; Enabled() bool; Tables() []string; EnsureSchema(*sql.DB) error; Register(*http.ServeMux); Workers() []Worker }. modules.go monta []Module numa lista só, e main itera: EnsureSchema → alignCollations(Tables de todos) → Register → Start workers. Migrar os arquivos soltos para internal/: traffic (campaign_links, campaign_link_stats, creatives, organic_places), tracking (tracking, offline_conversions, analytics tracking-health), ads (analytics_spend, analytics_ads, analytics_instagram), mcp (mcp, mcp_oauth), connect, crm e workflow. Tag passa a ser módulo próprio, sem depender de WORKFLOW_API. newsletter ganha EnsureSchema próprio (depois de automations). Preservar o padrão de Deps por injeção que os internal/* já usam.
- arquivos: apps/api/main.go, apps/api/modules.go, apps/api/workflow_schema.go, apps/api/analytics_spend.go, apps/api/mcp_oauth.go, apps/api/collation.go, apps/api/internal/automations/module.go, apps/api/internal/newsletter/module.go, apps/api/internal/tags/module.go

## [A9-collation-lista-manual-incompleta] (bug/media/P) A lista de tabelas para alinhar collation é manual e já esqueceu CampaignLink, CampaignLinkClickDay e OrganicPlace
- evidência:
  - apps/api/collation.go:24-36 apiTables sem CampaignLink, CampaignLinkClickDay nem OrganicPlace
  - apps/api/campaign_links.go:56 ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 (sem COLLATE)
  - apps/api/campaign_link_stats.go:31 idem
  - apps/api/organic_places.go:37 idem
  - apps/api/collation.go:12-15 o próprio comentário registra o incidente 'Illegal mix of collations' de 17/11/2026
- impacto: No MySQL 8 essas tabelas nascem em utf8mb4_0900_ai_ci. O primeiro JOIN ou IN com Lead, Opportunity ou Contact (ex.: contar leads por link no SQL, que é a correção do A3) quebra com o erro 1267, o mesmo incidente já corrigido uma vez.
- ação: Derivar a lista da collation dos Tables() do registro de módulos (A8), com um teste que falha se algum CREATE TABLE do código não estiver em nenhum Tables(). Enquanto isso, acrescentar as 3 tabelas a apiTables e declarar COLLATE explícito nos CREATEs novos, como mcp_oauth.go:113 já faz.
- arquivos: apps/api/collation.go, apps/api/campaign_links.go, apps/api/campaign_link_stats.go, apps/api/organic_places.go

## [A10-migracoes-de-5-jeitos] (duplicata/media/M) 'Acrescentar coluna se faltar' implementado 5 vezes, com tratamentos diferentes de erro
- evidência:
  - apps/api/crm_schema.go:133-143 columnExists/indexExists só no pacote main
  - apps/api/workflow_schema.go:110-130 cópia do laço do CRM
  - apps/api/auth_store.go:343-364
  - apps/api/connect_projects.go:158-178
  - apps/api/internal/blog/blog.go:108-124 strings.Contains(err.Error(), "Duplicate column")
  - apps/api/opportunity_value.go:28-33 idem
- variantes: (1) colSpec + columnExists + ALTER, com Fatal: crm_schema.go:146-188 e workflow_schema.go:110-130, o mesmo laço copiado. (2) auth_store.go:343-364: dois laços inline, um com string e outro com colSpec. (3) connect_projects.go:156-178: consulta information_schema inline (não usa columnExists) + MODIFY condicional. (4) internal/blog/blog.go:108-124 e opportunity_value.go:28-33: ALTER direto, ignorando o erro pelo texto 'Duplicate column' (frágil a idioma/versão do MySQL). (5) opportunity_value.go:16-26: MODIFY de tipo após ler DATA_TYPE. Melhor: a variante (1), que verifica antes e não depende de mensagem; preservar de (3)/(5) a capacidade de MODIFY condicional (nulidade/tipo) e de (5) o backfill na primeira vez.
- impacto: Cada módulo novo inventa o próprio jeito. Os módulos de internal/ não têm acesso a columnExists (está no main) e por isso recorrem ao 'Duplicate column'. Não há registro de quais migrações já rodaram, e todo boot repete dezenas de consultas a information_schema.
- ação: Criar internal/platform/migrate com AddColumn(db, table, col, ddl), ModifyIf(db, table, col, pred, ddl), AddIndex(db, table, name, cols, unique) e Once(db, id, fn): uma tabela SchemaMigration(id, appliedAt) para backfills que rodam uma vez, como wonAt e Task.status. Todos os ensure* passam a usar o pacote. Apagar columnExists/indexExists do main e os laços duplicados.
- arquivos: apps/api/crm_schema.go, apps/api/workflow_schema.go, apps/api/auth_store.go, apps/api/connect_projects.go, apps/api/opportunity_value.go, apps/api/internal/blog/blog.go, apps/api/internal/platform/dbx/dbx.go

## [A11-politica-de-falha-do-schema] (fragil/baixa/P) Falha de schema derruba a API em uns módulos e só vai para o log em outros, sem critério; a TrackingEvent 'opcional' desliga em silêncio as conversões offline
- evidência:
  - apps/api/campaign_links.go:60-62, creatives.go:37-39, organic_places.go:41-43, internal/materials/materials.go:111-113: log.Fatal
  - apps/api/tracking.go:111-113 TrackingEvent: só log.Println
  - apps/api/internal/tags/tags.go:50-55 Tag: só Println
  - apps/api/mcp_oauth.go:145-149 MCP: só log
  - apps/api/offline_conversions.go:108-112 sem a TrackingEvent, deliverOffline desiste de tudo ('melhor não mandar do que mandar em dobro')
- impacto: Uma tabela de link curto que falha derruba o CRM inteiro, enquanto a tabela que garante 1 conversão por evento pode faltar sem ninguém perceber, e aí nenhuma QualifiedLead/Purchase sai.
- ação: No registro de módulos (A8), cada Module declara Required() bool: módulos essenciais (auth, crm, tracking) param a subida; opcionais desligam as próprias rotas e workers e aparecem num /api/health/modules (e na Saúde do tracking). Remover os log.Fatal soltos dos arquivos de feature.
- arquivos: apps/api/main.go, apps/api/tracking.go, apps/api/campaign_links.go, apps/api/creatives.go, apps/api/organic_places.go, apps/api/internal/tags/tags.go, apps/api/mcp_oauth.go

## [A12-caches-em-memoria-4-copias] (duplicata/media/P) Quatro caches TTL escritos à mão (spend, ads, Instagram e GA4), sem singleflight e com limpeza 'apaga tudo'
- evidência:
  - apps/api/analytics_spend.go:117-138 cachedSpend
  - apps/api/analytics_ads.go:280-307
  - apps/api/analytics_instagram.go:519-590
  - apps/api/internal/sitemetrics/site_metrics.go:396-444
  - apps/api/analytics_spend.go:133-135 / analytics_ads.go:303-305 / analytics_instagram.go:585-587: ao passar do limite, zera o mapa inteiro
  - nenhum dos quatro impede que N pedidos simultâneos com a mesma chave chamem a plataforma N vezes (lock liberado antes do fetch)
- variantes: spendCache (analytics_spend.go:103-138): TTL 15 min, erro 1 min, por chave. adsCache (analytics_ads.go:63-64, 280-307): mesma lógica inline no handler. igCache + igAccounts (analytics_instagram.go:505-590): duas entradas sob o mesmo mutex, com 'fresh'. siteCache (internal/sitemetrics/site_metrics.go:396-444): TTL 10 min, 'fresh=1', erro não fica em cache. A melhor é a do spend (cachedSpend: função reutilizável com TTL curto de erro); preservar de site/instagram o bypass 'fresh' e de site o TTL próprio.
- impacto: Abrir Analytics e Tráfego em duas abas no mesmo minuto dispara chamadas duplicadas às APIs da Meta e do GA4, que têm cota por propriedade. Cada cópia evolui diferente: uma guarda erro, outra não.
- ação: Criar internal/platform/cache: TTL[K,V]{ttl, errTTL, max} com Get(key, fresh, fetch) e singleflight embutido (x/sync/singleflight ou um mapa de chamadas em voo), com remoção LRU/por idade em vez de zerar tudo. Os quatro passam a usar o pacote. Manter contexto próprio no fetch, para não cachear cancelamento (comentários em analytics_spend.go:206-208 e analytics_ads.go:292).
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/analytics_instagram.go, apps/api/internal/sitemetrics/site_metrics.go

## [A13-meta-insights-lido-duas-vezes] (duplicata/media/M) Investimento (por campanha) e anúncios (por anúncio) leem os insights da mesma conta e do mesmo período em chamadas e caches separados, com definições diferentes de clique; a config da Meta está espalhada
- evidência:
  - apps/api/analytics_spend.go:245-246 level=campaign, fields ... clicks (todos os cliques)
  - apps/api/analytics_ads.go:168-171 level=ad, fields ... inline_link_clicks
  - apps/api/tracking.go:52-58 META_GRAPH_VERSION (padrão v26.0) para a CAPI
  - apps/api/analytics_spend.go:61, 70-72 META_ADS_GRAPH_VERSION (padrão v26.0) para Ads e Instagram
  - apps/api/tracking.go:47 e analytics_spend.go:58: tokens diferentes (META_CAPI_ACCESS_TOKEN e META_ADS_ACCESS_TOKEN), lidos a cada requisição
- impacto: O Analytics (investimento/cliques por campanha) e o Tráfego pago (soma por anúncio) mostram cliques diferentes para a mesma campanha. São duas chamadas pesadas à Meta para dados que um único read por anúncio cobre. Atualizar a versão da Graph API exige lembrar de duas variáveis.
- ação: Um cliente Meta único (internal/ads/meta) com config carregada uma vez (versão, conta, tokens) e um único fetch por anúncio cacheado (A12). O endpoint de spend agrega por campanha a partir dele, expondo clicks e link_clicks com nomes explícitos. Manter o Google Ads separado (já é outra fonte). Unificar META_GRAPH_VERSION e META_ADS_GRAPH_VERSION, aceitando a antiga como fallback.
- arquivos: apps/api/analytics_spend.go, apps/api/analytics_ads.go, apps/api/analytics_instagram.go, apps/api/tracking.go

## [A14-rate-limit-4-copias-e-bug-por-hora] (bug/media/P) Janela deslizante reimplementada 4 vezes; o limite 'por hora' do e-mail de teste usa a janela de 1 minuto
- evidência:
  - apps/api/public_leads.go:119-142 allowRateLimit: janela fixa de 1 minuto
  - apps/api/emails.go:22 testEmailRatePerHr = 10, emails.go:50 allowRateLimit(..., testEmailRatePerHr, ...): o limite real é 10 por MINUTO (600/h)
  - apps/api/campaign_links.go:331-375 countClick: mesma janela, mais dedupe por IP, em mapas próprios
  - apps/api/internal/materials/materials.go:588-617 failureWindow: terceira cópia
  - apps/api/mcp_oauth.go:495-512 registerAllowed: quarta cópia, janela de 1 h e sem limpeza de chaves
- impacto: O teste de e-mail pode disparar 60 vezes mais do que o pretendido pelo Resend. Cada cópia tem a própria limpeza (ou nenhuma, no MCP, onde regHits cresce por IP). Todas são por instância e somem no restart.
- ação: Criar internal/platform/ratelimit com Window{size, limit} e Allow(key, now), mais Dedupe(key, ttl) para o clique. Substituir as 4 cópias. Corrigir o e-mail de teste para uma janela de 1 h. Se a API rodar com mais de uma réplica, oferecer um backend MySQL/Redis atrás da mesma interface.
- arquivos: apps/api/public_leads.go, apps/api/emails.go, apps/api/campaign_links.go, apps/api/internal/materials/materials.go, apps/api/mcp_oauth.go, apps/api/modules.go

## [A15-colunas-duplas-para-o-mesmo-conceito] (modelo-errado/media/M) Várias tabelas guardam o mesmo estado em duas colunas (legado e novo), sincronizadas na mão
- evidência:
  - apps/api/workflow_schema.go:108 Task.status ('DONE andam junto com done') + coluna done; backfill a cada boot em workflow_schema.go:123-126
  - apps/api/workflow_tasks.go:466 UPDATE grava done, doneAt e status juntos
  - apps/api/crm_schema.go:57-61 Opportunity.ownerId (User do Prisma) + ownerMemberId (TeamMember)
  - apps/api/crm_schema.go:95 e 61 Lead.owner (texto) + Lead.ownerMemberId
  - apps/api/workflow_tasks.go:23-26 Task.assignee (texto) + assigneeMemberId
  - apps/api/workflow_schema.go:99-107 Opportunity.pipelineId derivado de stage, com backfillOpportunityPipelines a cada boot (workflow_schema.go:136-158)
- impacto: Filtros e contagens podem ler uma coluna enquanto a tela grava a outra (ex.: tarefa done=1 com status DOING). Cada escrita precisa lembrar das duas, e os backfills rodam em todo boot.
- ação: Para cada par, escolher a coluna nova como fonte (status, ownerMemberId, assigneeMemberId e pipelineId) e transformar a antiga em coluna gerada (done AS (status='DONE')) ou removê-la após migração única (migrate.Once, A10). O texto 'owner'/'assignee' vira só exibição, resolvida por JOIN em TeamMember. Antes de remover, preservar a leitura de clientes antigos via campo derivado no DTO.
- arquivos: apps/api/workflow_schema.go, apps/api/workflow_tasks.go, apps/api/crm_schema.go, apps/api/crm_leads.go, apps/api/opportunity_links.go

## [A16-newsletter-e-material-por-prefixo-de-string] (fragil/media/M) Ser inscrito na newsletter ou ter pedido material é inferido do prefixo 'blog-newsletter(-material)' e da tag 'Newsletter', checados em 6 lugares
- evidência:
  - apps/api/tracking.go:222-227 signupKind: HasPrefix(source, newsletterSource+"-material")
  - apps/api/crm_hubspot.go:33-34 mesma checagem + TrimPrefix
  - apps/api/crm_newsletter.go:13 SQL LIKE 'blog-newsletter%' OR JSON_CONTAINS(tags, '"Newsletter"')
  - apps/api/crm_newsletter.go:29 HasPrefix de novo
  - apps/api/internal/newsletter/newsletter_resend.go:44 HasPrefix(in.Source, Source+"-material")
  - apps/api/public_leads.go:84 isNewsletter = HasPrefix(source, newsletterSource)
  - apps/api/public_leads.go:331-336 a tag 'Newsletter' é escrita como texto na lista de tags
- impacto: Um formulário novo com formSource fora da convenção (ex.: 'material-guia-ia', vindo de Materiais) não entra no segmento, não vira CompleteRegistration nem kalidash_material. Descadastro e consentimento não têm onde morar: são uma tag removível à mão.
- ação: Uma função única em internal/newsletter: Classify(source) (Kind newsletter|material|none, materialSlug), usada por todos os pontos. A médio prazo, uma tabela Subscription(email, list newsletter|material, source, materialSlug, consentAt, unsubscribedAt, leadId) gravada em IngestLead na mesma tx. A lista de inscritos, o HubSpot e o Resend passam a ler dela, no lugar de LIKE no JSON e tag.
- arquivos: apps/api/tracking.go, apps/api/crm_hubspot.go, apps/api/crm_newsletter.go, apps/api/public_leads.go, apps/api/internal/newsletter/newsletter_resend.go, apps/api/internal/newsletter/module.go

## [A17-caminho-legado-de-captura] (morto/media/P) Dois caminhos de gravação do lead do site: o legado (sem CRM_API) guarda a atribuição como texto numa Note, e as telas de Tráfego contam leads numa tabela que só existe no caminho novo
- evidência:
  - apps/api/public_leads.go:279-285 leadSaver escolhe saveLeadV2 (CRM_API=1) ou saveLead (legado)
  - apps/api/public_leads.go:352-364 attributionNote: UTMs viram linhas de texto
  - apps/api/public_leads.go:369-411 saveLead: Contact + Opportunity INBOUND + Note, sem customData.attribution e sem outbox de e-mail/HubSpot
  - apps/api/campaign_links.go:229-236 LeadCounts falha em silêncio sem a tabela Lead, e a coluna Leads some
  - apps/api/offline_conversions.go:134-136 conversões offline exigem crmEnabled()
- impacto: Com CRM_API desligado, o tagueamento orgânico mede cliques mas não leads, as automações de lead não disparam e as conversões offline não saem. Manter os dois caminhos dobra o código de captura e os testes.
- ação: Se CRM_API=1 já é o modo de produção (confirmar no ambiente), remover saveLead, attributionNote e o branch do leadSaver, e tornar o CRM um módulo obrigatório no registro (A8). Se ainda não é, o legado deveria ao menos gravar a atribuição estruturada para não ficar invisível nas telas. Preservar o teste de idempotência por event_id, que vale para os dois.
- arquivos: apps/api/public_leads.go, apps/api/campaign_links.go, apps/api/offline_conversions.go, apps/api/crm_schema.go

## [A18-put-do-lead-substitui-customData] (fragil/media/P) PUT /api/crm/leads/{id} grava o customData recebido inteiro: um corpo sem customData apaga atribuição e dados de correspondência
- evidência:
  - apps/api/crm_leads.go:139-141 UPDATE ... customData = ? com jsonOrNull(l.CustomData) do corpo
  - apps/api/crm_leads.go:300-335 só ownerId tem 'ausente = mantém' (pr.has("ownerId")); customData não
  - apps/api/offline_conversions.go:82-88 a conversão offline lê customData.match (IP/UA) e attribution: se apagados, QualifiedLead/Purchase sai sem fbc/fbp/IP
- impacto: Qualquer cliente de API com leads:write (token, script, integração futura) que envie o lead sem customData zera a origem do lead. O lead some da contagem por link/peça e as conversões perdem qualidade de correspondência na Meta. O admin hoje envia o objeto inteiro e por isso não dispara o problema.
- ação: Tratar customData como imutável no servidor para as chaves de sistema (attribution, match, formSource, projectId, formId): no PUT, mesclar o corpo sobre o atual e ignorar essas chaves vindas do cliente. Com a tabela LeadTouch/colunas geradas (A5), a atribuição sai do JSON editável.
- arquivos: apps/api/crm_leads.go

## [A19-backfill-hubspot-sem-utm] (bug/baixa/P) O backfill do HubSpot monta o lead sem customData.attribution, então kalidash_utm_* nunca chega para os leads reenviados
- evidência:
  - apps/api/crm_hubspot.go:105-107 SELECT só traz formSource do JSON
  - apps/api/crm_hubspot.go:127-130 in.Custom só recebe formSource
  - apps/api/crm_hubspot.go:41-47 leadHubspotProps lê in.Custom["attribution"] para kalidash_utm_source/medium/campaign
- impacto: Depois de conectar o HubSpot e rodar 'sincronizar', os leads antigos chegam sem UTMs. Os filtros por campanha nos fluxos do HubSpot ignoram toda a base histórica.
- ação: No backfill, ler customData inteiro (ou as colunas geradas de A5) e passar attribution para leadHubspotProps. Melhor ainda: o backfill reusa a mesma função de props que IngestLead usa, a partir de LeadDTO (getLeadRecord), em vez de montar um inboundLead parcial.
- arquivos: apps/api/crm_hubspot.go

## [A20-trackingevent-colunas-por-canal] (modelo-errado/media/M) A TrackingEvent tem uma coluna de status por canal e reaproveita 'leadSaved' como 'processado' nas conversões offline
- evidência:
  - apps/api/tracking.go:105-117 metaStatus, metaAttempts, ga4Status e ga4Attempts fixos no schema
  - apps/api/tracking.go:166-169 MarkDelivery escolhe a coluna pelo nome do canal
  - apps/api/analytics.go:40 a saúde do tracking agrupa por name, metaStatus e ga4Status (os canais estão hardcoded)
  - apps/api/offline_conversions.go:116 _ = tracking.MarkLeadSaved(ev.EventID) // marca como processado
- impacto: Adicionar um canal (Google Ads offline, TikTok Events) exige ALTER TABLE e mudar a consulta da saúde. O nome leadSaved mente para eventos 'won-<opp>'/'qualified-<lead>', o que confunde quem depura pelo SQL que a doc sugere (docs/tracking.md:160).
- ação: Resolver junto com o A1: a TrackingEvent fica com eventId, name, source, leadSaved (só para a captura) e processedAt. As entregas viram linhas de job por canal (topic). A saúde do tracking agrupa por topic e status, sem colunas fixas.
- arquivos: apps/api/tracking.go, apps/api/offline_conversions.go, apps/api/analytics.go

## [A21-workers-sem-recover-e-finish-duplicado] (fragil/baixa/M) O laço do outbox não tem recover nem contexto de parada; cada fila reescreve o mesmo 'finish'; HubspotJob não tem chave de idempotência
- evidência:
  - apps/api/internal/platform/outbox/outbox.go:97-107 Every: goroutine sem recover() nem ctx; um panic num job derruba o processo inteiro
  - apps/api/internal/automations/automations.go:264-279 finish(status, subject, providerId, err, runAt)
  - apps/api/internal/hubspot/hubspot.go:374-389 finish(status, hsID, err, runAt): mesmo UPDATE com outras colunas
  - apps/api/internal/automations/automations.go:79 uq_emailjob_idem (idempotencyKey) vs internal/hubspot/hubspot.go:67-85 HubspotJob sem chave única; o backfill rodado duas vezes duplica jobs
  - apps/api/main.go:457 e 461 cada módulo liga o próprio ticker; não há lista central de workers nem shutdown
- impacto: Um dado inesperado num job (ex.: JSON inválido em vars) pode derrubar a API toda. Cada fila nova copia o finish e a regra de reenvio. Não há como parar os workers com graça no deploy, e um job pode ficar em SENDING até o reset de 10 min.
- ação: No pacote outbox: Every(ctx, name, every, run) com recover por iteração, log e métrica; Queue.Finish(id, Result{Status, Columns map, RunAt}) genérico; um Worker registrado no Module (A8) e parado por ctx no SIGTERM. Exigir idempotencyKey em toda fila (HubspotJob: hash de event+email+props, ou a chave do OutboxJob genérico de A1).
- arquivos: apps/api/internal/platform/outbox/outbox.go, apps/api/internal/automations/automations.go, apps/api/internal/hubspot/hubspot.go, apps/api/main.go

## [A22-sem-retencao] (lacuna/baixa/P) Tabelas de log e fila crescem sem limite; a limpeza que existe está espalhada (no login e no boot)
- evidência:
  - apps/api/tracking.go:105-117 TrackingEvent: sem expurgo
  - apps/api/internal/automations/automations.go:64-85 EmailJob e internal/hubspot/hubspot.go:67-85 HubspotJob: SENT e CANCELED ficam para sempre
  - apps/api/mcp_oauth.go:151 McpOAuthCode limpo só na subida; McpOAuthGrant revogado e expirado nunca é apagado
  - apps/api/auth_middleware.go:58 AuthSession expirada só é apagada quando alguém faz login (PurgeExpired dentro de startSession)
- impacto: As consultas da saúde do tracking e as listas de jobs ficam mais lentas com o tempo, e dados pessoais (e-mail, IP e UA em payloads) ficam retidos indefinidamente, o que pesa na LGPD.
- ação: Um worker de manutenção (housekeeping) registrado no módulo platform: diário, com política por tabela declarada no Module (ex.: Retention{Table, Column, Keep}): TrackingEvent 13 meses, jobs SENT/CANCELED 90 dias, McpOAuthCode 1 dia, grants revogados 30 dias, AuthSession expirada imediatamente. Remover as limpezas ad hoc do login e do boot.
- arquivos: apps/api/auth_middleware.go, apps/api/mcp_oauth.go, apps/api/tracking.go, apps/api/internal/platform/outbox/outbox.go

## [A23-autor-gravado-de-dois-jeitos] (duplicata/baixa/P) Duas funções de 'quem fez' (e-mail ou nome, fallback '?' ou 'Equipe'): createdBy/updatedBy guarda coisas diferentes conforme a tabela
- evidência:
  - apps/api/modules.go:31 materials Actor: actorName
  - apps/api/modules.go:36 blog Actor: actorOf
  - apps/api/modules.go:53 newsletter Actor: actorOf; modules.go:68 hubspot Actor: actorName
  - apps/api/campaign_links.go:254 CreatedBy = actorName(r)
- variantes: actorName (connect_projects.go:551-559): e-mail primeiro, '?' sem login; usada em CampaignLink, Creative, OrganicPlace, Material e HubSpot. actorOf (lead_lifecycle.go:161-166): nome, 'Equipe' sem login; usada em Article, NewsletterEdition e no histórico. Melhor: guardar o memberId (estável) e resolver nome ou e-mail na leitura.
- impacto: Uma pessoa aparece como e-mail numa tela e como nome em outra. Trocar o nome no Google muda o histórico de umas tabelas e não de outras.
- ação: Uma só função Actor(r) que devolva {MemberID, Name, Email}. As tabelas novas guardam createdByMemberId e as antigas são migradas por correspondência de e-mail/nome. A UI resolve o nome atual via TeamMember.
- arquivos: apps/api/connect_projects.go, apps/api/lead_lifecycle.go, apps/api/modules.go

## [A24-fabrica-de-modulo-por-chamada] (fragil/baixa/P) materialsModule(), newsletterModule() e outras criam uma instância nova a cada chamada; estado guardado no Module se divide entre instâncias
- evidência:
  - apps/api/modules.go:29-32 materialsModule() chama materials.New a cada chamada
  - apps/api/internal/materials/module.go:30 e 51 unlockFails *failureWindow é estado do Module
  - apps/api/modules.go:62-64 dispatchNewsletter cria um newsletter.Module por inscrição
  - apps/api/main.go:107 e 430 EnsureSchema e Register em instâncias diferentes
- impacto: Hoje funciona porque Register é chamado uma vez. Basta outro ponto chamar materialsModule() e usar o handler (ex.: um teste ou um job) para o teto de tentativas de código ficar dividido e deixar de proteger.
- ação: Construir cada módulo uma única vez no registro (A8) e passar a mesma instância para quem precisa (dispatchNewsletter recebe o *newsletter.Module).
- arquivos: apps/api/modules.go, apps/api/main.go

## [A25-contadores-denormalizados-de-projeto] (duplicata/baixa/P) ConnectedProject.submissions e TrackedForm.submissions repetem o que Lead.customData.projectId/formId já registra
- evidência:
  - apps/api/connect_projects.go:125-127 e 142-143 colunas submissions/lastSubmissionAt
  - apps/api/connect_projects.go:489-497 incrementos na mesma tx do lead (consistentes na entrada)
  - apps/api/connect_ingest.go:339-346 o lead guarda projectId e formId no customData
- impacto: Baixo hoje (o incremento está na transação), mas o contador não acompanha leads arquivados, apagados ou de teste (env test). Ele vai divergir da contagem por projeto que o CRM mostrar.
- ação: Manter como cache, mas: com a coluna gerada projectId de A5, oferecer a contagem real (excluindo teste e arquivados) e usar o contador só como 'envios recebidos', com o nome explícito na UI. Não criar outros contadores desse tipo sem transação (contraexemplo: A4).
- arquivos: apps/api/connect_projects.go, apps/api/connect_ingest.go

## [A26-ids-gerados-de-varios-jeitos] (duplicata/baixa/P) IDs gerados por UnixNano, dbx.NewID e newLinkCode em tabelas diferentes
- evidência:
  - apps/api/main.go:336 Note.id = fmt.Sprintf("%d", time.Now().UnixNano())
  - apps/api/public_leads.go:376 id(prefix) = prefix + UnixNano (Contact, Opportunity, Note no legado)
  - apps/api/workflow_schema.go:162 wfID = dbx.NewID
  - apps/api/campaign_links.go:430 'lnk_'+newLinkCode(12); creatives.go:132 'cr'+newLinkCode(6); organic_places.go:179 'pl'+newLinkCode(6)
- impacto: UnixNano pode colidir entre instâncias e em inserções no mesmo nanossegundo do Windows (resolução baixa). Não há padrão para quem cria tabela nova.
- ação: Padronizar em dbx.NewID(prefix) para chaves internas. newLinkCode fica só para códigos públicos curtos (código do link, id da peça que vai no utm_content). Trocar os UnixNano de Note e do legado.
- arquivos: apps/api/main.go, apps/api/public_leads.go, apps/api/internal/platform/dbx/dbx.go

## [A27-links-de-material-sem-rastreio] (lacuna/baixa/M) Material.links guarda URLs soltas em JSON, sem ligação com CampaignLink nem origem do lead
- evidência:
  - apps/api/internal/materials/materials.go:46-49 MaterialLink{Label, URL}
  - apps/api/internal/materials/materials.go:83-107 Material: links JSON, sem slug de campanha ou link curto
  - apps/api/tracking.go:222-227 o pedido de material só é reconhecido pelo formSource 'blog-newsletter-material…'
- impacto: Cliques nos links entregues pelos Materiais (e o próprio acesso ao material por código) não aparecem no Tráfego nem na atribuição. O material, que é uma peça de aquisição, fica invisível no funil.
- ação: Ao salvar um material, criar ou reaproveitar CampaignLinks para os links externos (ou para a página /materiais/<slug> divulgada), com creativeId/placeId (A6) apontando para o material. Registrar o desbloqueio por código como evento (TrackingEvent/OutboxJob) com o slug, em vez de depender do prefixo do formSource (A16).
- arquivos: apps/api/internal/materials/materials.go, apps/api/campaign_links.go


# auditar:site-tracking

O site (Next.js) carrega GA4 (gtag), Meta Pixel e Clarity em components/Analytics.tsx, e o GTM num componente separado (GoogleTagManager.tsx) montado lado a lado no layout. lib/tracking.ts guarda primeiro e último toque no localStorage (kld_attr), o referrer na sessionStorage, lê _fbp/_fbc, o client_id e o session_id do GA4, e dispara Lead/CompleteRegistration (Pixel), generate_lead/sign_up (gtag, só quando o servidor não manda), dataLayer e Clarity depois que a API confirma o lead. Os três formulários (Home, /diagnostico, newsletter/material) montam o payload cada um à mão e mandam pelo proxy /api/leads. As LPs usam apps/api/connect_script.js (go:embed), que é uma CÓPIA reescrita à mão em ES5 da mesma lógica de atribuição e conversão, já divergente: sem ga_session_id, Clarity sem fila, eventos de Clarity antes da validação, outro nome de formulário e outro lead_source. Nenhum teste garante que as duas cópias batem. Resolve o problema principal (atribuição e deduplicação por event_id com CAPI), mas com várias fontes da verdade: o nome do formulário, o tipo de conversão (decidido pelo prefixo da string source no servidor e pelo placement no cliente), a normalização de UTM (4 variantes) e as regras de validação (5 cópias). Há lacunas que custam dado: compartilhar sem UTM, WhatsApp e materiais sem evento, primeiro toque sem utm_content e o link curto sem id. Também falta Consent Mode, o GTM roda dentro do /preview do admin e o connect.js perde o lead se a configuração não carregar.

## [B1-atribuicao-duplicada-site-connect] (duplicata/alta/M) Lógica de atribuição e conversão implementada duas vezes (tracking.ts e connect_script.js), copiada à mão e sem teste de paridade
- evidência:
  - apps/site/src/lib/tracking.ts:13-155 — LAST_KEYS, readStore/writeStore, touchFromUrl, captureAttribution, cookie, gaClientId, gaSessionId, getAttribution
  - apps/api/connect_script.js:69-164 — mesmas funções reescritas em ES5; o comentário na linha 69 diz 'mesma lógica do site (apps/site/src/lib/tracking.ts)'
  - apps/site/src/lib/tracking.ts:185-192 e apps/api/connect_script.js:179-182 — newEventId duplicado
  - apps/site/src/lib/tracking.ts:178 e apps/api/connect_script.js:172 — lista de tags do Clarity duplicada
  - apps/api/connect_ingest.go:28 — //go:embed connect_script.js (o arquivo é servido como está, sem build)
  - docs/tracking.md:70-71 — 'Site e LPs usam a mesma lógica' (só por convenção, nada garante)
  - apps/site/tests/ só tem smoke.spec.ts: nenhum teste de tracking.ts nem do connect.js
- variantes: O site (tracking.ts) é a melhor base: TS, ga_session_id, fila do Clarity, captura a cada rota. No merge, preservar do connect.js: (1) event_id por assinatura dos dados, reaproveitado em 10 min (connect_script.js:214-220), mais robusto que o useRef dos formulários; (2) os interruptores data-pixel/data-ga (connect_script.js:35); (3) o modo de teste, que não dispara mídia (connect_script.js:186); (4) a pré-checagem acceptable() e o honeypot antes de disparar (connect_script.js:203-209, 247); (5) o evento kalidash:lead para a página (connect_script.js:222-224); (6) chamar window.clarity quando ele já existe sem depender de variável de ambiente (connect_script.js:168-170).
- impacto: Toda correção precisa ser feita duas vezes, e as cópias já divergiram (B2, B6, B7, B3). A mesma pessoa vira dados diferentes conforme entra pelo site ou por uma LP, e o Analytics compara canais com regras diferentes sem saber disso.
- ação: Criar packages/tracking-core (TS puro, sem Next) com attribution.ts (chaves, captura, getAttribution, cookies, ids do GA4), conversions.ts (um fireConversion genérico) e eventId.ts. O site importa direto. O connect.js passa a ser GERADO a partir dele por esbuild (--format=iife --target=es2015) e gravado em apps/api/connect_script.js, que o go:embed continua servindo. O arquivo leva o cabeçalho 'gerado, não editar' e o CI roda o build e 'git diff --exit-code'. Os testes (vitest) usam vetores únicos: URL com UTMs, TTL, fbclid_at e cookies.
- arquivos: apps/site/src/lib/tracking.ts, apps/api/connect_script.js, packages/tracking-core/* (novo), apps/site/package.json, turbo.json

## [B2-ga-session-id-ausente] (bug/media/P) connect.js não manda ga_session_id e o site só manda se NEXT_PUBLIC_GA_MEASUREMENT_ID estiver definido
- evidência:
  - apps/api/connect_script.js:121-125 e 160-161 — só gaClientId, sem gaSessionId
  - apps/site/src/lib/tracking.ts:95-102 — gaSessionId depende de process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID para achar o cookie _ga_<ID>
  - apps/api/connect_ingest.go:208 — a API aceita ga_session_id
  - apps/api/tracking.go:423-428 — o Measurement Protocol usa ga_session_id como session_id
  - apps/site/src/app/components/Analytics.tsx:8-10 — o comentário manda deixar o ID do GA vazio quando se usa GTM, e aí o session_id some
- impacto: O generate_lead enviado pelo servidor (Measurement Protocol) para leads de LP chega sem sessão, e o GA4 não atribui a conversão à origem da visita: aparece como (not set) ou direto. No site acontece o mesmo se o GA vier pelo GTM.
- ação: No tracking-core, ler o session_id de qualquer cookie _ga_* (o primeiro que casar com o formato GS1/GS2) ou de um ID passado na inicialização (data-ga-id no connect.js, prop no site). Um parser só, com teste dos dois formatos (GS1.1.<s> e GS2.1.s<s>$...).
- arquivos: apps/site/src/lib/tracking.ts, apps/api/connect_script.js

## [B3-identidade-do-formulario-dupla] (duplicata/media/P) O mesmo formulário tem dois nomes, formName no navegador e source no servidor, e o GA4 muda de valor conforme a camada que envia
- evidência:
  - apps/site/src/app/home/DiagnosticoForm.tsx:43 source 'site-home-diagnostico' vs :73 trackLead(eventId, 'home_diagnostico', ...)
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:174 source 'site-pagina-diagnostico' vs :190 formName 'diagnostico'
  - apps/site/src/lib/tracking.ts:215 Pixel content_name=formName; :221 gtag form_name=formName; :234 Clarity lead_form=formName
  - apps/api/tracking.go:419 GA4 MP form_name = ev.Source; :369 CAPI custom_data.lead_source = ev.Source (sem content_name no Lead)
  - apps/api/connect_script.js:187 content_name = cfg.name||selector; :196 dataLayer lead_source:'connect'; :242 Clarity lead_form = cfg.selector (seletor CSS)
  - apps/api/connect_ingest.go:392-400 Source do servidor = 'Projeto — Formulário'
- impacto: No GA4, form_name vale 'home_diagnostico' quando o navegador envia e 'site-home-diagnostico' quando o servidor envia (basta configurar GA4_API_SECRET para o relatório quebrar). Num lead de LP, o dataLayer diz 'connect', o Pixel diz o nome do form, o Clarity diz o seletor e o servidor diz 'Projeto — Form': quatro rótulos para a mesma conversão, e não dá para filtrar nem cruzar.
- ação: Uma chave única por formulário (formKey) definida uma vez. No site é a própria source; no connect, o form.id/form.name da configuração. Todo o resto deriva dela: form_name e lead_source no GA4, no Pixel e no dataLayer, lead_form no Clarity, Source no servidor. Tirar o parâmetro formName separado de trackLead.
- arquivos: apps/site/src/lib/tracking.ts, apps/site/src/app/home/DiagnosticoForm.tsx, apps/site/src/app/diagnostico/DiagnosticoClient.tsx, apps/api/connect_script.js, apps/api/tracking.go, apps/api/connect_ingest.go

## [B4-mapa-de-conversoes-em-varios-lugares] (modelo-errado/media/M) A regra de 'qual evento disparar' está espalhada: trackLead e trackSignup quase iguais, connect.js e o servidor decidem cada um por conta própria
- evidência:
  - apps/site/src/lib/tracking.ts:210-238 trackLead e :246-272 trackSignup: mesma estrutura (fbq, gtag condicionado a serverSide.ga4, dataLayer, Clarity), muda só o nome do evento
  - apps/site/src/app/blog/NewsletterSignup.tsx:69 — o tipo vem do cliente: placement === 'material' ? 'material' : 'newsletter'
  - apps/api/tracking.go:220-227 signupKind decide pelo prefixo 'blog-newsletter-material'; :234-239 buildSignupConversion
  - apps/api/connect_script.js:185-199 — terceira implementação do disparo (Lead/generate_lead)
  - docs/tracking.md:89-96 — a tabela de eventos é uma quarta cópia, em texto
- variantes: A melhor variante é a do servidor (tracking.go), porque já conhece serverSide e o tipo. Do cliente, preservar o extra do dataLayer (goals, team_size, placement) e a regra de não disparar em duplicate/pending.
- impacto: Se alguém cria um novo tipo de captura (ex.: webinar) ou muda o nome de um evento, precisa alterar quatro lugares em três linguagens. Se o cliente e o servidor classificarem diferente (placement x prefixo), o Pixel manda CompleteRegistration com content_category diferente da CAPI para o mesmo event_id.
- ação: O servidor vira a fonte da verdade. A resposta de /api/public/leads (e a config do connect, por formulário) devolve 'browser': {meta:{event, params}, ga4:{event, params}|null, dataLayer:{event, ...}, clarity:{event}}. O navegador só executa, com um fireConversion(res.browser, eventId) genérico no tracking-core. trackLead e trackSignup viram um só. O signupKind fica só no Go.
- arquivos: apps/site/src/lib/tracking.ts, apps/site/src/app/blog/NewsletterSignup.tsx, apps/api/tracking.go, apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/connect_script.js

## [B5-tipo-de-lead-por-prefixo-de-string] (fragil/media/M) Newsletter, material e lead são distinguidos pelo prefixo da string source, que é cortada em 60 caracteres
- evidência:
  - apps/site/src/app/blog/NewsletterSignup.tsx:52 — source = `blog-newsletter-${placement}-${origem}` (origem = slug do artigo)
  - apps/api/public_leads.go:92 — in.Source = clean(in.Source, 60)
  - apps/api/public_leads.go:84 isNewsletter = HasPrefix(source, 'blog-newsletter'); :98-99 dispensa o WhatsApp pelo prefixo
  - apps/api/tracking.go:223 e apps/api/internal/newsletter/newsletter_resend.go:44 — HasPrefix(source, 'blog-newsletter-material')
  - apps/api/tracking.go:238 — content_name = in.Source (cortado), enquanto o navegador manda a source inteira (tracking.ts:251)
- impacto: Com slug longo, o 'blog-newsletter-material-' (25 caracteres) deixa só 35 para o slug: o CRM perde qual material foi pedido, e o content_name do Pixel deixa de bater com o da CAPI. Um placement novo que comece com 'material' ou uma source digitada diferente muda o tipo do lead, o segmento no Resend e o evento de mídia sem nenhum erro.
- ação: Campos explícitos no payload: kind ('lead'|'newsletter'|'material'), form (formKey) e material_slug. O servidor valida o kind por enum e deriva a source para exibição. As funções isNewsletter, signupKind e o prefixo no newsletter_resend passam a ler o kind.
- arquivos: apps/site/src/app/blog/NewsletterSignup.tsx, apps/api/public_leads.go, apps/api/tracking.go, apps/api/internal/newsletter/newsletter_resend.go

## [B6-clarity-condicionado-a-env] (fragil/baixa/P) Clarity: o site só chama se a env existir, o connect.js só chama se o script já carregou
- evidência:
  - apps/site/src/lib/tracking.ts:162-176 — clarity() retorna se !NEXT_PUBLIC_CLARITY_PROJECT_ID, mesmo que window.clarity exista (por exemplo, carregado pelo GTM)
  - apps/site/src/app/components/Analytics.tsx:21 e :27 — o ID é validado por regex no carregador, mas tracking.ts cria a fila com qualquer valor (com ID inválido a fila nunca é consumida)
  - apps/api/connect_script.js:168-170 — chama só se typeof window.clarity === 'function'; o tagClarity no carregamento (:177) se perde se o snippet da LP vier depois
- variantes: Juntar a fila do site com o 'usa o que existir' do connect.js.
- impacto: Tags de UTM e eventos de conversão somem do Clarity conforme a forma de instalação, e o filtro de sessões por campanha fica incompleto sem nenhum aviso.
- ação: Uma função clarity() no tracking-core: usa window.clarity se existir; se não, cria a fila do snippet oficial quando houver ID válido (o snippet reaproveita a fila). O mesmo ID validado é passado na inicialização, sem ler process.env em dois lugares.
- arquivos: apps/site/src/lib/tracking.ts, apps/site/src/app/components/Analytics.tsx, apps/api/connect_script.js

## [B7-clarity-conversao-antes-da-validacao] (bug/baixa/P) connect.js marca lead_submitted e upgrade no Clarity antes de checar honeypot e validade
- evidência:
  - apps/api/connect_script.js:241-244 — clarity set lead_form, event lead_submitted e upgrade
  - apps/api/connect_script.js:247 — a checagem do honeypot e de acceptable() vem depois
  - apps/site/src/lib/tracking.ts:234-237 — no site o mesmo evento só sai depois da confirmação da API
- impacto: Envios de robô e formulários inválidos viram 'lead_submitted' no Clarity e entram na prioridade de gravação. O evento quer dizer coisas diferentes no site e nas LPs.
- ação: Mover os eventos de Clarity para dentro do bloco que dispara a conversão (trackBrowser), como no site. Vem de graça com o fireConversion único (B4).
- arquivos: apps/api/connect_script.js

## [B8-gtm-roda-no-preview] (bug/media/P) O GTM não respeita a lista de rotas fora do rastreio e roda no /preview do admin
- evidência:
  - apps/site/src/app/layout.tsx:90 — <GoogleTagManager gtmId=...> montado sem condição
  - apps/site/src/app/components/Analytics.tsx:12, :26, :47 — UNTRACKED (/preview, /admin) só vale dentro do Analytics
  - apps/site/src/app/preview/ (article, blog) — pré-visualização embutida no admin
  - docs/tracking.md:13 — o GTM existe para LinkedIn Insight, remarketing do Google Ads e Hotjar
- impacto: Quem edita no admin entra nas audiências de remarketing e no LinkedIn Insight, e o Hotjar grava a equipe interna. Os dados das tags extras ficam poluídos.
- ação: Um componente único TrackingRoot (ou o próprio Analytics) passa a ser dono da lista UNTRACKED e carrega GTM, gtag, Pixel e Clarity. Apagar o GoogleTagManager.tsx avulso, ou movê-lo para dentro dele.
- arquivos: apps/site/src/app/layout.tsx, apps/site/src/app/components/GoogleTagManager.tsx, apps/site/src/app/components/Analytics.tsx

## [B9-gtm-x-gtag-regra-so-no-doc] (fragil/media/P) A regra 'GA4 e Pixel no código, GTM só para extras' existe só no doc, e o comentário do código diz o contrário
- evidência:
  - docs/tracking.md:4-16 — decisão de 26/11: nunca criar tag GA4 nem Pixel no GTM
  - apps/site/src/app/components/Analytics.tsx:8-10 — 'Use um caminho OU o outro: com GTM ligado e as tags dentro dele, deixe NEXT_PUBLIC_GA_MEASUREMENT_ID... vazios' (instrução antiga e oposta)
  - apps/site/src/lib/tracking.ts:219-229 — no mesmo envio sai gtag generate_lead E dataLayer lead_form_submitted
- impacto: Quem segue o comentário do código move o GA4 para o GTM: perde o ga_session_id (B2), o Clarity some (B6) e, se o GTM tiver uma tag GA4 disparada por lead_form_submitted, o generate_lead conta em dobro, sem deduplicação.
- ação: Corrigir o comentário do Analytics.tsx para a decisão vigente. Documentar no tracking-core os nomes do dataLayer como 'só para tags extras'. Na tela Saúde do tracking, avisar quando houver ga4 no servidor e no navegador com IDs diferentes (ver B10).
- arquivos: apps/site/src/app/components/Analytics.tsx, docs/tracking.md

## [B10-ga4-camada-unica-sem-checar-propriedade] (fragil/media/P) O 'GA4 por uma camada só' supõe que o navegador e o servidor usam a mesma propriedade, e ninguém confere
- evidência:
  - apps/site/src/lib/tracking.ts:219 e apps/api/connect_script.js:191 — suprimem gtag quando serverSide.ga4
  - apps/api/tracking.go:66-68 — serverSide devolve só booleanos
  - apps/site/src/app/layout.tsx:92 — o navegador usa NEXT_PUBLIC_GA_MEASUREMENT_ID; a API usa GA4_MEASUREMENT_ID (duas envs em dois apps)
  - docs/tracking.md:122-126 — nas LPs com conversões de mídia, o servidor manda para o GA4 do Kalidash, e a LP pode ter um GA4 próprio do cliente
- impacto: Numa LP de cliente com GA4 próprio e conversões de mídia ligadas, o GA4 do cliente nunca recebe generate_lead. No site, se as duas envs divergirem, a conversão vai para outra propriedade e o navegador deixa de disparar.
- ação: serverSide.ga4 passa a devolver o measurement ID (ex.: 'G-XXXX'). O navegador suprime só para esse ID (gtag event com send_to das outras propriedades configuradas) e avisa no console se o ID do gtag da página for diferente.
- arquivos: apps/api/tracking.go, apps/api/connect_ingest.go, apps/site/src/lib/tracking.ts, apps/api/connect_script.js

## [B11-connect-perde-lead-sem-config] (bug/media/P) connect.js descarta o envio em silêncio se /api/connect/config não carregou (ou falhou)
- evidência:
  - apps/api/connect_script.js:257-263 — o submit só é enviado se o form casar com forms[], que começa vazio
  - apps/api/connect_script.js:265-273 — a config é buscada a cada página; na falha só sai um console.warn, sem nova tentativa
  - apps/api/connect_ingest.go:129 — a rota de config tem limite por IP (connectRateCfg) e Cache-Control no-store (:149)
  - apps/api/connect_ingest.go:330-336 — o servidor já sabe casar o seletor com o formulário
- impacto: Com a API lenta ou fora, rate limit, bloqueador ou envio rápido, a LP segue o próprio submit e o Kalidash não recebe o lead nem a conversão. É perda de lead sem sinal nenhum.
- ação: Guardar em fila os submits até a config chegar, com nova tentativa e backoff. Guardar a última config na sessionStorage. Opcional: sem config, mandar o envio com o seletor e deixar o servidor decidir (ele já resolve o formulário pelo seletor).
- arquivos: apps/api/connect_script.js

## [B12-conversao-otimista-connect] (fragil/baixa/P) connect.js dispara Pixel e gtag antes da resposta da API, apoiado numa cópia das regras de validação do servidor
- evidência:
  - apps/api/connect_script.js:245-250 — dispara no submit
  - apps/api/connect_script.js:201-209 — acceptable() copia connect_ingest.go:298-310
  - apps/api/connect_ingest.go:264 em diante — respostas 401/403/429 não são previstas pela pré-checagem
  - apps/site/src/lib/tracking.ts:208-211 — o site dispara só depois da confirmação
- variantes: Site: mais preciso (confirma antes). Connect: necessário por causa do unload. Manter as duas estratégias, com as regras numa fonte só.
- impacto: Uma chave revogada, rate limit ou mudança na validação do servidor gera um Lead no Pixel sem lead no CRM, e a mídia passa a contar mais leads do que o CRM.
- ação: Manter o disparo no submit (a LP pode sair da página), mas gerar acceptable() a partir da mesma tabela de validação do tracking-core (B13). Se a resposta vier com erro e a página ainda estiver aberta, registrar no dataLayer 'lead_form_rejected' para auditoria.
- arquivos: apps/api/connect_script.js

## [B13-validacao-replicada] (duplicata/baixa/P) Regex de e-mail e regras de telefone copiadas em 5 lugares, com limites diferentes
- evidência:
  - apps/site/src/app/home/DiagnosticoForm.tsx:11 e :51 (telefone >= 10)
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:19 e :111 (telefone >= 10)
  - apps/site/src/app/blog/NewsletterSignup.tsx:15
  - apps/api/connect_script.js:206-207 (telefone 8–15)
  - apps/api/public_leads.go:32 emailRe e :100-101 (telefone 10–15); apps/api/connect_ingest.go:303 (8–15)
- impacto: O formulário do site aceita telefone com 16 ou mais dígitos e a API recusa com 422 depois que a pessoa já enviou. Mudar a regra exige caçar cópias.
- ação: Criar leadValidation.ts no tracking-core (emailOk, phoneOk(min, max), nomeCompleto) usado pelos três formulários e pelo connect gerado. Os limites ficam lado a lado com o Go, num arquivo de vetores de teste compartilhado.
- arquivos: apps/site/src/app/home/DiagnosticoForm.tsx, apps/site/src/app/diagnostico/DiagnosticoClient.tsx, apps/site/src/app/blog/NewsletterSignup.tsx, apps/api/connect_script.js

## [B14-payload-duplicado-e-campos-em-texto] (modelo-errado/media/M) Home e /diagnostico montam o mesmo payload à mão e jogam empresa, cargo, equipe e objetivos num texto livre; interest vai dentro de attribution
- evidência:
  - apps/site/src/app/home/DiagnosticoForm.tsx:32-45 — challenge = 'Empresa: …\n\nCargo: …\n\nColaboradores…\n\nObjetivos…'
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:157-177 — o mesmo texto, montado de novo
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:155 — attribution.interest = interest
  - apps/api/connect_ingest.go:228-232 — caso especial withInterest em cleanAttribution; apps/api/tracking.go:370 e :433 mandam interest junto das UTMs
  - apps/api/connect_ingest.go:350-354 — no caminho do connect, empresa/cargo/interesse viram campos estruturados
  - apps/api/public_leads.go:34-48 — leadInput não tem company, role, team_size nem goals
- impacto: No CRM não dá para filtrar nem segmentar leads do site por empresa, cargo ou tamanho de equipe (está em texto), enquanto os das LPs têm esses campos: o mesmo domínio tem dois modelos. O interest, que não é atribuição, contamina a whitelist e os payloads de mídia.
- ação: Criar buildLeadPayload no tracking-core, usado pelos dois formulários, com campos estruturados (company, role, team_size, goals[], interest). Adicionar esses campos ao leadInput e gravá-los no customData como o connect faz. Tirar interest de attribution e o withInterest do cleanAttribution. A nota em texto continua sendo gerada no servidor para leitura.
- arquivos: apps/site/src/app/home/DiagnosticoForm.tsx, apps/site/src/app/diagnostico/DiagnosticoClient.tsx, apps/api/public_leads.go, apps/api/connect_ingest.go, apps/api/tracking.go

## [B15-primeiro-toque-incompleto] (lacuna/media/P) O primeiro toque guarda tudo mas envia só source, medium e campaign: perde a peça e o lugar (utm_content) e o id de clique
- evidência:
  - apps/site/src/lib/tracking.ts:68 e apps/api/connect_script.js:101-105 — first guarda todas as chaves do toque
  - apps/site/src/lib/tracking.ts:124-129 e apps/api/connect_script.js:141-146 — enviam só first_utm_source/medium/campaign
  - apps/api/connect_ingest.go:206 — a whitelist também só aceita esses três
  - docs/tracking.md:47-49 e apps/admin/src/features/traffic/lib/campaignLinks.ts:29-40 — no orgânico, a peça e o lugar vivem no utm_content
  - apps/api/campaign_link_stats.go:245-255 — lead↔link é contado pelo último toque
- impacto: Quem descobriu pela bio do Instagram e converteu depois por um anúncio perde o crédito do link orgânico, sem como recuperar. O Orgânico subconta exatamente as peças que trazem gente nova.
- ação: Enviar first_utm_content, first_utm_term e first_click_id (gclid/fbclid) no tracking-core e adicioná-los a attributionKeys/utmKeys. A contagem por link pode oferecer 'primeiro toque' como opção.
- arquivos: apps/site/src/lib/tracking.ts, apps/api/connect_script.js, apps/api/connect_ingest.go, apps/api/campaign_link_stats.go

## [B16-link-curto-sem-identidade] (modelo-errado/media/M) O redirecionamento /l/<código> não passa o código adiante: o lead é ligado ao link depois, por coincidência de UTMs
- evidência:
  - apps/site/src/app/l/[code]/route.ts:47-55 — só acrescenta UTMs e os parâmetros da rede
  - apps/api/campaign_link_stats.go:180 — 'mesmas UTMs: o lead conta uma vez, no primeiro link'
  - docs/tracking.md:67-68 — 'leads cuja última campanha bate com a do link'
- impacto: Dois links com as mesmas UTMs (lugar ou destino diferente) não se separam. Uma URL digitada à mão com as mesmas UTMs credita o link sem ter passado por ele, e qualquer normalização divergente (B17) quebra a junção.
- ação: No route.ts, acrescentar um parâmetro kl=<código>. O tracking-core trata kl como parte do toque (último e primeiro), a API o coloca na whitelist (attribution.link_code), e as estatísticas contam pelo código, com fallback para as UTMs em leads antigos. As UTMs continuam na URL para o GA4.
- arquivos: apps/site/src/app/l/[code]/route.ts, apps/site/src/lib/tracking.ts, apps/api/connect_ingest.go, apps/api/campaign_link_stats.go

## [B17-normalizacao-utm-quatro-variantes] (duplicata/media/P) Quatro implementações diferentes da 'convenção de UTM'
- evidência:
  - apps/site/src/lib/tracking.ts:47 — toLowerCase + /\s+/→'_' (mantém acento e '+')
  - apps/api/connect_script.js:86 — igual ao site
  - apps/api/connect_ingest.go:219-225 normalizeUTM — lower + trim + /[\s+]+/→'_' (mantém acento)
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:57-59 — também tira acento e tudo que não for [a-z0-9_-]; o comentário diz 'Mesma convenção da API', o que não é verdade
- variantes: A melhor é a do admin (sem acento, sem caractere especial, '+' tratado). A do Go acerta no '+', que o navegador não trata.
- impacto: 'Promoção' numa URL feita à mão vira 'promoção' no lead e 'promocao' no link do admin. A contagem de leads por link (junção por UTM) e o cruzamento com campanhas divergem sem erro, e as tags do Clarity ficam com outro valor.
- ação: Fonte única: a variante do admin, a mais completa. Implementar uma vez no Go (normalizeUTM) e no tracking-core, com vetores de teste compartilhados (JSON) rodando nos dois. O admin importa do tracking-core.
- arquivos: apps/site/src/lib/tracking.ts, apps/api/connect_script.js, apps/api/connect_ingest.go, apps/admin/src/features/traffic/lib/campaignLinks.ts

## [B18-fbc-montado-em-tres-lugares] (duplicata/baixa/P) O _fbc é montado a partir do fbclid no site, no connect.js e no servidor
- evidência:
  - apps/site/src/lib/tracking.ts:145
  - apps/api/connect_script.js:158
  - apps/api/tracking.go:324-339 fbcFor
- variantes: A do servidor é a melhor: já usa o fbclid_at e é a única que precisa existir.
- impacto: Como o navegador já manda um _fbc montado, o fallback do servidor quase nunca roda, e a regra (formato e hora) fica em três lugares. Quando o fbclid_at falta, o cliente usa Date.now() do envio, não o do clique.
- ação: O navegador manda só o cookie _fbc real, mais fbclid e fbclid_at. A montagem fica só em fbcFor, no servidor.
- arquivos: apps/site/src/lib/tracking.ts, apps/api/connect_script.js

## [B19-compartilhar-sem-utm] (lacuna/media/P) Os botões de compartilhar do blog mandam a URL crua, sem UTM e sem evento
- evidência:
  - apps/site/src/app/blog/ShareButtons.tsx:18 — copiar link copia url crua
  - apps/site/src/app/blog/ShareButtons.tsx:83 (WhatsApp), :97 (LinkedIn), :111 (X) — url sem parâmetros
  - apps/site/src/app/blog/[slug]/page.tsx:50 — já há canonical, então UTM não prejudica o SEO
  - apps/admin/src/features/traffic/lib/campaignLinks.ts:29-40 — presets de canal (whatsapp/messaging, linkedin/social) já existem
- impacto: O tráfego que volta por compartilhamento cai em 'Direto / sem origem' (o WhatsApp quase nunca manda referrer), inflando o indicador de 'Sem origem acima de 30%', e não se sabe quais artigos viralizam nem por qual rede.
- ação: Construir a URL por rede com os mesmos presets do admin (mover CHANNELS para o tracking-core): utm_source=whatsapp|linkedin|x, utm_medium=messaging|social, utm_campaign=<slug>, utm_content=compartilhar (copiar: utm_content=copiar_link). Disparar gtag('event','share',{method, content_type:'article', item_id: slug}) e dataLayer. Acrescentar X à tabela de canais.
- arquivos: apps/site/src/app/blog/ShareButtons.tsx, apps/admin/src/features/traffic/lib/campaignLinks.ts, docs/tracking.md

## [B20-whatsapp-sem-evento] (lacuna/media/P) Os CTAs de WhatsApp (canal de contato real) não disparam evento nenhum
- evidência:
  - apps/site/src/app/home/HomePage.tsx:369-392 — dois links para config.whatsappUrl
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:234-236 e :305-307
  - apps/site/src/app/home/SidebarMenu.tsx:229
  - apps/site/src/app/home/content.ts:7 — wa.link externo
- impacto: Contatos que chegam pelo WhatsApp não aparecem no GA4, no Pixel (Contact) nem no Clarity. Campanhas de mídia não otimizam por eles, e o Analytics subconta a conversão.
- ação: trackContact('whatsapp', placement) no tracking-core: fbq Contact, gtag 'contact', dataLayer e Clarity, com a atribuição atual. Opcional: passar o WhatsApp por um /l/<código> para contar o clique na mesma tabela dos links.
- arquivos: apps/site/src/app/home/HomePage.tsx, apps/site/src/app/diagnostico/DiagnosticoClient.tsx, apps/site/src/app/home/SidebarMenu.tsx, apps/site/src/lib/tracking.ts

## [B21-materiais-sem-medicao] (lacuna/baixa/P) Liberar e baixar material não gera evento nem atribuição
- evidência:
  - apps/site/src/app/materiais/MaterialGate.tsx:12-21 e :58-71 — unlock sem evento nem atribuição
  - apps/site/src/app/materiais/MaterialView.tsx:12 (download) e :20 (link externo) — sem evento
  - apps/site/src/app/api/materiais/unlock/route.ts:14-23 — o proxy só repassa code e slug
  - apps/api/internal/materials/materials.go — o unlock não grava contagem (nenhum Exec ligado ao unlock)
- impacto: A tela de Materiais não sabe quantas pessoas abriram ou baixaram cada material nem de qual campanha vieram, e a efetividade do material rico fica invisível. Se a medição otimizada do GA4 estiver ligada, ela pode pegar file_download, mas isso não foi confirmado.
- ação: trackMaterial('unlock'|'download'|'link', slug) no tracking-core (gtag, dataLayer, Clarity). Mandar a atribuição no unlock e contar a abertura no servidor por material.
- arquivos: apps/site/src/app/materiais/MaterialGate.tsx, apps/site/src/app/materiais/MaterialView.tsx, apps/site/src/app/api/materiais/unlock/route.ts

## [B22-sem-consentimento] (lacuna/media/M) Pixel, GA4, Clarity e GTM carregam sem consentimento (sem banner, sem Consent Mode)
- evidência:
  - apps/site/src/app/components/Analytics.tsx:51-92 — carregam sem condição
  - apps/site/src/app/components/GoogleTagManager.tsx:1-29
  - grep por consent/gtag('consent') em apps/site/src: nada (só o texto da política em privacidade/content.ts)
- impacto: Risco de LGPD. Sem Consent Mode v2, o Google Ads e o GA4 perdem a modelagem de conversões de quem recusaria, e não há como cumprir um pedido de 'não rastrear'.
- ação: Um módulo de consentimento no tracking-core: gtag('consent','default',…) antes do gtag config, carregamento do Pixel e do Clarity condicionado, e um banner mínimo. Os carregadores leem o estado do consentimento.
- arquivos: apps/site/src/app/components/Analytics.tsx, apps/site/src/app/components/GoogleTagManager.tsx, apps/site/src/app/layout.tsx

## [B23-ramo-unconfigured-morto] (morto/baixa/P) O estado 'unconfigured' dos formulários nunca acontece e a env do proxy tem prefixo público enganoso
- evidência:
  - apps/site/src/app/home/content.ts:5 — leadEndpoint: '/api/leads' (constante)
  - apps/site/src/app/home/DiagnosticoForm.tsx:9 e :57-60 — if (!config.leadEndpoint) setStatus('unconfigured')
  - apps/site/src/app/diagnostico/DiagnosticoClient.tsx:17 e :149-152 — o mesmo ramo
  - apps/site/src/app/api/leads/route.ts:7 — NEXT_PUBLIC_LEAD_ENDPOINT usada só no servidor
- impacto: Código e estado de UI que não rodam. O prefixo NEXT_PUBLIC sugere que a env vai para o bundle do cliente, e alguém pode pôr ali um endpoint interno achando que é privado (ou o contrário).
- ação: Apagar os ramos e o status 'unconfigured'. Renomear a env para LEAD_UPSTREAM_URL, aceitando a antiga como fallback por uma versão.
- arquivos: apps/site/src/app/home/DiagnosticoForm.tsx, apps/site/src/app/diagnostico/DiagnosticoClient.tsx, apps/site/src/app/home/content.ts, apps/site/src/app/api/leads/route.ts

## [B24-retentativa-duplicate-perde-ga4] (bug/baixa/P) Uma nova tentativa que recebe 'duplicate' não dispara nada no navegador, e o GA4 fica sem a conversão quando o servidor não manda GA4
- evidência:
  - apps/site/src/lib/tracking.ts:211 — return se res.duplicate
  - apps/site/src/app/home/DiagnosticoForm.tsx:62 e :72 — o eventId só é limpo depois do sucesso, então duplicate só acontece se a tentativa anterior falhou no cliente
  - apps/api/public_leads.go:254-258 — duplicate quando a gravação anterior concluiu
- impacto: Se a 1ª requisição gravou o lead mas a resposta se perdeu (timeout ou rede), a 2ª recebe duplicate. Pixel e gtag nunca disparam, e com serverSide.ga4=false o GA4 não recebe generate_lead desse lead. Na Meta, a CAPI cobre, se estiver configurada.
- ação: Nos formulários do site, tratar duplicate como 'o navegador ainda não disparou' (é o único caminho que leva a ele) e disparar. Manter o bloqueio só para pending. Documentar isso no fireConversion.
- arquivos: apps/site/src/lib/tracking.ts

## [B25-captura-so-por-pathname] (fragil/baixa/P) A atribuição só é recapturada quando muda o pathname (site) ou no carregamento do script (connect.js)
- evidência:
  - apps/site/src/app/components/Analytics.tsx:31-35 — useEffect com dependência [pathname]
  - apps/api/connect_script.js:176 — captureAttribution() uma vez só
- impacto: Uma navegação cliente para o mesmo caminho com novas UTMs, ou uma LP SPA que troca de rota, não atualiza o toque guardado. O envio lê a URL atual, então o efeito se limita às páginas seguintes.
- ação: No tracking-core, observar também a query (useSearchParams no site, patch de history e popstate no connect gerado).
- arquivos: apps/site/src/app/components/Analytics.tsx, apps/api/connect_script.js

## [B26-kld_attr-sem-versao] (fragil/baixa/P) A chave kld_attr e o seu formato são um contrato implícito entre duas implementações, sem versão
- evidência:
  - apps/site/src/lib/tracking.ts:14-22 — STORE_KEY e o tipo Stored
  - apps/api/connect_script.js:76-79 — a mesma chave, com formato só por convenção
- impacto: Uma LP no mesmo domínio do site lê e escreve o mesmo objeto. Mudar o formato num lado corrompe a atribuição do outro sem erro.
- ação: Com o tracking-core (B1), um único tipo com campo v e migração na leitura.
- arquivos: apps/site/src/lib/tracking.ts, apps/api/connect_script.js

## [B27-config-e-tipos-duplicados] (duplicata/baixa/P) IDs de rastreio lidos em dois lugares e tipos de window declarados duas vezes; só o ID do Clarity é validado antes de ir para script inline
- evidência:
  - apps/site/src/app/layout.tsx:92-94 — os IDs passam como props para o Analytics
  - apps/site/src/lib/tracking.ts:96 e :163 — os mesmos IDs lidos de novo por process.env
  - apps/site/src/app/components/Analytics.tsx:14-18 — declare global Window.fbq; apps/site/src/lib/tracking.ts:202-206 — tipo Win com fbq, gtag e dataLayer
  - apps/site/src/app/components/Analytics.tsx:21 — regex só para o Clarity; :58 e :69 interpolam gaId e pixelId sem validação; GoogleTagManager.tsx:16 interpola gtmId
- impacto: Trocar a origem da configuração (por exemplo, para o painel) quebra metade dos pontos. Validação inconsistente nos scripts inline: o risco é baixo porque os valores vêm de env.
- ação: initTracking({gaId, pixelId, clarityId, gtmId}) no tracking-core, com validação por formato (G-…, dígitos, GTM-…) e tipos de window num único global.d.ts.
- arquivos: apps/site/src/app/layout.tsx, apps/site/src/app/components/Analytics.tsx, apps/site/src/app/components/GoogleTagManager.tsx, apps/site/src/lib/tracking.ts

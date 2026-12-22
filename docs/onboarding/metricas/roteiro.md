# Onboarding de Métricas: roteiro dos vídeos

Série de vídeos curtos que ensina a equipe a ler os números do admin: a **Dashboard** (`/dashboard`), o **Analytics**
(`/analytics` e suas abas) e o **Tráfego** (`/trafego`, orgânico e pago). Escrito em 21/12/2026 a partir do código de
`apps/admin/src/features/dashboard`, `apps/admin/src/features/analytics`, `apps/admin/src/features/traffic` e das rotas
de `apps/api` que alimentam essas telas.

| | |
|---|---|
| **Para quem** | Quem acompanha resultado: Carol, Iago e César. Tráfego pede a permissão de publicar no blog; os números do site pedem a permissão Ver métricas do site |
| **Ao final, a pessoa sabe** | qual tela responde cada pergunta, ler o resumo do período e personalizar a Dashboard, acompanhar visitas e comportamento no Analytics, ver até onde cada visita chega e quem parou no formulário, comparar campanhas e canais, achar onde o funil perde gente, conferir se dá para confiar nos números, medir cada link e cada peça em Tráfego e ler as contas, campanhas e criativos do tráfego pago |
| **Formato** | 11 vídeos (M0 a M10), 16:9, 1920×1080, um assunto por vídeo, de 30 segundos a 1 minuto e meio cada |
| **Duração total** | 37 cenas, cerca de 9 minutos de narração e uns 11 de vídeo com as pausas (`gerar-audio.mjs --seco` recalcula) |
| **Custo de voz** | cerca de 7.900 caracteres no ElevenLabs para a série inteira, mais as cenas refeitas |
| **Ferramentas** | OBS (captura de tela), ElevenLabs (voz, pelo `gerar-audio.mjs`), OpenCut (montagem) |

Como ler as cenas: cada uma tem um id (`m3-02`). O mesmo id nomeia o arquivo de captura (`m3-02.mp4`) e o de áudio
(`audio/m3-02.mp3`), para a montagem casar os dois sem esforço. **Tela** é onde a captura começa, **Ação** é o que o
mouse faz, **Na tela** é o texto sobreposto na edição. O bloco `narracao` é o que a voz lê: o `gerar-audio.mjs` pega
esses blocos daqui, então mudar a narração é mudar este arquivo.

---

## M0 · Três telas, três perguntas

### m0-02 · Quem responde o quê
- **Tela:** quadro com as três telas lado a lado (fazer no OpenCut), cada uma com a sua pergunta.
- **Na tela:** "Dashboard: quanto · Analytics: de onde · Tráfego: o que divulgamos"

```narracao id=m0-02
Este é o onboarding de Métricas da Kalidash. As três telas ficam no topo do menu. A Dashboard responde quanto entrou e o que exige ação. O Analytics responde de onde vêm as visitas. O Tráfego mostra o que divulgamos e o que voltou.
```

### m0-03 · Sessão, lead, oportunidade
- **Tela:** quadro com três degraus: Sessão → Lead → Oportunidade.
- **Na tela:** "Sessão = visita · Lead = deixou contato · Oportunidade = negócio"

```narracao id=m0-03
Três palavras guiam tudo aqui. Sessão é uma visita ao site. Lead é quem deixou contato num formulário. Oportunidade é o negócio andando no funil. O Analytics olha as sessões; a Dashboard olha leads e oportunidades.
```

### m0-04 · De onde vem cada número
- **Tela:** quadro com cinco fontes: Google Analytics, Microsoft Clarity, rastreador do site, Meta, CRM.
- **Na tela:** as cinco fontes acendendo uma a uma.

```narracao id=m0-04
Os números vêm de cinco fontes: Google Analytics para visitas, Microsoft Clarity para comportamento, nosso rastreador para o caminho até o formulário, Meta para anúncios e Instagram, e CRM para vendas. Sem conexão, a tela avisa.
```

---

## M1 · Dashboard: o resumo do período

### m1-01 · O período manda em tudo
- **Tela:** admin, `/dashboard`.
- **Ação:** clicar em cada chip de período, terminando em **Este mês**.
- **Na tela:** "Este mês · Últimos 30 dias · Últimos 90 dias · Este ano · Tudo"

```narracao id=m1-01
Na Dashboard, escolha primeiro o período no topo: este mês, trinta ou noventa dias, este ano ou tudo. Ele vale para a tela inteira. Oportunidade ganha sem data de fechamento só entra em Tudo.
```

### m1-02 · Resumo do período
- **Ação:** passar o mouse nos quatro números do bloco **Resumo do período**.
- **Na tela:** destacar cada número enquanto a voz fala dele.

```narracao id=m1-02
O Resumo traz quatro números. Valor ganho é o fechado no período, comparado ao anterior. Em aberto soma o que segue em andamento. Previsão ponderada multiplica cada negócio pela chance da etapa. Leads novos conta quem chegou no período.
```

### m1-03 · Atenção
- **Ação:** passar o mouse nos quatro quadros de **Atenção** e clicar em **Tarefas atrasadas**.
- **Na tela:** "Colorido = tem coisa a fazer"

```narracao id=m1-03
O bloco Atenção só acende quando há pendência: tarefas atrasadas, leads aguardando contato, leads ainda não abertos e tarefas vencendo em sete dias. Clicar em qualquer quadro abre direto a lista.
```

### m1-04 · Funil por etapa
- **Ação:** abrir o seletor de funil no bloco **Funil por etapa** e trocar de funil.
- **Na tela:** "Etapa de lead conta leads; as outras, oportunidades"

```narracao id=m1-04
O Funil por etapa mostra o andamento do pipeline selecionado no canto. Detalhe importante: nas etapas de lead, o número embaixo conta leads; nas etapas seguintes, mostra o valor das oportunidades.
```

---

## M2 · Dashboard: os números do site e a personalização

### m2-01 · Site · resumo
- **Tela:** admin, `/dashboard`, rolando até o bloco **Site · resumo**.
- **Ação:** passar o mouse nos quatro números do bloco **Site · resumo**.
- **Na tela:** "Visitantes · Sessões · Páginas vistas · Visita → lead"

```narracao id=m2-01
A Dashboard também traz blocos do Google Analytics. O Site resumo mostra visitantes, sessões, páginas vistas e conversão de visita para lead. Essa taxa conta só leads do site, sem outbound nem projetos conectados.
```

### m2-04 · Personalizar
- **Ação:** clicar em **Personalizar**; arrastar e redimensionar um bloco; abrir rapidamente **Adicionar widget** e **Modelos prontos**; clicar em **Concluir**.
- **Na tela:** "O layout é só seu"

```narracao id=m2-04
A Dashboard é personalizável. Clique em Personalizar para mover ou redimensionar blocos, adicionar widgets, criar gráficos, aplicar modelos prontos ou salvar uma visão. Esse arranjo fica só no seu navegador e não altera a tela dos outros.
```

---

## M3 · Analytics: Visão geral

### m3-01 · As seis abas e os dois filtros
- **Tela:** admin, `/analytics`.
- **Ação:** passar o mouse nas seis abas e depois nos dois filtros do canto.
- **Na tela:** "Visão geral · Sessões · Tempo real · Campanhas · Funil · Rastreamento"

```narracao id=m3-01
O Analytics tem seis abas e dois filtros globais no canto: Período e Atribuição. Primeiro toque dá crédito a quem trouxe a pessoa inicialmente; último toque, à campanha do envio. O padrão é primeiro toque, pelo nosso ciclo longo.
```

### m3-02 · Visitas ao site
- **Ação:** clicar em **Visitas** e depois em **Visitantes**, vendo o gráfico trocar.
- **Na tela:** "Visitas = idas ao site · Visitantes = pessoas"

```narracao id=m3-02
No primeiro painel, Visitas conta acessos e Visitantes conta pessoas diferentes. Clique num deles para alternar o gráfico diário. Ao lado ficam visitas engajadas e tempo médio, comparados ao período anterior.
```

### m3-04 · Até onde a visita chega
- **Ação:** mostrar os quatro degraus e apontar a frase de abandono embaixo.
- **Na tela:** "Visitou → CTA → Formulário → Enviou"

```narracao id=m3-04
Até onde a visita chega mostra quatro degraus do nosso rastreador: visitou, clicou em CTA, começou formulário e enviou, com a passagem de um para o outro. Embaixo aparece quantos começaram e desistiram.
```

### m3-05 · Como as pessoas usam o site
- **Ação:** passar o mouse nos seis números do Clarity e no link para abrir gravações.
- **Na tela:** "Microsoft Clarity · raiva, sem efeito, voltaram"

```narracao id=m3-05
Como as pessoas usam o site vem do Microsoft Clarity: rolagem média, tempo ativo, cliques de raiva, cliques sem efeito, quem voltou logo e erros de script. Acima de dez por cento, ou cinco em erros, vale abrir a gravação.
```

### m3-06 · O que cada canal gerou
- **Ação:** mostrar a tabela de canais e clicar numa linha para filtrar.
- **Na tela:** "Leads · Qualificados · Pipeline · Receita"

```narracao id=m3-06
O último bloco mostra leads, qualificados, pipeline e receita por canal, além de investimento e retorno quando a mídia está conectada. Ele conta leads criados no período e o que geraram depois. Clicar num canal filtra outras abas.
```

---

## M4 · Analytics: Sessões

### m4-02 · Os quatro números e os leads parciais
- **Tela:** `/analytics/sessoes`.
- **Ação:** passar o mouse em sessões, visitantes e tempo médio; clicar em **Leads parciais**.
- **Na tela:** "Lead parcial: começou o formulário e não enviou"

```narracao id=m4-02
A aba Sessões lista visitas gravadas pelo nosso rastreador, não pelo Google Analytics. No topo ficam sessões, visitantes, tempo médio e Leads parciais: quem começou o formulário sem enviar. O texto digitado nunca é gravado; clicar em parciais filtra a lista.
```

### m4-06 · A lista de visitas e a ficha
- **Ação:** alternar os filtros **Todas**, **Leads parciais**, **Enviaram** e **No site agora**; clicar numa visita e abrir a ficha.
- **Na tela:** "Clique na linha para abrir a ficha"

```narracao id=m4-06
Abaixo está a lista de visitas recentes, com canal, entrada, páginas, duração, etapa alcançada e aparelho. Use os botões para filtrar parciais, envios ou quem está online, e clique na linha para abrir a ficha.
```

---

## M5 · Analytics: Tempo real

### m5-01 · Quem está no site agora
- **Tela:** `/analytics/tempo-real`.
- **Ação:** mostrar o painel **No site agora** e clicar num visitante.
- **Na tela:** "Atualiza a cada 15 segundos"

```narracao id=m5-01
Tempo real atualiza a cada quinze segundos. No site agora lista quem interagiu nos últimos cinco minutos, com página, canal e aparelho. Clique em qualquer pessoa para abrir a ficha da visita.
```

### m5-02 · Leads de agora
- **Ação:** mostrar os números dos trinta minutos, das vinte e quatro horas e os gráficos de barra.
- **Na tela:** "Para acompanhar lançamentos ao vivo"

```narracao id=m5-02
Ao lado ficam os leads dos últimos trinta minutos e vinte e quatro horas, além dos cliques em links de divulgação. Use esta aba para acompanhar lançamentos ao vivo; para análise, volte à Visão geral.
```

---

## M6 · Analytics: Campanhas

### m6-01 · Os três seletores
- **Tela:** `/analytics/campanhas`.
- **Ação:** passar o mouse em **Tipo**, **Agrupar por** e **Métrica**.
- **Na tela:** "Tipo · Agrupar por · Métrica"

```narracao id=m6-01
Campanhas serve para comparar resultados com três seletores: Tipo separa pagas e orgânicas; Agrupar por alterna campanha, canal, peça ou página de entrada; Métrica escolhe pipeline, receita, leads ou qualificados.
```

### m6-03 · O relatório completo
- **Ação:** rolar a tabela inteira para o lado, mostrando as colunas.
- **Na tela:** "Investimento · Custo/qualificado · Retorno · Lead → venda"

```narracao id=m6-03
A tabela abaixo reúne leads, qualificados, pipeline, receita e conversão em venda. Com mídia conectada, mostra também investimento, custo por qualificado e retorno. Campanha que gastou sem gerar nenhum lead recebe um aviso.
```

### m6-04 · Leads sem campanha
- **Ação:** mostrar a nota "X leads sem campanha ficam fora desta quebra".
- **Na tela:** "Anúncio sem UTM não aparece aqui"

```narracao id=m6-04
Repare no aviso de leads sem campanha: eles ficam fora dessa quebra. Esse é o custo de divulgar link sem UTM: o lead entra no CRM, mas ninguém sabe de onde veio.
```

---

## M7 · Analytics: Funil e Rastreamento

### m7-01 · O funil do CRM
- **Tela:** `/analytics/funil`.
- **Ação:** trocar o pipeline no seletor, apontar a maior queda e mostrar a tabela por canal logo abaixo.
- **Na tela:** "A maior queda é o ponto a atacar"

```narracao id=m7-01
A aba Funil mostra o avanço no pipeline escolhido e aponta onde está a maior queda entre etapas. O número grande é quem passou ali; o pequeno, quem está parado. Embaixo, a quebra por canal revela quem gera volume versus fechamento.
```

### m7-03 · Fontes do site
- **Tela:** `/analytics/rastreamento`.
- **Ação:** passar o mouse nas três linhas de **Fontes do site**.
- **Na tela:** "Conectado · Não conectado · Com erro"

```narracao id=m7-03
A aba Rastreamento responde se dá para confiar nos números. Fontes do site mostra o estado do Google Analytics, do Microsoft Clarity e do nosso rastreador: conectado, não conectado ou com erro.
```

### m7-04 · Qualidade dos dados
- **Ação:** passar o mouse em **Sem origem**, **Com UTM**, **Com cookie da Meta** e rolar até o bloco de envio de conversões.
- **Na tela:** "Sem origem acima de 30% = leitura não confiável"

```narracao id=m7-04
Qualidade dos dados mede os leads do site: Sem origem acima de trinta por cento torna a leitura por canal pouco confiável; Com UTM e Com cookie da Meta melhoram a atribuição. Abaixo ficam os envios de conversões e eventuais erros.
```

---

## M8 · Tráfego: Orgânico

### m8-01 · As abas do Tráfego
- **Tela:** `/trafego`.
- **Ação:** passar o mouse em **Orgânico** e **Pago**, e na sub-barra **Geral**, **Links** e **Instagram**.
- **Na tela:** "Orgânico: Geral · Links · Instagram"

```narracao id=m8-01
Tráfego tem duas abas: Orgânico, com Geral, Links e Instagram, e Pago, para anúncios. Esse menu só aparece para quem tem permissão de publicar no blog.
```

### m8-03 · Geral: a tabela de canais
- **Ação:** mostrar o seletor de período, abrir um canal na tabela e mostrar peças e lugares dentro dele.
- **Na tela:** "Clique → lead, por canal e por lugar"

```narracao id=m8-03
Em Geral, escolha até noventa e dois dias para comparar canais. Atenção à diferença: lead é quem pediu contato ou diagnóstico; inscrição é newsletter ou material, e só lead entra em clique para lead. Abra o canal para ver peças e lugares.
```

### m8-04 · Links: avulso ou peça
- **Tela:** `/trafego/links`.
- **Ação:** passar o mouse nos botões **Novo link avulso** e **Nova peça**.
- **Na tela:** "Avulso: lugar fixo · Peça: arte que vai ao ar"

```narracao id=m8-04
Na aba Links nascem os links rastreados. Avulso serve para lugar fixo, como bio ou assinatura de e-mail. Peça é uma arte ou vídeo que ganha um link curto para cada lugar publicado.
```

### m8-05 · Novo link avulso
- **Ação:** clicar em **Novo link avulso**, mostrar o seletor de lugar com o grupo **Anúncio pago**, escolher destino e tema.
- **Na tela:** "Onde fica · Para onde leva · Tema"

```narracao id=m8-05
Em Novo link avulso, defina onde fica, destino e tema. No fim do seletor há presets de anúncio pago com UTMs prontas, e material por código já inclui o código. Links duplicados são bloqueados para não rachar cliques.
```

### m8-08 · A peça e os links dela
- **Ação:** abrir uma peça; mostrar os botões de copiar, o campo do endereço publicado e as opções **desativar** e **Arquivar criativo**.
- **Na tela:** "Copiar link · Legenda · Link completo"

```narracao id=m8-08
Na peça, cada lugar tem copiar link curto, legenda com link ou link completo com UTM; depois de publicar, cole a URL do post. Desativar envia o clique para a home sem contar; arquivar só limpa a lista sem quebrar links.
```

### m8-10 · Instagram
- **Tela:** `/trafego/instagram`.
- **Ação:** mostrar o resumo dos vinte e oito dias, a tabela de posts com destaque acima da média e clicar num post.
- **Na tela:** "Lido da Meta · nada é alterado lá"

```narracao id=m8-10
A aba Instagram lê o perfil direto da Meta, sem alterar nada lá. Traz seguidores, resumo de vinte e oito dias e posts recentes, destacando os acima de uma vez e meia a média. Traço indica dado não entregue pela Meta.
```

---

## M9 · Tráfego: Pago

### m9-01 · O que esta tela é
- **Tela:** `/trafego/pago`.
- **Ação:** mostrar a sub-barra, o seletor de período, o de conta e o selo de leitura.
- **Na tela:** "Leitura, não gerenciador"

```narracao id=m9-01
A aba Pago só lê os anúncios da Meta; nada é alterado aqui. No topo ficam Campanhas, Criativos, período até noventa dias, seletor de conta e hora da leitura. O selo Dados de exemplo indica conta desconectada.
```

### m9-03 · Os seis números do topo
- **Ação:** passar o mouse nos seis itens do resumo.
- **Na tela:** "Gasto · Faturamento · Lucro · ROAS · Vendas · Leads"

```narracao id=m9-03
O topo cruza duas fontes: gasto e impressões vêm da Meta; faturamento, vendas e leads vêm do CRM. Lucro é faturamento menos gasto em mídia, sem outros custos, e ROAS é faturamento dividido por gasto.
```

### m9-05 · Campanhas: níveis e colunas
- **Ação:** trocar o nível; clicar numa campanha para descer; trocar conjunto de colunas; apontar CSV e chavinhas desativadas.
- **Na tela:** "Contas → Campanhas → Conjuntos → Anúncios"

```narracao id=m9-05
Campanhas funciona em quatro níveis: contas, campanhas, conjuntos e anúncios. Clicar num nome desce filtrado. Use busca, conjuntos de colunas e exportação CSV. As chavinhas de ligar e pausar ficam desativadas de propósito: editar anúncio é na Meta.
```

### m9-06 · Criativos
- **Ação:** mostrar o alerta de criativos sem lead, clicar em **Mostrar só eles** e abrir um criativo.
- **Na tela:** "Gastou e não trouxe lead"

```narracao id=m9-06
Criativos agrupa por peça em todas as contas e anúncios, em ranking. Se algo gastou sem gerar lead, o alerta no topo permite filtrar só esses. Clicar mostra onde roda e avisa quando o agrupamento foi só pelo nome.
```

---

## M10 · A rotina e os erros comuns

### m10-01 · A rotina da semana
- **Tela:** quadro com quatro passos (fazer no OpenCut).
- **Na tela:** "Segunda: Dashboard → Analytics → Tráfego"

```narracao id=m10-01
Rotina prática da semana: comece na Dashboard para ver o mês e os atrasos, olhe a Visão geral no Analytics, abra o Funil se algum canal travar, e feche no Tráfego conferindo peças e anúncios.
```

### m10-02 · Por que os números não batem
- **Na tela:** "Período · Janela · Fonte"

```narracao id=m10-02
Quando dois números não batem, cheque três causas. Período: atalhos variam e o Instagram fecha só no dia seguinte. Janela: canais conta leads do período e receita futura; Pago conta gasto do período. Fonte: Google Analytics, rastreador e Meta medem coisas diferentes.
```

### m10-03 · Checklist e fechamento
- **Tela:** admin, menu **Documentação**.
- **Na tela:** "Período · Atribuição · Fonte"

```narracao id=m10-03
Antes de levar números para reunião, confira período, atribuição e fonte, e avise se o Rastreamento mostrar muitos leads sem origem. Se tiver dúvida, consulte a Documentação no menu. Boas decisões.
```

---

## Produção

### 1. Onde gravar

| Módulos | Onde | Por quê |
|---|---|---|
| M1, M2, M3, M6, M7 | admin de produção, com a permissão Ver métricas do site | são as telas de verdade, e os números do site só aparecem com o Google Analytics conectado |
| M4, M5 | admin de produção, com os nomes borrados na edição | a lista de visitas e os últimos leads mostram dados de pessoas reais |
| M8, M9 | admin de produção, com a permissão de publicar no blog | o menu Tráfego só aparece com ela; os anúncios vêm da conta da Meta conectada |
| M0, M10 | quadros feitos no OpenCut | não são telas |

Em m8-05 e m8-08, crie um link avulso e uma peça de teste e desative os dois no fim: link publicado de verdade com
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
node --env-file=.env docs/onboarding/gerar-audio.mjs metricas --so m0-02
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
7. Trilha opcional bem baixa, por volta de −24 dB, e sem trilha em m7-04 e m10-02 (avisos).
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

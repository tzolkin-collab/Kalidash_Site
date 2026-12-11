# Projetos Conectados, fonte do site no Q4 e fluxo de dados da pipeline (10/12/2026)

> Lado **backend/dados** da auditoria pedida em 10/12. O lado de UI/produto (Formulários, Automações e passos,
> documentação estilo Stripe) está no relatório do Antigravity. Produção foi consultada **somente por leitura**;
> a única gravação desta sessão foi uma sessão de login de dev (`AuthSession` + `TouchLogin`), registrada no
> `log.md` do cofre.

---

## 1. Projetos Conectados: o que foi testado e o que não deu para testar

| Verificação | Como | Resultado |
|---|---|---|
| Build e análise estática | `go build ./...`, `go vet ./...` em `apps/api` | ✅ limpos |
| Suíte completa de unidade | `go test ./...` | ✅ todo verde (integração pula sem `TEST_DSN`) |
| Unidade de connect/projetos/chaves/escopos | `go test -run 'Connect|Project|Token|Scope' -v .` | ✅ **14 testes passando**, 0 falhas |
| Integração ponta a ponta (`TestIntegrationConnect`, `TestIntegrationConnectLegacyNotNull`) | banco descartável `scripts/testdb`, portas 3391–3394 | ❌ **não executa**: `Error 1105 (HY000): missing index for foreign key fk_stage_pipeline on the referenced table Pipeline` |
| Rotas em produção (leitura autenticada) | `curl` com cookie de sessão | `GET /api/projects` → **`[]`**; `GET /api/forms` → `200`; `GET /connect.js` → `200` |

**Por que a integração não roda:** `scripts/testdb` é `dolthub/go-mysql-server`, que não aceita a chave
estrangeira `fk_stage_pipeline` contra a PK de `Pipeline` (em MySQL real a PK já serve de índice). Mesmo com
`-init-base` (9 tabelas criadas), o schema de funil/tarefas falha antes do primeiro caso de teste. Dois detalhes
operacionais achados no caminho:

- o binário versionado `apps/api/scripts/testdb/kalidash-testdb.exe` está **desatualizado**: não conhece a flag
  `-init-base` que o `main.go` ganhou em 09/12 — ele imprime o help e sai, o que aparece no teste como
  "connection refused". Recompilei para `/tmp` (repositório intacto) para seguir a investigação;
- conclusão prática: **testar Projetos Conectados de ponta a ponta exige MySQL 8 / MariaDB real** (é o WP3a, hoje
  dívida técnica). Até lá, a cobertura real da área é a de unidade (14 testes) mais a prova de campo do WP2
  (LP real em outra origem).

**Mapa de rotas da área** (escopos em `auth_scopes.go:196` para `/api/connect/*` e `:215` para `/api/projects*`):

| Rota | Arquivo | Para quem |
|---|---|---|
| `POST /api/connect/leads`, `GET /api/connect/config`, `GET /connect.js` | `connect_projects.go:565-567` + `connect_ingest.go` | site/LP do cliente, com chave `forms:write` e origem por projeto |
| `GET/POST /api/projects`, `/api/projects/{id}`, `/api/projects/{id}/forms`, `/api/projects/{id}/forms/{formId}` | `connect_projects.go:561-564` | admin (projetos conectados e seus formulários rastreados) |
| `GET /api/forms`, `/api/forms/{id}` | `internal/siteforms/module.go:82-83` | admin (**formulários que o site da Kalidash desenha** — diagnóstico, newsletter, materiais) |
| `POST /api/public/leads`, `/api/public/forms/{id}`, `/api/public/track`, `/api/public/materials/*` | `main.go:384`, `siteforms`, `site_sessions.go:164`, `materials` | site público, sem chave |

Isso confirma por dados o que o Gustavo apontou na UI: **"formulário" são duas entidades diferentes** — as do
site (`/api/forms`, catálogo fixo em 3 grupos) e as de projetos conectados (`/api/projects/{id}/forms`, criadas
por cliente). A tela hoje trata as duas como a mesma lista.

---

## 2. Por que o Q4 não mostra a fonte do site (causa raiz, com prova)

**O desenho atual.** Em `apps/admin/src/features/crm/lib/sourceLink.ts` está escrito o contrato: *"a ÚNICA
verdade é o projeto conectado no servidor (`ConnectedProject.pipelineId/stageId/sourceName`, `GET /api/projects`).
`Pipeline.config.sources` só guarda as fontes que não são formulário; as de formulário são DERIVADAS dos projetos"*.

**O que acontece na prática:**

1. o lead do site entra por `POST /api/public/leads`, que **não tem `ConnectedProject`** — `publicLeadTarget`
   (`public_leads.go:391-407`) só escolhe funil e etapa e monta a fonte como texto: `"Site — " + source`;
2. como não existe projeto conectado nenhum (`GET /api/projects` → `[]` em produção), `projectSourcesOf('q4', [])`
   devolve lista vazia;
3. o funil chega na tela com `"sources": []` — conferido em produção por `listar_funis`: `q4` com
   `isDefault: true`, `sources: []`, `steps: []`;
4. a tela diz o que está programada para dizer: *"Sem fonte, nenhum lead chega sozinho"* — e os três lugares que
   repetem isso estão mapeados no relatório do Antigravity.

**Enquanto isso, os leads do site estão lá.** Dos 8 leads do Q4 em produção, 7 vieram do site, com a fonte
gravada **no lead**: `sourceName: "Site — site-pagina-diagnostico"`,
`"Site — site-material-como-preparar-sua-operacao-para-a-era-dos-agentes"` e variantes. Ou seja: não é bug de
gravação, é **entidade que não existe**. O site é a maior fonte do funil e é a única que não pode ser
representada como fonte.

Dois efeitos colaterais do texto livre: a fonte **pulveriza** (um valor por material e por página — já são 5
variantes nos 8 leads) e `PUBLIC_LEAD_SOURCE` pode fixá-la por env, mudando o rótulo sem rastro na tela. Vale
registrar também que o id `q4` está **hardcoded como padrão em dois lugares**: no servidor
(`public_leads.go:398`, `WHEN p.id = 'q4' THEN 1`) e no admin (`workflowDiff.ts:17`, `isDefaultPipeline`).

### Duas saídas (decisão do PO)

| Opção | O que fazer | Ganho | Custo |
|---|---|---|---|
| **A — o site vira projeto conectado** (recomendada) | criar um `ConnectedProject` fixo "Site Kalidash" (origem `https://www.kalidash.com`, apontando para `q4` + `q4:novos`) e fazer `POST /api/public/leads` passar por ele | a fonte aparece no Q4 como qualquer outra; **resolve de graça o D29** (dedup do diagnóstico, que hoje depende de `ConnectedProject`); relatório por fonte deixa de pulverizar | migrar os leads já existentes e um projeto "especial" que não pode ser apagado |
| **B — fonte fixa derivada no servidor** | `GET /api/pipelines` passa a devolver, para o funil que recebe `/api/public/leads`, uma fonte `type: 'FORM', derived: true` (uma agregada "Site", ou uma por `formSource` distinto) | muda só a leitura, sem tocar em dado gravado | não resolve o D29 e mantém duas regras de fonte no sistema |

---

## 3. Como as informações passam na pipeline (e onde param)

**Até o Lead, passa tudo.** Conferido nos leads reais do Q4: `customData.attribution` com
`utm_source/medium/campaign/content/term`, `gclid`/`fbclid`/`_fbp`/`_fbc`, `ga_client_id`, `ga_session_id`,
`landing_page`, `page_url`, `device`, `session_id` e `first_seen_at` (primeiro toque preservado), mais
`formAnswers` (todas as respostas do diagnóstico), `formSource`, `materialSlug`, `materialCode`, `via` e as tags
automáticas (`Inbound`, `Site`, `Material`, `Código <x>`). Os 4 campos personalizados do Q4 (`formSource`,
`materialSlug`, `formAnswers`, `materialCode`) existem e são alimentados.

**Na conversão para Oportunidade, perde.** `qualifyTx` (`lead_lifecycle.go:395-413`) insere em `Opportunity`
exatamente: `id, title, value, stage, priority, tags, createdAt, updatedAt, pipelineId, contactId, companyId,
ownerMemberId`. Não existe coluna nem DTO de `customData` em `Opportunity` (grep em `main.go`, `crm_common.go` e
`lead_lifecycle.go`: zero ocorrência). Logo **somem da oportunidade**:

- `customData` inteiro — respostas do formulário e toda a atribuição de campanha (o vendedor perde de onde veio);
- `sourceName` e `origin` — a fonte sobra apenas como texto no `ChangeLog`;
- tarefas já concluídas: a migração é `WHERE done = 0` (`lead_lifecycle.go:404`), então o que foi cumprido na
  fase de lead não aparece na oportunidade.

Sobrevive: título, valor, etapa, tags, contato, empresa, responsável, tarefas abertas e a mensagem do lead (que
vira uma `Note`). Esse é o gargalo real do fluxo de dados — e é o que faz a tela de Oportunidades parecer mais
pobre que a de Leads.

---

## 4. API do Clarity: o teto e o que cabe fazer

A Data Export API tem **um** endpoint (`/project-live-insights`), janela de 1–3 dias, **10 pedidos por projeto por
dia** e até 3 dimensões combinadas (`Browser`, `Device`, `Country/Region`, `OS`, `Source`, `Medium`, `Campaign`,
`Channel`, `URL`). **Não** expõe gravação de sessão nem heatmap — isso só no painel. Hoje `clarity.go` grava uma
foto diária em `ClarityDay` com 3 pedidos (`""`, `URL`, `Channel`) e tem teto próprio de 6/dia, então **sobram 3
pedidos/dia** sem mexer no desenho atual. O que cabe nesse orçamento:

1. **cruzar dimensões** (`dimension1..3` na mesma chamada): `URL × Device` mostra se a frustração é de celular;
   `URL × Source/Campaign` liga frustração a campanha paga;
2. **alerta de regressão** nas páginas de conversão (`/diagnostico`, `/materiais/*`): avisar quando rage click,
   dead click ou erro de script passam do normal do próprio histórico de `ClarityDay`;
3. **cruzar com o CRM** — o que o Kalidash tem e o Clarity não: sessões e frustração de `/diagnostico` ao lado dos
   leads daquela mesma página e fonte, no mesmo período;
4. **deep-link filtrado** para o painel do Clarity, já que a gravação não vem pela API.

---

## 5. Recomendação de ordem

1. **Decidir a opção A ou B da §2** — é o que o Gustavo viu na tela, e a A destrava o D29 de brinde;
2. **Levar `customData`, `sourceName` e `origin` para a Oportunidade** (§3): maior impacto no uso diário do
   comercial, e hoje não há nem onde guardar;
3. **Separar as duas entidades "formulário"** na UI (§1) — o backend já é separado, o trabalho é de tela;
4. **Automações**: inventário honesto do que roda no servidor (5 eventos, 9 ações) antes de desenhar;
5. **Clarity**: usar os 3 pedidos/dia que sobram, começando por `URL × Device`;
6. **WP3a** deixa de ser dívida no dia em que houver MySQL/MariaDB real — sem isso, Projetos Conectados segue sem
   teste de integração, e isso precisa estar dito em voz alta.

---

## 6. O que foi implementado em 10/12 (backend), depois do "podem começar"

> Código no repositório, **nada aplicado em produção**: as duas mudanças entram no próximo deploy/boot da API.
> `go build ./...` e `go vet ./...` limpos, `go test ./...` **todo verde**, com **7 testes novos**.

### 6.1 A oportunidade herda de onde a pessoa veio

- **Arquivos novos:** `apps/api/opportunity_origin.go` e `apps/api/opportunity_origin_test.go` (4 testes).
- **Editados:** `opportunity_value.go` (chama a migração), `main.go` (DTO), `opportunity_links.go`
  (`oppQuery`/`scanOpportunity`), `lead_lifecycle.go` (`qualifyTx`).
- `Opportunity` ganhou três colunas por `migrate.AddColumns` (idempotente e tolerante — se o `ALTER` falhar, a
  API sobe e grava como antes): `sourceName VARCHAR(200)`, `origin VARCHAR(16)` e `customData JSON`.
- `qualifyTx` passou a copiar os três do lead, e o `INSERT` agora monta as colunas em tempo de execução
  (`placeholders`), então um banco sem a migração continua gravando o conjunto antigo.
- **Tarefas concluídas também migram:** o `UPDATE Task` perdeu o `AND done = 0`. O requisito cumprido na fase de
  lead é justamente o que o vendedor precisa ver depois.
- **Contrato novo em `GET /api/leads`** (todos `omitempty`, ausentes em oportunidade avulsa e nas convertidas
  antes de hoje): `sourceName?: string`, `origin?: 'INBOUND' | 'OUTBOUND'`, `customData?: object` (com
  `attribution`, `formAnswers`, `formSource`, `materialSlug`, `materialCode`, `via`).

### 6.2 Opção A: o site como projeto conectado

- **Arquivos novos:** `apps/api/public_site_project.go` e `public_site_project_test.go` (3 testes).
- **Editados:** `main.go` (uma linha no boot, dentro de `connectEnabled()`), `public_leads.go` (uma linha).
- No boot, `ensureSiteProject()` garante o `ConnectedProject` de id fixo **`site-kalidash`** ("Site Kalidash",
  fonte `Site`), apontando para o destino de `publicLeadTarget`. Depois de criado, o boot só atualiza endereço e
  origens: nome, fonte e destino passam a ser de quem edita no admin — inclusive desconectar (D40).
- `saveLeadV2` passa a mandar esse projeto em `IngestLead`. Como `IngestLead` já trata projeto de verdade, isso
  liga de uma vez: **fonte "Site" aparece no funil** (derivada de `GET /api/projects`, sem mudar o admin),
  **`projectId` gravado no lead**, **contador de envios** do projeto e **dedup do D29 valendo para o site**.
- A fonte de cada lead **continua granular** (`"Site — site-pagina-diagnostico"`): o projeto carrega a fonte
  agregada que a tela do funil mostra.
- **Fallback:** qualquer erro deixa `siteProjectReady = false` e a captura pública grava exatamente como antes.

### 6.3 Dois efeitos que precisam de ciência do dono antes do deploy

1. **O primeiro boot grava em produção** — cria a linha do projeto `site-kalidash`. É o desenho da Opção A, mas é
   escrita no banco real; a prévia local aponta para produção, então reiniciar a API local já faria isso.
2. **A dedup D29 passa a valer para o site:** dois envios do mesmo e-mail (por exemplo, diagnóstico e depois um
   material) passam a **consolidar num lead só** em vez de criar dois. `consolidateSubmission` não perde o
   registro do segundo envio, mas a contagem de leads do site muda de comportamento daqui para a frente.
3. **Leads antigos continuam sem `projectId`** — a dedup e a fonte do projeto valem para o que entrar a partir do
   deploy. Migrar os 7 leads antigos do Q4 é um `UPDATE` simples, mas é gravação em produção e fica para a sua
   decisão.

---

## 7. Auditoria dos passos gravados contra o catálogo do servidor (10/12, para a tela nova de Automações)

Com o redesenho aprovado no padrão Stripe Radar + Linear, a coluna **Status** da tabela precisa dizer a verdade
sobre cada regra. Esta é a conta, feita cruzando os passos gravados em produção (`listar_funis`) com o que o
motor realmente executa (`serverEvents` e `serverActions`, `funnel_automations.go:122-141`).

**Dos 14 passos gravados, 6 nunca rodam no servidor.** Todos no funil "Evento data nome (sympla)", porque o
gatilho não existe no motor — conferido por `grep` no código da API: **zero ocorrência** de cada um deles em
qualquer arquivo `.go`.

| Passo | Gatilho gravado | Existe no servidor? |
|---|---|---|
| Lead sem contato | `lead.sem_contato` | ❌ |
| Empresa sem CNPJ vira tarefa | `empresa.criada` | ❌ |
| CNPJ informado conclui a tarefa | `campo.mudou` | ❌ |
| Lead qualificado vira oportunidade | `lead.qualificado` | ❌ |
| Oportunidade parada | `oportunidade.parada` | ❌ |
| Lead descartado: fica inativo | `lead.descartado` | ❌ |

**E há um caso pior que o "não roda": o que roda pela metade.** A ação `notificar.equipe` **não existe** no
servidor (`serverActions` tem 9 e ela não está entre elas; zero ocorrência no código) e aparece em 3 passos —
entre eles "Lead entra no funil", que **roda**: ele executa `ciclo.definir` e `email.enviar` e **ignora a
notificação em silêncio**. Quem montou a automação não tem como saber.

Os 2 passos do funil Newsletter rodam inteiros.

**O que a tela deve mostrar** (três estados, não dois):

1. **Ativa** — gatilho e todas as ações existem no servidor;
2. **Não roda no servidor** — o gatilho não existe (e dizer qual);
3. **Roda parcialmente** — o gatilho existe, mas alguma ação é ignorada (e dizer qual).

Os três saem de `GET /api/automations/status` (`events`, `actions`), sem catálogo próprio no front.

**Decisão que fica para o dono:** `notificar.equipe` é a única ação do catálogo antigo que faz falta de verdade
(o admin já tem o sino de notificações). Ou ela entra no motor do servidor, ou sai dos templates — hoje ela está
num limbo que faz a automação parecer mais completa do que é.

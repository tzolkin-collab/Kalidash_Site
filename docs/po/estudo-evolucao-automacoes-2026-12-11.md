# Estudo arquitetural: Evolução do motor de Automações (v2) — 11/12/2026

> Documento de estudo técnico **antes de qualquer código**. Baseado na leitura direta de `apps/api/funnel_automations.go`, `automations_rules.go`, `webhooks_out.go`, `lead_dedup.go`, `connect_projects.go`, `workflow_tasks_scope.go`, `internal/automations/automations.go` e `mcp_tools_crm.go`.

---

## 1. Diagnóstico honesto do estado atual (v1.5 local)

O motor local (9 gatilhos, 13 ações, `SE/E/OU`, `delayMinutes`, `customFields`/`attribution`/`formAnswers[]`, `dry-run` e aba `Webhooks`) cobre bem regras lineares de entrada, mudança de etapa e pós-venda. Mas a leitura do código revelou **6 falhas estruturais** que limitam o uso real em produção — incluindo **1 bug silencioso ligado diretamente à ativação do `site-kalidash` (D29)** e **1 armadilha grave de segurança** se evoluirmos HTTP/webhooks sem cuidado.

---

## 2. Achados críticos no código (o que o estudo evitou quebrar)

### Achado A — Bug silencioso na dedup D29 (`lead_dedup.go:108-151`)
Quando `site-kalidash` entrar no ar, dois envios do mesmo e-mail (ex.: baixou um material na segunda e preencheu o **Diagnóstico** na quarta) caem em `consolidateSubmission`:
1. `consolidateSubmission` grava o merge em `customData`, marca `returningClient = 1, wasSeen = 0` e **retorna antes** de `afterLeadCreated(lead)` (`connect_projects.go:543`) **e antes** de `emitMaterialRequested(lead, in)` (`connect_projects.go:544`).
2. **Duas consequências em produção:**
   - Um lead ativo que pede um **2º material** não dispara o e-mail de entrega do material.
   - Um lead ativo que baixou um material e depois preenche o **Diagnóstico** (alta intenção) **não dispara nenhuma regra de SLA de 30 min** nem notificação.
3. **Desenho correto:**
   - Garantir `emitMaterialRequested` também no caminho consolidado (já tem idempotência por pessoa + material).
   - Criar o gatilho **`lead.novo_envio`** (emitido em `consolidateSubmission`, levando no contexto o `sourceName` / `via` do **novo envio**, não apenas o antigo).
   - **Atenção na idempotência (`funnel_automations.go:180`):** a chave atual `pipeline:step:action:event:stage:kind:id` bloquearia o 3º envio do mesmo lead. Para `lead.novo_envio`, a chave deve usar um balde temporal anti-clique-duplo (ex.: janela de 2 minutos ou `submissionId`), permitindo re-engajamentos reais em dias diferentes sem duplicar clique duplo.

### Achado B — Armadilha de segurança em HTTP/Headers (`GET /api/pipelines`)
- `Pipeline.config.steps` é retornado por `GET /api/pipelines` para **todos os usuários autenticados (inclusive `SELLER`)** e fica em memória no navegador.
- **Regra inegociável:** **NUNCA** guardar `Authorization: Bearer ...`, API keys ou segredos dentro de `step.actions[].detail`!
- **Desenho correto:**
  - Aproveitar o cofre server-side que já existe em `webhooks_out.go` (`OutboundWebhook`, já protegido contra SSRF/DNS rebinding/IPs internos pelo `webhookClient`).
  - Evoluir `OutboundWebhook` (ou criar `HttpDestination` admin-only) com coluna `headersEnc` cifrada com `DATA_KEY` (a API devolve apenas os nomes mascarados dos cabeçalhos, nunca os valores) + `bodyTemplate` opcional.
  - A ação na regra (`webhook.chamar`) passa a poder escolher **um destino cadastrado por ID** (em vez de URL solta) e, quando houver corpo JSON customizado com `{{variáveis}}`, **escapar valores como JSON string** (`jsonEscape`) para impedir quebra de JSON ou JSON injection quando um nome/empresa tiver aspas `"` ou quebras de linha.

### Achado C — Cadência cancelável já tem padrão nativo no próprio repositório
- Em `internal/automations/automations.go:357-366`, a fila `EmailJob` **já implementa** `stillWanted()` + status **`CANCELED`** (usado no fluxo `lead-follow-up`).
- Em `funnel_automations.go:431-455`, `processAutomationJob` ainda não tem essa checagem: um follow-up agendado para `+2d` ou `+5d` roda mesmo se o lead já foi qualificado, descartado, avançou de etapa ou a regra foi pausada.
- **Desenho correto (zero cron novo, zero tabela nova):**
  - Adicionar 2 flags opcionais em `funnelStep` (retrocompatíveis):
    - `cancelOnAdvance?: boolean` (padrão `true` em ações com atraso > 0): na hora de `processAutomationJob`, cancela (`status = 'CANCELED'`) se o passo foi pausado/removido, se o lead não está mais `ACTIVE` (qualificado/descartado), se a oportunidade já fechou (`WON`/`LOST`) ou saiu da `stageId` esperada.
    - `reevaluateConditions?: boolean` (padrão `true` quando há condições + atraso > 0): recarrega `ctx` e reexecuta `evalStepConditions(step, ctx)` antes de rodar; se não bate mais, grava `CANCELED` com motivo claro no histórico.
  - **Cuidado sutil:** em `tarefa.criar`, `delayMinutes`/`delayDays` vira o **prazo (`dueAt`)** da tarefa criada na hora (`funnel_automations.go:250`), não um atraso de fila — o comportamento deve continuar intacto.

### Achado D — Tarefa sem dono (`actionCreateTask`, `funnel_automations.go:588`)
- `workflow_tasks_scope.go:13, 35` filtra `/api/tasks` para `SELLER` por `assigneeMemberId = ?` (ou dono da entidade).
- Hoje `actionCreateTask` grava `Task` sem `assigneeMemberId` nem `assignee`, embora `ctx.OwnerID` e `ctx.OwnerName` já estejam carregados em memória (`automations_rules.go:366, 402`) e `lead_sla.go:139` já grave `assigneeMemberId`.
- **Desenho correto (zero migração de banco):** `actionCreateTask` preenche `assigneeMemberId = nullStr(ctx.OwnerID)` e `assignee = nullStr(ctx.OwnerName)` por padrão (com opção futura de fixar outro membro da equipe no detalhe da ação).

### Achado E — Variáveis no e-mail já são XSS-safe (`actionSendEmail`, `funnel_automations.go:539`)
- `internal/automations/automations.go:428-429` já aplica `text.Render(subject, j.Vars, false)` e `text.Render(body, j.Vars, true)` (com escape HTML no corpo!).
- Hoje `actionSendEmail` só preenche `nome` e `oportunidade` em `vars`.
- **Desenho correto:** montar um helper `autoTemplateVars(ctx)` que entrega `nome`, `primeiro_nome`, `empresa`, `email`, `telefone`, `origem`, `fonte`, `etapa`, `funil`, `valor`, `responsavel`, `utm_source`, `utm_campaign`, `utm_medium` e chaves planas de `customData`/`formAnswers`, aproveitando o escape HTML já existente.

### Achado F — Ações de escrita (`campo.definir`, `lead.qualificar`, `responsavel.atribuir` com rodízio)
- **`campo.definir`:** deve fazer **merge** no JSON de `customData` (nunca sobrescrever `attribution` ou `formAnswers`!) e respeitar a lista de chaves válidas.
- **`responsavel.atribuir` com modo `rodizio`:** reutilizar `assignIncomingLead` (`lead_assignment.go:164`) para distribuir por rodízio do funil dentro de uma regra condicional (ex.: VIP → Iago; resto → rodízio).
- **`lead.qualificar`:** exige cuidado com `qualifyRequires` (`value`/`owner`) e requisitos da etapa inicial — precisa chamar a mesma transação `qualifyTx` (com `Depth + 1` para respeitar `maxAutomationDepth = 3` e evitar laços) e falhar como erro permanente claro se faltar requisito obrigatório.

### Achado G — Ramificação (`SE / SENÃO`) vs. Simplicidade do modelo
- **Duas opções arquiteturais avaliadas:**
  1. **Árvore aninhada (estilo Zapier/HubSpot Workflows):** exige reescrever o modelo de `Pipeline.config.steps`, o editor, o simulador e o MCP; alta complexidade de UI e manutenção.
  2. **Regras ordenadas + `stopAfterMatch` ("Parar de avaliar regras abaixo") ou `elseActions` de 1 nível (estilo Stripe Radar + Linear):** mantém o modelo 100% plano, retrocompatível com todas as regras existentes, legível na tabela e simples para o Claude MCP editar.
- **Recomendação:** **`stopAfterMatch`** (ou no máximo `elseActions` de 1 nível, sem aninhamento). Resolve 90% dos casos ("se Enterprise → Iago e para; senão cai na regra seguinte → rodízio") com custo de complexidade próximo de zero.

### Achado H — Observabilidade ("por que não rodou") e Claude MCP
- **Log de regras ignoradas:** não gravar eternamente em `AutomationJob` (cresceria sem limite). Se implementado, usar tabela enxuta com limpeza automática (ex.: últimos 7 dias ou cap por funil) ou modo de depuração por registro.
- **MCP (`mcp_tools_crm.go`):** hoje expõe `ver_funil` e `editar_funil`, mas **não** expõe `GET /api/automations/status`, `GET /api/automations/runs` nem `POST /api/automations/dry-run`. Adicionar 2 tools (`simular_automacao` e `ver_execucoes_automacao`) fecha o ciclo para o time operar automações pelo Claude com verificação real.

---

## 3. Mapa de priorização recomendado (ondas independentes)

| Onda | Escopo | Risco | Impacto | Dependência |
|---|---|---|---|---|
| **Onda 0 (Agora)** | **Commit + Deploy do pacote 10–11/12 + ajustes EasyPanel (`META_TEST_EVENT_CODE`)** | Baixo (já testado: `go test`, `382/382`) | Altíssimo (fecha entrega e destrava produção) | Decisões do 1º boot (`site-kalidash`) |
| **Onda 1 (Pré-produção ou imediata — "Correções de confiança")** | 1) `lead_dedup.go`: entregar material no 2º envio + gatilho `lead.novo_envio` · 2) `actionCreateTask`: preencher `assigneeMemberId`/`assignee` com dono do registro · 3) `actionSendEmail`: passar todas as variáveis de `ctx` · 4) `AutomationJob`: `CANCELED` quando registro avança ou condição deixa de valer na execução | Baixo (reaproveita padrões já existentes no repo; zero mudança destrutiva de schema) | Altíssimo — elimina bugs silenciosos de operação real | Nenhuma |
| **Onda 2 ("Poder de automação sem virar n8n")** | 1) `OutboundWebhook` com `headersEnc` cifrado com `DATA_KEY` + `bodyTemplate` com escape JSON + seleção na regra (destrava WhatsApp/Slack/n8n com segurança) · 2) `campo.definir` (merge seguro em `customData`) + `responsavel.atribuir` com `rodizio` · 3) `stopAfterMatch` entre regras | Médio (envolve criptografia `DATA_KEY` e UI de destino HTTP) | Muito alto (destrava WhatsApp e roteamento comercial) | Onda 1 + `DATA_KEY` confirmada em produção (já está ligada) |
| **Onda 3 ("Escala e IA")** | 1) Tools MCP (`simular_automacao`, `ver_execucoes_automacao`) · 2) Gatilhos `tarefa.concluida` / `tarefa.atrasada` · 3) Execução em lote sob demanda com prévia · 4) Log leve de avaliações puladas (TTL 7 dias) | Médio | Alto para operação madura | Onda 1 |

---

## 4. Perguntas de produto que precisam da sua resposta antes da Onda 1/2

1. **Ordem:** você prefere **subir a Onda 0 agora** (fechar a entrega e a NF de R$ 1.600) ou **incluir a Onda 1** antes do deploy (especialmente o fix de `lead_dedup.go` antes de ligar `site-kalidash`)?
2. **WhatsApp / HTTP externo:** qual ferramenta a Kalidash pretende chamar primeiro (Evolution/Z-API, ManyChat, n8n, Slack, ou ainda sem destino definido)? Isso define o formato padrão do `bodyTemplate` na Onda 2.
3. **Cadência cancelável:** quando um lead tem um e-mail agendado para `+2d` e é qualificado ou descartado antes disso, o padrão deve ser **cancelar automaticamente** (com opção de desmarcar na regra)?

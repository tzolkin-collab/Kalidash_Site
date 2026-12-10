# Pacote de entrega — Carol & Roteiro do Gustavo (09/12/2026)

> Documento pronto para uso imediato no fechamento do projeto **Kalidash — Site + CRM**.
> Referências: [`fechamento-site-2026-12-09.md`](./fechamento-site-2026-12-09.md), [`../checklist-carol.md`](../checklist-carol.md), [`../admin-checklist.md`](../admin-checklist.md) e [`../../runbooks/ligar-em-producao.md`](../../runbooks/ligar-em-producao.md).

---

## 1. Mensagem pronta para a Carol (copiar e enviar)

> Oi, Carol! Tudo bem?
>
> O site institucional e o painel interno (CRM, Blog, Materiais, Formulários, Newsletter, Automações, Analytics e Tráfego) já estão no ar e prontos para o time usar no dia a dia. Nesta reta final também fechamos a distribuição automática de leads entre vendedores por funil, o aviso de prazo para primeiro contato, o filtro por responsável nas telas de Leads e Tarefas e o agrupamento automático quando a mesma pessoa envia outro formulário no mesmo projeto (para não duplicar lead).
>
> Sobre o teste da newsletter do blog: já conferimos aqui e está gravando. As inscrições do blog não caem mais na lista de Leads — elas entram direto em **Newsletter → Inscritos**, no painel, e os três testes feitos ontem estão todos lá (o último às 19h02, pela isca do artigo de ROI). Também corrigimos um detalhe que fazia o navegador preencher sozinho um campo escondido do formulário e descartar a inscrição em silêncio, e a tela de Inscritos ganhou um botão de atualizar. Não precisa refazer nada: se quiser, é só abrir **Newsletter → Inscritos** e ver.
>
> Para deixarmos os últimos detalhes afinados sem travar o uso, reuni numa lista curta só as 6 definições e materiais que dependem de você:
>
> 1. **Prazo de primeiro contato (SLA):** deixamos 60 minutos como padrão por funil (vocês já conseguem ajustar esse tempo direto no painel). Esse prazo inicial faz sentido para o comercial?
> 2. **Integração quando uma venda é fechada (Ganho):** a estrutura para avisar outro sistema automaticamente já está pronta — qual sistema vocês querem conectar para receber esse aviso?
> 3. **Foto definitiva da Spectra:** quando tiver a imagem aprovada, me manda que já substituo na página.
> 4. **Cena de origem em "Sobre nós":** falta só aquele trecho curto contando a origem da Kalidash.
> 5. **Kit Adobe e vídeos de AI Culture:** assim que liberar os pesos Light e Semibold no kit Adobe e tiver os vídeos de depoimento aprovados/hospedados, a gente ativa na página (por enquanto a seção de vídeos fica escondida para não aparecer vazia).
> 6. **NPS 97 em AI Culture:** esse número saiu na troca recente de indicadores; se quiser que volte, só me confirmar a fonte/pesquisa para mantermos tudo redondinho.
>
> Todo o restante já está publicado e rodando. Qualquer dúvida ou ajuste nesses pontos, só me mandar por aqui!

---

## 2. Roteiro de 20 minutos para o Gustavo (ordem de execução)

> **Atualizado em 10/12/2026 — conferência de produção, somente leitura.** Dois fatos mudaram a ordem dos passos:
>
> - **A API Go já aparece publicada em `703b874`.** No EasyPanel o serviço é `systembots/apika` (repo `Kalidash_Site`, path `/apps/api`) e o commit registrado nele é `703b874`. Como `autoDeploy` está **desligado**, esse campo só muda quando alguém dispara um build — ou seja, o redeploy foi feito depois do push das 15:32 de 09/12, e o log do honeypot (`public_leads.go`) e o `parseDT` tolerante (`subscribers.go` / `crm_newsletter.go`) já estão no ar. Falta só a confirmação visual da **data** na aba *Deployments* (10 s, no passo 3). Por isso o antigo passo 1 saiu da frente.
> - **O CSP continua pendente.** `GET https://www.kalidash.com/preview/blog` devolve `Content-Security-Policy: frame-ancestors 'self' https://kalidash-site-admin.vercel.app` — sem `admin.kalidash.com`. É o único item da lista que ainda **quebra uma função** (a pré-visualização embutida do Blog no domínio oficial do admin), e por isso virou o passo 1.
>
> **Corte fechado:** WP3a (rodar suíte em MySQL/MariaDB local) foi rebaixado para dívida técnica pós-entrega (a API já opera em MySQL real em produção diariamente). Os ajustes de código desta rodada — envio de `assigneeMemberId` ao criar/editar tarefas (mantendo `assignee` junto para compatibilidade com tarefas antigas) e o hardening da newsletter/honeypot — **já foram enviados ao GitHub em `703b874` (09/12 às 15:32)** e publicados nos três serviços. **Nada foi alterado à mão em produção.**

### Passo 1 — Vercel, projeto `kalidash-site` (~2 min) — **o único que ainda quebra uma função**
- Abrir **Project Settings → Environment Variables** de `kalidash-site`.
- Atualizar `NEXT_PUBLIC_ADMIN_ORIGINS` para incluir o domínio oficial do admin:
  ```text
  https://admin.kalidash.com,https://kalidash-site-admin.vercel.app
  ```
- Disparar redeploy (sem isso, o cabeçalho `Content-Security-Policy: frame-ancestors` bloqueia a pré-visualização `/preview/*` quando o admin é aberto em `https://admin.kalidash.com`). Por ser `NEXT_PUBLIC_*`, **salvar a variável não basta — precisa rebuild**; não use "redeploy com o cache do build anterior".
- **Não há código a mexer:** a auditoria de `apps/site` em 10/12 confirmou que `src/lib/adminOrigins.ts` já separa a lista por vírgula e que o valor chega tanto ao `frame-ancestors` (`next.config.ts`) quanto à checagem de `event.origin` do `postMessage` (`src/app/preview/usePreviewData.ts`). O que falta é só a env.
- Conferência de aceite, depois do redeploy: `GET https://www.kalidash.com/preview/blog` tem de devolver `frame-ancestors` com os **dois** domínios.

### Passo 2 — Emitir a nota fiscal (~3 min, prioridade financeira)
- **Prazo duro:** **22/12/2026** (`tarefas:849d2ff2-3b09-4c6d-a8a8-d654718d8edb`).
- Emitir a NF de **R$ 1.600,00** e lançar no sistema da Kalidash (pagamento previsto para **25/12/2026**).

### Passo 3 — EasyPanel, serviço `systembots/apika`: confirmar o deploy e conferir as envs (~5 min)
1. **Confirmar a data do deploy (10 s):** abrir o serviço → aba *Deployments* e verificar que o último build de `703b874` é **posterior a 09/12 15:32**. Se for anterior (cenário improvável, porque `autoDeploy` está desligado), disparar o **redeploy** — e aí ele volta a ser o primeiro item da fila.
2. **As envs já foram conferidas no painel em 10/12** — restam quatro ajustes, nesta ordem:
   1. ⚠️ **Apagar `META_TEST_EVENT_CODE`:** com ela preenchida, toda conversão enviada à Meta vai marcada como **evento de teste** (`apps/api/tracking.go:403`) e não conta para otimização nem atribuição de campanha.
   2. **Acrescentar `EMAIL_AUTOMATIONS=1`** (hoje ausente: a fila de e-mail não sobe).
   3. **Acrescentar `HUBSPOT_TOKEN`** (ausente: o worker do HubSpot não iniciou).
   4. **Trocar `SUPER_ADMIN_EMAIL` por `AUTH_ROOT_ADMIN`** — a API só lê o segundo nome. Na mesma visita, olhar `RESEND_API_KEY`/`RESEND_FROM_EMAIL` e `META_GRAPH_VERSION`, que ficaram abaixo da linha 36 do editor.
   1. **Flags de módulos:** `WORKFLOW_API=1`, `EMAIL_AUTOMATIONS=1` e ausência de `FUNNEL_AUTOMATIONS=0`.
   2. **Criptografia:** `DATA_KEY` definida (64 hex) e guardada em dois cofres independentes.
   3. **Admin raiz:** `AUTH_ROOT_ADMIN` preenchido.
   4. **E-mail (Resend):** `RESEND_API_KEY`, `RESEND_FROM_EMAIL` e domínio da Kalidash verificado no Resend.
   5. **Analytics / Mídia / Integrações:** trocar `META_ADS_GRAPH_VERSION` → `META_GRAPH_VERSION` (se ainda estiver com o nome antigo) e conferir `GA4_PROPERTY_ID` + `GA4_SERVICE_ACCOUNT`, `CLARITY_API_TOKEN`, `HUBSPOT_TOKEN` e `REVALIDATE_SECRET`.

### Passo 4 — Admin em produção (`https://admin.kalidash.com`, ~3 min)
1. Em **Configurações → Permissões/Acessos**, conceder **Ver Analytics (`analytics:read`)** para quem não é Admin nem Gerente e precisa continuar vendo a tela (quem via por `leads:read` deixou de ver).
2. Smoke test rápido, depois do redeploy do passo 1:
   - Abrir a pré-visualização de um artigo/material no editor do Blog (confirma que o `NEXT_PUBLIC_ADMIN_ORIGINS` liberou o iframe).
   - Conferir **Oportunidades → Configurações das pipelines** (bloco *Distribuição e prazo de atendimento*) e o filtro por responsável em **Leads** e **Tarefas**.

### Passo 5 — Enviar a mensagem para a Carol (~2 min)
- Copiar o texto da seção 1 acima e enviar à Carol para fechar a entrega e registrar as 6 pendências do lado dela.
- O parágrafo da newsletter já vai como **fato conferido** (3 inscritos no CRM, o último em 09/12 às 19:02, origem `blog-newsletter-material-como-calcular-roi-de-ia`): não pede novo teste.

### Passo 6 — Em paralelo (risco regulatório, não deixar para o fim)
- Encaminhar o aviso de privacidade (`apps/site/src/app/components/PrivacyNotice.tsx`) e o texto de `/privacidade` para **revisão jurídica (LGPD)**.

### Higiene opcional (não entra nos 20 min)
- O branch local `backup/arvore-2026-12-01` já cumpriu o papel e pode ser apagado (`git branch -D backup/arvore-2026-12-01`).

---

## 3. Backlog declarado fora desta entrega (referência para o aceite)

Os itens abaixo estão formalmente fora do escopo desta entrega e não seguram o fechamento nem o faturamento:
- **WP3a** (suíte de integração em MySQL 8 / MariaDB real local ou CI — dívida técnica para evoluções futuras).
- **Caixa de Entrada / Gmail API** em `/emails` (envio segue via Resend; aba E-mails na ficha segue como registro manual).
- **Automações avulsas (manuais) no servidor** e condições por campo (`campo.mudou`, `OnlyIfEmpty`).
- **D42 (`If-Match` / `expectedUpdatedAt` no `PUT` de funil)**.
- **Adaptação mobile `390px` do admin** (transbordo horizontal pré-existente).
- **Escopos reservados ("Em breve"):** `analytics:write` e `ads:read`.
- **Home como Server Component (D24)** e **§5 da auditoria de 30/11** (`docs/po/relatorios/auditoria-tagueamento.md`).
- **Decisões opcionais mantidas como padrão atual:** `/diagnostico` sem dedup por projeto conectado, `/advisory` sem redirect 301 de `/consultoria-governanca-ia` e tipografia atual do blog (`Fraunces` + `Source Sans 3`).

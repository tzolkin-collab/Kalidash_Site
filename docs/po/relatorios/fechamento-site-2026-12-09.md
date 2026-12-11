# Relatório de fechamento — Site e Conteúdo (09/12/2026)

> Base verificada: `origin/main` (`703b874`, push de 09/12 às 15:32 — site e admin já publicados pela Vercel) + as correções desta rodada (`apps/site`, envio de `assigneeMemberId` nas tarefas do admin e hardening da newsletter/honeypot).
> Produção consultada **somente por leitura** (zero gravação no banco real, zero alteração de variáveis).
> Artefatos operacionais prontos para uso (mensagem fechada para a Carol + roteiro de 20 minutos para o Gustavo): [`pacote-entrega-carol-2026-12-09.md`](./pacote-entrega-carol-2026-12-09.md).

> **Reconferido em 10/12/2026 (três leituras de produção, zero gravação) — ver §1.5:** a **API Go já aparece publicada em `703b874`** (serviço `systembots/apika` no EasyPanel, com `autoDeploy` desligado), a **newsletter está gravando** (3 inscritos no CRM, o último em 09/12 às 19:02) e o **CSP de `/preview/*` segue sem `admin.kalidash.com`**. Em consequência, a ordem das ações do dono na §2 mudou: o CSP na Vercel é o **passo 1** e o redeploy da API saiu da frente da fila.

> **Atualização de 10/12/2026, ~20h15 (leitura de produção, zero gravação):** o **passo 1 caiu — o CSP de `/preview/*` já está corrigido**. `curl -sI https://www.kalidash.com/preview/blog` devolve `Content-Security-Policy: frame-ancestors 'self' https://admin.kalidash.com https://kalidash-site-admin.vercel.app` (com `X-Robots-Tag: noindex, nofollow` mantido), e `https://www.kalidash.com/` e `https://admin.kalidash.com/` responderam `200`. Do item 1 da §2 resta só o smoke test: abrir a pré-visualização embutida de um artigo **a partir de `admin.kalidash.com`** (item 4 da fila). A fila do dono passa a começar no item 2 (NF) / item 3 (envs do EasyPanel, com `META_TEST_EVENT_CODE` como o de maior impacto comercial).

---

## 1. O que entrou e foi verificado

### 1.1 Correções técnicas em `apps/site`
- **`apps/site/src/app/diagnostico/DiagnosticoClient.tsx`:** removido `useEffect` com `setState` (e o `eslint-disable-next-line react-hooks/set-state-in-effect`) na leitura de `?interesse=`, substituído por `useSyncExternalStore` + `interestDismissed` (SSR-safe, mantém `revalidate = 60` e o botão de fechar o chip de assunto).
- **`apps/site/src/app/solucoes/AdvisoryMotion.tsx`:** corrigido erro real de ESLint (`react-hooks/refs: Cannot access refs during render` na linha 236, `useStage(live, apply.current)`), substituindo `useRef` por `useCallback(..., [n])`.
- **Validação local de `apps/site`:**
  - `npx tsc --noEmit`: **0 erros**
  - `npm run lint` (`eslint`): **0 erros** (5 warnings pré-existentes)
  - `node --test test-unit/*.test.*`: **28/28 passando**
  - `npm run build` (`next build` 16.3.6 Turbopack): **exit 0 (29/29 rotas geradas)**

### 1.2 Auditoria técnica e documentação atualizada
- **BC-5 (`--font-inter` / `--font-source-sans` em `/blog/<slug>`):** confirmado já resolvido em `apps/site/src/app/layout.tsx`, que injeta `Archivo`, `Inter`, `Source Sans 3` e `Google Sans Flex` no `<html>` em todas as rotas.
- **Clarity em produção:** confirmado ativo via ID padrão `zk8398z5in` em `apps/site/next.config.ts` (sobrescrevível por `NEXT_PUBLIC_CLARITY_PROJECT_ID`).
- **Worktrees antigos de `apps/site`:** avaliados `redesenho-home-aca066` (`89df2bf`, prints de protótipos recusados em 05/11) e `system-audit-refactor-270013` (3 arquivos já presentes em `origin/main`, commit `ab85aff`). Ambos podem ser descartados sem perda.
- **Documentação atualizada:** `docs/po/checklist-carol.md`, `docs/ambientes/pre-producao.md` e `docs/tracking.md` (incluindo correção da linha solta na tabela §4 de `tracking.md`).

### 1.3 Smoke test local do site (`next start` contra mock HTTP da API local)
> Nota: sem MySQL/MariaDB instalado na máquina (WP3a rebaixado para dívida técnica pós-entrega, pois a API já opera diariamente em MySQL real em produção), o smoke test do site foi executado contra o build real do Next.js (`next start`) apontando `API_URL` para um mock HTTP local da API no mesmo processo, sem tocar em produção.

| Cenário | Resultado | Evidência |
|---|---|---|
| SSR `/diagnostico?interesse=spectra` | ✅ Passou | `200 OK`, formulário com `data-track-form="diagnostico"` renderizado |
| Diagnóstico `POST /api/leads` com primeiro toque | ✅ Passou | Proxy encaminhou `first_utm_source`, `first_utm_campaign`, `X-Forwarded-For` e `X-Client-User-Agent` e devolveu `200` com `leadId` + `eventId` |
| Reenvio D29 (`deduped: true`, `returning: true`) | ✅ Passou | Proxy `/api/leads` preservou `ok`, `leadId`, `eventId`, `deduped: true` e `returning: true` intactos no `200` (na API Go real, D29 consolida via `/api/connect/leads` / `connect.js`, já coberto pelos testes do Claude em `3bc2905`/`f155651`) |
| Banner de material + `POST /api/materiais/unlock` | ✅ Passou | Inscrição retornou token `access` (48 hex); `/api/materiais/unlock` retornou corpo com `<script>` removido por `sanitizeArticleHtml` |
| Rastreamento de sessão `POST /api/track` | ✅ Passou | `204 No Content` encaminhado para `/api/public/track` |

### 1.4 Checagem somente leitura de saúde em produção (`https://www.kalidash.com`)
- **Rotas principais (`200 OK`):** `/`, `/sobre-nos`, `/solucoes`, `/advisory`, `/consultoria-governanca-ia`, `/treinamento-corporativo-ia`, `/execucao`, `/kognis`, `/spectra`, `/diagnostico`, `/blog`, `/blog/categoria/cases`, `/materiais`, `/privacidade`, `/robots.txt`, `/sitemap.xml`, `/preview/blog`, além de artigo publicado real no sitemap (`/blog/por-que-projetos-de-ia-falham`, 6 artigos publicados no sitemap, `308` de apex → `www` → `200 OK`).
- **Redirects:** `/spectra-ai` → `307 /spectra`; `/cases` → `307 /blog/categoria/cases`.
- **SEO e proteção de preview:**
  - `https://kalidash-site-one.vercel.app/` devolve `X-Robots-Tag: noindex, nofollow` ✅.
  - `/robots.txt` bloqueia `/preview/` e `/api/` e referencia `sitemap.xml` ✅.
  - `/preview/blog` devolve `X-Robots-Tag: noindex, nofollow` e `Cache-Control: no-store` ✅.
- **Tags e metadados em `/`:** GA4 (`G-SJM3L0HWF8`), Meta Pixel (`558479995728267`), Clarity (`zk8398z5in`), Google Search Console (`google-site-verification`), OpenGraph e Twitter cards presentes ✅. GTM vazio (opcional).
- **Achado operacional de produção (ação rápida do Gustavo na Vercel):**
  - `GET /preview/blog` retorna `Content-Security-Policy: frame-ancestors 'self' https://kalidash-site-admin.vercel.app` — **não inclui `https://admin.kalidash.com`**.
  - **Impacto:** abrir a pré-visualização embutida de Blog/Artigo/Material a partir de `https://admin.kalidash.com` será bloqueado pelo CSP do navegador.
  - **Correção:** na Vercel (`kalidash-site`), atualizar `NEXT_PUBLIC_ADMIN_ORIGINS` para `https://admin.kalidash.com,https://kalidash-site-admin.vercel.app` e fazer redeploy.

### 1.5 Reconferência de produção de 10/12/2026 (somente leitura)

> Três leituras feitas na véspera do envio para a Carol, para não mandar o Gustavo refazer trabalho já feito nem anunciar como pronto algo que ainda está quebrado.

| O que foi conferido | Como | Resultado |
|---|---|---|
| Deploy da API Go | EasyPanel (`systembots/apika`, repo `Kalidash_Site`, path `/apps/api`): commit registrado + aba *Implantações* lida no navegador em 10/12 | ✅ **Publicada em `703b874`, com data confirmada: 09/12/2026 às 18:42** (build de 4 min). O log do honeypot e o `parseDT` tolerante estão no ar desde então. A inferência de 10/12 (commit registrado com `autoDeploy` desligado) foi confirmada pela leitura direta do painel; o MCP não servia para isso (`inspectAppService`, `getServiceError` e `queryServiceLogs` devolviam `400`). |
| CSP de `/preview/*` | `GET https://www.kalidash.com/preview/blog` | ⚠️ **Segue pendente:** `Content-Security-Policy: frame-ancestors 'self' https://kalidash-site-admin.vercel.app`, sem `admin.kalidash.com`. Promovido a passo 1 da §2. **A auditoria de código do mesmo dia descartou qualquer correção em `apps/site`:** `src/lib/adminOrigins.ts` já separa a lista por vírgula e o valor é aplicado no `frame-ancestors` (`next.config.ts`) e na checagem de `event.origin` do `postMessage` (`src/app/preview/usePreviewData.ts`). É só a env — e, sendo `NEXT_PUBLIC_*`, exige **rebuild**, não um redeploy de cache. |
| Galeria da Home | `ExperienceSyncGallery.tsx` + arquivos em `apps/site/public/home` | O alerta de 09/12 no checklist da Carol ("Imersão de Claude e Química Anastácio apontam para o mesmo arquivo") estava **obsoleto e foi removido**: são `/home/g03-imersao-claude.jpg` (48.794 B) e `/home/g04-quimica.jpg` (82.332 B), arquivos e fotos distintos. |
| Newsletter gravando em Inscritos | Leitura do CRM de produção (inscritos e suas inscrições) | ✅ **3 inscritos**, o último em **09/12 às 19:02**, origem `blog-newsletter-material-como-calcular-roi-de-ia`, com atribuição de primeiro toque preservada. O item que seria "pedir à Carol para refazer o teste" virou fato conferido na mensagem. |
| Site em produção | `GET https://www.kalidash.com/` | ✅ `200 OK`. |

---

## 2. Decisões e ações abertas para o Gustavo (dono)

> Roteiro pronto na ordem de execução em [`pacote-entrega-carol-2026-12-09.md`](./pacote-entrega-carol-2026-12-09.md).

> Ordem canônica, revisada em 10/12 depois das leituras da §1.5. É a mesma numeração usada no pacote de entrega, no runbook e no cofre.

1. **`NEXT_PUBLIC_ADMIN_ORIGINS` na Vercel (`kalidash-site`) — único item que ainda quebra uma função:** incluir `https://admin.kalidash.com` junto de `https://kalidash-site-admin.vercel.app` e fazer redeploy para liberar o iframe de `/preview/*` no domínio oficial do admin. Reconferido em 10/12: o cabeçalho de produção segue só com o domínio `.vercel.app`.
2. **Emitir a NF de R$ 1.600 e lançar no sistema da Kalidash:** prazo duro **22/12/2026** (recebimento previsto 25/12/2026).
3. **EasyPanel (`systembots/apika`) — o deploy está confirmado; restam quatro ajustes pontuais.** Deploy de `703b874` em **09/12 às 18:42** e envs conferidas no painel em 10/12: `WORKFLOW_API`, `CRM_API`, `AUTH_API`, `DATA_KEY`, `REVALIDATE_SECRET`, `CLARITY_API_TOKEN`, GA4 Data API e Meta (Ads + CAPI) **presentes e ligadas**; automações de funil, webhooks e SLA subiram no boot. O que fazer:
   1. ⚠️ **Remover `META_TEST_EVENT_CODE`** — com ela preenchida, `apps/api/tracking.go:403` injeta `test_event_code` em toda conversão enviada à Meta, e os eventos entram como **teste** no Gerenciador: não contam para otimização nem para atribuição. É o item de maior impacto comercial desta lista.
   2. **`EMAIL_AUTOMATIONS=1`** — hoje ausente; sem ela a fila de e-mail não sobe.
   3. **`HUBSPOT_TOKEN`** — ausente; o worker do HubSpot não iniciou.
   4. **`AUTH_ROOT_ADMIN`** — existe uma `SUPER_ADMIN_EMAIL` definida, nome que a API **não lê** (`auth_store.go:383` espera `AUTH_ROOT_ADMIN` ou `AUTH_BOOTSTRAP_ADMIN`). Conferir junto, abaixo da linha 36 do editor, `RESEND_API_KEY`/`RESEND_FROM_EMAIL` e `META_GRAPH_VERSION`.
4. **Acessos no Admin (`analytics:read`) + smoke test:** conceder **Ver Analytics** a quem não é Admin nem Gerente e precisa continuar vendo a tela; depois do redeploy do item 1, abrir a pré-visualização de um artigo no editor do Blog.
5. **Enviar a mensagem única para a Carol:** texto fechado na §1 do pacote de entrega, já com a newsletter como fato conferido (não pede novo teste).
6. **Revisão jurídica do aviso de privacidade e da política (`/privacidade` + `PrivacyNotice.tsx`) — em paralelo:** única pendência com **risco regulatório (LGPD)**; encaminhar em paralelo sem deixar para o fim da fila.
7. **Higiene opcional:** o branch local `backup/arvore-2026-12-01` já cumpriu o papel e pode ser apagado.
8. **Decisões opcionais de produto/SEO (mantidas como padrão atual até aprovação expressa):**
   - **Deduplicação D29 no `/diagnostico`:** hoje D29 consolida leads ativos apenas em projetos conectados (`/api/connect/leads` / `connect.js`), pois `POST /api/public/leads` não tem `ConnectedProject`. Decidir se `/diagnostico` vira projeto conectado ou segue como está.
   - **`/consultoria-governanca-ia` × `/advisory`:** manter `/advisory` como está ou migrar `/consultoria-governanca-ia` para `KitPage` com redirect 301 de `/advisory`.
   - **Tipografia do Blog (`/blog` e `/blog/[slug]`):** manter `Fraunces` + `Source Sans 3` ou alinhar com `Kepler`/`Acumin` quando o kit Adobe estiver completo.
   - **Alinhamentos com a Carol:** confirmar ciência do hero original da Home e da foto de A Cúpula na Advisory; decidir ajustes em "Onde ensinamos" (Sobre nós), painel lateral do Diagnóstico e capas definitivas no CMS.

---

## 3. Pendências aguardando a Carol (6 itens na mensagem única)

1. **SLA de primeiro contato (D31):** confirmar se o padrão de **60 min corridos** por funil atende à operação (já configurável por funil no admin).
2. **Webhook de saída no Ganho (D32):** informar qual sistema receptor deve receber a notificação quando uma oportunidade é ganha.
3. **Foto definitiva da Spectra:** enviar imagem aprovada para substituir a atual.
4. **Sobre nós — cena de origem:** enviar o texto curto da história de origem da empresa.
5. **Kit Adobe e vídeos de AI Culture:** liberar os pesos `Light` e `Semibold` no kit Adobe e enviar vídeos de depoimento aprovados/hospedados (seção desligada até lá).
6. **NPS 97 em AI Culture:** enviar fonte comprovada caso queira recolocar o número na página.

---

## 4. Backlog declarado fora desta entrega (não trava aceite nem faturamento)

- **WP3a (suíte de integração em MySQL 8 / MariaDB real local ou CI):** rebaixado de bloqueio para **dívida técnica pós-entrega** — a API já opera em MySQL real em produção todos os dias; o valor do WP3a hoje é rede de segurança para mudanças futuras e CI.
- **Caixa de Entrada / Gmail API** em `/emails` (envio segue via Resend; na ficha da oportunidade a aba E-mails segue como registro manual).
- **Automações avulsas (manuais) no servidor** e condições de campo (`campo.mudou`, `OnlyIfEmpty`) — os passos de ciclo de vida do funil já rodam no servidor.
- **D42 (`If-Match` / `expectedUpdatedAt` no `PUT` de funil):** aberto desde 25/10; 409 de edição concorrente ainda não é exercitado pela tela.
- **Adaptação mobile `390px` do admin:** transbordo horizontal pré-existente em telas do painel.
- **Webhook de saída específico do Ganho (D32):** infra de webhooks de saída já existe; aguarda apenas a Carol informar o sistema receptor.
- **Escopos reservados ("Em breve"):** `analytics:write` e `ads:read` em `apps/api/auth_scopes.go`.
- **Home como Server Component (D24):** só reavaliar após medição em URL real via PageSpeed.
- **Itens de refatoração interna listados na §5 da auditoria de 30/11** (`docs/po/relatorios/auditoria-tagueamento.md`).

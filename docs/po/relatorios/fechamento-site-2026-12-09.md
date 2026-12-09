# Relatório de fechamento — Site e Conteúdo (09/12/2026)

> Base verificada: `origin/main` (`703b874`, push de 09/12 às 15:32 — site e admin já publicados pela Vercel) + as correções desta rodada (`apps/site`, envio de `assigneeMemberId` nas tarefas do admin e hardening da newsletter/honeypot).
> Produção consultada **somente por leitura** (zero gravação no banco real, zero alteração de variáveis).
> Artefatos operacionais prontos para uso (mensagem fechada para a Carol + roteiro de 20 minutos para o Gustavo): [`pacote-entrega-carol-2026-12-09.md`](./pacote-entrega-carol-2026-12-09.md).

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

---

## 2. Decisões e ações abertas para o Gustavo (dono)

> Roteiro pronto na ordem de execução em [`pacote-entrega-carol-2026-12-09.md`](./pacote-entrega-carol-2026-12-09.md).

1. **Publicar o que já está no GitHub — o push entrou:** `origin/main` está em `703b874` (09/12 às 15:32, árvore limpa, zero commits à frente) e a Vercel publicou **site e admin** automaticamente. A **API Go no EasyPanel não tem deploy automático**: disparar o redeploy é o que falta para o log do honeypot e o `parseDT` da newsletter chegarem em produção (item 4). O branch `backup/arvore-2026-12-01` já cumpriu o papel e pode ser apagado.
2. **Emitir a NF de R$ 1.600 e lançar no sistema da Kalidash:** prazo duro **22/12/2026** (recebimento previsto 25/12/2026).
3. **`NEXT_PUBLIC_ADMIN_ORIGINS` na Vercel (`kalidash-site`):** incluir `https://admin.kalidash.com` junto de `https://kalidash-site-admin.vercel.app` e fazer redeploy para liberar o iframe de `/preview/*` no domínio oficial do admin.
4. **Redeploy da API Go no EasyPanel + conferência de envs:** disparar o redeploy (sem ele o hardening da newsletter não sobe) e conferir `WORKFLOW_API=1`, `EMAIL_AUTOMATIONS=1` (sem `FUNNEL_AUTOMATIONS=0`), `DATA_KEY`, `AUTH_ROOT_ADMIN`, `RESEND_API_KEY` + domínio verificado + `RESEND_FROM_EMAIL`, `GA4_PROPERTY_ID` + `GA4_SERVICE_ACCOUNT`, `CLARITY_API_TOKEN`, troca `META_ADS_GRAPH_VERSION` → `META_GRAPH_VERSION` + tokens Meta, `HUBSPOT_TOKEN` e `REVALIDATE_SECRET`.
5. **Acessos no Admin (`analytics:read`):** conceder **Ver Analytics** a quem não é Admin nem Gerente e precisa continuar vendo a tela.
6. **Revisão jurídica do aviso de privacidade e da política (`/privacidade` + `PrivacyNotice.tsx`) — em paralelo:** única pendência com **risco regulatório (LGPD)**; encaminhar em paralelo sem deixar para o fim da fila.
7. **Decisões opcionais de produto/SEO (mantidas como padrão atual até aprovação expressa):**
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

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Kalidash — site + admin/CRM

Site institucional da Kalidash (`www.kalidash.com`) e o admin PWA de uso interno (`admin.kalidash.com`: CRM, funis,
blog com CMS próprio, integrador de LPs via `connect.js`), sobre uma API em Go com MySQL. Não é SaaS nem
multi-tenant. Monorepo pnpm 9.15.9 + Turborepo, Node >= 20, Go 1.24.

| App | Pasta | Pacote | Stack |
|---|---|---|---|
| Admin | `apps/admin` | `@kalidash/admin` | Vite + React 18 + TS, PWA |
| API | `apps/api` | `@kalidash/api` | Go 1.24 (módulo `kalidash-logs`), MySQL |
| Site | `apps/site` | `@kalidash/site` | Next 16 + React 19 (tem `AGENTS.md` próprio do Next: leia antes de mexer) |
| Studio | `apps/studio` | `@kalidash/studio` | Prisma Studio, só para olhar o banco |

## Comandos

Rode da raiz do repositório, salvo indicação.

| Para quê | Comando | Observação |
|---|---|---|
| Instalar | `pnpm install` | a Vercel usa `pnpm@9.15.9 install --frozen-lockfile` |
| Rodar tudo | `pnpm dev` | turbo, todos os apps |
| Admin local | `pnpm --filter @kalidash/admin dev` | porta 5173 (`.claude/launch.json`) |
| API local | `pnpm --filter @kalidash/api dev` (= `go run .` em `apps/api`) | porta 8080; precisa de `DSN`. Localmente `AUTH_DEV_LOGIN=1` |
| Site local | `pnpm --filter @kalidash/site dev` | porta 3000 |
| Studio | `pnpm --filter @kalidash/studio studio` | precisa de `DSN_PRISMA` |
| Testes admin | `pnpm --filter @kalidash/admin test` | `node --test` em `apps/admin/tests` |
| Testes site | `pnpm --filter @kalidash/site test` | unidade em `apps/site/test-unit`; `test:smoke` roda o Playwright |
| Testes API | `cd apps/api && go test ./...` | os de integração só rodam com `TEST_DSN` (ver abaixo) |
| Integração API | `cd apps/api && go run ./scripts/testdb -port 3391` e, em outro terminal, `TEST_DSN='root:@tcp(127.0.0.1:3391)/kalidash_test?foreign_key_checks=0' go test -count=1 ./...` | banco descartável em memória, sem Docker; `foreign_key_checks=0` é obrigatório |
| Build | `pnpm build` (turbo) ou `pnpm --filter <pacote> build` | admin: `tsc -b && vite build`; site: `next build` |
| Build API | `cd apps/api && go build ./... && go vet ./...` | o EasyPanel constrói com nixpacks a partir de `/apps/api` (o `Dockerfile` existe mas não é o que produção usa) |
| Lint e tipos | `pnpm lint` | admin: `oxlint` (tipos no `tsc -b` do build); site: `eslint` |

## Deploy

| Parte | Onde roda | Como sobe | Como conferir que subiu |
|---|---|---|---|
| Site | Vercel, projeto `kalidash-site`, raiz `apps/site` | automático no push em `main` (projeto ligado ao repositório `Kalidash_Site`) | `https://www.kalidash.com` responde 200 e `kalidash.com` faz 308 para `www`; o deploy aparece READY com o hash do commit |
| Admin | Vercel, projeto `kalidash-site-admin`, raiz `apps/admin` | automático no push em `main` | `https://admin.kalidash.com` responde 200; deploy READY com o hash do commit |
| API | EasyPanel, serviço `systembots/apika`, build com nixpacks (repo `tzolkin-collab/Kalidash_Site`, ramo `main`, caminho `/apps/api`) | **sem deploy automático** (`autoDeploy: false`): o push não publica nada. o deploy é disparado à mão: pelo botão Implantar no EasyPanel ou, com o OK do Gustavo para aquele commit, pelo MCP do EasyPanel (`deployAppService` com `systembots`/`apika`) | no EasyPanel, *Implantações* mostra o commit novo e o log de boot não tem `❌`; de fora, `GET https://admin.kalidash.com/auth/me` responde 401 com `{"dev":false,"google":true}`. A rota `GET /api/healthz` (`{"ok":true}`, sem login) está só no código local ainda sem commit: depois de publicada, passa a ser a conferência |

A API não tem DNS próprio (`api.kalidash.com` ainda não resolve). Ela é alcançada pelo rewrite do
`apps/admin/vercel.json`, que repassa `/api/*`, `/auth/*`, `/.well-known/*`, `/oauth/*` e `/connect.js`. Rota nova da
API fora desses prefixos precisa de regra nova nesse arquivo.

Voltar atrás: site e admin pela Vercel (*Deployments* → versão anterior → *Promote to Production*); API pelo EasyPanel
(publicar o commit anterior). Detalhes em `docs/runbooks/ligar-em-producao.md` (seção 11).

O que só o dono faz: autorizar cada deploy da API (o agente dispara pelo MCP só depois do OK); ler e editar as variáveis da API no EasyPanel e as do site e do
admin na Vercel; backup e restauração do MySQL; Google Cloud Console (URIs de OAuth); DNS (Cloudflare).

## Variáveis de ambiente

Só os nomes. Valores ficam no EasyPanel (API) e na Vercel (site e admin), nunca no repositório nem no chat. Modelos:
`apps/*/.env.example` e `docs/ambientes/*.env.example`. Para que serve cada uma: `docs/runbooks/ligar-em-producao.md` §3.

- API: `DSN`, `PORT`, `ALLOWED_ORIGINS`, `SITE_URL`, `ADMIN_URL`, `PUBLIC_API_URL`, `REVALIDATE_SECRET`,
  `WORKFLOW_API`, `CRM_API`, `AUTH_API`, `FUNNEL_AUTOMATIONS`, `EMAIL_AUTOMATIONS`, `OFFLINE_CONVERSIONS`,
  `TRUSTED_PROXY_HOPS`, `DATA_KEY`, `SESSION_SECRET`, `AUTH_ROOT_ADMIN`, `AUTH_ADMINS`, `GOOGLE_CLIENT_ID`,
  `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URL`, `GOOGLE_HD`, `GA4_PROPERTY_ID`, `GA4_SERVICE_ACCOUNT`,
  `GA4_MEASUREMENT_ID`, `GA4_API_SECRET`, `CLARITY_API_TOKEN`, `META_*` (Pixel, CAPI, Ads, Instagram,
  `META_GRAPH_VERSION`, `META_TEST_EVENT_CODE`), `GOOGLE_ADS_*`, `HUBSPOT_TOKEN`, `RESEND_*`, `EMAIL_REPLY_TO`,
  `EMAIL_WORKER_SECONDS`, `R2_*`, `PUBLIC_LEAD_*`, `CONNECT_RATE_*`.
- Admin (entram no build): `VITE_API_URL`, `VITE_SITE_URL`, `VITE_SEED_DEMO`.
- Site: `API_URL`, `SITE_URL`, `REVALIDATE_SECRET` (igual ao da API), `LEAD_UPSTREAM_URL` (o nome antigo
  `NEXT_PUBLIC_LEAD_ENDPOINT` ainda funciona), `NEXT_PUBLIC_ADMIN_ORIGINS`, `NEXT_PUBLIC_GA_MEASUREMENT_ID`,
  `NEXT_PUBLIC_META_PIXEL_ID`, `NEXT_PUBLIC_CLARITY_PROJECT_ID`, `NEXT_PUBLIC_GTM_ID`.
- Studio: `DSN_PRISMA`. Testes de integração: `TEST_DSN` (só banco local).

## Pronto

Uma tarefa deste projeto só está pronta quando:

1. Testes e build do app mexido passam (os comandos acima; na API, `go test ./...` e `go build ./...`).
2. O commit está em `main` e foi feito o push.
3. O deploy subiu e foi conferido em produção como diz a tabela de deploy. Mudança na API só está no ar depois do deploy no
   EasyPanel: peça o OK do Gustavo com o commit a publicar, dispare pelo MCP (`deployAppService`) ou peça o clique, e
   confira depois. O commit no ar aparece em `inspectAppService` (`commit.sha`).

Antes disso, a tarefa segue aberta no gestão, com o que falta anotado.

## Regras do projeto

- Outras sessões deixam trabalho sem commit neste repositório. Não use `git add -A` nem `git add .`: adicione só os
  arquivos que você mudou, e não reverta nem formate arquivos alheios.
- Nunca em produção: `AUTH_DEV_LOGIN`, `AUTH_COOKIE_INSECURE`, `VITE_SEED_DEMO`.
- Agente não grava variáveis da API pelo MCP do EasyPanel: `updateAppEnv` substitui o `.env` inteiro e os valores
  vêm `[REDACTED]`, então gravar apagaria segredos e a conexão do banco. Essa mudança é do Gustavo, no painel.
- Variável de site ou admin mudada na Vercel só vale depois de um redeploy com rebuild.
- A API altera o esquema ao subir (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN`). Deploy de API com tabela ou coluna
  nova pede backup do banco antes (`docs/runbooks/ligar-em-producao.md` §2).
- Não rode a API local com o `.env` de produção e as flags ligadas. Testes de integração só contra banco local
  (`TEST_DSN` em localhost).
- Trocar `GOOGLE_REDIRECT_URL` ou `ADMIN_URL` exige cadastrar antes a URI no OAuth do Google Cloud, senão o login quebra.
- Não rode `vercel link` na raiz do repositório (cria `.vercel/` e um `.env.local` com token). Para publicar pela
  CLI a partir do código commitado, use um `git worktree` separado.
- Mantenha commitado o bloco do Turborepo no topo deste arquivo e o do Next em `apps/site/AGENTS.md`.
- Nos docs, hipótese não conferida no código leva `🟡 HIPÓTESE`.

## Onde está o resto

- Gestão: projeto "Kalidash - Site + CRM" (`contexto`).
- Cofre: `Projetos/Kalidash - Site + CRM/`.
- Documentação do repositório: `docs/` (índice em `docs/index.md`; runbooks em `docs/runbooks/`; ambientes em
  `docs/ambientes/`).

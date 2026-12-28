# Runbook — ligar o admin/CRM em produção (WP3c)

> Para o Gustavo executar. **Nada aqui foi executado contra produção.** Legenda: ⚠️ depende de decisão do PO ou do Gustavo · 🟡 HIPÓTESE (não confirmado no código).
> Fontes: `docs/po/admin-checklist.md`, relatórios WP0/WP1/WP1.1/WP-B/WP2, handoff de 14/10, `docs/r2-setup.md`, `apps/api/.env.example` e o código que lê cada variável (`os.Getenv` em `apps/api`).
>
> **Revisado em 10/12/2026.** O runbook foi escrito em 18/10, quando nada estava no ar. Hoje **o sistema já está em
> produção e funcionando** — ver §0. O que sobrou aqui é a ordem canônica das ações finais do dono, a conferência das
> envs internas da API e a rotina de rollback, não um roteiro de primeira subida.

## 0. Onde o sistema está hoje (10/12/2026)

> **Atualização de 28/12/2026.** Site e admin no ar com os PRs 27 a 32 (`128f2a1`). A **API está em `0f965e5`**, publicada em 26/12 por volta das 21h, e o código de `apps/api` é o mesmo do `main`. A tentativa anterior do mesmo dia, às 18:56, terminou como `killed` durante o `go build` (servidor de 2 núcleos e 4 GB, carga acima de 36), e a API voltou sozinha na versão antiga. Prefira um horário de pouco uso; se cair de novo, compile fora do servidor. As linhas abaixo que citam `703b874` são o retrato de 10/12.

Levantado por leitura, sem alterar nada em produção. O que foi provado de fora e o que depende de olhar o painel
está separado de propósito.

| Camada | Estado | Como foi provado |
|---|---|---|
| Site (Vercel, `kalidash-site`) | no ar em `www.kalidash.com`, deploy `703b874` READY | `GET https://www.kalidash.com` → 200; `kalidash.com` → 308 para `www` |
| Preview CSP (`/preview/*` no site) | **resolvido (conferido em 13/12/2026)** | `GET https://www.kalidash.com/preview/blog` → 200 com `frame-ancestors 'self' https://admin.kalidash.com https://kalidash-site-admin.vercel.app`. Como sem a variável o código cai em `localhost:5173` (`apps/site/src/lib/adminOrigins.ts:5` → `next.config.ts:57`), o header prova que `NEXT_PUBLIC_ADMIN_ORIGINS` já está com as duas origens **e** já entrou num build publicado |
| Admin (Vercel, `kalidash-site-admin`) | no ar em `admin.kalidash.com`, deploy `703b874` READY | `GET https://admin.kalidash.com` → 200 |
| API (EasyPanel, `systembots/apika`) | no ar, atrás do login, commit **`703b874`** (`autoDeploy: false`, repo `Kalidash_Site`, `/apps/api`), **deploy confirmado em `09/12/2026 às 18:42`** (4 min) | `GET /api/health` → 401 `{"error":"faça login"}`; conferido no navegador real em *Implantações* e *Logs* de boot (`2026/12/09 18:42:13–14`) |
| Newsletter em produção | **gravando no CRM** | 3 inscritos no CRM, último em 09/12 às 19:02 (origem `blog-newsletter-material-como-calcular-roi-de-ia`) |
| `AUTH_API`, `WORKFLOW_API`, `CRM_API` | **todas ligadas (`=1`)** | `GET /auth/me` → 401 com `{"dev":false,"google":true}`; `GET /connect.js` → 200; confirmadas no painel *Ambiente* e log de boot |
| `FUNNEL_AUTOMATIONS` / Webhooks / SLA | **todos ligados** | Log de boot (09/12 18:42): `Worker das automações de funil ligado (15s)`, `Worker dos webhooks de saída ligado (15s)`, `Worker do SLA ligado (1m0s)` |
| `EMAIL_AUTOMATIONS` / `HUBSPOT_TOKEN` | **desligados / não subiram** | Ausentes nas linhas 1–36 do painel *Ambiente* e nenhum dos dois workers iniciou após o SLA no log de boot |
| `DATA_KEY`, `REVALIDATE_SECRET`, `CLARITY_API_TOKEN`, `GA4_PROPERTY_ID` + `GA4_SERVICE_ACCOUNT`, `META_*` | **presentes** (GA4 Data API, Meta Ads + Instagram e Meta CAPI ligadas) | Painel *Ambiente* (linhas 1–36) + log de boot (`GA4 Data API ligada`, `Meta Ads ligada`, `API de Conversões da Meta ligada`). ⚠️ **`META_TEST_EVENT_CODE` está preenchida em produção** (`tracking.go:55` marca eventos CAPI como teste) |
| `GA4_MEASUREMENT_ID` + `GA4_API_SECRET` (envio de conversões) | **ausentes — o GA4 não recebe nenhuma conversão** | `saude_do_rastreamento` (7 dias, 13/12) → `ga4: false` e os 8 eventos (`CompleteRegistration` 4, `Lead` 2, `QualifiedLead` 1, `Purchase` 1) com `status: skipped` na camada GA4, todos `sent` na Meta. São **outras** variáveis, não as duas de leitura de relatório acima (`offline_conversions.go:29`; o próprio aviso em `internal/sitemetrics/site_metrics.go:125`) |
| Google OAuth: domínio de volta | **termina em `admin.kalidash.com` desde 26/12/2026** (PR 29) | O `vercel.json` do admin redireciona o login e a volta do host antigo para o domínio próprio, sem mudar variável. A API ainda monta o endereço antigo: o botão do Google usa `redirect_uri=https://kalidash-site-admin.vercel.app/auth/google/callback`, que cai no redirect. Variáveis: `GOOGLE_REDIRECT_URL` e `ADMIN_URL` (`auth_google.go:55,72`). Trocar só a env quebra o login: a URI tem de ser cadastrada antes no Google Cloud Console |
| `AUTH_ROOT_ADMIN`, `RESEND_API_KEY`/`RESEND_FROM_EMAIL`, `META_GRAPH_VERSION` | **a confirmar (linhas 37+ do editor)** | Não apareceram nas linhas 1–36 virtualizadas do CodeMirror (onde também ficam as vars de Google OAuth). Nas linhas 1–36 consta `SUPER_ADMIN_EMAIL`, nome que a API **não lê** (`auth_store.go:383` exige `AUTH_ROOT_ADMIN`) |
| `AUTH_DEV_LOGIN` | **desligada** (correto) | `"dev":false` na mesma resposta |
| Google OAuth + `SESSION_SECRET` | **configurados** | `"google":true`; a API não sobe sem eles com o login ligado |
| `CRM_API` | **ligada** | `GET /connect.js` → 200: a rota só existe com `CRM_API=1` **e** `AUTH_API=1` |
| `ALLOWED_ORIGINS` | **configurada** | `OPTIONS` devolve a origem exata do admin e do site, com `Allow-Credentials` |
| R2 | **ativo** | capas do `/blog` servidas de `pub-…​.r2.dev` |
| Formulários, CTAs da newsletter, OAuth do MCP | **ativos** | `/api/public/forms/diagnostico`, `/api/public/newsletter/ctas`, `/.well-known/oauth-protected-resource` → 200 |
| `VITE_SEED_DEMO` | **ausente** em produção e preview (correto) | inventário das variáveis na Vercel |
| `NEXT_PUBLIC_LEAD_ENDPOINT` / `LEAD_UPSTREAM_URL` | **nenhuma das duas definida**; o proxy `/api/leads` do site cai no `API_URL` | inventário das variáveis na Vercel |

**Topologia, que não é a planejada em 18/10:** `api.kalidash.com` **ainda não resolve DNS**. A API (`systembots/apika`)
é alcançada pelo rewrite do `admin.kalidash.com` (`apps/admin/vercel.json`), que repassa `/api/*` e `/auth/*`. Qualquer
rota da API **fora desses dois prefixos precisa de rewrite próprio** — foi o caso do `/connect.js`, que está lá.

**Ordem canônica das ações finais do dono (revisada após conferência no navegador em 10/12/2026):**
1. ~~**`NEXT_PUBLIC_ADMIN_ORIGINS` na Vercel (`kalidash-site`) + redeploy com rebuild**~~ — **feito**, conferido em 13/12/2026 pelo header de `/preview/blog` (ver §0).
2. **NF de R$ 1.600** (prazo duro 22/12/2026, pagamento previsto 25/12).
3. **Ajustes pontuais de envs da API no EasyPanel (`systembots/apika`):** `WORKFLOW_API`, `CRM_API`, `AUTH_API`, `FUNNEL_AUTOMATIONS`, `DATA_KEY`, `CLARITY_API_TOKEN`, `GA4`, `META` e `REVALIDATE_SECRET` **já estão confirmadas**; restam apenas:
   - remover `META_TEST_EVENT_CODE` em produção (para eventos CAPI não irem marcados como teste);
   - **definir `TRUSTED_PROXY_HOPS=2`** (novo em `fe585ce`, padrão 1). A API está atrás de **dois** proxies —
     Vercel (rewrite do `admin.kalidash.com` e proxy `/api/leads` do site) e Traefik do EasyPanel. O `ClientIP`
     (`internal/platform/httpx/httpx.go:87`) lê o `X-Forwarded-For` da direita para a esquerda descartando
     `hops` entradas; com `1`, o IP do cliente vira o **IP da Vercel**, e aí todos os visitantes dividem o mesmo
     balde dos limitadores (`material-unlock` 20/min, `upload` 30/min, captura pública) e o campo `ip` do lead
     fica errado. Com `2`, cai no IP real do visitante;
   - decidir/ligar `EMAIL_AUTOMATIONS=1` e `HUBSPOT_TOKEN` (hoje desligados no boot — reconfirmado em 13/12: `/api/email/*` responde 404 e `status_hubspot` devolve `configured: false`);
   - decidir `GA4_MEASUREMENT_ID` + `GA4_API_SECRET` se as conversões também devem chegar ao GA4 (hoje **todas** vão só para a Meta; ver §0);
   - conferir nas linhas 37+ do editor *Ambiente* se `AUTH_ROOT_ADMIN` (hoje aparece `SUPER_ADMIN_EMAIL`, que a API ignora), `RESEND_API_KEY`/`RESEND_FROM_EMAIL` e `META_GRAPH_VERSION` estão presentes;
   - higiene opcional: remover `SESSION_SECRET` duplicada e `GA4_PRIVATE_KEY`/`GA4_CLIENT_EMAIL` obsoletos (a API já usa `GA4_SERVICE_ACCOUNT`).
4. **Admin em produção (`https://admin.kalidash.com`):** fazer login com Google, conceder `analytics:read` a quem precisa ver Analytics sem ser Admin/Gerente e rodar o smoke test rápido (preview do blog, SLA/rodízio e filtro por responsável).
5. **Enviar a mensagem fechada à Carol** (já registrando a newsletter como conferida e gravando).
6. **Revisão jurídica (LGPD)** do aviso de privacidade e `/privacidade` em paralelo.

7. **Tirar o endereço antigo do login (opcional; o redirect de 26/12 já resolve para a equipe):** cadastrar `https://admin.kalidash.com/auth/google/callback` no OAuth client do Google Cloud **antes** de trocar `GOOGLE_REDIRECT_URL` e `ADMIN_URL` no EasyPanel (ver §0).

**Nota sobre a conferência no navegador (10/12):** a maior parte das variáveis já foi provada pelo log de boot (`09/12 18:42`) e pelas linhas 1–36 do editor do EasyPanel; apenas o trecho abaixo da linha 36 (virtualizado no CodeMirror) precisa do olhar rápido do Gustavo ao fazer o ajuste de `META_TEST_EVENT_CODE` / `AUTH_ROOT_ADMIN`.

**Por que o passo 3 não dá para automatizar (13/12):** o MCP do EasyPanel devolve o bloco `.env` do serviço inteiro
como `[REDACTED]`, e o único procedimento de escrita (`updateAppEnv`) **substitui o arquivo todo**. Sem ler o valor
atual, gravar apagaria `DATA_KEY`, os segredos do Google e a conexão do banco. Esse passo é do painel (ou do navegador
logado), não de agente — e por isso a conferência de hoje foi feita **pelo efeito**, chamando a API de produção.

## 1. Pré-condições e quem faz o quê

| Quem | O quê |
|---|---|
| Gustavo | executa tudo; tem acesso ao EasyPanel (API), Vercel (admin e site), painel do banco, Google Cloud e Cloudflare |
| Gustavo ⚠️ | decide o domínio do admin e da API (mesmo site, ver §7) e quem é o `AUTH_ROOT_ADMIN` |
| PO | decide os itens ⚠️ e confere o resultado |
| Claude | não executa nada em produção |

Antes de começar:
- [ ] Você sabe a URL pública da API (`https://API`) e a do admin (`https://ADMIN`).
- [ ] Nenhuma API local roda com o `.env` real e flags ligadas (risco R1 do WP0). No PowerShell: `Get-NetTCPConnection -LocalPort 8080 -ErrorAction SilentlyContinue`; se houver processo, encerre.
- [x] **WP3a — rebaixado para dívida técnica pós-entrega (09/12):** a API já opera em MySQL real em produção todos os dias, então o WP3a deixou de bloquear a entrega e passou a ser rede de segurança para mudanças futuras e CI. Em 09/12 a suíte rodou contra SQL real no banco descartável (`apps/api/scripts/testdb`) com **23 testes de integração passando** (achou um bug real no SLA, corrigido em `2f7605e`); ver §13.
- [x] **BLOQUEIO (WP3b) — resolvido.** O D6 foi feito: com `CRM_API=1` a captura pública cria **Lead v2**. E em
  produção **nem `NEXT_PUBLIC_LEAD_ENDPOINT` nem `LEAD_UPSTREAM_URL` estão definidas**: o proxy do site cai no
  `API_URL`. Ao ligar `LEAD_UPSTREAM_URL`, use esse nome (o antigo ainda funciona, mas sai de uso).

## 2. Backup e teste de restauração (antes de qualquer flag)

1. Tenha o cliente MySQL (`mysqldump`, `mysql`) na sua máquina ou use o terminal do serviço do banco no EasyPanel.
2. Backup (troque os `<...>`; a senha é pedida no prompt, nunca escreva na linha de comando):

```bash
mysqldump -h <HOST> -P <PORTA> -u <USUARIO> -p --single-transaction --routines --triggers <BANCO> > kalidash-$(date +%F).sql
```

```bash
ls -lh kalidash-*.sql
```

3. **Teste de restauração** num banco descartável, **nunca** no de produção:

```bash
mysql -h <HOST> -P <PORTA> -u <USUARIO> -p -e "CREATE DATABASE kalidash_restore_teste"
```

```bash
mysql -h <HOST> -P <PORTA> -u <USUARIO> -p kalidash_restore_teste < kalidash-AAAA-MM-DD.sql
```

```bash
mysql -h <HOST> -P <PORTA> -u <USUARIO> -p kalidash_restore_teste -e "SHOW TABLES; SELECT COUNT(*) FROM Opportunity;"
```

```bash
mysql -h <HOST> -P <PORTA> -u <USUARIO> -p -e "DROP DATABASE kalidash_restore_teste"
```

   As contagens devem bater com as de produção. 🟡 O nome `Opportunity` não foi conferido linha a linha; use o resultado de `SHOW TABLES`.
4. Guarde o `.sql` fora do servidor (cofre privado). **Repita o backup antes de cada flag** (§7).
5. Snapshot automático do provedor ajuda, mas não substitui o teste de restauração.

## 3. Variáveis de ambiente

Nunca no repositório. API: EasyPanel → serviço → Environment (reiniciar depois). Exemplos são placeholders.

### API (`apps/api`)

| Nome | Para que serve | Obrigatória quando | Exemplo | Quem gera |
|---|---|---|---|---|
| `DSN` | conexão MySQL | sempre | `usuario:SENHA@tcp(host:3306)/kalidash` (sem `loc=`, §5) | provedor do banco |
| `PORT` | porta | opcional | `:8080` | — |
| `ALLOWED_ORIGINS` | origens CORS e da captura pública, separadas por vírgula, sem `/` final | sempre em produção; **obrigatória com `AUTH_API=1`** (listar o admin) | `https://ADMIN,https://SITE` | Gustavo |
| `SITE_URL` | origem do site e alvo da revalidação do blog | revalidação | `https://SITE` | Gustavo |
| `REVALIDATE_SECRET` | segredo da revalidação (igual ao do site) | revalidação | 64 hex | gerar (§4) |
| `WORKFLOW_API` | liga funis/tarefas | quando `=1` | `1` | Gustavo |
| `CRM_API` | liga pessoas/empresas/leads/histórico | quando `=1` | `1` | Gustavo |
| `DATA_KEY` | chave do CPF (AES-256-GCM) | `CRM_API=1` e uso de CPF | 64 hex | gerar (§4) |
| `AUTH_API` | login Google, perfis, escopos e tokens | **ligado por padrão desde 14/11/2026**; só `0`/`false`/`off` desliga | vazio (ou `1`) | Gustavo |
| `SESSION_SECRET` | assina a sessão | `AUTH_API=1` (≥ 32 caracteres) | 64 hex | gerar (§4) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth | `AUTH_API=1` (sem dev login) | `…apps.googleusercontent.com` | Google Cloud (§6) |
| `GOOGLE_REDIRECT_URL` | callback, idêntico ao cadastrado no Google | idem | `https://API/auth/google/callback` | Gustavo |
| `ADMIN_URL` | para onde voltar após o login | idem | `https://ADMIN` | Gustavo |
| `GOOGLE_HD` | aceita só um domínio Workspace | opcional | `kalidash.com` | — |
| `AUTH_ROOT_ADMIN` | Admin raiz, recriado/reativado a cada subida | recomendada ⚠️ | e-mail do Admin | Gustavo decide (`AUTH_BOOTSTRAP_ADMIN` é o nome antigo) |
| `AUTH_DEV_LOGIN`, `AUTH_COOKIE_INSECURE` | só desenvolvimento | **nunca em produção** | vazio | — |
| `CONNECT_RATE_IP`, `CONNECT_RATE_TOKEN`, `CONNECT_RATE_CONFIG` | limites do `connect.js` por minuto (padrão 10/60/60) | opcional | `10` | — |
| `RESEND_API_KEY` | envio de e-mail (`/api/emails/*`) | para enviar e-mail; ⚠️ falta no `.env.example` | `re_xxxx` | Resend |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | upload de imagem (§9) | para upload (senão a rota dá 503) | ver `docs/r2-setup.md` | Cloudflare |
| `R2_ENDPOINT` | storage alternativo (MinIO/testes) | não usar em produção | vazio | — |
| `TEST_DSN` | só testes (`go test`) | nunca em produção | — | — |

⚠️ **Desde 14/11/2026 o login é o padrão.** Um deploy da API sem as variáveis de login **não sobe** (falha fechada). Configure o §7.1 antes do deploy, ou ponha `AUTH_API=0` de propósito para manter o comportamento antigo (API aberta) até lá.

Regras vistas no código: com o login ligado a API **não sobe** se faltar `SESSION_SECRET` ≥ 32 caracteres, `ALLOWED_ORIGINS`/`SITE_URL` ou (sem dev login) `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URL` e `ADMIN_URL`. As rotas `connect.js` e `/api/connect/*` só existem com `CRM_API=1` **e** `AUTH_API=1`.

### Admin (Vercel)

| Nome | Para que serve | Quem gera |
|---|---|---|
| `VITE_SITE_URL` | URL do site (pré-visualização do blog); já criada | Gustavo |
| `VITE_SEED_DEMO` | **Não crie esta variável em produção.** Só para desenvolvimento (WP4-0, D37): com ela em `1`, o admin grava funis, leads, pessoas e empresas **de exemplo** no servidor quando as tabelas estão vazias. Sem ela, banco vazio continua vazio e as telas mostram estados vazios ("Nenhum funil ainda. Crie o primeiro") | — |
| `VITE_API_URL` | aponta o admin para a API; **já existe em produção** (conferido em 09/12, não é mais hipótese) | Gustavo |

### Site (Vercel)

| Nome | Para que serve | Observação |
|---|---|---|
| `NEXT_PUBLIC_ADMIN_ORIGINS` | origens do admin para a pré-visualização (`/preview/*` CSP + `postMessage`) | **Pendente na Vercel (10/12):** hoje só libera `https://kalidash-site-admin.vercel.app`; atualizar para `https://admin.kalidash.com,https://kalidash-site-admin.vercel.app` e dar redeploy |
| `LEAD_UPSTREAM_URL` (antes `NEXT_PUBLIC_LEAD_ENDPOINT`, ainda aceito) | destino do proxy `/api/leads` → `https://API/api/public/leads`; vazio usa `API_URL` | Bloqueio do WP3b caiu (D6 feito); em produção o proxy já usa `API_URL` |
| `REVALIDATE_SECRET` | igual ao da API | gerar (§4) |

## 4. `DATA_KEY` e `SESSION_SECRET`

Gere (um valor diferente para cada; copie a saída direto para o cofre de senhas e para o EasyPanel, nunca para chat nem para arquivo do repositório):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- **`DATA_KEY`**: 64 caracteres hex (ou base64 de 32 bytes). **Se perder ou trocar, os CPFs já gravados ficam ilegíveis, sem recuperação.** Guarde em **dois** lugares independentes (cofre de senhas + cópia offline) junto com o backup do banco. Sem `DATA_KEY` a API recusa gravar CPF.
- **`SESSION_SECRET`**: trocar só derruba as sessões (todos entram de novo); pode ser rotacionado sem perda de dado.
- `REVALIDATE_SECRET`: mesmo comando; o mesmo valor na API e no site.

## 5. DSN e senha do banco

1. O DSN **não deve ter `loc=`** (a API lê datas como UTC; `loc=Local` com servidor fora do UTC desloca as datas, ver WP-B). Com ou sem `parseTime=true` a API funciona desde o WP-B. Formas válidas: `usuario:SENHA@tcp(host:3306)/kalidash` ou `...kalidash?parseTime=true`.
2. Para conferir sem expor a senha: no EasyPanel abra `DSN` e olhe só o trecho depois do `?`.
3. **Trocar a senha do banco** (a atual está em arquivos locais: `apps/api/.env`, `scratch/reseed_blog.js`, `apps/api/scripts/test.go`; e o banco é acessível de fora):
   1. No painel do banco, defina uma senha nova (ou crie um usuário só para a API).
   2. Atualize `DSN` no EasyPanel e reinicie a API; o log deve mostrar `✅ Banco de Dados conectado`.
   3. Atualize seu `.env` local e **apague** a credencial antiga de `scripts/test.go` e `scratch/reseed_blog.js` (são arquivos locais; confirme com `git status` que não estão no repositório).
   4. ⚠️ Se possível, restrinja o acesso externo ao banco ao IP da VPS.

## 6. Google Cloud (login)

1. console.cloud.google.com → seu projeto → *APIs e serviços* → *Tela de consentimento OAuth*: **Interno** se a Kalidash tem Google Workspace (só o domínio entra); senão **Externo** + usuários de teste. Escopos: `openid`, `email`, `profile` (não exigem verificação do app).
2. *Credenciais* → *Criar credenciais* → *ID do cliente OAuth* → tipo **Aplicativo da Web**.
3. *URIs de redirecionamento autorizados*: exatamente `https://API/auth/google/callback`, igual a `GOOGLE_REDIRECT_URL`. Para teste local com Google, acrescente `http://localhost:8080/auth/google/callback`.
4. *Domínio autorizado*: o da API (e o do admin, se a tela pedir).
5. Copie ID e segredo para as variáveis da API (§3), nunca para o repositório.
6. `AUTH_ROOT_ADMIN=<e-mail Google do primeiro Admin>` ⚠️ (Gustavo ou Carol). A conta é criada na primeira subida e reativada como Admin a cada subida; pela tela ninguém a rebaixa. O resto da equipe é convidado em Configurações → Equipe (e-mail exato).
7. Opcional: `GOOGLE_HD=<domínio Workspace>` para aceitar só esse domínio.

## 7. Ordem de ligar as flags

**Regra do cookie:** admin e API precisam estar no **mesmo site** (ex.: `admin.kalidash.com` e `api.kalidash.com`). O cookie é `HttpOnly`, `Secure`, `SameSite=Lax`; com o admin em `*.vercel.app` e a API em outro domínio, o navegador **não envia** a sessão. ⚠️ Defina o domínio do admin antes do passo 7.1. Atrás do proxy (EasyPanel/Traefik), ele precisa sobrescrever `X-Forwarded-For`.

Para **cada** passo: (1) backup novo (§2); (2) ajustar a variável e reiniciar; (3) ler o log; (4) smoke test; (5) só então o próximo. Nos `curl`, defina antes: `API=https://API`.

### 7.1 `AUTH_API=1` (primeiro: é o que fecha a API)

- Variáveis: `AUTH_API=1`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URL`, `ADMIN_URL`, `ALLOWED_ORIGINS` (admin **e** site), `AUTH_ROOT_ADMIN`.
- **O que muda:** cria `TeamMember`, `AuthSession` e as tabelas de escopos/tokens; `/api/*` passa a exigir sessão (401), exceto `POST /api/public/leads`, `/api/connect/*` (têm autenticação própria), leitura pública de artigos publicados e `/api/revalidate`; o CORS deixa de ser `*`; `/api/emails/send` passa a exigir sessão. Quem chamava a API sem navegador passa a receber 401 (o site só usa as leituras públicas do blog).
- Log esperado: `✅ Login e perfis prontos (login ligado)`.
- Smoke (curl):

```bash
curl -s -o /dev/null -w "%{http_code}\n" $API/api/leads
```
  Esperado `401`.

```bash
curl -s -o /dev/null -w "%{http_code}\n" $API/auth/google/login
```
  Esperado `302` (para o Google).

  Leitura pública do blog: abra o site e confira que `/blog` ainda carrega. 🟡 caminho exato da rota de leitura pública a conferir em `apps/site/src/lib/blog.ts`.
- Smoke (telas): `https://ADMIN` mostra a tela de login → entrar com o `AUTH_ROOT_ADMIN` → seu nome no topo → Configurações → Equipe mostra a conta marcada "raiz". Convide uma segunda conta como Vendedor e entre com ela: o Blog deve estar bloqueado (403 no servidor). Configurações → Permissões lista a equipe com o preset do perfil.
- Atenção: um 401 no admin troca o app pela tela de login; edição não sincronizada se perde.

### 7.2 `WORKFLOW_API=1`

- **O que muda:** cria `Pipeline`, `PipelineStage`, `StageRequirement`, `Task`; libera `/api/pipelines`, `/api/tasks`, `/api/gate/check`; o gate de etapa passa a valer no servidor.
- Smoke (curl): sem sessão, `curl -s -o /dev/null -w "%{http_code}\n" $API/api/pipelines` deve dar `401` (e `404` significaria a flag desligada).
- **Semeadura desligada (WP4-0, D37):** com a flag ligada e as tabelas vazias, abrir o admin **não cria nada**: a galeria de Tarefas mostra "Nenhum funil ainda. Crie o primeiro", e Leads, Pessoas e Empresas ficam vazios. Os dados de exemplo só entram com `VITE_SEED_DEMO=1` no build do admin, que é só de desenvolvimento. Conferência: `GET $API/api/pipelines` deve voltar `[]` depois de abrir o admin.
- Smoke (telas): Tarefas → criar tarefa; Oportunidades → mover um card (o gate bloqueia se faltar requisito); o sino mostra a notificação.

### 7.3 `CRM_API=1` (por último)

- Antes: `DATA_KEY` gerada e guardada em dois lugares (§4).
- **O que muda:** `ADD COLUMN` em `Contact` e `Company` (nada é alterado), cria `CompanyStakeholder`, `Lead`, `ChangeLog`; libera `/api/crm/*`. Com `AUTH_API=1` também liga `connect.js`/`/api/connect/*` e cria `ConnectedProject`, `TrackedForm` e colunas em `ApiToken`.
- **Semeadura desligada (WP4-0, D37):** o admin não cria pessoas, empresas nem leads de exemplo no banco vazio (só com `VITE_SEED_DEMO=1`, desenvolvimento). Conferência: `GET $API/api/crm/people` com `X-Total-Count: 0` depois de abrir o admin.
- **Fontes do funil (WP4-0, B-05):** "Conectar fonte" no funil lista e grava os **projetos reais**; o vínculo (`pipelineId`, `stageId`, `sourceName`) é do projeto, em Projetos conectados. Desconectar um projeto do funil ainda não é possível pelo funil (a API exige um funil no projeto).
- Smoke (telas): Leads, Pessoas & Empresas e Clientes abrem sem o aviso de "dados de exemplo"; criar uma pessoa **com CPF** e reabrir (CPF legível = `DATA_KEY` ok; Admin vê, Vendedor não); o histórico mostra a alteração.
- Smoke do token e do `connect.js` (WP2):
  1. Configurações → Tokens de API (ou Projetos → Chaves): emitir chave `kld_test_`; o segredo aparece **uma vez**, copie para o cofre.
  2. Projetos → Conectar projeto: URL exata da LP (e `www`, se houver), funil/coluna dos leads, seletor do formulário.
  3. Teste direto (🟡 formato do corpo conforme `docs/inbound-leads.md` §3; ajuste os campos):

```bash
curl -s -X POST $API/api/connect/leads -H "Authorization: Bearer kld_test_SUACHAVE" -H "Origin: https://URL-DA-LP" -H "Content-Type: application/json" -d '{"name":"Teste Runbook","email":"teste@example.com"}'
```
  4. O lead aparece em Leads (com a tag *Teste*). Só depois emita a chave `kld_live_`. Revogar uma chave vale na hora.
  5. `curl -s -o /dev/null -w "%{http_code}\n" $API/connect.js` deve dar `200`.
- **A confirmar após o WP3b:** captura pública criando Lead v2, vínculos de contato/empresa/responsável, escopo "Vendedor vê só o que é dele" (`leads:own`) e Dashboard com leads/tarefas.

## 8. CORS, Vercel Authentication e formulário do site

1. `ALLOWED_ORIGINS` na API deve conter a origem do **site** (`https://SITE` e o domínio final) **e** a do **admin**. O valor antigo tinha só o admin e fazia a API responder 403 ao formulário. `https://*.vercel.app` libera todas as prévias da Vercel; use só se aceitar isso.
2. **Vercel Authentication** (projeto do admin → Settings → Deployment Protection): serve de stopgap **enquanto `AUTH_API` não estiver ligada** (protege a tela, não a API). Depois do §7.1 ⚠️ decida se mantém; 🟡 pode atrapalhar o retorno do login do Google, teste.
3. **`LEAD_UPSTREAM_URL`** (projeto do site na Vercel; o nome antigo `NEXT_PUBLIC_LEAD_ENDPOINT` ainda funciona) = `https://API/api/public/leads`, seguido de redeploy do site.
   - ⚠️ **BLOQUEIO: não ligar com tráfego real** até o WP3b migrar a captura para Lead v2 (D6). Hoje cada envio cria contato + Oportunidade INBOUND; o destino dos que já entraram (converter ou conviver) é decisão pendente do PO. **A confirmar após o WP3b.**
   - Para testar antes disso, use só um envio manual seu e depois apague o registro.
4. Para as LPs da Kalidash, o caminho novo é o `connect.js` (§7.3), não o endpoint acima.

## 9. R2 (upload de imagem do blog e vídeos de depoimento)

O mesmo R2 (a Kalidash tem R2/S3) atende o upload de imagem do blog e, conforme a decisão do PO, os vídeos de depoimento.

Resumo do upload do blog: criar o bucket (`kalidash-blog`), criar o token **Object Read & Write restrito ao bucket**, liberar leitura pública (domínio próprio recomendado; `r2.dev` só para teste), definir as 5 variáveis `R2_*` na API (§3), reiniciar e procurar `✅ Cloudflare R2 configurado` no log. Teste: subir uma capa no admin, abrir a URL em aba anônima, confirmar que SVG é recusado. Sem as variáveis, só a rota de upload responde 503; o resto da API funciona.

Passo a passo e verificação completos: [`docs/r2-setup.md`](../r2-setup.md). Com `AUTH_API=1` a rota de upload passa a exigir sessão.

🟡 HIPÓTESE: o fluxo de upload dos vídeos de depoimento (limite de tamanho, bucket separado) não existe no código lido (a rota atual aceita só JPEG/PNG/GIF/WebP até 8 MB); definir antes de usar.

## 10. Retenção do IP no histórico (LGPD)

- O histórico (`ChangeLog`) guarda o IP de quem alterou. ⚠️ **Recomendação: reter o IP por 90 dias** e depois anulá-lo, mantendo o registro da alteração. Ajuste se o jurídico pedir outro prazo e declare o prazo na política de privacidade.
- 🟡 HIPÓTESE: não encontrei no código nenhum job que apague o IP, nem confirmei o nome da coluna. Confira primeiro:

```sql
SHOW COLUMNS FROM ChangeLog;
```

- Com os nomes reais (abaixo supõe `ip` e `createdAt`), rode uma vez por mês, manualmente ou por agendamento do provedor, **depois de um backup**:

```sql
UPDATE ChangeLog SET ip = NULL WHERE createdAt < NOW() - INTERVAL 90 DAY AND ip IS NOT NULL;
```

- Um job automático dentro da API seria trabalho novo (não existe hoje). O IP de sessão (`AuthSession`) e o de tokens ("último uso") também são dados pessoais: 🟡 verifique se entram no mesmo prazo.

## 11. Rollback

Regra geral: desligar a flag e reiniciar. Tabelas e colunas criadas **ficam** (só `CREATE TABLE IF NOT EXISTS`/`ADD COLUMN`, inofensivas) e os dados gravados também.

| O que | Como reverter | Efeito |
|---|---|---|
| `CRM_API` | esvaziar a variável e reiniciar | `/api/crm/*` e `connect` somem (404); as telas voltam ao exemplo. **Mantenha a `DATA_KEY`** |
| `WORKFLOW_API` | idem | funis/tarefas somem; o gate deixa de valer |
| `AUTH_API` | `AUTH_API=0` e reiniciar (esvaziar não desliga mais: o login é o padrão desde 14/11/2026) | ⚠️ **a API volta a ficar aberta, CORS `*`**: só em emergência, e reative a Vercel Authentication no admin |
| Deploy da API | EasyPanel → redeploy do commit/imagem anterior | — |
| Deploy do admin ou site | Vercel → Deployments → versão anterior → *Promote to Production* | — |
| Dados corrompidos | restaurar o dump do §2 | **perde o que entrou depois**; último recurso |
| Perdeu o acesso ao admin | reiniciar a API: o `AUTH_ROOT_ADMIN` volta a ser Admin ativo | — |
| Chave ou token vazado | Admin → revogar (vale na hora) | leads criados trazem `tokenId`/`via` para filtrar |

## 13. MySQL real: o que já foi provado e o que falta (WP3a, 09/12/2026)

Em 18/10 o bloqueio era "não há Docker nesta máquina". Em 09/12 continua não havendo Docker, MySQL nem MariaDB —
só o `winget`. Em vez de parar, a suíte passou a rodar contra um **banco descartável** que não exige instalação:

```bash
cd apps/api && go run ./scripts/testdb -port 3391 &
TEST_DSN='root:@tcp(127.0.0.1:3391)/kalidash_test?foreign_key_checks=0' go test -count=1 ./...
```

`foreign_key_checks=0` **é obrigatório**: sem ele o schema não nasce, porque o emulador exige índice explícito na
tabela referenciada por chave estrangeira, onde o MySQL aceita a chave primária. Qualquer parâmetro desconhecido no
DSN é enviado como `SET`, então ele vai pela própria string de conexão.

**Resultado (primeira vez que esta suíte roda contra SQL de verdade): 23 testes de integração passam.** Entre eles o
ciclo do lead (qualificar, descartar e restaurar, motivo de perda, escopo `leads:own`), o gate de etapa, as
contagens e a concorrência do funil, as tarefas órfãs, por dono e de campo, a captura pública v2, o histórico, o
connect ponta a ponta e o WP4-4 inteiro (rodízio, dedup e SLA).

**O emulador achou um bug de verdade**, que a suíte com mocks não pegava: o corte da consulta de leads atrasados
usava o prazo padrão de 60 min, então um funil configurado com 30 min nunca entrava na lista. Corrigido em
`2f7605e`. É a melhor justificativa para fechar o WP3a de vez.

**7 testes falham, e nenhum é regressão.** Conferido rodando os mesmos testes num worktree do commit base
`5bc9cec`, contra o mesmo banco: falham idênticos lá. São limites do emulador, não do código:

| Teste | Causa |
|---|---|
| `CicloDoLeadAtomicoEConcorrente` | isolamento de transação: 6 chamadas concorrentes devolvem 404 onde o MySQL devolveria 409. **A atomicidade se manteve** — 1 oportunidade criada, nenhuma duplicada |
| `NewsletterList`, `NewsletterBannerMaterial` | `Scan` de `DATETIME`: o emulador devolvia `[]uint8` onde o driver entrega `time.Time` — **corrigido em 09/12** com `parseDT` tolerante em `subscribers.go` e `crm_newsletter.go` |
| `EmailAutomations`, `FunilDoWebhookAteOGanho`, `WebhookDeEntradaAssinadoEDesligado` | 500 ao criar modelo de e-mail (SQL que o emulador não suporta) |
| `SiteSessions`, `BlogSlugs` | diferenças de formato na resposta |

**Dívida técnica pós-entrega (rebaixado de bloqueio em 09/12):** como a API já opera diariamente em MySQL real em
produção, rodar a suíte num **MySQL 8** e num **MariaDB** locais (nos dois modos de DSN, sem `foreign_key_checks=0`)
fica como rede de segurança para evoluções futuras e CI — não trava o aceite atual. Quando quiser ativar, basta
instalar MariaDB (`winget install MariaDB.Server`) ou Docker e rodar o mesmo comando com `TEST_DSN`.

⚠️ **Cuidado ao rodar a integração:** com `TEST_DSN` definido, alguns testes **fazem chamadas externas de verdade**
— a Meta respondeu "User request limit reached", o Google Ads devolveu 403 e o R2 devolveu 403. Sem `TEST_DSN` isso
não acontece. Não há credencial envolvida nas chamadas que vimos, mas rode a integração num ambiente limpo, **nunca
com o `.env` real carregado**, para não consumir cota de API nem arriscar tocar o bucket.

## 12. Checklist final de "pronto" e monitoramento

- [ ] Backup feito **e restauração testada** (§2), cópia fora do servidor
- [ ] `DATA_KEY` e `SESSION_SECRET` no cofre (a primeira em dois lugares)
- [ ] Senha do banco trocada; credencial removida dos arquivos locais
- [ ] DSN sem `loc=`
- [x] MySQL/MariaDB real: WP3a rebaixado para dívida técnica pós-entrega em 09/12 (§13; API já opera em MySQL real em produção + 23 testes no banco descartável)
- [ ] Login Google funciona; Admin raiz entra; Vendedor de teste leva 403 no Blog
- [ ] `/api/leads` sem login = 401; blog público do site carregando
- [ ] Funis/tarefas e CRM sem aviso de exemplo; CPF grava e lê
- [ ] LP de teste com `kld_test_` cria lead; a chave `kld_live_` só depois
- [ ] `ALLOWED_ORIGINS` correta (✅ conferida em 09/12); `LEAD_UPSTREAM_URL` ligada quando quiser que o
      formulário do site vá para a API (o bloqueio do WP3b caiu, ver §0)
- [ ] **Acessos:** quem não é Admin nem Gestor e via o Analytics por ter `leads:read` precisa ganhar **Ver
      Analytics** (`analytics:read`) em Acessos. Desde a decisão de 30/11 o escopo é só `analytics:read`, e o
      Vendedor **deixou de ver** o Analytics — o que era o vazamento que a mudança fechou. Confira caso a caso antes
      de alguém reclamar que perdeu a tela
- [ ] **`META_GRAPH_VERSION`** no lugar de `META_ADS_GRAPH_VERSION` (o antigo ainda funciona, com aviso no log)
- [ ] **`NEXT_PUBLIC_ADMIN_ORIGINS` no projeto `kalidash-site` da Vercel: acrescentar `https://admin.kalidash.com`.**
      Hoje só há `https://kalidash-site-admin.vercel.app`, e é essa variável que monta o
      `Content-Security-Policy: frame-ancestors` de `/preview/*`. Com o domínio oficial de fora, **a pré-visualização
      do blog dentro do admin é bloqueada pelo navegador** quando a equipe usa `admin.kalidash.com`. Achado no smoke
      test de produção de 09/12 (resposta real de `GET https://www.kalidash.com/preview/blog`)
- [ ] **Rodízio e SLA (WP4-4, novo em 09/12):** nos funis que usam rodízio, confirme que há **Vendedor ativo**
      elegível — sem ninguém, o lead entra sem dono e o Gerente recebe tarefa. O SLA de primeiro contato vale 60
      minutos corridos por padrão; o valor combinado com a Carol ainda não foi confirmado
- [ ] **Envio repetido (D29):** o mesmo e-mail no mesmo projeto conectado passa a consolidar num lead só, em vez de
      criar outro. Avise a equipe: um lead que "volta" aparece marcado como retornando e não visto, não como lead novo
- [ ] R2 funcionando, se usado; prazo de retenção do IP decidido ⚠️
- [ ] `AUTH_DEV_LOGIN` e `AUTH_COOKIE_INSECURE` não definidas

**Primeiros dias:** log da API (procure `❌`, `Erro`, picos de 401/403/429/500); lista de Leads (duplicatas, leads de teste); se cada membro consegue entrar; tokens com "último uso" inesperado; datas das oportunidades (B-D1) e CPF ilegível; e-mail de teste (exige `RESEND_API_KEY`; sem domínio verificado o Resend só entrega ao dono da conta); backup diário na primeira semana.

## Pendências

- ⚠️ Decisões: domínio do admin (mesmo site da API), quem é o `AUTH_ROOT_ADMIN`, prazo do IP, manter ou não a Vercel Authentication, destino dos leads INBOUND já criados, vídeos de depoimento no R2.
- Bloqueios técnicos: **nenhum bloqueio técnico restante para entrega.** **WP3a** foi rebaixado para dívida técnica pós-entrega em 09/12 (§13, pois a API já opera em MySQL real em produção). **WP3b caiu** (D6 feito e proxy `/api/leads` usando `API_URL`).
- ⚠️ Decisão nova: o formulário do diagnóstico usa `POST /api/public/leads`, que **não tem projeto conectado** —
  então a deduplicação do D29 (mesmo e-mail no mesmo projeto) **não vale para ele**. Para o site ganhar isso, o
  formulário precisa virar um projeto conectado, ou o PO precisa estender a regra para funil + fonte.
- 🟡 A conferir: variável da URL da API no admin, rota de leitura pública do blog, formato do corpo do `connect`, nome das colunas de IP.
- A confirmar após o WP3b: captura pública, vínculos de contato/empresa/responsável, `leads:own`, Dashboard.


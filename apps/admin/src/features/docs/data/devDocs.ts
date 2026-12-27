import type { DocSection } from './types';

const API_URL = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? 'https://admin.kalidash.com';

export const DEV_DOCS: DocSection[] = [
  {
    id: 'dev-arquitetura',
    audience: 'dev',
    group: 'Fundação Técnica',
    title: 'Arquitetura do Monorepo & Fluxo de Dados',
    subtitle: 'Estrutura dos apps, cadeia de inicialização do Admin, stores reativos e roteamento dual.',
    summary: 'Visão técnica completa de apps/site, apps/admin, apps/api (Go) e apps/studio, além do ciclo de boot do Admin.',
    readingTime: '6 min',
    keywords: ['arquitetura', 'monorepo', 'go', 'vite', 'react', 'nextjs', 'prisma', 'mysql', 'vercel', 'router'],
    blocks: [
      {
        kind: 'heading',
        id: 'apps-do-monorepo',
        text: 'Estrutura dos pacotes e serviços',
      },
      {
        kind: 'table',
        caption: 'Mapa real dos workspaces em produção e desenvolvimento',
        columns: ['Diretório', 'Stack', 'Hospedagem', 'Responsabilidade'],
        rows: [
          ['apps/site', 'Next.js (App Router)', 'Vercel', 'Site público, blog, páginas de materiais, links curtos (/l/*) e formulário principal (/api/public/leads).'],
          ['apps/admin', 'Vite + React 18 + TypeScript (PWA)', 'Vercel', 'Painel operacional interno (CRM, Kanban, Tarefas, Blog, Analytics, Projetos, Docs).'],
          ['apps/api', 'Go (net/http + database/sql)', 'Easypanel / VPS', 'API única em Go conectada ao MySQL via SQL direto, workers de e-mail/HubSpot e servidor MCP.'],
          ['apps/studio', 'Prisma Schema & Studio', 'Local', 'Visualização do banco; todas as alterações de schema/SQL passam pelo fluxo oficial de migração sem reset.'],
        ],
      },
      {
        kind: 'heading',
        id: 'boot-do-admin',
        text: 'Ciclo de boot e sincronização no Admin',
      },
      {
        kind: 'prose',
        paragraphs: [
          'O ponto de entrada do Admin (src/App.tsx) aguarda a resolução de initAuth() antes de disparar qualquer chamada de domínio. Somente quando auth.status é "in" (sessão autenticada) ou "off" (API sem AUTH_API=1) a cadeia de carregamento roda em sequência:',
          'loadTeam() → initWorkflowSync() → initCrmSync() → startProjectSources() → startTaskNotifications().',
          'Cada domínio mantém estado reativo fora do React usando createStore() em src/shared/lib/store.ts, permitindo leituras e mutações otimistas com sincronização assíncrona contra a API em Go via apiFetch/request (src/shared/api/http.ts).',
        ],
      },
      {
        kind: 'heading',
        id: 'roteamento-dual',
        text: 'Roteamento dual (Hash + Pathname + Vercel rewrites)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Em src/shared/lib/router.ts, a função read() lê window.location.hash removendo #/ e faz fallback automático para window.location.pathname quando o hash está vazio. Isso permite que URLs limpas como /docs, /docs/dev-api-crm-workflow e /autorizar-agente funcionem nativamente.',
          'Em apps/admin/vercel.json, os rewrites repassam /api, /auth, /.well-known, /oauth e /connect.js para a API em Go, enquanto /autorizar-agente, /docs e /docs/:path* entregam /index.html. Rota nova da API fora desses prefixos precisa de regra nova ali e em pwaRoutes.ts.',
          'O painel mora em admin.kalidash.com. No host antigo (kalidash-site-admin.vercel.app), os redirects levam o login e a volta do Google para o domínio novo, e um script no index.html leva as outras telas junto com as preferências do navegador. /api e /connect.js continuam respondendo no host antigo, por causa de páginas conectadas que o usam.',
        ],
      },
      {
        kind: 'code',
        title: 'apps/admin/vercel.json',
        language: 'json',
        code: `{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "installCommand": "npx --yes pnpm@9.15.9 install --frozen-lockfile",
  "redirects": [
    { "source": "/auth/google/login", "has": [{ "type": "host", "value": "kalidash-site-admin.vercel.app" }], "destination": "https://admin.kalidash.com/auth/google/login", "permanent": false },
    { "source": "/auth/google/callback", "has": [{ "type": "host", "value": "kalidash-site-admin.vercel.app" }], "destination": "https://admin.kalidash.com/auth/google/callback", "permanent": false }
  ],
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://systembots-apika.rzkso2.easypanel.host/api/:path*" },
    { "source": "/auth/:path*", "destination": "https://systembots-apika.rzkso2.easypanel.host/auth/:path*" },
    { "source": "/.well-known/:path*", "destination": "https://systembots-apika.rzkso2.easypanel.host/.well-known/:path*" },
    { "source": "/oauth/:path*", "destination": "https://systembots-apika.rzkso2.easypanel.host/oauth/:path*" },
    { "source": "/connect.js", "destination": "https://systembots-apika.rzkso2.easypanel.host/connect.js" },
    { "source": "/autorizar-agente", "destination": "/index.html" },
    { "source": "/docs", "destination": "/index.html" },
    { "source": "/docs/:path*", "destination": "/index.html" }
  ]
}`,
      },
    ],
  },
  {
    id: 'dev-ambiente-deploy',
    audience: 'dev',
    group: 'Fundação Técnica',
    title: 'Setup Local, Variáveis de Ambiente e Comandos',
    subtitle: 'Como subir API + Admin localmente, rodar testes sem armadilhas e respeitar o TypeScript estrito.',
    summary: 'Checklist de comandos, variáveis críticas da API Go e do Admin, além da regra do go test em apps/api.',
    readingTime: '6 min',
    keywords: ['setup', 'env', 'dsn', 'go test', 'oxlint', 'turborepo', 'typescript', 'vite', 'deploy'],
    blocks: [
      {
        kind: 'heading',
        id: 'comandos-essenciais',
        text: 'Comandos de desenvolvimento, testes e build',
      },
      {
        kind: 'code',
        title: 'Comandos principais do repositório',
        language: 'bash',
        code: `# Instalar dependências na raiz
pnpm install

# Subir apenas o Admin (Vite)
pnpm --filter @kalidash/admin dev

# Rodar suíte de testes unitários do Admin (node --test)
pnpm --filter @kalidash/admin test

# Lint estático em arquivos alterados do Admin
pnpm --filter @kalidash/admin exec oxlint src/

# Type-check + bundle de produção do Admin
pnpm --filter @kalidash/admin build

# Testes da API em Go (sempre dentro de apps/api)
cd apps/api && go test . ./internal/...`,
      },
      {
        kind: 'callout',
        tone: 'danger',
        title: 'Nunca execute "go test ./..." dentro de apps/api',
        body: 'O diretório apps/api/scripts/ contém múltiplos utilitários avulsos com package main no mesmo pacote, o que causa falha de compilação em go test ./.... Use sempre "go test . ./internal/..." para validar o backend.',
      },
      {
        kind: 'heading',
        id: 'variaveis-ambiente',
        text: 'Variáveis de ambiente (API Go e Admin)',
      },
      {
        kind: 'table',
        caption: 'Flags e segredos principais em apps/api/.env e apps/admin/.env',
        columns: ['Variável', 'Escopo', 'Função e valores'],
        rows: [
          ['DSN', 'API Go', 'String de conexão MySQL (com ?tls=true em produção).'],
          ['PORT', 'API Go', 'Porta HTTP do servidor Go (padrão local 8080).'],
          ['DATA_KEY', 'API Go', 'Chave simétrica para criptografar documentos sensíveis (CPF) no banco.'],
          ['SESSION_SECRET', 'API Go', 'Segredo HMAC para assinar o cookie de sessão de usuário.'],
          ['AUTH_API', 'API Go', '1 ativa autenticação obrigatória e verificação de escopos.'],
          ['AUTH_DEV_LOGIN', 'API Go', '1 libera /auth/dev/login exclusivamente em requisições loopback (localhost).'],
          ['AUTH_ROOT_ADMIN', 'API Go', 'E-mail raiz que sempre retém todos os 26 escopos de ADMIN.'],
          ['AUTH_COOKIE_INSECURE', 'API Go', '1 permite cookie sem HTTPS em desenvolvimento HTTP local.'],
          ['WORKFLOW_API', 'API Go', '1 habilita rotas /api/pipelines, /api/tasks e /api/gate/check.'],
          ['CRM_API', 'API Go', '1 habilita rotas /api/crm/*, /api/tags, /api/tag-categories e (junto de AUTH_API=1) o Connect (/connect.js, /api/connect/*).'],
          ['EMAIL_AUTOMATIONS / HUBSPOT_TOKEN', 'API Go', 'EMAIL_AUTOMATIONS=1 inicia o worker de e-mails; HUBSPOT_TOKEN habilita o worker de sincronização com o HubSpot.'],
          ['ALLOWED_ORIGINS / SITE_URL', 'API Go', 'Origens permitidas por CORS e URL canônica do site para links e OAuth.'],
          ['VITE_API_URL', 'Admin', `Base URL usada por apiFetch (padrão local: http://localhost:8080; atual nesta instância: ${API_URL}).`],
        ],
      },
      {
        kind: 'heading',
        id: 'regras-typescript-turborepo',
        text: 'Regras de TypeScript e Turborepo',
      },
      {
        kind: 'prose',
        paragraphs: [
          'O apps/admin/tsconfig.app.json ativa verbatimModuleSyntax, erasableSyntaxOnly, noUnusedLocals e noUnusedParameters. Portanto, importe tipos explicitamente com "import type { ... }", evite enum ou parameter properties no construtor e remova símbolos não utilizados antes do build.',
          'Conforme AGENTS.md na raiz, antes de modificar configurações de Turborepo consulte a documentação empacotada dentro do pacote turbo instalado em node_modules e mantenha o bloco gerenciado do AGENTS.md intacto.',
        ],
      },
    ],
  },
  {
    id: 'dev-auth-permissoes',
    audience: 'dev',
    group: 'Segurança & Acesso',
    title: 'Autenticação, Sessões, Tokens e Matriz de 26 Escopos',
    subtitle: 'Sessão HMAC via Google OAuth, Dev Login local, Bearer tokens kld_live_ / kld_test_ e permissões reais.',
    summary: 'Referência completa de auth_scopes.go: presets ADMIN, MANAGER e SELLER, escopos publicáveis vs privados e auditoria.',
    readingTime: '7 min',
    keywords: ['auth', 'oauth', 'escopos', 'scopes', 'kld_live', 'token', 'bearer', 'cpf', 'lgpd', 'roles'],
    routeLink: '/configuracoes',
    routeLabel: 'Ver Chaves e Equipe',
    blocks: [
      {
        kind: 'heading',
        id: 'fluxos-autenticacao',
        text: 'Sessão do usuário vs Bearer Token de integração',
      },
      {
        kind: 'prose',
        paragraphs: [
          'A API suporta duas formas principais de autenticação quando AUTH_API=1: (1) cookie de sessão assinado com SESSION_SECRET obtido pelo fluxo Google OAuth (/auth/google/*) ou pelo atalho local (/auth/dev/login quando AUTH_DEV_LOGIN=1 em localhost), e (2) tokens de integração no cabeçalho Authorization: Bearer kld_live_... (ou kld_test_...).',
          'Cada token armazena um conjunto explícito de escopos. Escopos marcados como publicáveis (forms:write e analytics:write) permitem uso em código client-side de landing pages sem expor leitura de leads ou dados do CRM.',
        ],
      },
      {
        kind: 'heading',
        id: 'matriz-escopos',
        text: 'Matriz completa dos 26 escopos (apps/api/auth_scopes.go)',
      },
      {
        kind: 'table',
        caption: 'Distribuição oficial por papel em DefaultScopesForRole',
        columns: ['Escopo', 'Categoria', 'Papéis com acesso padrão', 'Finalidade'],
        rows: [
          ['leads:own / leads:read / leads:write / leads:origin', 'CRM Leads', 'SELLER (own) • MANAGER, ADMIN (todos)', 'Leitura/edição restrita ao dono (own) ou global e alteração de origem.'],
          ['opportunities:own', 'Oportunidades', 'SELLER • MANAGER • ADMIN', 'Permite atuar nas próprias oportunidades atribuídas (ownerId).'],
          ['people:read / people:write', 'Pessoas & Empresas', 'SELLER • MANAGER • ADMIN', 'Consultar e manter cadastros de pessoas, empresas e vínculos.'],
          ['people:document', 'LGPD / Documentos', 'MANAGER • ADMIN', 'Revelar CPF completo criptografado com DATA_KEY (gera log de auditoria).'],
          ['history:read / history:write', 'Histórico', 'SELLER • MANAGER • ADMIN', 'Ler timeline unificada de eventos e gravar notas/registros.'],
          ['pipelines:read / pipelines:manage', 'Workflow', 'read: todos • manage: MANAGER, ADMIN', 'Ler funis vs criar/editar etapas, gates, tags e categorias.'],
          ['tasks:read / tasks:write', 'Tarefas', 'SELLER • MANAGER • ADMIN', 'Listar, criar, concluir e atualizar prazos de tarefas.'],
          ['emails:send', 'Comunicação', 'SELLER • MANAGER • ADMIN', 'Enviar e-mails transacionais ou testes a partir do Admin.'],
          ['blog:read / blog:write', 'Conteúdo', 'MANAGER • ADMIN', 'Acessar, criar, editar e publicar posts e materiais no site.'],
          ['analytics:read / ads:read', 'Métricas', 'MANAGER • ADMIN', 'Consultar GA4 (/api/site-metrics), gastos Meta/Google Ads e sessões.'],
          ['forms:write / analytics:write', 'Ingestão pública', 'MANAGER • ADMIN (publicável em token)', 'Enviar leads em /api/connect/leads e registrar eventos/visitas via script.'],
          ['automations:manage / mcp:use / keys:manage', 'Plataforma', 'MANAGER • ADMIN', 'Gerir automações, chamar /api/mcp e criar/revogar tokens de API.'],
          ['team:read / team:manage', 'Equipe', 'read: todos • manage: ADMIN', 'Listar membros vs convidar, alterar papel e gerenciar equipe.'],
        ],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Escopos "own" (SELLER)',
        body: 'Quando um usuário possui apenas leads:own ou opportunities:own (sem leads:read), o backend filtra listagens e bloqueia edição de registros cujo responsável (ownerId) seja outro membro.',
      },
    ],
  },
  {
    id: 'dev-api-crm-workflow',
    audience: 'dev',
    group: 'APIs & Contratos',
    title: 'Referência Completa da API (CRM, Funis, Tarefas e Tags)',
    subtitle: 'Todos os endpoints registrados em apps/api/main.go, contratos de resposta 409 e invariantes de negócio.',
    summary: 'Catálogo de rotas HTTP para Oportunidades, Workflow/Pipelines, CRM v2 (Pessoas, Empresas, Leads, Tags) e exemplos curl.',
    readingTime: '8 min',
    keywords: ['api', 'endpoints', 'pipelines', 'tasks', 'gate', 'crm', 'tags', 'tag-categories', '409', 'hard=1'],
    blocks: [
      {
        kind: 'heading',
        id: 'endpoints-crm-workflow',
        text: 'Endpoints de Oportunidades, Workflow e CRM v2',
      },
      {
        kind: 'table',
        caption: 'Rotas reais registradas no mux em apps/api/main.go',
        columns: ['Métodos e Rota', 'Feature Flag', 'Comportamento / Observações'],
        rows: [
          ['GET / POST / PUT /api/leads', 'Core', 'Lista, cria e atualiza Oportunidades (value DECIMAL(14,2), stage, priority, tags, ownerId, companyId).'],
          ['POST /api/leads/move', 'Core', 'Move oportunidade entre etapas; grava wonAt ao entrar em etapa GANHA e retorna HTTP 409 se houver Gate bloqueando.'],
          ['GET / POST /api/leads/notes', 'Core', 'Notas internas vinculadas à oportunidade.'],
          ['POST /api/emails/send • /api/emails/test', 'Core', 'Disparo real ou e-mail de validação pela API configurada.'],
          ['GET / POST /api/pipelines', 'WORKFLOW_API=1', 'Lista pipelines + etapas ou cria nova pipeline personalizada.'],
          ['GET / PUT / DELETE /api/pipelines/{id}', 'WORKFLOW_API=1', 'Atualiza funil/etapas ou arquiva; passe ?hard=1 para exclusão permanente de pipelines não-default vazias.'],
          ['GET / POST /api/tasks • PUT / DELETE /api/tasks/{id}', 'WORKFLOW_API=1', 'CRUD de tarefas operacionais e vínculo com etapa/oportunidade/responsável.'],
          ['POST /api/gate/check', 'WORKFLOW_API=1', 'Valida pré-requisitos (ENTER / EXIT) antes de mover uma oportunidade de etapa.'],
          ['GET / POST / PUT /api/crm/people', 'CRM_API=1', 'CRUD de Pessoas com criptografia de CPF e máscara automática conforme permissão.'],
          ['GET / POST / PUT /api/crm/companies', 'CRM_API=1', 'CRUD de Empresas, status REVIEW (sem CNPJ) e vínculo bidirecional com Pessoas.'],
          ['GET / POST / PUT /api/crm/leads', 'CRM_API=1', 'Fila de Leads em pré-qualificação (descarte com motivo e restauração).'],
          ['POST /api/crm/leads/{id}/qualify', 'CRM_API=1', 'Converte Lead em Oportunidade na 1ª etapa OPEN da pipeline preservando tarefas e histórico.'],
          ['GET / POST /api/crm/history', 'CRM_API=1', 'Timeline unificada de eventos do CRM.'],
          ['GET / POST /api/tags • DELETE /api/tags/{id}', 'CRM_API=1', 'Catálogo unificado de tags e renomeação/limpeza.'],
          ['GET / POST /api/tag-categories • PUT / DELETE /api/tag-categories/{id}', 'CRM_API=1', 'Categorias estilo Notion (icone, bgColor, textColor, borderColor, rounded, fontSize).'],
        ],
      },
      {
        kind: 'heading',
        id: 'invariantes-servidor',
        text: 'Invariantes protegidos pelo servidor Go',
      },
      {
        kind: 'checklist',
        items: [
          {
            label: 'Proteção da pipeline Q4 (isDefault: true)',
            detail: 'O backend recusa arquivamento/exclusão da pipeline marcada isDefault=true e garante que ela sempre possua ao menos uma etapa com kind="LEAD".',
          },
          {
            label: 'Bloqueio de Gate retorna HTTP 409 Conflict',
            detail: 'Ao tentar mover uma oportunidade entrando ou saindo de etapa com gate ENTER/EXIT pendente, o servidor devolve 409 com a lista exata de requisitos pendentes.',
          },
          {
            label: 'Cálculo de Valor ganho no servidor/Admin',
            detail: 'Apenas oportunidades cujo estágio final tem kind="WON" (Ganha) entram no acumulado de receita fechada, filtradas pela data wonAt.',
          },
        ],
      },
      {
        kind: 'code',
        title: 'Exemplos práticos com curl',
        language: 'bash',
        code: `# 1. Listar pipelines e etapas configuradas
curl -s "${API_URL}/api/pipelines" \\
  -H "Authorization: Bearer SEU_TOKEN_PRIVADO"

# 2. Mover oportunidade (pode retornar 409 se houver gate ENTER/EXIT)
curl -i -X POST "${API_URL}/api/leads/move" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer SEU_TOKEN_PRIVADO" \\
  -d '{"id":"opp-123","stage":"q4:proposta"}'

# 3. Excluir permanentemente uma pipeline personalizada vazia (não funciona em isDefault)
curl -i -X DELETE "${API_URL}/api/pipelines/minha-pipeline?hard=1" \\
  -H "Authorization: Bearer SEU_TOKEN_PRIVADO"`,
      },
    ],
  },
  {
    id: 'dev-connect-captura',
    audience: 'dev',
    group: 'APIs & Contratos',
    title: 'Captura de Leads: connect.js, /api/connect/leads e /api/public/leads',
    subtitle: 'Como integrar formulários do site principal ou de landing pages externas enviando UTMs e campos personalizados.',
    summary: 'Contrato exato de apps/api/connect_ingest.go, regex e limites de customFields, idempotência por event_id e honeypot.',
    readingTime: '7 min',
    keywords: ['connect.js', 'connect', 'public/leads', 'campos personalizados', 'customfields', 'utm', 'event_id', 'honeypot', 'forms:write'],
    routeLink: '/projetos',
    routeLabel: 'Ver Projetos Conectados',
    blocks: [
      {
        kind: 'heading',
        id: 'public-vs-connect',
        text: 'Quando usar /api/public/leads vs /api/connect/leads',
      },
      {
        kind: 'table',
        caption: 'Diferença entre os dois pontos de entrada públicos',
        columns: ['Aspecto', 'POST /api/public/leads', 'POST /api/connect/leads (+ connect.js)'],
        rows: [
          ['Uso indicado', 'Formulário oficial do site principal (kalidash.com / apps/site).', 'Landing pages externas, subdomínios, microsites e Projetos Conectados.'],
          ['Autenticação', 'Pública sem token (protegida por rate-limit 5 req/min/IP e honeypot).', 'Bearer Token (kld_live_... ou kld_test_...) com escopo publicável forms:write.'],
          ['Destino no funil', 'Sempre resolve dinamicamente a 1ª etapa LEAD da pipeline isDefault=true (Q4).', 'Pipeline/etapa configurada no Projeto Conectado ou fallback na pipeline padrão.'],
          ['Campos extras', 'Campos padrão do formulário institucional.', 'Aceita até 25 campos personalizados arbitrários no objeto lead (customFields).'],
        ],
      },
      {
        kind: 'heading',
        id: 'regras-campos-personalizados',
        text: 'Regras de Campos Personalizados (extractConnectCustomFields)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Em apps/api/connect_ingest.go, qualquer propriedade extra dentro do objeto lead que não pertença à lista reservada de campos nativos é validada e salva automaticamente como campo personalizado do projeto conectado, ficando visível no Inspetor em Pipelines → Campos personalizados.',
        ],
      },
      {
        kind: 'checklist',
        title: 'Restrições exatas validadas pelo backend',
        items: [
          {
            label: 'Formato do nome da chave: ^[a-zA-Z0-9_]{1,40}$',
            detail: 'Use apenas letras, números e underline (ex.: faturamento_mensal, tamanho_equipe). Chaves fora do padrão são descartadas.',
          },
          {
            label: 'Limites por requisição: até 25 chaves e 255 caracteres',
            detail: 'Máximo de 25 campos personalizados por envio; valores string são normalizados/truncados em 255 caracteres.',
          },
          {
            label: 'Chaves reservadas (viram campos nativos, não customFields)',
            detail: 'name, nome, email, phone, telefone, whatsapp, company, empresa, role, cargo, message, mensagem, notes, observacoes, source, origem, pipelineId, stage, cnpj e cpf.',
          },
          {
            label: 'Anti-spam e idempotência',
            detail: 'Mantenha o campo "website" sempre vazio (se vier preenchido, o backend descarta silenciosamente como honeypot) e envie um "event_id" único por submissão para evitar duplicidade em retries.',
          },
        ],
      },
      {
        kind: 'code',
        title: '1. Instalação rápida do script connect.js em Landing Pages',
        language: 'html',
        code: `<script
  src="${API_URL}/connect.js"
  data-key="kld_live_SUA_CHAVE_PUBLICAVEL_FORMS_WRITE"
  defer
></script>`,
      },
      {
        kind: 'code',
        title: '2. Envio direto via fetch para POST /api/connect/leads (com campos personalizados)',
        language: 'ts',
        code: `await fetch('${API_URL}/api/connect/leads', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer kld_live_SUA_CHAVE_PUBLICAVEL',
  },
  body: JSON.stringify({
    form: 'lp-diagnostico-q4',
    event_id: crypto.randomUUID(),
    website: '', // honeypot: sempre vazio em usuários reais
    lead: {
      name: 'Mariana Souza',
      email: 'mariana@empresa.com.br',
      phone: '+55 11 99999-0000',
      company: 'Studio Horizonte',
      faturamento_mensal: '100k_300k',
      segmento_atuacao: 'SaaS B2B',
      urgency_score: 'alta',
    },
    attribution: {
      utm_source: 'meta',
      utm_medium: 'cpc',
      utm_campaign: 'captacao_q4',
      landing_page: window.location.href,
    },
  }),
});`,
      },
    ],
  },
  {
    id: 'dev-mcp-automacoes',
    audience: 'dev',
    group: 'Extensibilidade & Qualidade',
    title: 'MCP Server, Agentes IA, Automações e Padrões de UI/Testes',
    subtitle: 'Integração de agentes via /api/mcp, OAuth de consentimento, workers assíncronos e guardrails de frontend.',
    summary: 'Como conectar clientes MCP ao Kalidash, como os workers de e-mail/HubSpot funcionam e regras que impedem quebras nos testes do Admin.',
    readingTime: '6 min',
    keywords: ['mcp', 'oauth', 'autorizar-agente', 'workers', 'email_automations', 'hubspot', 'badges.test.ts', 'scroll', 'colorpicker'],
    blocks: [
      {
        kind: 'heading',
        id: 'mcp-e-oauth-agentes',
        text: 'Servidor MCP (/api/mcp) e consentimento /autorizar-agente',
      },
      {
        kind: 'prose',
        paragraphs: [
          'A API em Go expõe o endpoint /api/mcp quando AUTH_API=1. Para executar qualquer ferramenta MCP, a credencial (token de agente emitido via OAuth ou token manual) precisa obrigatoriamente do escopo mcp:use somado ao escopo específico da ação solicitada (ex.: leads:read, people:write, pipelines:read).',
          'Quando um cliente MCP inicia o fluxo OAuth e o usuário ainda não está logado no Admin, o App.tsx salva os query parameters pendentes em sessionStorage (OAUTH_PENDING_KEY) e redireciona de volta para /autorizar-agente logo após a conclusão do login com Google.',
          'As ferramentas (122) ficam em apps/api/mcp_tools_*.go e são montadas com o kit de mcp_kit.go: api() é uma chamada só a uma rota; merge() lê o registro, troca só os campos enviados e grava o registro inteiro (os PUT do Kalidash substituem tudo); pageable() pagina aqui as rotas que devolvem a lista inteira (total, items, nextOffset). Toda ferramenta chama a rota da tela por dentro, com a mesma pessoa, então valem o escopo da rota, os escopos "só os dele", o gate de etapa e o motivo de perda.',
          'Edições de lead, pessoa, empresa e oportunidade feitas pelo agente entram no histórico pelo servidor (mcpWriteChange), com o nome do agente ("Claude · Fulano"); o CPF nunca vai em texto. Ferramentas que apagam ou desfazem saem com destructiveHint e as que saem do Kalidash (e-mail, newsletter, publicação) com openWorldHint: o cliente MCP pede confirmação antes. Equipe e permissões, tokens, projetos conectados e conexões MCP não viram ferramenta (administração de acesso fica com pessoas).',
          'Um agente conectado por OAuth herda os escopos leads:own e opportunities:own da pessoa que aprovou; Member.PersonID guarda essa pessoa e Member.Self() é quem conta como dono dos registros.',
        ],
      },
      {
        kind: 'heading',
        id: 'formularios-do-site-dev',
        text: 'Formulários do site (internal/siteforms)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'O catálogo fica em apps/api/internal/siteforms/catalog.go (diagnostico, newsletter, material-codigo, material). Cada Definition diz o grupo (lugar do site), os campos Core (o envio confere e eles não saem), se aceita perguntas novas (AllowCustom) e se as etapas são editáveis (StepsEditable, de 1 a MaxSteps = 6). Formulários criados no admin têm Base "material" e Removable.',
          'Rotas: GET/POST /api/forms, GET/PUT/DELETE /api/forms/{id} e GET /api/public/forms/{id} (o site lê esta). O site repete os padrões em apps/site/src/lib/siteForms.ts para quando a API não responde.',
          'Respostas: nos leads vão em answers (aparecem em "Respostas do formulário"); na newsletter, na coluna NewsletterSignup.answers (JSON), criada no boot por EnsureSubscriberSchema. Não chegam às automações nem ao HubSpot.',
          'Regra de pular (stored.Skip: "", "full", "contact"): o site manda só o passe do visitante para /api/leads; a API completa os dados e marca o lead como Reused. Lead Reused de um e-mail que já existe não dispara lead.criado nem entra na fila do HubSpot.',
          'No MCP: listar_formularios, ver_formulario, criar_formulario, editar_formulario (etapas, pular, nome), restaurar_formulario; criar_material e editar_material aceitam formId.',
        ],
      },
      {
        kind: 'checklist',
        title: 'Cuidados no blog e no site',
        items: [
          {
            label: 'Artigo com HTML rico não passa pelo editor de blocos',
            detail: 'Blog.tsx detecta o HTML rico (RICH_HTML_RE) em artigo sem bodyJson e, enquanto o texto não muda, salva o body original e não envia bodyJson. A API não tem histórico de versões de artigo.',
          },
          {
            label: 'Sem <script> direto no layout raiz',
            detail: 'Scripts de antes da pintura entram por components/PrePaintScripts.tsx (useServerInsertedHTML). Como <script> no layout, o React acusa erro no console quando o layout é montado no navegador (páginas 404).',
          },
          {
            label: 'SITE_TRACK_OFF=1 no site local',
            detail: 'Com o site local lendo a API de produção, /api/track responde 204 e não grava sessões de teste.',
          },
        ],
      },
      {
        kind: 'heading',
        id: 'workers-automacoes',
        text: 'Workers de background: E-mails e HubSpot',
      },
      {
        kind: 'table',
        caption: 'Serviços assíncronos iniciados no boot de apps/api/main.go',
        columns: ['Variável', 'Worker', 'Função'],
        rows: [
          ['EMAIL_AUTOMATIONS=1', 'Automação de E-mails + Resend', 'Processa sequências configuradas na aba Automações ao detectar eventos de entrada/etapa no funil.'],
          ['HUBSPOT_TOKEN', 'Sync HubSpot', 'Executa sincronização periódica/reativa de contatos e deals quando o token do HubSpot está configurado no ambiente.'],
        ],
      },
      {
        kind: 'heading',
        id: 'contratos-ui-e-testes',
        text: 'Contratos obrigatórios de UI e testes no Admin',
      },
      {
        kind: 'checklist',
        title: 'Guardrails verificados por testes automatizados',
        items: [
          {
            label: 'badges.test.ts: proibição de selos artesanais fora de badges.tsx / TagChip.tsx',
            detail: 'Nunca utilize o componente genérico Badge nem classes isoladas "badge", "badge-*" ou "tag" ou atributo data-cat fora dos dois arquivos donos. Use StatusBadge, LabelBadge, StageBadge ou classes com prefixo próprio do módulo.',
          },
          {
            label: 'GlobalScrollLight (src/shared/components/GlobalScrollLight.tsx)',
            detail: 'Todos os contêineres roláveis do app recebem automaticamente o trilho minimalista de luz (1px × 4px, cortado em 0.25px nas extremidades), respeitando prefers-contrast: more.',
          },
          {
            label: 'ColorPicker unificado (src/shared/components/ColorPicker.tsx)',
            detail: 'Evite inputs color nativos do navegador; use o ColorPicker com espectro HSV, slider de matiz, presets e suporte opcional a cor transparente.',
          },
          {
            label: 'Tema Claro/Escuro e transições CSS',
            detail: 'Use sempre tokens CSS (--bg-app, --bg-surface, --bg-surface-hover, --border-subtle, --text-primary, --text-secondary, --text-muted, --accent) para garantir legibilidade nos dois modos, e declare apenas propriedades explícitas em transition (jamais transition: all).',
          },
        ],
      },
    ],
  },
];

# PWA do admin

Configuração em `apps/admin/vite.config.ts` (vite-plugin-pwa, Workbox). Só existe no build de produção; em `npm run dev` o service worker fica desligado (use `PWA_DEV=1 npm run dev` para testá-lo; ele só funciona na porta em que foi registrado, B-F6).

## Instalar
Chrome/Edge (desktop e Android): menu > "Instalar Kalidash" (exige HTTPS em produção). iOS: Compartilhar > "Adicionar à Tela de Início". Abre em janela própria (`display: standalone`), escopo `/`. Instale a partir de `https://admin.kalidash.com`: sair desse endereço dentro do app faz o Chrome mostrar uma barra com a URL.

## Endereço único (26/12/2026)
O login começa e termina em `admin.kalidash.com`. No host antigo (`kalidash-site-admin.vercel.app`), os `redirects` do `vercel.json` levam `/auth/google/login` e `/auth/google/callback` para o domínio novo, e um script no `index.html` leva as outras telas, com as preferências do navegador, uma vez. `/api` e `/connect.js` continuam respondendo no host antigo, porque páginas conectadas podem usá-lo.

## No celular
Até 768 px, a navegação é a barra de baixo (`shared/components/MobileDock.tsx`): Dashboard, Leads, Oportunidades, Tarefas e Menu. A faixa do sistema segue o tema (`shared/lib/theme.ts`): branca no claro, `#111111` no escuro. No iPhone, um app instalado antes pode guardar a cor antiga até ser removido e instalado de novo.

## Atualizar
Versão nova não troca sozinha: aparece o aviso "Há uma versão nova do Kalidash" com o botão **Atualizar** (recarrega a página; salve o que estiver editando antes). A aba aberta procura versão nova a cada hora e a cada navegação.

## O que é cacheado
Só o app shell e os assets estáticos gerados no build (precache: HTML, JS, CSS, fontes, ícones, manifesto). Rotas profundas sem rede abrem o `index.html` (SPA). O chunk do editor de e-mail (`Emails-*`) não é pré-cacheado: a tela de e-mails não abre offline.

As rotas que o `vercel.json` repassa à API (`/api/`, `/auth/`, `/oauth/`, `/.well-known/` e `/connect.js`) nunca abrem o `index.html`. A lista fica em `apps/admin/pwaRoutes.ts`, e `tests/pwaRoutes.test.ts` confere que toda rota repassada à API está nela. Uma rota fora da lista abre "Não existe nada em …" no navegador de quem já tem o admin instalado. Foi o que aconteceu com o `/oauth/authorize` do conector MCP em 01/12.

## O que nunca é cacheado
Qualquer resposta de outra origem (a API em Go) e de `/api/*` e `/auth/*`: regra `NetworkOnly`. Nenhum dado de CRM, sessão ou token entra no Cache Storage. No logout, `clearUserCaches()` apaga qualquer cache que não seja o precache.

## Offline
Sem rede o app mostra a última interface carregada e uma faixa "Sem conexão"; os dados do CRM não carregam. A faixa depende do `navigator.onLine`.

## Servidor inalcançável (decisão D26)
Depois que esta instalação vê a API responder `/auth/me` com o login ligado (200 ou 401), um indicador local (`kalidash.auth.configured.v1`) fica salvo. Se depois o servidor não responder (rede fora do ar ou 5xx), o app mostra "Sem conexão com o servidor" com o botão "Tentar de novo" e não entra na área logada nem em modo de exemplo. O modo de exemplo só vale quando a API nunca respondeu com login (desenvolvimento) ou a rota `/auth/me` não existe (404). Limite: num navegador que nunca viu o login ligado, o servidor fora do ar ainda cai no modo de exemplo. A decisão fica em `src/lib/authDecision.ts`.

/* Endereços do admin que pertencem à API, não ao app: o vercel.json repassa cada um à API em Go. O service worker do
 * PWA não pode responder a eles com o index.html. Foi o que aconteceu em 01/12: o /oauth/authorize passou a ir pela
 * Vercel até a API, mas no navegador de quem já tinha o admin instalado o service worker abria o app, que mostrava
 * "Não existe nada em /oauth/authorize", e o claude.ai nunca chegava à tela de consentimento.
 *
 * O Workbox compara caminho + busca (?client_id=…), por isso o fim de /connect.js aceita "?" além do fim da linha.
 * tests/pwaRoutes.test.ts confere que toda rota que o vercel.json manda para a API está aqui. */
export const API_PATHS: RegExp[] = [
  /^\/api\//,
  /^\/auth\//,
  /^\/oauth\//,
  /^\/\.well-known\//,
  /^\/connect\.js(\?|$)/,
];

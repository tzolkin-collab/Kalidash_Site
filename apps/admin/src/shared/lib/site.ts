// URL pública do site (Next). As rotas /preview/* dele são embutidas num iframe aqui no admin, e é daqui que sai o
// endereço dos links de campanha e do link curto (/l/<código>), que a equipe publica.
// VITE_SITE_URL é variável de BUILD do Vite: mudar na Vercel só vale no próximo rebuild do admin.
// O padrão é o domínio oficial; `http://localhost:3000` vale só quando se roda o site junto, em desenvolvimento.
const DEV_SITE = 'http://localhost:3000';
export const SITE_URL: string = (
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_SITE_URL)
  || (import.meta.env?.DEV ? DEV_SITE : 'https://www.kalidash.com')
).replace(/\/$/, '');
export const SITE_ORIGIN: string = new URL(SITE_URL).origin;

/**
 * Converte URLs relativas (ex.: /kalidash-hero-sculpture.png) na URL absoluta apontando para o site (Next),
 * para que imagens de template e assets públicos do site carreguem corretamente no admin.
 */
export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${SITE_URL}${trimmed}`;
  }
  return trimmed;
}


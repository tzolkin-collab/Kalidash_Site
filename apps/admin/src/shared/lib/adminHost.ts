// O painel responde em dois endereços da Vercel, mas o certo é um só. O login guarda o cookie no endereço em que a
// pessoa está; chamando a API pelo outro, o cookie não vai junto, e o app instalado mostra a barra preta do Chrome
// ("você saiu deste app"). Por isso a API é sempre chamada pelo próprio endereço oficial, que a repassa (vercel.json).
// Quem abre o antigo é levado ao oficial pelo index.html e pelos redirects do vercel.json.
export const ADMIN_HOST = 'admin.kalidash.com';
export const OLD_ADMIN_HOST = 'kalidash-site-admin.vercel.app';

/** Base da API: no endereço oficial, ele mesmo; nos demais (local, prévias), o que veio no build. */
export const apiBase = (hostname: string | undefined, configured: string | undefined): string =>
  hostname === ADMIN_HOST ? `https://${ADMIN_HOST}` : configured ?? 'http://localhost:8080';

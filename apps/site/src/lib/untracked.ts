/* Rotas fora do rastreio e do aviso de privacidade: /preview (a pré-visualização embutida no admin) e /admin. Quem
 * edita no admin não entra em audiência de remarketing, não é gravado pelo Clarity e não vê o aviso de cookies. */
export const UNTRACKED_PATHS = ["/preview", "/admin"] as const;

export const isUntracked = (pathname: string) => UNTRACKED_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

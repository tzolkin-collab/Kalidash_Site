/* Passe do visitante (03/12): depois de qualquer formulário enviado, a API devolve um passe aleatório (apps/api/
 * site_visitor.go) que fica neste navegador. Com ele, um material cujo formulário tem a regra "quem já deixou os dados
 * não preenche de novo" ligada (admin > Formulários) abre sem pedir tudo outra vez: o site envia só o passe e a API
 * completa o pedido com os dados que já tem. O passe não carrega nome, e-mail nem telefone. */

const KEY = "kalidash-visitante";

export function getVisitorPass(): string {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

/** Guarda o passe que veio na resposta de um envio (campo `visitor`). */
export function saveVisitorPass(out: unknown): void {
  const token = out && typeof out === "object" ? (out as { visitor?: unknown }).visitor : "";
  if (typeof token !== "string" || token.length < 32) return;
  try {
    localStorage.setItem(KEY, token);
  } catch {
    /* sem armazenamento: a pessoa só preenche de novo */
  }
}

export function clearVisitorPass(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nada a limpar */
  }
}

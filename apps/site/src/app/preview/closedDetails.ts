/* O rascunho que o admin manda é o HTML cru do editor, sem passar pelo filtro do servidor
 * (lib/sanitizeHtml.ts), que é quem tira o atributo `open` dos <details>. O editor de blocos sempre exporta
 * `<details open>` (é como ele guarda o item aberto na tela), então, sem isto, a pré-visualização mostrava as
 * perguntas abertas e o site as mostrava fechadas — o contrário do que foi pedido na call de 04/12
 * ("a pessoa só vê a resposta da dúvida dela"). Aqui a prévia fecha os mesmos itens que o site fecha. */
export function closeDetails(html: string): string {
  return html.replace(/<details\b[^>]*>/gi, (tag) => tag.replace(/\s+open(\s*=\s*("[^"]*"|'[^']*'|[^\s>]*))?/gi, ""));
}

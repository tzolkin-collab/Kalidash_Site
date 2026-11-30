import monthlyEditionHTML from '../templates/edicao-mensal.html?raw';

// Modelo da edição mensal da newsletter (templates/edicao-mensal.html, guia em docs/newsletter/README.md).
// No arquivo as variáveis estão no formato do Kalidash/Resend; para o HubSpot, trocamos pelas dele.

export const MONTHLY_EDITION_HTML = monthlyEditionHTML;

const HUBSPOT_VARS: [string, string][] = [
  ['{{primeiro_nome}}', '{{ contact.firstname }}'],
  ['{{{RESEND_UNSUBSCRIBE_URL}}}', '{{ unsubscribe_link }}'],
];

/** O modelo com as variáveis do HubSpot (primeiro nome do contato e link de descadastro). */
export function monthlyEditionForHubspot(html = MONTHLY_EDITION_HTML): string {
  return HUBSPOT_VARS.reduce((s, [from, to]) => s.split(from).join(to), html);
}

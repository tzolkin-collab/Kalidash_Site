// Respostas do formulário do site guardadas no lead (customData.formAnswers, gravado por apps/api/public_leads.go):
// cada pergunta além de nome, e-mail e WhatsApp com a resposta dela. Leads antigos só têm o texto em "Mensagem".

export type FormAnswer = { key?: string; label: string; value: string };

export function formAnswersOf(customData: Record<string, unknown> | undefined): FormAnswer[] {
  const raw = customData?.formAnswers;
  if (!Array.isArray(raw)) return [];
  const out: FormAnswer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { key, label, value } = item as Record<string, unknown>;
    if (typeof label !== 'string' || typeof value !== 'string' || !label.trim() || !value.trim()) continue;
    out.push({ key: typeof key === 'string' ? key : undefined, label: label.trim(), value: value.trim() });
  }
  return out;
}

/** O lead abriu um material sem preencher o formulário de novo (regra de pular em Formulários). */
export const reusedForm = (customData: Record<string, unknown> | undefined) => customData?.formReused === true;

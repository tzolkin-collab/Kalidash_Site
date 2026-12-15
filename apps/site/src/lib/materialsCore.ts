/* Núcleo dos materiais, sem dependências (o node --test de test-unit/ importa direto). O resto de lib/materials.ts
 * fala com a API e não entra aqui. */

/** Textos da tela que pede os dados antes de abrir o material. */
export type GateTexts = { title: string; text: string; button: string };

/**
 * Textos da tela de acesso de um material. Desde 04/12/2026 não existe mais tela de código: a tela que a pessoa vê é
 * a do formulário, e cada material pode ter o título, o texto e o botão dele (admin > Materiais > Entrega). Em
 * branco, valem os do formulário escolhido (admin > Formulários).
 */
export function materialGateTexts(
  material: { gateTitle?: string | null; gateText?: string | null; buttonLabel?: string | null },
  fromForm: GateTexts,
): GateTexts {
  const own = (v: string | null | undefined) => (typeof v === "string" ? v.trim() : "");
  return {
    title: own(material.gateTitle) || fromForm.title,
    text: own(material.gateText) || fromForm.text,
    button: own(material.buttonLabel) || fromForm.button,
  };
}

/**
 * Capa sem fundo (PNG/WebP com transparência, como a mockup de um e-book): o site mostra a imagem inteira sobre um
 * fundo claro, em vez de recortá-la em 16:9 e cortar o produto. "cover" é o comportamento de sempre.
 */
export const coverFit = (material: { coverTransparent?: boolean }): "contain" | "cover" =>
  material.coverTransparent ? "contain" : "cover";

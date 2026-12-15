// Tela de acesso de um material: a que pede nome, e-mail e WhatsApp antes de abrir. Desde 04/12/2026 não existe mais
// tela de código (o código vai no link e só rastreia a origem), e cada material pode ter o título, o texto e o botão
// dele. Sem dependências: o node --test de tests/ importa direto.

export type GateTexts = { title: string; text: string; button: string };

/** Os textos do formulário "Material" (apps/api/internal/siteforms/catalog.go), para quando a API não respondeu. */
export const GATE_FALLBACK: GateTexts = {
  title: 'Preencha para abrir o material',
  text: 'Deixe seus dados e o material abre na hora, aqui mesmo.',
  button: 'Abrir o material',
};

/**
 * O que o site mostra quando o material não tem texto próprio: os textos do formulário escolhido (admin >
 * Formulários). Vira o placeholder dos campos no editor, para a pessoa ver o que vale se deixar em branco.
 */
export function gatePlaceholders(formTexts?: Record<string, string> | null): GateTexts {
  const t = (k: string, fallback: string) => {
    const v = formTexts?.[k];
    return typeof v === 'string' && v.trim() ? v.trim() : fallback;
  };
  return {
    title: t('title', GATE_FALLBACK.title),
    text: t('text', GATE_FALLBACK.text),
    button: t('submit', GATE_FALLBACK.button),
  };
}

/**
 * Imagem que pode vir sem fundo (transparência): PNG, WebP, AVIF, GIF e SVG. JPG nunca tem. Serve para já sugerir
 * "capa sem fundo" quando a pessoa escolhe uma mockup de e-book em PNG. Aceita o tipo MIME ("image/png"), o nome do
 * arquivo ou o endereço dele.
 */
export function mayBeTransparent(fileNameOrType: string | null | undefined): boolean {
  const s = (fileNameOrType ?? '').split(/[?#]/)[0].trim().toLowerCase();
  return /[./](png|webp|avif|gif|svg(\+xml)?)$/.test(s);
}

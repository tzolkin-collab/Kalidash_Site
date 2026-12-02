/* Núcleo dos textos do blog, sem dependências (o node --test de test-unit/ importa direto). Os padrões repetem
 * apps/api/internal/blog/texts.go; test-unit/blogTexts.test.ts compara com apps/api/internal/blog/testdata/texts.json,
 * que o Go gera e confere. */

export type BlogTexts = {
  filterAll: string;
  readMore: string;
  defaultAuthor: string;
  emptyTitle: string;
  emptyText: string;
  emptyCategoryTitle: string;
  emptyCategoryText: string;
  backLabel: string;
  defaultCategory: string;
  authorRole: string;
  /** "{min}" vira o número de minutos */
  readingTime: string;
  updatedPrefix: string;
  showShare: boolean;
  conversionEnabled: boolean;
  conversionEyebrow: string;
  conversionTitle: string;
  conversionText: string;
  conversionPrimaryLabel: string;
  conversionPrimaryHref: string;
  conversionSecondaryEnabled: boolean;
  conversionSecondaryLabel: string;
  conversionSecondaryHref: string;
  relatedEnabled: boolean;
  relatedEyebrow: string;
  relatedTitle: string;
  relatedReadMore: string;
  relatedCount: number;
  materialFallbackButton: string;
  /** "{titulo}" vira o título do bloco "Material gratuito" */
  materialFallbackDone: string;
  /** "{material}" vira o título do material */
  materialOpenLabel: string;
};

export const DEFAULT_BLOG_TEXTS: BlogTexts = {
  filterAll: "Todos",
  readMore: "Ler artigo",
  defaultAuthor: "Equipe Kalidash",
  emptyTitle: "Os primeiros artigos estão a caminho.",
  emptyText: "Nenhum artigo publicado ainda — volte em breve.",
  emptyCategoryTitle: "Ainda não há conteúdo nesta categoria.",
  emptyCategoryText: "Veja todos os conteúdos do blog ou volte em breve.",
  backLabel: "Voltar ao Blog",
  defaultCategory: "AI Culture",
  authorRole: "Kalidash",
  readingTime: "{min} min de leitura",
  updatedPrefix: "Atualizado em",
  showShare: true,
  conversionEnabled: true,
  conversionEyebrow: "Consultoria e Educação em IA",
  conversionTitle: "Prepare sua operação para trabalhar com agentes de IA.",
  conversionText:
    "Conectamos cultura, método e execução técnica à rotina real da sua empresa para gerar produtividade, previsibilidade e escala.",
  conversionPrimaryLabel: "Fazer diagnóstico gratuito ↗︎",
  conversionPrimaryHref: "/diagnostico",
  conversionSecondaryEnabled: true,
  conversionSecondaryLabel: "Conhecer a Kalidash",
  conversionSecondaryHref: "/sobre-nos",
  relatedEnabled: true,
  relatedEyebrow: "Leitura complementar",
  relatedTitle: "Continue explorando",
  relatedReadMore: "Ler artigo ↗︎",
  relatedCount: 2,
  materialFallbackButton: "Quero receber o material",
  materialFallbackDone: 'Pronto. A equipe da Kalidash vai mandar "{titulo}" para o seu e-mail.',
  materialOpenLabel: "Abrir “{material}”",
};

/** Põe o que veio da API por cima dos padrões, campo a campo e com o tipo conferido. */
export function mergeBlogTexts(saved: unknown): BlogTexts {
  const out = { ...DEFAULT_BLOG_TEXTS };
  if (!saved || typeof saved !== "object") return out;
  const s = saved as Record<string, unknown>;
  for (const k of Object.keys(out) as (keyof BlogTexts)[]) {
    const v = s[k];
    const d = DEFAULT_BLOG_TEXTS[k];
    if (typeof d === "boolean" && typeof v === "boolean") (out[k] as boolean) = v;
    else if (typeof d === "number" && typeof v === "number" && Number.isFinite(v)) (out[k] as number) = Math.max(1, Math.min(4, Math.round(v)));
    else if (typeof d === "string" && typeof v === "string" && v.trim()) (out[k] as string) = v;
  }
  return out;
}

/** Troca {chave} pelo valor (os textos com marcador: tempo de leitura, banner de material). */
export const fillText = (text: string, vars: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

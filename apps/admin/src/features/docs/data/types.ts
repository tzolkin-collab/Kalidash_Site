export type DocAudience = 'team' | 'dev';

export type DocArea = 'CRM & Vendas' | 'Marketing & Métricas' | 'Conteúdo & Conexões';

export type DocCalloutTone = 'info' | 'tip' | 'warning' | 'danger';

export type DocCardItem = {
  title: string;
  subtitle?: string;
  description: string;
  meta?: string;
  routeLink?: string;
};

export type DocBlock =
  | { kind: 'heading'; id: string; text: string }
  | { kind: 'prose'; paragraphs: string[] }
  | { kind: 'callout'; tone: DocCalloutTone; title: string; body: string }
  | { kind: 'steps'; title?: string; items: { title: string; description: string }[] }
  | { kind: 'table'; caption?: string; columns: string[]; rows: string[][] }
  | { kind: 'cards'; columns?: 2 | 3; items: DocCardItem[] }
  | { kind: 'code'; title?: string; language: string; code: string }
  | { kind: 'checklist'; title?: string; items: { label: string; detail: string }[] }
  | { kind: 'faq'; items: { question: string; answer: string }[] }
  | { kind: 'videos'; layout?: 'playlist'; items: DocVideo[] };

/** Uma aula em vídeo: `poster` é um quadro do próprio vídeo, `seconds` a duração. */
export type DocVideo = { src: string; poster: string; title: string; caption: string; seconds: number };

export type DocSection = {
  id: string;
  audience: DocAudience;
  group: string;
  title: string;
  subtitle: string;
  summary: string;
  readingTime: string;
  areas?: DocArea[];
  keywords: string[];
  routeLink?: string;
  routeLabel?: string;
  blocks: DocBlock[];
};

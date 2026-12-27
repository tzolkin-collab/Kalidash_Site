import type { DocSection } from '../data/types';

// Cada área é um detalhe da mesma pintura (a Escola de Atenas da marca, a do site): os recortes ficam em public/documentacao/ (fora de /docs, que o vercel.json reescreve).
const ART: Record<string, string> = {
  'Visão Geral': 'visao-geral',
  'CRM & Vendas': 'crm',
  'Marketing & Métricas': 'metricas',
  'Conteúdo & Conexões': 'conteudo',
};

export const groupArt = (doc: Pick<DocSection, 'audience' | 'group'>): string =>
  `/documentacao/${doc.audience === 'dev' ? 'devs' : ART[doc.group] ?? 'visao-geral'}.webp`;

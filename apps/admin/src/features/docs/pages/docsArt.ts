import type { DocSection } from '../data/types';

// Cada área é um detalhe da mesma pintura (a Escola de Atenas da marca, a do site): os recortes ficam em public/documentacao/ (fora de /docs, que o vercel.json reescreve).
const ART: Record<string, string> = {
  'Visão Geral': 'visao-geral',
  'CRM & Vendas': 'crm',
  'Marketing & Métricas': 'metricas',
  'Conteúdo & Conexões': 'conteudo',
};

/** Tela real do painel (dados de exemplo) que ilustra o capítulo. Refaça com apps/admin/scripts/telas-docs.mjs. */
export const CHAPTER_SCREENS: Record<string, { file: string; caption: string }> = {
  'guia-equipe': { file: 'oportunidades', caption: 'Oportunidades: cada coluna é uma etapa do funil.' },
  'funil-leads-oportunidades': { file: 'leads', caption: 'Leads: a fila de quem ainda não virou oportunidade.' },
  'pessoas-empresas-clientes': { file: 'pessoas', caption: 'Pessoas & Empresas: um cadastro só para cada contato.' },
  'pipelines-etapas-tarefas': { file: 'pipelines', caption: 'Configurações das pipelines: nome, etapas, campos e responsáveis.' },
  'conteudo-automacoes-acessos': { file: 'formularios', caption: 'Formulários do site: o diagnóstico, a newsletter e os materiais.' },
  'automacoes-e-webhooks': { file: 'automacoes', caption: 'Automações: cada regra diz Quando e Então.' },
};

export const screenSrc = (file: string) => `/documentacao/telas/${file}.webp`;

export const groupArt = (doc: Pick<DocSection, 'audience' | 'group'>): string =>
  `/documentacao/${doc.audience === 'dev' ? 'devs' : ART[doc.group] ?? 'visao-geral'}.webp`;

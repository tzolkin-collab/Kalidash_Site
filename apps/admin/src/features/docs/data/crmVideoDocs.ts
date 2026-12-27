import type { DocBlock, DocSection, DocVideo } from './types.ts';

// Os dez vídeos do onboarding de CRM (roteiro em docs/onboarding/crm/roteiro.md), hospedados no R2 do projeto em
// onboarding/. Sobem com `go run ./scripts/subirvideo` em apps/api; o nome do arquivo é o que liga vídeo e roteiro.
// O R2 guarda cada arquivo em cache para sempre: vídeo refeito sobe com nome novo (hoje o sufixo -v2).
// A capa de cada um é um quadro do próprio vídeo, em apps/admin/public/onboarding/.
const R2 = 'https://pub-9acd41de25ee4f00a8926c6c29f8a223.r2.dev/onboarding';

// `at` é o título da documentação escrita em que a aula também aparece, ao lado do texto do mesmo assunto.
const VIDEOS: { file: string; at: string; title: string; caption: string; seconds: number }[] = [
  { file: 'c0', at: 'lead-vs-oportunidade', title: 'O caminho do contato', caption: 'As três paradas (Lead, Oportunidade, Cliente), de onde vem cada lead e a regra de ouro.', seconds: 55 },
  { file: 'c1', at: 'fluxo-qualificacao', title: 'A fila de Leads', caption: 'Onde fica, as três abas e como qualificar ou descartar direto na linha.', seconds: 36 },
  { file: 'c2', at: 'fluxo-qualificacao', title: 'A ficha do lead', caption: 'Campos, mensagem e respostas do formulário, anotações, histórico e as ações do rodapé.', seconds: 55 },
  { file: 'c3', at: 'fluxo-qualificacao', title: 'Adicionar um lead à mão', caption: 'Quando usar, o essencial, a origem obrigatória e empresa, CNPJ e CPF.', seconds: 55 },
  { file: 'c4', at: 'editando-oportunidade', title: 'Oportunidades: o quadro', caption: 'Escolher o funil, ler o card, arrastar, fechar e o que fazer quando a etapa trava.', seconds: 66 },
  { file: 'c5', at: 'editando-oportunidade', title: 'A ficha da oportunidade', caption: 'Editar, registrar o que aconteceu, a proposta, ganho ou perdido e por que descartar não é perder.', seconds: 69 },
  { file: 'c6', at: 'tarefas-e-google-calendar', title: 'Tarefas', caption: 'As três visões, os recortes rápidos, de onde vem cada tarefa e a que bloqueia etapa.', seconds: 72 },
  { file: 'c7', at: 'modelo-pessoa-empresa', title: 'Pessoas, Empresas e Clientes', caption: 'Duas abas e um cadastro só, e como um contato vira cliente.', seconds: 87 },
  { file: 'c8', at: 'pipeline-q4-default', title: 'Configurações das pipelines', caption: 'Funil, etapas, campos personalizados, tags, responsáveis e fontes de entrada.', seconds: 89 },
  { file: 'c9', at: 'rotina-diaria', title: 'A rotina e os erros comuns', caption: 'O que olhar todo dia e os deslizes que mais custam.', seconds: 47 },
];

const asVideo = (v: (typeof VIDEOS)[number]): DocVideo => ({
  src: `${R2}/onboarding-crm-${v.file}-v2.mp4`,
  poster: `/onboarding/crm-${v.file}.jpg`,
  title: v.title,
  caption: v.caption,
  seconds: v.seconds,
});

/** As dez aulas, em ordem: a abertura da Documentação toca a série inteira. */
export const CRM_VIDEOS: DocVideo[] = VIDEOS.map(asVideo);

/** Põe cada aula logo abaixo do título do assunto dela nas páginas escritas. */
export function withCrmVideos(docs: DocSection[]): DocSection[] {
  return docs.map((doc) => {
    const blocks = doc.blocks.flatMap((block): DocBlock[] => {
      if (block.kind !== 'heading') return [block];
      const items = VIDEOS.filter((v) => v.at === block.id).map(asVideo);
      return items.length ? [block, { kind: 'videos', items }] : [block];
    });
    return blocks.length === doc.blocks.length ? doc : { ...doc, blocks };
  });
}

const blocks: DocBlock[] = [
  {
    kind: 'prose',
    paragraphs: [
      'Dez aulas curtas, na ordem em que o contato anda pelo CRM. Cada uma tem narração e mostra a tela de verdade, com dados de exemplo. As mesmas aulas aparecem nas páginas escritas, ao lado do texto do assunto.',
    ],
  },
  { kind: 'videos', layout: 'playlist', items: CRM_VIDEOS },
];

export const CRM_VIDEO_DOC: DocSection = {
  id: 'crm-em-video',
  audience: 'team',
  group: 'CRM & Vendas',
  title: 'CRM em vídeo',
  subtitle: 'Leads, Oportunidades, Tarefas, Pessoas & Empresas e a configuração das pipelines, mostrados na tela.',
  summary: 'Os dez vídeos do onboarding de CRM, em ordem: o caminho do contato, a fila e a ficha do lead, o quadro e a ficha da oportunidade, tarefas, cadastros, pipelines e a rotina do dia.',
  readingTime: '11 min de vídeo',
  areas: ['CRM & Vendas'],
  keywords: ['video', 'videos', 'onboarding', 'aula', 'treinamento', 'crm', 'lead', 'oportunidade', 'tarefas', 'pipeline', 'clientes'],
  routeLink: '/leads',
  routeLabel: 'Abrir fila de Leads',
  blocks,
};

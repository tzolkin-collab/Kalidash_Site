import type { DocBlock, DocSection } from './types.ts';

// Os dez vídeos do onboarding de CRM (roteiro em docs/onboarding/crm/roteiro.md), hospedados no R2 do projeto em
// onboarding/. Sobem com `go run ./scripts/subirvideo` em apps/api; o nome do arquivo é o que liga vídeo e roteiro.
const R2 = 'https://pub-9acd41de25ee4f00a8926c6c29f8a223.r2.dev/onboarding';

const VIDEOS: { file: string; id: string; title: string; caption: string }[] = [
  { file: 'c0', id: 'video-caminho-do-contato', title: 'O caminho do contato', caption: '45 s · As três paradas (Lead, Oportunidade, Cliente), de onde vem cada lead e a regra de ouro.' },
  { file: 'c1', id: 'video-fila-de-leads', title: 'A fila de Leads', caption: '35 s · Onde fica, as três abas e como qualificar ou descartar direto na linha.' },
  { file: 'c2', id: 'video-ficha-do-lead', title: 'A ficha do lead', caption: '52 s · Campos, mensagem e respostas do formulário, anotações, histórico e as ações do rodapé.' },
  { file: 'c3', id: 'video-adicionar-lead', title: 'Adicionar um lead à mão', caption: '52 s · Quando usar, o essencial, a origem obrigatória e empresa, CNPJ e CPF.' },
  { file: 'c4', id: 'video-quadro-de-oportunidades', title: 'Oportunidades: o quadro', caption: '45 s · Escolher o funil, ler o card, arrastar, fechar e o que fazer quando a etapa trava.' },
  { file: 'c5', id: 'video-ficha-da-oportunidade', title: 'A ficha da oportunidade', caption: '56 s · Editar, registrar o que aconteceu, a proposta, ganho ou perdido e por que descartar não é perder.' },
  { file: 'c6', id: 'video-tarefas', title: 'Tarefas', caption: '1 min 06 s · As três visões, os recortes rápidos, de onde vem cada tarefa e a que bloqueia etapa.' },
  { file: 'c7', id: 'video-pessoas-empresas-clientes', title: 'Pessoas, Empresas e Clientes', caption: '1 min 21 s · Duas abas e um cadastro só, e como um contato vira cliente.' },
  { file: 'c8', id: 'video-configuracoes-das-pipelines', title: 'Configurações das pipelines', caption: '1 min 20 s · Funil, etapas, campos personalizados, tags, responsáveis e fontes de entrada.' },
  { file: 'c9', id: 'video-rotina-e-erros', title: 'A rotina e os erros comuns', caption: '46 s · O que olhar todo dia e os deslizes que mais custam.' },
];

const blocks: DocBlock[] = [
  {
    kind: 'prose',
    paragraphs: [
      'Dez vídeos curtos, na ordem em que o contato anda pelo CRM. Somados dão pouco mais de nove minutos; cada um tem narração e mostra a tela de verdade, com dados de exemplo.',
    ],
  },
  ...VIDEOS.flatMap((v, i): DocBlock[] => [
    { kind: 'heading', id: v.id, text: `${i + 1}. ${v.title}` },
    { kind: 'video', src: `${R2}/onboarding-crm-${v.file}.mp4`, caption: v.caption },
  ]),
];

export const CRM_VIDEO_DOC: DocSection = {
  id: 'crm-em-video',
  audience: 'team',
  group: 'CRM & Vendas',
  title: 'CRM em vídeo: do lead ao cliente em dez aulas curtas',
  subtitle: 'Leads, Oportunidades, Tarefas, Pessoas & Empresas e a configuração das pipelines, mostrados na tela.',
  summary: 'Os dez vídeos do onboarding de CRM, em ordem: o caminho do contato, a fila e a ficha do lead, o quadro e a ficha da oportunidade, tarefas, cadastros, pipelines e a rotina do dia.',
  readingTime: '9 min de vídeo',
  areas: ['CRM & Vendas'],
  keywords: ['video', 'videos', 'onboarding', 'aula', 'treinamento', 'crm', 'lead', 'oportunidade', 'tarefas', 'pipeline', 'clientes'],
  routeLink: '/leads',
  routeLabel: 'Abrir fila de Leads',
  blocks,
};

import type { Material } from '../lib/materials';

// Materiais de exemplo para o modo demo isolado (VITE_SEED_DEMO=1 quando a API está desligada).
// Lazy-loaded só em desenvolvimento; nunca toca o servidor nem entra no bundle inicial de produção.
export const DEMO_MATERIALS: Material[] = [
  {
    id: 'mat_kit_ia',
    title: 'Kit Ferramental para Priorizar IA na Operação',
    slug: 'kit-priorizacao-ia',
    excerpt: 'Matriz de priorização, calculadora de payback e roteiro de 30 dias para escolher os primeiros casos de uso de IA.',
    body:
      '<div class="answer"><p>Use esta matriz para classificar processos por impacto financeiro e esforço técnico em menos de 40 minutos.</p></div>' +
      '<h2 id="como-usar">1. Como usar a matriz de priorização</h2>' +
      '<p>Liste os 5 processos com maior volume repetitivo da operação e pontue tempo gasto, erro humano e disponibilidade de dados.</p>' +
      '<ol class="steps">' +
      '<li><strong>Mapear gargalos</strong><span>Levante horas/mês gastas em triagem, relatórios e atendimento.</span></li>' +
      '<li><strong>Estimar payback</strong><span>Multiplique horas economizadas pelo custo médio operacional.</span></li>' +
      '<li><strong>Validar dados</strong><span>Priorize fluxos com histórico já organizado em planilhas ou CRM.</span></li>' +
      '</ol>' +
      '<div class="inline-cta"><p><strong>Quer aplicar na sua operação?</strong> Agende um diagnóstico gratuito com a Kalidash.</p><a class="btn" href="/diagnostico">Agendar diagnóstico</a></div>',
    bodyJson: null,
    coverImageUrl: 'http://localhost:3000/home/g03-imersao-claude.jpg',
    coverImagePos: 45,
    published: true,
    access: 'CODE',
    codes: ['agente7', 'live-ia'],
    files: [
      { name: 'Matriz-Priorizacao-IA-Kalidash.xlsx', url: 'https://www.kalidash.com/materiais/kit-priorizacao-ia', size: 482304, type: 'xlsx' },
      { name: 'Guia-Executivo-Piloto-30-Dias.pdf', url: 'https://www.kalidash.com/materiais/kit-priorizacao-ia', size: 1843200, type: 'pdf' },
    ],
    links: [
      { label: 'Template no Notion (duplicar)', url: 'https://www.kalidash.com/diagnostico' },
    ],
    coverTransparent: false,
    gateTitle: '',
    gateText: '',
    buttonLabel: '',
    seoTitle: 'Kit Ferramental para Priorizar IA | Kalidash',
    seoDescription: 'Matriz de priorização e roteiro prático de IA para empresas.',
    noindex: true,
    requireForm: true,
    formId: '',
    createdAt: '2026-12-02T14:00:00Z',
    updatedAt: '2026-12-10T18:30:00Z',
    publishedAt: '2026-12-03T11:00:00Z',
    updatedBy: 'Carol Nunes',
  },
  {
    id: 'mat_roi_ia',
    title: 'Calculadora de ROI de IA para Diretoria',
    slug: 'como-calcular-roi-de-ia',
    excerpt: 'Planilha pronta para defender investimentos em automação e agentes de IA com payback em meses.',
    body: '<h2>Estrutura do cálculo</h2><p>Compare horas economizadas, ganho de margem e custo de implantação em 12 meses.</p>',
    bodyJson: null,
    coverImageUrl: 'http://localhost:3000/home/g04-quimica.jpg',
    coverImagePos: 50,
    published: true,
    access: 'CODE',
    codes: ['roi-ia'],
    files: [
      { name: 'Calculadora-ROI-IA.xlsx', url: 'https://www.kalidash.com/materiais/como-calcular-roi-de-ia', size: 312000, type: 'xlsx' },
    ],
    links: [],
    coverTransparent: false,
    gateTitle: '',
    gateText: '',
    buttonLabel: '',
    seoTitle: '',
    seoDescription: '',
    noindex: true,
    requireForm: true,
    formId: '',
    createdAt: '2026-11-28T10:00:00Z',
    updatedAt: '2026-12-09T15:10:00Z',
    publishedAt: '2026-11-29T09:00:00Z',
    updatedBy: 'Carol Nunes',
  },
  {
    id: 'mat_gov_ia',
    title: 'Playbook de Cultura de IA para Líderes',
    slug: 'playbook-cultura-ia',
    excerpt: 'Roteiro aberto (mini-LP) com boas práticas de adoção de IA em equipes corporativas.',
    body: '<h2>Por onde começar</h2><p>Alinhe governança, casos práticos e ritmo semanal de compartilhamento.</p>',
    bodyJson: null,
    coverImageUrl: null,
    coverImagePos: 50,
    published: false,
    access: 'FREE',
    codes: [],
    files: [],
    links: [],
    coverTransparent: false,
    gateTitle: '',
    gateText: '',
    buttonLabel: '',
    seoTitle: '',
    seoDescription: '',
    noindex: false,
    requireForm: false,
    formId: '',
    createdAt: '2026-12-10T16:00:00Z',
    updatedAt: '2026-12-11T10:20:00Z',
    publishedAt: null,
    updatedBy: 'Carol Nunes',
  },
];

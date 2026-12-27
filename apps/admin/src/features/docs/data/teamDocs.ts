import type { DocSection } from './types';

export const TEAM_DOCS: DocSection[] = [
  {
    id: 'guia-equipe',
    audience: 'team',
    group: 'Visão Geral',
    title: 'Comece por aqui: mapa do Kalidash por área',
    subtitle: 'Como CRM, Marketing, Métricas, Conteúdo e Conexões trabalham juntos em um só lugar.',
    summary: 'Mapa completo da operação no Kalidash organizado por área: CRM & Vendas, Marketing & Métricas e Conteúdo & Conexões, mais a rotina diária recomendada.',
    readingTime: '5 min',
    areas: ['CRM & Vendas', 'Marketing & Métricas', 'Conteúdo & Conexões'],
    keywords: ['inicio', 'areas', 'crm', 'vendas', 'marketing', 'conteudo', 'conexoes', 'rotina', 'visao geral', 'notificacoes', 'tema'],
    routeLink: '/dashboard',
    routeLabel: 'Ir para o Dashboard',
    blocks: [
      {
        kind: 'prose',
        paragraphs: [
          'O Kalidash é a central interna da nossa operação. Ele conecta o site público, as landing pages conectadas, o funil de atendimento comercial, o controle de tarefas, o cadastro de pessoas e empresas, a gestão de blog/materiais/newsletter e os painéis de métricas.',
          'Diferente de ferramentas genéricas onde cada área fica quebrada em planilhas separadas, aqui toda interação segue uma linha única: o visitante entra pelo site ou prospecção, vira um Lead para triagem, avança para Oportunidade com etapas e tarefas claras, e se torna Cliente com histórico preservado.',
        ],
      },
      {
        kind: 'heading',
        id: 'mapa-por-area',
        text: 'Onde cada área atua no dia a dia',
      },
      {
        kind: 'cards',
        columns: 3,
        items: [
          {
            title: 'CRM & Vendas',
            subtitle: 'Triagem, Negociação, Tarefas & Cadastros',
            description: 'Recebe leads do site e outbound, faz triagem e qualificação, conduz oportunidades no Kanban com propostas em PDF, executa tarefas/gates e mantém Pessoas, Empresas e Clientes atualizados.',
            meta: 'Leads • Oportunidades • Tarefas • Pessoas & Empresas',
            routeLink: '/leads',
          },
          {
            title: 'Marketing & Métricas',
            subtitle: 'Aquisição, Campanhas, Formulários & KPIs',
            description: 'Acompanha KPIs no Dashboard e Analytics (GA4 + Clarity), padroniza links com UTMs em Tráfego, ajusta perguntas dos Formulários e acompanha os envios e conversões por canal.',
            meta: 'Dashboard • Analytics • Tráfego • Formulários',
            routeLink: '/dashboard',
          },
          {
            title: 'Conteúdo & Conexões',
            subtitle: 'Blog, Materiais, E-mails, Automações & Integrações',
            description: 'Publica artigos no Blog e materiais ricos com rastreio por código no link, acompanha leads por material, gerencia Newsletter, configura Automações/Webhooks e conecta LPs externas.',
            meta: 'Blog • Materiais • Automações • Projetos conectados',
            routeLink: '/materiais',
          },
        ],
      },
      {
        kind: 'callout',
        tone: 'info',
        title: 'Regra de ouro da equipe',
        body: 'Todo contato real deve viver dentro do Kalidash. Se uma informação ficou só no WhatsApp ou na cabeça de alguém, ela não entra nas métricas, não aciona tarefas da etapa e não aparece para o resto do time.',
      },
      {
        kind: 'heading',
        id: 'rotina-diaria',
        text: 'Rotina recomendada para o time',
      },
      {
        kind: 'checklist',
        title: 'Checklist diário de operação',
        items: [
          {
            label: 'Manhã (10 min): limpar a fila de Leads novos',
            detail: 'Abrir /leads, verificar empresa, telefone, origem e mensagem de quem entrou pelo site ou LP. Qualificar quem tem fit ou descartar com o motivo correto.',
          },
          {
            label: 'Manhã e Tarde: checar Tarefas e Calendário',
            detail: 'Olhar pendências vencidas e do dia em /tarefas. Tarefas marcadas como trava de etapa impedem que uma oportunidade avance antes da hora.',
          },
          {
            label: 'Durante negociações: manter Valor, Etapa e Notas em dia',
            detail: 'Atualizar o valor real da proposta dentro da ficha da oportunidade e registrar resumo da conversa nas notas para Cezar, Iago e Carol terem contexto imediato.',
          },
          {
            label: 'Fim do dia: conferir alertas de estagnação',
            detail: 'No Kanban de Oportunidades, negócios parados além do limite de dias da etapa recebem destaque visual — defina o próximo passo ou feche como perdida.',
          },
        ],
      },
      {
        kind: 'heading',
        id: 'navegacao-e-notificacoes',
        text: 'Menu, celular, notificações e tema',
      },
      {
        kind: 'prose',
        paragraphs: [
          'No rodapé do menu lateral esquerdo você encontra o sino de Notificações, o botão para alternar entre tema claro e escuro, e o acesso rápido ao seu perfil clicando no seu nome e avatar.',
          'No celular, a barra de baixo traz Dashboard, Leads, Oportunidades, Tarefas e Menu; o resto das telas, o sino, o tema e o seu perfil ficam no Menu. Tocar na tela em que você já está volta ao começo dela.',
          'O endereço do painel é admin.kalidash.com. Dá para instalar como aplicativo: no Chrome ou Edge, menu → Instalar Kalidash; no iPhone, Compartilhar → Adicionar à Tela de Início. Quando sai uma versão nova, aparece um aviso com o botão Atualizar: salve o que estiver editando antes de clicar.',
          'O sino de notificações alerta sobre novos leads e tarefas próximas do vencimento. Você pode ativar som ou notificações do navegador diretamente dentro do painel do sino. Em qualquer tema (claro ou escuro), todas as listas e popups adaptam o contraste automaticamente.',
        ],
      },
    ],
  },
  {
    id: 'funil-leads-oportunidades',
    audience: 'team',
    group: 'CRM & Vendas',
    title: 'Leads, Qualificação e Oportunidades (Kanban & Lista)',
    subtitle: 'Quando um contato é Lead, quando vira Oportunidade, como editar valores, qualificar ou encerrar.',
    summary: 'Fluxo completo da entrada pelo site ou prospecção até Ganho ou Perda, herdando origem, UTMs e respostas do formulário na oportunidade.',
    readingTime: '7 min',
    areas: ['CRM & Vendas'],
    keywords: ['lead', 'oportunidade', 'kanban', 'qualificar', 'descartar', 'ganho', 'perda', 'valor', 'prioridade', 'etapa'],
    routeLink: '/leads',
    routeLabel: 'Abrir fila de Leads',
    blocks: [
      {
        kind: 'heading',
        id: 'lead-vs-oportunidade',
        text: 'Lead não é a mesma coisa que Oportunidade',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Um Lead é um contato em fase inicial de triagem (etapas do tipo Lead). Pode ser alguém que preencheu o formulário do site, respondeu uma landing page conectada ou foi cadastrado manualmente em prospecção. Nessa fase ainda não assumimos valor de receita no funil comercial.',
          'Uma Oportunidade nasce quando o Lead é qualificado (ou criado diretamente já em negociação). A partir daí ele passa pelas etapas comerciais (Aberta) até ser marcado como Ganha ou Perdida.',
        ],
      },
      {
        kind: 'table',
        caption: 'Diferença prática entre Lead e Oportunidade',
        columns: ['Critério', 'Lead (Pré-qualificação)', 'Oportunidade (Negociação)'],
        rows: [
          ['Onde fica', 'Menu Leads (/leads)', 'Menu Oportunidades (/oportunidades) — Kanban ou Lista'],
          ['Etapas válidas', 'Etapas do tipo Lead do funil', 'Etapas Aberta, Ganha e Perdida'],
          ['Conta no Valor em aberto/ganho?', 'Não. Serve para medir volume de entrada e triagem.', 'Sim. Alimenta previsão ponderada, pipeline ativo e Valor ganho.'],
          ['Como encerrar sem fechar venda', 'Descartar (exige motivo, não conta como perda de venda)', 'Marcar como Perdida (exige motivo, entra na análise de perdas)'],
          ['Informação principal na lista', 'Nome da pessoa em destaque e empresa logo abaixo do nome', 'Título da negociação, valor em R$, etapa, prioridade, tags e responsável'],
        ],
      },
      {
        kind: 'heading',
        id: 'fluxo-qualificacao',
        text: 'Passo a passo: da entrada à qualificação',
      },
      {
        kind: 'steps',
        items: [
          {
            title: '1. Entrada automática ou manual',
            description: 'Leads do formulário principal do site entram direto na 1ª etapa Lead da pipeline Q4 (Default). Leads de LPs conectadas via Projetos Conectados entram com identificação da fonte e campos personalizados extras. Também é possível clicar em Novo Lead para registrar prospecção outbound.',
          },
          {
            title: '2. Conferência de Pessoa e Empresa',
            description: 'Na fila de Leads, a empresa vinculada aparece logo abaixo do nome da pessoa. Se o lead veio sem empresa ou com empresa nova, você pode vincular uma existente ou criar na hora clicando em + Nova empresa.',
          },
          {
            title: '3. Qualificar ou Descartar',
            description: 'Ao clicar em Qualificar, o sistema move o registro para a 1ª etapa Aberta da pipeline, mantendo o histórico de notas e tarefas já criadas. Se for spam, curioso sem aderência ou fora de perfil, clique em Descartar e escolha o motivo — se a pessoa voltar no futuro, é possível restaurar o lead.',
          },
        ],
      },
      {
        kind: 'heading',
        id: 'editando-oportunidade',
        text: 'Trabalhando na ficha da Oportunidade',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Ao abrir qualquer cartão no Kanban (ou linha na visão Lista), você acessa a ficha lateral da oportunidade. As propriedades principais ficam agrupadas juntas no topo para edição rápida: Etapa, Valor, Prioridade, Origem, Previsão/Responsável, Contato, Empresa e Tags.',
          'Para adicionar ou corrigir o valor de um negócio, basta clicar diretamente no campo Valor na ficha, digitar o montante e confirmar. Você também muda a Etapa pelo seletor dentro da ficha, pelos botões de ação no rodapé da ficha ou arrastando o card no quadro Kanban.',
          'Logo abaixo das anotações na ficha da oportunidade — e também na aba Histórico de Clientes, Pessoas, Empresas e Leads — o sistema exibe o histórico unificado completo com todas as alterações e anotações dos leads e oportunidades em todas as pipelines, categorizado por pipeline e com botão para Aumentar ou Reduzir cada grupo.',
        ],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Por que o Kanban bloqueou a mudança de etapa?',
        body: 'Se aparecer o aviso de Etapa bloqueada ao arrastar um card, significa que a etapa possui um Gate (requisito obrigatório configurado pela gestão). Conclua as tarefas exigidas ou preencha a pendência listada no modal para liberar a passagem.',
      },
      {
        kind: 'heading',
        id: 'ganho-e-perda',
        text: 'Fechamento: marcar como Ganha ou Perdida',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Quando o cliente fechar contrato, mova a oportunidade para a etapa Ganha (ou clique em Ganha na ficha). O sistema grava automaticamente a data real de ganho (wonAt) e soma o Valor daquela oportunidade no indicador Valor ganho do Dashboard dentro do período correspondente.',
          'Nunca deixe valores fictícios de teste (como R$ 10.000.000) em oportunidades reais marcadas como Ganha, pois o Dashboard lê diretamente as oportunidades reais salvas no banco.',
        ],
      },
      {
        kind: 'faq',
        items: [
          {
            question: 'Mudei uma oportunidade para Ganha mas o Valor ganho no Dashboard não subiu. Por quê?',
            answer: 'Confira duas coisas: (1) se o campo Valor da oportunidade está preenchido acima de R$ 0, e (2) se o filtro de período no topo do Dashboard cobre a data em que ela foi ganha.',
          },
          {
            question: 'Qual a diferença entre Descartar um Lead e Perder uma Oportunidade?',
            answer: 'Descartar significa que o contato não deveria sequer entrar em negociação (ex.: teste, vaga de emprego, fora do perfil). Perder significa que houve negociação comercial real e o cliente optou por não fechar (ex.: preço, timing, concorrente).',
          },
        ],
      },
    ],
  },
  {
    id: 'pessoas-empresas-clientes',
    audience: 'team',
    group: 'CRM & Vendas',
    title: 'Pessoas, Empresas, Clientes e LGPD',
    subtitle: 'Como contatos e empresas se relacionam, criação rápida de empresa, análise de CNPJ e proteção de CPF.',
    summary: 'Estrutura correta de cadastros no CRM: vínculo direto Pessoa ↔ Empresa, ciclo de vida de clientes e regras de privacidade.',
    readingTime: '6 min',
    areas: ['CRM & Vendas'],
    keywords: ['pessoas', 'empresas', 'clientes', 'cnpj', 'cpf', 'lgpd', 'vinculo', 'em analise', 'nova empresa'],
    routeLink: '/pessoas-empresas',
    routeLabel: 'Abrir Pessoas & Empresas',
    blocks: [
      {
        kind: 'heading',
        id: 'modelo-pessoa-empresa',
        text: 'Como Pessoas e Empresas se relacionam',
      },
      {
        kind: 'prose',
        paragraphs: [
          'No Kalidash, Pessoas e Empresas se relacionam diretamente entre si de forma bidirecional: uma Pessoa pode estar vinculada a uma ou mais Empresas (com cargo e marcação de contato principal), e na ficha da Empresa você visualiza e vincula todas as Pessoas ligadas a ela.',
          'Por decisão de organização, Pessoas se relacionam com Empresas — não com "Leads" nem com "Tarefas" dentro da ficha cadastral. A ficha de Pessoa e a ficha de Empresa ficam limpas, exibindo dados cadastrais, vínculos entre si, oportunidades relacionadas e a aba Histórico completa (puxando todas as alterações e anotações de leads e oportunidades em todas as pipelines, separadas por funil com opção de Aumentar e Reduzir). Tarefas ficam nos cards de negociação e na tela Tarefas.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        title: 'Criar empresa na hora sem sair da tela',
        body: 'Ao adicionar uma nova Pessoa, um novo Lead ou editar uma Oportunidade, você não precisa ir até a aba Empresas primeiro. No seletor de empresa existe a opção + Nova empresa: basta digitar o nome e ela é criada e vinculada instantaneamente.',
      },
      {
        kind: 'heading',
        id: 'cnpj-e-status-empresa',
        text: 'Empresa sem CNPJ entra como "Em análise"',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Para não travar o atendimento rápido na entrada de leads, você pode criar uma empresa informando apenas o nome (sem CNPJ). Enquanto estiver sem CNPJ preenchido, ela recebe o status Em análise para lembrar a equipe comercial de completar os dados cadastrais antes do faturamento.',
          'Assim que o CNPJ completo é preenchido na ficha da empresa, ela sai do estado de análise e qualquer tarefa aberta de requisito "Informar CNPJ" nos leads ou oportunidades vinculados é concluída automaticamente.',
        ],
      },
      {
        kind: 'heading',
        id: 'lgpd-e-cpf',
        text: 'Proteção de CPF e auditoria LGPD',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Dados sensíveis como CPF são armazenados criptografados no servidor e aparecem mascarados na interface por padrão (ex.: ***.456.789-**).',
          'Apenas usuários com perfil Gerente ou Admin podem clicar no botão para revelar o CPF completo. Toda visualização de documento fica registrada no log de auditoria com quem visualizou e quando.',
        ],
      },
      {
        kind: 'heading',
        id: 'ciclo-clientes',
        text: 'Tela Clientes e ciclo de vida',
      },
      {
        kind: 'table',
        caption: 'Estados do ciclo de vida no CRM',
        columns: ['Estado', 'Significado prático', 'Como muda'],
        rows: [
          ['Lead', 'Contato ainda em triagem inicial ou recém-chegado.', 'Automático ao cadastrar novo contato/lead.'],
          ['Em negociação', 'Pessoa ou empresa com oportunidade aberta em andamento.', 'Automático ao qualificar lead ou abrir oportunidade.'],
          ['Cliente', 'Já fechou pelo menos uma oportunidade como Ganha ou foi marcado como cliente legado.', 'Automático no ganho da oportunidade (ou cadastro legado em Clientes).'],
          ['Inativo', 'Cliente que encerrou contrato ou parou operação recorrente.', 'Alteração manual na ficha do cliente.'],
        ],
      },
    ],
  },
  {
    id: 'pipelines-etapas-tarefas',
    audience: 'team',
    group: 'CRM & Vendas',
    title: 'Pipelines, Etapas, Gates, Tarefas e Calendário',
    subtitle: 'Como configurar o funil Q4 e novas pipelines, usar travas de etapa e sincronizar tarefas com o Google Calendar.',
    summary: 'Guia completo de configuração dos funis comerciais, linha do tempo da jornada, regras de entrada/saída e gestão de agenda.',
    readingTime: '6 min',
    areas: ['CRM & Vendas'],
    keywords: ['pipeline', 'q4', 'default', 'etapas', 'gate', 'trava', 'tarefas', 'calendario', 'google calendar', 'workflow'],
    routeLink: '/oportunidades/pipelines',
    routeLabel: 'Configurar Pipelines',
    blocks: [
      {
        kind: 'heading',
        id: 'pipeline-q4-default',
        text: 'Pipeline Q4 (Default) e outras pipelines',
      },
      {
        kind: 'prose',
        paragraphs: [
          'A pipeline Q4 possui a marcação Default porque é o funil oficial onde o formulário principal do site entrega leads automaticamente. Por segurança operacional, a pipeline Default não pode ser arquivada nem excluída, e precisa sempre manter pelo menos uma etapa do tipo Lead para que a captação do site nunca falhe.',
          'A equipe pode criar outras pipelines para frentes específicas (por exemplo: parcerias, projetos especiais ou renovação). Pipelines que não são Default podem ser arquivadas quando não estiverem mais em uso ou excluídas permanentemente ("Excluir do zero") caso estejam vazias.',
        ],
      },
      {
        kind: 'heading',
        id: 'editor-jornada-etapas',
        text: 'Editor visual de etapas (Jornada do funil)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Dentro de Configurações do Funil, a aba Etapas mostra a linha do tempo horizontal contínua da jornada. Ao clicar em qualquer etapa (ou no botão para adicionar), abre-se o modal completo da etapa com:',
        ],
      },
      {
        kind: 'checklist',
        items: [
          {
            label: 'Nome e Cor personalizada',
            detail: 'Escolha qualquer cor no seletor HSV visual, ajuste a barra de matiz, use os atalhos de paleta ou informe o código hexadecimal.',
          },
          {
            label: 'Tipo da etapa',
            detail: 'Lead (fila de entrada/triagem), Aberta (negociação ativa com probabilidade %), Ganha (fecha venda e registra valor ganho) ou Perdida (encerra com motivo).',
          },
          {
            label: 'Probabilidade (%) e Limite de estagnação (dias)',
            detail: 'A probabilidade calcula a Previsão Ponderada no Dashboard; o limite em dias alerta no card quando uma oportunidade fica tempo demais parada.',
          },
          {
            label: 'Requisitos e Trava (Gate)',
            detail: 'Define o que precisa acontecer nesta etapa: "Só pendência" (avisa sem bloquear), "Impede entrar" (só deixa mover para cá se cumprir) ou "Impede sair" (bloqueia avanço sem concluir).',
          },
          {
            label: 'Automações e Workflow da etapa',
            detail: 'O funil visual (Automações → Funis visuais) mostra as regras e os webhooks de cada etapa. Ali dá para criar e editar automações, webhooks, tarefas e etapas sem trocar de tela.',
          },
        ],
      },
      {
        kind: 'heading',
        id: 'tarefas-e-google-calendar',
        text: 'Tarefas (Lista, Kanban e Google Calendar)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Em /tarefas você visualiza todas as ações operacionais em três formatos: Lista (prioridade e prazo), Kanban (por status) e Calendário (visão semanal/mensal).',
          'É possível conectar sua conta em Configurações → Integrações para sincronizar tarefas e compromissos com o Google Calendar, evitando conflito de agenda entre reuniões comerciais, follow-ups e revisões de funil.',
        ],
      },
    ],
  },
  {
    id: 'tags-campos-fontes',
    audience: 'team',
    group: 'Marketing & Métricas',
    title: 'Tags (estilo Notion), Campos Personalizados e Fontes',
    subtitle: 'Como organizar etiquetas coloridas no estilo Notion e inspecionar campos extras recebidos de formulários conectados.',
    summary: 'Boas práticas para manter tags limpas sem duplicar campos nativos, criar categorias visuais e conectar fontes externas.',
    readingTime: '5 min',
    areas: ['Marketing & Métricas', 'CRM & Vendas'],
    keywords: ['tags', 'notion', 'categorias', 'campos personalizados', 'fontes', 'projetos conectados', 'cor'],
    routeLink: '/projetos',
    routeLabel: 'Abrir Projetos Conectados',
    blocks: [
      {
        kind: 'heading',
        id: 'catalogo-tags-notion',
        text: 'Catálogo unificado de Tags e Categorias estilo Notion',
      },
      {
        kind: 'prose',
        paragraphs: [
          'As tags do Kalidash seguem um catálogo central para evitar sinônimos espalhados ("urgente" vs "Urgente" vs "prioridade"). Todas ficam disponíveis em Pessoas, Leads, Oportunidades e Tarefas, agrupadas por categoria.',
          'Além das categorias nativas (Perfil, Evento, Tarefa, Papel e Geral), você pode criar categorias personalizadas estilo Notion escolhendo ícone Lucide, cor de fundo, cor do texto, borda, opção transparente, arredondamento da pílula e tamanho da fonte.',
        ],
      },
      {
        kind: 'callout',
        tone: 'tip',
        title: 'Evite transformar campo nativo em tag',
        body: 'Se um dado já existe como campo próprio — como Etapa do funil, Origem, Prioridade ou Status — não crie uma tag repetida para isso. Use tags para características transversais (ex.: "Indicação", "Decisor técnico", "Q4 VIP", "Evento X").',
      },
      {
        kind: 'heading',
        id: 'inspetor-campos-personalizados',
        text: 'Inspetor de Campos Personalizados (aba dentro de Pipelines)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Na aba Campos personalizados dentro das configurações da pipeline, você vê um inspetor conectado às suas fontes externas (landing pages, formulários próprios ou subprojetos).',
          'Quando nenhuma fonte externa enviou campos ainda, o painel orienta como conectar um projeto em Projetos conectados e mostra o exemplo exato do payload que a página precisa enviar para que campos extras (como segmento, faturamento_mensal ou tamanho_equipe) apareçam automaticamente na ficha do lead.',
        ],
      },
    ],
  },
  {
    id: 'dashboard-analytics-trafego',
    audience: 'team',
    group: 'Marketing & Métricas',
    title: 'Dashboard, Analytics e Tráfego (UTMs)',
    subtitle: 'Como os números são calculados e como padronizar links e campanhas para atribuir vendas corretamente.',
    summary: 'Entenda cada KPI financeiro do Dashboard, personalização de widgets, integração GA4/Meta/Google Ads e padrão de UTMs.',
    readingTime: '6 min',
    areas: ['Marketing & Métricas'],
    keywords: ['dashboard', 'valor ganho', 'analytics', 'trafego', 'utm', 'ga4', 'meta ads', 'google ads', 'conversao'],
    routeLink: '/analytics',
    routeLabel: 'Abrir Analytics',
    blocks: [
      {
        kind: 'heading',
        id: 'leitura-kpis-dashboard',
        text: 'Como cada número do Dashboard é calculado',
      },
      {
        kind: 'table',
        caption: 'Fórmulas reais dos indicadores do CRM',
        columns: ['Indicador', 'De onde vem', 'Observação importante'],
        rows: [
          ['Valor ganho', 'Soma do campo value de todas as Oportunidades em etapa Ganha cujo wonAt está no período filtrado.', 'Inclui qualquer oportunidade real salva no banco (inclusive registros de teste se não forem removidos ou movidos).'],
          ['Em aberto', 'Soma do valor das Oportunidades atualmente em etapas do tipo Aberta.', 'Leads ainda não qualificados não somam aqui.'],
          ['Previsão ponderada', 'Valor da oportunidade × probabilidade (%) configurada na etapa atual.', 'Quanto mais precisas as probabilidades das etapas, melhor a projeção de caixa.'],
          ['Ticket médio', 'Valor ganho ÷ quantidade de oportunidades ganhas no período.', 'Ajuda a identificar se o mix está subindo ou caindo.'],
          ['Taxa de conversão', 'Oportunidades ganhas ÷ total encerrado (ganhas + perdidas) ou total qualificado conforme recorte.', 'Use junto com os motivos de perda para ajustar discurso e triagem.'],
        ],
      },
      {
        kind: 'prose',
        paragraphs: [
          'Você pode personalizar o Dashboard clicando em Editar painel: reordene blocos, adicione métricas extras, alterne entre tabela, barra ou linha e salve visões diferentes para reuniões semanais.',
        ],
      },
      {
        kind: 'heading',
        id: 'padrao-utms-trafego',
        text: 'Padrão de UTMs e Links Rastreáveis (/l/)',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Na tela Tráfego (/trafego), o time cria links curtos rastreáveis no domínio do site (/l/seu-slug) e acompanha cliques, sessões e conversões vindas de criativos e canais pagos.',
          'O Kalidash guarda tanto a atribuição de primeiro toque (como a pessoa nos descobriu originalmente) quanto o último toque antes de converter no formulário.',
        ],
      },
      {
        kind: 'checklist',
        title: 'Boas práticas ao criar UTMs em campanhas',
        items: [
          {
            label: 'Sempre em minúsculas e sem acento ou espaço',
            detail: 'Use hífens ou underlines (ex.: utm_source=instagram, utm_medium=cpc, utm_campaign=lancamento_q4).',
          },
          {
            label: 'Padronize o utm_source',
            detail: 'Use nomes consistentes: google, meta, linkedin, newsletter, whatsapp, parceiro_nome — nunca "Insta" em uma campanha e "instagram" em outra.',
          },
          {
            label: 'Diferencie criativos com utm_content',
            detail: 'Identifique exatamente o anúncio ou CTA (ex.: video_case_01 ou banner_topo) para saber qual criativo gera vendas reais e não apenas cliques.',
          },
        ],
      },
    ],
  },
  {
    id: 'conteudo-automacoes-acessos',
    audience: 'team',
    group: 'Conteúdo & Conexões',
    title: 'Blog, Materiais, Formulários, Newsletter e Equipe',
    subtitle: 'Publicação de conteúdo no site, rastreio de leads por material e formulário, e níveis de acesso da equipe.',
    summary: 'Como o time de conteúdo publica artigos e materiais ricos com links rastreados (?codigo=), acompanha leads por material/formulário e gerencia permissões.',
    readingTime: '6 min',
    areas: ['Conteúdo & Conexões', 'Marketing & Métricas'],
    keywords: ['blog', 'materiais', 'leadshark', 'codigo', 'formularios', 'envios', 'perguntas', 'newsletter', 'emails', 'permissoes', 'admin', 'gerente', 'vendedor'],
    routeLink: '/materiais',
    routeLabel: 'Abrir Materiais',
    blocks: [
      {
        kind: 'heading',
        id: 'conteudo-e-newsletter',
        text: 'Blog, Materiais ricos e Newsletter',
      },
      {
        kind: 'prose',
        paragraphs: [
          'Os menus Blog e Materiais controlam diretamente o conteúdo publicado no site institucional. O editor tem prévia em tempo real na mesma tipografia e largura do site, com blocos visuais de guia (chamada com botão, FAQ recolhido por padrão, alerta, passo a passo, comparação, checklist, prompt) e upload de imagens direto para o storage.',
          'Em Materiais, existem dois modos: Livre (aparece na galeria /materiais e abre sem código) e Por código (fica fora da galeria e só abre com o código — que funciona como senha no link ?codigo=... ou digitado em "Abrir com código"). Em ambos, o visitante preenche os dados antes de abrir e entra em Leads com a tag "Material" (e a tag do código, quando houver). Na lista de Materiais você vê a contagem de leads, filtra por código e copia os e-mails em um clique.',
          'Em E-mails e Newsletter você gerencia modelos, envios de teste (antes de mandar para a lista real) e cadências disparadas automaticamente em Automações.',
        ],
      },
      {
        kind: 'heading',
        id: 'formularios-do-site',
        text: 'Formulários: perguntas, onde aparecem e envios',
      },
      {
        kind: 'prose',
        paragraphs: [
          'O menu Formulários separa os formulários do site pelo papel de cada um: Diagnóstico (/diagnostico), Blog (Newsletter) e Materiais (padrão ou customizados por material). Cada cartão mostra onde ele está vinculado, quantos envios já recebeu e um botão "Ver envios" para abrir a lista de quem preencheu.',
          'As perguntas obrigatórias de contato (nome, e-mail e WhatsApp no Diagnóstico e no Material; nome e e-mail na newsletter) não podem sair nem ficar opcionais. O resto é livre: até 30 perguntas por formulário.',
        ],
      },
      {
        kind: 'table',
        caption: 'Cada formulário, onde aparece e para onde vão as respostas',
        columns: ['Formulário', 'Onde aparece', 'Para onde vai'],
        rows: [
          ['Diagnóstico', 'Página /diagnostico, em etapas (de 3 a 6)', 'Vira lead em Q4. As respostas ficam no lead e são herdadas pela oportunidade ao qualificar.'],
          ['Material (padrão ou próprio)', 'Página do material (/materiais/<slug>), direto no formulário com capa', 'Vira lead em Q4 com tag do material e do código (?codigo=) e libera o conteúdo na hora.'],
          ['Inscrição na newsletter', 'Topo e fim do artigo, fim do blog e banner "Material gratuito"', 'Entra em Newsletter > Inscritos (não vira lead), com as respostas na coluna "Respostas".'],
          ['Projetos conectados (externos)', 'LPs e outros sites usando connect.js / API', 'Gerenciados em Projetos conectados → alimentam o funil escolhido com atribuição completa.'],
        ],
      },
      {
        kind: 'steps',
        title: 'Material com perguntas próprias',
        items: [
          { title: 'Crie uma cópia do formulário "Material"', description: 'Em Formulários, na parte de Materiais, crie um formulário novo a partir do "Material" e monte as perguntas.' },
          { title: 'Escolha o formulário no material', description: 'Abra o material em Materiais e escolha o formulário na aba Entrega (todo material pede os dados antes de abrir).' },
          { title: 'Decida se quem já deixou os dados preenche de novo', description: 'No formulário: sempre pedir, pular para quem já deixou nome, e-mail e WhatsApp, ou pular também para quem só se inscreveu no blog.' },
        ],
      },
      {
        kind: 'callout',
        tone: 'warning',
        title: 'Artigos com calculadora, checklist ou formulário dentro',
        body: 'Esses artigos são montados em HTML. A maior parte das peças (resposta curta, cartões, passo a passo, checklist, perguntas) abre no editor como bloco, mas a calculadora, o bloco de material, o quadro do autor e os negritos e links dentro das peças o editor não guarda. Ao abrir um deles, uma faixa no topo avisa: você pode mudar título, capa, categoria e SEO e salvar sem perder nada. Se mexer no texto, essas partes somem ao salvar; o botão "Desfazer a mudança no texto" desfaz antes de salvar.',
      },
      {
        kind: 'callout',
        tone: 'info',
        title: 'O que as respostas não fazem',
        body: 'As respostas das perguntas novas não entram nos e-mails automáticos nem no HubSpot. Os e-mails só usam o nome da pessoa.',
      },
      {
        kind: 'heading',
        id: 'niveis-de-acesso',
        text: 'Perfis de acesso na equipe (Admin, Gerente e Vendedor)',
      },
      {
        kind: 'table',
        caption: 'Resumo do que cada perfil pode visualizar e editar',
        columns: ['Recurso', 'Vendedor (Seller)', 'Gerente (Manager)', 'Admin'],
        rows: [
          ['Leads e Oportunidades', 'Vê e edita apenas os seus próprios (ownerId)', 'Vê e edita todos da equipe', 'Acesso total'],
          ['Pessoas & Empresas', 'Lê e edita contatos/empresas (CPF mascarado)', 'Lê, edita e pode revelar CPF (auditado)', 'Acesso total + revelar CPF'],
          ['Pipelines, Etapas e Gates', 'Somente leitura', 'Gerencia funis, etapas, gates e tags', 'Acesso total'],
          ['Blog, Materiais e Tráfego', 'Oculto / sem permissão de publicação', 'Lê, escreve e publica', 'Acesso total'],
          ['Chaves de API e MCP', 'Sem acesso', 'Gera e gerencia tokens + usa MCP', 'Acesso total'],
          ['Convidar e alterar papéis da Equipe', 'Somente leitura', 'Somente leitura', 'Convida, altera papel e desativa contas'],
        ],
      },
      {
        kind: 'callout',
        tone: 'info',
        title: 'Precisa integrar código, formulários externos ou agentes IA?',
        body: 'Alterne para a aba "API & Devs" no topo desta página para consultar os endpoints da API, instalação do connect.js, regras de campos personalizados, escopos de tokens e configuração do servidor MCP.',
      },
    ],
  },
];

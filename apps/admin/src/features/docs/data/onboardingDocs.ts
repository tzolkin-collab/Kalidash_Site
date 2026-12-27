import type { DocSection } from './types';

// Páginas escritas a partir dos roteiros de onboarding em vídeo (docs/onboarding/), para quem prefere ler a assistir.
// Cada uma cobre um assunto que as páginas antigas só resumiam: as abas de Analytics e Tráfego, o caminho de uma
// landing page conectada e as regras de acesso da equipe.

const METRICAS: DocSection = {
  id: 'metricas-por-aba',
  audience: 'team',
  group: 'Marketing & Métricas',
  title: 'Analytics e Tráfego aba por aba (e por que os números não batem)',
  subtitle: 'O que cada aba responde, de onde vem cada número e o que conferir antes de levar dados para a reunião.',
  summary:
    'Guia de leitura das telas de métricas: Dashboard, as seis abas de Analytics (Visão geral, Sessões, Tempo real, Campanhas, Funil e Rastreamento) e as duas de Tráfego (Orgânico e Pago), com as três causas de divergência entre números.',
  readingTime: '8 min',
  areas: ['Marketing & Métricas'],
  keywords: ['analytics', 'sessoes', 'tempo real', 'campanhas', 'funil', 'rastreamento', 'trafego', 'organico', 'pago', 'clarity', 'ga4', 'atribuicao', 'utm', 'roas'],
  routeLink: '/analytics',
  routeLabel: 'Abrir Analytics',
  blocks: [
    {
      kind: 'prose',
      paragraphs: [
        'As três telas do topo do menu respondem perguntas diferentes. A Dashboard responde quanto entrou e o que exige ação hoje. O Analytics responde de onde vêm as visitas. O Tráfego mostra o que a gente divulgou e o que voltou de cada peça.',
        'Três palavras separam o que cada tela conta: sessão é uma visita ao site, lead é quem deixou contato num formulário e oportunidade é o negócio andando no funil. Analytics olha sessões; a Dashboard olha leads e oportunidades.',
      ],
    },
    {
      kind: 'table',
      caption: 'De onde vem cada número',
      columns: ['Fonte', 'O que ela entrega', 'Quando falta'],
      rows: [
        ['Google Analytics (GA4)', 'Visitas, visitantes, páginas vistas e canais do site.', 'Os blocos do site avisam que o Google Analytics não está conectado.'],
        ['Microsoft Clarity', 'Comportamento: rolagem, tempo ativo, cliques de raiva e erros de script.', 'O bloco "Como as pessoas usam o site" fica fora.'],
        ['Rastreador do Kalidash', 'O caminho até o formulário, sessões gravadas e leads parciais.', 'Sessões e "Até onde a visita chega" ficam vazios.'],
        ['Meta', 'Gasto, impressões, criativos e o perfil do Instagram.', 'A aba Pago mostra o selo de dados de exemplo. Se só a leitura falhar, o gasto aparece como "—", nunca como zero.'],
        ['CRM (base própria)', 'Leads, oportunidades, valor ganho e receita por canal.', 'Sempre disponível: é o banco do próprio Kalidash.'],
      ],
    },
    { kind: 'heading', id: 'analytics-abas', text: 'As seis abas de Analytics' },
    {
      kind: 'cards',
      columns: 3,
      items: [
        {
          title: 'Visão geral',
          subtitle: 'O retrato do período',
          description: 'Visitas e visitantes no gráfico diário, visitas engajadas, tempo médio, os quatro degraus até o formulário, o bloco do Clarity e o que cada canal gerou em leads, pipeline e receita.',
          meta: 'GA4 + Clarity + rastreador + CRM',
          routeLink: '/analytics',
        },
        {
          title: 'Sessões e Tempo real',
          subtitle: 'Visita a visita',
          description: 'Sessões lista as visitas gravadas pelo rastreador, com canal, páginas, duração e etapa alcançada, e marca os leads parciais. Tempo real atualiza a cada quinze segundos quem interagiu nos últimos cinco minutos.',
          meta: 'Rastreador próprio',
        },
        {
          title: 'Campanhas, Funil e Rastreamento',
          subtitle: 'Comparar, achar a queda e confiar',
          description: 'Campanhas compara por campanha, canal, peça ou página de entrada. Funil aponta a maior queda entre etapas. Rastreamento diz se as fontes estão conectadas e qual a qualidade dos dados.',
          meta: 'Confira o Rastreamento antes de concluir',
        },
      ],
    },
    {
      kind: 'callout',
      tone: 'info',
      title: 'Primeiro toque é o padrão',
      body: 'No canto do Analytics ficam dois filtros globais: Período e Atribuição. Primeiro toque dá o crédito a quem trouxe a pessoa originalmente; último toque, à campanha do envio. O padrão é primeiro toque, porque o nosso ciclo de venda é longo.',
    },
    { kind: 'heading', id: 'trafego-abas', text: 'Tráfego: Orgânico e Pago' },
    {
      kind: 'prose',
      paragraphs: [
        'Em Orgânico, a aba Geral compara canais em até noventa e dois dias, a aba Links é onde nascem os links rastreados (avulso para lugar fixo, peça para uma arte publicada em vários lugares) e a aba Instagram lê o perfil direto da Meta, sem alterar nada lá.',
        'A aba Pago só lê os anúncios da Meta: gasto e impressões vêm de lá, enquanto faturamento, vendas e leads vêm do CRM. As chavinhas de ligar e pausar ficam desativadas de propósito — editar anúncio é na Meta.',
      ],
    },
    {
      kind: 'checklist',
      title: 'Diferenças que confundem',
      items: [
        { label: 'Lead não é inscrição', detail: 'Lead é quem pediu contato ou diagnóstico; inscrição é newsletter ou material. Só lead entra na conta de clique para lead.' },
        { label: 'Lucro não é margem', detail: 'Na aba Pago, lucro é faturamento menos o gasto em mídia, sem nenhum outro custo. ROAS é faturamento dividido por gasto.' },
        { label: 'Traço não é zero', detail: 'Um traço quer dizer dado não entregue pela fonte (a Meta, por exemplo, fecha o Instagram só no dia seguinte). Zero é zero mesmo.' },
      ],
    },
    { kind: 'heading', id: 'nao-batem', text: 'Quando dois números não batem' },
    {
      kind: 'steps',
      title: 'Cheque nesta ordem',
      items: [
        { title: '1. Período', description: 'Os atalhos de período variam entre as telas, e algumas fontes fecham o dia depois. Compare sempre a mesma janela.' },
        { title: '2. Janela do que se conta', description: 'O bloco de canais conta leads criados no período e a receita que eles geraram depois; a aba Pago conta o gasto do período. São recortes diferentes de propósito.' },
        { title: '3. Fonte', description: 'Google Analytics, o rastreador do Kalidash e a Meta medem coisas diferentes e nunca cravam o mesmo número. Diga em reunião de qual fonte veio o dado.' },
      ],
    },
    {
      kind: 'faq',
      items: [
        {
          question: 'Por que aparecem leads "sem campanha" na aba Campanhas?',
          answer: 'São leads que entraram por um link sem UTM. Eles ficam fora da quebra por campanha: entram no CRM, mas ninguém sabe de onde vieram. É o custo de divulgar link sem passar pela aba Links.',
        },
        {
          question: 'A taxa de visita para lead parece baixa demais. Está errada?',
          answer: 'Ela conta só leads vindos do site, sem outbound e sem projetos conectados, dividido pelas sessões do GA4. Prospecção e LPs externas não entram nessa conta.',
        },
        {
          question: 'Quando devo abrir a gravação no Clarity?',
          answer: 'Quando cliques de raiva, cliques sem efeito ou retorno imediato passam de dez por cento, ou quando erros de script passam de cinco por cento.',
        },
      ],
    },
  ],
};

const PROJETOS_CONECTADOS: DocSection = {
  id: 'projetos-conectados-lp',
  audience: 'team',
  group: 'Conteúdo & Conexões',
  title: 'Ligar uma landing page ao CRM (connect.js)',
  subtitle: 'Do "Conectar projeto" ao primeiro lead de teste chegando em Leads, sem mexer no visual da página.',
  summary:
    'Passo a passo de projetos conectados: cadastrar o site e as origens aceitas, apontar o funil de entrada, cadastrar o formulário pelo seletor, emitir a chave do snippet, instalar a tag e testar com a etiqueta Teste.',
  readingTime: '7 min',
  areas: ['Conteúdo & Conexões'],
  keywords: ['projetos conectados', 'connect.js', 'landing page', 'lp', 'snippet', 'token', 'chave', 'origem', 'formulario', 'seletor', 'teste'],
  routeLink: '/projetos',
  routeLabel: 'Abrir Projetos conectados',
  blocks: [
    {
      kind: 'prose',
      paragraphs: [
        'Projeto conectado é qualquer página de fora — WordPress, Next, HTML puro — que entrega formulários ao CRM. O caminho é sempre o mesmo: a página carrega o `connect.js` com a chave do projeto; no envio, o script manda os dados à API, que confere chave e origem e cria o lead no funil escolhido. O visual e o envio normal da página continuam como estavam.',
        'A tela tem três abas: Projetos lista os sites com o funil de destino, os envios, o último envio e a situação; Integrações traz o passo a passo da instalação e o formulário de teste; e Chaves de API gerencia os tokens. O menu só aparece para quem tem permissão de gerenciar tokens.',
      ],
    },
    {
      kind: 'steps',
      title: 'Conectar uma página nova',
      items: [
        { title: '1. Conectar projeto', description: 'Dê um nome e cole a URL com https. Só envios dessa origem são aceitos; domínio extra ou ambiente de preview vão em Outras origens aceitas, uma por linha.' },
        { title: '2. Escolher onde o lead cai', description: 'Selecione o funil e a coluna de entrada — a lista só traz colunas do tipo lead. Em Fonte do lead, defina como a origem aparece no CRM; em branco, vale o nome do projeto.' },
        { title: '3. Decidir sobre conversões de mídia', description: 'Ligue para disparar evento no Pixel da Meta e no Analytics quando a LP é nossa. Em página de cliente, deixe desligado.' },
        { title: '4. Cadastrar o formulário', description: 'Em Adicionar formulário, o nome vira etiqueta no lead e o seletor é o id ou a classe do HTML (por exemplo #form-contato). Funciona inclusive em formulário que abre dentro de janela.' },
        { title: '5. Emitir a chave e instalar', description: 'Em Chaves de API, crie um token do tipo Snippet, escolha o projeto, o ambiente e a validade; cole a tag pronta antes do fim do body da página.' },
      ],
    },
    {
      kind: 'callout',
      tone: 'danger',
      title: 'O token aparece uma vez só',
      body: 'Ao criar a chave, o token e a tag pronta aparecem uma única vez. Copie na hora e guarde num cofre de senhas, ou cole direto na página. Perdeu, não há como recuperar: só revogar e criar outro.',
    },
    {
      kind: 'prose',
      paragraphs: [
        'Os sete campos que o script entende — nome, e-mail, telefone, empresa, cargo, interesse e mensagem — são detectados sozinhos; só preencha os seletores se o HTML fugir do padrão. Se a página tem caixa de aceite, informe o seletor dela: desmarcada, o envio não sai.',
        'Além dos campos, o `connect.js` manda primeiro e último toque (guardados por noventa dias), endereço da página, dispositivo e os cliques de anúncio do Google e da Meta, e dispara os eventos de Meta, Analytics e Clarity com o mesmo identificador, sem duplicar o lead.',
      ],
    },
    {
      kind: 'checklist',
      title: 'Antes de dizer que a LP está conectada',
      items: [
        { label: 'A situação do projeto não pede nada', detail: 'A lista mostra o que falta: "Sem funil", "Falta a chave", "Falta o formulário" ou "Só em teste". "Aguardando envio" quer dizer que está tudo configurado; "Recebendo", que já chegou lead. Abra a linha para ver formulários, chaves e origens aceitas.' },
        { label: 'O teste chegou em Leads', detail: 'Copie o formulário de teste da aba Integrações, use a chave de ambiente Teste e envie: em segundos o lead aparece com as etiquetas do projeto, do formulário e a etiqueta Teste.' },
        { label: 'O limite de envios é suficiente', detail: 'O script aceita dez envios por minuto por visitante e sessenta por minuto por chave. O campo invisível website barra robôs.' },
      ],
    },
    {
      kind: 'callout',
      tone: 'warning',
      title: 'Duas ações sem volta',
      body: 'Revogar um token corta o acesso na hora. Desconectar o projeto bloqueia novos envios imediatamente, mas preserva os leads já recebidos — depois disso, revogue as chaves dele uma a uma.',
    },
  ],
};

const ACESSO_EQUIPE: DocSection = {
  id: 'acesso-equipe-chaves',
  audience: 'team',
  group: 'Conteúdo & Conexões',
  title: 'Entrar, perfis, equipe e chaves de API',
  subtitle: 'Login com Google, o que cada perfil enxerga, como convidar alguém e o que fica registrado na auditoria.',
  summary:
    'Como funciona o acesso ao Kalidash: login só com a conta Google convidada, sessão de sete dias, os três perfis, o convite que libera o acesso sem mandar e-mail, e as oito abas de Configurações.',
  readingTime: '5 min',
  areas: ['Conteúdo & Conexões', 'CRM & Vendas'],
  keywords: ['login', 'google', 'sso', 'perfil', 'admin', 'gerente', 'vendedor', 'equipe', 'convite', 'permissoes', 'token', 'mcp', 'auditoria', 'configuracoes'],
  routeLink: '/docs',
  routeLabel: 'Voltar à Documentação',
  blocks: [
    {
      kind: 'prose',
      paragraphs: [
        'O endereço é admin.kalidash.com. Quem abrir o endereço antigo (kalidash-site-admin.vercel.app) é levado para o novo e entra com o Google mais uma vez.',
        'O Kalidash não tem senha própria: o acesso é com a conta Google do e-mail que foi convidado, e a sessão dura sete dias desde o último uso. Se aparecer acesso negado, não é bug — é um e-mail que ainda não foi convidado ou uma conta desativada.',
        'Suas Configurações abrem clicando no seu nome, no rodapé da barra lateral. São oito abas: perfil, equipe e acessos, permissões, tokens, MCP, notificações, webhooks e auditoria. O que o seu perfil não libera aparece bloqueado em vez de sumir.',
      ],
    },
    {
      kind: 'table',
      caption: 'Os três perfis no dia a dia',
      columns: ['Perfil', 'Enxerga', 'Não faz'],
      rows: [
        ['Vendedor', 'Os próprios leads e oportunidades, Pessoas e Empresas com CPF mascarado, Tarefas.', 'Publicar no blog, abrir Tráfego, mexer em pipelines ou emitir token.'],
        ['Gerente', 'Tudo do comercial do time, conteúdo, automações, projetos conectados e métricas.', 'Convidar pessoa, trocar perfil de alguém ou desativar conta.'],
        ['Admin', 'Tudo, inclusive revelar CPF e administrar a equipe.', '—'],
      ],
    },
    {
      kind: 'callout',
      tone: 'warning',
      title: 'O convite não manda e-mail',
      body: 'Em Equipe e acessos, convidar uma pessoa libera o acesso daquele e-mail do Google — mas nenhuma mensagem é enviada. Mande você o endereço do admin para a pessoa; o status dela vira Ativo no primeiro login.',
    },
    {
      kind: 'checklist',
      title: 'Detalhes que evitam chamado',
      items: [
        { label: 'A foto do perfil é local', detail: 'A imagem que você escolhe em Meu perfil vale só naquele navegador; em outro aparece a foto da conta Google.' },
        { label: 'Troca de perfil vale na hora', detail: 'A sessão dura sete dias, mas mudança de perfil ou desativação feita por um Admin tem efeito imediato.' },
        { label: 'Revelar CPF fica registrado', detail: 'Toda revelação de documento entra no log de auditoria com quem viu e quando. Use só quando precisar faturar.' },
        { label: 'Token de snippet só cria lead', detail: 'A chave que vai no HTML de uma landing page não lê nada do CRM. Para integração que lê dados, use um token com escopo de leitura.' },
      ],
    },
  ],
};

export const ONBOARDING_TEAM_DOCS: DocSection[] = [METRICAS, PROJETOS_CONECTADOS, ACESSO_EQUIPE];

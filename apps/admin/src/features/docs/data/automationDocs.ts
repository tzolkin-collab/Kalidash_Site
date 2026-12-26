import type { DocSection } from './types.ts';

// Automações de funil, e-mails por evento e webhooks (entrada e saída). Arquivo próprio para não disputar
// teamDocs.ts / devDocs.ts com outras frentes; index.ts junta tudo.

export const AUTOMATION_TEAM_DOC: DocSection = {
  id: 'automacoes-e-webhooks',
  audience: 'team',
  group: 'Conteúdo & Conexões',
  title: 'Automações de funil e webhooks',
  subtitle: 'Motor no servidor, condições SE/E/OU, variáveis, simulador de regras e webhooks de entrada/saída',
  summary: 'Regras de funil que rodam 24/7 no servidor com condições SE/E/OU, atraso em minutos/horas/dias, variáveis {{...}}, simulação antes de salvar (Testar regra) e webhooks para ligar Simpla, ManyChat, Zapier ou HubSpot.',
  readingTime: '7 min',
  areas: ['Conteúdo & Conexões', 'CRM & Vendas'],
  keywords: ['automacoes', 'automação', 'webhook', 'webhooks', 'simpla', 'checkout', 'zapier', 'hubspot', 'pos-venda', 'conversao offline', 'meta', 'ganho', 'execucoes', 'passos', 'condicoes', 'variaveis', 'simular', 'testar', 'claude', 'mcp'],
  routeLink: '/automacoes',
  routeLabel: 'Abrir Automações',
  blocks: [
    { kind: 'heading', id: 'o-que-roda-no-servidor', text: 'O que roda no servidor' },
    {
      kind: 'prose',
      paragraphs: [
        'Cada regra tem duas partes: "Quando" (o que acontece) e "Então" (o que o Kalidash faz, em ordem). "Só em alguns casos" acrescenta filtros. "Nova regra" começa por modelos prontos. Com as automações de funil ligadas, o servidor roda tudo sozinho (leads do site, LPs conectadas, compras por webhook ou alertas de SLA/estagnação), mesmo com o navegador fechado.',
        'Na lista de Automações, a regra só traz um aviso quando algo impede que ela rode inteira no servidor (por exemplo, o envio de e-mail desligado). Ao abrir uma regra, "Testar com um registro" simula contra qualquer lead ou oportunidade real sem gravar nada no CRM.',
        'As mesmas regras aparecem em Funis visuais, dentro de cada etapa, junto com os webhooks: os de entrada chegam por cima da etapa de destino e os de saída ficam depois do fim do funil. Dá para criar e editar regras e webhooks direto ali.',
      ],
    },
    {
      kind: 'table',
      caption: 'O que o motor do servidor executa hoje (11 gatilhos e 14 ações)',
      columns: ['Recurso', 'O que faz'],
      rows: [
        ['Gatilhos (11)', 'Novo lead entrou, Lead enviou outro formulário (re-engajamento na dedup D29), Lead qualificado, Lead descartado, Lead sem contato (SLA), Oportunidade criada, Mudou de etapa, Oportunidade parada na etapa, Oportunidade ganha, Oportunidade perdida, Webhook recebido (qualquer um do funil ou um webhook de entrada específico).'],
        ['Condições (SE / E / OU) e fluxo', 'Filtra por Fonte, Origem, Valor, Prioridade, Etapa, Tags, UTMs (utm_source, utm_campaign, utm_medium, utm_content) ou campos personalizados do funil e respostas de formulário. Com "Quando esta regra rodar, não rodar as que vêm depois dela" (stopAfterMatch), uma regra VIP impede que a regra padrão de rodízio abaixo rode junto.'],
        ['Ações (14)', 'Enviar e-mail com modelo (com todas as variáveis do registro escapadas com segurança), Criar tarefa (atribuída automaticamente ao responsável do registro) / concluir tarefa, Notificar alguém da equipe (sino real), Criar nota automática, Definir campo personalizado (sem sobrescrever UTMs/respostas), Adicionar/remover tag, Definir prioridade, Mover de etapa, Abrir oportunidade em outro funil (pós-venda herdando origem/UTMs/respostas), Atribuir responsável (pessoa fixa ou rodízio do funil) e Chamar webhook (URL direta ou destino com cabeçalhos cifrados + JSON customizado para WhatsApp/Slack/n8n).'],
        ['Atraso inteligente e variáveis', 'Atraso em minutos, horas ou dias (ex.: tarefa com prazo de 30 min para follow-up). Ações agendadas são canceladas automaticamente (status Cancelado) se o lead for qualificado/descartado, a oportunidade avançar/fechar ou as condições não baterem mais na hora de rodar. Textos, e-mails e corpos JSON aceitam variáveis dinâmicas como {{lead.nome}}, {{primeiro_nome}}, {{empresa}}, {{valor}}, {{fonte}}, {{utm_campaign}}, {{etapa}} e {{custom.chave}}.'],
      ],
    },
    {
      kind: 'callout',
      tone: 'tip',
      title: 'Como pedir ao Claude (via MCP) para montar ou revisar automações',
      body: 'Você pode pedir ao Claude conectado no MCP: "Leia os funis e as automações ativas, sugira regras para o Q4 com gatilho lead.criado filtrando por fonte/UTM ou campo personalizado e use as variáveis {{lead.nome}}, {{empresa}} e {{fonte}}". Depois abra a regra no editor e clique em "Executar simulação" para conferir antes de ativar.',
    },
    {
      kind: 'callout',
      tone: 'tip',
      title: 'Ganho com valor',
      body: 'Quando a oportunidade chega a uma etapa de ganho, o Kalidash grava a data e o valor do ganho (é o que aparece no dashboard), manda o e-mail de boas-vindas ao cliente se o fluxo estiver ligado, atualiza o HubSpot e, se o lead veio de anúncio, envia a conversão offline (Purchase) para a Meta.',
    },
    { kind: 'heading', id: 'pos-venda', text: 'Pós-venda: o ganho abre outro funil' },
    {
      kind: 'steps',
      items: [
        { title: 'Abra o template ou o passo do funil de venda', description: 'Crie um passo com o gatilho "Oportunidade ganha".' },
        { title: 'Ação "Abrir oportunidade em outro funil"', description: 'Escolha o funil de pós-venda e, se quiser, a etapa. Sem etapa, ela entra na primeira etapa aberta.' },
        { title: 'Pronto', description: 'Cada ganho abre uma oportunidade no outro funil, para o mesmo contato e empresa. Ganhar de novo não duplica.' },
      ],
    },
    { kind: 'heading', id: 'emails-por-evento', text: 'E-mails por evento' },
    {
      kind: 'prose',
      paragraphs: [
        'Os e-mails saem sempre pela fila do servidor (Automações → E-mails automáticos → histórico), com nova tentativa se o envio falhar. Há dois jeitos de disparar:',
        'Fluxos prontos (lead novo, inscrição na newsletter, pedido de material, cliente ganho): é só ligar e escolher o modelo. Passos de funil: a ação "Enviar e-mail com um modelo" usa um modelo da página E-mails.',
      ],
    },
    { kind: 'heading', id: 'webhooks', text: 'Webhooks (Automações → Webhooks)' },
    {
      kind: 'cards',
      columns: 2,
      items: [
        {
          title: 'Entrada: receber de outra ferramenta',
          description: 'Cada webhook tem um endereço próprio. O checkout (ou a Simpla, o Zapier) chama esse endereço quando há uma compra. O Kalidash acha a oportunidade pelo e-mail (ou cria lead e oportunidade) e leva para a etapa escolhida. Escolhendo a etapa de ganho, a venda entra no dashboard com o valor recebido.',
          meta: 'Dica: crie um webhook para "checkout iniciado" e outro para "compra paga".',
          routeLink: '/automacoes/webhooks',
        },
        {
          title: 'Saída: avisar outra ferramenta',
          description: 'Quando uma oportunidade é criada, muda de etapa, é ganha ou perdida, o Kalidash envia um POST para o endereço cadastrado (HubSpot, Zapier, Make…). Se o destino estiver fora do ar, tenta de novo até 5 vezes.',
          meta: 'O botão de teste manda um exemplo na hora.',
          routeLink: '/automacoes/webhooks',
        },
      ],
    },
    {
      kind: 'faq',
      items: [
        { question: 'Chegou uma compra e nada aconteceu. Onde vejo?', answer: 'Em Configurações → Webhooks, no ícone de histórico do webhook de entrada. Cada envio aparece como Processado, Ignorado (status fora da lista aceita) ou Falhou, com o motivo e o corpo recebido.' },
        { question: 'Um passo falhou. Dá para tentar de novo?', answer: 'Sim. Em Automações → Execuções, filtre por "Falhou" e use o botão de tentar de novo. O motivo do erro aparece na linha.' },
        { question: 'O endereço do webhook de entrada vazou.', answer: 'Edite o webhook e clique em "Gerar novo endereço e chave". O antigo para de funcionar na hora; atualize o endereço na ferramenta de fora.' },
      ],
    },
  ],
};

export const AUTOMATION_DEV_DOC: DocSection = {
  id: 'dev-automacoes-webhooks',
  audience: 'dev',
  group: 'APIs & Contratos',
  title: 'Automações de funil e webhooks: contrato da API',
  subtitle: 'Worker dos passos, fila de e-mail, webhooks de entrada e saída, assinatura e tentativas',
  summary: 'Como o servidor executa Pipeline.config.steps (AutomationJob), os endereços e o mapeamento dos webhooks de entrada, o corpo e a assinatura HMAC dos webhooks de saída e as variáveis de ambiente.',
  readingTime: '8 min',
  keywords: ['automationjob', 'funnel_automations', 'webhooks_in', 'webhooks_out', 'hmac', 'x-kalidash-signature', 'webhookdelivery', 'inboundwebhook', 'funnel_automations=0', 'workflow_api', 'emailjob', 'passo-de-funil'],
  routeLink: '/configuracoes/webhooks',
  routeLabel: 'Abrir Webhooks',
  blocks: [
    { kind: 'heading', id: 'ligar', text: 'Ligar e desligar' },
    {
      kind: 'table',
      columns: ['Variável', 'Efeito'],
      rows: [
        ['WORKFLOW_API=1 + CRM_API=1', 'Liga as automações de funil e os webhooks (rotas /api/automations/* e /api/webhooks/*, workers e tabelas).'],
        ['FUNNEL_AUTOMATIONS=0', 'Desliga só isso (kill switch), mantendo o CRM na API. O admin volta a rodar os passos no navegador.'],
        ['EMAIL_AUTOMATIONS=1', 'Liga a fila de e-mail. Sem ela, a ação "Enviar e-mail" falha de vez com "automações de e-mail desligadas".'],
        ['AUTOMATION_WORKER_SECONDS', 'Intervalo dos workers de passos e de webhooks de saída (padrão 15).'],
        ['WEBHOOK_ALLOW_PRIVATE=1', 'Só para testes locais: aceita http:// e IPs privados como destino de saída.'],
      ],
    },
    { kind: 'heading', id: 'passos', text: 'Execução dos passos (funnel_automations.go)' },
    {
      kind: 'prose',
      paragraphs: [
        'Os eventos lead.criado, oportunidade.criada, oportunidade.mudou_de_etapa, oportunidade.ganha e oportunidade.perdida leem Pipeline.config.steps e gravam uma linha de AutomationJob por ação. A chave de idempotência é pipeline:passo:ação:evento:etapa:tipo:id, então o mesmo evento repetido não duplica nada.',
        'Ações que o servidor não conhece ficam SKIPPED. delayDays vira runAt (menos em tarefa.criar, onde vira o prazo). Mover de etapa e abrir em outro funil disparam novos eventos até a profundidade 3, o que impede laços. Falha temporária tenta de novo com espera crescente (até 5 vezes); erro de configuração falha de vez. POST /api/automations/runs/{id}/retry devolve o job à fila.',
        'email.enviar entra na fila EmailJob (automationId "passo-de-funil", label = passo · ação). O detalhe é o id do modelo (et_… ou hs:…) ou o formato antigo "Modelo: nome".',
      ],
    },
    { kind: 'heading', id: 'entrada', text: 'Webhook de entrada' },
    {
      kind: 'code',
      title: 'POST /api/webhooks/in/{token} (JSON ou form-urlencoded, até 256 KB, 120/min por webhook)',
      language: 'json',
      code: `{
  "event": "purchase.paid",
  "customer": { "email": "cliente@exemplo.com", "name": "Ana Souza", "phone": "+55 11 99999-0000" },
  "amount": 49700,
  "status": "paid"
}`,
    },
    {
      kind: 'prose',
      paragraphs: [
        'O mapeamento do webhook diz onde estão email, name, phone, value e status (caminhos com ponto, índices de lista, sem diferenciar maiúsculas). Em branco, a API tenta os nomes comuns. value aceita "1.234,56", "R$ 497" ou centavos (valueInCents). Com statusValues preenchido, os outros status voltam 200 com IGNORED.',
        'Ordem de busca: oportunidade não perdida do mesmo e-mail no funil → oportunidade de um lead qualificado → lead ativo (é qualificado) → senão cria lead (origem = nome do webhook) e oportunidade. Depois move para a etapa do webhook com o valor; etapa WON grava wonAt e dispara a conversão offline e os webhooks de saída.',
        'Resposta: 200 {status: OK | IGNORED, note, opportunityId, created}; 422 FAILED quando falta o e-mail ou a etapa barra (o motivo vai em note); 500 em erro de gravação (pode reenviar); 401 para assinatura inválida; 404 para token desconhecido ou webhook desligado; 429 acima do limite.',
      ],
    },
    {
      kind: 'code',
      title: 'Assinatura opcional da entrada (requireSignature)',
      language: 'text',
      code: `X-Kalidash-Signature: sha256=<hex HMAC-SHA256(secret, corpo)>
# ou o cabeçalho X-Hub-Signature-256 no mesmo formato`,
    },
    { kind: 'heading', id: 'saida', text: 'Webhook de saída' },
    {
      kind: 'code',
      title: 'Corpo enviado (POST, application/json)',
      language: 'json',
      code: `{
  "event": "oportunidade.ganha",
  "eventLabel": "Oportunidade ganha",
  "occurredAt": "2026-12-07T14:03:11Z",
  "opportunity": {
    "id": "opp_…", "title": "Ana Souza", "value": 497, "currency": "BRL",
    "pipeline": { "id": "q4", "name": "Q4" },
    "stage": { "id": "q4:ganho", "name": "Ganho", "kind": "WON" },
    "fromStage": { "id": "q4:neg", "name": "Negociação", "kind": "OPEN" },
    "wonAt": "2026-12-07T14:03:11Z", "ownerId": "", "tags": [], "createdAt": "…"
  },
  "lead": { "leadId": "…", "origin": "INBOUND", "source": "Checkout pago", "utm": { "utm_source": "meta" } },
  "contact": { "id": "…", "name": "Ana Souza", "email": "cliente@exemplo.com", "phone": "" },
  "company": { "id": "…", "name": "Empresa" }
}`,
    },
    {
      kind: 'code',
      title: 'Cabeçalhos e verificação',
      language: 'text',
      code: `X-Kalidash-Event: oportunidade.ganha
X-Kalidash-Delivery: <id do envio, use para não processar duas vezes>
X-Kalidash-Signature: t=<unix>,v1=<hex>
User-Agent: Kalidash-Webhooks/1.0

v1 = hex(HMAC-SHA256(secret, "<t>.<corpo cru>"))
Recuse se t estiver a mais de 5 minutos do seu relógio.`,
    },
    {
      kind: 'table',
      caption: 'Tentativas',
      columns: ['Resposta do destino', 'O que acontece'],
      rows: [
        ['2xx', 'Entregue (SENT).'],
        ['408, 429, 5xx, timeout, sem conexão', 'Nova tentativa com espera crescente, até 5 vezes; depois FAILED.'],
        ['Outros 4xx', 'FAILED na hora (erro do destino). Dá para reenviar pela tela ou por POST /api/webhooks/deliveries/{id}/retry.'],
      ],
    },
    {
      kind: 'callout',
      tone: 'warning',
      title: 'Segurança dos destinos',
      body: 'Só https, sem usuário e senha na URL, sem seguir redirecionamento e sem IP privado ou de loopback (checado na hora da conexão, contra DNS rebinding). Os segredos aparecem só para quem tem automations:manage.',
    },
    {
      kind: 'table',
      caption: 'Rotas (escopo automations:manage; leitura de execuções com pipelines:read)',
      columns: ['Rota', 'Uso'],
      rows: [
        ['GET /api/automations/status', 'O que está ligado e quais ações e eventos o servidor roda.'],
        ['GET /api/automations/runs?status=&pipelineId=&entityId=', 'Execuções dos passos (até 500).'],
        ['GET|POST /api/webhooks/outbound, GET|PUT|DELETE /outbound/{id}, POST /outbound/{id}/test', 'Webhooks de saída (o segredo de assinatura aparece só na resposta do POST de criação).'],
        ['GET /api/webhooks/deliveries?webhookId=&status=, POST /deliveries/{id}/retry', 'Envios de saída.'],
        ['GET|POST /api/webhooks/inbound, PUT|DELETE /inbound/{id}, GET /inbound/{id}/events, POST /inbound/{id}/rotate, POST /inbound/{id}/test', 'Webhooks de entrada, registro dos últimos 200 recebidos e teste com um corpo de exemplo.'],
      ],
    },
  ],
};

# Onboarding de Conexões e Conta: transcrição

Transcrição da narração dos vídeos desta série, na ordem em que ela é falada.

## O que são conexões e conta

Este é o onboarding de Conexões e conta do Kalidash. Aqui você aprende a ligar landing pages ao CRM, gerenciar equipe, permissões e chaves, e achar a Documentação no fim do menu. Suas Configurações abrem clicando no seu nome, no rodapé.

O caminho é sempre igual: a página carrega o connect.js com a chave do projeto. No envio do formulário, o script manda os dados à API, que valida chave e origem e cria o lead no funil escolhido, sem mudar o visual da página.

## Entrar e o que você enxerga

O Kalidash não tem senha própria: entre com o Google usando o e-mail convidado. A sessão dura sete dias desde o último uso. Se der acesso negado, peça a um Admin para convidar ou reativar sua conta.

São três perfis: Admin vê tudo; Gerente opera CRM, blog, automações e projetos conectados; Vendedor trabalha os próprios leads. Telas fora do seu perfil somem do menu ou avisam sem permissão, como Projetos, que pede gerenciar tokens.

## Projetos conectados: a lista

Projeto conectado é qualquer LP ou site — WordPress, Next ou HTML — que envia formulários ao CRM pelo snippet. São três abas: Projetos lista os sites, Integrações mostra a instalação e Chaves de API gerencia os tokens.

Cada projeto traz dois selos obrigatórios à direita: chaves ativas e formulários cadastrados. Sem chave, nenhum envio entra; sem formulário, o script não observa nada. Abrindo o cartão, você vê total de envios, funil de entrada e origens aceitas.

## Conectar uma landing page

Clique em Conectar projeto, dê um nome e cole a URL com agá tê tê pê esse. Só envios dessa origem são aceitos. Havendo domínio extra ou preview, coloque em Outras origens aceitas, uma por linha.

Escolha o funil e a coluna de entrada — a lista só traz colunas de lead. Em Fonte do lead, defina como a origem aparece no CRM; vazio, assume o nome do projeto.

Conversões de mídia decide se cada lead dispara evento no Pixel da Meta e no Analytics da Kalidash. Ligue só nas LPs próprias; em projeto de cliente, deixe desligado. Clique em Conectar — depois, cadastre o formulário e emita a chave.

## Formulários rastreados

No projeto aberto, clique em Adicionar formulário. O nome vira etiqueta no lead. O seletor é o ID ou classe no HTML, como cerquilha form-contato — funciona até em formulários que abrem dentro de janelas.

Os sete campos — nome, e-mail, telefone, empresa, cargo, interesse e mensagem — funcionam no automático; só preencha se o HTML fugir do padrão. Se houver caixa de aceite, informe o seletor: desmarcada, não envia.

Além dos campos, o connect.js envia primeiro e último toque por noventa dias, endereço da página, dispositivo e cliques do Google e da Meta. Também dispara os eventos da Meta, Analytics e Clarity com o mesmo identificador, sem duplicar o lead.

## A chave do snippet, a instalação e o teste

Em Chaves de API, clique em Criar token e escolha Snippet de um projeto: vai no HTML, só cria lead e nunca lê nada. Defina o projeto, ambiente Produção ou Teste — que aplica a etiqueta Teste — e validade.

Criado, o token e a tag pronta aparecem uma única vez. Copie agora e guarde num cofre de senhas ou cole direto na página. Se perder, não há como recuperar: é preciso revogar e criar outro.

Na aba Integrações está o passo a passo: cole a tag antes do fim do body. O script não altera o visual nem o envio normal, e limita spam a dez envios por minuto por visitante e sessenta por chave.

Para testar, copie o formulário de teste na aba Integrações, cole numa página com a chave de teste e envie. O campo invisível website barra robôs. Em segundos, o lead chega em Leads com as etiquetas do projeto, formulário e Teste.

Duas ações sem volta: revogar um token corta o acesso na hora. Desconectar o projeto bloqueia novos envios imediatamente, mas preserva os leads já recebidos — depois, revogue as chaves dele uma a uma.

## Configurações: a sua conta

Clique no seu nome, no rodapé da barra lateral, para abrir as Configurações. São oito abas: perfil, equipe, permissões, tokens, MCP, notificações, webhooks e auditoria. O que o seu perfil não libera aparece bloqueado.

Em Meu perfil, a foto vale só neste navegador; em outro, aparece a do Google. O login é Google SSO, sem senha. A sessão dura sete dias, mas troca de perfil ou desativação feita por um Admin vale na hora.

## Equipe e convites

Em Equipe e acessos, clique em Convidar pessoa com nome, perfil e o e-mail exato do Google. Atenção: o sistema não envia e-mail, apenas libera o acesso. Mande o link do admin; o status vira Ativo no primeiro login.

Troque o perfil de alguém pelo seletor da linha. Alguns vêm travados por segurança: você não altera o próprio perfil, o último Admin não pode deixar de ser Admin e a conta Admin principal é definida no servidor.

Quem sai é desativado, não apagado, preservando histórico e permitindo reativação. Atenção: tokens criados por essa pessoa pertencem à organização e seguem ativos — revogue em Tokens de API o que não deve continuar.

## Permissões por pessoa

Em Permissões, escolha a pessoa à esquerda — a bolinha marca quem tem ajustes individuais. Comece pelo perfil base: Admin, Gerente ou Vendedor. Um clique define o pacote inteiro, mas atenção: trocar o perfil descarta os ajustes anteriores.

Abaixo, em Ajustar permissões, ligue ou desligue itens por área ou marque o grupo inteiro. O que foge do perfil base ganha etiqueta Extra ou Removida, deixando claro depois o que foi alterado à mão.

Clique em Salvar permissões e a mudança vale na próxima ação da pessoa. Quando a tela abrir só de leitura com cadeado, é proteção: não dá para editar o próprio acesso, o Admin principal ou uma pessoa desativada.

## Tokens de API e agentes de IA

Em Tokens de API, o tipo Servidor ou automação conecta Zapier, n8n ou scripts. Escolha os escopos ou atalhos — o token nunca tem mais permissão do que quem criou. Use Último uso para revogar tokens esquecidos.

Em MCP e agentes você liga assistentes como Claude ou ChatGPT ao CRM. Copie o endereço do servidor ou clique em Copiar prompt para configurar sozinho. No primeiro uso, confira o endereço e aprove com suas permissões.

Mais abaixo, Agentes conectados lista quem está ligado e permite revogar na hora. Últimas chamadas traz as cinquenta ações mais recentes, com agente e responsável. E Ferramentas explica o que cada uma faz: consulta, grava, apaga ou sai do Kalidash.

## Notificações, webhooks e auditoria

Em Notificações você liga som e avisos do navegador — ambos valem só neste navegador e têm botão de teste. O sino na barra lateral nunca desliga e concentra erros, avisos e notificações do negócio.

Webhooks permitem receber eventos externos — como compra paga virando venda no funil — ou avisar outros sistemas. Alinhe com quem cuida da integração antes de criar e trate a URL como credencial. Auditoria é só leitura: mostra quem fez o quê e quando.

## Integrações: onde se vê que estão ligadas

Google Analytics, Clarity, Meta e Google Ads ficam no servidor, não em Configurações. Para conferir se estão respondendo — fontes do site, conversões e investimento — abra Analytics, aba Rastreamento, com atalhos direto para cada plataforma.

## A Documentação dentro do admin

No fim do menu, em Ajuda, fica a Documentação do admin. Duas trilhas no topo: Guia da Equipe, em português por tela, e API e Devs, técnica, com rotas, permissões e exemplos de código.

Aperte control K em qualquer página para buscar por tela, permissão ou connect.js. No Guia da Equipe dá para filtrar por área, e Copiar link envia o trecho exato no chat.

## Antes de sair

Antes de liberar uma página, confira seis itens: projeto com URL certa, funil e coluna de entrada, formulário cadastrado, chave do snippet emitida, tag antes do fim do body e envio de teste chegando em Leads.

Evite cinco erros comuns: instalar fora das origens aceitas, esquecer de cadastrar o formulário, ligar conversões de mídia em LP de cliente, fechar o token sem copiar e achar que o convite manda e-mail sozinho.

Pronto: páginas conectadas, conta, equipe e permissões no lugar. Se travar em algum passo, abra a Documentação no fim do menu ou chame a equipe. Boas conexões.

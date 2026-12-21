# Onboarding de Conexões e Conta: transcrição

Transcrição da narração dos vídeos desta série, na ordem em que ela é falada.

## O que são conexões e conta

Este é o onboarding de Conexões e conta do Kalidash. Aqui a gente cuida de duas coisas: ligar uma página de fora ao CRM, para os formulários dela virarem lead, e cuidar da sua conta e da equipe. Em vídeos curtos, você vai aprender a conectar uma landing page, emitir e revogar chaves, convidar gente, ajustar permissões e achar a ajuda dentro do próprio admin.

O caminho é sempre o mesmo. A página de fora tem uma tag do connect.js com a chave daquele projeto. Quando alguém envia o formulário, o script lê os campos e manda para a API do Kalidash. A API confere a chave e o endereço da página e cria um lead no funil que você escolheu, com a fonte do projeto. A página não muda de aparência e o envio normal dela continua funcionando.

Três lugares, três vídeos. Projetos conectados fica no grupo Conteúdo e conexões. Documentação fica no grupo Ajuda, no fim do menu. E as Configurações não têm item próprio: você chega nelas clicando no seu nome, no rodapé da barra lateral.

## Entrar e o que você enxerga

O Kalidash não tem senha própria. Na tela de entrada você clica em Entrar com Google e escolhe a conta do e-mail que foi convidado. Repare no aviso: acesso só para a equipe. Depois que entra, a sessão dura sete dias a partir do último uso.

Se a conta não estiver na equipe, ou se ela foi desativada, a resposta é esta tela: acesso negado, esta conta não faz parte da equipe do Kalidash, peça a um Admin para convidar o seu e-mail. Não é erro do sistema. Quem resolve é um Admin, na aba Equipe e acessos.

Se o servidor não responder, aparece esta outra tela: sem conexão com o servidor. O admin não abre pela metade nem mostra dados antigos; sem confirmar quem você é, ele não mostra nada. Tente de novo pelo botão e, se insistir, avise a equipe técnica.

Existem três perfis. Admin vê tudo, inclusive equipe, permissões e tokens. Gerente opera o CRM, os funis, o blog, as automações e os projetos conectados. Vendedor trabalha os próprios leads e oportunidades. Quando o seu perfil não abre uma tela, ela some do menu, ou abre dizendo sem permissão, como nesta de projetos, que pede a permissão de gerenciar tokens. Não insista: peça a um Admin.

## Projetos conectados: a lista

Projeto conectado é uma landing page ou um site que a Kalidash lança e que manda os formulários para cá. Cada envio vira um lead no funil escolhido, com a fonte daquele projeto. O que padroniza isso é o snippet, não a tecnologia do site: pode ser WordPress, Next ou HTML puro.

A tela tem três abas. Projetos é a lista dos sites conectados. Integrações explica como instalar o script e traz um formulário de teste para copiar. Chaves de API é a mesma lista de tokens que fica em Configurações: o que você emitir aqui aparece lá, e o contrário também.

Cada linha é um projeto, com o nome e o endereço. À direita ficam dois selos: quantas chaves ativas ele tem e quantos formulários estão cadastrados. Os dois precisam estar lá. Sem chave, nenhum envio é aceito. Sem formulário, o script não observa nada na página.

Aberto, o projeto mostra quatro números: quantos envios já chegaram, quando foi o último, a fonte que fica no lead e em qual funil e coluna ele entra. Mais abaixo vêm o site, as origens aceitas, a stack, a descrição e as chaves do projeto, com um atalho para emitir ou revogar. Se a lista estiver vazia, a tela convida a conectar o primeiro projeto.

## Conectar uma landing page

Para conectar uma página nova, clique em Conectar projeto. Abre um painel do lado. Ele já avisa o que vem depois: salvar aqui é só o começo, porque ainda falta cadastrar o formulário e emitir a chave do snippet.

Primeiro o nome do projeto, que é como ele aparece na lista e nos relatórios. Depois a URL, com agá tê tê pê esse. Preste atenção no aviso embaixo do campo: só envios vindos deste endereço são aceitos. É isso que impede que alguém copie a sua chave e mande leads de outro site.

Agora escolha o funil dos leads e a coluna de entrada: é para onde cada envio vai cair. A lista só oferece colunas de lead; se o funil não tiver nenhuma, a tela avisa. Em Fonte do lead você escreve como essa origem aparece no lead. Deixando vazio, ela vira o nome do projeto.

Esta caixa decide se cada lead do projeto vira conversão no Pixel da Meta e no Google Analytics da Kalidash. Ligue só nas landing pages do próprio Kalidash. Em projeto de cliente, que tem pixel próprio, deixe desligada, senão a conversão vai parar na conta errada.

Se a mesma página também responde por outro endereço, como um domínio de pré-visualização, coloque em Outras origens aceitas, uma por linha. Stack e descrição são para a equipe se achar depois. Clique em Conectar e o projeto já abre na lista, ainda sem chave e sem formulário. É o que a gente resolve nos próximos dois vídeos.

## Formulários rastreados

Com o projeto aberto, desça até Formulários rastreados. Enquanto não houver nenhum, a tela avisa: o connect.js não observa nada neste projeto. Clique em Adicionar formulário.

O nome é para você, e ele também entra como etiqueta no lead. O seletor é o endereço do formulário dentro da página: o identificador, como cerquilha form-contato, ou a classe dele. Vale também para formulário que só aparece depois, dentro de uma janela, porque o script fica observando a página.

Embaixo vêm sete campos: nome, e-mail, telefone, empresa, cargo, interesse e mensagem. Deixe todos vazios na maioria das vezes: o script acha sozinho pelo nome dos campos da página, em português e em inglês. Só preencha quando a página usar nomes diferentes do normal.

Se a página tiver uma caixa de aceite, informe o seletor dela aqui. Com isso, quando a pessoa não marcar a caixa, o connect.js simplesmente não manda nada. Salve e o formulário aparece na tabela, com o seletor, os campos mapeados e quantos envios já chegaram por ele.

Além dos campos, cada envio leva a atribuição. O script guarda no navegador da pessoa o primeiro toque, com a primeira campanha, a página de entrada e de onde ela veio, e o último toque, com a campanha mais recente, por noventa dias. Vão junto o endereço da página, se é celular ou computador, e os identificadores de clique do Google e da Meta. E o script também dispara, se a página tiver, o evento da Meta, do Analytics e do Clarity, com o mesmo identificador do envio, para o lead não ser contado duas vezes.

## A chave do snippet, a instalação e o teste

A aba Chaves de API lista os tokens da organização. Cada linha mostra o nome, o pedaço visível do token, o que ele pode fazer, quando foi usado pela última vez, a validade e quem criou. Chave de projeto ainda traz, embaixo do nome, de qual projeto é o snippet.

Clique em Criar token e dê um nome que você reconheça depois. Em Tipo de chave, escolha Snippet de um projeto. É a chave que vai dentro do HTML: ela só cria lead daquele projeto e nunca lê nada. A outra opção, Servidor ou automação, a gente vê no vídeo nove.

Escolha o projeto e o ambiente. Produção é a chave de verdade. Teste serve para conferir a instalação: os leads entram marcados com a etiqueta Teste, e você apaga depois. A validade pode ser nunca expira, trinta dias, noventa, um ano ou até uma data. Para uma página que vai ficar no ar, deixe nunca expira e revogue quando precisar.

Criado, o token aparece numa janela, com a tag do script já montada embaixo. Copie agora: por segurança ele não é mostrado de novo. Guarde num cofre de senhas, ou cole direto na página. Se perder, não tem como recuperar: você revoga e cria outro.

A aba Integrações tem o passo a passo e as regras. A tag vai antes do fechamento do corpo da página. O script não toca no seu HTML nem no seu CSS e não impede o envio normal do formulário. E tem limite: dez envios por minuto por visitante e sessenta por chave, para ninguém usar a sua página como torneira de spam.

Para testar, copie o formulário de teste que está nesta mesma aba, cole numa página com a chave de teste instalada e envie. Repare no campo chamado website: ele fica invisível para pessoas e serve de armadilha. Se vier preenchido, o envio é descartado como robô. Dando certo, o lead aparece em Leads em segundos, com as etiquetas do projeto, do formulário e a etiqueta Teste.

Duas ações sem volta. Revogar um token corta o acesso de quem usa aquele token na hora, e não dá para desfazer: só criar outro. Desconectar o projeto faz o script e as chaves dele pararem de aceitar envios na hora; os leads que já chegaram ficam, e as chaves continuam na lista para você revogar uma a uma. Nos dois casos, leia a janela antes de confirmar.

## Configurações: a sua conta

Clique no seu nome, no rodapé da barra lateral, para abrir as Configurações. São oito abas: meu perfil, equipe e acessos, permissões, tokens de API, MCP e agentes, notificações, webhooks e auditoria. O que o seu perfil não abre aparece dizendo sem permissão.

Em Meu perfil, o primeiro cartão é você. Dá para carregar uma foto pelo ícone da câmera, ou remover a que está lá. Uma ressalva importante: essa foto fica guardada só neste navegador, não no servidor. Em outro computador, o que aparece é a foto da sua conta Google.

Logo abaixo fica a conta conectada, com o logo do Google, o selo de conectada e o e-mail que você usa para entrar. É só informação: não há senha para trocar aqui, nem como ligar outra conta. Quem muda o e-mail de alguém é um Admin, convidando o novo e desativando o antigo.

O último cartão é Sessão e segurança. A sessão dura sete dias a partir do último uso e termina quando você sai. Se um Admin mudar o seu perfil ou desativar o seu acesso, vale na hora, sem esperar a sessão acabar. O botão Sair está aqui e também no rodapé da barra lateral.

## Equipe e convites

A aba Equipe e acessos lista quem tem acesso. Cada linha mostra a pessoa com a foto e o e-mail, o perfil num seletor, o status e o último acesso. O status é consequência: quem nunca entrou aparece como convite enviado, quem já entrou aparece como ativo, e quem foi desativado aparece como desativado.

Para dar acesso a alguém, clique em Convidar pessoa e preencha nome, e-mail e perfil. O e-mail tem que ser exatamente o da conta Google dela, porque é por ele que o Kalidash vai reconhecê-la na entrada. Se o e-mail já estiver na equipe, a tela avisa e não deixa repetir.

Um detalhe que economiza confusão: apesar do nome do botão, nada é enviado por e-mail. O convite só libera aquele endereço para entrar. Mande você mesmo o endereço do admin para a pessoa e peça que ela entre com o Google. O status vira ativo sozinho no primeiro acesso dela.

Para trocar o perfil de alguém, basta usar o seletor da linha. Alguns ficam travados de propósito, e a dica do mouse diz o motivo: você não pode mudar o seu próprio perfil, o último Admin não pode deixar de ser Admin, e a conta Admin principal é definida no servidor.

Quem sai da equipe é desativado, não apagado: assim o histórico continua fazendo sentido. Se a pessoa tiver criado tokens de API, a janela lista quais e avisa o principal: os tokens são da organização e continuam valendo depois que ela sai. Revogue na aba Tokens de API o que não deve mais funcionar. Para voltar atrás, a mesma linha ganha o botão de reativar.

## Permissões por pessoa

A aba Permissões é o ajuste fino. À esquerda ficam as pessoas, com o perfil embaixo do nome; a bolinha marca quem tem permissões diferentes do perfil padrão. Clicando numa delas, a direita mostra tudo o que ela pode fazer hoje, e o contador diz quantas permissões de quantas ela tem.

Comece pelo perfil base: Admin, Gerente ou Vendedor. Cada cartão diz em uma linha o que aquele perfil faz e quantas permissões ele tem. Um clique já define o conjunto inteiro. Atenção: escolher outro perfil descarta os ajustes individuais daquela pessoa.

Abaixo vem o resumo em português, por área: o que ela pode fazer no CRM, no conteúdo, no Analytics, na equipe. A barrinha do lado mostra o quanto daquela área está liberado. É por aqui que se confere rápido se o acesso está grande ou pequeno demais, sem ler permissão por permissão.

Em Ajustar permissões, cada interruptor é uma permissão, agrupada por área, e dá para marcar o grupo todo de uma vez. O que foge do perfil base fica etiquetado: Extra é o que você deu a mais, Removida é o que você tirou. Assim, meses depois, ainda dá para ver o que foi mexido à mão.

Enquanto houver mudança, uma barra avisa quantas alterações não estão salvas, com Descartar e Salvar permissões. Salvando, a mudança vale na próxima vez que a pessoa usar o sistema. Em alguns casos a tela fica só de leitura, e a faixa com cadeado explica: você não pode mudar o seu próprio acesso, a conta Admin principal é definida no servidor, e pessoa desativada precisa ser reativada antes.

## Tokens de API e agentes de IA

O outro tipo de token é o de servidor ou automação: serve para o Zapier, o n8n ou um script falarem com a API. Aqui você escolhe permissão por permissão, ou usa os atalhos: somente leitura, leitura e escrita do CRM, ou tudo que posso. E é literal: um token nunca tem mais permissão do que a pessoa que o criou.

A seção Como usar mostra o exemplo de chamada, com o token no cabeçalho de autorização. Se faltar a permissão certa, a API responde erro quatrocentos e três; se o token for inválido, expirado ou revogado, quatrocentos e um. Token que não é mais usado se revoga: a coluna Último uso ajuda a achar os esquecidos, e os revogados e expirados ficam escondidos numa lista à parte.

A aba MCP e agentes liga assistentes de inteligência artificial ao CRM. O primeiro cartão traz o endereço do servidor e se ele está ligado. Você pode colar esse endereço no agente como um conector, ou clicar em Copiar prompt e colar o texto pronto no Claude, no ChatGPT ou em outro que aceite MCP: ele se configura sozinho.

Na primeira vez, o agente abre esta tela dentro do Kalidash. Ela mostra quem está pedindo, para qual endereço vai o acesso e o que ele vai poder fazer, sempre em seu nome e com as suas permissões. Confira o endereço: se o nome do agente não combinar com ele, a tela avisa em vermelho. Tudo o que o agente gravar fica no histórico com o nome dele e o seu.

Mais abaixo você acompanha o que está conectado. Agentes conectados mostra cada um com o logo do provedor, quem aprovou e quando foi usado, com o botão de revogar: revogou, corta na hora. Últimas chamadas mostra as cinquenta mais recentes, com o agente, em nome de quem, qual ferramenta e se deu certo. E a lista de ferramentas diz o que cada uma faz e de que tipo ela é: consulta, grava, apaga, ou sai do Kalidash.

## Notificações, som, tema, webhooks e auditoria

Na aba Notificações, o primeiro cartão são os sons de alerta: um sinal curto quando chegam erros, avisos ou notificações. Use o botão Testar som antes de decidir. A chave vale só para este navegador, então quem usa o admin em dois computadores precisa ligar nos dois.

O segundo cartão são as notificações do navegador, que aparecem quando o painel está em segundo plano. Ao ligar a chave, o navegador pede permissão, e o selo ao lado mostra em que pé está: permitido, aguardando permissão ou bloqueado. Se estiver bloqueado, libere nas permissões do site e tente de novo. O botão Testar notificação confirma que chegou.

O terceiro cartão lembra o que não se desliga: a caixa do sino, na barra lateral, recebe sempre as três categorias. Erros, quando falta acesso ou conexão. Avisos, quando uma regra do sistema barrou o que você tentou fazer. E notificações, o acompanhamento do negócio. O som e o aviso do navegador são só o enfeite em cima disso.

O tema não fica em Configurações: fica na barra lateral, logo acima do seu nome. Um clique em Usar tema escuro e a tela inteira troca. Hoje essa escolha não é guardada: ao recarregar a página, o admin volta ao tema claro. Se você grava vídeo ou tira print, grave no claro, que é o padrão.

Faltam duas abas. Webhooks é por onde outra ferramenta avisa o Kalidash, ou o Kalidash avisa outra ferramenta, por exemplo uma compra paga no checkout virando venda no funil. É configuração técnica: antes de criar uma, fale com quem cuida da integração, e lembre que o endereço gerado é a credencial. Auditoria é só leitura: quem fez o quê e quando, com uma busca por pessoa, ação ou alvo. É onde se confere uma mudança que ninguém assume.

## Integrações: onde se vê que estão ligadas

Uma dúvida comum: onde se ligam o Google Analytics, o Clarity, a Meta e o Google Ads? Não é em Configurações. As chaves dessas contas ficam no servidor, com quem cuida da infraestrutura, justamente para não circularem pelo painel. O que o admin mostra é se cada uma está respondendo, e isso fica em Analytics, na aba Rastreamento.

A primeira seção são as fontes do site, cada linha com o logo do serviço. Relatórios do Google Analytics, Microsoft Clarity e o rastreador de sessões do próprio Kalidash. Ao lado de cada um fica o estado: conectado, não conectado ou com erro, e a explicação em uma frase. Não conectado quer dizer que falta a chave daquele serviço na API, não que o serviço esteja quebrado.

Mais abaixo vem o envio de conversões: o que o CRM avisou à Meta e ao Google Analytics nos últimos trinta dias, com o estado de cada caminho e os últimos erros, quando existem. E as duas linhas de investimento dizem se o gasto da Meta e o do Google Ads estão entrando nas contas de custo por lead e retorno. Se aparecer não conectado, aquele gasto está de fora.

No fim da seção há atalhos para conferir na fonte: o Gerenciador de Eventos da Meta, o Google Analytics e o Clarity. Quando um número do admin não bate com o da plataforma, é por aí que se começa. As outras conexões do sistema, como a conta de envio de e-mail, o HubSpot e o armazenamento das imagens, aparecem nas telas que as usam, não aqui.

## A Documentação dentro do admin

O admin tem a própria documentação, no fim do menu, no grupo Ajuda. É a resposta para quase toda dúvida de tela: capítulos à esquerda, o texto no meio e, à direita, os títulos da página em que você está.

No topo há duas trilhas. Guia da Equipe é a sua: como operar cada tela, em português e por área. API e Devs é para quem programa, com rotas, permissões e exemplos de código. Se um capítulo parecer técnico demais, confira se você não trocou de trilha sem querer.

O jeito rápido é a busca: control K de qualquer lugar da documentação. Procure pelo nome da tela, por uma permissão ou até por connect.js. No Guia da Equipe ainda dá para filtrar por área, e cada capítulo mostra o tempo de leitura. Achou a resposta de alguém? O botão Copiar link copia o endereço daquele trecho para mandar no chat.

## Antes de sair

Antes de considerar uma página conectada, confira seis coisas. Projeto criado com a URL certa. Funil e coluna de entrada escolhidos. Formulário cadastrado com o seletor da página. Chave do snippet emitida para esse projeto. Tag instalada antes do fechamento do corpo. E um envio de teste que apareceu em Leads.

Agora os erros mais comuns. Instalar a tag num endereço que não está nas origens aceitas: a API recusa e nenhum lead entra. Esquecer de cadastrar o formulário, e o script ficar olhando para nada. Ligar conversões de mídia em projeto de cliente, mandando a conversão para a conta errada. Fechar a janela do token sem copiar. E achar que o convite avisa a pessoa por e-mail, quando quem avisa é você.

Pronto. Conexão de página, conta, equipe e permissões em um lugar só. Se travar em algum passo, abra a Documentação, no fim do menu, ou chame a equipe. Boas conexões.

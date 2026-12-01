# Newsletter Kalidash

**Proposta:** uma vez por mês, o que importa para preparar a operação para IA, em 3 minutos de leitura.
**Para quem:** quem se inscreve no blog (gestores de operação, transformação e áreas comerciais).
**Objetivo de negócio:** levar ao pedido de diagnóstico.

## O que existe

O modelo da edição mensal está em [`apps/admin/src/features/email/templates/edicao-mensal.html`](../../apps/admin/src/features/email/templates/edicao-mensal.html). Por onde ele sai depende de o HubSpot estar ligado (`HUBSPOT_TOKEN` na API):

| | Com HubSpot (hoje) | Sem HubSpot (Resend) |
|---|---|---|
| Onde se monta a edição | No HubSpot, Marketing → E-mail | Admin > Newsletter > Edições |
| Como o modelo chega lá | Botão **Copiar modelo da edição mensal** (Newsletter > Edições) e colar num modelo de e-mail em código | Botão **Modelo da edição mensal**, que cria o modelo em E-mails |
| Para quem vai | Lista ativa "Kalidash · newsletter desde é conhecido" | Segmento "Newsletter do blog" do Resend |
| Descadastro | O do HubSpot | O do Resend |

Com o HubSpot ligado, o envio pelo Resend fica fechado na API (`apps/api/internal/newsletter`): os inscritos vão para o HubSpot, e não para o segmento do Resend.

As boas-vindas de quem se inscreve já existem como a automação `newsletter-boas-vindas` (Admin > Automações).

### Quem está na lista (desde 30/11)

- Quem se inscreve no blog (topo do artigo, fim do artigo, página do blog ou banner de material) entra na **lista da
  newsletter**, não no funil de vendas. Admin > Newsletter mostra cada pessoa uma vez, com todos os lugares onde se
  inscreveu.
- **Banner "Material gratuito" do artigo:** o material é escolhido no editor do blog, no botão **Material do banner**,
  entre os materiais do módulo Materiais. Quem se cadastra no banner recebe na hora um link que abre o material, sem
  pedir código. Sem material escolhido, o banner avisa que a equipe manda por e-mail.
- As inscrições antigas, que viravam Lead no CRM, foram copiadas para a lista. Os leads continuam no CRM e podem ser
  arquivados.

## Montar uma edição no HubSpot

1. Newsletter > Edições > **Copiar modelo da edição mensal**. O HTML já vem com `{{ contact.firstname }}` e `{{ unsubscribe_link }}` no lugar das variáveis do arquivo.
2. No HubSpot, crie um modelo de e-mail em código (Marketing → Arquivos e modelos → Ferramentas de design) e cole o HTML. 🟡 HIPÓTESE: o HubSpot pede no modelo o endereço da empresa (`{{ site_settings.company_street_address_1 }}` etc.) para aceitar o envio; se reclamar, acrescente no rodapé.
3. Crie o e-mail a partir desse modelo, troque o que está entre `[COLCHETES]` e envie para a lista ativa "Kalidash · newsletter desde é conhecido".
4. Assunto, prévia, limites e checklist: os mesmos da seção abaixo.

## Montar uma edição pelo admin (sem HubSpot, 30 minutos)

1. **Crie o modelo:** Newsletter > Edições > **Modelo da edição mensal**. Ele aparece em E-mails > Modelos visuais com o nome "Newsletter: edição mensal (modelo)". Duplique ou renomeie para `Nº [N]` antes de editar, para manter o original limpo.
2. **Troque tudo o que está entre `[COLCHETES]`** e apague os blocos que não usar.
3. **Nova edição:** escolha o modelo, o público "Newsletter do blog", o assunto e a prévia.
   - **Assunto:** `Kalidash · Nº [N] — [tema]`, até 60 caracteres. O prefixo é fixo: é como o leitor reconhece a edição.
   - **Prévia:** uma frase que complete o assunto, até 90 caracteres. Não repita o assunto.
4. **Teste para mim**, confira o checklist abaixo e só então **Enviar agora** ou **Agendar**.

### Limites de cada bloco

| Bloco | Limite | Regra |
|---|---|---|
| Título | 8 palavras | A ideia do mês, não o nome da newsletter |
| Abertura | 90 palavras | O que a Kalidash viu nos clientes e por que importa. Assinada |
| Do blog | 2 ou 3 cartões | Tema, título, uma linha do que o leitor ganha, tempo de leitura |
| Um número | 1 dado | Só dado aprovado para uso público, com a fonte em uma frase |
| Material | Opcional | Um material por edição |
| CTA | 1 | Sempre "Agendar um diagnóstico". Nunca dois botões |

**Links:** todo link para o site leva `utm_source=newsletter&utm_medium=email`, o **tema** em `utm_campaign` e a **edição** em `utm_content=edicao_[N]`. O tema é o slug do artigo com `_` no lugar de `-` (`agentes-de-ia` → `agentes_de_ia`), o mesmo do link orgânico do artigo: assim o artigo soma numa campanha só no Analytics, venha da newsletter ou do Instagram. No botão do diagnóstico o tema é `diagnostico`. O modelo já traz isso; troque o `[TEMA DO ARTIGO]` e o `[N]`.

### Antes de enviar

- [ ] Teste aberto no celular e no computador.
- [ ] Todos os links funcionam e levam a UTM da edição.
- [ ] Nenhum `[COLCHETE]` sobrando.
- [ ] A saudação `{{primeiro_nome}}` e o link "Sair da lista" continuam no e-mail.
- [ ] O número está aprovado para uso público.

### Regras de forma (já seguidas pelo modelo)

- Coluna de 600px, uma só, pensada para funcionar em 320px.
- Títulos e botões em texto, nunca em imagem: chegam mesmo com imagens bloqueadas.
- Texto de 16px no corpo e botão de pelo menos 44px de altura.
- HTML abaixo de 102 KB, para o Gmail não cortar.
- A mensagem principal nas primeiras linhas: o Apple Mail troca a prévia por um resumo feito por IA.

**Atenção ao editor visual:** o modelo chega com estilos para modo escuro e para telas pequenas. Ao abrir e salvar no editor de E-mails, esses estilos do topo do HTML saem (os estilos de cada elemento ficam). O e-mail continua legível, mas fica sempre claro no modo escuro. Se isso importar numa edição, troque os colchetes direto no arquivo e crie o modelo de novo.

## Variáveis

| No arquivo | Resend (admin) | HubSpot (botão copiar) |
|---|---|---|
| `{{primeiro_nome}}` | Primeiro nome do contato (vazio se não tiver) | `{{ contact.firstname }}` |
| `{{{RESEND_UNSUBSCRIBE_URL}}}` | Descadastro do Resend; sem ele o servidor põe um rodapé | `{{ unsubscribe_link }}` |

No "Teste para mim" as variáveis vêm com os seus dados e o descadastro vira um link inerte.

## Inscritos

- **Com HubSpot:** cada inscrição vira contato no HubSpot com "Kalidash · newsletter desde" preenchido; com `HUBSPOT_NEWSLETTER_SUBSCRIPTION_ID`, entra também no tipo de assinatura da newsletter.
- **Sem HubSpot:** todo inscrito entra no segmento "Newsletter do blog" do Resend (`RESEND_NEWSLETTER_SEGMENT_ID`). "Sincronizar inscritos", na aba Edições, põe lá quem se inscreveu antes da ligação.

## Métricas

| Métrica | Meta inicial |
|---|---|
| Cliques ÷ entregues | ≥ 3% (mais confiável que abertura, que o Apple Mail infla) |
| Respostas por edição | ≥ 1 |
| Descadastros | < 0,5% por envio |
| Diagnósticos com `utm_source=newsletter` | 1 por trimestre |

## Pendências da Carol

1. Linha editorial: uma newsletter só, ou IA na operação como tema principal e vendas/CRM como apoio.
2. Quem escreve a abertura de cada mês e assina.
3. Quais números de cases podem ser usados.

## Depois

- Segmentar por interesse (IA na operação × vendas/CRM) usando a página onde a pessoa se inscreveu.
- Sequência de 3 e-mails para quem pede material, terminando no diagnóstico.
- Painel com abertura, cliques e diagnósticos vindos da newsletter.

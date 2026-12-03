# 📊 Dashboard & Inbound

**Objetivo:** Oferecer uma visão geral da operação em tempo real, mostrando o volume de captura de leads e a saúde das conversões.

## 📌 Lógica da Página
Hoje o dashboard calcula tudo no navegador a partir de `/api/leads` (as oportunidades reais):

- **Período:** botões Este mês (padrão), Últimos 30 dias, Últimos 90 dias, Este ano e Tudo. Vale para valor ganho e ticket médio, pela **data em que a oportunidade foi para Ganho**.
- **Oportunidades abertas** e **valor em aberto**: tudo que está em etapa aberta (leads, ganhas e perdidas ficam de fora).
- **Previsão ponderada**: valor de cada aberta × probabilidade da etapa. Etapa sem probabilidade fica fora (o cartão avisa quantas).
- **Valor ganho** e **ticket médio**: soma e média das oportunidades ganhas no período. Ganha sem data de fechamento só aparece em "Tudo" (a tela avisa).
- **Taxa de conversão**: ganhas sobre o total.
- **Funil por etapa**: quantidade e valor das etapas do primeiro funil ativo (sem as perdidas).
- **Maiores oportunidades abertas**: as cinco de maior valor.

Quando a API devolver totais por etapa e por período (fase 1 do plano), os números passam a vir prontos do servidor. 
**Leads, origem e tarefas (WP3b, 24/10):** abaixo das métricas de oportunidade, duas seções que só mostram número com dado real (com os exemplos a seção explica o que falta ligar):
- **Leads e origem** (`CRM_API=1`): leads ativos (e quantos ainda não foram abertos), novos no período, aguardando contato (ativos sem primeiro contato), qualificados (com descartados e taxa de qualificação) e a **origem por fonte** (inbound por fonte; outbound por quem trouxe; as menores viram "Outras").
- **Tarefas** (`WORKFLOW_API=1`): abertas, atrasadas, a vencer em 7 dias, concluídas no período, e a lista das cinco mais atrasadas.
Contas em `lib/dashboardMetrics.ts` (puro, `tests/dashboardMetrics.test.ts`). O Vendedor vê as métricas de leads e oportunidades **só do que é dele** (o servidor já filtra); as tarefas ainda não são filtradas por responsável. Gráficos por período seguem sem existir.

**Galeria de demonstração (removida em 30/11/2026):** os widgets "Exemplos" e a rota `#/dashboard/demonstracao` tinham números inventados e repetiam visuais que o gráfico configurável (ChartBuilder) já faz com dado do CRM. Saíram na auditoria de 30/11; layouts salvos com esses widgets passam a ignorá-los.

**Grade livre e comparação de métricas (03/12/2026):** o modo "Personalizar" deixou de ser uma lista com largura fixa.
- **Posição:** cada bloco é arrastado (pelo corpo inteiro) para qualquer célula de uma grade de 12 colunas. Solto em cima de outro, toma o lugar de quem começa na mesma linha ou abaixo; depois tudo sobe até encostar no de cima (não ficam buracos verticais). No teclado, com o foco na alça: setas movem, Shift + setas mudam o tamanho.
- **Tamanho:** puxa-se a borda direita (largura), a de baixo (altura) ou o canto (os dois). Cada bloco tem um mínimo; o gráfico configurável ocupa a altura do bloco. Bloco cuja altura nunca foi mexida cresce sozinho se o conteúdo não couber; depois que a pessoa define a altura, o conteúdo rola dentro dele.
- **Métricas:** no modo Personalizar aparece a bandeja "Métricas". Soltar uma métrica em um espaço da grade cria um gráfico ali (linha por semana se a métrica tem data, senão barras); soltar em cima de um gráfico de linha, área, colunas ou barras põe a métrica ao lado da que já está, para comparar (até 4 por gráfico; R$ e quantidade ganham um eixo de cada lado). No tempo só entram métricas com data; em barras, só as que aceitam o mesmo corte. O construtor de gráfico tem a mesma coisa: prévia no topo e métricas para arrastar ou clicar.
- **Tela estreita** (menos de 760px de Dashboard): os blocos empilham em uma coluna, na ordem de leitura, e mover/redimensionar fica desligado.
- Layouts, visões salvas e modelos prontos no formato antigo (só largura, em ordem) são convertidos ao abrir. Geometria em `lib/dashboardGrid.ts` (`tests/dashboardGrid.test.ts`), layout em `lib/dashboardLayout.ts`, tela em `components/DashGrid.tsx` e `components/MetricChip.tsx`; a comparação está em `lib/chartSpec.ts` (`extras`) e `lib/chartData.ts` (`multiResult`). O layout continua só no navegador de cada pessoa.

## 🧩 Requisitos
- O Dashboard só mostra dado da API.

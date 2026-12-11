# A estética do /admin, em números — e onde a tela de Automações saiu dela (10/12/2026)

> Benchmarking **interno**: a referência aqui é o próprio Kalidash, porque a frase do dono foi "foge
> completamente da estética do sistema". O benchmarking **externo** (Attio, Linear, Pipedrive, HubSpot, Twenty,
> Notion) está com o Antigravity, junto do redesenho. Este documento é só medição — **nenhum arquivo de
> `apps/admin` foi alterado para escrevê-lo**.

---

## 1. O sistema, como está declarado no código

`apps/admin/src/index.css` abre com o nome da coisa: **"LIGHT THEME (White Minimalist Stripe)"**. Os tokens são
poucos e deliberados:

| Token | Valor | Observação |
|---|---|---|
| `--bg-app`, `--bg-surface`, `--bg-sidebar` | `#ffffff` | tudo branco; profundidade vem de borda e sombra, não de fundo cinza |
| `--bg-surface-hover` | `#f9fafb` | o único cinza de superfície |
| `--border-subtle` | `#e3e8ee` | a borda de 1px é o separador padrão |
| `--text-primary` / `--text-secondary` / `--text-muted` | `#1a1f36` / `#3c4257` / `#697386` | três níveis, só |
| `--accent` | **`#635bff`** | **uma** cor de marca (roxo Stripe) |
| `--shadow-sm/md/lg` | sombras de 1–15px, opacidade ≤ 0,12 | nada de sombra dura |
| `--pipe-triage` / `--pipe-progress` / `--pipe-won` | `#0073e6` / `#f59e0b` / `#008a52` | as **únicas** cores com significado de domínio |

Daí saem as regras que o resto do admin cumpre:

1. **Uma cor de marca.** Cor extra só quando carrega significado (etapa de funil, erro, alerta).
2. **Superfície branca com borda de 1px.** Card dentro de card é exceção, não estrutura.
3. **Escala de raio curta:** `6 / 8 / 10 / 12 / 14 / 999` — 54 usos de `10px` e 46 de `8px` em `pages.css`.
4. **Barra lateral de destaque = 3px em `var(--accent)`** (`.lead-card`, `.bell-item`, `.quote`). Sempre 3px, e
   a cor é o acento ou `--border-focus`.
5. **Número grande respeita a escala do usuário:** `.stat-value` é `calc(26px * var(--crm-fs, 1))`. O admin tem
   um fator de fonte do CRM que a pessoa controla.
6. **Componente antes de CSS novo:** `shared/components/ui.tsx` exporta `Page`, `PageHeader`, `Tabs`,
   `StatCard`, `SearchBox`, `CustomSelect`, `EmptyState`, `SidePanel`, `Switch`, `Field`, `Pagination`,
   `SampleBanner`, `ErrorBanner`, `InfoPop`, `PopupDialog`.

---

## 2. Onde a tela nova de Automações saiu da régua

### 2.1 Recriou um componente que já existe — o desvio mais caro

`Automations.tsx` importa `Page`, `PageHeader`, `Tabs`, `SearchBox`, `CustomSelect` e `EmptyState` (bom), mas
**não importa `StatCard`**: os três números do topo viraram CSS próprio (`.auto-kpi*`, 30 linhas novas). Lado a
lado:

| | Sistema — `.stat-card` (`pages.css:288`) | Tela nova — `.auto-kpi` (`automations.css:13`) |
|---|---|---|
| padding | `16px 20px` | `13px 16px` |
| raio | `10px` | `12px` |
| gap da grade | `16px` | `12px` |
| rótulo | `13px`, `--text-muted` | `12px`, peso `500` |
| número | `calc(26px * var(--crm-fs, 1))`, peso 700 | **`20px` fixo**, peso 700 |
| margem abaixo | `24px` | `18px` |

Seis valores diferentes para a mesma coisa. E o número fixo em `20px` **ignora o fator `--crm-fs`**: quem
aumenta a fonte do CRM vê todas as telas crescerem, menos esta. Isso é desvio funcional, não só estético.

**Correção:** trocar `.auto-kpi*` por `StatCard` + `.stat-grid stat-grid-3`. São 30 linhas de CSS a menos e a
tela passa a herdar qualquer mudança futura do sistema.

### 2.2 Inventou um sistema de cor semântica que o admin não tem

`automations.css` traz **9 cores literais e 9 `rgba`** — e, mais importante que a quantidade, o *papel*: são
matizes por tipo de ação (índigo `#4f46e5`, azul `#2563eb`, âmbar `#f59e0b`, esmeralda `#10b981`/`#059669`, rosa
`#db2777`, roxo `#9333ea`, ciano `#0284c7`). Três deles — `#9333ea`, `#4f46e5`, `#0284c7` — **não aparecem em
nenhum outro arquivo do admin**, e `#db2777` só em dois.

O admin usa cor com parcimônia: uma marca, três cores de funil, estados. Uma paleta de sete matizes para
distinguir "criar tarefa" de "enviar e-mail" é o que dá a sensação de template genérico — nenhuma outra tela faz
isso.

**Correção:** ícone monocromático em `--text-muted` (ou `--accent` quando ativo), e cor só onde há estado
(pausado, falhou, desligado no servidor).

### 2.3 Barra lateral de 4px colorida

A tela usa `border-left: 4px`. O padrão do sistema é **3px em `var(--accent)`** (`.lead-card:514`,
`.bell-item:1457`, `.quote:545`). **Correção:** 3px e `var(--accent)`.

### 2.4 O que **não** é desvio (para não gastar tempo onde não há problema)

- **Raios `9px`, `11px` e `14px`:** `14px` já é usado em `.template-card`, `.cp-popover` e `.stage-tl-surface`;
  `9px` em `.bell-badge` e `.editor-views`. Só `11px` é novo, e é detalhe.
- **Densidade de cores literais:** 9 únicas em 557 linhas é *menos* denso que `forms.css` (40 em 350) e
  compatível com `pages.css` (80 em 3442). O problema é o papel das cores, não o número.
- **Uso de tokens:** 85 usos de `var(--…)` em 557 linhas — a tela usa o sistema na maior parte do tempo. O
  estranhamento vem de poucos pontos de alta visibilidade (KPIs, ícones, barra lateral).

---

## 3. Régua para o redesenho (check-list)

1. KPI do topo: `StatCard` do `ui.tsx`, nunca caixa própria.
2. Uma cor de marca (`--accent`); matiz novo só com significado de estado.
3. Ícone monocromático; cor é informação, não decoração.
4. Barra lateral de destaque: 3px, `var(--accent)`.
5. Raio da escala: 6 / 8 / 10 / 12 / 14 / 999.
6. Número grande com `calc(… * var(--crm-fs, 1))`.
7. Superfície branca + borda de 1px; evitar card dentro de card dentro de card.
8. Antes de escrever CSS, procurar o componente em `shared/components/ui.tsx`.

> Teste rápido de aceite: colocar uma captura de `/#/automacoes` ao lado de `/#/leads` e `/#/oportunidades`. Se
> alguém de fora não disser "é o mesmo produto", ainda falta.

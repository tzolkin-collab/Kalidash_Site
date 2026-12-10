# Checklist do briefing da Carol

Conferido em 05/11/2026 e revisado em 09/12/2026 contra `origin/main` (`703b874`, push de 09/12 às 15:32), o código atual de `apps/site` e os ambientes publicados. **Reconferido em produção em 10/12/2026** (somente leitura): a API Go já está publicada em `703b874`, a newsletter está gravando em **Newsletter → Inscritos** e o CSP de `/preview/*` segue sem `admin.kalidash.com` — detalhe e limites na §1.5 do [relatório de fechamento](./relatorios/fechamento-site-2026-12-09.md). Fontes:

- [Ajustes V3](https://docs.google.com/document/d/1sUzCu63zpL_ixYLf9gI4Vbtcqbo2rRB_-4PengYw_Sk/edit) (doc da Carol, 02/11, abas e comentários)
- Vídeo da Carol, 04/11 (`docs/po/briefs/ajustes-video-carol.md`, itens 1 a 22)
- Copy V2 AI Culture (`docs/po/briefs/ai-culture-v2-carol.md`) e Copy V3 Imagens

**Legenda:** ✅ estava feito · 🆕 feito agora · ↩️ feito e desfeito por decisão do dono · ⏳ depende de alguém

## Ajustes V3

### Home
| # | Pedido | Situação |
|---|---|---|
| 1 | Pensador, frase "O protagonismo é nosso", título "A inteligência que falta na IA", novo subtexto, números junto do H1 | ↩️ Feito em `a39721a`; o hero voltou ao original em `cd09358` |
| 1 | Explorar mais o dourado | ✅ Parcial: dourado em detalhes; a Home de 02/11 pediu fundo branco |
| 2 | Logos ArcelorMittal, Cooxupé, CBA, Sicoob, Clara Resorts | ✅ |
| 3 | Bloco do problema em roxo, cérebro em ouro, novo texto | ✅ |
| 4 | Eyebrow, frase final e CTA do case | ✅ |
| 5 | WhatsApp em ouro | ✅ |
| 6 | Descrições do menu | ✅ |
| 7 | Design do Diagnóstico | ✅ |

### AI Culture
| # | Pedido | Situação |
|---|---|---|
| 1 | Números +200 Times treinados e +10.000 Profissionais capacitados | 🆕 |
| 2 | H1 menor, texto em coluna, "capacidade" em destaque | ✅ |
| 3 | Frases sem cortes | ✅ |
| 4 | Formatos com hierarquia clara | ✅ |
| 5 | Última seção com fonte menor | ✅ |

### Advisory
| # | Pedido | Situação |
|---|---|---|
| 1 | Foto do Drive no hero | ↩️ Trocada pela foto de A Cúpula, a pedido do dono |
| 2 | "E agora?" sem fonte grosseira e sem cortes | ✅ Depois em branco, a pedido do dono |
| 3 | "Ajudamos sua liderança" mais fluida | ✅ Depois em preto e branco, a pedido do dono |
| 4 | Três rituais conforme a referência | ✅ |
| 5 | Fonte menor | ✅ |

### Execução
| # | Pedido | Situação |
|---|---|---|
| 1 | Linha atrás da foto | ✅ |
| 2 | Fonte e frases sem cortes | ✅ |
| 3 | Retirar a lista Kognis/Spectra | ✅ |
| 4 | Fonte final menor | ✅ |

### Sobre nós
| # | Pedido | Situação |
|---|---|---|
| 1 | Seção enorme, que não cabia no desktop | ✅ Conferida em 1440x900 |

## Vídeo da Carol

| # | Pedido | Situação |
|---|---|---|
| 1 a 16 | AI Culture, Execução, Advisory, Sobre nós, Blog, Menu e desempenho | ✅ `ajustes-video-carol.md` (relatório) |
| 17 | Sintomas em lista na Home | ✅ Abertos, sem lista comandando retrato |
| 18 | Logos em tom único | ↩️ Cancelado: logos em cor |
| 19 | Hero da Spectra menor, sem letras grudadas | 🆕 |
| 20 | Fechos de Soluções e Spectra em roxo com nuvens e CTA em ouro | 🆕 |
| 21 | Números de Sobre nós em Kepler; Parceira e Finalista como selos | 🆕 |
| 22 | Sobre nós, Soluções, Kognis e Spectra em Kepler, Acumin e cores do sistema | 🆕 |

## Copy V2 e V3

| Pedido | Situação |
|---|---|
| AI Culture: logos "Times treinados em" | 🆕 Os arquivos já existiam, faltava ligar |
| AI Culture: NPS 97 | ⏳ Saiu junto com a troca de números; nunca teve fonte |
| AI Culture: depoimentos em vídeo | ⏳ Falta vídeo aprovado e hospedado |
| Home: fotos e legendas da galeria | ✅ Legendas conferem com o doc. O alerta anterior ("Imersão de Claude e Química Anastácio apontam para o mesmo arquivo") estava **obsoleto** e saiu em 10/12: `ExperienceSyncGallery.tsx` usa `/home/g03-imersao-claude.jpg` (48.794 B) e `/home/g04-quimica.jpg` (82.332 B) — arquivos e fotos distintos |
| Sobre nós: trecho a preencher com a cena de origem | ⏳ Carol |

## O que voltamos atrás, e por quê

| O quê | Quando | Commit | Motivo |
|---|---|---|---|
| Hero novo da Home (pensador, frase, novo título) | 04/11 | `cd09358` | Decisão do dono: hero original |
| Home em Limestone, bege, filetes e itálicos | 05/11 | `bcd2657` | Referência de 02/11, com fundo branco |
| Direções A e B do redesenho | 05/11 | Não entraram | Recusadas pelo dono |
| Logos em tom único ou cinza | 04/11 | `1cb6ba7` | Logos sempre em cor |
| CTAs terracota | 05/11 | `4c13df1` | CTAs em roxo |
| Holograma no celular | 05/11 | `6c23cca` | Só no computador |
| Foto do Drive e arco no hero da Advisory | 05/11 | Pendente de commit | Foto de A Cúpula na lateral |

## Auditoria técnica do site (09/12/2026)

| Item | Situação no código atual |
|---|---|
| BC-5 (`--font-inter` e `--font-source-sans` em `/blog/<slug>`) | ✅ Resolvido: `RootLayout` (`apps/site/src/app/layout.tsx`) carrega `Archivo`, `Inter`, `Source Sans 3` e `Google Sans Flex` no `<html>` para todas as rotas. |
| Tipografia do Blog (`/blog` e `/blog/[slug]`) | Títulos em `Fraunces` (`kit-font.ts`) e corpo em `Source Sans 3` (`article.module.css`). Segue fora do briefing da Carol; não alterado sem aprovação do dono. |
| `/consultoria-governanca-ia` × `/advisory` | `/advisory` usa `KitPage` (novo); `/consultoria-governanca-ia` ainda usa `SitePage` (desenho antigo) e não há redirect 301. Mantido sem alteração até decisão do dono. |
| Rastreamento em produção (`apps/site`) | GA4 (`G-SJM3L0HWF8`), Meta Pixel (`NEXT_PUBLIC_META_PIXEL_ID`), Clarity (ID padrão `zk8398z5in` em `next.config.ts`) e sessões próprias ativos em `www.kalidash.com`. `NEXT_PUBLIC_GTM_ID` não configurada (opcional, só tags extras). |
| Qualidade de código (`apps/site`) | ✅ `DiagnosticoClient.tsx` sem `setState` em `useEffect` (usa `useSyncExternalStore`) e erro `react-hooks/refs` em `AdvisoryMotion.tsx:236` corrigido; `tsc`, `lint`, `test-unit` e `next build` verdes. |
| Produção (`/preview/*` CSP) | ⚠️ Reconferido em 10/12: `NEXT_PUBLIC_ADMIN_ORIGINS` na Vercel só libera `https://kalidash-site-admin.vercel.app`; falta incluir `https://admin.kalidash.com`. **Não há código a mexer** — auditoria de `apps/site` em 10/12 confirmou que `adminOrigins.ts` já faz `split(",")` e que o valor é aplicado tanto no `frame-ancestors` (`next.config.ts`) quanto na checagem de `postMessage` (`usePreviewData.ts`). Como é `NEXT_PUBLIC_*`, salvar a variável não basta: precisa **redeploy com rebuild**. |

## Em aberto — (a) Decisões pendentes do Gustavo (dono)

| Item | Situação |
|---|---|
| Hero da Home (Ajuste 1) e foto do Drive na Advisory | Confirmar se a Carol está ciente da volta ao hero original e da foto de A Cúpula na Advisory. |
| `/consultoria-governanca-ia` + redirect 301 de `/advisory` | Definir se mantém `/advisory` como URL principal ou se migra `/consultoria-governanca-ia` para `KitPage` com 301 de `/advisory`. |
| Tipografia do Blog e artigos | Manter `Fraunces` + `Source Sans 3` (atual) ou alinhar com `Kepler`/`Acumin` quando o kit Adobe estiver completo. |
| "Onde ensinamos" em Sobre nós e painel lateral do Diagnóstico | Decidir se entra ajuste ou se fecha como está. |
| Capas definitivas dos artigos no CMS | Publicar/revisar diretamente no admin em produção (R2 já está ativo e servindo capas). |
| Revisão jurídica do aviso de privacidade e política | ⚠️ **Único item com risco regulatório (LGPD) — rodar em paralelo**, sem deixar para o fim da fila (consentimento ao continuar navegando já implementado em `PrivacyNotice.tsx` e `/privacidade`). |
| Deduplicação D29 no `/diagnostico` | D29 consolida leads ativos apenas em projetos conectados (`/api/connect/leads` / `connect.js`); decidir se `/diagnostico` vira `ConnectedProject` ou segue por `POST /api/public/leads`. |
| `NEXT_PUBLIC_ADMIN_ORIGINS` na Vercel (`kalidash-site`) | ⚠️ **Passo 1 da fila do dono.** Reconferido em 10/12: produção devolve `frame-ancestors 'self' https://kalidash-site-admin.vercel.app`. Adicionar `https://admin.kalidash.com` junto do domínio `.vercel.app` e fazer redeploy para liberar o iframe `/preview/*`. |
| Corte unificado de entrega (09/12) | ✅ Fechado e publicado nos três serviços: WP3a rebaixado para dívida técnica pós-entrega (a API já roda em MySQL real em produção) e o envio de `assigneeMemberId` em tarefas (com `assignee` mantido para retrocompatibilidade) entrou em `703b874`. Site e admin saíram pela Vercel e a **API Go também já aparece publicada em `703b874`** (serviço `systembots/apika`, com `autoDeploy` desligado — resta só confirmar a data na aba *Deployments*). Mensagem pronta para a Carol e roteiro em `docs/po/relatorios/pacote-entrega-carol-2026-12-09.md`; o que falta, em versão curta, no cofre (`Projetos/Kalidash - Site + CRM/features/o-que-falta-para-fechar.md`). |

## Em aberto — (b) Pendências aguardando a Carol

| Item | O que falta |
|---|---|
| Foto definitiva da Spectra | Enviar imagem aprovada para substituir a atual. |
| Sobre nós — cena de origem | Enviar o texto do trecho de origem da empresa. |
| Kit Adobe (Kepler / Acumin) | Liberar os pesos `Light` e `Semibold` no kit Adobe. |
| AI Culture — depoimentos em vídeo | Enviar vídeo aprovado e hospedado (seção fica desligada até lá). |
| AI Culture — NPS 97 | Saiu junto da troca de números; só volta se houver fonte comprovada. |
| SLA de primeiro contato (D31) | Confirmar se o padrão de **60 min corridos** por funil atende à operação comercial (já configurável por funil). |
| Webhook de saída no Ganho (D32) | Informar qual sistema receptor deve receber o payload quando uma oportunidade é ganha. |

# Pacote de entrega — Carol & Roteiro do Gustavo (09/12/2026)

> Documento pronto para uso imediato no fechamento do projeto **Kalidash — Site + CRM**.
> Referências: [`fechamento-site-2026-12-09.md`](./fechamento-site-2026-12-09.md), [`../checklist-carol.md`](../checklist-carol.md), [`../admin-checklist.md`](../admin-checklist.md) e [`../../runbooks/ligar-em-producao.md`](../../runbooks/ligar-em-producao.md).

---

## 1. Mensagem pronta para a Carol (copiar e enviar)

> Oi, Carol! Tudo bem?
>
> O site institucional e o painel interno (CRM, Blog, Materiais, Formulários, Newsletter, Automações, Analytics e Tráfego) já estão no ar e prontos para o time usar no dia a dia. Nesta reta final também fechamos a distribuição automática de leads entre vendedores por funil, o aviso de prazo para primeiro contato, o filtro por responsável nas telas de Leads e Tarefas e o agrupamento automático quando a mesma pessoa envia outro formulário no mesmo projeto (para não duplicar lead).
>
> Para deixarmos os últimos detalhes afinados sem travar o uso, reuni numa lista curta só as 6 definições e materiais que dependem de você:
>
> 1. **Prazo de primeiro contato (SLA):** deixamos 60 minutos como padrão por funil (vocês já conseguem ajustar esse tempo direto no painel). Esse prazo inicial faz sentido para o comercial?
> 2. **Integração quando uma venda é fechada (Ganho):** a estrutura para avisar outro sistema automaticamente já está pronta — qual sistema vocês querem conectar para receber esse aviso?
> 3. **Foto definitiva da Spectra:** quando tiver a imagem aprovada, me manda que já substituo na página.
> 4. **Cena de origem em "Sobre nós":** falta só aquele trecho curto contando a origem da Kalidash.
> 5. **Kit Adobe e vídeos de AI Culture:** assim que liberar os pesos Light e Semibold no kit Adobe e tiver os vídeos de depoimento aprovados/hospedados, a gente ativa na página (por enquanto a seção de vídeos fica escondida para não aparecer vazia).
> 6. **NPS 97 em AI Culture:** esse número saiu na troca recente de indicadores; se quiser que volte, só me confirmar a fonte/pesquisa para mantermos tudo redondinho.
>
> Todo o restante já está publicado e rodando. Qualquer dúvida ou ajuste nesses pontos, só me mandar por aqui!

---

## 2. Roteiro de 20 minutos para o Gustavo (ordem de execução)

> **Corte fechado:** WP3a (rodar suíte em MySQL/MariaDB local) foi rebaixado para dívida técnica pós-entrega (a API já opera em MySQL real em produção diariamente). O único ajuste de código desta rodada é o envio de `assigneeMemberId` ao criar/editar tarefas no admin (mantendo `assignee` junto para compatibilidade com tarefas antigas). **Nada foi enviado ao GitHub nem alterado em produção.**

### Passo 1 — Tirar os commits do disco único (~5 min)
1. Configurar a identidade do git na pasta `D:\Códigos\Tzolkin\Projetos\carol\kalidash`:
   ```powershell
   git config user.name "Gustavo"
   git config user.email "brtzolkin@gmail.com"
   ```
2. Conferir os commits locais (`git log --oneline origin/main..HEAD`), enviar para uma branch de PR (ou `main`, conforme preferência) e revisar/mergear no GitHub.
3. **Rede de segurança:** manter o branch local `backup/arvore-2026-12-01` intacto **até o PR entrar em `origin/main`**. Só apagar depois do merge confirmado.

### Passo 2 — Emitir a nota fiscal (~3 min, prioridade financeira)
- **Prazo duro:** **22/12/2026** (`tarefas:849d2ff2-3b09-4c6d-a8a8-d654718d8edb`).
- Emitir a NF de **R$ 1.600,00** e lançar no sistema da Kalidash (pagamento previsto para **25/12/2026**).

### Passo 3 — Vercel, projeto `kalidash-site` (~2 min)
- Abrir **Project Settings → Environment Variables** de `kalidash-site`.
- Atualizar `NEXT_PUBLIC_ADMIN_ORIGINS` para incluir o domínio oficial do admin:
  ```text
  https://admin.kalidash.com,https://kalidash-site-admin.vercel.app
  ```
- Disparar redeploy (sem isso, o cabeçalho `Content-Security-Policy: frame-ancestors` bloqueia a pré-visualização `/preview/*` quando o admin é aberto em `https://admin.kalidash.com`).

### Passo 4 — EasyPanel, serviço da API Go (~5 min)
Conferir em **Environment** (e logs de subida) as 5 pendências que não são visíveis por fora:
1. **Flags de módulos:** `WORKFLOW_API=1`, `EMAIL_AUTOMATIONS=1` e ausência de `FUNNEL_AUTOMATIONS=0`.
2. **Criptografia:** `DATA_KEY` definida (64 hex) e guardada em dois cofres independentes.
3. **Admin raiz:** `AUTH_ROOT_ADMIN` preenchido.
4. **E-mail (Resend):** `RESEND_API_KEY`, `RESEND_FROM_EMAIL` e domínio da Kalidash verificado no Resend.
5. **Analytics / Mídia / Integrações:** trocar `META_ADS_GRAPH_VERSION` → `META_GRAPH_VERSION` (se ainda estiver com o nome antigo) e conferir `GA4_PROPERTY_ID` + `GA4_SERVICE_ACCOUNT`, `CLARITY_API_TOKEN`, `HUBSPOT_TOKEN` e `REVALIDATE_SECRET`.

### Passo 5 — Admin em produção (`https://admin.kalidash.com`, ~3 min)
1. Em **Configurações → Permissões/Acessos**, conceder **Ver Analytics (`analytics:read`)** para quem não é Admin nem Gerente e precisa continuar vendo a tela (quem via por `leads:read` deixou de ver).
2. Smoke test rápido pós-deploy:
   - Abrir a pré-visualização de um artigo/material no editor do Blog (confirma que o `NEXT_PUBLIC_ADMIN_ORIGINS` liberou o iframe).
   - Conferir **Oportunidades → Configurações das pipelines** (bloco *Distribuição e prazo de atendimento*) e o filtro por responsável em **Leads** e **Tarefas**.

### Passo 6 — Em paralelo (risco regulatório, não deixar para o fim)
- Encaminhar o aviso de privacidade (`apps/site/src/app/components/PrivacyNotice.tsx`) e o texto de `/privacidade` para **revisão jurídica (LGPD)**.

### Passo 7 — Enviar a mensagem para a Carol (~2 min)
- Copiar o texto da seção 1 acima e enviar à Carol para fechar a entrega e registrar as 6 pendências do lado dela.

---

## 3. Backlog declarado fora desta entrega (referência para o aceite)

Os itens abaixo estão formalmente fora do escopo desta entrega e não seguram o fechamento nem o faturamento:
- **WP3a** (suíte de integração em MySQL 8 / MariaDB real local ou CI — dívida técnica para evoluções futuras).
- **Caixa de Entrada / Gmail API** em `/emails` (envio segue via Resend; aba E-mails na ficha segue como registro manual).
- **Automações avulsas (manuais) no servidor** e condições por campo (`campo.mudou`, `OnlyIfEmpty`).
- **D42 (`If-Match` / `expectedUpdatedAt` no `PUT` de funil)**.
- **Adaptação mobile `390px` do admin** (transbordo horizontal pré-existente).
- **Escopos reservados ("Em breve"):** `analytics:write` e `ads:read`.
- **Home como Server Component (D24)** e **§5 da auditoria de 30/11** (`docs/po/relatorios/auditoria-tagueamento.md`).
- **Decisões opcionais mantidas como padrão atual:** `/diagnostico` sem dedup por projeto conectado, `/advisory` sem redirect 301 de `/consultoria-governanca-ia` e tipografia atual do blog (`Fraunces` + `Source Sans 3`).

# Onboarding do sistema: as séries de vídeo

O que a equipe da Kalidash precisa assistir para usar o admin. Cada série é uma pasta com dois arquivos:

- `roteiro.md` — o roteiro de gravação: módulos, cenas com id, o que aparece na tela, o que o mouse faz e o bloco
  ```narracao``` que a voz lê. É a **única fonte** do texto falado.
- `transcricao.md` — a transcrição pura da narração, só em parágrafos, para quem prefere ler. **Gerada**, não editada
  à mão: saia sempre do roteiro com `node docs/onboarding/transcricao.mjs`.

| Série | Pasta | Vídeos | Cenas | Narração | Para quem |
|---|---|---|---|---|---|
| Materiais | `materiais/` | 11 (M0–M10) | 44 | ~9 min | quem publica material e acompanha os leads dele |
| CRM | `crm/` | 10 (C0–C9) | 45 | ~9 min | quem atende e negocia |
| Métricas | `metricas/` | 11 (M0–M10) | 37 | ~9 min | quem acompanha Dashboard, Analytics e Tráfego |
| Conteúdo | `conteudo/` | 16 (M0–M15) | 40 | ~9 min | quem escreve no Blog e mexe nos Formulários |
| Conexões e conta | `conexoes/` | 14 (M0–M13) | 36 | ~9 min | quem conecta LPs e administra a equipe |

Fora do onboarding por decisão do dono (21/12/2026): **e-mails, automações e newsletter**.

## Os dois scripts

```powershell
node docs/onboarding/transcricao.mjs            # reescreve a transcricao.md de todas as séries
node docs/onboarding/transcricao.mjs crm        # só uma série
node docs/onboarding/transcricao.mjs --seco     # lista cenas, caracteres e duração, sem gravar nada

node docs/onboarding/gerar-audio.mjs crm --seco # mesma conta, cena a cena, sem gastar crédito
node --env-file=.env docs/onboarding/gerar-audio.mjs crm --so c0-01   # gera um MP3 de teste
node --env-file=.env docs/onboarding/gerar-audio.mjs crm              # gera o resto em crm/audio/
```

O áudio de cada série sai em `<série>/audio/`, que fica fora do git. `ELEVENLABS_API_KEY` e `ELEVENLABS_VOICE_ID`
vivem no `.env` da raiz, nunca aqui. Use a **mesma voz** em todas as séries, para o conjunto soar igual.

## Mudou uma tela do admin?

Ajuste o bloco `narracao` da cena no `roteiro.md`, rode `node docs/onboarding/transcricao.mjs`, gere o áudio daquele
id de novo (`--so <id> --refazer`) e regrave só aquela captura. O resto do vídeo continua valendo.

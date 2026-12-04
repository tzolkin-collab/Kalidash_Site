/* Núcleo dos formulários do site, sem dependências (o node --test de test-unit/ importa direto). Os padrões repetem o
 * catálogo da API (apps/api/internal/siteforms/catalog.go); test-unit/siteForms.test.ts compara com
 * apps/api/internal/siteforms/testdata/defaults.json, que o Go gera e confere. */

export type FieldType = "text" | "email" | "tel" | "number" | "textarea" | "select" | "radio" | "checkboxes";

export type FormField = {
  key: string;
  type: FieldType;
  label: string;
  placeholder?: string;
  error?: string;
  /** nome da pergunta na mensagem do lead ("Empresa: ..."); vazio = o texto da pergunta */
  short?: string;
  required: boolean;
  options?: string[];
  step?: number;
  core?: boolean;
  custom?: boolean;
};

/** Regra de pular (formulários de material): "" pede sempre; "full" pula para quem já deixou nome, e-mail e WhatsApp
 * em outro formulário do site; "contact" pula também para quem só deixou nome e e-mail (inscrição do blog). */
export type SkipRule = "" | "full" | "contact";

export type SiteForm = { id: string; steps: number; fields: FormField[]; texts: Record<string, string>; skip?: SkipRule };

export type SiteFormId = "diagnostico" | "newsletter" | "material-codigo" | "material";

const GOALS = [
  "Capacitar meu time em IA",
  "Estruturar uma agenda de IA e eficiência",
  "Acompanhar uma transformação em andamento",
  "Transformar um processo ou operação",
  "Conhecer a Kalidash",
];

export const DEFAULT_FORMS: Record<SiteFormId, SiteForm> = {
  diagnostico: {
    id: "diagnostico",
    steps: 3,
    fields: [
      { key: "name", type: "text", step: 1, required: true, core: true, label: "Nome e sobrenome", placeholder: "Seu nome completo", error: "Informe seu nome e sobrenome." },
      { key: "email", type: "email", step: 1, required: true, core: true, label: "E-mail corporativo", placeholder: "voce@suaempresa.com.br", error: "Informe um e-mail corporativo válido." },
      { key: "phone", type: "tel", step: 1, required: true, core: true, label: "WhatsApp com DDD", placeholder: "(11) 99999-9999", error: "Informe o WhatsApp com DDD (mínimo 10 dígitos)." },
      { key: "company", type: "text", step: 2, required: true, label: "Nome da empresa", placeholder: "Ex: Kalidash Tecnologia", error: "Informe o nome da empresa.", short: "Empresa" },
      { key: "role", type: "text", step: 2, required: true, label: "Seu cargo", placeholder: "Ex: Diretor de Operações / Head de TI", error: "Informe o seu cargo.", short: "Cargo" },
      { key: "teamSize", type: "text", step: 2, required: true, label: "Nº de pessoas na equipe ou operação", placeholder: "Ex: 15 pessoas (ou 50 a 100)", error: "Informe o tamanho da equipe/operação.", short: "Colaboradores na operação" },
      { key: "goals", type: "checkboxes", step: 3, required: true, label: "", options: GOALS, error: "Selecione pelo menos um objetivo.", short: "Objetivos" },
      { key: "challenge", type: "textarea", step: 3, required: false, label: "Conte um pouco sobre o momento ou principal desafio", placeholder: "Ex: Queremos reduzir gargalos de atendimento e automatizar relatórios manuais...", short: "Desafio informado" },
    ],
    texts: {
      eyebrow: "Diagnóstico Operacional",
      title: "Existe uma oportunidade de eficiência na sua operação.",
      lead: "Conte um pouco sobre o momento da sua empresa e vamos entender o desafio antes de propor qualquer solução.",
      whatsappDirect: "Prefere falar direto? Iniciar WhatsApp",
      step1Title: "Seus dados de contato",
      step1Text: "Informe onde podemos enviar o diagnóstico e alinhar os próximos passos da sua operação.",
      step2Title: "Sobre a sua operação",
      step2Text: "Entendemos o porte e o contexto da sua empresa antes de qualquer conversa.",
      step3Title: "O que sua empresa busca hoje?",
      step3Text: "Selecione as frentes de inteligência e processos prioritárias para o seu momento.",
      next: "Continuar",
      back: "Voltar",
      submit: "Solicitar diagnóstico",
      sending: "Enviando solicitação…",
      error: "Não foi possível enviar sua solicitação no momento. Por favor, tente novamente ou fale pelo WhatsApp.",
      successTitle: "Solicitação enviada com sucesso!",
      successText: "Nossa equipe entrará em contato em até **24 horas úteis** para confirmar os detalhes e agendar a sessão de diagnóstico.",
      successHome: "Voltar para o início",
      successWhatsapp: "Falar agora no WhatsApp",
    },
  },
  newsletter: {
    id: "newsletter",
    steps: 0,
    fields: [
      { key: "name", type: "text", required: true, core: true, label: "Nome e sobrenome", placeholder: "Nome e sobrenome", error: "Informe nome e sobrenome." },
      { key: "email", type: "email", required: true, core: true, label: "E-mail corporativo", placeholder: "voce@empresa.com.br", error: "Informe um e-mail válido." },
    ],
    texts: {
      sending: "Enviando…",
      error: "Não deu para concluir agora. Tente de novo em instantes.",
      note: "Sem spam; você sai quando quiser. Veja a {privacidade}.",
      privacyLabel: "Política de Privacidade",
    },
  },
  "material-codigo": {
    id: "material-codigo",
    steps: 0,
    fields: [{ key: "code", type: "text", required: true, core: true, label: "Código", placeholder: "Seu código" }],
    texts: { eyebrow: "Materiais Kalidash", eyebrowLocked: "Material com código", sending: "Conferindo…" },
  },
  material: {
    id: "material",
    steps: 0,
    fields: [
      { key: "name", type: "text", required: true, core: true, label: "Nome e sobrenome", placeholder: "Seu nome completo", error: "Informe seu nome e sobrenome." },
      { key: "email", type: "email", required: true, core: true, label: "E-mail corporativo", placeholder: "voce@suaempresa.com.br", error: "Informe um e-mail corporativo válido." },
      { key: "phone", type: "tel", required: true, core: true, label: "WhatsApp com DDD", placeholder: "(11) 99999-9999", error: "Informe o WhatsApp com DDD (mínimo 10 dígitos)." },
    ],
    texts: {
      eyebrow: "Material gratuito",
      title: "Preencha para abrir o material",
      text: "Deixe seus dados e o material abre na hora, aqui mesmo.",
      submit: "Abrir o material",
      sending: "Abrindo…",
      error: "Não deu para enviar agora. Tente de novo em instantes.",
      note: "Usamos seus dados só para falar com você sobre a Kalidash. Veja a {privacidade}.",
      privacyLabel: "Política de Privacidade",
    },
  },
};

const TYPES = new Set<FieldType>(["text", "email", "tel", "number", "textarea", "select", "radio", "checkboxes"]);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Confere o que veio da API. Campo do envio (core) que faltar volta do padrão; texto em branco fica com o padrão. */
/** Padrão de um formulário pelo id. Os criados no admin ("mf_...") partem do "Material". */
export const defaultForm = (id: string): SiteForm => (id in DEFAULT_FORMS ? DEFAULT_FORMS[id as SiteFormId] : { ...DEFAULT_FORMS.material, id });

export const MAX_STEPS = 6;
const STEP_TEXT = /^step[1-6](Title|Text)$/;

export function normalizeForm(id: string, data: unknown): SiteForm {
  const def = defaultForm(id);
  if (!data || typeof data !== "object") return def;
  const d = data as { fields?: unknown; texts?: unknown; skip?: unknown; steps?: unknown };
  // Formulário em etapas: a quantidade vem do admin (1 a 6), e cada etapa tem o seu título e texto.
  const stepped = def.steps > 1;
  const steps = stepped && typeof d.steps === "number" && Number.isInteger(d.steps) && d.steps >= 1 && d.steps <= MAX_STEPS ? d.steps : def.steps;
  const fields: FormField[] = [];
  if (Array.isArray(d.fields)) {
    for (const raw of d.fields) {
      if (!raw || typeof raw !== "object") continue;
      const f = raw as Record<string, unknown>;
      const key = str(f.key);
      const type = str(f.type) as FieldType;
      if (!key || !TYPES.has(type) || fields.some((x) => x.key === key)) continue;
      fields.push({
        key,
        type,
        label: str(f.label),
        placeholder: str(f.placeholder),
        error: str(f.error),
        short: str(f.short),
        required: f.required === true,
        options: Array.isArray(f.options) ? f.options.filter((o): o is string => typeof o === "string" && o.trim() !== "") : undefined,
        step: typeof f.step === "number" ? f.step : undefined,
        core: f.core === true,
        custom: f.custom === true,
      });
    }
  }
  for (const core of def.fields.filter((f) => f.core)) {
    if (!fields.some((f) => f.key === core.key)) fields.push(core);
  }
  const texts = { ...def.texts };
  if (d.texts && typeof d.texts === "object") {
    for (const [k, v] of Object.entries(d.texts as Record<string, unknown>)) {
      if ((k in texts || (stepped && STEP_TEXT.test(k))) && typeof v === "string" && v.trim()) texts[k] = v;
    }
  }
  const skip: SkipRule = d.skip === "full" || d.skip === "contact" ? d.skip : "";
  return { id, steps, fields: fields.length ? fields : def.fields, texts, ...(skip ? { skip } : {}) };
}

export const fieldOf = (form: SiteForm, key: string) => form.fields.find((f) => f.key === key);

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export type Answers = Record<string, string | string[]>;

/** Erro de uma pergunta (ou "" quando a resposta serve). Mesmas regras da API para nome, e-mail e WhatsApp. */
export function fieldError(f: FormField, value: string | string[] | undefined): string {
  const fallback = f.error || "Responda esta pergunta.";
  if (Array.isArray(value)) return f.required && value.length === 0 ? fallback : "";
  const v = (value ?? "").trim();
  if (!v) return f.required ? fallback : "";
  if (f.key === "name" && v.split(/\s+/).filter(Boolean).length < 2) return fallback;
  if (f.type === "email" && !emailOk(v)) return fallback;
  if (f.type === "tel" && v.replace(/\D/g, "").length < 10) return fallback;
  return "";
}

/** As respostas que não são nome, e-mail e WhatsApp, uma por bloco, para a mensagem do lead. */
export function answersMessage(fields: FormField[], answers: Answers, skip = ["name", "email", "phone"]): string {
  const parts: string[] = [];
  for (const f of fields) {
    if (skip.includes(f.key)) continue;
    const v = answers[f.key];
    const name = (f.short || f.label || f.key).replace(/\s*\*$/, "").replace(/[:?]\s*$/, "");
    if (Array.isArray(v)) {
      if (v.length) parts.push(`${name}:\n- ${v.join("\n- ")}`);
    } else if (v && v.trim()) {
      parts.push(f.type === "textarea" ? `${name}:\n${v.trim()}` : `${name}: ${v.trim()}`);
    }
  }
  return parts.join("\n\n");
}

export type AnswerItem = { key: string; label: string; value: string };

/** As mesmas respostas de answersMessage, uma a uma: o lead guarda cada pergunta com a resposta dela e o CRM mostra em
 * "Respostas do formulário". Várias opções marcadas vão separadas por "; ". */
export function answersList(fields: FormField[], answers: Answers, skip = ["name", "email", "phone"]): AnswerItem[] {
  const out: AnswerItem[] = [];
  for (const f of fields) {
    if (skip.includes(f.key)) continue;
    const v = answers[f.key];
    const value = Array.isArray(v) ? v.join("; ") : (v ?? "").trim();
    if (!value) continue;
    out.push({ key: f.key, label: (f.short || f.label || f.key).replace(/\s*\*$/, "").replace(/[:?]\s*$/, ""), value });
  }
  return out;
}

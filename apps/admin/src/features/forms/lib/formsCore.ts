// Parte pura dos Formulários (sem rede nem React): tipos, a ordem das perguntas e os textos fixos da tela.
// Testada em tests/formsCore.test.ts.

import type { TextDef } from '../../../shared/lib/textDefs';

export type FieldType = 'text' | 'email' | 'tel' | 'number' | 'textarea' | 'select' | 'radio' | 'checkboxes';

export type FormField = {
  key: string;
  type: FieldType;
  label: string;
  placeholder?: string;
  error?: string;
  /** nome da pergunta no lead ("Empresa: Kalidash") */
  short?: string;
  required: boolean;
  hidden: boolean;
  options?: string[];
  step?: number;
  /** o envio precisa deste campo: não some, não fica opcional, não muda de tipo */
  core?: boolean;
  /** pergunta criada no admin */
  custom?: boolean;
  /** só no admin: identifica a pergunta nova antes de ganhar uma chave na API */
  uid?: string;
};

/** Regra "quem já deixou os dados não preenche de novo" (formulários de material). */
export type SkipRule = '' | 'full' | 'contact';

export const SKIP_RULES: { id: SkipRule; label: string; hint: string }[] = [
  { id: '', label: 'Sempre pedir os dados', hint: 'Todo mundo preenche este formulário, mesmo quem já preencheu outro no site.' },
  {
    id: 'full',
    label: 'Pular para quem já deixou nome, e-mail e WhatsApp',
    hint: 'Quem já enviou o Diagnóstico ou o formulário de outro material abre direto. O pedido entra em Leads do mesmo jeito, sem as perguntas extras.',
  },
  {
    id: 'contact',
    label: 'Pular também para quem só se inscreveu no blog',
    hint: 'Vale o de cima e, além disso, quem só deixou nome e e-mail no blog abre direto. Como falta o WhatsApp, esse pedido entra na lista da Newsletter, não em Leads.',
  },
];

export type FormGroup = 'diagnostico' | 'blog' | 'materiais';

export const GROUPS: { id: FormGroup; title: string; hint: string }[] = [
  { id: 'diagnostico', title: 'Página /diagnostico', hint: 'O pedido de diagnóstico. Cada envio vira um lead.' },
  { id: 'blog', title: 'Blog', hint: 'A inscrição que aparece nos artigos e no banner "Material gratuito". Entra na lista da Newsletter.' },
  { id: 'materiais', title: 'Materiais', hint: 'O que a pessoa preenche para abrir um material. Cada material usa o formulário padrão ou um que você criar aqui.' },
];

export const withOptions = (t: FieldType) => t === 'select' || t === 'radio' || t === 'checkboxes';

export const fieldName = (f: FormField) => f.label || f.short || (f.custom ? 'Pergunta nova' : f.key);

/** Identidade da pergunta na tela: a chave da API ou, na pergunta recém-criada, a temporária. */
export const idOf = (f: FormField) => f.key || f.uid || '';

/**
 * Põe a pergunta `id` antes ou depois de `targetId` (arrastar e soltar). Em formulário de etapas, ela passa para a
 * etapa do destino. Sem mudança de lugar, devolve a mesma lista.
 */
export function moveField(list: FormField[], id: string, targetId: string, after: boolean): FormField[] {
  if (id === targetId) return list;
  const moving = list.find((f) => idOf(f) === id);
  const target = list.find((f) => idOf(f) === targetId);
  if (!moving || !target) return list;
  const rest = list.filter((f) => idOf(f) !== id);
  const at = rest.findIndex((f) => idOf(f) === targetId) + (after ? 1 : 0);
  const next = [...rest.slice(0, at), { ...moving, step: target.step }, ...rest.slice(at)];
  return next.every((f, i) => f === list[i] || (idOf(f) === id && idOf(list[i]) === id && f.step === list[i].step)) ? list : next;
}

/** Leva a pergunta para o fim de uma etapa (soltar numa etapa vazia). */
export function moveToStep(list: FormField[], id: string, step: number): FormField[] {
  const moving = list.find((f) => idOf(f) === id);
  if (!moving || moving.step === step) return list;
  return [...list.filter((f) => idOf(f) !== id), { ...moving, step }];
}

/** Sobe ou desce uma posição dentro da etapa (teclado). Na ponta da etapa, passa para a etapa vizinha. */
export function nudgeField(list: FormField[], id: string, dir: -1 | 1, steps: number): FormField[] {
  const i = list.findIndex((f) => idOf(f) === id);
  if (i < 0) return list;
  const cur = list[i];
  const stepOf = (f: FormField) => (steps > 1 ? f.step ?? 1 : 0);
  let j = i + dir;
  while (j >= 0 && j < list.length && stepOf(list[j]) !== stepOf(cur)) j += dir;
  if (j >= 0 && j < list.length) return moveField(list, id, idOf(list[j]), dir === 1);
  const to = stepOf(cur) + dir;
  if (steps < 2 || to < 1 || to > steps) return list;
  const rest = list.filter((f) => idOf(f) !== id);
  const moved = { ...cur, step: to };
  // descendo entra no começo da etapa de baixo; subindo, no fim da de cima
  const firstOfNext = rest.findIndex((f) => stepOf(f) === to);
  if (dir === 1) return firstOfNext < 0 ? [...rest, moved] : [...rest.slice(0, firstOfNext), moved, ...rest.slice(firstOfNext)];
  return [...rest, moved];
}

/** O que o site mostra de uma etapa (0 = formulário de uma tela só). */
export const visibleIn = (list: FormField[], step: number) => list.filter((f) => !f.hidden && (step ? (f.step ?? 1) === step : true));

// ---- Etapas ---------------------------------------------------------------------------------------------------
// Nos formulários em etapas (stepsEditable), a quantidade de etapas muda no admin. As regras são as mesmas da API
// (apps/api/internal/siteforms/steps.go): de 1 a MAX_STEPS, e cada etapa tem os textos stepNTitle e stepNText.

export const MAX_STEPS = 6;
const STEP_KEY = /^step(\d+)(Title|Text)$/;

/** Os textos do formulário para `n` etapas: saem os das etapas que não existem mais e entram os das novas. */
export function stepTextDefs(defs: TextDef[], n: number): TextDef[] {
  const kept: TextDef[] = [];
  let last = -1;
  let group: string | undefined;
  for (const d of defs) {
    const m = STEP_KEY.exec(d.key);
    if (m) {
      if (Number(m[1]) > n) continue;
      last = kept.length;
      group = d.group;
    }
    kept.push(d);
  }
  const extra: TextDef[] = [];
  for (let i = 1; i <= n; i++) {
    if (!kept.some((d) => d.key === `step${i}Title`)) extra.push({ key: `step${i}Title`, group, label: `Etapa ${i}: título`, kind: 'text', max: 100, default: `Etapa ${i}` });
    if (!kept.some((d) => d.key === `step${i}Text`)) extra.push({ key: `step${i}Text`, group, label: `Etapa ${i}: texto`, kind: 'long', max: 300, default: '' });
  }
  return [...kept.slice(0, last + 1), ...extra, ...kept.slice(last + 1)];
}

/**
 * Tira a etapa `k` de um formulário de `n` etapas: as perguntas dela vão para a etapa anterior (as da 1ª, para a que
 * vira a 1ª), as etapas de baixo sobem uma posição e levam junto o título e o texto.
 */
export function removeStep<T extends Record<string, string | number | boolean>>(
  fields: FormField[], texts: T, defaults: Record<string, string | number | boolean>, k: number, n: number,
): { fields: FormField[]; texts: T } {
  if (n < 2 || k < 1 || k > n) return { fields, texts };
  const next = fields.map((f) => {
    const s = f.step ?? 1;
    return s === k ? { ...f, step: Math.max(1, k - 1) } : s > k ? { ...f, step: s - 1 } : f;
  });
  const out: Record<string, string | number | boolean> = { ...texts };
  for (const part of ['Title', 'Text']) {
    for (let i = k; i < n; i++) {
      const moved = texts[`step${i + 1}${part}`] || defaults[`step${i + 1}${part}`] || '';
      // etapa sem título próprio ("Etapa 4") leva o número do lugar novo
      out[`step${i}${part}`] = moved === `Etapa ${i + 1}` ? `Etapa ${i}` : moved;
    }
    delete out[`step${n}${part}`];
  }
  return { fields: next, texts: out as T };
}

import { SEED_DEMO } from '../../../shared/lib/seedDemo';
import { request } from '../../../shared/api/http';
import type { TextDef, TextValues } from '../../../shared/lib/textDefs';
import { stepTextDefs, type FieldType, type FormField, type FormGroup, type SkipRule } from './formsCore';

export * from './formsCore';

// Formulários do site (apps/api/internal/siteforms): perguntas e textos de cada formulário que o site desenha.
// GET/POST /api/forms · GET/PUT/DELETE /api/forms/{id} (ler = blog:read, gravar = blog:write).

export type SiteFormView = {
  id: string;
  name: string;
  /** lugar do site onde aparece */
  group: FormGroup;
  /** formulário criado aqui: de qual do catálogo ele vem ("material") */
  base?: string;
  /** criado aqui: dá para renomear e excluir */
  removable?: boolean;
  where: string;
  pages: string[];
  steps: number;
  /** formulário em etapas: dá para mudar quantas são (1 a MAX_STEPS) */
  stepsEditable?: boolean;
  allowCustom: boolean;
  core: string[];
  destination: string;
  editedElsewhere?: { label: string; path: string };
  fields: FormField[];
  texts: TextValues;
  textDefs: TextDef[];
  fieldTypes: { id: FieldType; label: string }[];
  defaults: { fields: FormField[]; texts: TextValues };
  customized: boolean;
  updatedAt?: string;
  updatedBy?: string;
  /** abre material: aceita a regra de pular */
  skipAllowed: boolean;
  skip: SkipRule;
};

/** O formulário como fica com `n` etapas (antes de salvar): os textos das etapas acompanham a quantidade. */
export function withStepCount(form: SiteFormView, n: number): SiteFormView {
  if (!form.stepsEditable || n === form.steps) return form;
  const textDefs = stepTextDefs(form.textDefs, n);
  const texts: TextValues = { ...form.defaults.texts };
  for (const d of textDefs) texts[d.key] ??= d.default;
  return { ...form, steps: n, textDefs, defaults: { ...form.defaults, texts } };
}

const path = (id: string) => `/api/forms/${encodeURIComponent(id)}`;

// ---- Exemplo sem API --------------------------------------------------------------------------------------------
// Com VITE_SEED_DEMO=1 e a API fora do ar (o admin de demonstração), a tela abre com formulários de exemplo, como
// as outras telas do admin. Nada vai para servidor nenhum: o que a pessoa salva fica na memória da aba.

let demo: SiteFormView[] | null = null;
/** A tela está mostrando formulários de exemplo (a API não respondeu). */
export const formsAreDemo = () => demo !== null;

async function orDemo<T>(call: () => Promise<T>, fallback: (forms: SiteFormView[]) => T): Promise<T> {
  try {
    return await call();
  } catch (e) {
    // TypeError = a rede falhou; erro que a API devolveu (permissão, validação) continua sendo erro.
    if (!SEED_DEMO || !(e instanceof TypeError)) throw e;
    demo ??= structuredClone((await import('../mocks/formsDemo')).DEMO_FORMS);
    return fallback(demo);
  }
}

const demoGet = (forms: SiteFormView[], id: string) => {
  const f = forms.find((x) => x.id === id);
  if (!f) throw new Error('Formulário não encontrado.');
  return f;
};
const stamp = (f: SiteFormView) => { f.updatedAt = new Date().toISOString(); f.updatedBy = 'Você (exemplo)'; };
let demoSeq = 0;

type SaveBody = { fields: FormField[]; texts: TextValues; name?: string; skip?: SkipRule; steps?: number };

function demoSave(forms: SiteFormView[], id: string, body: SaveBody): SiteFormView {
  const f = demoGet(forms, id);
  if (body.steps) Object.assign(f, withStepCount(f, body.steps));
  f.fields = body.fields.map((x) => {
    const key = x.key || `c_exemplo${++demoSeq}`;
    const original = f.defaults.fields.find((d) => d.key === key);
    return { ...x, uid: undefined, key, core: f.core.includes(key) || undefined, custom: original ? undefined : true };
  });
  f.texts = { ...f.defaults.texts, ...body.texts };
  if (body.name) f.name = body.name;
  if (body.skip !== undefined) f.skip = body.skip;
  f.customized = true;
  stamp(f);
  return structuredClone(f);
}

function demoCreate(forms: SiteFormView[], name: string, from?: string): SiteFormView {
  const base = demoGet(forms, 'material');
  const source = from ? demoGet(forms, from) : null;
  const f: SiteFormView = {
    ...structuredClone(base),
    id: `mf_exemplo${++demoSeq}`, name, base: 'material', removable: true, customized: true, skip: source?.skip ?? '',
    fields: structuredClone(source?.fields ?? base.defaults.fields), texts: structuredClone(source?.texts ?? base.defaults.texts),
    where: 'Nos materiais em que você escolher este formulário.', pages: ['/materiais'],
  };
  stamp(f);
  forms.push(f);
  return structuredClone(f);
}

export const listForms = () => orDemo(() => request<SiteFormView[]>('/api/forms'), (forms) => structuredClone(forms));
export const getForm = (id: string) => orDemo(() => request<SiteFormView>(path(id)), (forms) => structuredClone(demoGet(forms, id)));
export const saveForm = (id: string, body: SaveBody) =>
  orDemo(
    () => request<SiteFormView>(path(id), {
      method: 'PUT',
      // a chave temporária e as marcas de leitura não vão para a API
      json: { ...body, fields: body.fields.map(({ uid: _uid, core: _core, custom: _custom, ...f }) => f) },
    }),
    (forms) => demoSave(forms, id, body),
  );
/** Formulário do catálogo: volta ao original. */
export const resetForm = (id: string) =>
  orDemo(() => request<SiteFormView>(path(id), { method: 'DELETE' }), (forms) => {
    const f = demoGet(forms, id);
    Object.assign(f, { fields: structuredClone(f.defaults.fields), texts: structuredClone(f.defaults.texts), customized: false, updatedAt: undefined, updatedBy: undefined });
    return structuredClone(f);
  });
/** Formulário criado aqui: exclui (os materiais que o usavam voltam ao padrão). */
export const deleteForm = (id: string) =>
  orDemo(() => request<{ ok: boolean }>(path(id), { method: 'DELETE' }), (forms) => {
    forms.splice(forms.indexOf(demoGet(forms, id)), 1);
    return { ok: true };
  });
/** Cria um formulário de material, em branco ou copiando outro. */
export const createForm = (name: string, from?: string) =>
  orDemo(() => request<SiteFormView>('/api/forms', { method: 'POST', json: { name, from: from ?? '' } }), (forms) => demoCreate(forms, name, from));

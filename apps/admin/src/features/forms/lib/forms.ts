import { request } from '../../../shared/api/http';
import type { TextDef, TextValues } from '../../../shared/lib/textDefs';

// Formulários do site (apps/api/internal/siteforms): perguntas e textos de cada formulário que o site desenha.
// GET /api/forms · GET/PUT/DELETE /api/forms/{id} (ler = blog:read, gravar = blog:write).

export type FieldType = 'text' | 'email' | 'tel' | 'number' | 'textarea' | 'select' | 'radio' | 'checkboxes';

export type FormField = {
  key: string;
  type: FieldType;
  label: string;
  placeholder?: string;
  error?: string;
  /** nome da pergunta na mensagem do lead */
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

export type SiteFormView = {
  id: string;
  name: string;
  where: string;
  pages: string[];
  steps: number;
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
};

export const listForms = () => request<SiteFormView[]>('/api/forms');
export const getForm = (id: string) => request<SiteFormView>(`/api/forms/${encodeURIComponent(id)}`);
export const saveForm = (id: string, body: { fields: FormField[]; texts: TextValues }) =>
  request<SiteFormView>(`/api/forms/${encodeURIComponent(id)}`, {
    method: 'PUT',
    // a chave temporária e as marcas de leitura não vão para a API
    json: { ...body, fields: body.fields.map(({ uid: _uid, core: _core, custom: _custom, ...f }) => f) },
  });
export const resetForm = (id: string) => request<SiteFormView>(`/api/forms/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const withOptions = (t: FieldType) => t === 'select' || t === 'radio' || t === 'checkboxes';

export const fieldName = (f: FormField) => f.label || f.short || (f.custom ? 'Pergunta nova' : f.key);

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ExternalLink, EyeOff, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, Switch } from '../../../shared/components/ui';
import { LabelBadge } from '../../../shared/components/badges';
import { LoadingState } from '../../../shared/components/LoadingState';
import { SaveBar, TextDefsEditor } from '../../../shared/components/TextDefsEditor';
import { useShell } from '../../../shared/lib/shell';
import { SITE_URL } from '../../../shared/lib/site';
import { formatDateTime } from '../../../shared/lib/format';
import { changedFrom, type TextValues } from '../../../shared/lib/textDefs';
import { fieldName, getForm, listForms, resetForm, saveForm, withOptions, type FieldType, type FormField, type SiteFormView } from '../lib/forms';
import './forms.css';

/* Formulários: todos os formulários que o site desenha, com as perguntas (texto, tipo, obrigatória, ordem, etapa,
 * opções) e os textos de cada um. Os dados vêm da API (apps/api/internal/siteforms), que diz também o que cada
 * formulário aceita: as perguntas fixas (nome, e-mail, WhatsApp) não somem nem ficam opcionais, e só os formulários
 * que viram lead (Diagnóstico e Material) aceitam perguntas novas, que entram na mensagem do lead. Os textos são para
 * quem não é técnico: dizem onde o formulário aparece e o que acontece com as respostas, sem nome de sistema. */

export default function Forms({ formId }: { formId?: string }) {
  return formId ? <FormEditor id={formId} /> : <FormList />;
}

function FormList() {
  const { navigate } = useShell();
  const [forms, setForms] = useState<SiteFormView[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    listForms()
      .then((f) => { if (live) { setForms(f); setError(''); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    return () => { live = false; };
  }, [attempt]);

  return (
    <Page>
      <PageHeader
        title="Formulários"
        subtitle="Aqui você muda as perguntas e os textos dos formulários do site. O que você salvar já aparece para quem abrir a página depois."
      />
      {error && <ErrorBanner title="Não consegui ler os formulários." onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>}
      {!forms && !error && <LoadingState prefix="Lendo" items={['os formulários do site']} />}
      {forms && (
        <div className="fx-list">
          {forms.map((f) => {
            const shown = f.fields.filter((x) => !x.hidden).length;
            const custom = f.fields.filter((x) => x.custom).length;
            return (
              <button key={f.id} type="button" className="fx-card" onClick={() => navigate(`/formularios/${f.id}`)}>
                <div className="fx-card-head">
                  <h3>{f.name}</h3>
                  <LabelBadge tone={f.customized ? 'info' : 'neutral'}>{f.customized ? 'Alterado' : 'Original'}</LabelBadge>
                </div>
                <p className="fx-card-where">{f.where}</p>
                <div className="fx-card-meta">
                  <span><strong>{shown}</strong> {shown === 1 ? 'pergunta' : 'perguntas'} à mostra</span>
                  {f.steps > 1 && <span><strong>{f.steps}</strong> etapas</span>}
                  {custom > 0 && <span><strong>{custom}</strong> {custom === 1 ? 'pergunta criada por você' : 'perguntas criadas por você'}</span>}
                  <span className="mono">{f.pages.join(' · ')}</span>
                  {f.updatedAt && <span>Editado {formatDateTime(f.updatedAt)}{f.updatedBy ? ` por ${f.updatedBy}` : ''}</span>}
                </div>
                <ChevronRight size={16} className="fx-card-go" aria-hidden />
              </button>
            );
          })}

          <section className="fx-outside" aria-labelledby="fx-outside-title">
            <h3 id="fx-outside-title">Formulários que não aparecem aqui</h3>
            <ul>
              <li>
                <strong>Formulários dos sites dos clientes.</strong> Ficam no site de cada cliente, e o Kalidash só recebe as
                respostas. Para ver quais formulários chegam e de onde: <a href="#/projetos" onClick={(e) => { e.preventDefault(); navigate('/projetos'); }}>Projetos conectados</a>.
              </li>
              <li>
                <strong>Formulário antigo da home.</strong> Não aparece mais no site: os botões da home levam para a página
                /diagnostico, que usa o formulário Diagnóstico acima.
              </li>
            </ul>
          </section>
        </div>
      )}
    </Page>
  );
}

type Message = { tone: 'ok' | 'error'; text: string } | null;

let uidSeq = 0;
const newUid = () => `novo-${Date.now()}-${++uidSeq}`;
const idOf = (f: FormField) => f.key || f.uid || '';

function FormEditor({ id }: { id: string }) {
  const [form, setForm] = useState<SiteFormView | null>(null);
  const [fields, setFields] = useState<FormField[]>([]);
  const [texts, setTexts] = useState<TextValues>({});
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const apply = (f: SiteFormView) => {
    setForm(f);
    setFields(f.fields);
    setTexts(f.texts);
  };

  useEffect(() => {
    let live = true;
    getForm(id)
      .then((f) => { if (live) { apply(f); setError(''); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    return () => { live = false; };
  }, [id, attempt]);

  const dirty = useMemo(
    () => !!form && (JSON.stringify(fields) !== JSON.stringify(form.fields) || JSON.stringify(texts) !== JSON.stringify(form.texts)),
    [form, fields, texts],
  );

  if (error) {
    return (
      <Page>
        <PageHeader title="Formulário" back={{ label: 'Formulários', to: '/formularios' }} />
        <ErrorBanner title="Não consegui abrir o formulário." onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>
      </Page>
    );
  }
  if (!form) return <Page><LoadingState prefix="Abrindo" items={['o formulário']} /></Page>;

  const update = (key: string, patch: Partial<FormField>) => {
    setMessage(null);
    setFields((list) => list.map((f) => (idOf(f) === key ? { ...f, ...patch } : f)));
  };
  const move = (key: string, dir: -1 | 1) => {
    setMessage(null);
    setFields((list) => {
      const i = list.findIndex((f) => idOf(f) === key);
      const cur = list[i];
      // anda até a próxima pergunta da mesma etapa (nos formulários em etapas, a ordem vale dentro da etapa)
      let j = i + dir;
      while (form.steps > 1 && j >= 0 && j < list.length && (list[j].step ?? 1) !== (cur.step ?? 1)) j += dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const remove = (key: string) => {
    setMessage(null);
    setFields((list) => list.filter((f) => idOf(f) !== key));
  };
  const add = (step?: number) => {
    const uid = newUid();
    setMessage(null);
    setFields((list) => [...list, { key: '', uid, type: 'text', label: '', placeholder: '', required: false, hidden: false, custom: true, step: form.steps > 1 ? step ?? form.steps : undefined }]);
    setOpen(uid);
  };

  const onSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const saved = await saveForm(form.id, { fields, texts: changedFrom(texts, form.defaults.texts) });
      apply(saved);
      setOpen(null);
      setMessage({ tone: 'ok', text: 'Salvo. Quem abrir a página a partir de agora já vê o formulário novo.' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não consegui salvar.' });
    } finally {
      setSaving(false);
    }
  };

  const onReset = async () => {
    setConfirmReset(false);
    setSaving(true);
    try {
      apply(await resetForm(form.id));
      setMessage({ tone: 'ok', text: 'Pronto: o formulário voltou ao original.' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não consegui voltar ao padrão.' });
    } finally {
      setSaving(false);
    }
  };

  const steps = form.steps > 1 ? Array.from({ length: form.steps }, (_, i) => i + 1) : [0];
  const typeLabel = (t: FieldType) => form.fieldTypes.find((x) => x.id === t)?.label ?? t;

  return (
    <Page>
      <PageHeader
        title={form.name}
        subtitle={form.where}
        back={{ label: 'Formulários', to: '/formularios' }}
        actions={form.pages.map((p) => (
          <a key={p} className="btn btn-sm" href={`${SITE_URL}${p}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Ver {p}</a>
        ))}
      />

      <div className="fx-editor">
        <div className="fx-info">
          <p><strong>O que acontece com as respostas:</strong> {form.destination}</p>
          {form.editedElsewhere && <p><strong>Também neste formulário:</strong> {form.editedElsewhere.label}</p>}
          {form.updatedAt && <p className="text-muted">Editado {formatDateTime(form.updatedAt)}{form.updatedBy ? ` por ${form.updatedBy}` : ''}.</p>}
        </div>

        <section className="fx-section" aria-labelledby="fx-q">
          <div className="fx-section-head">
            <h2 id="fx-q">Perguntas</h2>
            <span className="text-muted">
              Na mesma ordem do site.{' '}
              {form.allowCustom
                ? 'As perguntas que você criar aparecem na mensagem do lead.'
                : 'Aqui não dá para criar perguntas, porque este formulário não guarda outras respostas.'}
            </span>
          </div>

          {steps.map((step) => {
            const inStep = fields.filter((f) => (step ? (f.step ?? 1) === step : true));
            return (
              <div key={step} className="fx-step">
                {step > 0 && (
                  <h3 className="fx-step-title">
                    Etapa {step}
                    {texts[`step${step}Title`] ? <span className="text-muted"> · {String(texts[`step${step}Title`])}</span> : null}
                  </h3>
                )}
                {inStep.length === 0 && <EmptyState title="Nenhuma pergunta nesta etapa">Uma etapa precisa de pelo menos uma pergunta à mostra. Crie uma ou traga de outra etapa.</EmptyState>}
                <ol className="fx-fields">
                  {inStep.map((f, i) => {
                    const key = idOf(f);
                    const isOpen = open === key;
                    return (
                      <li key={key} className={`fx-field ${f.hidden ? 'is-hidden' : ''} ${isOpen ? 'is-open' : ''}`}>
                        <div className="fx-field-row">
                          <div className="fx-move">
                            <button type="button" className="btn btn-xs btn-ghost" aria-label={`Subir ${fieldName(f)}`} disabled={i === 0} onClick={() => move(key, -1)}><ArrowUp size={13} /></button>
                            <button type="button" className="btn btn-xs btn-ghost" aria-label={`Descer ${fieldName(f)}`} disabled={i === inStep.length - 1} onClick={() => move(key, 1)}><ArrowDown size={13} /></button>
                          </div>
                          <button type="button" className="fx-field-title" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            <span className={f.label ? '' : 'text-muted'}>{f.label || (f.short ? `(sem texto) ${f.short}` : 'Pergunta nova sem texto')}</span>
                          </button>
                          <div className="fx-badges">
                            <LabelBadge>{typeLabel(f.type)}</LabelBadge>
                            {f.core && <LabelBadge tone="info" icon={<Lock size={11} />} title="O formulário precisa desta pergunta para funcionar: ela não pode ser apagada, escondida nem ficar opcional">Fixa</LabelBadge>}
                            {f.custom && <LabelBadge tone="success">Criada por você</LabelBadge>}
                            <LabelBadge tone={f.required ? 'warning' : 'neutral'}>{f.required ? 'Obrigatória' : 'Opcional'}</LabelBadge>
                            {f.hidden && <LabelBadge icon={<EyeOff size={11} />}>Escondida</LabelBadge>}
                          </div>
                        </div>
                        {isOpen && <FieldForm form={form} field={f} onChange={(patch) => update(key, patch)} onRemove={() => remove(key)} />}
                      </li>
                    );
                  })}
                </ol>
                {form.allowCustom && (
                  <button type="button" className="btn btn-sm" onClick={() => add(step || undefined)}><Plus size={13} /> Criar pergunta{step ? ` na etapa ${step}` : ''}</button>
                )}
              </div>
            );
          })}
        </section>

        {form.textDefs.length > 0 && (
          <section className="fx-section" aria-labelledby="fx-t">
            <div className="fx-section-head">
              <h2 id="fx-t">Textos</h2>
              <span className="text-muted">Deixe um campo em branco para usar o texto original (o que aparece em cinza dentro dele).</span>
            </div>
            <TextDefsEditor defs={form.textDefs} values={texts} defaults={form.defaults.texts} onChange={(k, v) => { setMessage(null); setTexts((t) => ({ ...t, [k]: v })); }} />
          </section>
        )}

        <SaveBar
          dirty={dirty}
          saving={saving}
          message={message}
          onDiscard={() => { setFields(form.fields); setTexts(form.texts); setMessage(null); }}
          onSave={() => void onSave()}
          extra={form.customized && (
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setConfirmReset(true)}><RotateCcw size={13} /> Voltar ao original</button>
          )}
        />
      </div>

      {confirmReset && (
        <PopupDialog
          title="Voltar este formulário ao original?"
          description="As perguntas que você criou somem, e os textos, a ordem e as etapas voltam a ser como eram. As respostas que já chegaram continuam guardadas."
          tone="warning"
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Cancelar</button>
              <button type="button" className="btn btn-solid" onClick={() => void onReset()}>Voltar ao original</button>
            </>
          }
        />
      )}
    </Page>
  );
}

function FieldForm({ form, field: f, onChange, onRemove }: {
  form: SiteFormView;
  field: FormField;
  onChange: (patch: Partial<FormField>) => void;
  onRemove: () => void;
}) {
  const options = withOptions(f.type);
  const [optionsText, setOptionsText] = useState((f.options ?? []).join('\n'));
  const def = form.defaults.fields.find((d) => d.key === f.key);

  return (
    <div className="fx-field-form">
      <div className="fx-field-grid">
        <Field label="Texto da pergunta" hint={f.core ? 'Em branco, volta ao texto original.' : f.type === 'checkboxes' || f.type === 'radio' ? 'Pode ficar em branco se o título da etapa já faz a pergunta.' : undefined}>
          <input className="input" maxLength={200} value={f.label} placeholder={def?.label} onChange={(e) => onChange({ label: e.target.value })} />
        </Field>
        <Field label="Tipo de resposta" hint={f.core ? 'Pergunta fixa: o tipo não muda.' : undefined}>
          <select className="input" value={f.type} disabled={f.core} onChange={(e) => {
            const type = e.target.value as FieldType;
            onChange(withOptions(type) ? { type, options: f.options?.length ? f.options : ['Opção 1', 'Opção 2'] } : { type, options: undefined });
            if (withOptions(type) && !f.options?.length) setOptionsText('Opção 1\nOpção 2');
          }}>
            {form.fieldTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Field>
        {!options || f.type === 'select' ? (
          <Field label={f.type === 'select' ? 'Texto antes de escolher' : 'Exemplo em cinza dentro do campo'}>
            <input className="input" maxLength={160} value={f.placeholder ?? ''} placeholder={def?.placeholder} onChange={(e) => onChange({ placeholder: e.target.value })} />
          </Field>
        ) : null}
        <Field label="Aviso quando a resposta falta ou está errada" hint={f.required || f.type === 'email' || f.type === 'tel' ? undefined : 'Só aparece se a pergunta for obrigatória.'}>
          <input className="input" maxLength={160} value={f.error ?? ''} placeholder={def?.error || 'Responda esta pergunta.'} onChange={(e) => onChange({ error: e.target.value })} />
        </Field>
        {form.allowCustom && !f.core && (
          <Field label="Nome na mensagem do lead" hint='Como a resposta aparece no lead, ex.: "Empresa: Kalidash". Em branco, usa o texto da pergunta.'>
            <input className="input" maxLength={60} value={f.short ?? ''} onChange={(e) => onChange({ short: e.target.value })} />
          </Field>
        )}
        {form.steps > 1 && (
          <Field label="Etapa">
            <select className="input" value={f.step ?? 1} onChange={(e) => onChange({ step: Number(e.target.value) })}>
              {Array.from({ length: form.steps }, (_, i) => i + 1).map((s) => <option key={s} value={s}>Etapa {s}</option>)}
            </select>
          </Field>
        )}
        {options && (
          <div className="fx-wide">
            <Field label="Opções" hint="Uma por linha, na ordem em que aparecem no site.">
              <textarea
                className="input"
                rows={Math.min(8, Math.max(3, optionsText.split('\n').length))}
                value={optionsText}
                onChange={(e) => {
                  setOptionsText(e.target.value);
                  onChange({ options: e.target.value.split('\n').map((o) => o.trim()).filter(Boolean) });
                }}
              />
            </Field>
          </div>
        )}
      </div>
      <div className="fx-field-switches">
        <label className="fx-switch">
          <Switch checked={f.required} onChange={(v) => !f.core && onChange({ required: v })} label="Obrigatória" />
          <span>Obrigatória{f.core && <small className="text-muted"> (pergunta fixa)</small>}</span>
        </label>
        <label className="fx-switch">
          <Switch checked={!f.hidden} onChange={(v) => !f.core && onChange({ hidden: !v })} label="Mostrar no site" />
          <span>Mostrar no site{!f.core && !f.custom && <small className="text-muted"> (se esconder, dá para mostrar de novo depois)</small>}</span>
        </label>
        {f.custom && (
          <button type="button" className="btn btn-sm btn-ghost text-danger" onClick={onRemove}><Trash2 size={13} /> Apagar pergunta</button>
        )}
      </div>
    </div>
  );
}

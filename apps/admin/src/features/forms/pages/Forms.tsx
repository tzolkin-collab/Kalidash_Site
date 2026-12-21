import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  AlignLeft, ArrowDown, ArrowLeft, ArrowUp, AtSign, Check, ChevronsUpDown, CircleDot, Copy, ExternalLink, EyeOff, GripVertical, Hash, ListChecks, Lock, Menu,
  Phone, Plug, Plus, RotateCcw, Trash2, Type, Users, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, SidePanel, Switch } from '../../../shared/components/ui';
import { LabelBadge, LeadStatusBadge } from '../../../shared/components/badges';
import { LoadingState } from '../../../shared/components/LoadingState';
import { TextDefsEditor } from '../../../shared/components/TextDefsEditor';
import { useShell } from '../../../shared/lib/shell';
import { leaveTo, useLeaveGuard } from '../../../shared/lib/router';
import { SITE_URL } from '../../../shared/lib/site';
import { formatDate, formatDateTime } from '../../../shared/lib/format';
import { changedFrom, type TextValues } from '../../../shared/lib/textDefs';
import { useStore } from '../../../shared/lib/store';
import type { Lead } from '../../../shared/domain';
import { leadsStore } from '../../crm/mocks/leads';
import { formAnswersOf } from '../../crm/lib/formAnswers';
import { listMaterials, type Material } from '../../materials/lib/materials';
import { formatEmailsList, leadMaterialCode, leadMaterialSlug } from '../../materials/lib/materialLeads';
import { loadSubscribers } from '../../email/lib/newsletterApi';
import { leadsForSiteForm } from '../lib/formSubmissions';
import FormPreview from '../components/FormPreview';
import {
  GROUPS, MAX_STEPS, SKIP_RULES, createForm, deleteForm, fieldName, formsAreDemo, getForm, idOf, listForms, moveField, moveToStep, nudgeField, removeStep, resetForm, saveForm,
  withOptions, withStepCount,
  type FieldType, type FormField, type SiteFormView, type SkipRule,
} from '../lib/forms';
import './forms.css';

/* Formulários: os formulários que o site desenha, separados pelo lugar onde aparecem (/diagnostico, Blog, Materiais).
 * A lista mostra cada um e deixa criar formulários de material; o editor tem a lista de perguntas de um lado (arrastar
 * para ordenar, clicar para editar) e a prévia do outro, que muda enquanto você edita. As regras vêm da API
 * (apps/api/internal/siteforms): as perguntas fixas (nome, e-mail, WhatsApp) não somem nem ficam opcionais, e só os
 * formulários que viram lead aceitam perguntas novas. O desenho do formulário é o do site e não muda por aqui. */

export default function Forms({ formId }: { formId?: string }) {
  return formId ? <FormEditor id={formId} /> : <FormList />;
}

/** Materiais que pedem cada formulário de material ("material" = o padrão). */
function usageOf(materials: Material[]): Record<string, Material[]> {
  const out: Record<string, Material[]> = {};
  for (const m of materials) {
    // Todo material pede os dados antes de abrir (call de 16/12/2026).
    (out[m.formId || 'material'] ??= []).push(m);
  }
  return out;
}

const skipLabel = (s: SkipRule) => (s === 'full' ? 'Pula para quem já deu os dados' : s === 'contact' ? 'Pula até para inscritos do blog' : '');

const TYPE_ICON: Record<string, LucideIcon> = {
  text: Type, email: AtSign, tel: Phone, number: Hash, textarea: AlignLeft, select: ChevronsUpDown, radio: CircleDot, checkboxes: ListChecks,
};
/** Ícone do tipo de resposta, com a cor do tipo (a mesma na lista e no painel). */
function TypeIcon({ type, size = 14 }: { type: string; size?: number }) {
  const Icon = TYPE_ICON[type] ?? Type;
  return <span className="fx-ticon" data-type={type} aria-hidden><Icon size={size} /></span>;
}

/** A tela do código do material é uma tela, não um formulário: fica em Materiais ("Tela do código"), que traz o link
 * para o campo dela. A rota /formularios/material-codigo continua valendo para esse link. */
const NOT_A_FORM = new Set(['material-codigo']);

const formTitle = (f: SiteFormView) => (f.id === 'material' ? 'Formulário padrão dos materiais' : f.name);

/** Miniatura do formulário no cartão da lista: um traço por pergunta à mostra. */
function FormThumb({ form }: { form: SiteFormView }) {
  const shown = form.fields.filter((x) => !x.hidden).slice(0, 3);
  return (
    <div className="fx-thumb" aria-hidden>
      <div className="fx-thumb-card">
        <i className="fx-thumb-title" />
        {shown.map((f) => (
          <span key={idOf(f)} className="fx-thumb-field" data-kind={f.type === 'radio' || f.type === 'checkboxes' ? 'options' : f.type === 'textarea' ? 'area' : 'input'} />
        ))}
        <b className="fx-thumb-btn" />
      </div>
    </div>
  );
}

const GROUP_META: Record<'diagnostico' | 'blog' | 'materiais', { destination: string; tone: 'accent' | 'info'; capability: string }> = {
  diagnostico: {
    destination: '→ Leads (Q4)',
    tone: 'accent',
    capability: '3 a 6 etapas · Meta e GA4',
  },
  blog: {
    destination: '→ Newsletter',
    tone: 'info',
    capability: 'Inscrição no blog · CTAs em Newsletter',
  },
  materiais: {
    destination: '→ Leads (Q4)',
    tone: 'accent',
    capability: 'Regra de pular · Customizável por material',
  },
};

function FormSubmissionsPanel({ form, leads, onClose }: { form: SiteFormView; leads: Lead[]; onClose: () => void }) {
  const { navigate } = useShell();
  const [copied, setCopied] = useState(false);
  const emailsText = useMemo(() => formatEmailsList(leads), [leads]);
  const copyEmails = async () => {
    if (!emailsText) return;
    try {
      await navigator.clipboard.writeText(emailsText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* sem acesso à área de transferência */ }
  };

  return (
    <SidePanel
      title={`Envios · ${formTitle(form)}`}
      subtitle={`${leads.length} ${leads.length === 1 ? 'lead recebido' : 'leads recebidos'} por este formulário`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" disabled={!emailsText} onClick={() => void copyEmails()}>
            {copied ? <><Check size={13} /> E-mails copiados</> : <><Copy size={13} /> Copiar e-mails ({leads.length})</>}
          </button>
          <button type="button" className="btn btn-solid" onClick={() => { onClose(); navigate('/leads'); }}>
            Abrir em Leads
          </button>
        </>
      }
    >
      {leads.length === 0 ? (
        <EmptyState title="Nenhum envio registrado ainda">
          Assim que alguém enviar este formulário no site, o lead e as respostas aparecem aqui.
        </EmptyState>
      ) : (
        <div className="table-card">
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Origem / Respostas</th>
                  <th style={{ width: '96px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => {
                  const slug = leadMaterialSlug(l);
                  const code = leadMaterialCode(l);
                  const answers = formAnswersOf(l.customData);
                  return (
                    <tr key={l.id} className="clickable" onClick={() => { onClose(); navigate('/leads'); }}>
                      <td>
                        <div className="cell-stack">
                          <span className="cell-primary">{l.name}</span>
                          <span className="text-xs text-muted">{[l.email, formatDate(l.createdAt)].filter(Boolean).join(' · ')}</span>
                        </div>
                      </td>
                      <td>
                        <div className="cell-stack">
                          {slug && <span className="text-xs">{slug}{code ? ` · ${code}` : ''}</span>}
                          {answers.length > 0 ? (
                            <span className="text-xs text-muted">
                              {answers.slice(0, 2).map((a) => `${a.label}: ${a.value}`).join(' · ')}
                              {answers.length > 2 ? ` (+${answers.length - 2})` : ''}
                            </span>
                          ) : !slug ? (
                            <span className="text-xs text-muted">{l.sourceName}</span>
                          ) : null}
                        </div>
                      </td>
                      <td><LeadStatusBadge status={l.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </SidePanel>
  );
}

function FormList() {
  const { navigate } = useShell();
  const [leads] = useStore(leadsStore);
  const [forms, setForms] = useState<SiteFormView[] | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [subscriberCount, setSubscriberCount] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [viewingSubs, setViewingSubs] = useState<{ form: SiteFormView; leads: Lead[] } | null>(null);

  useEffect(() => {
    let live = true;
    listForms()
      .then((f) => { if (live) { setForms(f); setError(''); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    // Só para dizer onde cada formulário é usado: sem a lista, a tela funciona igual.
    listMaterials().then((m) => { if (live) setMaterials(m); }).catch(() => {});
    loadSubscribers().then((s) => { if (live) setSubscriberCount(s.length); }).catch(() => {});
    return () => { live = false; };
  }, [attempt]);

  const usage = useMemo(() => usageOf(materials), [materials]);
  const materialForms = (forms ?? []).filter((f) => f.skipAllowed);

  return (
    <Page>
      <PageHeader
        title="Formulários do site"
        subtitle="Diagnóstico, newsletter e captura de materiais."
      />
      {error && <ErrorBanner title="Não consegui ler os formulários." onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>}
      {!forms && !error && <LoadingState prefix="Lendo" items={['os formulários do site']} />}
      {forms && (
        <div className="fx-list">
          {(() => {
            const renderGroup = (g: (typeof GROUPS)[number]) => {
              const items = forms.filter((f) => f.group === g.id && !NOT_A_FORM.has(f.id));
              const gm = GROUP_META[g.id];
              return (
                <section key={g.id} className="fx-group" aria-labelledby={`fx-group-${g.id}`}>
                  <header className="fx-group-head">
                    <div className="fx-group-info">
                      <div className="fx-group-title-row">
                        <h2 id={`fx-group-${g.id}`}>{g.title}</h2>
                        <LabelBadge tone={gm.tone}>{gm.destination}</LabelBadge>
                        <LabelBadge tone="neutral">{items.length}</LabelBadge>
                      </div>
                      <p>{g.hint} <span className="fx-group-cap">{gm.capability}</span></p>
                    </div>
                    {g.id === 'materiais' && (
                      <button type="button" className="btn btn-solid btn-sm" onClick={() => setCreating(true)}>
                        <Plus size={14} /> Novo formulário de material
                      </button>
                    )}
                  </header>

                  <div className="fx-grid">
                    {items.map((f) => {
                      const shown = f.fields.filter((x) => !x.hidden).length;
                      const used = f.skipAllowed ? usage[f.id] ?? [] : null;
                      const formLeads = leadsForSiteForm(f, leads, materials);
                      const isNewsletter = f.group === 'blog';
                      const meta = [
                        `${shown} ${shown === 1 ? 'pergunta' : 'perguntas'}`,
                        f.steps > 1 ? `${f.steps} etapas` : '',
                        used ? (used.length === 0 ? 'nenhum material usa' : `${used.length} ${used.length === 1 ? 'material usa' : 'materiais usam'}`) : '',
                      ].filter(Boolean).join(' · ');
                      return (
                        <article key={f.id} className="fx-card" title={f.where}>
                          <button type="button" className="fx-card-main" onClick={() => navigate(`/formularios/${f.id}`)}>
                            <FormThumb form={f} />
                            <div className="fx-card-body">
                              <h3>{formTitle(f)}</h3>
                              <p className="fx-card-meta" title={used?.map((m) => m.title).join('\n') || undefined}>{meta}</p>
                              <div className="fx-card-tags">
                                {f.removable
                                  ? <LabelBadge tone="success">Criado por você</LabelBadge>
                                  : <LabelBadge tone={f.customized ? 'info' : 'neutral'}>{f.customized ? 'Alterado' : 'Original'}</LabelBadge>}
                                {f.skip && <LabelBadge tone="warning" title={SKIP_RULES.find((r) => r.id === f.skip)?.hint}>{skipLabel(f.skip)}</LabelBadge>}
                                {f.updatedAt && <span className="fx-card-when">Editado {formatDateTime(f.updatedAt)}</span>}
                              </div>
                            </div>
                          </button>
                          <div className="fx-card-foot">
                            {isNewsletter ? (
                              <>
                                <span className="fx-card-subcount">
                                  <Users size={12} aria-hidden />{' '}
                                  {subscriberCount === null ? 'Inscritos na Newsletter' : `${subscriberCount} ${subscriberCount === 1 ? 'inscrito' : 'inscritos'}`}
                                </span>
                                <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('/newsletter')}>
                                  Ver inscritos
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="fx-card-subcount">
                                  <Users size={12} aria-hidden /> {formLeads.length} {formLeads.length === 1 ? 'envio' : 'envios'}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  onClick={() => setViewingSubs({ form: f, leads: formLeads })}
                                >
                                  Ver envios
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                    {g.id === 'materiais' && (
                      <button type="button" className="fx-card fx-card-new" onClick={() => setCreating(true)}>
                        <Plus size={20} />
                        <strong>Novo formulário de material</strong>
                        <span>Com as perguntas que você escolher para um material.</span>
                      </button>
                    )}
                  </div>
                </section>
              );
            };
            const fixedGroups = GROUPS.filter((g) => g.id !== 'materiais');
            const materialGroup = GROUPS.find((g) => g.id === 'materiais');
            return (
              <>
                <div className="fx-top-pair">
                  {fixedGroups.map(renderGroup)}
                </div>
                {materialGroup && renderGroup(materialGroup)}
              </>
            );
          })()}

          {formsAreDemo() && <p className="fx-demo">Formulários de exemplo: a API não respondeu. O que você salvar fica só nesta aba.</p>}
          <div className="fx-outside-card" role="note">
            <div className="fx-outside-icon" aria-hidden><Plug size={16} /></div>
            <div className="fx-outside-copy">
              <strong>Landing pages externas</strong>
              <p>Integradas via <code className="mono">connect.js</code> ou API em Projetos conectados.</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/projetos')}>
              Projetos conectados
            </button>
          </div>
        </div>
      )}
      {viewingSubs && <FormSubmissionsPanel form={viewingSubs.form} leads={viewingSubs.leads} onClose={() => setViewingSubs(null)} />}
      {creating && <NewFormDialog sources={materialForms} onClose={() => setCreating(false)} onCreated={(f) => navigate(`/formularios/${f.id}`)} />}
    </Page>
  );
}

function NewFormDialog({ sources, onClose, onCreated }: { sources: SiteFormView[]; onClose: () => void; onCreated: (f: SiteFormView) => void }) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      onCreated(await createForm(name.trim(), from || undefined));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui criar o formulário.');
      setBusy(false);
    }
  };

  return (
    <PopupDialog
      title="Novo formulário"
      description="Crie um formulário personalizado para vincular a qualquer material."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-solid" disabled={!name.trim() || busy} onClick={() => void create()}>{busy ? 'Criando…' : 'Criar e editar'}</button>
        </>
      }
    >
      <div className="fx-dialog">
        <Field label="Nome" hint="Ex.: Materiais para diretoria">
          <input className="input" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void create(); }} />
        </Field>
        <Field label="Começar de">
          <select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">Nome, e-mail e WhatsApp (o original)</option>
            {sources.map((s) => <option key={s.id} value={s.id}>Cópia de: {s.id === 'material' ? 'Formulário padrão dos materiais' : s.name}</option>)}
          </select>
        </Field>
        {error && <p className="text-danger" role="alert">{error}</p>}
      </div>
    </PopupDialog>
  );
}

type Panel = "field" | "texts" | "form";
type Message = { tone: 'ok' | 'error'; text: string } | null;

let uidSeq = 0;
const newUid = () => `novo-${Date.now()}-${++uidSeq}`;

function FormEditor({ id }: { id: string }) {
  const { navigate, openMenu } = useShell();
  const [loaded, setLoaded] = useState<SiteFormView | null>(null);
  const [stepCount, setStepCount] = useState(0);
  const [fields, setFields] = useState<FormField[]>([]);
  const [texts, setTexts] = useState<TextValues>({});
  const [name, setName] = useState('');
  const [skip, setSkip] = useState<SkipRule>('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("field");
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  useLeaveGuard(() => dirtyRef.current, setLeaveTarget);
  const [usedBy, setUsedBy] = useState<Material[]>([]);
  const [dragging, setDragging] = useState<string | null>(null);
  const drag = useRef<{ id: string; y: number; active: boolean } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const apply = (raw: SiteFormView) => {
    // Formulário em etapas: toda pergunta fica numa etapa que existe (com 1 etapa a API não manda a etapa).
    const f = raw.stepsEditable ? { ...raw, fields: raw.fields.map((x) => ({ ...x, step: Math.min(Math.max(x.step || 1, 1), Math.max(raw.steps, 1)) })) } : raw;
    setLoaded(f);
    setStepCount(f.steps);
    setFields(f.fields);
    setTexts(f.texts);
    setName(f.name);
    setSkip(f.skip);
    // A primeira pergunta já abre no painel, como nos construtores de formulário.
    setOpen((o) => (o && f.fields.some((x) => idOf(x) === o) ? o : idOf(f.fields[0] ?? { key: "" } as FormField) || null));
  };

  useEffect(() => {
    let live = true;
    getForm(id)
      .then((f) => { if (live) { apply(f); setError(''); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    listMaterials().then((m) => { if (live) setUsedBy(usageOf(m)[id] ?? []); }).catch(() => {});
    return () => { live = false; };
  }, [id, attempt]);

  const dirty = useMemo(
    () => !!loaded && (JSON.stringify(fields) !== JSON.stringify(loaded.fields) || JSON.stringify(texts) !== JSON.stringify(loaded.texts) || name.trim() !== loaded.name || skip !== loaded.skip || stepCount !== loaded.steps),
    [loaded, fields, texts, name, skip, stepCount],
  );
  useLayoutEffect(() => { dirtyRef.current = dirty; }, [dirty]);

  if (error) {
    return (
      <Page>
        <PageHeader title="Formulário" back={{ label: 'Formulários', to: '/formularios' }} />
        <ErrorBanner title="Não consegui abrir o formulário." onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>
      </Page>
    );
  }
  if (!loaded) return <Page><LoadingState prefix="Abrindo" items={['o formulário']} /></Page>;
  // O formulário como está na tela: com a quantidade de etapas que a pessoa escolheu, ainda sem salvar.
  const form = withStepCount(loaded, stepCount);
  const stepped = form.steps > 1 || !!form.stepsEditable;

  const change = (fn: (list: FormField[]) => FormField[]) => { setMessage(null); setFields(fn); };
  const update = (key: string, patch: Partial<FormField>) => change((list) => list.map((f) => (idOf(f) === key ? { ...f, ...patch } : f)));
  const remove = (key: string) => change((list) => list.filter((f) => idOf(f) !== key));
  const add = (step?: number) => {
    const uid = newUid();
    change((list) => [...list, { key: '', uid, type: 'text', label: '', placeholder: '', required: false, hidden: false, custom: true, step: stepped ? step ?? form.steps : undefined }]);
    setOpen(uid);
    setPanel("field");
  };
  const select = (key: string) => {
    setOpen(key);
    setPanel("field");
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-fx-id="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  // Arrastar pela alça: a pergunta troca de lugar com a que está embaixo do ponteiro (e de etapa, se for o caso).
  const onGripDown = (e: ReactPointerEvent<HTMLButtonElement>, key: string) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: key, y: e.clientY, active: false };
  };
  const onGripMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.active) {
      if (Math.abs(e.clientY - d.y) < 4) return;
      d.active = true;
      setDragging(d.id);
    }
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const item = under?.closest<HTMLElement>('[data-fx-id]');
    if (item) {
      const target = item.dataset.fxId ?? '';
      if (target === d.id) return;
      const r = item.getBoundingClientRect();
      change((list) => moveField(list, d.id, target, e.clientY > r.top + r.height / 2));
      return;
    }
    const stepEl = under?.closest<HTMLElement>('[data-fx-step]');
    const to = Number(stepEl?.dataset.fxStep ?? 0);
    if (to > 0) change((list) => (list.some((f) => (f.step ?? 1) === to && idOf(f) !== d.id) ? list : moveToStep(list, d.id, to)));
  };
  const onGripUp = () => { drag.current = null; setDragging(null); };
  const onGripKey = (e: ReactKeyboardEvent, key: string) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    change((list) => nudgeField(list, key, e.key === 'ArrowUp' ? -1 : 1, form.steps));
  };

  const onSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const saved = await saveForm(form.id, {
        fields, texts: changedFrom(texts, form.defaults.texts),
        ...(form.removable ? { name: name.trim() } : {}),
        ...(form.skipAllowed ? { skip } : {}),
        ...(form.stepsEditable ? { steps: stepCount } : {}),
      });
      apply(saved);
      setMessage({ tone: 'ok', text: 'Salvo. Já vale no site.' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não consegui salvar.' });
    } finally {
      setSaving(false);
    }
  };

  const onReset = async () => {
    setConfirm(null);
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

  const onDelete = async () => {
    setConfirm(null);
    setSaving(true);
    try {
      await deleteForm(form.id);
      dirtyRef.current = false;
      navigate('/formularios');
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não consegui excluir.' });
      setSaving(false);
    }
  };

  const steps = stepped ? Array.from({ length: Math.max(form.steps, 1) }, (_, i) => i + 1) : [0];
  const dropStep = (k: number) => {
    const r = removeStep(fields, texts, form.defaults.texts, k, form.steps);
    setMessage(null);
    setFields(r.fields);
    setTexts(r.texts);
    setStepCount(form.steps - 1);
  };
  const openField = fields.find((f) => idOf(f) === open);
  const title = form.removable ? name || form.name : formTitle(form);
  const place = GROUPS.find((g) => g.id === form.group)?.title ?? '';
  const discard = () => { setFields(loaded.fields); setTexts(loaded.texts); setName(loaded.name); setSkip(loaded.skip); setStepCount(loaded.steps); setMessage(null); };
  const tabs: { id: Panel; label: string }[] = [
    { id: 'field', label: 'Pergunta' },
    ...(form.textDefs.length > 0 ? [{ id: 'texts' as Panel, label: 'Textos' }] : []),
    { id: 'form', label: 'Configurações' },
  ];

  const leave = () => (dirty ? setLeaveTarget('/formularios') : navigate('/formularios'));

  return (
    <Page>
      <div className="fxb">
        <header className="fxb-top">
          <button type="button" className="mobile-menu-btn" onClick={openMenu} aria-label="Abrir menu"><Menu size={22} /></button>
          <button type="button" className="icon-btn" aria-label="Voltar para Formulários" title="Voltar para Formulários" onClick={leave}><ArrowLeft size={16} /></button>
          <div className="fxb-name">
            {form.removable
              ? <input className="fxb-name-input" maxLength={80} value={name} aria-label="Nome do formulário" title="Nome do formulário (só aparece aqui no admin)" onChange={(e) => { setMessage(null); setName(e.target.value); }} />
              : <h1>{title}</h1>}
            <span className="fxb-sub">{place}{form.steps > 1 ? ` · ${form.steps} etapas` : ''}{formsAreDemo() ? ' · exemplo, sem API' : ''}</span>
          </div>
          <span className={`fxb-status ${message?.tone === 'error' ? 'text-danger' : message ? 'text-success' : ''}`} role="status" data-dirty={dirty && !message}>
            {message ? message.text : dirty ? 'Mudanças não salvas' : 'Tudo salvo'}
          </span>
          {!form.removable && form.pages.slice(0, 1).map((p) => (
            <a key={p} className="btn btn-sm" href={`${SITE_URL}${p}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Ver no site</a>
          ))}
          <button type="button" className="btn btn-sm" disabled={!dirty || saving} onClick={discard}>Descartar</button>
          <button type="button" className="btn btn-sm btn-solid" disabled={!dirty || saving} onClick={() => void onSave()}>{saving ? 'Salvando…' : 'Salvar'}</button>
        </header>

        <div className="fxb-body">
          <nav className="fxb-outline" ref={listRef} aria-label="Perguntas do formulário">
            {steps.map((step) => {
              const inStep = fields.filter((f) => (step ? (f.step ?? 1) === step : true));
              return (
                <div key={step} className="fxo-step" data-fx-step={step || undefined}>
                  <div className="fxo-step-title">
                    {step > 0 ? (
                      <>
                        <span className="fxo-step-n">{step}</span>
                        <input
                          className="fxo-step-input"
                          maxLength={100}
                          aria-label={`Título da etapa ${step}`}
                          title="Título da etapa (clique para mudar)"
                          value={String(texts[`step${step}Title`] ?? '')}
                          placeholder={String(form.defaults.texts[`step${step}Title`] || `Etapa ${step}`)}
                          onChange={(e) => { setMessage(null); setTexts((t) => ({ ...t, [`step${step}Title`]: e.target.value })); }}
                        />
                        {form.stepsEditable && form.steps > 1 && (
                          <button type="button" className="fxo-step-del" aria-label={`Tirar a etapa ${step}`} title={inStep.length ? `Tirar a etapa (as perguntas vão para a etapa ${Math.max(1, step - 1) === step ? 2 : Math.max(1, step - 1)})` : 'Tirar a etapa'} onClick={() => dropStep(step)}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </>
                    ) : <span className="fxo-step-name">Perguntas</span>}
                  </div>
                  {inStep.length === 0 && <p className="fxo-empty">Etapa vazia. Arraste uma pergunta para cá{form.allowCustom ? ' ou crie uma' : ''}; vazia, ela não salva.</p>}
                  <ol className="fxo-list">
                    {inStep.map((f) => {
                      const key = idOf(f);
                      const selected = open === key && panel === 'field';
                      return (
                        <li key={key} data-fx-id={key} className={`fxo-item ${f.hidden ? 'is-hidden' : ''} ${selected ? 'is-selected' : ''} ${dragging === key ? 'is-dragging' : ''}`}>
                          <button
                            type="button"
                            className="fx-grip"
                            aria-label={`Mover ${fieldName(f)}: arraste, ou use as setas para cima e para baixo`}
                            title="Arraste para mudar a ordem (no teclado: setas para cima e para baixo)"
                            onPointerDown={(e) => onGripDown(e, key)}
                            onPointerMove={onGripMove}
                            onPointerUp={onGripUp}
                            onPointerCancel={onGripUp}
                            onKeyDown={(e) => onGripKey(e, key)}
                          >
                            <GripVertical size={14} />
                          </button>
                          <button type="button" className="fxo-main" aria-current={selected || undefined} onClick={() => select(key)}>
                            <TypeIcon type={f.type} />
                            <span className={`fxo-label ${f.label || f.short ? '' : 'text-muted'}`}>{f.label || f.short || 'Pergunta nova'}</span>
                            {f.hidden
                              ? <span className="fxo-mark" title="Escondida no site"><EyeOff size={13} /></span>
                              : f.required && <span className="fxo-mark fxo-req" title="Obrigatória">*</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  {form.allowCustom && (
                    <button type="button" className="fxo-add" onClick={() => add(step || undefined)}><Plus size={13} /> Adicionar pergunta</button>
                  )}
                </div>
              );
            })}
            {form.stepsEditable && form.steps < MAX_STEPS && (
              <button type="button" className="fxo-add-step" onClick={() => { setMessage(null); setStepCount(form.steps + 1); }}><Plus size={14} /> Adicionar etapa</button>
            )}
            {!form.allowCustom && <p className="fxo-note">Este formulário não aceita perguntas novas, porque não guarda outras respostas.</p>}
          </nav>

          <div className="fxb-canvas">
            <FormPreview
              form={form}
              fields={fields}
              texts={texts}
              selected={panel === 'field' ? open : null}
              onSelect={select}
              onTexts={form.textDefs.length > 0 ? () => setPanel('texts') : undefined}
              focusStep={openField?.step}
            />
          </div>

          <aside className="fxb-panel" aria-label="Propriedades">
            <div className="fxb-tabs" role="tablist">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={panel === t.id} onClick={() => setPanel(t.id)}>{t.label}</button>
              ))}
            </div>
            <div className="fxb-panel-body">
              {panel === 'field' && (openField
                ? <FieldForm key={idOf(openField)} form={form} field={openField} onChange={(patch) => update(idOf(openField), patch)} onRemove={() => { remove(idOf(openField)); setOpen(null); }} />
                : <p className="fxb-hint">Clique numa pergunta, na lista ou no formulário, para editar.</p>)}

              {panel === 'texts' && (
                <>
                  <p className="fxb-hint">Em branco, vale o texto original (o que aparece em cinza no campo).</p>
                  <TextDefsEditor defs={form.textDefs} values={texts} defaults={form.defaults.texts} onChange={(k, v) => { setMessage(null); setTexts((t) => ({ ...t, [k]: v })); }} />
                </>
              )}

              {panel === 'form' && (
                <>
                  {form.skipAllowed && (
                    <section className="fxb-block" aria-labelledby="fx-s">
                      <h3 id="fx-s">Quem já deixou os dados</h3>
                      <div className="fx-rules" role="radiogroup" aria-labelledby="fx-s">
                        {SKIP_RULES.map((r) => (
                          <label key={r.id || 'off'} className="fx-rule" data-on={skip === r.id}>
                            <input type="radio" name="fx-skip" checked={skip === r.id} onChange={() => { setMessage(null); setSkip(r.id); }} />
                            <span>
                              <strong>{r.label}</strong>
                              <small>{r.hint}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                    </section>
                  )}
                  <section className="fxb-block">
                    <h3>Onde aparece</h3>
                    <p>{form.where}</p>
                    {form.skipAllowed && (
                      <p>
                        <strong>Materiais que usam:</strong>{' '}
                        {usedBy.length === 0
                          ? (form.id === 'material' ? 'nenhum agora.' : 'nenhum ainda. Abra um material em Materiais e escolha este formulário.')
                          : usedBy.map((m, i) => <span key={m.id}>{i > 0 && ', '}<a href={`#/materiais/${m.id}`}>{m.title}</a></span>)}
                      </p>
                    )}
                    {form.editedElsewhere && <p>{form.editedElsewhere.label}</p>}
                  </section>
                  <section className="fxb-block">
                    <h3>Para onde vão as respostas</h3>
                    <p>{form.destination}</p>
                  </section>
                  <section className="fxb-block">
                    {form.updatedAt && <p className="text-muted">Editado {formatDateTime(form.updatedAt)}{form.updatedBy ? ` por ${form.updatedBy}` : ''}.</p>}
                    {form.removable
                      ? <button type="button" className="btn btn-sm text-danger" disabled={saving} onClick={() => setConfirm('delete')}><Trash2 size={13} /> Excluir formulário</button>
                      : form.customized && <button type="button" className="btn btn-sm" disabled={saving} onClick={() => setConfirm('reset')}><RotateCcw size={13} /> Voltar ao original</button>}
                  </section>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>

      {leaveTarget && (
        <PopupDialog
          title="Sair sem salvar?"
          description="As mudanças deste formulário ainda não foram salvas."
          tone="warning"
          onClose={() => setLeaveTarget(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setLeaveTarget(null)}>Continuar editando</button>
              <button type="button" className="btn btn-solid" onClick={() => { dirtyRef.current = false; const to = leaveTarget; setLeaveTarget(null); leaveTo(to); }}>Sair sem salvar</button>
            </>
          }
        />
      )}
      {confirm === 'reset' && (
        <PopupDialog
          title="Voltar este formulário ao original?"
          description="As perguntas que você criou somem, e os textos, a ordem e as etapas voltam a ser como eram. As respostas que já chegaram continuam guardadas."
          tone="warning"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setConfirm(null)}>Cancelar</button>
              <button type="button" className="btn btn-solid" onClick={() => void onReset()}>Voltar ao original</button>
            </>
          }
        />
      )}
      {confirm === 'delete' && (
        <PopupDialog
          title={`Excluir o formulário "${form.name}"?`}
          description={usedBy.length > 0
            ? `${usedBy.length === 1 ? 'O material que usa' : `Os ${usedBy.length} materiais que usam`} este formulário (${usedBy.map((m) => m.title).join(', ')}) ${usedBy.length === 1 ? 'passa' : 'passam'} a pedir o formulário padrão dos materiais. As respostas que já chegaram continuam guardadas.`
            : 'Nenhum material usa este formulário. As respostas que já chegaram continuam guardadas.'}
          tone="danger"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setConfirm(null)}>Cancelar</button>
              <button type="button" className="btn btn-solid" onClick={() => void onDelete()}>Excluir</button>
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
  const def = form.defaults.fields.find((d) => d.key === f.key);
  const setType = (type: FieldType) =>
    onChange(withOptions(type) ? { type, options: f.options?.length ? f.options : ['Opção 1', 'Opção 2'] } : { type, options: undefined });

  return (
    <div className="fx-field-form">
      <Field label="Pergunta" hint={f.core ? 'Em branco, volta ao texto original.' : f.type === 'checkboxes' || f.type === 'radio' ? 'Pode ficar em branco se o título da etapa já faz a pergunta.' : undefined}>
        <input className="input" maxLength={200} value={f.label} placeholder={def?.label || 'Escreva a pergunta'} autoFocus={!f.label && !!f.custom} onChange={(e) => onChange({ label: e.target.value })} />
      </Field>

      <div className="fx-types-box">
        <span className="field-label">Como a pessoa responde</span>
        {f.core ? (
          <div className="fx-type-fixed">
            <TypeIcon type={f.type} />
            <span>{form.fieldTypes.find((t) => t.id === f.type)?.label ?? f.type}</span>
            <span className="fx-type-lock" title="O formulário precisa desta pergunta para funcionar: ela não muda de tipo, não some e não fica opcional"><Lock size={12} /> Pergunta fixa</span>
          </div>
        ) : (
          <div className="fx-types" role="radiogroup" aria-label="Como a pessoa responde">
            {form.fieldTypes.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={f.type === t.id} className="fx-type-btn" onClick={() => setType(t.id)}>
                <TypeIcon type={t.id} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {options && <OptionsEditor options={f.options ?? []} onChange={(next) => onChange({ options: next })} />}

      {(!options || f.type === 'select') && (
        <Field label={f.type === 'select' ? 'Texto padrão' : 'Placeholder'}>
          <input className="input" maxLength={160} value={f.placeholder ?? ''} placeholder={def?.placeholder} onChange={(e) => onChange({ placeholder: e.target.value })} />
        </Field>
      )}

      <div className="fx-toggles">
        <label className="fx-switch">
          <span>Obrigatória{f.core && <small> · fixa</small>}</span>
          <Switch checked={f.required} onChange={(v) => !f.core && onChange({ required: v })} label="Obrigatória" />
        </label>
        <label className="fx-switch">
          <span>Mostrar no site{f.core && <small> · fixa</small>}</span>
          <Switch checked={!f.hidden} onChange={(v) => !f.core && onChange({ hidden: !v })} label="Mostrar no site" />
        </label>
      </div>

      {(f.required || f.type === 'email' || f.type === 'tel') && (
        <Field label="Mensagem de erro">
          <input className="input" maxLength={160} value={f.error ?? ''} placeholder={def?.error || 'Responda esta pergunta.'} onChange={(e) => onChange({ error: e.target.value })} />
        </Field>
      )}
      {form.steps > 1 && (
        <Field label="Etapa">
          <select className="input" value={f.step ?? 1} onChange={(e) => onChange({ step: Number(e.target.value) })}>
            {Array.from({ length: form.steps }, (_, i) => i + 1).map((s) => <option key={s} value={s}>Etapa {s}</option>)}
          </select>
        </Field>
      )}
      {form.allowCustom && !f.core && (
        <Field label={form.group === 'blog' ? 'Nome da resposta na lista de inscritos' : 'Nome da resposta no lead'} hint='Ex.: "Empresa". Em branco, usa o texto da pergunta.'>
          <input className="input" maxLength={60} value={f.short ?? ''} onChange={(e) => onChange({ short: e.target.value })} />
        </Field>
      )}
      {f.custom && (
        <button type="button" className="btn btn-sm text-danger fx-remove" onClick={onRemove}><Trash2 size={13} /> Apagar pergunta</button>
      )}
    </div>
  );
}

/** Opções de uma pergunta de escolha, uma por linha da lista: editar, subir, descer, duplicar e tirar. */
function OptionsEditor({ options, onChange }: { options: string[]; onChange: (next: string[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const focus = (i: number) => requestAnimationFrame(() => box.current?.querySelectorAll<HTMLInputElement>('input')[i]?.focus());
  const set = (i: number, v: string) => onChange(options.map((o, j) => (j === i ? v : o)));
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= options.length) return;
    const next = [...options];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const addAt = (i: number, v = '') => { onChange([...options.slice(0, i), v, ...options.slice(i)]); focus(i); };

  return (
    <div className="fx-options" ref={box}>
      <span className="field-label">Opções</span>
      {options.map((o, i) => (
        <div key={i} className="fx-option">
          <input
            className="input"
            maxLength={120}
            value={o}
            aria-label={`Opção ${i + 1}`}
            placeholder={`Opção ${i + 1}`}
            onChange={(e) => set(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAt(i + 1); } }}
          />
          <button type="button" className="icon-btn" title="Subir" aria-label={`Subir a opção ${i + 1}`} disabled={i === 0} onClick={() => swap(i, i - 1)}><ArrowUp size={13} /></button>
          <button type="button" className="icon-btn" title="Descer" aria-label={`Descer a opção ${i + 1}`} disabled={i === options.length - 1} onClick={() => swap(i, i + 1)}><ArrowDown size={13} /></button>
          <button type="button" className="icon-btn" title="Duplicar" aria-label={`Duplicar a opção ${i + 1}`} onClick={() => addAt(i + 1, o)}><Copy size={13} /></button>
          <button type="button" className="icon-btn" title="Tirar" aria-label={`Tirar a opção ${i + 1}`} disabled={options.length <= 1} onClick={() => onChange(options.filter((_, j) => j !== i))}><X size={13} /></button>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => addAt(options.length)}><Plus size={13} /> Adicionar opção</button>
      <span className="field-hint">Enter cria outra opção.</span>
    </div>
  );
}

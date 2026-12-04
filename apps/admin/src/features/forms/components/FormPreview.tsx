import { useState } from 'react';
import { ArrowLeft, ArrowRight, Monitor, Smartphone } from 'lucide-react';
import type { TextValues } from '../../../shared/lib/textDefs';
import { idOf, visibleIn, type FormField, type SiteFormView } from '../lib/forms';

/* Prévia do formulário, no centro do editor: o que a pessoa vê no site (perguntas à mostra, na ordem, com os textos,
 * os exemplos e os botões), mudando enquanto você edita. Cada formulário tem o desenho da página onde aparece, com as
 * mesmas medidas, cores e fontes do CSS do site (forms.css, bloco .fxs-*):
 *   diag = /diagnostico (apps/site/src/app/diagnostico/diagnostico.module.css)
 *   lead = formulário de material (apps/site/src/app/materiais/materiais.module.css, .lead*)
 *   code = tela do código do material (mesmo arquivo, .code*)
 *   news = inscrição do blog (apps/site/src/app/blog/newsletter.module.css)
 * Mudou o desenho no site, muda aqui. Clicar numa pergunta da prévia abre a pergunta no painel. */

type Props = {
  form: SiteFormView;
  fields: FormField[];
  texts: TextValues;
  selected: string | null;
  onSelect: (id: string) => void;
  /** etapa que a lista está editando (a prévia acompanha) */
  focusStep?: number;
  /** clicar no título ou no texto do formulário abre os Textos */
  onTexts?: () => void;
};

type Skin = 'diag' | 'lead' | 'code' | 'news';
const skinOf = (form: SiteFormView): Skin =>
  form.id === 'diagnostico' ? 'diag' : form.id === 'material-codigo' ? 'code' : form.group === 'blog' ? 'news' : 'lead';

const SUCCESS = 'sucesso';

export default function FormPreview({ form, fields, texts, selected, onSelect, focusStep, onTexts }: Props) {
  const t = (k: string) => String(texts[k] || form.defaults.texts[k] || '');
  const has = (k: string) => form.textDefs.some((d) => d.key === k);
  const skin = skinOf(form);
  const stepped = form.steps > 1 || !!form.stepsEditable;
  const [tab, setTab] = useState<number | typeof SUCCESS>(stepped ? 1 : 0);
  const [narrow, setNarrow] = useState(false);
  const [errors, setErrors] = useState(false);

  // A lista abriu uma pergunta de outra etapa: a prévia vai para a etapa dela.
  const [followed, setFollowed] = useState(focusStep);
  if (focusStep !== followed) {
    setFollowed(focusStep);
    if (stepped && focusStep) setTab(focusStep);
  }

  const step = tab === SUCCESS ? 0 : Math.min(tab, Math.max(form.steps, 1));
  const shown = visibleIn(fields, stepped ? step : 0);
  const [noteBefore, noteAfter = ''] = t('note').split('{privacidade}');
  const submit = has('submit') ? t('submit') : skin === 'code' ? 'Acessar material' : skin === 'news' ? 'Quero receber' : 'Enviar';
  const head = { 'data-click': !!onTexts, title: onTexts ? 'Editar os textos' : undefined, onClick: onTexts };

  const fieldList = (
    <div className="fxs-fields">
      {shown.length === 0 && <p className="fxs-empty">Nenhuma pergunta à mostra{stepped ? ' nesta etapa' : ''}.</p>}
      {shown.map((f) => (
        <PreviewField key={idOf(f)} skin={skin} field={f} selected={selected === idOf(f)} showError={errors} onSelect={() => onSelect(idOf(f))} />
      ))}
    </div>
  );
  const note = has('note') && t('note') ? (
    <p className="fxs-note">
      {noteBefore}
      {t('note').includes('{privacidade}') && <u>{t('privacyLabel')}</u>}
      {noteAfter}
    </p>
  ) : null;

  return (
    <div className="fxp">
      <div className="fxp-bar">
        {stepped ? (
          <div className="fxp-tabs" role="tablist" aria-label="Etapa da prévia">
            {Array.from({ length: form.steps }, (_, i) => i + 1).map((s) => (
              <button key={s} type="button" role="tab" aria-selected={step === s} onClick={() => setTab(s)}>Etapa {s}</button>
            ))}
            {has('successTitle') && <button type="button" role="tab" aria-selected={tab === SUCCESS} onClick={() => setTab(SUCCESS)}>Depois do envio</button>}
          </div>
        ) : <span className="fxp-bar-title">Como fica no site</span>}
        <div className="fxp-bar-tools">
          <label className="fxp-check">
            <input type="checkbox" checked={errors} onChange={(e) => setErrors(e.target.checked)} /> Avisos de erro
          </label>
          <div className="fxp-seg" role="group" aria-label="Largura da prévia">
            <button type="button" aria-pressed={!narrow} title="Computador" aria-label="Computador" onClick={() => setNarrow(false)}><Monitor size={14} /></button>
            <button type="button" aria-pressed={narrow} title="Celular" aria-label="Celular" onClick={() => setNarrow(true)}><Smartphone size={14} /></button>
          </div>
        </div>
      </div>

      <div className="fxp-stage" data-narrow={narrow}>
        <div className={`fxp-card fxs fxs-${skin}`}>
          {skin === 'diag' && (
            <>
              <div className="fxs-diag-top">
                <span className="fxs-kicker">{tab === SUCCESS ? 'Enviado' : `Etapa ${step} de ${form.steps}`}</span>
                <span className="fxs-exit"><ArrowLeft size={15} /> Voltar ao site</span>
              </div>
              <div className="fxs-progress" style={{ gridTemplateColumns: `repeat(${form.steps}, 1fr)` }}>
                {Array.from({ length: form.steps }, (_, i) => <i key={i} data-on={tab === SUCCESS || i < step} />)}
              </div>
              <div className="fxs-diag-body">
                {tab === SUCCESS ? (
                  <div className="fxs-head" {...head}>
                    <h3 className="fxs-success-title">{t('successTitle')}</h3>
                    <p className="fxs-success-text">{bold(t('successText'))}</p>
                    <div className="fxs-success-actions">
                      {t('successHome') && <span className="fxs-btn">{t('successHome')}</span>}
                      {t('successWhatsapp') && <span className="fxs-link">{t('successWhatsapp')}</span>}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="fxs-head" {...head}>
                      <span className="fxs-kicker">Passo {step} de {form.steps}</span>
                      <h3 className="fxs-title">{t(`step${step}Title`)}</h3>
                      {t(`step${step}Text`) && <p className="fxs-text">{t(`step${step}Text`)}</p>}
                    </div>
                    {fieldList}
                    <div className="fxs-actions" data-end={step === 1}>
                      {step > 1 && <span className="fxs-prev"><ArrowLeft size={16} /> {t('back')}</span>}
                      <span className="fxs-btn">{step < form.steps ? t('next') : submit} <ArrowRight size={18} /></span>
                    </div>
                  </>
                )}
              </div>
              {has('title') && (
                <div className="fxs-diag-pane" {...head}>
                  {t('eyebrow') && <span className="fxs-kicker">{t('eyebrow')}</span>}
                  <h4>{t('title')}</h4>
                  {t('lead') && <p>{t('lead')}</p>}
                  <small>Painel com a foto, ao lado do formulário (no celular, abaixo dele).</small>
                </div>
              )}
            </>
          )}

          {skin !== 'diag' && (
            <>
              <div className="fxs-head" {...head}>
                {has('eyebrow') && t('eyebrow') && <p className="fxs-kicker">{t('eyebrow')}</p>}
                {has('title') ? <h3 className="fxs-title">{t('title')}</h3> : <h3 className="fxs-title fxs-elsewhere">{skin === 'code' ? 'Digite o código do seu material' : 'Receba os próximos conteúdos'}</h3>}
                {has('text') && t('text') && <p className="fxs-text">{t('text')}</p>}
              </div>
              <div className="fxs-form">
                {fieldList}
                <span className="fxs-btn">{submit}</span>
                {note}
              </div>
            </>
          )}
        </div>
      </div>
      {!has('title') && form.editedElsewhere && tab !== SUCCESS && (
        <p className="fxp-foot">O título desta tela (mais claro na prévia) muda em outra página: {form.editedElsewhere.label}</p>
      )}
    </div>
  );
}

/** **negrito** como no site. */
function bold(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

function PreviewField({ skin, field: f, selected, showError, onSelect }: { skin: Skin; field: FormField; selected: boolean; showError: boolean; onSelect: () => void }) {
  const choice = f.type === 'checkboxes' || f.type === 'radio';
  const error = showError && (f.required || f.type === 'email' || f.type === 'tel');
  let control: React.ReactNode;
  if (choice && skin === 'diag') {
    // /diagnostico: lista de linhas com caixinha, como os "objetivos"
    control = (
      <div className="fxs-rows" data-error={error}>
        {(f.options ?? []).map((o, i) => <span key={`${o}-${i}`} className="fxs-row"><i data-round={f.type === 'radio'} />{o}</span>)}
      </div>
    );
  } else if (choice) {
    control = (
      <div className="fxs-options">
        {(f.options ?? []).map((o, i) => <span key={`${o}-${i}`} className="fxs-option">{o}</span>)}
      </div>
    );
  } else {
    control = (
      <div className={`fxs-input ${f.type === 'textarea' ? 'fxs-input-area' : ''} ${f.type === 'select' ? 'fxs-input-select' : ''}`} data-error={error}>
        {f.placeholder || (f.type === 'select' ? 'Escolha' : '')}
      </div>
    );
  }
  // O código do material não mostra o texto da pergunta (fica só para leitor de tela).
  const label = skin === 'code' ? '' : f.label;
  return (
    <button type="button" className="fxs-field" data-selected={selected} onClick={onSelect} title="Editar esta pergunta">
      {(label || (!f.required && skin !== 'code')) && (
        <span className="fxs-label">
          {label}
          {skin === 'diag' && f.required && <b> *</b>}
          {!f.required && <em> (opcional)</em>}
        </span>
      )}
      {control}
      {error && <span className="fxs-error">{f.error || 'Responda esta pergunta.'}</span>}
    </button>
  );
}

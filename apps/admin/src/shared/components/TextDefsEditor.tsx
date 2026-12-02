import { Field, Switch } from './ui';
import { groupDefs, type TextDef, type TextValues } from '../lib/textDefs';
import './textDefs.css';

/* Editor dos textos que a API descreve (shared/lib/textDefs.ts): um bloco por grupo, um campo por texto. Campo apagado
 * volta ao padrão (o padrão aparece como exemplo dentro do campo). Usado em Blog > Textos e blocos e em Formulários. */
export function TextDefsEditor({ defs, values, defaults, disabled, onChange }: {
  defs: TextDef[];
  values: TextValues;
  defaults: TextValues;
  disabled?: boolean;
  onChange: (key: string, value: string | number | boolean) => void;
}) {
  return (
    <div className="tdx">
      {groupDefs(defs).map(({ group, defs: items }) => (
        <fieldset key={group} className="tdx-group" disabled={disabled}>
          {group && <legend className="tdx-legend">{group}</legend>}
          <div className="tdx-grid">
            {items.map((d) => {
              const v = values[d.key] ?? d.default;
              if (d.kind === 'bool') {
                return (
                  <div key={d.key} className="tdx-switch">
                    <Switch checked={v === true} onChange={(on) => onChange(d.key, on)} label={d.label} />
                    <span>
                      {d.label}
                      {d.hint && <small className="text-muted">{d.hint}</small>}
                    </span>
                  </div>
                );
              }
              const text = String(v ?? '');
              const hint = [d.hint, d.kind !== 'int' && d.max ? `${text.length}/${d.max}` : ''].filter(Boolean).join(' · ');
              return (
                <div key={d.key} className={d.kind === 'long' ? 'tdx-wide' : undefined}>
                  <Field label={d.label} hint={hint || undefined}>
                    {d.kind === 'long' ? (
                      <textarea className="input" rows={2} maxLength={d.max} value={text} placeholder={String(defaults[d.key] ?? '')} onChange={(e) => onChange(d.key, e.target.value)} />
                    ) : d.kind === 'int' ? (
                      <input type="number" className="input" min={d.min} max={d.max} value={text} onChange={(e) => onChange(d.key, Math.max(d.min ?? 0, Math.min(d.max ?? 99, Number(e.target.value) || (d.min ?? 0))))} />
                    ) : (
                      <input type="text" className="input" maxLength={d.max} value={text} placeholder={String(defaults[d.key] ?? '')} onChange={(e) => onChange(d.key, e.target.value)} />
                    )}
                  </Field>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** Barra fixa de salvar no pé da tela (mesmo desenho da de Newsletter > CTAs do site). */
export function SaveBar({ dirty, saving, message, onDiscard, onSave, extra }: {
  dirty: boolean;
  saving: boolean;
  message: { tone: 'ok' | 'error'; text: string } | null;
  onDiscard: () => void;
  onSave: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className={`tdx-bar ${dirty ? 'is-dirty' : ''}`}>
      {message ? (
        <span className={message.tone === 'error' ? 'text-danger' : 'text-success'} role="status">{message.text}</span>
      ) : (
        <span className="text-muted">{dirty ? 'Há mudanças não salvas.' : 'Tudo salvo.'}</span>
      )}
      <div className="tdx-bar-actions">
        {extra}
        <button type="button" className="btn" disabled={!dirty || saving} onClick={onDiscard}>Descartar</button>
        <button type="button" className="btn btn-solid" disabled={!dirty || saving} onClick={onSave}>{saving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </div>
  );
}

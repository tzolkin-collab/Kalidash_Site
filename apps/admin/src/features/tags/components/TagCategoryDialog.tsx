import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { pushErro, pushNotificacao } from '../../../shared/lib/notify';
import { Field, PopupDialog } from '../../../shared/components/ui';
import ColorPicker from '../../../shared/components/ColorPicker';
import { DEFAULT_COLOR_SWATCHES, SOFT_BG_SWATCHES, SOFT_BORDER_SWATCHES } from '../../../shared/lib/color';
import type { CustomTagCategory, TagFontSize, TagRadius } from '../lib/tagCatalog';
import { TAG_ICON_ENTRIES, TAG_STYLE_PRESETS } from '../lib/tagIcons';
import { createTagCategory, deleteTagCategory, updateTagCategory } from '../lib/tagSync';
import TagChip from './TagChip';

type Props = {
  category?: CustomTagCategory | null;
  onClose: () => void;
  onSaved?: (cat: CustomTagCategory) => void;
  onDeleted?: (id: string) => void;
};

const RADIUS_OPTS: { id: TagRadius; label: string }[] = [
  { id: 'sm', label: 'Reto' },
  { id: 'md', label: 'Suave' },
  { id: 'lg', label: 'Curvo' },
  { id: 'pill', label: 'Pílula' },
];

const FONT_OPTS: { id: TagFontSize; label: string }[] = [
  { id: 'xs', label: '11px' },
  { id: 'sm', label: '12px' },
  { id: 'md', label: '13px' },
];

export default function TagCategoryDialog({ category, onClose, onSaved, onDeleted }: Props) {
  const api = useCrmMode() === 'api';
  const editing = Boolean(category);

  const [label, setLabel] = useState(category?.label ?? '');
  const [color, setColor] = useState(category?.color ?? '#635bff');
  const [bgColor, setBgColor] = useState(category?.bgColor ?? '#efedff');
  const [borderColor, setBorderColor] = useState(category?.borderColor ?? '#c9c5ff');
  const [icon, setIcon] = useState(category?.icon ?? 'UserRound');
  const [radius, setRadius] = useState<TagRadius>(category?.radius ?? 'pill');
  const [fontSize, setFontSize] = useState<TagFontSize>(category?.fontSize ?? 'sm');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const previewStyle: Partial<CustomTagCategory> = {
    label: label.trim() || 'Categoria',
    color,
    bgColor,
    borderColor,
    icon,
    radius,
    fontSize,
  };

  const applyPreset = (p: (typeof TAG_STYLE_PRESETS)[number]) => {
    setColor(p.color);
    setBgColor(p.bgColor);
    setBorderColor(p.borderColor);
  };

  const save = async () => {
    if (!label.trim() || busy) return;
    setBusy(true);
    setError('');
    const payload = { label, color, bgColor, borderColor, icon, radius, fontSize };
    const res = category
      ? await updateTagCategory(category.id, payload, api)
      : await createTagCategory(payload, api);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    pushNotificacao(
      category ? 'Categoria atualizada' : 'Categoria criada',
      `"${res.category.label}" salva com estilo personalizado.`,
    );
    onSaved?.(res.category);
    onClose();
  };

  const remove = async () => {
    if (!category || busy) return;
    setBusy(true);
    const err = await deleteTagCategory(category.id, api);
    setBusy(false);
    if (err) {
      pushErro('Não foi possível excluir a categoria', err);
      return;
    }
    pushNotificacao('Categoria removida', `"${category.label}" foi removida e suas tags voltaram para Geral.`);
    onDeleted?.(category.id);
    onClose();
  };

  return (
    <PopupDialog
      eyebrow="CATEGORIA DE TAG"
      tone="accent"
      title={editing ? `Editar "${category?.label}"` : 'Nova categoria de tag'}
      description="Personalize ícone, fundo, borda, arredondamento e tamanho do texto como nos selos do Notion."
      onClose={onClose}
      footer={
        <>
          {editing && (
            <button type="button" className="btn btn-danger" style={{ marginRight: 'auto' }} disabled={busy} onClick={() => void remove()}>
              <Trash2 size={14} /> Excluir
            </button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-solid" disabled={!label.trim() || busy} onClick={() => void save()}>
            {editing ? 'Salvar estilo' : 'Criar categoria'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="tcat-preview-stage" aria-label="Pré-visualização ao vivo">
          <span className="text-xs text-muted">Prévia:</span>
          <TagChip name={label.trim() || 'Cliente VIP'} category={category?.id ?? 'CUSTOM'} styleOverride={previewStyle} />
          <TagChip name="Prioridade alta" category={category?.id ?? 'CUSTOM'} styleOverride={previewStyle} />
        </div>

        <Field label="Nome da categoria">
          <input
            autoFocus
            className="input"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && label.trim()) { e.preventDefault(); void save(); } }}
            placeholder="Ex.: Segmento, Plano, Região…"
          />
        </Field>

        <Field label="Ícone">
          <div className="tcat-icon-grid" role="radiogroup" aria-label="Ícone da categoria">
            <button
              type="button"
              role="radio"
              aria-checked={icon === 'none'}
              className={`tcat-icon-btn ${icon === 'none' ? 'is-active' : ''}`}
              onClick={() => setIcon('none')}
              title="Sem ícone"
            >
              <span>—</span>
            </button>
            {TAG_ICON_ENTRIES.map(({ id, label: iconLabel, Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={icon === id}
                className={`tcat-icon-btn ${icon === id ? 'is-active' : ''}`}
                onClick={() => setIcon(id)}
                title={iconLabel}
                aria-label={iconLabel}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
        </Field>

        <Field label="Paleta rápida">
          <div className="tcat-presets" role="group" aria-label="Paletas prontas">
            {TAG_STYLE_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="tcat-preset-btn"
                onClick={() => applyPreset(p)}
                title={p.name}
                style={{
                  color: p.color,
                  background: p.bgColor === 'transparent' ? 'var(--bg-surface)' : p.bgColor,
                  borderColor: p.borderColor,
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </Field>

        <div className="tcat-color-grid">
          <Field label="Fundo">
            <ColorPicker
              value={bgColor}
              onChange={setBgColor}
              swatches={SOFT_BG_SWATCHES}
              allowTransparent
              transparentLabel="Sem fundo"
              fallbackColor="#efedff"
              ariaLabel="Cor de fundo"
            />
          </Field>

          <Field label="Texto e ícone">
            <ColorPicker
              value={color}
              onChange={setColor}
              swatches={DEFAULT_COLOR_SWATCHES}
              ariaLabel="Cor do texto"
            />
          </Field>

          <Field label="Borda">
            <ColorPicker
              value={borderColor}
              onChange={setBorderColor}
              swatches={SOFT_BORDER_SWATCHES}
              allowTransparent
              transparentLabel="Sem borda"
              fallbackColor="#c9c5ff"
              ariaLabel="Cor da borda"
            />
          </Field>
        </div>

        <div className="form-grid">
          <Field label="Arredondamento">
            <div className="vs-seg" role="radiogroup" aria-label="Arredondamento da borda">
              {RADIUS_OPTS.map((opt) => (
                <button key={opt.id} type="button" role="radio" aria-checked={radius === opt.id} className={`vs-seg-btn ${radius === opt.id ? 'active' : ''}`} onClick={() => setRadius(opt.id)}>
                  {opt.label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Texto dentro">
            <div className="vs-seg" role="radiogroup" aria-label="Tamanho do texto">
              {FONT_OPTS.map((opt) => (
                <button key={opt.id} type="button" role="radio" aria-checked={fontSize === opt.id} className={`vs-seg-btn ${fontSize === opt.id ? 'active' : ''}`} onClick={() => setFontSize(opt.id)}>
                  {opt.label}
                </button>
              ))}
            </div>
          </Field>
        </div>

        {error && <p className="text-sm" role="alert" style={{ margin: 0, color: '#ef4444' }}>{error}</p>}
      </div>
    </PopupDialog>
  );
}

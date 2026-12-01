import { useState } from 'react';
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import type { Stage, StageKind } from '../../../shared/domain';
import { Field, PopupDialog } from '../../../shared/components/ui';
import ColorPicker from '../../../shared/components/ColorPicker';

export type StageDraft = {
  name: string;
  kind: StageKind;
  color: string;
  probability?: number;
  alertDays?: number;
};

type Props = {
  mode: 'create' | 'edit';
  stage?: Stage;
  index: number;
  total: number;
  recordCount: number;
  canDelete: boolean;
  deleteReason?: string;
  onClose: () => void;
  onSave: (draft: StageDraft) => void;
  onMove?: (delta: -1 | 1) => void;
  onDelete?: () => void;
};

const KIND_OPTIONS: { id: StageKind; label: string }[] = [
  { id: 'LEAD', label: 'Lead' },
  { id: 'OPEN', label: 'Aberta' },
  { id: 'WON', label: 'Ganha' },
  { id: 'LOST', label: 'Perdida' },
];

const STAGE_SWATCHES = [
  '#635bff', '#0ea5e9', '#14b8a6', '#10b981', '#84cc16',
  '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#64748b',
];

export default function StageConfigDialog({
  mode, stage, index, total, recordCount, canDelete, deleteReason, onClose, onSave, onMove, onDelete,
}: Props) {
  const [name, setName] = useState(stage?.name ?? (mode === 'create' ? '' : 'Etapa'));
  const [kind, setKind] = useState<StageKind>(stage?.kind ?? 'OPEN');
  const [color, setColor] = useState(stage?.color ?? '#635bff');
  const [probability, setProbability] = useState<number>(stage?.probability ?? 50);
  const [alertDays, setAlertDays] = useState<string>(stage?.alertDays !== undefined ? String(stage.alertDays) : '7');

  const cleanName = name.trim();
  const submit = () => {
    if (!cleanName) return;
    onSave({
      name: cleanName,
      kind,
      color,
      probability: kind === 'OPEN' ? Math.min(100, Math.max(0, probability)) : undefined,
      alertDays: kind === 'OPEN' && alertDays !== '' ? Math.max(1, Number(alertDays)) : undefined,
    });
    onClose();
  };

  return (
    <PopupDialog
      eyebrow="ETAPA DO FUNIL"
      tone="accent"
      title={mode === 'create' ? 'Nova etapa' : `Configurar "${stage?.name || 'Etapa'}"`}
      description={mode === 'create'
        ? 'Defina o ponto da linha do tempo onde o registro entra e as métricas desta fase.'
        : `${recordCount} ${recordCount === 1 ? 'registro atual' : 'registros atuais'} nesta etapa.`}
      onClose={onClose}
      footer={
        <>
          {mode === 'edit' && onDelete && (
            <button
              type="button"
              className="btn btn-danger"
              style={{ marginRight: 'auto' }}
              disabled={!canDelete}
              title={deleteReason ?? 'Excluir etapa'}
              onClick={() => { onDelete(); onClose(); }}
            >
              <Trash2 size={14} /> Excluir
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-solid" disabled={!cleanName} onClick={submit}>
            {mode === 'create' ? 'Criar etapa' : 'Salvar etapa'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Nome da etapa">
          <input
            autoFocus
            className="input"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && cleanName) { e.preventDefault(); submit(); } }}
            placeholder="Ex.: Diagnóstico, Proposta enviada, Fechamento…"
          />
        </Field>

        <Field label="Tipo da etapa" hint="Lead aparece no quadro de leads; Aberta/Ganha/Perdida formam o Kanban de Oportunidades.">
          <div className="vs-seg" role="radiogroup" aria-label="Tipo da etapa">
            {KIND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={kind === opt.id}
                className={`vs-seg-btn ${kind === opt.id ? 'active' : ''}`}
                onClick={() => setKind(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Cor do ponto e da coluna">
          <div className="stage-swatch-row">
            {STAGE_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`stage-swatch ${color.toLowerCase() === swatch.toLowerCase() ? 'is-active' : ''}`}
                style={{ background: swatch }}
                onClick={() => setColor(swatch)}
                aria-label={`Selecionar cor ${swatch}`}
              />
            ))}
            <ColorPicker
              value={color}
              onChange={setColor}
              swatches={STAGE_SWATCHES}
              ariaLabel="Cor personalizada"
              compact
            />
          </div>
        </Field>

        {kind === 'OPEN' && (
          <div className="form-grid">
            <Field label="Probabilidade (%)" hint="Chance de ganhar nesta etapa">
              <div className="prob-cell" style={{ width: '100%' }}>
                <div className="prob-input-wrap">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={100}
                    value={probability}
                    onChange={(e) => setProbability(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  />
                  <span className="prob-suffix">%</span>
                </div>
                <div className="prob-bar" aria-hidden="true">
                  <div className="prob-bar-fill" style={{ width: `${Math.min(100, Math.max(0, probability))}%`, background: color }} />
                </div>
              </div>
            </Field>
            <Field label="Alerta (dias)" hint="Dias parada para destacar">
              <input
                className="input"
                type="number"
                min={1}
                value={alertDays}
                onChange={(e) => setAlertDays(e.target.value)}
              />
            </Field>
          </div>
        )}

        {mode === 'edit' && onMove && (
          <div className="stage-pos-strip">
            <span className="text-xs text-muted">Posição na linha do tempo: <strong>{index + 1} de {total}</strong></span>
            <div className="row-actions">
              <button type="button" className="btn btn-sm" disabled={index <= 0} onClick={() => onMove(-1)}>
                <ArrowLeft size={13} /> Mover à esquerda
              </button>
              <button type="button" className="btn btn-sm" disabled={index >= total - 1} onClick={() => onMove(1)}>
                Mover à direita <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>
    </PopupDialog>
  );
}

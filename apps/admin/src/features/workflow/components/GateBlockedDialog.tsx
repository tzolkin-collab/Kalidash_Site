import { Lock } from 'lucide-react';
import { PopupDialog } from '../../../shared/components/ui';

type Props = {
  title: string;
  subtitle?: string;
  blockers: string[];
  onClose: () => void;
  onViewTasks?: () => void;
  viewTasksLabel?: string;
};

/** Aviso bloqueante quando requisitos obrigatórios de etapa ainda estão pendentes. */
export default function GateBlockedDialog({ title, subtitle, blockers, onClose, onViewTasks, viewTasksLabel }: Props) {
  return (
    <PopupDialog
      eyebrow="ETAPA BLOQUEADA"
      tone="warning"
      title={title}
      description={subtitle}
      onClose={onClose}
      footer={
        <>
          {onViewTasks && (
            <button type="button" className="btn" onClick={onViewTasks}>
              {viewTasksLabel ?? 'Ver tarefas'}
            </button>
          )}
          <button type="button" className="btn btn-solid" onClick={onClose}>
            Entendi
          </button>
        </>
      }
    >
      <p className="text-sm text-muted" style={{ margin: '0 0 12px' }}>
        Conclua as tarefas obrigatórias abaixo para liberar o avanço:
      </p>
      <ul className="gate-blocker-list">
        {blockers.map((label, i) => (
          <li key={`${label}-${i}`} className="gate-blocker-item">
            <Lock size={14} aria-hidden="true" />
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </PopupDialog>
  );
}

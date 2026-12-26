import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Hash, History, Pencil, Trash2 } from 'lucide-react';
import type { Pipeline, Step } from '../../../shared/domain';
import { classifyStepExecution, RUN_STATUS, type AutomationRun, type AutomationStatus } from '../../email/lib/automationsApi';
import { PopupDialog, Switch } from '../../../shared/components/ui';
import { SampleBadge, StatusBadge } from '../../../shared/components/badges';
import RowMenu from '../../../shared/components/RowMenu';
import { pushNotificacao } from '../../../shared/lib/notify';
import { autoRuleName } from '../lib/ruleSentence';
import RuleSentence, { useRuleText } from './RuleSentence';
import { triggerIcon } from './StepsEditor';

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Uma regra na lista: a frase do que ela faz, a situação, a chave de ligar e o menu com o resto. */
export default function RuleCard({ step, pipeline, showPipeline, serverStatus, lastRun, onToggle, onEdit, onDuplicate, onDelete, onHistory, onMoveUp, onMoveDown }: {
  step: Step;
  pipeline: Pipeline;
  showPipeline: boolean;
  serverStatus: AutomationStatus | null;
  lastRun?: AutomationRun;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onHistory: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const text = useRuleText()(step, pipeline);
  const exec = classifyStepExecution(step, serverStatus);
  const name = step.name || 'Regra sem nome';

  return (
    <li className={`rule-card ${step.enabled ? '' : 'is-paused'}`}>
      <span className="rule-card-icon" aria-hidden="true">{triggerIcon(step.triggerId)}</span>
      <div className="rule-card-main">
        <button type="button" className="rule-card-sentence" onClick={onEdit} aria-label={`Editar regra ${name}`}>
          {step.name && step.name !== autoRuleName(text) && <span className="rule-card-name">{step.name}</span>}
          <RuleSentence text={text} />
        </button>
        <div className="rule-card-meta">
          {showPipeline && <span>{pipeline.name}</span>}
          {lastRun && <span>Última execução {when(lastRun.doneAt ?? lastRun.runAt)}{lastRun.status === 'FAILED' ? `: ${RUN_STATUS.FAILED.label.toLowerCase()}` : ''}</span>}
          {step.stopAfterMatch && <span>Quando roda, as próximas não rodam</span>}
          {!step.enabled ? <StatusBadge tone="neutral">Pausada</StatusBadge>
            : exec.partial ? <StatusBadge tone="warning" title={exec.reason}>Roda parcialmente</StatusBadge>
            : exec.mode === 'browser' ? <SampleBadge title={exec.reason}>Só no navegador</SampleBadge>
            : exec.mode === 'unknown' ? <StatusBadge tone="neutral">Sem conexão</StatusBadge>
            : null}
          {step.enabled && exec.emailOff && <StatusBadge tone="warning" title="O envio automático de e-mail está desligado neste servidor.">E-mail desligado</StatusBadge>}
        </div>
      </div>
      <div className="rule-card-actions">
        <Switch checked={step.enabled} onChange={onToggle} label={`Regra ${name} ligada`} />
        <RowMenu
          label={`Opções da regra ${name}`}
          items={[
            { label: 'Editar', icon: <Pencil size={14} />, onSelect: onEdit },
            { label: 'Duplicar', icon: <Copy size={14} />, onSelect: onDuplicate },
            { label: 'Ver histórico', icon: <History size={14} />, onSelect: onHistory },
            ...(onMoveUp ? [{ label: 'Subir na ordem', icon: <ArrowUp size={14} />, onSelect: onMoveUp }] : []),
            ...(onMoveDown ? [{ label: 'Descer na ordem', icon: <ArrowDown size={14} />, onSelect: onMoveDown }] : []),
            { label: 'Copiar ID da regra', icon: <Hash size={14} />, onSelect: () => { void navigator.clipboard?.writeText(step.id).then(() => pushNotificacao('ID copiado', step.id)).catch(() => undefined); } },
            { label: 'Excluir', icon: <Trash2 size={14} />, danger: true, onSelect: () => setConfirming(true) },
          ]}
        />
      </div>
      {confirming && (
        <PopupDialog
          title="Excluir esta regra?"
          tone="danger"
          onClose={() => setConfirming(false)}
          footer={<><button type="button" className="btn" onClick={() => setConfirming(false)}>Cancelar</button><button type="button" className="btn btn-solid" onClick={() => { setConfirming(false); onDelete(); }}>Excluir</button></>}
        >
          <p>"{name}" deixa de rodar em {pipeline.name}. Ações dela que estavam agendadas são canceladas.</p>
        </PopupDialog>
      )}
    </li>
  );
}

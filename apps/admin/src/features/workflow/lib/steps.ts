import type { StepAction } from '../../../shared/domain';
import { actionLabel } from '../../email/mocks/automations';
import { formatDelayShort } from '../../email/lib/stepExecution';
import { SOM_OPCOES, parseNotifyDetail } from '../../../shared/lib/notifySound';

export { formatDelayShort };

export const LIFECYCLE_LABEL: Record<string, string> = { LEAD: 'Lead', PROSPECT: 'Em negociação', CLIENT: 'Cliente', INACTIVE: 'Inativo' };

/** "Follow-up|Comercial" vira "Follow-up (Comercial)"; "CLIENT" vira "Cliente"; o resto fica como está. */
/** Troca ids guardados no detalhe (modelo de e-mail, etapa, funil) pelo nome. Registrado pelo StepsEditor. */
let detailNames: ((a: StepAction) => string | undefined) | null = null;
export function setDetailNames(fn: (a: StepAction) => string | undefined): void {
  detailNames = fn;
}

function formatDelayLong(a: Pick<StepAction, 'actionId' | 'delayDays' | 'delayMinutes'>): string {
  const mins = a.delayMinutes ?? 0;
  if (mins > 0) {
    const unit = mins % 60 === 0 ? `${mins / 60} h` : `${mins} min`;
    return a.actionId === 'tarefa.criar' ? `, prazo de ${unit}` : `, depois de ${unit}`;
  }
  if (a.delayDays > 0) {
    return a.actionId === 'tarefa.criar' ? `, prazo de ${a.delayDays} dias` : `, depois de ${a.delayDays} dias`;
  }
  return '';
}

export function actionText(a: StepAction): string {
  const base = actionLabel(a.actionId);
  let detail = detailNames?.(a) ?? a.detail;
  if (a.actionId === 'tarefa.criar') {
    const [t, tag] = a.detail.split('|');
    detail = tag ? `${t} (${tag})` : t;
  }
  if (a.actionId === 'notificar.equipe') {
    const { target, message: msg, sound } = parseNotifyDetail(a.detail);
    detail = msg.trim() ? `${target || 'Equipe'} — ${msg.trim()}` : target || 'Toda a equipe';
    if (sound !== 'padrao') detail += ` (${SOM_OPCOES.find((o) => o.id === sound)?.label.toLowerCase()})`;
  }
  if (a.actionId === 'ciclo.definir') detail = LIFECYCLE_LABEL[a.detail] ?? a.detail;
  const delay = formatDelayLong(a);
  return `${base}${detail ? `: ${detail}` : ''}${delay}`;
}

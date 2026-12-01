import { STEPS, formLabel, formStepLabel, isPartial } from '../../lib/sessions';
import type { SiteSession } from '../../lib/sessions';

/** Até onde a visita chegou: enviou, parou no formulário (lead parcial, com a etapa) ou o passo do funil. */
export function StepBadge({ s }: { s: Pick<SiteSession, 'step' | 'converted' | 'formName' | 'formStep'> & { live?: boolean } }) {
  if (s.converted) return <span className="an-state an-state-ok">{s.converted === 'lead' ? 'Virou lead' : 'Inscreveu-se'}</span>;
  if (isPartial(s)) {
    return <span className="an-state an-state-warn" title={formLabel(s.formName)}>{s.live ? 'No formulário' : 'Parou no formulário'}{s.formStep ? ` · ${formStepLabel(s.formStep)}` : ''}</span>;
  }
  return <span className="an-state">{STEPS.find((x) => x.id === s.step)?.label ?? s.step}</span>;
}

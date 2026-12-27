import { useMemo } from 'react';
import type { Pipeline, Step } from '../../../shared/domain';
import { useStore } from '../../../shared/lib/store';
import { parseNotifyDetail } from '../../../shared/lib/notifySound';
import { pipelinesStore } from '../mocks/pipelines';
import { useEmail } from '../../email/lib/emailApi';
import { useAutomationServer } from '../../email/lib/automationsApi';
import { buildRuleText, type RuleText } from '../lib/ruleSentence';
import { formatActionParts, summarizeConditions, triggerTitle } from './StepsEditor';

/** Monta o texto de uma regra com os nomes reais: etapas, modelos de e-mail e webhooks cadastrados. */
export function useRuleText(): (step: Step, pipeline: Pipeline | undefined) => RuleText {
  const [pipelines] = useStore(pipelinesStore);
  const { templates } = useEmail();
  const { inboundHooks, outboundHooks } = useAutomationServer();
  // outboundHooks entra na lista porque formatActionParts lê o nome do destino direto da store.
  return useMemo(() => (step, pipeline) => buildRuleText(step, {
    webhook: inboundHooks.find((h) => h.id === step.webhookId)?.name,
    stage: pipeline?.stages.find((s) => s.id === step.stageId)?.name,
    conditions: summarizeConditions(step, pipeline?.customFields),
    action: (a) => {
      // Aviso: na frase importa quem recebe; o texto da mensagem fica no ajuste da ação.
      if (a.actionId === 'notificar.equipe') return { verb: 'avisar', main: (parseNotifyDetail(a.detail).target || 'toda a equipe').replace('Responsável do registro', 'o responsável').replace('Toda a equipe', 'toda a equipe') };
      return formatActionParts(a, pipelines, templates);
    },
  }, triggerTitle(step.triggerId)), [pipelines, templates, inboundHooks, outboundHooks]);
}

const Parts = ({ parts }: { parts: RuleText['when'] }) => <>{parts.map((p, i) => (p.strong ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>))}</>;

/** Uma frase só: "Quando isto acontece, então faz aquilo". */
export default function RuleSentence({ text }: { text: RuleText }) {
  return (
    <span className="rule-text">
      <span className="rule-word">Quando</span> <Parts parts={text.when} />, <span className="rule-word">então</span> <Parts parts={text.then} />
    </span>
  );
}

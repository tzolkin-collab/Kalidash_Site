import type { Step } from '../../../shared/domain.ts';

// Onde cada passo do funil roda. Mantido num módulo sem dependências de runtime para o `node --test` conseguir
// carregá-lo (automationsApi.ts arrasta o fetch e os stores do app). A regra espelha `matchingSteps` em
// apps/api/funnel_automations.go — se o servidor passar a executar mais gatilhos, é lá que a lista muda, e o
// payload de GET /api/automations/status traz a lista nova sozinho.

/** Só os campos do passo que decidem onde ele roda. */
export type StepLike = Pick<Step, 'triggerId' | 'actions' | 'fieldKey' | 'onlyIfEmpty'>;

/** O que a tela precisa saber do servidor para classificar um passo. */
export type StepServerCapabilities = {
  email: boolean;
  serverActions: string[];
  serverEvents: string[];
  fieldConditions?: boolean;
};

export type StepExecutionStatus = {
  mode: 'server' | 'browser' | 'unknown';
  /** Por que não roda no servidor (só no modo 'browser'). */
  reason?: string;
  /** Tem ação de e-mail, mas a fila de e-mail está desligada nesta API (EMAIL_AUTOMATIONS). */
  emailOff?: boolean;
};

/**
 * Um passo roda no servidor (fila AutomationJob, vale com o admin fechado) ou só no navegador de quem está com a
 * tela aberta — o que, na prática, é quase nunca. Sem este aviso, quem monta a automação confia nela e ela não
 * dispara: no funil de evento da Kalidash, 6 dos 12 passos configurados estão nessa situação.
 */
export function classifyStepExecution(step: StepLike, status: StepServerCapabilities | null): StepExecutionStatus {
  if (!status) return { mode: 'unknown' }; // API fora do ar ou rota 404: não dá para afirmar nada
  const actions = step.actions ?? [];
  const emailOff = actions.some((a) => a.actionId === 'email.enviar') && status.email === false;
  if (!status.serverEvents.includes(step.triggerId)) {
    return { mode: 'browser', reason: `O servidor não escuta o gatilho "${step.triggerId}".`, emailOff };
  }
  if ((step.fieldKey || step.onlyIfEmpty) && status.fieldConditions === false) {
    return { mode: 'browser', reason: 'Passos com condição de campo ("só se vazio", campo que mudou) ainda não rodam no servidor.', emailOff };
  }
  const foraDoServidor = actions.find((a) => !status.serverActions.includes(a.actionId));
  if (foraDoServidor) {
    return { mode: 'browser', reason: `O servidor não executa a ação "${foraDoServidor.actionId}".`, emailOff };
  }
  return { mode: 'server', emailOff };
}

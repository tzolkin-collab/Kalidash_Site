import type { Pipeline, Step, StepAction } from '../../../shared/domain.ts';

// A regra em duas frases curtas, "Quando …" e "Então …": iguais na lista, nos modelos prontos e no funil visual.
// Sem dependências de navegador, para o `node --test` carregar direto.

export type SentencePart = { text: string; strong?: boolean };
export type RuleText = { when: SentencePart[]; then: SentencePart[] };

export type SentenceNames = {
  webhook?: string;
  stage?: string;
  conditions?: string;
  action: (a: StepAction) => { verb: string; main: string };
};

export const TRIGGER_PHRASE: Record<string, string> = {
  'lead.criado': 'um lead novo entra',
  'lead.novo_envio': 'um lead envia outro formulário',
  'lead.qualificado': 'um lead é qualificado',
  'lead.descartado': 'um lead é descartado',
  'lead.sem_contato': 'um lead passa do prazo sem contato',
  'oportunidade.criada': 'uma oportunidade é criada',
  'oportunidade.mudou_de_etapa': 'uma oportunidade muda de etapa',
  'oportunidade.parada': 'uma oportunidade fica parada',
  'oportunidade.ganha': 'uma oportunidade é ganha',
  'oportunidade.perdida': 'uma oportunidade é perdida',
  'webhook.recebido': 'um webhook é recebido',
};

/** O verbo de cada ação dentro da frase; o complemento (etapa, tag, pessoa) vem logo depois. */
export const ACTION_PHRASE: Record<string, string> = {
  'tarefa.criar': 'criar a tarefa',
  'tarefa.concluir': 'concluir a tarefa',
  'notificar.equipe': 'avisar',
  'email.enviar': 'enviar o e-mail',
  'oportunidade.mover': 'mover para a etapa',
  'oportunidade.abrir': 'abrir oportunidade no funil',
  'responsavel.atribuir': 'passar para',
  'prioridade.definir': 'mudar a prioridade para',
  'ciclo.definir': 'mudar o ciclo de vida para',
  'tag.adicionar': 'pôr a tag',
  'tag.remover': 'tirar a tag',
  'nota.criar': 'registrar uma nota',
  'campo.definir': 'preencher um campo',
  'webhook.chamar': 'chamar um webhook',
  'lead.qualificar': 'qualificar o lead',
};

const VAR_NAME: Record<string, string> = {
  'lead.nome': 'nome do lead', empresa: 'empresa', origem: 'origem', fonte: 'fonte', valor: 'valor', etapa: 'etapa', 'contato.nome': 'nome do contato',
};
export const varName = (token: string) => {
  const key = token.replace(/[{}\s]/g, '');
  return VAR_NAME[key] ?? key.replace(/^custom\./, '').replace(/[._]/g, ' ');
};
/** "Ligar para {{lead.nome}}" → "Ligar para [nome do lead]": quem lê a regra não precisa conhecer o código. */
export const humanVars = (text: string) => text.replace(/\{\{[^}]+\}\}/g, (m) => `[${varName(m)}]`);

/** "SE Tag é igual a VIP" ou "2 condições (E)" (summarizeConditions) no meio da frase. */
const conditionPhrase = (s: string) => (s.startsWith('SE ') ? `se ${s.slice(3)}` : `se bater com ${s}`);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "30 minutos", "2 horas", "1 dia"; vazio quando é na hora. */
export function delayText(a: Pick<StepAction, 'delayDays' | 'delayMinutes'>): string {
  const min = a.delayMinutes ?? 0;
  if (min > 0) return min % 60 === 0 ? plural(min / 60, 'hora') : plural(min, 'minuto');
  return a.delayDays > 0 ? plural(a.delayDays, 'dia') : '';
}
const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

export function buildRuleText(step: Pick<Step, 'triggerId' | 'stageId' | 'webhookId' | 'actions'>, names: SentenceNames, triggerFallback?: string): RuleText {
  const when: SentencePart[] = [{ text: TRIGGER_PHRASE[step.triggerId] ?? lowerFirst(triggerFallback ?? step.triggerId) }];
  if (step.triggerId === 'webhook.recebido' && step.webhookId) {
    when.push({ text: ' de ' }, { text: names.webhook ?? 'um webhook que não existe mais', strong: true });
  }
  if (step.stageId) {
    when.push({ text: step.triggerId === 'oportunidade.mudou_de_etapa' ? ' para ' : ' em ' }, { text: names.stage ?? 'uma etapa que não existe mais', strong: true });
  }
  if (names.conditions) when.push({ text: `, ${conditionPhrase(names.conditions)}` });

  const then: SentencePart[] = [];
  step.actions.forEach((a, i) => {
    const { verb, main } = names.action(a);
    if (i > 0) then.push({ text: i === step.actions.length - 1 ? ' e ' : ', ' });
    then.push({ text: `${lowerFirst(verb)} ` }, { text: humanVars(main), strong: true });
    const delay = delayText(a);
    if (delay) then.push({ text: a.actionId === 'tarefa.criar' ? ` com prazo de ${delay}` : ` depois de ${delay}` });
  });
  if (then.length === 0) then.push({ text: 'nada ainda' });
  return { when, then };
}

const plain = (parts: SentencePart[]) => parts.map((p) => p.text).join('');
export const ruleTextPlain = (t: RuleText) => `Quando ${plain(t.when)}, então ${plain(t.then)}`;

/** Nome para a regra salva sem nome: o que ela faz, curto. */
export function autoRuleName(t: RuleText): string {
  const s = plain(t.then).trim();
  const name = s ? s[0].toUpperCase() + s.slice(1) : 'Regra';
  return name.length > 80 ? `${name.slice(0, 79).trimEnd()}…` : name;
}

/** Etapa em que a regra aparece no funil visual; null quando vale em qualquer etapa. */
export function ruleStageId(
  step: Pick<Step, 'triggerId' | 'stageId' | 'webhookId'>,
  stages: Pipeline['stages'],
  inbound: { id: string; stageId: string }[] = [],
): string | null {
  const has = (id?: string) => (id && stages.some((s) => s.id === id) ? id : null);
  if (step.stageId) return has(step.stageId);
  const first = (kind: string) => stages.find((s) => s.kind === kind)?.id ?? null;
  switch (step.triggerId) {
    case 'lead.criado': return first('LEAD');
    case 'oportunidade.criada': return first('OPEN');
    case 'oportunidade.ganha': return first('WON');
    case 'oportunidade.perdida': return first('LOST');
    case 'webhook.recebido': return has(inbound.find((h) => h.id === step.webhookId)?.stageId);
    default: return null;
  }
}

import { useState } from 'react';
import { ArrowUp, ChevronDown, Clock, Plus, Trash2, X } from 'lucide-react';
import type { Pipeline, Step, StepAction, StepCondition, StepConditionOperator } from '../../../shared/domain';
import { newId } from '../../../shared/lib/store';
import { CustomSelect, Field, SidePanel } from '../../../shared/components/ui';
import { ACTIONS, CATEGORIES } from '../../email/mocks/automations';
import { useEmailBoot } from '../../email/lib/emailApi';
import { classifyStepExecution, type AutomationStatus } from '../../email/lib/automationsApi';
import { ACTION_PHRASE, TRIGGER_PHRASE, autoRuleName } from '../lib/ruleSentence';
import { useRuleText } from './RuleSentence';
import { ActionSlot, EXTRA_LABEL, NEEDS_DETAIL, Slot } from './RuleSlots';
import { InboundPicker } from './WebhookPickers';
import {
  ActionDetail, CONDITION_OPS, CREATED_EVENTS, FIELD_OPTIONS, OPP_ONLY_ACTIONS, TRIGGER_META,
  readDelay, renderConditionFieldOptions, triggerTitle, writeDelay, type DelayUnit,
} from './StepsEditor';

// A regra é a própria frase, igual na página e no funil visual: "Quando [isto] em [etapa], então [aquilo]". Cada
// palavra sublinhada abre as opções. Filtro, prazo, nome e ajustes finos só aparecem para quem pedir.

const usesField = (step: Step) => step.triggerId === 'campo.mudou' || CREATED_EVENTS.includes(step.triggerId);

export function ruleReady(step: Step): boolean {
  if (step.actions.length === 0 || (step.triggerId === 'campo.mudou' && !step.fieldKey)) return false;
  return step.actions.every((a) => a.actionId === 'notificar.equipe' || (a.detail.split('|')[0] ?? '').trim() !== '');
}

/** Tira o que não vale para o gatilho escolhido e dá um nome a quem ficou sem. */
export function cleanRule(step: Step, autoName: string): Step {
  const conditions = step.conditions ?? [];
  const field = usesField(step);
  return {
    ...step,
    phase: step.triggerId === 'oportunidade.ganha' ? 'post-sale' : 'sale',
    name: step.name.trim() || autoName,
    webhookId: step.triggerId === 'webhook.recebido' ? step.webhookId : undefined,
    fieldKey: field ? step.fieldKey : undefined,
    onlyIfEmpty: field && step.triggerId !== 'campo.mudou' ? step.onlyIfEmpty : undefined,
    conditions: conditions.length > 0 ? conditions : undefined,
    conditionMatch: conditions.length > 1 ? step.conditionMatch ?? 'all' : undefined,
  };
}

const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);
const DEFAULT_DETAIL: Record<string, string> = { 'ciclo.definir': 'LEAD', 'prioridade.definir': 'HIGH', 'notificar.equipe': 'Responsável do registro' };

export default function RuleForm({ step, pipeline, serverStatus, onChange }: {
  step: Step;
  pipeline: Pipeline;
  serverStatus: AutomationStatus | null;
  onChange: (step: Step) => void;
}) {
  const email = useEmailBoot();
  const text = useRuleText();
  /** Ações com o prazo ou a espera aberta para preencher. */
  const [timing, setTiming] = useState<Set<string>>(new Set());
  // Etapa só onde ajuda: ganhar, perder e webhook já dizem a etapa por si.
  const showStage = Boolean(step.stageId) || !['oportunidade.ganha', 'oportunidade.perdida', 'webhook.recebido'].includes(step.triggerId);
  const patch = (p: Partial<Step>) => onChange({ ...step, ...p });
  const conditions = step.conditions ?? [];
  const setCondition = (i: number, c: Partial<StepCondition>) => patch({ conditions: conditions.map((x, n) => (n === i ? { ...x, ...c } : x)) });
  const setAction = (id: string, c: Partial<StepAction>) => patch({ actions: step.actions.map((a) => (a.id === id ? { ...a, ...c } : a)) });
  const swapAction = (i: number) => {
    const next = [...step.actions];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    patch({ actions: next });
  };

  const events = serverStatus?.serverEvents?.length ? new Set(serverStatus.serverEvents) : null;
  const allowed = serverStatus?.serverActions?.length ? new Set(serverStatus.serverActions) : null;
  const isLead = step.triggerId.startsWith('lead.');
  const triggers = TRIGGER_META.filter((t) => !events || events.has(t.id) || t.id === step.triggerId);
  const actionsFor = (current: string) => ACTIONS.filter((x) => x.id === current || ((!allowed || allowed.has(x.id)) && !(isLead && OPP_ONLY_ACTIONS.has(x.id))));
  const exec = classifyStepExecution(step, serverStatus);
  const hasDelay = step.actions.some((a) => a.actionId !== 'tarefa.criar' && ((a.delayMinutes ?? 0) > 0 || a.delayDays > 0));
  const option = (id: string) => <option key={id} value={id}>{TRIGGER_PHRASE[id] ?? lowerFirst(triggerTitle(id))}</option>;
  const verb = (id: string, label: string) => ACTION_PHRASE[id] ?? lowerFirst(label);

  return (
    <div className="rule-form">
      <section className="rule-step">
        <div className="rule-say">
          <strong className="rule-say-word">Quando</strong>{' '}
          <Slot value={step.triggerId} onChange={(triggerId) => patch({ triggerId })} label="Quando">
            <optgroup label="Leads">{triggers.filter((t) => t.id.startsWith('lead.')).map((t) => option(t.id))}</optgroup>
            <optgroup label="Oportunidades">{triggers.filter((t) => t.id.startsWith('oportunidade.')).map((t) => option(t.id))}</optgroup>
            <optgroup label="De fora do Kalidash">{triggers.filter((t) => t.id.startsWith('webhook.')).map((t) => option(t.id))}</optgroup>
            {!TRIGGER_META.some((t) => t.id === step.triggerId) && option(step.triggerId)}
          </Slot>
          {showStage && (
            <>
              {step.triggerId === 'oportunidade.mudou_de_etapa' ? ' para ' : ' em '}
              <Slot value={step.stageId ?? ''} onChange={(v) => patch({ stageId: v || undefined })} label="Etapa">
                <option value="">qualquer etapa</option>
                {pipeline.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Slot>
            </>
          )}
          {usesField(step) && (
            <>
              {' no campo '}
              <Slot value={step.fieldKey ?? ''} onChange={(v) => patch({ fieldKey: v || undefined })} label="Campo" missing={step.triggerId === 'campo.mudou' && !step.fieldKey}>
                <option value="">{step.triggerId === 'campo.mudou' ? 'escolha o campo' : 'qualquer um'}</option>
                {FIELD_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </Slot>
            </>
          )}
        </div>

        {step.triggerId === 'webhook.recebido' && <InboundPicker pipelineId={pipeline.id} value={step.webhookId} onChange={(webhookId) => patch({ webhookId })} />}
        {CREATED_EVENTS.includes(step.triggerId) && step.fieldKey && (
          <label className="check-row">
            <input type="checkbox" checked={Boolean(step.onlyIfEmpty)} onChange={(e) => patch({ onlyIfEmpty: e.target.checked })} />
            <span>Só se o campo estiver vazio</span>
          </label>
        )}

        {conditions.length > 0 && (
          <div className="rule-filter">
            <div className="rule-filter-head">
              <span className="field-label">Só se</span>
              {conditions.length > 1 && (
                <CustomSelect className="select select-sm" value={step.conditionMatch ?? 'all'} onChange={(e) => patch({ conditionMatch: e.target.value as 'all' | 'any' })} aria-label="Como juntar os filtros">
                  <option value="all">Todos valerem</option>
                  <option value="any">Pelo menos um valer</option>
                </CustomSelect>
              )}
            </div>
            {conditions.map((c, i) => {
              const unary = c.op === 'empty' || c.op === 'not_empty';
              return (
                <div key={i} className={`auto-cond-row ${unary ? 'is-unary' : ''}`}>
                  <CustomSelect className="select select-sm" value={c.field} onChange={(e) => setCondition(i, { field: e.target.value })} aria-label="Campo do filtro">
                    {renderConditionFieldOptions(pipeline.customFields, c.field)}
                  </CustomSelect>
                  <CustomSelect className="select select-sm" value={c.op} onChange={(e) => setCondition(i, { op: e.target.value as StepConditionOperator })} aria-label="Comparação">
                    {CONDITION_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </CustomSelect>
                  {!unary && <input className="input" value={c.value ?? ''} onChange={(e) => setCondition(i, { value: e.target.value })} placeholder="Valor" aria-label="Valor do filtro" />}
                  <button type="button" className="icon-btn bare" onClick={() => { const next = conditions.filter((_, n) => n !== i); patch({ conditions: next.length ? next : undefined }); }} aria-label="Remover filtro"><X size={13} /></button>
                </div>
              );
            })}
          </div>
        )}
        <button type="button" className="rule-more" onClick={() => patch({ conditions: [...conditions, { field: 'sourceName', op: 'contains', value: '' }] })}>
          <Plus size={13} /> {conditions.length ? 'Outro filtro' : 'Só em alguns casos'}
        </button>
      </section>

      <section className="rule-step">
        {step.actions.map((a, i) => {
          const delay = readDelay(a);
          const isTask = a.actionId === 'tarefa.criar';
          const hasTime = delay.amount > 0 || timing.has(a.id);
          const detail = <ActionDetail action={a} mainInSentence stageOptions={pipeline.stages.map((s) => ({ value: s.id, label: s.name }))} taskTags={pipeline.taskTags ?? []} customFields={pipeline.customFields} currentPipelineId={pipeline.id} onChange={(next) => setAction(a.id, { detail: next })} />;
          const known = ACTION_PHRASE[a.actionId] && (a.actionId !== 'email.enviar' || email.mode === 'api') && !NEEDS_DETAIL.has(a.actionId);
          return (
            <div key={a.id} className="rule-action">
              <div className="rule-action-head">
                <div className="rule-say">
                  <strong className="rule-say-word">{i === 0 ? 'Então' : 'E também'}</strong>{' '}
                  <Slot value={a.actionId} onChange={(actionId) => setAction(a.id, { actionId, detail: DEFAULT_DETAIL[actionId] ?? '' })} label={`Ação ${i + 1}`}>
                    {CATEGORIES.map((c) => {
                      const items = actionsFor(a.actionId).filter((x) => x.category === c);
                      return items.length ? <optgroup key={c} label={c}>{items.map((x) => <option key={x.id} value={x.id}>{verb(x.id, x.label)}</option>)}</optgroup> : null;
                    })}
                  </Slot>{' '}
                  <ActionSlot action={a} pipeline={pipeline} onChange={(next) => setAction(a.id, { detail: next })} />
                  {hasTime && (
                    <>
                      {isTask ? ' com prazo de ' : ' depois de '}
                      <input className="rule-slot-input is-number" type="number" min={0} value={delay.amount} onChange={(e) => setAction(a.id, writeDelay(Number(e.target.value), delay.unit))} aria-label={isTask ? 'Prazo da tarefa' : 'Tempo de espera'} />{' '}
                      <Slot value={delay.unit} onChange={(unit) => setAction(a.id, writeDelay(delay.amount, unit as DelayUnit))} label="Unidade de tempo">
                        <option value="min">minutos</option>
                        <option value="h">horas</option>
                        <option value="d">dias</option>
                      </Slot>
                    </>
                  )}
                </div>
                {i > 0 && <button type="button" className="icon-btn bare" onClick={() => swapAction(i)} aria-label="Fazer antes" title="Fazer antes"><ArrowUp size={14} /></button>}
                {step.actions.length > 1 && <button type="button" className="icon-btn bare" onClick={() => patch({ actions: step.actions.filter((x) => x.id !== a.id) })} aria-label="Remover ação" title="Remover"><Trash2 size={14} /></button>}
              </div>
              {!known && detail}
              {a.actionId === 'email.enviar' && (!email.configured || exec.emailOff) && <p className="rule-note">O envio de e-mail está desligado neste servidor. Configure a conta de envio para esta ação sair.</p>}
              {(!hasTime || EXTRA_LABEL[a.actionId]) && (
                <div className="rule-action-more">
                  {!hasTime && <button type="button" className="rule-more" onClick={() => setTiming(new Set([...timing, a.id]))}><Clock size={13} /> {isTask ? 'Definir prazo' : 'Esperar antes de fazer'}</button>}
                  {EXTRA_LABEL[a.actionId] && (
                    <details className="rule-extra">
                      <summary><ChevronDown size={13} /> {EXTRA_LABEL[a.actionId]}</summary>
                      {detail}
                    </details>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <button type="button" className="rule-more" onClick={() => patch({ actions: [...step.actions, { id: newId('sa'), actionId: 'tarefa.criar', detail: '', delayDays: 0 }] })}>
          <Plus size={13} /> {step.actions.length ? 'E também…' : 'Escolher o que fazer'}
        </button>
      </section>

      <details className="rule-extra">
        <summary><ChevronDown size={13} /> Nome e mais opções</summary>
        <div className="form-stack">
          <Field label="Nome da regra" hint="Em branco, o nome é o que ela faz.">
            <input className="input" value={step.name} onChange={(e) => patch({ name: e.target.value })} placeholder={autoRuleName(text(step, pipeline))} />
          </Field>
          {(hasDelay || step.cancelOnAdvance === false) && (
            <label className="check-row">
              <input type="checkbox" checked={step.cancelOnAdvance !== false} onChange={(e) => patch({ cancelOnAdvance: e.target.checked ? undefined : false })} />
              <span>Desistir do que ainda está em espera se o registro mudar de etapa</span>
            </label>
          )}
          <label className="check-row">
            <input type="checkbox" checked={Boolean(step.stopAfterMatch)} onChange={(e) => patch({ stopAfterMatch: e.target.checked || undefined })} />
            <span>Quando esta regra rodar, não rodar as que vêm depois dela</span>
          </label>
        </div>
      </details>
    </div>
  );
}

/** A mesma regra, no painel lateral do funil visual. */
export function RulePanel({ initial, isNew, pipeline, serverStatus, onClose, onSave, onDelete }: {
  initial: Step;
  isNew: boolean;
  pipeline: Pipeline;
  serverStatus: AutomationStatus | null;
  onClose: () => void;
  onSave: (step: Step) => void;
  onDelete: () => void;
}) {
  const text = useRuleText();
  const [step, setStep] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  return (
    <SidePanel
      title={isNew ? 'Nova automação' : 'Editar automação'}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <button type="button" className="btn btn-danger" onClick={() => (confirming ? onDelete() : setConfirming(true))} onBlur={() => setConfirming(false)}>
              <Trash2 size={13} /> {confirming ? 'Confirmar' : 'Excluir'}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-solid" disabled={!ruleReady(step)} onClick={() => onSave(cleanRule(step, autoRuleName(text(step, pipeline))))}>Salvar</button>
        </>
      }
    >
      <RuleForm step={step} pipeline={pipeline} serverStatus={serverStatus} onChange={setStep} />
    </SidePanel>
  );
}

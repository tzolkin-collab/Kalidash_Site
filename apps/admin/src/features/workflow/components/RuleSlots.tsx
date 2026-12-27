import type { ReactNode } from 'react';
import type { Lifecycle, Pipeline, StepAction } from '../../../shared/domain';
import { useStore } from '../../../shared/lib/store';
import { teamStore } from '../../access/mocks/team';
import { buildNotifyDetail, parseNotifyDetail } from '../../../shared/lib/notifySound';
import { CustomSelect } from '../../../shared/components/ui';
import { LIFECYCLE_LABEL } from '../lib/steps';
import { useEmailBoot } from '../../email/lib/emailApi';
import { pipelinesStore } from '../mocks/pipelines';

// As palavras clicáveis da frase da regra: cada escolha mora no meio do texto, sublinhada.

export function Slot({ value, onChange, label, missing, disabled, children }: { value: string; onChange: (v: string) => void; label: string; missing?: boolean; disabled?: boolean; children: ReactNode }) {
  return <CustomSelect className={`rule-slot ${missing ? 'is-missing' : ''}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={label}>{children}</CustomSelect>;
}

export function SlotInput({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  return (
    <input
      className={`rule-slot-input ${value.trim() ? '' : 'is-missing'}`}
      style={{ width: `${Math.max((value || placeholder).length, 4) + 2}ch` }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={label}
    />
  );
}

/** Ações que ainda têm ajuste fora da frase (mensagem, tag, valor do campo). */
export const EXTRA_LABEL: Record<string, string> = { 'tarefa.criar': 'Tag e dados do lead no título', 'notificar.equipe': 'Mensagem e som do aviso' };
export const NEEDS_DETAIL = new Set(['nota.criar', 'webhook.chamar', 'campo.definir']);

/** O complemento da ação, na própria frase: a etapa, a pessoa, a tag, o modelo. */
export function ActionSlot({ action, pipeline, onChange }: { action: StepAction; pipeline: Pipeline; onChange: (detail: string) => void }) {
  const [team] = useStore(teamStore);
  const [pipelines] = useStore(pipelinesStore);
  const email = useEmailBoot();
  const d = action.detail;

  switch (action.actionId) {
    case 'tarefa.criar': {
      const [title = '', tag = ''] = d.split('|');
      return <SlotInput value={title} onChange={(v) => { const clean = v.replace(/\|/g, ''); onChange(tag ? `${clean}|${tag}` : clean); }} label="Título da tarefa" placeholder="Ligar para o lead" />;
    }
    case 'tarefa.concluir':
      return <SlotInput value={d} onChange={onChange} label="Tarefa a concluir" placeholder="título da tarefa" />;
    case 'tag.adicionar':
    case 'tag.remover':
      return <SlotInput value={d} onChange={onChange} label="Nome da tag" placeholder="nome da tag" />;
    case 'notificar.equipe': {
      const { target, message, sound } = parseNotifyDetail(d);
      const current = target || 'Responsável do registro';
      return (
        <Slot value={current} onChange={(v) => onChange(buildNotifyDetail(v, message, sound))} label="Quem recebe o aviso">
          <option value="Responsável do registro">o responsável</option>
          <option value="Toda a equipe">toda a equipe</option>
          {team.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
          {!['Responsável do registro', 'Toda a equipe'].includes(current) && !team.some((m) => m.name === current) && <option value={current}>{current}</option>}
        </Slot>
      );
    }
    case 'ciclo.definir':
      return (
        <Slot value={d || 'LEAD'} onChange={onChange} label="Ciclo de vida">
          {(Object.keys(LIFECYCLE_LABEL) as Lifecycle[]).map((k) => <option key={k} value={k}>{LIFECYCLE_LABEL[k]}</option>)}
        </Slot>
      );
    case 'prioridade.definir':
      return (
        <Slot value={d || 'HIGH'} onChange={onChange} label="Prioridade">
          <option value="HIGH">Alta</option>
          <option value="MEDIUM">Média</option>
          <option value="LOW">Baixa</option>
        </Slot>
      );
    case 'oportunidade.mover':
      return (
        <Slot value={d} onChange={onChange} label="Etapa de destino" missing={!d}>
          <option value="">escolha a etapa</option>
          {pipeline.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Slot>
      );
    case 'oportunidade.abrir': {
      const [pid = '', sid = ''] = d.split('|');
      const target = pipelines.find((p) => p.id === pid);
      return (
        <>
          <Slot value={pid} onChange={onChange} label="Funil de destino" missing={!pid}>
            <option value="">escolha o funil</option>
            {pipelines.filter((p) => !p.archivedAt && p.id !== pipeline.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Slot>
          {target && (
            <>
              {' em '}
              <Slot value={sid} onChange={(v) => onChange(v ? `${pid}|${v}` : pid)} label="Etapa inicial">
                <option value="">primeira etapa aberta</option>
                {target.stages.filter((s) => s.kind !== 'LEAD').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Slot>
            </>
          )}
        </>
      );
    }
    case 'email.enviar':
      if (email.mode !== 'api') return null;
      return (
        <Slot value={d} onChange={onChange} label="Modelo de e-mail" missing={!d}>
          <option value="">{email.templates.length ? 'escolha o modelo' : 'crie um modelo na página E-mails'}</option>
          {d && !email.templates.some((t) => t.id === d) && <option value={d}>{d.replace('Modelo: ', '')} (modelo antigo)</option>}
          {email.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Slot>
      );
    case 'responsavel.atribuir':
      return (
        <Slot value={d} onChange={onChange} label="Responsável" missing={!d}>
          <option value="">escolha a pessoa</option>
          <option value="__round_robin__">o próximo do rodízio</option>
          {team.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
        </Slot>
      );
    default:
      return null;
  }
}

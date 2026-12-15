import type { EntityKind, Pipeline, Requirement, TaskItem } from '../../../shared/domain';
import { newId } from '../../../shared/lib/store';
import { tasksStore } from '../mocks/tasks';
import { logChange } from '../../crm/lib/history';
import { isFieldRequirementSatisfied } from './fieldAutoComplete';
import type { EntityLookup } from './fieldAutoComplete';

// Trava real de etapa (D10): um requisito com gate ENTER/EXIT só libera quando a(s) tarefa(s)
// dele estiverem concluídas para aquele registro. Duas ou mais tarefas podem travar a mesma
// fronteira ao mesmo tempo (confirmado em 27/09/2026): todas precisam fechar, não só a primeira.

type EntityRef = { kind: EntityKind; id: string; name: string };

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/** Garante que exista uma tarefa (aberta ou não) para este requisito e este registro; cria se faltar. */
export function ensureTask(req: Requirement, entity: EntityRef): TaskItem {
  const existing = tasksStore.get().find((t) => t.requirementId === req.id && t.entity === entity.kind && t.entityId === entity.id);
  if (existing) return existing;
  const task: TaskItem = {
    id: newId('task'), entity: entity.kind, entityId: entity.id, entityName: entity.name, title: req.label, tag: req.tag,
    assignee: req.assignee, dueAt: req.dueDays !== undefined ? inDays(req.dueDays) : undefined, done: false,
    source: 'requisito', requirementId: req.id, createdAt: new Date().toISOString(),
  };
  tasksStore.set((prev) => [task, ...prev]);
  logChange({ entity: entity.kind, entityId: entity.id, entityName: entity.name, kind: 'event', note: `Tarefa criada pelo requisito de etapa: ${req.label}` });
  return task;
}

export type Blocker = { requirement: Requirement; task: TaskItem };

/**
 * O que impede o registro de entrar em `toStageId` ou sair de `fromStageId`. Vazio = pode mover.
 * As tarefas que faltam para entrar já nascem aqui (lazy), para aparecerem na ficha assim que alguém tentar.
 *
 * Requisito de campo já preenchido não trava nem vira tarefa: o dado é a conclusão (igual ao servidor,
 * `gateFieldAlreadyFilled`). Sem `ctx` (os registros em memória para conferir o campo) vale a regra antiga.
 */
export function gateBlockers(pipeline: Pipeline, entity: EntityRef, fromStageId: string | undefined, toStageId: string, ctx?: EntityLookup): Blocker[] {
  const blockers: Blocker[] = [];
  for (const req of pipeline.requirements) {
    const appliesEnter = req.gate === 'ENTER' && req.stageId === toStageId;
    const appliesExit = req.gate === 'EXIT' && req.stageId === fromStageId;
    if (!appliesEnter && !appliesExit) continue;
    if (ctx && isFieldRequirementSatisfied(req, entity.kind, entity.id, ctx)) continue;
    const task = ensureTask(req, entity);
    if (!task.done) blockers.push({ requirement: req, task });
  }
  return blockers;
}

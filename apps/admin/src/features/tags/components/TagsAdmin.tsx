import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Tags } from 'lucide-react';
import { request } from '../../../shared/api/http';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { editRecord } from '../../../shared/lib/edit';
import { logChange, show } from '../../crm/lib/history';
import { pushErro, pushNotificacao } from '../../../shared/lib/notify';
import { PRIORITY_OPTIONS, updateBody } from '../../crm/lib/opportunityApi';
import { createStore, useStore } from '../../../shared/lib/store';
import { allCategoryIds, knownTags, tagKey } from '../lib/tagCatalog';
import { loadTagCatalog, loadTagCategories, useTagCatalog, useTagCategories, useTagSyncError } from '../lib/tagSync';
import { ENTITY_LABEL, FIELD_KIND_LABEL, buildChanges, finalAction, groupPlan, planMigration } from '../lib/tagMigration';
import type { Action, Choice, Group, Item, Target } from '../lib/tagMigration';
import { useOpportunities } from '../../crm/lib/useOpportunities';
import { leadsStore } from '../../crm/mocks/leads';
import { companiesStore, contactTagsStore, peopleStore } from '../../crm/mocks/people';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { tasksStore } from '../../workflow/mocks/tasks';
import { CustomSelect, ErrorBanner, PopupDialog, SidePanel } from '../../../shared/components/ui';
import TagCatalogBoard from './TagCatalogBoard';
import TagChip from './TagChip';

/** Um só painel para o admin inteiro: qualquer tela abre com `openTagManager()`. O host fica no App. */
const openStore = createStore(false);
export const openTagManager = () => openStore.set(true);

/** Botão da barra de filtros das telas com tag. */
export function TagManagerButton({ className = 'btn btn-sm' }: { className?: string } = {}) {
  return (
    <button type="button" className={className} onClick={openTagManager} title="Ver e organizar as tags por categoria">
      <Tags size={14} aria-hidden="true" /> Gerenciar tags
    </button>
  );
}

export function TagManagerHost() {
  const [open, setOpen] = useStore(openStore);
  useEffect(() => {
    if (!open) return;
    const screen = () => window.location.hash.split('?')[0];
    const from = screen();
    const close = () => { if (screen() !== from) setOpen(false); };
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, [open, setOpen]);
  if (!open) return null;
  return <TagManagerPanel onClose={() => setOpen(false)} />;
}

const SUGGESTED_LABEL: Record<Action, string> = {
  MOVE: 'Mover para o campo',
  REMOVE: 'Tirar a tag',
  KEEP: 'Manter a tag',
};

const plural = (n: number, entity: Group['entity']) => `${n} ${n === 1 ? ENTITY_LABEL[entity].one : ENTITY_LABEL[entity].many}`;
const priorityName = (p?: string) => PRIORITY_OPTIONS.find((o) => o.value === p)?.label ?? p ?? '';

function TagManagerPanel({ onClose }: { onClose: () => void }) {
  const api = useCrmMode() === 'api';
  const { opportunities, loading, reload } = useOpportunities();
  const [leads] = useStore(leadsStore);
  const [people] = useStore(peopleStore);
  const catalog = useTagCatalog();
  const customCats = useTagCategories();
  const tagError = useTagSyncError();
  const [contactTags] = useStore(contactTagsStore);
  const [tasks] = useStore(tasksStore);
  const [pipelines] = useStore(pipelinesStore);
  const [companies] = useStore(companiesStore);

  const [reviewing, setReviewing] = useState(false);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!api) return;
    void loadTagCatalog();
    void loadTagCategories();
  }, [api]);

  const categories = useMemo(() => allCategoryIds(customCats), [customCats]);

  const targets = useMemo<Target[]>(() => [
    ...opportunities.filter((o) => !o.isLead).map((o): Target => ({ entity: 'opportunity', id: o.id, name: o.title, tags: o.tags ?? [], priority: o.priority || undefined })),
    ...leads.filter((l) => !l.archivedAt).map((l): Target => ({ entity: 'lead', id: l.id, name: l.name, tags: l.tags, origin: l.origin, sourceName: l.sourceName })),
    ...people.filter((p) => !p.archivedAt).map((p): Target => ({ entity: 'person', id: p.id, name: p.name, tags: p.tags })),
  ], [opportunities, leads, people]);

  const plan = useMemo(() => planMigration(targets), [targets]);
  const groups = useMemo(() => groupPlan(plan), [plan]);
  const groupOf = useMemo(() => {
    const m = new Map<Item, string>();
    for (const g of groups) for (const it of g.items) m.set(it, g.key);
    return m;
  }, [groups]);
  const decide = (item: Item): Action => finalAction(item, choices[groupOf.get(item) ?? ''] ?? 'SUGGESTED');
  const changes = useMemo(() => buildChanges(targets, plan, decide), [targets, plan, choices, groupOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const movedPriorities = changes.filter((c) => c.patch.priority).length;
  const removedTags = changes.reduce((n, c) => n + c.removed.length, 0);
  const fieldTags = new Set(groups.map((g) => tagKey(g.tag))).size;

  const run = async () => {
    setBusy(true);
    let ok = 0;
    const failed: string[] = [];
    for (const c of changes) {
      try {
        if (c.entity === 'opportunity') {
          const o = opportunities.find((x) => x.id === c.id);
          if (!o) throw new Error('não encontrada');
          const body = updateBody(o, { tags: c.tags, ...(c.patch.priority ? { priority: c.patch.priority } : {}) });
          await request('/api/leads', { method: 'PUT', json: body });
          logChange({ entity: 'opportunity', entityId: c.id, entityName: c.name, kind: 'edit', field: 'Tags', from: show(c.before), to: show(c.tags), note: 'Migração de tags para campos' });
          if (c.patch.priority) logChange({ entity: 'opportunity', entityId: c.id, entityName: c.name, kind: 'edit', field: 'Prioridade', from: show(priorityName(o.priority)), to: priorityName(c.patch.priority), note: 'Veio da tag' });
        } else if (c.entity === 'lead') {
          editRecord(leadsStore, c.id, { tags: c.tags }, { entity: 'lead', entityName: c.name, field: 'Tags', from: c.before, to: c.tags });
        } else {
          editRecord(peopleStore, c.id, { tags: c.tags }, { entity: 'person', entityName: c.name, field: 'Tags', from: c.before, to: c.tags });
        }
        ok += 1;
      } catch (err) {
        failed.push(`${c.name}: ${err instanceof Error ? err.message : 'falhou'}`);
      }
    }
    await reload();
    setBusy(false);
    setConfirming(false);
    setChoices({});
    setReviewing(false);
    if (failed.length) pushErro('Algumas alterações não foram salvas', failed.slice(0, 3).join(' · '));
    else pushNotificacao('Tags revisadas', `${ok} ${ok === 1 ? 'registro atualizado' : 'registros atualizados'}.`);
  };

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    const bump = (tag: string) => { const k = tagKey(tag); if (k) m.set(k, (m.get(k) ?? 0) + 1); };
    for (const t of targets) for (const tag of new Set(t.tags.map(tagKey))) bump(tag);
    for (const t of tasks) bump(t.tag);
    for (const p of pipelines) for (const r of p.requirements) bump(r.tag);
    for (const c of companies) for (const s of c.stakeholders) bump(s.tag);
    return m;
  }, [targets, tasks, pipelines, companies]);

  const allTags = useMemo(
    () =>
      knownTags(catalog, [
        ...targets.flatMap((t) => t.tags),
        ...contactTags,
        ...tasks.map((t) => t.tag),
        ...pipelines.flatMap((p) => [...p.taskTags, ...p.requirements.map((r) => r.tag)]),
        ...companies.flatMap((c) => c.stakeholders.map((s) => s.tag)),
      ]),
    [catalog, targets, contactTags, tasks, pipelines, companies],
  );

  return (
    <SidePanel
      title="Tags e categorias"
      subtitle={`${allTags.length} ${allTags.length === 1 ? 'tag' : 'tags'} em ${categories.length} categorias. Crie tags, personalize categorias no estilo Notion e organize todo o CRM.`}
      onClose={onClose}
    >
      <div className="tmg">
        {tagError && (
          <ErrorBanner
            title="Não consegui sincronizar as tags com o servidor."
            onRetry={() => { void loadTagCatalog(); void loadTagCategories(); }}
          >
            {tagError}
          </ErrorBanner>
        )}
        {groups.length > 0 && (
          <section className="tmg-review" data-open={reviewing}>
            <button type="button" className="tmg-review-head" aria-expanded={reviewing} onClick={() => setReviewing((v) => !v)}>
              <span>
                <strong>{fieldTags} {fieldTags === 1 ? 'tag é campo' : 'tags são campo'}</strong>
                <span className="text-muted"> · status, prioridade ou origem anotados como tag</span>
              </span>
              <span className="tmg-review-cta">{reviewing ? 'Fechar' : 'Revisar'} <ChevronDown size={14} aria-hidden="true" /></span>
            </button>
            {reviewing && (
              <>
                <ul className="tmg-review-list">
                  {groups.map((g) => (
                    <li key={g.key} className="tmg-review-row">
                      <div className="tmg-review-what">
                        <TagChip name={g.tag} />
                        <ArrowRight size={13} aria-hidden="true" className="text-muted" />
                        <span className="tmg-field">{FIELD_KIND_LABEL[g.kind]}</span>
                        <span className="text-xs text-muted" title={g.items.map((i) => i.name).join(' · ')}>em {plural(g.items.length, g.entity)}</span>
                      </div>
                      <CustomSelect
                        className="select-sm align-end"
                        aria-label={`O que fazer com “${g.tag}” em ${ENTITY_LABEL[g.entity].many}`}
                        title={g.note}
                        value={choices[g.key] ?? 'SUGGESTED'}
                        onChange={(e) => setChoices((c) => ({ ...c, [g.key]: e.target.value as Choice }))}
                      >
                        <option value="SUGGESTED">{SUGGESTED_LABEL[g.action]} (sugerido)</option>
                        {g.action !== 'REMOVE' && <option value="REMOVE">Tirar a tag</option>}
                        {g.action !== 'KEEP' && <option value="KEEP">Manter a tag</option>}
                      </CustomSelect>
                    </li>
                  ))}
                </ul>
                <div className="tmg-review-foot">
                  <span className="text-xs text-muted">
                    {changes.length === 0 ? 'Nada marcado para mudar.' : `${changes.length} ${changes.length === 1 ? 'registro muda' : 'registros mudam'}. Fica no histórico de cada um.`}
                  </span>
                  <button type="button" className="btn btn-solid btn-sm" disabled={changes.length === 0 || busy} onClick={() => setConfirming(true)}>Aplicar</button>
                </div>
              </>
            )}
          </section>
        )}

        <TagCatalogBoard
          tags={allTags}
          catalog={catalog}
          customCategories={customCats}
          usage={usage}
          loading={loading}
          compact
        />
      </div>

      {confirming && (
        <PopupDialog
          title="Aplicar a revisão das tags?"
          tone="warning"
          description={`${changes.length} ${changes.length === 1 ? 'registro será alterado' : 'registros serão alterados'}: ${removedTags} ${removedTags === 1 ? 'tag sai' : 'tags saem'}${movedPriorities ? ` e ${movedPriorities} ${movedPriorities === 1 ? 'prioridade passa' : 'prioridades passam'} para o campo` : ''}. Para desfazer, é preciso recolocar a tag à mão.`}
          onClose={() => { if (!busy) setConfirming(false); }}
          footer={(
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button>
              <button type="button" className="btn btn-solid" disabled={busy} onClick={() => void run()}>{busy ? 'Aplicando…' : 'Aplicar'}</button>
            </>
          )}
        />
      )}
    </SidePanel>
  );
}

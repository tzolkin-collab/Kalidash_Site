import { useEffect, useMemo } from 'react';
import { apiFetch, attempt, errorOf, request } from '../../../shared/api/http';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { createStore, newId, useStore } from '../../../shared/lib/store';
import { companiesStore, contactTagsStore, peopleStore } from '../../crm/mocks/people';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { tasksStore } from '../../workflow/mocks/tasks';
import { leadsStore } from '../../crm/mocks/leads';
import { CATEGORY_META, CATEGORY_ORDER, asCategory, isCustomCategoryId, knownTags, makeCustomCategoryId, tagKey, withAuto } from './tagCatalog';
import type { CatalogTag, CustomTagCategory, TagCategory, TagFontSize, TagRadius } from './tagCatalog';

// Catálogo de tags (/api/tags) + categorias personalizadas (/api/tag-categories).
// Mantém fallback em localStorage para categorias personalizadas quando a API ainda estiver
// sem a rota ou no modo de exemplo.

const CAT_STORAGE_KEY = 'kalidash.tagCategories.v1';
const CAT_OVERRIDE_KEY = 'kalidash.tagCatOverrides.v1';

const loadJSON = <T,>(key: string, fallback: T): T => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const saveJSON = (key: string, value: unknown) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
};

export const tagCatalogStore = createStore<CatalogTag[]>([]);
export const tagSyncErrorStore = createStore<string | null>(null);
export const useTagSyncError = () => useStore(tagSyncErrorStore)[0];
export const customCategoriesStore = createStore<CustomTagCategory[]>(loadJSON<CustomTagCategory[]>(CAT_STORAGE_KEY, []));
customCategoriesStore.subscribe(() => saveJSON(CAT_STORAGE_KEY, customCategoriesStore.get()));

const catOverridesStore = createStore<Record<string, TagCategory>>(loadJSON<Record<string, TagCategory>>(CAT_OVERRIDE_KEY, {}));
catOverridesStore.subscribe(() => saveJSON(CAT_OVERRIDE_KEY, catOverridesStore.get()));

/** Tags em uso nas oportunidades (que vêm de um carregamento próprio, fora das stores de leads e pessoas). */
export const usedTagsStore = createStore<string[]>([]);

/** Chamado por quem carrega oportunidades: junta as tags delas às conhecidas (sem repetir por acento ou caixa). */
export function registerUsedTags(tags: string[]): void {
  const next = knownTags([], [...usedTagsStore.get(), ...tags]);
  const cur = usedTagsStore.get();
  if (next.length !== cur.length || next.some((t, i) => t !== cur[i])) usedTagsStore.set(next);
}

let loaded = false;
let categoriesLoaded = false;

type Wire = { id: string; name: string; category: string };
type WireCategory = {
  id: string;
  label: string;
  color: string;
  bgColor?: string;
  borderColor?: string;
  icon?: string;
  radius?: string;
  fontSize?: string;
};

const VALID_RADIUS = new Set<TagRadius>(['sm', 'md', 'lg', 'pill']);
const VALID_FONT = new Set<TagFontSize>(['xs', 'sm', 'md']);

const fromWireCategory = (w: WireCategory): CustomTagCategory => ({
  id: w.id,
  label: w.label,
  color: w.color,
  ...(w.bgColor ? { bgColor: w.bgColor } : {}),
  ...(w.borderColor ? { borderColor: w.borderColor } : {}),
  ...(w.icon ? { icon: w.icon } : {}),
  ...(w.radius && VALID_RADIUS.has(w.radius as TagRadius) ? { radius: w.radius as TagRadius } : {}),
  ...(w.fontSize && VALID_FONT.has(w.fontSize as TagFontSize) ? { fontSize: w.fontSize as TagFontSize } : {}),
});

const fromWire = (w: Wire): CatalogTag => ({ id: w.id, name: w.name, category: asCategory(w.category) });

export async function loadTagCatalog(): Promise<void> {
  try {
    const list = await request<Wire[] | null>('/api/tags');
    tagCatalogStore.set((list ?? []).map(fromWire));
    tagSyncErrorStore.set(null);
    loaded = true;
  } catch (err) {
    // 403/404 (sem escopo leads:read como Vendedor ou rota desligada) fica silencioso; erro real (5xx/rede) aparece no painel.
    const status = typeof err === 'object' && err && 'status' in err ? (err as { status?: number }).status : undefined;
    if (status !== 404 && status !== 403) {
      tagSyncErrorStore.set(err instanceof Error ? err.message : 'Não consegui carregar o catálogo de tags.');
    }
  }
}

export async function loadTagCategories(): Promise<void> {
  try {
    const res = await apiFetch('/api/tag-categories');
    if (res.status === 404 || res.status === 403) return;
    if (!res.ok) {
      tagSyncErrorStore.set(await errorOf(res, 'Não consegui carregar as categorias de tags.'));
      return;
    }
    const list = ((await res.json()) as WireCategory[] | null) ?? [];
    const merged = list.map(fromWireCategory);
    for (const local of customCategoriesStore.get()) {
      if (!merged.some((c) => c.id === local.id || tagKey(c.label) === tagKey(local.label))) merged.push(local);
    }
    customCategoriesStore.set(merged);
    categoriesLoaded = true;
  } catch (err) {
    tagSyncErrorStore.set(err instanceof Error ? err.message : 'Sem conexão ao carregar categorias de tags.');
  }
}

function setOverride(name: string, category: TagCategory) {
  const key = tagKey(name);
  if (isCustomCategoryId(category)) {
    catOverridesStore.set((prev) => ({ ...prev, [key]: category }));
  } else {
    catOverridesStore.set((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }
}

function upsertLocalCatalog(name: string, category: TagCategory) {
  const clean = name.trim().slice(0, 40);
  const k = tagKey(clean);
  tagCatalogStore.set((prev) => {
    const idx = prev.findIndex((c) => tagKey(c.name) === k);
    if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, category } : c));
    return [...prev, { id: newId('tag'), name: clean, category }];
  });
}

export type TagCategoryInput = Omit<CustomTagCategory, 'id' | 'hint'>;

function normalizeCategoryInput(input: TagCategoryInput): TagCategoryInput {
  return {
    label: input.label.trim().slice(0, 40),
    color: /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#635bff',
    bgColor: input.bgColor && (input.bgColor === 'transparent' || /^#[0-9a-fA-F]{6}$/.test(input.bgColor)) ? input.bgColor : undefined,
    borderColor: input.borderColor && (input.borderColor === 'transparent' || /^#[0-9a-fA-F]{6}$/.test(input.borderColor)) ? input.borderColor : undefined,
    icon: input.icon?.trim() || undefined,
    radius: input.radius && VALID_RADIUS.has(input.radius) ? input.radius : undefined,
    fontSize: input.fontSize && VALID_FONT.has(input.fontSize) ? input.fontSize : undefined,
  };
}

/** Cria uma categoria personalizada com estilo (cor, fundo, borda, ícone, arredondamento e tamanho). */
export async function createTagCategory(
  rawInput: TagCategoryInput,
  api: boolean,
): Promise<{ ok: true; category: CustomTagCategory } | { ok: false; error: string }> {
  const clean = normalizeCategoryInput(rawInput);
  if (!clean.label) return { ok: false, error: 'Informe um nome para a categoria.' };
  const duplicateBuiltIn = CATEGORY_ORDER.some((c) => tagKey(CATEGORY_META[c].label) === tagKey(clean.label));
  const duplicateCustom = customCategoriesStore.get().some((c) => tagKey(c.label) === tagKey(clean.label));
  if (duplicateBuiltIn || duplicateCustom) {
    return { ok: false, error: `Já existe uma categoria chamada "${clean.label}".` };
  }

  let id = makeCustomCategoryId(clean.label);
  if (customCategoriesStore.get().some((c) => c.id === id)) {
    id = `${id.slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
  }
  const created: CustomTagCategory = { id, ...clean };

  if (api) {
    try {
      const res = await apiFetch('/api/tag-categories', { method: 'POST', json: created });
      if (res.ok) {
        const cat = fromWireCategory((await res.json()) as WireCategory);
        customCategoriesStore.set((prev) => [...prev.filter((c) => c.id !== cat.id), cat]);
        return { ok: true, category: cat };
      }
      if (res.status !== 404 && res.status !== 405) {
        return { ok: false, error: await errorOf(res) };
      }
    } catch {
      /* segue com persistência local */
    }
  }

  customCategoriesStore.set((prev) => [...prev, created]);
  return { ok: true, category: created };
}

/** Atualiza nome e estilo de uma categoria personalizada existente. */
export async function updateTagCategory(
  id: string,
  rawInput: TagCategoryInput,
  api: boolean,
): Promise<{ ok: true; category: CustomTagCategory } | { ok: false; error: string }> {
  const clean = normalizeCategoryInput(rawInput);
  if (!clean.label) return { ok: false, error: 'Informe um nome para a categoria.' };
  const duplicateBuiltIn = CATEGORY_ORDER.some((c) => tagKey(CATEGORY_META[c].label) === tagKey(clean.label));
  const duplicateCustom = customCategoriesStore.get().some((c) => c.id !== id && tagKey(c.label) === tagKey(clean.label));
  if (duplicateBuiltIn || duplicateCustom) {
    return { ok: false, error: `Já existe uma categoria chamada "${clean.label}".` };
  }
  const next: CustomTagCategory = { id, ...clean };

  if (api) {
    try {
      const res = await apiFetch(`/api/tag-categories/${encodeURIComponent(id)}`, { method: 'PUT', json: next });
      if (res.ok) {
        const cat = fromWireCategory((await res.json()) as WireCategory);
        customCategoriesStore.set((prev) => prev.map((c) => (c.id === id ? cat : c)));
        return { ok: true, category: cat };
      }
      if (res.status !== 404 && res.status !== 405) {
        return { ok: false, error: await errorOf(res) };
      }
    } catch {
      /* segue com persistência local */
    }
  }

  customCategoriesStore.set((prev) => prev.map((c) => (c.id === id ? next : c)));
  return { ok: true, category: next };
}

/** Remove uma categoria personalizada e move as tags dela para Geral. */
export async function deleteTagCategory(id: string, api: boolean): Promise<string | null> {
  if (api) {
    try {
      const res = await apiFetch(`/api/tag-categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) return await errorOf(res);
    } catch {
      return 'A API não respondeu.';
    }
  }
  customCategoriesStore.set((prev) => prev.filter((c) => c.id !== id));
  catOverridesStore.set((prev) => {
    const next: Record<string, TagCategory> = {};
    for (const [k, v] of Object.entries(prev)) {
      if (v !== id) next[k] = v;
    }
    return next;
  });
  tagCatalogStore.set((prev) => prev.map((t) => (t.category === id ? { ...t, category: 'GENERAL' } : t)));
  return null;
}

/** Guarda a tag e sua categoria no catálogo. Devolve mensagem de erro, ou null quando deu certo. */
export async function saveTagCategory(name: string, category: TagCategory, api: boolean): Promise<string | null> {
  const cleanName = name.trim().slice(0, 40);
  if (!cleanName) return 'Informe o nome da tag.';
  const existing = tagCatalogStore.get().find((c) => tagKey(c.name) === tagKey(cleanName));

  if (!api) {
    setOverride(cleanName, category);
    upsertLocalCatalog(cleanName, category);
    return null;
  }

  let err = existing
    ? await attempt(`/api/tags/${encodeURIComponent(existing.id)}`, { method: 'PUT', json: { category } })
    : await attempt('/api/tags', { method: 'POST', json: { name: cleanName, category } });

  if (err && isCustomCategoryId(category) && err.toLowerCase().includes('categoria inválida')) {
    const fallbackErr = existing
      ? await attempt(`/api/tags/${encodeURIComponent(existing.id)}`, { method: 'PUT', json: { category: 'GENERAL' } })
      : await attempt('/api/tags', { method: 'POST', json: { name: cleanName, category: 'GENERAL' } });
    if (!fallbackErr) {
      setOverride(cleanName, category);
      upsertLocalCatalog(cleanName, category);
      await loadTagCatalog();
      return null;
    }
    err = fallbackErr;
  } else if (!err) {
    setOverride(cleanName, category);
    upsertLocalCatalog(cleanName, category);
    await loadTagCatalog();
    return null;
  }

  return err;
}

/** Tira a tag do catálogo (os registros que usam o texto continuam como estão). */
export async function removeCatalogTag(id: string, api: boolean): Promise<string | null> {
  const target = tagCatalogStore.get().find((c) => c.id === id);
  const dropOverride = () => {
    if (!target) return;
    const key = tagKey(target.name);
    catOverridesStore.set((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  if (!api) {
    dropOverride();
    tagCatalogStore.set((prev) => prev.filter((c) => c.id !== id));
    return null;
  }
  try {
    const res = await apiFetch(`/api/tags/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) return await errorOf(res);
    dropOverride();
    await loadTagCatalog();
    return null;
  } catch {
    return 'A API não respondeu.';
  }
}

/**
 * O catálogo completo (busca na API uma vez, quando o CRM está na API): a tabela Tag mais o que já se sabe por onde a tag
 * é usada. Tag de tarefa dos funis é "Tarefa"; a função de um stakeholder é "Função do contato".
 */
export function useTagCatalog(): CatalogTag[] {
  const [catalog] = useStore(tagCatalogStore);
  const [overrides] = useStore(catOverridesStore);
  const [pipelines] = useStore(pipelinesStore);
  const [tasks] = useStore(tasksStore);
  const [companies] = useStore(companiesStore);
  const mode = useCrmMode();
  useEffect(() => {
    if (mode === 'api' && !loaded) void loadTagCatalog();
  }, [mode]);
  return useMemo(() => {
    const withLocal = catalog.map((c) => {
      const over = overrides[tagKey(c.name)];
      return over ? { ...c, category: over } : c;
    });
    const extraCatalog = [...withLocal];
    for (const [key, cat] of Object.entries(overrides)) {
      if (!extraCatalog.some((c) => tagKey(c.name) === key)) {
        extraCatalog.push({ id: `local:${key}`, name: key, category: cat });
      }
    }
    const taskTagNames = [
      ...pipelines.flatMap((p) => p.taskTags),
      ...pipelines.flatMap((p) => p.requirements.map((r) => r.tag)),
      ...tasks.map((t) => t.tag),
    ];
    return withAuto(extraCatalog, taskTagNames, companies.flatMap((c) => c.stakeholders.map((s) => s.tag)));
  }, [catalog, overrides, pipelines, tasks, companies]);
}

export function useTagCategories(): CustomTagCategory[] {
  const [categories] = useStore(customCategoriesStore);
  const mode = useCrmMode();
  useEffect(() => {
    if (mode === 'api' && !categoriesLoaded) void loadTagCategories();
  }, [mode]);
  return categories;
}

/** Todas as tags conhecidas: catálogo, leads, pessoas, oportunidades, tarefas, contatos e extras. */
export function useKnownTags(extra: string[] = []): string[] {
  const catalog = useTagCatalog();
  const [leads] = useStore(leadsStore);
  const [people] = useStore(peopleStore);
  const [fromOpps] = useStore(usedTagsStore);
  const [tasks] = useStore(tasksStore);
  const [contactTags] = useStore(contactTagsStore);
  return knownTags(catalog, [
    ...leads.flatMap((l) => l.tags),
    ...people.flatMap((p) => p.tags),
    ...fromOpps,
    ...tasks.map((t) => t.tag),
    ...contactTags,
    ...extra,
  ]);
}

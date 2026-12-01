// Catálogo de tags: classifica o TEXTO das tags em categorias (Perfil do cliente, Evento, Tarefa, Função, Geral). A tag em si
// segue sendo texto nos registros; o catálogo (tabela Tag na API) só diz a que categoria cada texto pertence.
// Status (da tarefa), prioridade e origem NÃO são tags: são campos próprios (components/FieldBadge.tsx).
// Sem entrada no catálogo, vale um palpite por palavras conhecidas (suggestCategory) ou "Geral".
// Puro, sem React: testado em tests/tagCatalog.test.ts.

export type BuiltInTagCategory = 'PROFILE' | 'EVENT' | 'TASK' | 'ROLE' | 'GENERAL';
export type TagRadius = 'sm' | 'md' | 'lg' | 'pill';
export type TagFontSize = 'xs' | 'sm' | 'md';
export type CustomTagCategory = {
  id: string;
  label: string;
  color: string;
  bgColor?: string;
  borderColor?: string;
  icon?: string;
  radius?: TagRadius;
  fontSize?: TagFontSize;
  hint?: string;
};
export type TagCategory = BuiltInTagCategory | (string & {});

/** Ordem em que as categorias padrão aparecem nas listas. */
export const CATEGORY_ORDER: BuiltInTagCategory[] = ['PROFILE', 'EVENT', 'TASK', 'ROLE', 'GENERAL'];

export const CATEGORY_META: Record<BuiltInTagCategory, { label: string; hint: string }> = {
  PROFILE: { label: 'Perfil do cliente', hint: 'Que tipo de cliente é (B2B, B2C, Enterprise…)' },
  EVENT: { label: 'Evento', hint: 'Feira, webinar, congresso… onde o contato apareceu' },
  TASK: { label: 'Tarefa', hint: 'Tipo da tarefa (Comercial, Dados da empresa…)' },
  ROLE: { label: 'Função do contato', hint: 'O que a pessoa faz na empresa (Decisor, Financeiro…)' },
  GENERAL: { label: 'Geral', hint: 'Qualquer outra marcação' },
};

/** `auto`: não está na tabela Tag; vem de onde a tag já é usada (tags de tarefa dos funis, função dos stakeholders). */
export type CatalogTag = { id: string; name: string; category: TagCategory; auto?: boolean };

/** Chave de comparação: sem acento, sem maiúsculas, sem espaços nas pontas. "Indicação" = "indicacao". */
export const tagKey = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

export const isCustomCategoryId = (v: unknown): v is string => typeof v === 'string' && /^cat-[a-z0-9_-]{1,50}$/.test(v);

export function makeCustomCategoryId(label: string): string {
  const slug = tagKey(label).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return `cat-${slug || 'custom'}`;
}

const isBuiltInCategory = (v: unknown): v is BuiltInTagCategory => CATEGORY_ORDER.includes(v as BuiltInTagCategory);

export function asCategory(v: unknown): TagCategory {
  if (typeof v !== 'string') return 'GENERAL';
  const trimmed = v.trim();
  const upper = trimmed.toUpperCase();
  if (isBuiltInCategory(upper)) return upper;
  const lower = trimmed.toLowerCase();
  return isCustomCategoryId(lower) ? lower : 'GENERAL';
}

export function allCategoryIds(custom: CustomTagCategory[] = []): TagCategory[] {
  return [...CATEGORY_ORDER, ...custom.map((c) => c.id)];
}

export type CategoryMeta = {
  label: string;
  hint: string;
  color?: string;
  bgColor?: string;
  borderColor?: string;
  icon?: string;
  radius?: TagRadius;
  fontSize?: TagFontSize;
};

export function categoryMetaOf(cat: TagCategory, custom: CustomTagCategory[] = []): CategoryMeta {
  if (isBuiltInCategory(cat)) return CATEGORY_META[cat];
  const hit = custom.find((c) => c.id === cat);
  if (hit) {
    return {
      label: hit.label,
      hint: hit.hint ?? 'Categoria personalizada',
      color: hit.color,
      bgColor: hit.bgColor,
      borderColor: hit.borderColor,
      icon: hit.icon,
      radius: hit.radius,
      fontSize: hit.fontSize,
    };
  }
  return CATEGORY_META.GENERAL;
}

// Palpite quando a tag não está no catálogo. Perfil: a palavra inteira. Evento: a palavra aparece em qualquer lugar
// do nome ("Feira Agrishow", "Webinar de IA").
const PROFILE_WORDS = ['enterprise', 'b2b', 'b2c', 'b2b2c', 'pme', 'startup', 'smb', 'varejo', 'pessoa fisica', 'corporativo', 'mid-market', 'governo'];
const ROLE_WORDS = ['decisor', 'financeiro', 'tecnico', 'compras', 'stakeholder', 'contato padrao', 'juridico', 'diretor', 'gerente', 'influenciador', 'usuario', 'patrocinador'];
const EVENT_WORDS = ['evento', 'feira', 'webinar', 'congresso', 'workshop', 'meetup', 'palestra', 'summit', 'convencao', 'expo'];

export function suggestCategory(name: string): TagCategory {
  const k = tagKey(name);
  if (PROFILE_WORDS.includes(k)) return 'PROFILE';
  if (ROLE_WORDS.includes(k)) return 'ROLE';
  if (EVENT_WORDS.some((w) => k === w || k.split(/[\s\-_/]+/).includes(w))) return 'EVENT';
  return 'GENERAL';
}

/**
 * O catálogo completo: a tabela Tag (manda) mais o que a tag já diz por onde é usada. Tag de tarefa dos funis é TASK e a
 * função de um stakeholder é ROLE, sem ninguém ter que classificar. A tabela Tag vence quando as duas dizem algo.
 */
export function withAuto(server: CatalogTag[], taskTags: string[], roleTags: string[]): CatalogTag[] {
  const have = new Set(server.map((c) => tagKey(c.name)));
  const out = [...server];
  const add = (names: string[], category: TagCategory) => {
    for (const raw of names) {
      const name = raw.trim();
      const k = tagKey(name);
      if (!name || have.has(k)) continue;
      have.add(k);
      out.push({ id: `auto:${category}:${k}`, name, category, auto: true });
    }
  };
  add(taskTags, 'TASK');
  add(roleTags, 'ROLE');
  return out;
}

/** A categoria da tag: a do catálogo se existir; senão o palpite. */
export function categoryOf(name: string, catalog: CatalogTag[]): TagCategory {
  const k = tagKey(name);
  const hit = catalog.find((c) => tagKey(c.name) === k);
  return hit ? hit.category : suggestCategory(name);
}

/** Todos os nomes conhecidos, sem repetir (ignorando acento e caixa): os do catálogo + os usados nos registros. */
export function knownTags(catalog: CatalogTag[], used: string[]): string[] {
  const seen = new Map<string, string>();
  for (const n of [...catalog.map((c) => c.name), ...used]) {
    const name = n.trim();
    if (name && !seen.has(tagKey(name))) seen.set(tagKey(name), name);
  }
  return [...seen.values()];
}

export type TagGroup = { category: TagCategory; tags: string[] };

/** Agrupa por categoria (padrão + personalizadas), cada grupo em ordem alfabética; categoria vazia some. */
export function groupTags(names: string[], catalog: CatalogTag[], custom: CustomTagCategory[] = []): TagGroup[] {
  const by = new Map<TagCategory, string[]>();
  for (const n of names) {
    const c = categoryOf(n, catalog);
    by.set(c, [...(by.get(c) ?? []), n]);
  }
  const order = allCategoryIds(custom);
  const extra = [...by.keys()].filter((c) => !order.includes(c));
  return [...order, ...extra]
    .filter((c) => by.has(c))
    .map((c) => ({ category: c, tags: (by.get(c) as string[]).sort((a, b) => a.localeCompare(b, 'pt-BR')) }));
}

/** Filtra pelo texto da busca (no nome da tag ou no nome da categoria), sem acento e sem diferenciar maiúsculas. */
export function searchTags(names: string[], catalog: CatalogTag[], query: string, custom: CustomTagCategory[] = []): string[] {
  const q = tagKey(query);
  if (!q) return names;
  return names.filter((n) => tagKey(n).includes(q) || tagKey(categoryMetaOf(categoryOf(n, catalog), custom).label).includes(q));
}

/** Já existe uma tag com esse nome (ignorando acento e caixa)? Devolve o nome como está guardado. */
export const findTag = (names: string[], query: string): string | undefined => names.find((n) => tagKey(n) === tagKey(query));

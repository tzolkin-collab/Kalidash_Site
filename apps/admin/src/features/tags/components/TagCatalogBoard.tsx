import { useMemo, useState } from 'react';
import { FolderPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { pushErro, pushNotificacao } from '../../../shared/lib/notify';
import { CustomSelect, Field, PopupDialog } from '../../../shared/components/ui';
import { CATEGORY_ORDER, allCategoryIds, categoryMetaOf, categoryOf, groupTags, searchTags, tagKey } from '../lib/tagCatalog';
import type { BuiltInTagCategory, CatalogTag, CustomTagCategory, TagCategory } from '../lib/tagCatalog';
import { resolveTagIcon } from '../lib/tagIcons';
import { MAX_TAG_LENGTH } from '../lib/tags';
import { removeCatalogTag, saveTagCategory } from '../lib/tagSync';
import TagCategoryDialog from './TagCategoryDialog';
import TagChip from './TagChip';

type Props = {
  tags: string[];
  catalog: CatalogTag[];
  customCategories: CustomTagCategory[];
  usage?: Map<string, number>;
  loading?: boolean;
  compact?: boolean;
  onTagCreated?: (name: string, category: TagCategory) => void;
};

/**
 * Estúdio visual compartilhado de Tags e Categorias (usado tanto no painel Gerenciar tags quanto em Pipelines → Tags).
 */
export default function TagCatalogBoard({
  tags, catalog, customCategories, usage, loading = false, compact = false, onTagCreated,
}: Props) {
  const api = useCrmMode() === 'api';
  const categories = useMemo(() => allCategoryIds(customCategories), [customCategories]);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<TagCategory>('GENERAL');
  const [creatingTag, setCreatingTag] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [modalTagName, setModalTagName] = useState('');
  const [modalTagCat, setModalTagCat] = useState<TagCategory>('GENERAL');
  const [modalTagErr, setModalTagErr] = useState('');
  const [catModal, setCatModal] = useState<{ mode: 'create' } | { mode: 'edit'; category: CustomTagCategory } | null>(null);

  const countByCat = useMemo(() => {
    const m = new Map<TagCategory, number>();
    for (const name of tags) {
      const c = categoryOf(name, catalog);
      m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [tags, catalog]);

  const visibleGroups = useMemo(() => {
    const searched = searchTags(tags, catalog, search, customCategories);
    const scoped = catFilter === 'ALL' ? searched : searched.filter((n) => categoryOf(n, catalog) === catFilter);
    return groupTags(scoped, catalog, customCategories);
  }, [tags, catalog, search, customCategories, catFilter]);

  const createTag = async (rawName: string, category: TagCategory, fromModal = false): Promise<boolean> => {
    const clean = rawName.trim().slice(0, MAX_TAG_LENGTH);
    if (!clean || creatingTag) return false;
    setCreatingTag(true);
    try {
      const err = await saveTagCategory(clean, category, api);
      if (err) {
        if (fromModal) setModalTagErr(err);
        pushErro('Não foi possível criar a tag', err);
        return false;
      }
      onTagCreated?.(clean, category);
      pushNotificacao('Tag criada', `"${clean}" salva em ${categoryMetaOf(category, customCategories).label}.`);
      return true;
    } finally {
      setCreatingTag(false);
    }
  };

  const handleInlineCreateTag = async () => {
    if (!newName.trim()) {
      setModalTagName('');
      setModalTagCat(newCat);
      setModalTagErr('');
      setTagModalOpen(true);
      return;
    }
    if (await createTag(newName, newCat)) setNewName('');
  };

  const handleModalCreateTag = async () => {
    if (!modalTagName.trim()) return;
    setModalTagErr('');
    if (await createTag(modalTagName, modalTagCat, true)) {
      setModalTagName('');
      setTagModalOpen(false);
    }
  };

  const handleCategoryChange = async (name: string, nextCat: TagCategory) => {
    const err = await saveTagCategory(name, nextCat, api);
    if (err) pushErro('Não foi possível alterar a categoria', `${err} Vale só nesta sessão.`);
  };

  const handleRemoveTag = async (id: string, name: string) => {
    const err = await removeCatalogTag(id, api);
    if (err) pushErro('Não foi possível remover a tag do catálogo', err);
    else pushNotificacao('Tag removida do catálogo', `"${name}" saiu do catálogo.`);
  };

  return (
    <div className={`tag-studio ${compact ? 'is-compact' : ''}`}>
      <div className="tag-studio-composer">
        <div className="tag-studio-inputs">
          <input
            className="input"
            value={newName}
            maxLength={MAX_TAG_LENGTH}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && newName.trim()) { e.preventDefault(); void handleInlineCreateTag(); } }}
            placeholder="Digite o nome da nova tag…"
            aria-label="Nome da nova tag"
          />
          <CustomSelect
            className="select-sm"
            value={newCat}
            onChange={(e) => setNewCat(e.target.value as TagCategory)}
            aria-label="Categoria da nova tag"
          >
            {categories.map((c) => <option key={c} value={c}>{categoryMetaOf(c, customCategories).label}</option>)}
          </CustomSelect>
          <button type="button" className="btn btn-solid btn-sm" disabled={creatingTag} onClick={() => void handleInlineCreateTag()}>
            <Plus size={14} /> Criar tag
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setCatModal({ mode: 'create' })}>
            <FolderPlus size={14} /> Nova categoria
          </button>
        </div>
      </div>

      <div className="tag-studio-controls">
        <div className="tag-studio-cats" role="tablist" aria-label="Filtrar por categoria">
          <button
            type="button"
            role="tab"
            aria-selected={catFilter === 'ALL'}
            className={`tag-studio-cat-pill ${catFilter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setCatFilter('ALL')}
          >
            <span>Todas</span>
            <span className="tab-count">{tags.length}</span>
          </button>
          {categories.map((catId) => {
            const meta = categoryMetaOf(catId, customCategories);
            const custom = customCategories.find((c) => c.id === catId);
            const isBuiltIn = CATEGORY_ORDER.includes(catId as BuiltInTagCategory);
            const CustomIcon = !isBuiltIn && meta.icon !== 'none' ? resolveTagIcon(meta.icon) : null;
            const count = countByCat.get(catId) ?? 0;
            const active = catFilter === catId;
            return (
              <div key={catId} className={`tag-studio-cat-wrap ${active ? 'is-active' : ''}`}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className="tag-studio-cat-pill"
                  onClick={() => setCatFilter(active ? 'ALL' : catId)}
                  title={meta.hint}
                >
                  {custom && (
                    CustomIcon
                      ? <CustomIcon size={12} style={{ color: custom.color }} aria-hidden="true" />
                      : <span className="tag-studio-cat-dot" style={{ background: custom.color }} aria-hidden="true" />
                  )}
                  <span>{meta.label}</span>
                  <span className="tab-count">{count}</span>
                </button>
                {custom && (
                  <button
                    type="button"
                    className="tag-studio-cat-edit"
                    onClick={() => setCatModal({ mode: 'edit', category: custom })}
                    aria-label={`Editar estilo de ${custom.label}`}
                    title="Editar ícone e estilo"
                  >
                    <Pencil size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <label className="tmg-search">
          <Search size={14} aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar tag ou categoria…" aria-label="Buscar tag ou categoria" />
        </label>
      </div>

      {!api && <p className="text-xs text-muted" style={{ margin: 0 }}>Modo de exemplo: tags e categorias ficam salvos neste navegador.</p>}

      {loading && tags.length === 0 ? (
        <p className="text-sm text-muted" style={{ margin: 0 }}>Carregando…</p>
      ) : visibleGroups.length === 0 ? (
        <div className="tag-studio-empty">
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            {search || catFilter !== 'ALL' ? 'Nenhuma tag encontrada para esse filtro.' : 'Ainda não há tags cadastradas.'}
          </p>
          {catFilter !== 'ALL' && (
            <button type="button" className="btn btn-sm" onClick={() => setCatFilter('ALL')}>Mostrar todas</button>
          )}
        </div>
      ) : (
        <div className="tag-studio-groups">
          {visibleGroups.map((g) => {
            const meta = categoryMetaOf(g.category, customCategories);
            const custom = customCategories.find((c) => c.id === g.category);
            const CustomIcon = custom && meta.icon !== 'none' ? resolveTagIcon(meta.icon) : null;
            return (
              <section key={g.category} className="tag-studio-group" aria-label={meta.label}>
                <header className="tag-studio-group-head">
                  <div className="tag-studio-group-title">
                    {CustomIcon ? (
                      <CustomIcon size={14} style={{ color: custom?.color }} aria-hidden="true" />
                    ) : custom ? (
                      <span className="tag-studio-cat-dot" style={{ background: custom.color }} aria-hidden="true" />
                    ) : null}
                    <strong>{meta.label}</strong>
                    <span className="tab-count">{g.tags.length}</span>
                    <span className="text-xs text-muted tag-studio-group-hint">{meta.hint}</span>
                  </div>
                  {custom && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setCatModal({ mode: 'edit', category: custom })}
                    >
                      <Pencil size={12} /> Estilo
                    </button>
                  )}
                </header>
                <ul className="tag-studio-list">
                  {g.tags.map((name) => {
                    const n = usage?.get(tagKey(name)) ?? 0;
                    const entry = catalog.find((c) => tagKey(c.name) === tagKey(name) && !c.auto && !c.id.startsWith('local:'));
                    return (
                      <li key={name} className="tag-studio-row">
                        <div className="tag-studio-cell">
                          <TagChip name={name} category={g.category} />
                        </div>
                        {usage && (
                          <span
                            className="tmg-use"
                            title={n === 0 ? 'Sem uso' : `Usada ${n} ${n === 1 ? 'vez' : 'vezes'}`}
                          >
                            {n === 0 ? 'Sem uso' : `${n} ${n === 1 ? 'uso' : 'usos'}`}
                          </span>
                        )}
                        <div className="tag-studio-actions">
                          <CustomSelect
                            className="select-sm align-end tmg-cat-select"
                            aria-label={`Categoria de “${name}”`}
                            value={categoryOf(name, catalog)}
                            onChange={(e) => void handleCategoryChange(name, e.target.value as TagCategory)}
                          >
                            {categories.map((c) => <option key={c} value={c}>{categoryMetaOf(c, customCategories).label}</option>)}
                          </CustomSelect>
                          {entry ? (
                            <button
                              type="button"
                              className="icon-btn bare"
                              onClick={() => void handleRemoveTag(entry.id, name)}
                              aria-label={`Remover “${name}” do catálogo`}
                              title="Remover do catálogo"
                            >
                              <Trash2 size={13} />
                            </button>
                          ) : <span className="tag-studio-spacer" />}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {tagModalOpen && (
        <PopupDialog
          eyebrow="NOVA TAG"
          tone="accent"
          title="Criar tag"
          description="Escolha o nome e a categoria. A prévia mostra exatamente como a tag aparece no CRM."
          onClose={() => { if (!creatingTag) setTagModalOpen(false); }}
          footer={
            <>
              <button type="button" className="btn" disabled={creatingTag} onClick={() => setTagModalOpen(false)}>Cancelar</button>
              <button type="button" className="btn btn-solid" disabled={!modalTagName.trim() || creatingTag} onClick={() => void handleModalCreateTag()}>
                <Plus size={14} /> {creatingTag ? 'Criando…' : 'Criar tag'}
              </button>
            </>
          }
        >
          <div className="form-stack">
            <div className="tcat-preview-stage" aria-label="Pré-visualização ao vivo">
              <span className="text-xs text-muted">Prévia:</span>
              <TagChip name={modalTagName.trim() || 'Exemplo de tag'} category={modalTagCat} />
            </div>

            <Field label="Nome da tag">
              <input
                autoFocus
                className="input"
                value={modalTagName}
                maxLength={MAX_TAG_LENGTH}
                onChange={(e) => setModalTagName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && modalTagName.trim()) { e.preventDefault(); void handleModalCreateTag(); } }}
                placeholder="Ex.: Cliente VIP, Retorno, Enterprise…"
              />
            </Field>

            <Field label="Categoria">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <CustomSelect
                  value={modalTagCat}
                  onChange={(e) => setModalTagCat(e.target.value as TagCategory)}
                  aria-label="Categoria da tag"
                >
                  {categories.map((c) => <option key={c} value={c}>{categoryMetaOf(c, customCategories).label}</option>)}
                </CustomSelect>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setTagModalOpen(false);
                    setCatModal({ mode: 'create' });
                  }}
                >
                  <FolderPlus size={14} /> Nova categoria
                </button>
              </div>
            </Field>

            {modalTagErr && <p className="text-sm" role="alert" style={{ margin: 0, color: '#ef4444' }}>{modalTagErr}</p>}
          </div>
        </PopupDialog>
      )}

      {catModal && (
        <TagCategoryDialog
          category={catModal.mode === 'edit' ? catModal.category : null}
          onClose={() => setCatModal(null)}
          onSaved={(saved) => {
            setNewCat(saved.id);
            setModalTagCat(saved.id);
          }}
          onDeleted={(deletedId) => {
            if (newCat === deletedId) setNewCat('GENERAL');
            if (modalTagCat === deletedId) setModalTagCat('GENERAL');
            if (catFilter === deletedId) setCatFilter('ALL');
          }}
        />
      )}
    </div>
  );
}

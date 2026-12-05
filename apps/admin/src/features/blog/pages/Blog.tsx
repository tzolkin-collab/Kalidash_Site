import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { filterSuggestionItems } from '@blocknote/core';
import type { PartialBlock } from '@blocknote/core';
import { ArticleCardsContext, blogSchema, CARD_TYPE, CTA_TYPE, FORM_TYPE, RICH_HTML_RE, SPLIT_MEDIA_TYPE, TWO_COLUMNS_TYPE, syncCards } from './articleCardBlock';
import { guideSlashItems } from './guideBlocks';
import { pt as blockNoteLocalePt } from '@blocknote/core/locales';
import '@blocknote/mantine/style.css';
import '@blocknote/core/fonts/inter.css';
import { AlertTriangle, Plus, Star, Trash2, ImagePlus, Divide, Globe, Tag, Link2, Clock, Columns, Crop, Layout, ArrowUp, ArrowDown, Eye, EyeOff, Edit2, Gift, Mail, MousePointerClick } from 'lucide-react';
import { ImageEditor } from '../../../shared/components/ImageEditor';
import { ImageDropZone } from '../../../shared/components/ImageDropZone';
import { COVER_GUIDES, COVER_MIN_WIDTH, COVER_PRESETS } from '../../../shared/lib/imagePresets';
import { useImagePicker } from '../../../shared/lib/useImagePicker';
import { FormattingToolbarWithCrop } from './ImageCropToolbar';
import type { Article, BlogCategory } from '../../../shared/domain';
import { formatDate } from '../../../shared/lib/format';
import { createArticle, deleteArticle, listArticles, updateArticle, uploadImageNotifying, getBlogSettings, updateBlogSettings, checkSlugAvailable, listBlogCategories, createBlogCategory, updateBlogCategory, deleteBlogCategory, reorderBlogCategories } from '../lib/blog';
import type { ArticleInput, BlogSettings, BlogCategoryInput } from '../lib/blog';
import { teamStore } from '../../access/mocks/team';
import { listMaterials } from '../../materials/lib/materials';
import type { Material } from '../../materials/lib/materials';
import { BlogTextsPanel } from '../components/BlogTextsPanel';
import { EmptyState, ErrorBanner, Field, Page, PageHeader, Pagination, PopupDialog, SearchBox, Tabs } from '../../../shared/components/ui';
import { useStore } from '../../../shared/lib/store';
import { usePaged } from '../../../shared/lib/usePaged';
import { useShell } from '../../../shared/lib/shell';
import { resolveAssetUrl } from '../../../shared/lib/site';
import { PreviewFrame } from '../../../shared/components/PreviewFrame';
import type { PreviewFocus } from '../../../shared/components/PreviewFrame';
import GalleryEditor from './GalleryEditor';
import { useLeaveGuard } from '../../../shared/lib/router';
import { oneLine } from '../lib/text';
import { StatusBadge, LabelBadge } from '../../../shared/components/badges';

type Filter = 'SETTINGS' | 'TEXTS' | 'CATEGORIES' | 'ALL' | 'PUBLISHED' | 'DRAFT';

const blank = (authorName: string): Article => ({
  id: 'novo', title: '', slug: '', excerpt: '', body: '', coverImagePos: 50, featured: false, published: false,
  authorName, categories: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

export default function Blog({ postId }: { postId?: string }) {
  const [team] = useStore(teamStore);
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [blogCategories, setBlogCategories] = useState<BlogCategory[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const shell = useShell();

  const reload = () => {
    listArticles()
      .then((list) => { setArticles(list); setLoadError(null); })
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Não foi possível falar com a API.'));
    listBlogCategories()
      .then(setBlogCategories)
      .catch(() => undefined);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, []);

  const contentArticles = useMemo(() => articles?.filter((a) => a.slug !== 'blog-global'), [articles]);

  const counts = useMemo(() => ({
    ALL: contentArticles?.length ?? 0,
    PUBLISHED: contentArticles?.filter((a) => a.published).length ?? 0,
    DRAFT: contentArticles?.filter((a) => !a.published).length ?? 0,
  }), [contentArticles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (contentArticles ?? [])
      .filter((a) => {
        if (filter === 'PUBLISHED' && !a.published) return false;
        if (filter === 'DRAFT' && a.published) return false;
        if (categoryFilter !== 'ALL' && !a.categories.some((c) => c.toLowerCase() === categoryFilter.toLowerCase())) return false;
        if (q && !`${a.title} ${a.slug} ${a.categories.join(' ')}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [contentArticles, filter, categoryFilter, search]);

  const paged = usePaged(filtered, 10);

  const editing = postId && postId !== 'novo'
    ? articles?.find((a) => a.id === postId)
    : postId === 'novo' ? blank(team[0]?.name ?? 'Equipe') : undefined;

  if (postId && postId !== 'novo' && articles && !editing) {
    return (
      <Page>
        <PageHeader title="Artigo não encontrado" back={{ label: 'Blog', to: '/blog' }} />
        <EmptyState title="Este artigo não existe mais">Pode ter sido excluído. Volte pro Blog e escolha outro.</EmptyState>
      </Page>
    );
  }

  if (postId && !editing) {
    // Veio direto pra edição (link salvo, refresh) antes da lista carregar, ou postId === 'novo'
    // esperando o nome de autor padrão — ambos resolvem no próximo render.
    return <Page><PageHeader title="Carregando…" /></Page>;
  }

  if (editing) {
    if (editing.slug === 'blog-global') {
      return (
        <GalleryEditor
          key={editing.id}
          article={editing}
          articles={articles ?? []}
          blogCategories={blogCategories}
          onCategoriesChange={setBlogCategories}
          onBack={() => shell.navigate('/blog')}
          onSaved={(saved) => {
            setArticles((prev) => (prev ?? []).map((a) => (a.id === saved.id ? saved : a)));
          }}
        />
      );
    }

    return (
      <ArticleEditor
        key={editing.id}
        article={editing}
        isNew={editing.id === 'novo'}
        otherArticles={(articles ?? []).filter((a) => a.id !== editing.id)}
        blogCategories={blogCategories}
        onCategoriesChange={setBlogCategories}
        onBack={() => shell.navigate('/blog')}
        onSaved={(saved, isNew) => {
          setArticles((prev) => {
            const list = prev ?? [];
            return isNew ? [saved, ...list] : list.map((a) => (a.id === saved.id ? saved : a));
          });
          if (isNew) shell.navigate(`/blog/${saved.id}`);
        }}
        onDeleted={(id) => {
          setArticles((prev) => (prev ?? []).filter((a) => a.id !== id));
          shell.navigate('/blog');
        }}
      />
    );
  }

  return (
    <Page>
      <PageHeader
        title="Blog"
        subtitle="Escreva e publique os artigos do site. O site regenera as páginas sozinho (ISR), sem precisar de novo deploy."
        actions={<button type="button" className="btn btn-solid" onClick={() => shell.navigate('/blog/novo')}><Plus size={14} /> Novo artigo</button>}
      />

      {loadError && <ErrorBanner title="Os artigos não carregaram do servidor." onRetry={reload}>Confira a conexão e tente de novo.</ErrorBanner>}

      {articles === null && !loadError ? (
        <EmptyState title="Carregando artigos…" />
      ) : (
        <>
          <Tabs
            tabs={[
              { id: 'SETTINGS' as Filter, label: 'Galeria principal' },
              { id: 'TEXTS' as Filter, label: 'Textos e blocos' },
              { id: 'CATEGORIES' as Filter, label: 'Categorias', count: blogCategories.length },
              { id: 'ALL' as Filter, label: 'Todos', count: counts.ALL },
              { id: 'PUBLISHED' as Filter, label: 'Publicados', count: counts.PUBLISHED },
              { id: 'DRAFT' as Filter, label: 'Rascunhos', count: counts.DRAFT }
            ]}
            value={filter}
            onChange={setFilter}
          />
          {filter !== 'SETTINGS' && filter !== 'TEXTS' && filter !== 'CATEGORIES' && (
            <div className="toolbar" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <SearchBox value={search} onChange={setSearch} placeholder="Buscar por título, endereço ou categoria…" />
              {blogCategories.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className={`btn btn-xs ${categoryFilter === 'ALL' ? 'btn-solid' : ''}`}
                    onClick={() => setCategoryFilter('ALL')}
                  >
                    Todas as categorias
                  </button>
                  {blogCategories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`btn btn-xs ${categoryFilter.toLowerCase() === c.name.toLowerCase() ? 'btn-solid' : ''}`}
                      onClick={() => setCategoryFilter(c.name)}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {filter === 'TEXTS' ? (
            <BlogTextsPanel canEdit />
          ) : filter === 'CATEGORIES' ? (
            <BlogCategoriesManager
              categories={blogCategories}
              articles={contentArticles ?? []}
              onChange={(next) => { setBlogCategories(next); reload(); }}
            />
          ) : filter === 'SETTINGS' ? (
            <div className="table-card" style={{ padding: '64px 24px', textAlign: 'center' }}>
              <div style={{ maxWidth: '400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px', alignItems: 'center' }}>
                <h3 className="text-display-md">Página Inicial do Blog</h3>
                <p className="text-body-lg text-muted">A "Galeria principal" é o espaço inicial do seu blog. Use o editor completo para formatar o texto, inserir imagens e ajustar o layout livremente antes da lista de artigos.</p>
                <button type="button" className="btn btn-solid" onClick={() => {
                  const globalArticle = articles?.find(a => a.slug === 'blog-global');
                  if (globalArticle) shell.navigate(`/blog/${globalArticle.id}`);
                  else shell.navigate('/blog/novo'); // fallback
                }}>
                  Editar Galeria Principal
                </button>
              </div>
            </div>
          ) : (
            <div className="table-card">
              <div className="table-scroll">
                <table className="data-table data-table-cards">
                  <thead><tr><th>Artigo</th><th>Status</th><th>Autor</th><th>Categorias</th><th>Atualizado</th></tr></thead>
                  <tbody>
                    {paged.rows.map((a) => (
                      <tr key={a.id} className="clickable" onClick={() => shell.navigate(`/blog/${a.id}`)}>
                        <td className="cell-block" data-label="Artigo">
                          <div className="cell-stack">
                            <span className="cell-primary">{a.featured && <Star size={12} style={{ verticalAlign: '-1px', marginRight: '4px', color: '#eab308', fill: '#eab308' }} />}{a.title || 'Sem título'}</span>
                            <span className="text-xs text-muted mono">/blog/{a.slug || '…'}</span>
                          </div>
                        </td>
                        <td data-label="Status"><StatusBadge tone={a.published ? 'success' : 'neutral'}>{a.published ? 'Publicado' : 'Rascunho'}</StatusBadge></td>
                        <td data-label="Autor" style={{ whiteSpace: 'nowrap' }}>{a.authorName}</td>
                        <td data-label="Categorias"><div className="tag-row">{a.categories.map((t) => <LabelBadge key={t}>{t}</LabelBadge>)}</div></td>
                        <td className="text-muted" data-label="Atualizado">{formatDate(a.updatedAt)}</td>
                      </tr>
                    ))}
                    {filtered.length === 0 && <tr><td colSpan={5}><EmptyState title="Nenhum artigo">{articles?.length ? 'Ajuste o filtro.' : 'Comece um artigo novo.'}</EmptyState></td></tr>}
                  </tbody>
                </table>
              </div>
              <Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />
            </div>
          )}
        </>
      )}
    </Page>
  );
}

export function BlogSettingsForm() {
  const [settings, setSettings] = useState<BlogSettings | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getBlogSettings().then(setSettings).catch(e => setError(e.message));
  }, []);

  if (!settings) return <div style={{ padding: '24px' }}>{error || 'Carregando...'}</div>;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await updateBlogSettings(settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="stack">
      {error && <div className="task-callout" style={{ borderColor: '#ef4444' }}>{error}</div>}
      <Field label="Pre-título">
        <input type="text" className="input" value={settings.preTitle} onChange={e => setSettings({ ...settings, preTitle: e.target.value })} required />
      </Field>
      <Field label="Título (Parte 1)">
        <input type="text" className="input" value={settings.titlePrefix} onChange={e => setSettings({ ...settings, titlePrefix: e.target.value })} required />
      </Field>
      <Field label="Título (Destaque)">
        <input type="text" className="input" value={settings.titleSpan} onChange={e => setSettings({ ...settings, titleSpan: e.target.value })} required />
      </Field>
      <Field label="Descrição">
        <textarea className="input" rows={3} value={settings.description} onChange={e => setSettings({ ...settings, description: e.target.value })} required />
      </Field>
      <div style={{ marginTop: '16px' }}>
        <button type="submit" className="btn btn-solid" disabled={saving}>
          {saving ? 'Salvando...' : saved ? 'Salvo!' : 'Salvar configurações'}
        </button>
      </div>
    </form>
  );
}


function BlogCategoriesManager({
  categories,
  articles,
  onChange,
}: {
  categories: BlogCategory[];
  articles: Article[];
  onChange: (next: BlogCategory[]) => void;
}) {
  const [editing, setEditing] = useState<BlogCategory | null>(null);
  const [isNewModal, setIsNewModal] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [hidden, setHidden] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogCategory | null>(null);

  const openNew = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setDescription('');
    setSeoTitle('');
    setSeoDescription('');
    setHidden(false);
    setError(null);
    setIsNewModal(true);
  };

  const openEdit = (cat: BlogCategory) => {
    setEditing(cat);
    setName(cat.name);
    setSlug(cat.slug);
    setDescription(cat.description || '');
    setSeoTitle(cat.seoTitle || '');
    setSeoDescription(cat.seoDescription || '');
    setHidden(cat.hidden);
    setError(null);
    setIsNewModal(false);
  };

  const closeModal = () => {
    setEditing(null);
    setIsNewModal(false);
    setError(null);
  };

  const countFor = (catName: string) =>
    articles.filter((a) => a.categories.some((c) => c.toLowerCase() === catName.toLowerCase())).length;

  const saveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    const input: BlogCategoryInput = {
      name: name.trim(),
      slug: slug.trim() || clientSlugify(name.trim()),
      description: description.trim(),
      hidden,
      sortOrder: editing ? editing.sortOrder : categories.length,
      seoTitle: seoTitle.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
    };
    try {
      if (editing) {
        const updated = await updateBlogCategory(editing.id, input);
        onChange(categories.map((c) => (c.id === updated.id ? updated : c)));
      } else {
        const created = await createBlogCategory(input);
        onChange([...categories, created]);
      }
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a categoria.');
    } finally {
      setSaving(false);
    }
  };

  const move = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    const withOrder = next.map((c, idx) => ({ ...c, sortOrder: idx }));
    onChange(withOrder);
    try {
      await reorderBlogCategories(withOrder.map((c) => c.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a ordem.');
    }
  };

  const toggleHidden = async (cat: BlogCategory) => {
    try {
      const updated = await updateBlogCategory(cat.id, { ...cat, hidden: !cat.hidden });
      onChange(categories.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar visibilidade.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteBlogCategory(deleteTarget.id);
      onChange(categories.filter((c) => c.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  };

  // Categorias usadas nos artigos mas ainda não cadastradas oficialmente
  const unmanagedTags = useMemo(() => {
    const known = new Set(categories.map((c) => c.name.toLowerCase()));
    const extra = new Map<string, number>();
    for (const a of articles) {
      for (const t of a.categories) {
        const clean = t.trim();
        if (!clean || known.has(clean.toLowerCase())) continue;
        extra.set(clean, (extra.get(clean) ?? 0) + 1);
      }
    }
    return [...extra.entries()];
  }, [categories, articles]);

  const promoteTag = async (tagName: string) => {
    try {
      const created = await createBlogCategory({
        name: tagName,
        slug: clientSlugify(tagName),
        description: `Conteúdos e publicações sobre ${tagName} na Kalidash.`,
        sortOrder: categories.length,
        hidden: false,
      });
      onChange([...categories, created]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível cadastrar a categoria.');
    }
  };

  return (
    <div className="stack" style={{ gap: '16px' }}>
      <div className="table-card" style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>Categorias de postagem (/blog)</h3>
          <p className="text-xs text-muted" style={{ margin: '4px 0 0' }}>
            Defina as categorias (ex.: <strong>Cases</strong>, <strong>Posts</strong>), a ordem dos botões no topo do <code className="mono">/blog</code> e as páginas com SEO próprio (<code className="mono">/blog/categoria/cases</code>).
          </p>
        </div>
        <button type="button" className="btn btn-solid" onClick={openNew}>
          <Plus size={14} /> Nova categoria
        </button>
      </div>

      {error && (
        <div className="task-callout" role="alert" style={{ borderColor: '#ef4444' }}>
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '80px' }}>Ordem</th>
                <th>Categoria</th>
                <th>Página SEO</th>
                <th>Descrição</th>
                <th>Artigos</th>
                <th>Filtro no /blog</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat, idx) => (
                <tr key={cat.id}>
                  <td data-label="Ordem">
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={idx === 0}
                        onClick={() => move(idx, -1)}
                        title="Subir posição no filtro"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={idx === categories.length - 1}
                        onClick={() => move(idx, 1)}
                        title="Descer posição no filtro"
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  </td>
                  <td data-label="Categoria">
                    <strong>{cat.name}</strong>
                  </td>
                  <td data-label="Página SEO">
                    <span className="text-xs mono text-muted">/blog/categoria/{cat.slug}</span>
                  </td>
                  <td data-label="Descrição" style={{ maxWidth: '320px' }}>
                    <span className="text-xs text-muted">{cat.description || '—'}</span>
                  </td>
                  <td data-label="Artigos">
                    <LabelBadge tone="neutral">{countFor(cat.name)}</LabelBadge>
                  </td>
                  <td data-label="Filtro no /blog">
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => toggleHidden(cat)}
                      title={cat.hidden ? 'Clique para mostrar na barra do /blog' : 'Clique para ocultar da barra do /blog'}
                    >
                      {cat.hidden ? <><EyeOff size={12} /> Oculta</> : <><Eye size={12} /> Visível</>}
                    </button>
                  </td>
                  <td data-label="Ações" style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      <button type="button" className="btn btn-xs" onClick={() => openEdit(cat)}>
                        <Edit2 size={12} /> Editar
                      </button>
                      <button type="button" className="btn btn-xs btn-danger" onClick={() => setDeleteTarget(cat)}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {categories.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState title="Nenhuma categoria cadastrada">
                      Crie categorias como Cases e Posts para organizar o blog.
                    </EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {unmanagedTags.length > 0 && (
        <div className="table-card" style={{ padding: '16px 24px' }}>
          <div className="text-xs text-muted" style={{ marginBottom: '10px' }}>
            <strong>Tags usadas em artigos que ainda não estão no cadastro oficial:</strong> clique para transformar em categoria gerenciada (ou ocultá-la depois).
          </div>
          <div className="tag-row" style={{ gap: '8px', flexWrap: 'wrap' }}>
            {unmanagedTags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                className="btn btn-xs"
                onClick={() => promoteTag(tag)}
                title="Adicionar ao cadastro de categorias"
              >
                <Plus size={11} /> {tag} ({count})
              </button>
            ))}
          </div>
        </div>
      )}

      {(isNewModal || editing) && (
        <PopupDialog
          eyebrow="CATEGORIA DO BLOG"
          title={editing ? `Editar "${editing.name}"` : 'Nova categoria'}
          description="Ao renomear uma categoria existente, os artigos que usavam o nome antigo são atualizados automaticamente."
          onClose={closeModal}
          footer={
            <>
              <button type="button" className="btn" onClick={closeModal}>Cancelar</button>
              <button type="button" className="btn btn-solid" disabled={!name.trim() || saving} onClick={saveModal}>
                {saving ? 'Salvando…' : 'Salvar categoria'}
              </button>
            </>
          }
        >
          <form onSubmit={saveModal} className="form-stack">
            <Field label="Nome da categoria" hint="Ex.: Cases, Posts, Guias">
              <input
                className="input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editing && !slug) setSlug(clientSlugify(e.target.value));
                }}
                placeholder="Ex.: Cases"
                required
              />
            </Field>
            <Field label="Endereço (slug)" hint={`Página própria: /blog/categoria/${slug || clientSlugify(name) || '…'}`}>
              <input
                className="input mono"
                value={slug}
                onChange={(e) => setSlug(clientSlugify(e.target.value))}
                placeholder={clientSlugify(name) || 'cases'}
              />
            </Field>
            <Field label="Descrição da categoria" hint="Aparece no topo da página /blog/categoria/[slug] e como resumo no Google">
              <textarea
                className="textarea"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Estudos de caso e resultados reais de implementação de IA..."
              />
            </Field>
            <Field label="Título SEO (opcional)" hint="Se vazio, usa '<Nome> — Blog Kalidash'">
              <input
                className="input"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder={`${name || 'Categoria'} — Blog Kalidash`}
              />
            </Field>
            <Field label="Visibilidade na barra do /blog">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={!hidden}
                  onChange={(e) => setHidden(!e.target.checked)}
                />
                <span>Mostrar botão desta categoria na barra de filtros do /blog</span>
              </label>
            </Field>
          </form>
        </PopupDialog>
      )}

      {deleteTarget && (
        <PopupDialog
          eyebrow="EXCLUIR CATEGORIA"
          tone="danger"
          title={`Excluir "${deleteTarget.name}"?`}
          description="A categoria sai do cadastro oficial. Os artigos não são apagados."
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setDeleteTarget(null)}>Cancelar</button>
              <button type="button" className="btn btn-danger" onClick={confirmDelete}>Excluir</button>
            </>
          }
        />
      )}
    </div>
  );
}

function clientSlugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/* ------------------------------ Editor ------------------------------ */

// O banner "Material gratuito" é a seção .gate do HTML do artigo (o site troca o formulário dela pelo cadastro).
const GATE_RE = /<section\b[^>]*class=["'][^"']*\bgate\b/i;
// HTML que o editor de blocos não mantém: os guias longos trazem calculadora, checklist, sumário, cartões e o bloco
// de material em marcação própria (o site desenha em article.module.css e ArticleEnhancer). Converter para blocos
// apaga tudo isso, então o corpo desses artigos só é regravado se a pessoa mexer no texto (ver keepBody). A expressão
// (RICH_HTML_RE) fica em articleCardBlock.tsx, porque o editor de Materiais usa a mesma proteção.

// Escolha do material que o banner entrega. Só materiais publicados abrem no site; rascunho fica marcado.
function MaterialBannerDialog({ value, materials, error, hasBanner, onChange, onClose }: {
  value: string; materials: Material[] | null; error: string | null; hasBanner: boolean;
  onChange: (slug: string) => void; onClose: () => void;
}) {
  const chosen = materials?.find((m) => m.slug === value);
  return (
    <PopupDialog
      eyebrow="BANNER MATERIAL GRATUITO"
      title="Material do banner"
      description="Quem deixa nome e e-mail no banner entra na lista da newsletter e recebe um link que abre o material na hora, sem pedir código: os dados já foram coletados."
      onClose={onClose}
      footer={<button type="button" className="btn btn-solid" onClick={onClose}>Concluído</button>}
    >
      <div className="form-stack">
        {!hasBanner && (
          <p className="field-hint" role="status">
            <AlertTriangle size={13} style={{ verticalAlign: '-2px' }} /> Este artigo ainda não tem o bloco "Material gratuito". A escolha vale quando ele entrar no texto.
          </p>
        )}
        {error && <ErrorBanner title="Não deu para listar os materiais">{error}</ErrorBanner>}
        <Field
          label="Material entregue"
          hint={value ? <>Abre em /materiais/{value}.</> : 'Sem material: o banner avisa que a equipe da Kalidash manda o material por e-mail.'}
        >
          <select className="input" value={value} disabled={!materials && !error} onChange={(e) => onChange(e.target.value)}>
            <option value="">{materials || error ? 'Nenhum (envio pela equipe)' : 'Carregando os materiais…'}</option>
            {value && materials && !chosen && <option value={value}>{value} (não encontrado)</option>}
            {(materials ?? []).map((m) => (
              <option key={m.id} value={m.slug}>{m.title}{m.published ? '' : ' (rascunho)'}</option>
            ))}
          </select>
        </Field>
        {chosen && !chosen.published && (
          <p className="field-hint" role="alert">Este material é rascunho: publique em Materiais para o link abrir no site.</p>
        )}
      </div>
    </PopupDialog>
  );
}

function ArticleEditor({ article, isNew, otherArticles, blogCategories, onCategoriesChange, onBack, onSaved, onDeleted }: { article: Article; isNew: boolean; otherArticles: Article[]; blogCategories: BlogCategory[]; onCategoriesChange: (next: BlogCategory[]) => void; onBack: () => void; onSaved: (a: Article, isNew: boolean) => void; onDeleted: (id: string) => void }) {
  const [team] = useStore(teamStore);
  const [title, setTitle] = useState(article.title);
  const [slug, setSlug] = useState(article.slug);
  const [excerpt, setExcerpt] = useState(article.excerpt);
  const [coverImageUrl, setCoverImageUrl] = useState(article.coverImageUrl || '');
  const [coverImagePos, setCoverImagePos] = useState(article.coverImagePos ?? 50);
  const [categories, setCategories] = useState(article.categories.join(', '));
  const [authorName, setAuthorName] = useState(article.authorName);
  const [featured, setFeatured] = useState(article.featured);
  const [published, setPublished] = useState(article.published);
  const [seoTitle, setSeoTitle] = useState(article.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(article.seoDescription ?? '');
  const [ogImageUrl, setOgImageUrl] = useState(article.ogImageUrl ?? '');
  const [canonicalUrl, setCanonicalUrl] = useState(article.canonicalUrl ?? '');
  const [noindex, setNoindex] = useState(article.noindex ?? false);
  // Banner "Material gratuito": qual material (módulo Materiais) o cadastro no banner libera.
  const [gateMaterial, setGateMaterial] = useState(article.gateMaterial ?? '');
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [materials, setMaterials] = useState<Material[] | null>(null);
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  // Destino de quem tentou sair com alterações não salvas (Voltar, menu lateral, voltar do navegador); null = sem diálogo.
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // Capa no editor de imagem: arquivo/endereço novo ('new') ou a capa atual para reenquadrar ('edit').
  const [coverEdit, setCoverEdit] = useState<{ source: File | string; mode: 'new' | 'edit' } | null>(null);
  const coverPicker = useImagePicker((file) => setCoverEdit({ source: file, mode: 'new' }));
  const [coverDropOver, setCoverDropOver] = useState(false);
  const [tick, setTick] = useState(0); // a cada edição: reenvia o rascunho pro preview
  const [view, setView] = useState<'edit' | 'split' | 'preview'>('split');
  const [seoModalOpen, setSeoModalOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [previewCategorySlug, setPreviewCategorySlug] = useState<string | null>(null);
  const [quickCatName, setQuickCatName] = useState('');
  const [addingQuickCat, setAddingQuickCat] = useState(false);
  const shell = useShell();
  // dirtyRef acompanha dirty na hora: a guarda de saída lê o ref, porque salvar um artigo novo já navega para o
  // endereço dele antes da próxima renderização.
  const dirtyRef = useRef(false);
  const markDirty = (v: boolean) => { dirtyRef.current = v; setDirty(v); };
  const touch = () => { setSaved(false); markDirty(true); setTick((t) => t + 1); };
  useLeaveGuard(() => dirtyRef.current, setLeaveTarget);

  const isGlobal = article.slug === 'blog-global';

  // Validação em tempo real da disponibilidade de slug
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugStatus, setSlugStatus] = useState<{ available: boolean; cleanSlug: string; reason?: string } | null>(null);

  useEffect(() => {
    if (isGlobal) return;
    const trimmed = slug.trim();
    if (!trimmed) {
      setSlugStatus(null);
      setSlugChecking(false);
      return;
    }
    setSlugChecking(true);
    const timer = setTimeout(() => {
      checkSlugAvailable(trimmed, isNew ? undefined : article.id)
        .then((res) => {
          setSlugStatus({ available: res.available, cleanSlug: res.slug, reason: res.reason });
        })
        .catch(() => {
          setSlugStatus(null);
        })
        .finally(() => {
          setSlugChecking(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [slug, isGlobal, isNew, article.id]);

  const slugHint = useMemo(() => {
    if (slug.trim() === '') {
      const generated = clientSlugify(title);
      return `Gerado do título: /blog/${generated || '…'}`;
    }
    if (slugChecking) {
      return 'Verificando endereço…';
    }
    if (slugStatus) {
      if (slugStatus.available) {
        return `✓ /blog/${slugStatus.cleanSlug} (disponível)`;
      }
      if (slugStatus.reason === 'reserved') {
        return `✗ /blog/${slugStatus.cleanSlug} é um endereço reservado pelo sistema.`;
      }
      if (slugStatus.reason === 'taken') {
        return `✗ /blog/${slugStatus.cleanSlug} já está em uso por outro artigo.`;
      }
    }
    return `/blog/${slug}`;
  }, [slug, slugChecking, slugStatus, title]);

  const slugInvalid = !isGlobal && slug.trim() !== '' && slugStatus?.available === false;

  // bodyJson é a fonte de verdade (documento nativo do BlockNote); body (HTML) é só o export pro
  // site. Artigo sem bodyJson (migrado do mock antigo, nunca passou pelo BlockNote) começa vazio
  // aqui e é preenchido logo abaixo por tryParseHTMLToBlocks — uma conversão única, na entrada.
  // Na Galeria Principal o documento tem, além do texto de abertura, um cartão por artigo
  // publicado (syncCards deixa os cartões em dia com os artigos e acrescenta os que faltam).
  const initialContentRef = useRef<PartialBlock[] | undefined>(
    article.bodyJson
      ? (isGlobal ? syncCards(JSON.parse(article.bodyJson), otherArticles, true) : JSON.parse(article.bodyJson)) as PartialBlock[]
      : undefined,
  );
  const editor = useCreateBlockNote({
    schema: blogSchema,
    initialContent: initialContentRef.current as never,
    uploadFile: uploadImageNotifying,
    dictionary: blockNoteLocalePt,
  });

  // Artigo em HTML próprio (ver RICH_HTML_RE): guarda como o editor leu o texto, para saber se a pessoa mudou algo.
  const richSource = !isGlobal && !article.bodyJson && RICH_HTML_RE.test(article.body ?? '');
  const parsedHtmlRef = useRef<string | null>(null);
  const [bodyChanged, setBodyChanged] = useState(false);
  const keepBody = richSource && !bodyChanged;

  useEffect(() => editor.onChange(() => {
    touch();
    if (richSource && parsedHtmlRef.current !== null) setBodyChanged(editor.blocksToHTMLLossy(editor.document) !== parsedHtmlRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [editor]);

  // useLayoutEffect (não useEffect): roda antes do primeiro paint, evita um flash de conteúdo
  // vazio enquanto o HTML legado é convertido pra blocos.
  useLayoutEffect(() => {
    if (!article.bodyJson && (article.body || isGlobal)) {
      const blocks = article.body ? editor.tryParseHTMLToBlocks(article.body) : [];
      editor.replaceBlocks(editor.document, isGlobal ? syncCards(blocks as never, otherArticles, true) as never : blocks);
    }
    if (richSource) parsedHtmlRef.current = editor.blocksToHTMLLossy(editor.document);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Grava de volta nos artigos o que foi editado nos cartões (título, resumo, capa). */
  const saveCardEdits = async () => {
    const cards = editor.document.filter((b) => b.type === CARD_TYPE);
    for (const card of cards) {
      const p = card.props as { articleId: string; title: string; excerpt: string; coverImageUrl: string; coverImagePos: number; category?: string };
      const source = otherArticles.find((a) => a.id === p.articleId);
      if (!source) continue;
      const nextPrimary = (p.category ?? '').trim();
      const curPrimary = source.categories?.[0] ?? '';
      const nextCategories = nextPrimary
        ? [nextPrimary, ...(source.categories ?? []).slice(1).filter((c) => c.toLowerCase() !== nextPrimary.toLowerCase())]
        : source.categories;
      const changed = p.title !== source.title || p.excerpt !== source.excerpt
        || p.coverImageUrl !== (source.coverImageUrl ?? '') || p.coverImagePos !== source.coverImagePos
        || (nextPrimary !== curPrimary);
      if (!changed) continue;
      await updateArticle(source.id, { ...source, title: p.title, excerpt: p.excerpt, coverImageUrl: p.coverImageUrl || undefined, coverImagePos: p.coverImagePos, categories: nextCategories });
    }
  };

  // Os cartões não entram no HTML do hero: o site monta a grade a partir dos artigos de
  // verdade, na ordem dos cartões que estão no bodyJson.
  const heroHtml = () => editor.blocksToHTMLLossy(editor.document.filter((b) => b.type !== CARD_TYPE));
  // O HTML que vai para o site: o original, enquanto o texto de um artigo em HTML próprio não foi mexido.
  const bodyHtml = () => (keepBody ? article.body : heroHtml());
  /** Volta o texto ao que estava salvo (desfaz o que tiraria as partes que o editor não guarda). */
  const restoreRichBody = () => {
    parsedHtmlRef.current = null;
    editor.replaceBlocks(editor.document, editor.tryParseHTMLToBlocks(article.body));
    parsedHtmlRef.current = editor.blocksToHTMLLossy(editor.document);
    setBodyChanged(false);
  };

  // A lista de materiais só é lida quando o diálogo abre (o editor não precisa dela).
  const openMaterialModal = () => {
    setMaterialModalOpen(true);
    if (materials) return;
    setMaterialsError(null);
    listMaterials()
      .then(setMaterials)
      .catch((e: unknown) => setMaterialsError(e instanceof Error ? e.message : 'Não foi possível listar os materiais.'));
  };

  const canSave = title.trim() !== '' && !slugInvalid && !slugChecking;

  const save = () => {
    if (!canSave || saving) return;
    setSaving(true);
    setSaveError(null);
    const input: ArticleInput = {
      title: title.trim(), slug: slug.trim(), excerpt: excerpt.trim(),
      body: bodyHtml(),
      // Sem o documento do editor, o artigo continua em HTML próprio e a próxima abertura lê o HTML de novo.
      bodyJson: keepBody ? undefined : JSON.stringify(editor.document),
      coverImageUrl: coverImageUrl.trim() || undefined, coverImagePos, featured, published,
      authorName, categories: categories.split(',').map((t) => t.trim()).filter(Boolean),
      seoTitle: seoTitle.trim() || undefined, seoDescription: seoDescription.trim() || undefined,
      // Vão sempre, mesmo vazios: a API mantém o que não vem no corpo, e apagar o campo tem que valer.
      ogImageUrl: ogImageUrl.trim(), canonicalUrl: canonicalUrl.trim(), noindex, gateMaterial,
    };
    const request = (isGlobal ? saveCardEdits() : Promise.resolve())
      .then(() => (isNew ? createArticle(input) : updateArticle(article.id, input)));
    request
      .then((result) => { setSaved(true); markDirty(false); onSaved(result, isNew); })
      .catch((e) => setSaveError(e instanceof Error ? e.message : 'Não foi possível salvar.'))
      .finally(() => setSaving(false));
  };

  const remove = () => {
    deleteArticle(article.id)
      .then(() => { markDirty(false); onDeleted(article.id); })
      .catch((e) => setSaveError(e instanceof Error ? e.message : 'Não foi possível excluir.'));
  };

  const leave = () => {
    if (dirtyRef.current) { setLeaveTarget('/blog'); return; }
    onBack();
  };
  const leaveWithoutSaving = () => {
    const to = leaveTarget;
    setLeaveTarget(null);
    markDirty(false);
    if (to && to !== '/blog') shell.navigate(to);
    else onBack();
  };

  // Ctrl+S / Cmd+S salva (como na Galeria principal). saveRef evita reinstalar o atalho a cada tecla.
  const saveRef = useRef(save);
  useLayoutEffect(() => { saveRef.current = save; });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const shownTitle = seoTitle || title || 'Título do artigo';
  const shownDescription = seoDescription || excerpt || 'A descrição que aparece no Google.';

  /* ---- Preview (iframe do site) ---- */

  // Rascunho que o site renderiza no iframe: mesmo HTML que vai ser salvo, sem salvar.
  const buildPayload = () => {
    if (isGlobal) {
      const items = editor.document
        .filter((b) => b.type === CARD_TYPE && (b.props as { articleId?: string }).articleId)
        .map((b) => {
          const p = b.props as { articleId: string; title: string; excerpt: string; coverImageUrl: string; coverImagePos: number; category?: string; meta: string; authorName: string };
          const source = otherArticles.find((a) => a.id === p.articleId);
          const itemCats = p.category
            ? [p.category, ...(source?.categories ?? []).filter((c) => c.toLowerCase() !== p.category!.toLowerCase())]
            : (source?.categories ?? []);
          return { id: p.articleId, blockId: b.id, title: p.title, excerpt: p.excerpt, coverImageUrl: p.coverImageUrl || null, coverImagePos: p.coverImagePos, categories: itemCats, meta: p.meta, authorName: p.authorName, href: '#' };
        });
      return {
        heroHtml: heroHtml(),
        items,
        categoriesCatalog: blogCategories.map((c) => ({ name: c.name, slug: c.slug, description: c.description, hidden: c.hidden })),
        activeCategorySlug: previewCategorySlug,
      };
    }
    return {
      title, excerpt, categories: categories.split(',').map((t) => t.trim()).filter(Boolean), authorName,
      coverImageUrl: coverImageUrl || null, coverImagePos, body: bodyHtml(), publishedAt: article.publishedAt ?? new Date().toISOString(),
    };
  };

  const scrollToBlock = (id: string) => {
    setFlashId(id);
    window.setTimeout(() => setFlashId((cur) => (cur === id ? null : cur)), 1400);
    const el = document.querySelector<HTMLElement>(`.bn-block-outer[data-id="${id}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (el && !el.querySelector('.gcard')) {
      el.classList.add('block-flash');
      window.setTimeout(() => el.classList.remove('block-flash'), 1400);
    }
  };

  type DocNode = { id: string; type: string; content?: unknown; children?: DocNode[] };
  const blockText = (b: DocNode): string =>
    Array.isArray(b.content)
      ? (b.content as { text?: string; content?: { text?: string }[] }[]).map((c) => c.text ?? (c.content ?? []).map((x) => x.text ?? '').join('')).join('').trim()
      : '';
  const findByText = (nodes: DocNode[], text: string): DocNode | null => {
    for (const b of nodes) {
      const t = blockText(b);
      if (t && b.type !== CARD_TYPE && (t.startsWith(text.slice(0, 60)) || text.startsWith(t.slice(0, 60)))) return b;
      const inner = b.children?.length ? findByText(b.children, text) : null;
      if (inner) return inner;
    }
    return null;
  };

  const focusField = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus();
  };

  /** Clique no preview -> foca o campo/bloco correspondente aqui no editor. */
  const onPreviewFocus = (m: PreviewFocus) => {
    setView((v) => (v === 'preview' ? 'split' : v));
    if (m.focus === 'card' && m.blockId) { scrollToBlock(m.blockId); return; }
    if (m.focus === 'hero' || m.focus === 'body') {
      const hit = m.text ? findByText(editor.document as unknown as DocNode[], m.text) : null;
      if (hit) {
        try { editor.setTextCursorPosition(hit.id, 'end'); } catch { /* bloco sem texto (imagem): só rola */ }
        editor.focus();
        scrollToBlock(hit.id);
      } else editor.focus();
      return;
    }
    const field = ({ title: 'field-title', excerpt: 'field-excerpt', cover: 'field-cover', meta: 'field-categories', author: 'field-author' } as Record<string, string>)[m.focus ?? ''];
    if (field) focusField(field);
  };

  const richNotice = richSource && (
    <div className="blog-rich-notice" data-changed={bodyChanged} role={bodyChanged ? 'alert' : 'note'}>
      {bodyChanged ? (
        <>
          <span><strong>Salvar agora tira partes deste artigo que o editor não guarda:</strong> a calculadora, o bloco de material, o quadro do autor, a chamada no meio do texto e os negritos e links dentro das peças. Você mudou o texto.</span>
          <button type="button" className="btn btn-sm" onClick={restoreRichBody}>Desfazer a mudança no texto</button>
        </>
      ) : (
        <span>Este artigo foi escrito em HTML. As peças dele (resposta curta, cartões, passo a passo, checklist, perguntas) abrem aqui como blocos, mas o editor não guarda a calculadora, o bloco de material, o quadro do autor, a chamada no meio do texto nem negrito e link dentro das peças. Título, resumo, capa, categorias, SEO e publicação podem ser mudados à vontade. <strong>Mexer no texto abaixo e salvar tira essas partes.</strong></span>
      )}
    </div>
  );

  const editorView = (
    <BlockNoteView editor={editor} theme={shell.dark ? 'dark' : 'light'} slashMenu={false} formattingToolbar={false}>
      <FormattingToolbarWithCrop />
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) => filterSuggestionItems([
          ...getDefaultReactSlashMenuItems(editor),
          {
            title: 'Linha Divisória',
            subtext: 'Separador horizontal elegante entre seções',
            aliases: ['divisor', 'linha', 'separador', 'hr', 'divider'],
            group: 'Layout e Mídia',
            icon: <Divide size={16} />,
            onItemClick: () => {
              const current = editor.getTextCursorPosition().block;
              editor.insertBlocks([{ type: 'divider' }], current, 'after');
            },
          },
          {
            title: 'Foto e Texto Lado a Lado',
            subtext: 'Imagem e texto alinhados com corte e proporção',
            aliases: ['lado a lado', 'split', 'foto texto', 'imagem texto', 'colunas'],
            group: 'Layout e Mídia',
            icon: <Layout size={16} />,
            onItemClick: () => {
              const current = editor.getTextCursorPosition().block;
              editor.insertBlocks([{ type: SPLIT_MEDIA_TYPE }], current, 'after');
            },
          },
          {
            title: 'Duas Colunas de Conteúdo',
            subtext: 'Dois blocos de texto ou tópicos lado a lado',
            aliases: ['colunas', 'duas colunas', 'grid', '2 colunas'],
            group: 'Layout e Mídia',
            icon: <Columns size={16} />,
            onItemClick: () => {
              const current = editor.getTextCursorPosition().block;
              editor.insertBlocks([{ type: TWO_COLUMNS_TYPE }], current, 'after');
            },
          },
          {
            title: 'Chamada com botão',
            subtext: 'Frase em destaque e um botão entre réguas douradas',
            aliases: ['cta', 'botao', 'botão', 'chamada', 'call to action'],
            group: 'Layout e Mídia',
            icon: <MousePointerClick size={16} />,
            onItemClick: () => {
              const current = editor.getTextCursorPosition().block;
              editor.insertBlocks([{ type: CTA_TYPE }], current, 'after');
            },
          },
          ...(!isGlobal ? guideSlashItems(editor) : []),
          ...(!isGlobal ? [{
            title: 'Formulário',
            subtext: 'Inscrição na newsletter neste ponto do artigo, com título e botão próprios',
            aliases: ['formulario', 'formulário', 'form', 'newsletter', 'inscricao', 'inscrição', 'email', 'e-mail', 'captura'],
            group: 'Layout e Mídia',
            icon: <Mail size={16} />,
            onItemClick: () => {
              const current = editor.getTextCursorPosition().block;
              editor.insertBlocks([{ type: FORM_TYPE }], current, 'after');
            },
          }] : []),
          ...(isGlobal ? [{
            title: 'Cartão de artigo',
            subtext: 'Um artigo do blog na galeria',
            aliases: ['artigo', 'card', 'cartao', 'post'],
            group: 'Blog',
            onItemClick: () => {
              const current = editor.getTextCursorPosition().block;
              editor.insertBlocks([{ type: CARD_TYPE }], current, 'after');
            },
          }] : []),
        ], query)}
      />
    </BlockNoteView>
  );

  const togglePublished = () => {
    setPublished((p) => !p);
    touch();
  };

  const toggleFeatured = () => {
    setFeatured((f) => !f);
    touch();
  };

  const readingTime = useMemo(() => {
    let text = `${title} ${excerpt} `;
    try {
      const doc = editor.document;
      if (Array.isArray(doc)) {
        const walk = (nodes: any[]): string =>
          nodes.map((n) => {
            let s = '';
            if (Array.isArray(n.content)) s += n.content.map((c: any) => c.text || '').join(' ');
            if (n.children?.length) s += ' ' + walk(n.children);
            return s;
          }).join(' ');
        text += walk(doc);
      }
    } catch { /* no-op */ }
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 200));
  }, [title, excerpt, editor.document, tick]);

  // Título e resumo crescem com o texto (textarea com rows fixo cortava o título longo).
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const excerptRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      for (const el of [titleRef.current, excerptRef.current]) {
        if (!el) continue;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
      }
    };
    fit();
    const target = titleRef.current?.parentElement;
    if (!target || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(target);
    return () => ro.disconnect();
  }, [title, excerpt, view]);

  return (
    <Page>
      <PageHeader
        title={title || (isGlobal ? 'Galeria Principal do Blog' : 'Novo artigo')}
        subtitle={
          saveError ? (
            <span className="editor-save-state" data-state="error" role="alert">{saveError}</span>
          ) : saved ? (
            <span className="editor-save-state" data-state="saved">Salvo agora</span>
          ) : dirty ? (
            <span className="editor-save-state" data-state="dirty">Alterações não salvas</span>
          ) : (
            <span className="editor-save-state">{isNew ? 'Ainda não salvo' : published ? 'Publicado no site' : 'Rascunho, fora do site'}</span>
          )
        }
        actions={
          <>
            <button type="button" className="btn" onClick={leave}>Voltar</button>
            {!isNew && !isGlobal && (
              <button type="button" className="btn btn-danger" onClick={() => setDeleteDialogOpen(true)}>
                <Trash2 size={14} /> Excluir
              </button>
            )}
            <button type="button" className="btn btn-solid" disabled={!canSave || saving} onClick={save}>
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
          </>
        }
      />

      <div className="editor-layout no-sidebar">
        <div className="form-stack editor-main">
          {/* BARRA SUPERIOR DE CONTROLES: ACIMA DE TUDO (fora da área de edição) */}
          <div className="editor-super-bar">
            <div className="super-bar-left">
              <div className="editor-views" role="tablist" aria-label="Modo do editor">
                {(['edit', 'split', 'preview'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    className={`btn btn-sm ${view === v ? 'btn-solid' : ''}`}
                    onClick={() => setView(v)}
                  >
                    {{ edit: 'Editar', split: 'Lado a lado', preview: 'Pré-visualizar' }[v]}
                  </button>
                ))}
              </div>
            </div>

            {!isGlobal && (
              <div className="super-bar-right">
                <button
                  type="button"
                  className={`status-pill ${published ? 'is-published' : 'is-draft'}`}
                  onClick={togglePublished}
                  title={published ? 'Clique para mudar para Rascunho' : 'Clique para Publicar este artigo'}
                >
                  <span className="status-dot" />
                  <span>{published ? 'Publicado' : 'Rascunho'}</span>
                </button>

                <button
                  type="button"
                  className={`feature-pill ${featured ? 'is-featured' : ''}`}
                  onClick={toggleFeatured}
                  title={featured ? 'Artigo em destaque no topo da galeria' : 'Destacar este artigo'}
                >
                  <Star size={13} fill={featured ? 'currentColor' : 'none'} />
                  <span>{featured ? 'Destaque ativo' : 'Destaque'}</span>
                </button>

                <div className="super-bar-slug" title={slugHint}>
                  <Link2 size={13} className="text-muted" />
                  <span className="slug-prefix">/blog/</span>
                  <input
                    className={`slug-input ${slugInvalid ? 'is-invalid' : slugStatus?.available ? 'is-available' : ''}`}
                    value={slug}
                    onChange={(e) => { setSlug(e.target.value); touch(); }}
                    placeholder={clientSlugify(title) || 'gerado do título ao salvar'}
                  />
                  {slugStatus?.available && <span className="slug-badge is-ok" title="Disponível">✓</span>}
                  {slugInvalid && <span className="slug-badge is-err" title={slugHint}>✗</span>}
                </div>

                <button
                  type="button"
                  className={`btn btn-sm super-bar-seo-btn ${seoTitle || seoDescription || ogImageUrl || canonicalUrl || noindex ? 'has-seo' : ''}`}
                  onClick={() => setSeoModalOpen(true)}
                  title="Configurar prévia e títulos para o Google"
                >
                  <Globe size={13} />
                  <span>SEO & Google</span>
                  {(seoTitle || seoDescription || ogImageUrl || canonicalUrl || noindex) && <span className="seo-dot" />}
                </button>

                <button
                  type="button"
                  className={`btn btn-sm super-bar-seo-btn ${gateMaterial ? 'has-seo' : ''}`}
                  onClick={openMaterialModal}
                  title="Escolher o material que o banner Material gratuito entrega"
                >
                  <Gift size={13} />
                  <span>Material do banner</span>
                  {gateMaterial && <span className="seo-dot" />}
                </button>
              </div>
            )}
            {slugInvalid && (
              <div className="slug-msg" role="alert" style={{ color: '#ef4444', fontSize: 12, padding: '4px 2px 0' }}>{slugHint}</div>
            )}
          </div>

          <div className="editor-split" data-view={view}>
            <div className="editor-pane">
              <div className="editor-box">
                {isGlobal ? (
                  <ArticleCardsContext.Provider value={{ articles: otherArticles, categories: blogCategories, flashId }}>
                    <div className="global-gallery-header" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <p className="editor-hint" style={{ margin: 0 }}>
                        Você está editando a <strong>Galeria Principal</strong> (/blog): o texto de abertura, as categorias de postagem e a ordem dos cartões. O primeiro cartão visível é o destaque. Arraste pelo <strong>⋮⋮</strong> para reordenar ou troque a categoria direto no cartão.
                      </p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', paddingTop: '4px' }}>
                        <span className="text-xs text-muted" style={{ marginRight: '4px' }}>Simular filtro no preview:</span>
                        <button
                          type="button"
                          className={`btn btn-xs ${previewCategorySlug === null ? 'btn-solid' : ''}`}
                          onClick={() => { setPreviewCategorySlug(null); setTick((t) => t + 1); }}
                        >
                          Todos
                        </button>
                        {blogCategories.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={`btn btn-xs ${previewCategorySlug === c.slug ? 'btn-solid' : ''}`}
                            onClick={() => { setPreviewCategorySlug(c.slug); setTick((t) => t + 1); }}
                          >
                            {c.name}{c.hidden ? ' (oculta)' : ''}
                          </button>
                        ))}
                        {addingQuickCat ? (
                          <span style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
                            <input
                              className="input"
                              style={{ height: '24px', width: '130px', fontSize: '12px', padding: '0 8px' }}
                              placeholder="Nova categoria…"
                              value={quickCatName}
                              onChange={(e) => setQuickCatName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && quickCatName.trim()) {
                                  e.preventDefault();
                                  createBlogCategory({ name: quickCatName.trim(), slug: clientSlugify(quickCatName.trim()), sortOrder: blogCategories.length })
                                    .then((created) => {
                                      onCategoriesChange([...blogCategories, created]);
                                      setQuickCatName('');
                                      setAddingQuickCat(false);
                                      setTick((t) => t + 1);
                                    })
                                    .catch(() => undefined);
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-xs btn-solid"
                              onClick={() => {
                                if (!quickCatName.trim()) return;
                                createBlogCategory({ name: quickCatName.trim(), slug: clientSlugify(quickCatName.trim()), sortOrder: blogCategories.length })
                                  .then((created) => {
                                    onCategoriesChange([...blogCategories, created]);
                                    setQuickCatName('');
                                    setAddingQuickCat(false);
                                    setTick((t) => t + 1);
                                  })
                                  .catch(() => undefined);
                              }}
                            >
                              Criar
                            </button>
                            <button type="button" className="btn btn-xs" onClick={() => { setAddingQuickCat(false); setQuickCatName(''); }}>×</button>
                          </span>
                        ) : (
                          <button type="button" className="btn btn-xs" onClick={() => setAddingQuickCat(true)}>
                            <Plus size={11} /> + Categoria
                          </button>
                        )}
                      </div>
                    </div>
                    {richNotice}
                    {editorView}
                  </ArticleCardsContext.Provider>
                ) : (
                  <div className="article-canvas-container">
                    <article className="article-canvas">
                      {/* 1. Header Meta: Categoria, Data, Tempo de Leitura (Idêntico ao Preview do Site) */}
                      <div className="canvas-header-meta">
                        <span className="canvas-category" title="Categoria principal: aparece no cartão e no topo do artigo">
                          {blogCategories.length > 0 ? (
                            <select
                              aria-label="Categoria principal"
                              className="canvas-category-select"
                              value={
                                blogCategories.find((c) => c.name.toLowerCase() === (categories.split(',')[0]?.trim().toLowerCase() ?? ''))?.name ?? ''
                              }
                              onChange={(e) => {
                                const chosen = e.target.value;
                                if (!chosen) return;
                                const currentList = categories.split(',').map((t) => t.trim()).filter(Boolean);
                                const rest = currentList.filter((t) => t.toLowerCase() !== chosen.toLowerCase());
                                setCategories([chosen, ...rest].join(', '));
                                touch();
                              }}
                            >
                              <option value="">Categoria…</option>
                              {blogCategories.map((c) => (
                                <option key={c.id} value={c.name}>{c.name}</option>
                              ))}
                            </select>
                          ) : (
                            <span>{categories.split(',')[0]?.trim() || 'Sem categoria'}</span>
                          )}
                        </span>
                        <label className="canvas-tags" title="Categorias extras, separadas por vírgula. A primeira é a principal.">
                          <Tag size={12} aria-hidden />
                          <input
                            id="field-categories"
                            className="canvas-category-input"
                            value={categories}
                            onChange={(e) => { setCategories(e.target.value); touch(); }}
                            placeholder="Cases, Posts… (a 1ª é a principal)"
                            aria-label="Categorias do artigo"
                          />
                        </label>
                        <span className="canvas-meta-dot">·</span>
                        <span className="canvas-date-text">
                          {published && article.publishedAt ? formatDate(article.publishedAt) : 'Hoje'}
                        </span>
                        <span className="canvas-meta-dot">·</span>
                        <span className="canvas-reading-badge">
                          <Clock size={13} />
                          <span>{readingTime} min de leitura</span>
                        </span>
                      </div>

                      {/* 2. Título do Artigo (Grande tipografia editorial, idêntica ao h1 do site) */}
                      <textarea
                        ref={titleRef}
                        id="field-title"
                        className="canvas-title-input"
                        rows={1}
                        value={title}
                        placeholder="Título do seu artigo..."
                        onChange={(e) => { setTitle(oneLine(e.target.value)); touch(); }}
                        onKeyDown={(e) => {
                          // Título é uma linha só: Enter vai para o resumo
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); excerptRef.current?.focus(); }
                        }}
                      />

                      {/* 3. Subtítulo / Resumo Editorial (idêntico ao lead/excerpt do site) */}
                      <textarea
                        ref={excerptRef}
                        id="field-excerpt"
                        className="canvas-excerpt-input"
                        rows={1}
                        value={excerpt}
                        placeholder="Adicione um resumo ou subtítulo cativante para introduzir a leitura..."
                        onChange={(e) => { setExcerpt(oneLine(e.target.value)); touch(); }}
                        onKeyDown={(e) => {
                          // Resumo também: Enter vai para o começo do texto do artigo
                          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                          e.preventDefault();
                          try { editor.setTextCursorPosition(editor.document[0], 'start'); } catch { /* documento vazio */ }
                          editor.focus();
                        }}
                      />

                      {/* 4. Barra do Autor (Avatar com gradiente, nome selecionável e cargo 'Kalidash Intelligence') */}
                      <div className="canvas-author-bar">
                        <div className="canvas-author-profile">
                          <div className="canvas-author-avatar">
                            {authorName ? authorName.slice(0, 2).toUpperCase() : 'KD'}
                          </div>
                          <div className="canvas-author-details">
                            <div className="canvas-author-name-row">
                              <select
                                id="field-author"
                                className="canvas-author-select"
                                value={authorName}
                                onChange={(e) => { setAuthorName(e.target.value); touch(); }}
                                title="Trocar autor do artigo"
                              >
                                {team.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
                                {!team.some((m) => m.name === authorName) && authorName && <option value={authorName}>{authorName}</option>}
                              </select>
                            </div>
                            <small className="canvas-author-role">Kalidash Intelligence</small>
                          </div>
                        </div>
                      </div>

                      {/* 5. Imagem de Capa (exatamente onde fica no site: logo após o autor e antes do corpo) */}
                      <div id="field-cover" className="canvas-cover-container">
                        {coverImageUrl ? (
                          <div
                            className={`canvas-cover-card${coverDropOver ? ' is-drop-over' : ''}`}
                            onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setCoverDropOver(true); } }}
                            onDragLeave={() => setCoverDropOver(false)}
                            onDrop={(e) => {
                              const file = e.dataTransfer.files[0];
                              setCoverDropOver(false);
                              if (!file) return;
                              e.preventDefault();
                              setCoverEdit({ source: file, mode: 'new' });
                            }}
                          >
                            <img
                              src={resolveAssetUrl(coverImageUrl)}
                              alt={title || 'Capa do artigo'}
                              style={{ objectPosition: `50% ${coverImagePos}%` }}
                              onDoubleClick={() => setCoverEdit({ source: coverImageUrl, mode: 'edit' })}
                            />
                            {coverDropOver && <div className="canvas-cover-drop-hint">Solte para trocar a capa</div>}
                            <div className="canvas-cover-floating-tools">
                              <button
                                type="button"
                                className="btn btn-xs btn-solid"
                                onClick={() => setCoverEdit({ source: coverImageUrl, mode: 'edit' })}
                                title="Cortar, dar zoom e girar a capa (ou dois cliques na foto)"
                              >
                                <Crop size={12} /> Enquadrar
                              </button>
                              <span className="canvas-cover-slider" title="Que faixa da foto aparece no artigo (0% topo, 100% base)">
                                <span>Faixa visível</span>
                                <input
                                  type="range"
                                  min="0"
                                  max="100"
                                  value={coverImagePos}
                                  aria-label="Faixa visível da capa"
                                  onChange={(e) => { setCoverImagePos(Number(e.target.value)); touch(); }}
                                />
                              </span>
                              <button type="button" className="btn btn-xs" onClick={coverPicker.open}>
                                <ImagePlus size={12} /> Trocar foto
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-danger"
                                onClick={() => { setCoverImageUrl(''); setCoverImagePos(50); touch(); }}
                              >
                                <Trash2 size={12} /> Remover
                              </button>
                            </div>
                          </div>
                        ) : (
                          <ImageDropZone
                            label="Adicionar foto de capa"
                            onFile={(file) => setCoverEdit({ source: file, mode: 'new' })}
                            onUrl={(url) => setCoverEdit({ source: url, mode: 'new' })}
                          />
                        )}
                        {coverPicker.input}
                        {coverEdit && (
                          <ImageEditor
                            source={coverEdit.source}
                            mode={coverEdit.mode}
                            title="Capa do artigo"
                            presets={COVER_PRESETS}
                            guides={COVER_GUIDES}
                            frameLabel="Lista do blog e e-mail"
                            initialFocusY={coverImagePos}
                            minWidth={COVER_MIN_WIDTH}
                            onClose={() => setCoverEdit(null)}
                            onDone={({ url, focusY }) => {
                              setCoverImageUrl(url);
                              setCoverImagePos(focusY);
                              touch();
                              setCoverEdit(null);
                            }}
                            onUseUrlAsIs={(url) => {
                              setCoverImageUrl(url);
                              setCoverImagePos(50);
                              touch();
                              setCoverEdit(null);
                            }}
                          />
                        )}
                      </div>

                      {/* 6. Corpo do Artigo (BlockNote fluindo naturalmente com tipografia de leitura) */}
                      <div className="canvas-body">
                        {richNotice}
                    {editorView}
                      </div>
                    </article>
                  </div>
                )}
              </div>
            </div>

            <div className="editor-preview-pane">
              <PreviewFrame kind={isGlobal ? 'gallery' : 'article'} tick={tick} getPayload={buildPayload} onFocus={onPreviewFocus} />
            </div>
          </div>
        </div>
      </div>

      {/* Modal de SEO & Google */}
      {seoModalOpen && (
        <PopupDialog
          eyebrow="OTIMIZAÇÃO PARA MOTORES DE BUSCA"
          title="Configurações de SEO & Google"
          description="Defina como o artigo será exibido nos resultados de pesquisa do Google e nas redes sociais."
          onClose={() => setSeoModalOpen(false)}
          footer={<button type="button" className="btn btn-solid" onClick={() => setSeoModalOpen(false)}>Concluído</button>}
        >
          <div className="form-stack">
            <Field label="Título para o Google" hint={`${seoTitle.length}/60 caracteres recomendados`}>
              <input
                className="input"
                value={seoTitle}
                maxLength={70}
                placeholder={title || 'Título padrão do artigo'}
                onChange={(e) => { setSeoTitle(e.target.value); touch(); }}
              />
            </Field>
            <Field label="Descrição para o Google" hint={`${seoDescription.length}/160 caracteres recomendados`}>
              <textarea
                className="textarea"
                style={{ minHeight: '76px' }}
                value={seoDescription}
                maxLength={180}
                placeholder={excerpt || 'Resumo do artigo nos resultados de busca...'}
                onChange={(e) => { setSeoDescription(e.target.value); touch(); }}
              />
            </Field>
            <div className="serp" aria-label="Prévia no Google">
              <div className="serp-url">kalidash.com.br › blog {slug !== 'blog-global' && `› ${slug || clientSlugify(title) || '…'}`}</div>
              <div className="serp-title">{shownTitle.slice(0, 60)}</div>
              <div className="serp-desc">{shownDescription.slice(0, 160)}</div>
            </div>
            {!isGlobal && (
              <>
                <Field label="Imagem de compartilhamento" hint="O que aparece ao mandar o link no WhatsApp ou no LinkedIn (1200 × 630). Vazio: usa a capa.">
                  <input
                    className="input"
                    value={ogImageUrl}
                    maxLength={500}
                    placeholder={coverImageUrl || 'https://… ou /imagem.png'}
                    onChange={(e) => { setOgImageUrl(e.target.value); touch(); }}
                  />
                </Field>
                <Field label="Endereço canônico" hint="Só se este texto saiu antes em outro site (LinkedIn, Medium): o Google credita o original. Vazio: este artigo.">
                  <input
                    className="input"
                    value={canonicalUrl}
                    maxLength={500}
                    placeholder="https://…"
                    onChange={(e) => { setCanonicalUrl(e.target.value); touch(); }}
                  />
                </Field>
                <label className="check-row">
                  <input type="checkbox" checked={noindex} onChange={(e) => { setNoindex(e.target.checked); touch(); }} />
                  <span>
                    <strong>Esconder do Google</strong>
                    <span className="field-hint" style={{ display: 'block' }}>O artigo continua no blog para quem tem o link, mas fica fora da busca e do sitemap. Bom para páginas de teste e conteúdo só para clientes.</span>
                  </span>
                </label>
                <p className="field-hint">
                  Trocar o endereço (slug) de um artigo publicado mantém o antigo funcionando: ele redireciona para o novo.
                  {article.updatedBy && <> Última edição por {article.updatedBy}.</>}
                </p>
              </>
            )}
          </div>
        </PopupDialog>
      )}

      {materialModalOpen && (
        <MaterialBannerDialog
          value={gateMaterial}
          materials={materials}
          error={materialsError}
          hasBanner={GATE_RE.test(bodyHtml())}
          onChange={(slug) => { setGateMaterial(slug); touch(); }}
          onClose={() => setMaterialModalOpen(false)}
        />
      )}

      {leaveTarget && <PopupDialog
        eyebrow="ALTERAÇÕES DO ARTIGO"
        tone="warning"
        title="Sair sem salvar?"
        description="As alterações feitas neste artigo serão descartadas."
        onClose={() => setLeaveTarget(null)}
        footer={<><button type="button" className="btn" onClick={() => setLeaveTarget(null)}>Continuar editando</button><button type="button" className="btn btn-danger" onClick={leaveWithoutSaving}>Sair sem salvar</button></>}
      />}

      {deleteDialogOpen && <PopupDialog
        eyebrow="EXCLUIR ARTIGO"
        tone="danger"
        title="Excluir este artigo?"
        description="Some do admin e do site na próxima regeneração. Não dá pra desfazer."
        onClose={() => setDeleteDialogOpen(false)}
        footer={<><button type="button" className="btn" onClick={() => setDeleteDialogOpen(false)}>Cancelar</button><button type="button" className="btn btn-danger" onClick={() => { setDeleteDialogOpen(false); remove(); }}>Excluir</button></>}
      />}

    </Page>
  );
}

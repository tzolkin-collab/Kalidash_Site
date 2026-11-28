import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { filterSuggestionItems } from '@blocknote/core';
import type { PartialBlock } from '@blocknote/core';
import { pt as blockNoteLocalePt } from '@blocknote/core/locales';
import '@blocknote/mantine/style.css';
import '@blocknote/core/fonts/inter.css';
import { ArrowDown, ArrowLeft, ArrowUp, Columns, Divide, ExternalLink, FileText, ImagePlus, KeyRound, Layout, Link2, Plus, Trash2, Unlock, Upload, X } from 'lucide-react';
import { blogSchema, SPLIT_MEDIA_TYPE, TWO_COLUMNS_TYPE } from './articleCardBlock';
import { uploadImage, uploadImageNotifying } from '../lib/blog';
import { deleteMaterial, emptyMaterial, fileSize, getMaterial, listMaterials, MATERIAL_FILE_ACCEPT, normalizeCode, saveMaterial, uploadMaterialFile } from '../lib/materials';
import type { Material, MaterialAccess, MaterialFile, MaterialLink } from '../lib/materials';
import { formatDate } from '../lib/format';
import { SITE_URL } from '../lib/site';
import { useShell } from '../lib/shell';
import { Badge, EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, SearchBox, Switch } from '../components/ui';

// Materiais Kalidash (apps/api/materials.go): páginas de entrega no site, em /materiais/<slug>. Cada material tem
// conteúdo no editor do blog, arquivos para baixar, links e o modo de acesso (livre ou por código).

const siteLink = (slug: string) => `${SITE_URL}/materiais/${slug}`;

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);

export default function Materials({ materialId }: { materialId?: string }) {
  if (materialId) return <MaterialEditorLoader id={materialId} />;
  return <MaterialList />;
}

// ---- lista ----

function MaterialList() {
  const { navigate } = useShell();
  const [items, setItems] = useState<Material[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [removing, setRemoving] = useState<Material | null>(null);

  const load = () => {
    setError(null);
    listMaterials().then(setItems).catch((e: Error) => setError(e.message));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (items ?? []).filter((m) => !q || `${m.title} ${m.slug} ${(m.codes ?? []).join(' ')}`.toLowerCase().includes(q));
  }, [items, search]);

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await deleteMaterial(removing.id);
      setItems((prev) => (prev ?? []).filter((m) => m.id !== removing.id));
      setRemoving(null);
    } catch (e) {
      setError((e as Error).message);
      setRemoving(null);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Materiais"
        subtitle="Guias, planilhas e templates entregues numa página própria do site. Livre para quem tem o link, ou liberado por um código (o que aparece no vídeo ou no post)."
        actions={<button type="button" className="btn btn-solid" onClick={() => navigate('/materiais/novo')}><Plus size={14} /> Novo material</button>}
      />
      {error && <ErrorBanner title="Não foi possível carregar." onRetry={load}>{error}</ErrorBanner>}
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por título, endereço ou código…" />
        <a className="btn btn-sm" href={`${SITE_URL}/materiais`} target="_blank" rel="noreferrer"><KeyRound size={13} /> Tela de código do site <ExternalLink size={12} /></a>
      </div>
      {items === null && !error && <EmptyState title="Carregando os materiais…" />}
      {items !== null && items.length === 0 && (
        <EmptyState title="Nenhum material ainda" action={<button type="button" className="btn btn-solid" onClick={() => navigate('/materiais/novo')}><Plus size={14} /> Criar o primeiro</button>}>
          Crie um material, suba os arquivos e escolha se ele é livre ou liberado por código.
        </EmptyState>
      )}
      {items !== null && items.length > 0 && (
        <div className="table-card">
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <thead><tr><th>Material</th><th>Acesso</th><th>Arquivos</th><th>Status</th><th>Atualizado</th><th style={{ width: 120 }} /></tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={6}><EmptyState title="Nada encontrado">Tente outro termo.</EmptyState></td></tr>}
                {shown.map((m) => (
                  <tr key={m.id} className="clickable" onClick={() => navigate(`/materiais/${m.id}`)}>
                    <td className="cell-block" data-label="Material">
                      <div className="cell-stack"><span className="cell-primary">{m.title}</span><span className="text-xs text-muted">/materiais/{m.slug}</span></div>
                    </td>
                    <td data-label="Acesso">
                      {m.access === 'CODE'
                        ? <span className="material-codes"><Badge tone="info"><KeyRound size={11} /> Código</Badge> <span className="text-xs text-muted">{(m.codes ?? []).slice(0, 3).join(', ')}{(m.codes ?? []).length > 3 ? ` +${(m.codes ?? []).length - 3}` : ''}</span></span>
                        : <Badge tone="neutral"><Unlock size={11} /> Livre</Badge>}
                    </td>
                    <td data-label="Arquivos">{m.files.length || <span className="text-muted">—</span>}</td>
                    <td data-label="Status"><Badge tone={m.published ? 'success' : 'neutral'}>{m.published ? 'Publicado' : 'Rascunho'}</Badge></td>
                    <td className="text-muted" data-label="Atualizado">{formatDate(m.updatedAt)}</td>
                    <td data-label="" onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        {m.published && <a className="icon-btn" href={siteLink(m.slug)} target="_blank" rel="noreferrer" title="Abrir no site" aria-label={`Abrir ${m.title} no site`}><ExternalLink size={14} /></a>}
                        <button type="button" className="icon-btn" title="Excluir" aria-label={`Excluir ${m.title}`} onClick={() => setRemoving(m)}><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {removing && (
        <PopupDialog
          title="Excluir material?"
          tone="danger"
          description={<>"{removing.title}" sai do site na hora e os códigos dele param de funcionar. Os arquivos continuam no storage. Não dá para desfazer.</>}
          onClose={() => setRemoving(null)}
          footer={<><button type="button" className="btn" onClick={() => setRemoving(null)}>Cancelar</button><button type="button" className="btn btn-solid material-danger-btn" onClick={() => void confirmRemove()}>Excluir</button></>}
        />
      )}
    </Page>
  );
}

// ---- editor ----

function MaterialEditorLoader({ id }: { id: string }) {
  const [material, setMaterial] = useState<Material | null>(id === 'novo' ? emptyMaterial() : null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (id === 'novo') { setMaterial(emptyMaterial()); return; }
    setMaterial(null);
    getMaterial(id).then(setMaterial).catch((e: Error) => setError(e.message));
  }, [id]);
  if (error) return <Page><PageHeader title="Material" back={{ label: 'Materiais', to: '/materiais' }} /><ErrorBanner title="Não foi possível abrir.">{error}</ErrorBanner></Page>;
  if (!material) return <Page><EmptyState title="Abrindo o material…" /></Page>;
  return <MaterialEditor key={material.id || 'novo'} initial={material} />;
}

function MaterialEditor({ initial }: { initial: Material }) {
  const shell = useShell();
  const { navigate } = shell;
  const isNew = !initial.id;
  const [m, setM] = useState<Material>(initial);
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [codeDraft, setCodeDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Material>(k: K, v: Material[K]) => { setM((p) => ({ ...p, [k]: v })); setDirty(true); };

  const initialContent = useRef<PartialBlock[] | undefined>(initial.bodyJson ? (JSON.parse(initial.bodyJson) as PartialBlock[]) : undefined);
  const editor = useCreateBlockNote({ schema: blogSchema, initialContent: initialContent.current as never, uploadFile: uploadImageNotifying, dictionary: blockNoteLocalePt });
  useEffect(() => editor.onChange(() => setDirty(true)), [editor]);
  // Material sem o JSON do editor (criado fora do admin, só com HTML): converte o HTML em blocos uma vez, na entrada.
  useLayoutEffect(() => {
    if (!initial.bodyJson && initial.body) {
      editor.replaceBlocks(editor.document, editor.tryParseHTMLToBlocks(initial.body));
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onTitle = (v: string) => {
    setM((p) => ({ ...p, title: v, slug: slugTouched ? p.slug : slugify(v) }));
    setDirty(true);
  };

  const addCodes = (raw: string) => {
    const next = raw.split(/[,;\n]/).map(normalizeCode).filter(Boolean);
    if (!next.length) return;
    set('codes', [...new Set([...(m.codes ?? []), ...next])]);
    setCodeDraft('');
  };

  const uploadFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    const files = [...list];
    setUploading((u) => [...u, ...files.map((f) => f.name)]);
    setError(null);
    for (const f of files) {
      try {
        const up = await uploadMaterialFile(f);
        setM((p) => ({ ...p, files: [...p.files, up] }));
        setDirty(true);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setUploading((u) => u.filter((n) => n !== f.name));
      }
    }
  };

  const updateFile = (i: number, patch: Partial<MaterialFile>) => set('files', m.files.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const moveFile = (i: number, d: -1 | 1) => {
    const next = [...m.files];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set('files', next);
  };
  const updateLink = (i: number, patch: Partial<MaterialLink>) => set('links', m.links.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const uploadCover = async (file?: File) => {
    if (!file) return;
    try {
      set('coverImageUrl', await uploadImage(file));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const save = async () => {
    if (saving) return;
    if (!m.title.trim()) { setError('Dê um título ao material.'); return; }
    if (codeDraft.trim()) addCodes(codeDraft);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const pendingCodes = codeDraft.trim() ? [...new Set([...(m.codes ?? []), ...codeDraft.split(/[,;\n]/).map(normalizeCode).filter(Boolean)])] : (m.codes ?? []);
      const saved = await saveMaterial(isNew ? null : m.id, {
        title: m.title, slug: m.slug, excerpt: m.excerpt, body: editor.blocksToHTMLLossy(editor.document), bodyJson: JSON.stringify(editor.document),
        coverImageUrl: m.coverImageUrl ?? '', coverImagePos: m.coverImagePos, published: m.published, access: m.access, codes: pendingCodes,
        files: m.files, links: m.links.filter((l) => l.url.trim()), gateTitle: m.gateTitle, gateText: m.gateText, buttonLabel: m.buttonLabel,
        seoTitle: m.seoTitle ?? '', seoDescription: m.seoDescription ?? '', noindex: m.noindex,
      });
      setDirty(false);
      setNotice(saved.published ? 'Salvo e publicado no site.' : 'Rascunho salvo. Ele só aparece no site quando publicado.');
      if (isNew) navigate(`/materiais/${saved.id}`);
      else setM((p) => ({ ...p, ...saved }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await deleteMaterial(m.id);
      navigate('/materiais');
    } catch (e) {
      setError((e as Error).message);
      setRemoving(false);
    }
  };

  const leave = () => (dirty ? setLeaving(true) : navigate('/materiais'));

  return (
    <Page>
      <button type="button" className="page-back material-back" onClick={leave}><ArrowLeft size={14} /> Materiais</button>
      <PageHeader
        title={isNew ? 'Novo material' : m.title || 'Material'}
        actions={
          <>
            <label className="material-publish">
              <Switch checked={m.published} onChange={(v) => set('published', v)} label={m.published ? 'Despublicar' : 'Publicar'} />
              <span>{m.published ? 'Publicado' : 'Rascunho'}</span>
            </label>
            {!isNew && initial.published && <a className="btn" href={siteLink(initial.slug)} target="_blank" rel="noreferrer">Ver no site <ExternalLink size={13} /></a>}
            <button type="button" className="btn btn-solid" disabled={saving} onClick={() => void save()}>{saving ? 'Salvando…' : dirty || isNew ? 'Salvar' : 'Salvo'}</button>
          </>
        }
      />
      {error && <ErrorBanner title="Atenção.">{error}</ErrorBanner>}
      {notice && <div className="notice" role="status"><span>{notice}</span><button type="button" className="icon-btn bare" onClick={() => setNotice(null)} aria-label="Dispensar">×</button></div>}

      <div className="material-layout">
        <div className="material-main panel-card">
          <input className="material-title-input" value={m.title} onChange={(e) => onTitle(e.target.value)} placeholder="Título do material" aria-label="Título do material" />
          <textarea className="material-excerpt-input" rows={2} value={m.excerpt} onChange={(e) => set('excerpt', e.target.value)} placeholder="Uma frase sobre o que a pessoa vai receber." aria-label="Resumo" />
          <div className="material-cover">
            {m.coverImageUrl ? (
              <div className="material-cover-img">
                <img src={m.coverImageUrl} alt="" style={{ objectPosition: `50% ${m.coverImagePos}%` }} />
                <div className="material-cover-actions">
                  <button type="button" className="btn btn-sm" onClick={() => coverInput.current?.click()}><ImagePlus size={12} /> Trocar capa</button>
                  <button type="button" className="btn btn-sm" onClick={() => set('coverImageUrl', null)}><X size={12} /> Tirar</button>
                  <label className="material-cover-pos">Enquadramento <input type="range" min={0} max={100} value={m.coverImagePos} onChange={(e) => set('coverImagePos', Number(e.target.value))} /></label>
                </div>
              </div>
            ) : (
              <button type="button" className="material-cover-empty" onClick={() => coverInput.current?.click()}><ImagePlus size={16} /> Adicionar capa (opcional)</button>
            )}
            <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => { void uploadCover(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="material-body">
            <BlockNoteView editor={editor} theme={shell.dark ? 'dark' : 'light'} slashMenu={false}>
              <SuggestionMenuController
                triggerCharacter="/"
                getItems={async (query) => filterSuggestionItems([
                  ...getDefaultReactSlashMenuItems(editor),
                  { title: 'Linha Divisória', subtext: 'Separador entre seções', aliases: ['divisor', 'linha', 'hr'], group: 'Layout e Mídia', icon: <Divide size={16} />,
                    onItemClick: () => editor.insertBlocks([{ type: 'divider' }], editor.getTextCursorPosition().block, 'after') },
                  { title: 'Foto e Texto Lado a Lado', subtext: 'Imagem e texto alinhados', aliases: ['lado a lado', 'split'], group: 'Layout e Mídia', icon: <Layout size={16} />,
                    onItemClick: () => editor.insertBlocks([{ type: SPLIT_MEDIA_TYPE }], editor.getTextCursorPosition().block, 'after') },
                  { title: 'Duas Colunas de Conteúdo', subtext: 'Dois blocos lado a lado', aliases: ['colunas', '2 colunas'], group: 'Layout e Mídia', icon: <Columns size={16} />,
                    onItemClick: () => editor.insertBlocks([{ type: TWO_COLUMNS_TYPE }], editor.getTextCursorPosition().block, 'after') },
                ], query)}
              />
            </BlockNoteView>
          </div>
        </div>

        <aside className="material-side">
          <section className="panel-card">
            <h2 className="section-title">Acesso</h2>
            <div className="material-access" role="radiogroup" aria-label="Acesso ao material">
              {([['CODE', 'Por código', 'A pessoa digita o código que aparece no vídeo ou no post.'], ['FREE', 'Livre', 'Qualquer pessoa com o link vê tudo.']] as [MaterialAccess, string, string][]).map(([v, label, hint]) => (
                <button key={v} type="button" role="radio" aria-checked={m.access === v} className={`material-access-opt ${m.access === v ? 'on' : ''}`} onClick={() => set('access', v)}>
                  {v === 'CODE' ? <KeyRound size={14} /> : <Unlock size={14} />}<span><strong>{label}</strong><small>{hint}</small></span>
                </button>
              ))}
            </div>
            {m.access === 'CODE' && (
              <>
                <Field label="Códigos" hint={'Sem diferença de maiúsculas, acentos e espaços: "138 DR" é o mesmo que "138dr". Cada código é de um material só.'}>
                  <div className="material-code-chips">
                    {(m.codes ?? []).map((c) => (
                      <span key={c} className="material-chip">{c}<button type="button" aria-label={`Tirar o código ${c}`} onClick={() => set('codes', (m.codes ?? []).filter((x) => x !== c))}><X size={11} /></button></span>
                    ))}
                    <input className="material-chip-input" value={codeDraft} placeholder={(m.codes ?? []).length ? 'Outro código…' : 'ex.: 138dr'}
                      onChange={(e) => setCodeDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addCodes(codeDraft); } }}
                      onBlur={() => addCodes(codeDraft)} aria-label="Novo código" />
                  </div>
                </Field>
                <Field label="Título da tela de código"><input className="input" value={m.gateTitle} onChange={(e) => set('gateTitle', e.target.value)} placeholder="Digite o código do seu vídeo" /></Field>
                <Field label="Texto da tela de código"><textarea className="input" rows={2} value={m.gateText} onChange={(e) => set('gateText', e.target.value)} placeholder="Coloque abaixo o código que apareceu no vídeo para liberar o material completo." /></Field>
                <Field label="Texto do botão"><input className="input" value={m.buttonLabel} onChange={(e) => set('buttonLabel', e.target.value)} placeholder="Acessar material" /></Field>
              </>
            )}
          </section>

          <section className="panel-card">
            <div className="material-side-head">
              <h2 className="section-title">Arquivos para baixar</h2>
              <button type="button" className="btn btn-sm" onClick={() => fileInput.current?.click()}><Upload size={12} /> Enviar</button>
            </div>
            <input ref={fileInput} type="file" multiple accept={MATERIAL_FILE_ACCEPT} hidden onChange={(e) => { void uploadFiles(e.target.files); e.target.value = ''; }} />
            {m.files.length === 0 && uploading.length === 0 && <p className="text-sm text-muted">PDF, planilha, documento, apresentação, ZIP, imagem, áudio ou vídeo, até 50 MB cada.</p>}
            <ul className="material-files">
              {m.files.map((f, i) => (
                <li key={f.url}>
                  <FileText size={15} className="text-muted" />
                  <div className="material-file-main">
                    <input className="input material-input-sm" value={f.name} onChange={(e) => updateFile(i, { name: e.target.value })} aria-label="Nome do arquivo no botão" />
                    <span className="text-xs text-muted">{f.type.toUpperCase()}{f.size ? ` · ${fileSize(f.size)}` : ''}</span>
                  </div>
                  <button type="button" className="icon-btn" disabled={i === 0} onClick={() => moveFile(i, -1)} aria-label="Subir"><ArrowUp size={13} /></button>
                  <button type="button" className="icon-btn" disabled={i === m.files.length - 1} onClick={() => moveFile(i, 1)} aria-label="Descer"><ArrowDown size={13} /></button>
                  <button type="button" className="icon-btn" onClick={() => set('files', m.files.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`}><Trash2 size={13} /></button>
                </li>
              ))}
              {uploading.map((n) => <li key={`up-${n}`} className="text-muted"><Upload size={14} /> Enviando {n}…</li>)}
            </ul>
          </section>

          <section className="panel-card">
            <div className="material-side-head">
              <h2 className="section-title">Links</h2>
              <button type="button" className="btn btn-sm" onClick={() => set('links', [...m.links, { label: '', url: '' }])}><Link2 size={12} /> Adicionar</button>
            </div>
            {m.links.length === 0 && <p className="text-sm text-muted">Notion, Drive, Figma, um vídeo… Viram botões na página.</p>}
            <ul className="material-links">
              {m.links.map((l, i) => (
                <li key={i}>
                  <input className="input material-input-sm" value={l.label} onChange={(e) => updateLink(i, { label: e.target.value })} placeholder="Texto do botão" aria-label="Texto do link" />
                  <input className="input material-input-sm" value={l.url} onChange={(e) => updateLink(i, { url: e.target.value })} placeholder="https://…" aria-label="Endereço do link" />
                  <button type="button" className="icon-btn" onClick={() => set('links', m.links.filter((_, j) => j !== i))} aria-label="Tirar link"><Trash2 size={13} /></button>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel-card">
            <h2 className="section-title">Endereço e Google</h2>
            <Field label="Endereço" hint={`${SITE_URL.replace(/^https?:\/\//, '')}/materiais/${m.slug || '…'}`}>
              <input className="input" value={m.slug} onChange={(e) => { setSlugTouched(true); set('slug', slugify(e.target.value)); }} placeholder="guia-de-agentes" />
            </Field>
            <Field label="Título no Google (opcional)"><input className="input" value={m.seoTitle ?? ''} onChange={(e) => set('seoTitle', e.target.value)} placeholder={m.title} /></Field>
            <Field label="Descrição no Google (opcional)"><textarea className="input" rows={2} value={m.seoDescription ?? ''} onChange={(e) => set('seoDescription', e.target.value)} placeholder={m.excerpt} /></Field>
            <label className="material-check">
              <Switch checked={m.noindex || m.access === 'CODE'} onChange={(v) => set('noindex', v)} label="Esconder do Google" />
              <span>Esconder do Google{m.access === 'CODE' && <small> · material por código fica sempre fora do Google</small>}</span>
            </label>
          </section>

          {!isNew && (
            <button type="button" className="btn btn-danger material-delete" onClick={() => setRemoving(true)}><Trash2 size={13} /> Excluir material</button>
          )}
        </aside>
      </div>

      {leaving && (
        <PopupDialog title="Sair sem salvar?" tone="warning" description="As mudanças deste material ainda não foram salvas." onClose={() => setLeaving(false)}
          footer={<><button type="button" className="btn" onClick={() => setLeaving(false)}>Continuar editando</button><button type="button" className="btn btn-solid material-danger-btn" onClick={() => navigate('/materiais')}>Sair sem salvar</button></>} />
      )}
      {removing && (
        <PopupDialog title="Excluir material?" tone="danger" description={<>"{m.title}" sai do site na hora e os códigos dele param de funcionar. Não dá para desfazer.</>} onClose={() => setRemoving(false)}
          footer={<><button type="button" className="btn" onClick={() => setRemoving(false)}>Cancelar</button><button type="button" className="btn btn-solid material-danger-btn" onClick={() => void remove()}>Excluir</button></>} />
      )}
    </Page>
  );
}

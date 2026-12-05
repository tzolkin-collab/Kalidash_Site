import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { filterSuggestionItems } from '@blocknote/core';
import type { PartialBlock } from '@blocknote/core';
import { pt as blockNoteLocalePt } from '@blocknote/core/locales';
import '@blocknote/mantine/style.css';
import '@blocknote/core/fonts/inter.css';
import { ArrowDown, ArrowLeft, ArrowUp, Check, ClipboardList, Copy, Columns, Crop, Divide, ExternalLink, FileText, ImagePlus, KeyRound, Layout, Link2, MousePointerClick, Plus, Trash2, Unlock, Upload, X } from 'lucide-react';
import { blogSchema, CTA_TYPE, RICH_HTML_RE, SPLIT_MEDIA_TYPE, TWO_COLUMNS_TYPE } from '../../blog/pages/articleCardBlock';
import { guideSlashItems } from '../../blog/pages/guideBlocks';
import { FormattingToolbarWithCrop } from '../../blog/pages/ImageCropToolbar';
import { uploadImageNotifying } from '../../blog/lib/blog';
import { ImageEditor } from '../../../shared/components/ImageEditor';
import { ImageDropZone } from '../../../shared/components/ImageDropZone';
import { COVER_GUIDES, COVER_MIN_WIDTH, COVER_PRESETS } from '../../../shared/lib/imagePresets';
import { useImagePicker } from '../../../shared/lib/useImagePicker';
import { deleteMaterial, emptyMaterial, fileSize, generateCode, getMaterial, getMaterialSettings, listMaterials, MATERIAL_FILE_ACCEPT, normalizeCode, saveMaterial, saveMaterialSettings, uploadMaterialFile } from '../lib/materials';
import type { Material, MaterialAccess, MaterialFile, MaterialLink, MaterialSettings } from '../lib/materials';
import { listForms, type SiteFormView } from '../../forms/lib/forms';
import { formatDate } from '../../../shared/lib/format';
import { SITE_URL } from '../../../shared/lib/site';
import { PreviewFrame } from '../../../shared/components/PreviewFrame';
import type { PreviewFocus } from '../../../shared/components/PreviewFrame';
import { useShell } from '../../../shared/lib/shell';
import { EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, SearchBox, Switch } from '../../../shared/components/ui';
import { LabelBadge, StatusBadge } from '../../../shared/components/badges';

// Materiais Kalidash (apps/api/internal/materials): páginas de entrega no site, em /materiais/<slug>. Cada material tem
// conteúdo no editor do blog, arquivos para baixar, links e o modo de acesso (livre ou por código).

const siteLink = (slug: string) => `${SITE_URL}/materiais/${slug}`;
// Link com o código de rastreio: abre direto no formulário (site, MaterialGate) e o código vai para o lead.
const codeLink = (slug: string, code: string) => `${siteLink(slug)}?codigo=${encodeURIComponent(code)}`;

function CodeLink({ code, url }: { code: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { /* sem permissão de área de transferência: o link continua visível para copiar à mão */ }
  };
  return (
    <div className="material-code-link">
      <span className="material-chip">{code}</span>
      <code title={url}>{url.replace(/^https?:\/\//, '')}</code>
      <button type="button" className="icon-btn" onClick={copy} aria-label={`Copiar o link do código ${code}`} title={copied ? 'Copiado' : 'Copiar link'}>
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </div>
  );
}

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
  const [gateOpen, setGateOpen] = useState(false);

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
        <button type="button" className="btn btn-sm" onClick={() => setGateOpen(true)}><KeyRound size={13} /> Tela de código</button>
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
                        ? <span className="material-codes"><LabelBadge tone="info" icon={<KeyRound size={11} aria-hidden="true" className="tagc-icon" />}>Código</LabelBadge> <span className="text-xs text-muted">{(m.codes ?? []).slice(0, 3).join(', ')}{(m.codes ?? []).length > 3 ? ` +${(m.codes ?? []).length - 3}` : ''}</span></span>
                        : <LabelBadge tone="neutral" icon={<Unlock size={11} aria-hidden="true" className="tagc-icon" />}>Livre</LabelBadge>}
                      {m.requireForm && <> <LabelBadge tone="neutral" icon={<ClipboardList size={11} aria-hidden="true" className="tagc-icon" />} title="Pede nome, e-mail e WhatsApp antes de abrir">Pede dados</LabelBadge></>}
                    </td>
                    <td data-label="Arquivos">{m.files.length || <span className="text-muted">—</span>}</td>
                    <td data-label="Status"><StatusBadge tone={m.published ? 'success' : 'neutral'}>{m.published ? 'Publicado' : 'Rascunho'}</StatusBadge></td>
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
      {gateOpen && <CodeScreenDialog onClose={() => setGateOpen(false)} />}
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

// ---- tela de código (uma só, para todos os materiais) ----

function CodeScreenDialog({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState<MaterialSettings | null>(null);
  const [defaults, setDefaults] = useState<MaterialSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getMaterialSettings()
      .then(({ settings, defaults: d }) => {
        // Campo igual ao padrão aparece vazio, com o padrão em cinza: fica claro que não precisa preencher.
        const blankIfDefault = (k: keyof MaterialSettings) => (settings[k] === d[k] ? '' : settings[k]);
        setDefaults(d);
        setForm({ gateTitle: blankIfDefault('gateTitle'), gateText: blankIfDefault('gateText'), buttonLabel: blankIfDefault('buttonLabel') });
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const set = (k: keyof MaterialSettings, v: string) => { setForm((p) => (p ? { ...p, [k]: v } : p)); setSaved(false); };
  const save = async () => {
    if (!form || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveMaterialSettings(form);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <PopupDialog
      title="Tela de código"
      description="A tela onde a pessoa digita o código. É uma só para todos os materiais; o código leva cada um ao seu material. Em branco, vale o texto em cinza."
      onClose={onClose}
      footer={<>
        <a className="btn" href={`${SITE_URL}/materiais`} target="_blank" rel="noreferrer">Ver no site <ExternalLink size={12} /></a>
        <button type="button" className="btn btn-solid" disabled={!form || saving} onClick={() => void save()}>{saving ? 'Salvando…' : saved ? 'Salvo' : 'Salvar'}</button>
      </>}
    >
      {error && <ErrorBanner title="Não deu certo.">{error}</ErrorBanner>}
      {!form && !error && <p className="material-gate-note">Carregando…</p>}
      {form && defaults && (
        <div className="material-gate-form">
          <Field label="Título"><input className="input" value={form.gateTitle} maxLength={255} onChange={(e) => set('gateTitle', e.target.value)} placeholder={defaults.gateTitle} /></Field>
          <Field label="Texto"><textarea className="input" rows={3} value={form.gateText} maxLength={600} onChange={(e) => set('gateText', e.target.value)} placeholder={defaults.gateText} /></Field>
          <Field label="Botão"><input className="input" value={form.buttonLabel} maxLength={80} onChange={(e) => set('buttonLabel', e.target.value)} placeholder={defaults.buttonLabel} /></Field>
          <p className="material-gate-note">O exemplo dentro do campo do código e o aviso de código errado: <a href="#/formularios/material-codigo">editar o campo</a>.</p>
        </div>
      )}
    </PopupDialog>
  );
}

// ---- editor ----

function MaterialEditorLoader({ id }: { id: string }) {
  const { navigate } = useShell();
  const [material, setMaterial] = useState<Material | null>(id === 'novo' ? emptyMaterial() : null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (id === 'novo') { setMaterial(emptyMaterial()); return; }
    setMaterial(null);
    getMaterial(id).then(setMaterial).catch((e: Error) => setError(e.message));
  }, [id]);
  // 404: o material foi excluído (por outra pessoa ou em outra aba) depois que a lista foi carregada.
  if (error && /não encontrado/i.test(error)) return (
    <Page>
      <PageHeader title="Material" back={{ label: 'Materiais', to: '/materiais' }} />
      <EmptyState title="Esse material não existe mais" action={<button type="button" className="btn btn-solid" onClick={() => navigate('/materiais')}>Ver a lista atualizada</button>}>
        Ele foi excluído depois que a lista foi aberta. Volte para a lista para ver os materiais que existem agora.
      </EmptyState>
    </Page>
  );
  if (error) return <Page><PageHeader title="Material" back={{ label: 'Materiais', to: '/materiais' }} /><ErrorBanner title="Não foi possível abrir.">{error}</ErrorBanner></Page>;
  if (!material) return <Page><EmptyState title="Abrindo o material…" /></Page>;
  return <MaterialEditor key={material.id || 'novo'} initial={material} />;
}

function MaterialEditor({ initial }: { initial: Material }) {
  const shell = useShell();
  const { navigate } = shell;
  const isNew = !initial.id;
  const [m, setM] = useState<Material>(initial);
  const [codeDraft, setCodeDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [coverEdit, setCoverEdit] = useState<{ source: File | string; mode: 'new' | 'edit' } | null>(null);
  const coverPicker = useImagePicker((file) => setCoverEdit({ source: file, mode: 'new' }));

  const set = <K extends keyof Material>(k: K, v: Material[K]) => { setM((p) => ({ ...p, [k]: v })); setDirty(true); };
  // Formulários de material criados em Formulários (o padrão é a opção vazia do seletor).
  const [materialForms, setMaterialForms] = useState<SiteFormView[]>([]);
  const [formsLoaded, setFormsLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    listForms()
      .then((f) => { if (live) setMaterialForms(f.filter((x) => x.removable)); })
      .catch(() => {})
      .finally(() => { if (live) setFormsLoaded(true); });
    return () => { live = false; };
  }, []);

  const initialContent = useRef<PartialBlock[] | undefined>(initial.bodyJson ? (JSON.parse(initial.bodyJson) as PartialBlock[]) : undefined);
  const editor = useCreateBlockNote({ schema: blogSchema, initialContent: initialContent.current as never, uploadFile: uploadImageNotifying, dictionary: blockNoteLocalePt });
  // Prévia ao lado do texto, como no blog (pedido da Carol na call de 04/12): o site desenha o material já aberto.
  const [view, setView] = useState<'edit' | 'split' | 'preview'>(() => (window.innerWidth >= 1280 ? 'split' : 'edit'));
  const [tick, setTick] = useState(0); // a cada edição: reenvia o rascunho para a prévia
  // Material montado em HTML com as peças dos guias (pelo agente, por exemplo): este editor não mantém essas peças.
  // Enquanto o texto não for mexido, salvar regrava o HTML original (mesma proteção do Blog).
  const richSource = !initial.bodyJson && RICH_HTML_RE.test(initial.body ?? '');
  const parsedHtmlRef = useRef<string | null>(null);
  const [bodyChanged, setBodyChanged] = useState(false);
  const keepBody = richSource && !bodyChanged;
  const bodyHtml = () => (keepBody ? initial.body ?? '' : editor.blocksToHTMLLossy(editor.document));
  useEffect(() => editor.onChange(() => {
    setDirty(true);
    setTick((t) => t + 1);
    if (richSource && parsedHtmlRef.current !== null) setBodyChanged(editor.blocksToHTMLLossy(editor.document) !== parsedHtmlRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [editor]);
  useEffect(() => setTick((t) => t + 1), [m]);
  const buildPayload = () => ({
    id: m.id, slug: m.slug, title: m.title || 'Título do material', excerpt: m.excerpt, coverImageUrl: m.coverImageUrl || null,
    coverImagePos: m.coverImagePos, access: m.access, files: m.files, links: m.links.filter((l) => l.url.trim()),
    noindex: m.noindex, updatedAt: m.updatedAt, body: bodyHtml(),
  });
  /** Clique na prévia: o título e o resumo vão para os campos; um trecho do texto vai para o bloco dele no editor. */
  const onPreviewFocus = (msg: PreviewFocus) => {
    setView((v) => (v === 'preview' ? 'split' : v));
    if (msg.focus === 'head') { document.querySelector<HTMLInputElement>('.material-title-input')?.focus(); return; }
    const text = (msg.text ?? '').slice(0, 60);
    if (!text) return;
    window.setTimeout(() => {
      const hit = [...document.querySelectorAll<HTMLElement>('.material-body .bn-block-content')].find((el) => {
        const t = (el.textContent ?? '').trim();
        return t && (t.startsWith(text) || text.startsWith(t.slice(0, 60)));
      });
      if (!hit) return;
      hit.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const outer = hit.closest<HTMLElement>('.bn-block-outer');
      outer?.classList.add('block-flash');
      window.setTimeout(() => outer?.classList.remove('block-flash'), 1400);
    }, 50);
  };
  // Material sem o JSON do editor (criado fora do admin, só com HTML): converte o HTML em blocos uma vez, na entrada.
  useLayoutEffect(() => {
    if (!initial.bodyJson && initial.body) {
      editor.replaceBlocks(editor.document, editor.tryParseHTMLToBlocks(initial.body));
      setDirty(false);
    }
    if (richSource) parsedHtmlRef.current = editor.blocksToHTMLLossy(editor.document);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onTitle = (v: string) => {
    // Endereço automático pelo título; depois de publicado uma vez ele fica fixo (a API faz a mesma regra).
    setM((p) => ({ ...p, title: v, slug: p.publishedAt ? p.slug : slugify(v) }));
    setDirty(true);
  };

  // Material por código sempre tem ao menos um código: se não tiver, o editor cria um sozinho.
  const chooseAccess = (v: MaterialAccess) => {
    setM((p) => ({ ...p, access: v, codes: v === 'CODE' && !(p.codes ?? []).length ? [generateCode()] : p.codes }));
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

  const save = async () => {
    if (saving) return;
    if (!m.title.trim()) { setError('Dê um título ao material.'); return; }
    if (codeDraft.trim()) addCodes(codeDraft);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let pendingCodes = codeDraft.trim() ? [...new Set([...(m.codes ?? []), ...codeDraft.split(/[,;\n]/).map(normalizeCode).filter(Boolean)])] : (m.codes ?? []);
      if (m.access === 'CODE' && !pendingCodes.length) {
        pendingCodes = [generateCode()];
        setM((p) => ({ ...p, codes: pendingCodes }));
      }
      const saved = await saveMaterial(isNew ? null : m.id, {
        title: m.title, slug: m.slug, excerpt: m.excerpt, body: bodyHtml(), bodyJson: keepBody ? undefined : JSON.stringify(editor.document),
        coverImageUrl: m.coverImageUrl ?? '', coverImagePos: m.coverImagePos, published: m.published, access: m.access, codes: pendingCodes,
        files: m.files, links: m.links.filter((l) => l.url.trim()), gateTitle: m.gateTitle, gateText: m.gateText, buttonLabel: m.buttonLabel,
        seoTitle: m.seoTitle ?? '', seoDescription: m.seoDescription ?? '', noindex: m.noindex, requireForm: m.requireForm !== false, formId: m.formId ?? '',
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

      <div className="editor-views material-views" role="tablist" aria-label="Modo do editor">
        {(['edit', 'split', 'preview'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? 'btn-solid' : ''}`} onClick={() => setView(v)}>
            {{ edit: 'Editar', split: 'Lado a lado', preview: 'Pré-visualizar' }[v]}
          </button>
        ))}
      </div>

      <div className="material-layout" data-view={view}>
        <div className="material-preview">
          {view !== 'edit' && <PreviewFrame kind="material" tick={tick} getPayload={buildPayload} onFocus={onPreviewFocus} />}
        </div>
        <div className="material-main panel-card">
          <input className="material-title-input" value={m.title} onChange={(e) => onTitle(e.target.value)} placeholder="Título do material" aria-label="Título do material" />
          <textarea className="material-excerpt-input" rows={2} value={m.excerpt} onChange={(e) => set('excerpt', e.target.value)} placeholder="Uma frase sobre o que a pessoa vai receber." aria-label="Resumo" />
          <div className="material-cover">
            {m.coverImageUrl ? (
              <div className="material-cover-img">
                <img src={m.coverImageUrl} alt="" style={{ objectPosition: `50% ${m.coverImagePos}%` }} onDoubleClick={() => setCoverEdit({ source: m.coverImageUrl!, mode: 'edit' })} />
                <div className="material-cover-actions">
                  <button type="button" className="btn btn-sm" onClick={() => setCoverEdit({ source: m.coverImageUrl!, mode: 'edit' })}><Crop size={12} /> Enquadrar</button>
                  <button type="button" className="btn btn-sm" onClick={coverPicker.open}><ImagePlus size={12} /> Trocar capa</button>
                  <button type="button" className="btn btn-sm" onClick={() => { set('coverImageUrl', null); set('coverImagePos', 50); }}><X size={12} /> Tirar</button>
                  <label className="material-cover-pos">Faixa visível <input type="range" min={0} max={100} value={m.coverImagePos} onChange={(e) => set('coverImagePos', Number(e.target.value))} /></label>
                </div>
              </div>
            ) : (
              <ImageDropZone
                compact
                label="Adicionar capa (opcional)"
                onFile={(file) => setCoverEdit({ source: file, mode: 'new' })}
                onUrl={(url) => setCoverEdit({ source: url, mode: 'new' })}
              />
            )}
            {coverPicker.input}
            {coverEdit && (
              <ImageEditor
                source={coverEdit.source}
                mode={coverEdit.mode}
                title="Capa do material"
                presets={COVER_PRESETS}
                guides={COVER_GUIDES}
                frameLabel="Capa 16:9"
                initialFocusY={m.coverImagePos}
                minWidth={COVER_MIN_WIDTH}
                onClose={() => setCoverEdit(null)}
                onDone={({ url, focusY }) => { set('coverImageUrl', url); set('coverImagePos', focusY); setCoverEdit(null); }}
                onUseUrlAsIs={(url) => { set('coverImageUrl', url); set('coverImagePos', 50); setCoverEdit(null); }}
              />
            )}
          </div>
          <div className="material-body">
            {richSource && (
              <div className="blog-rich-notice" data-changed={bodyChanged} role={bodyChanged ? 'alert' : 'note'}>
                {bodyChanged ? (
                  <>
                    <span><strong>Salvar agora tira partes deste material que o editor não guarda:</strong> negritos e links dentro das peças e qualquer marcação própria fora delas. Você mudou o texto.</span>
                    <button type="button" className="btn btn-sm" onClick={() => {
                      editor.replaceBlocks(editor.document, editor.tryParseHTMLToBlocks(initial.body ?? ''));
                      parsedHtmlRef.current = editor.blocksToHTMLLossy(editor.document);
                      setBodyChanged(false);
                    }}>Desfazer a mudança no texto</button>
                  </>
                ) : (
                  <span>Este material foi escrito em HTML. As peças dele (sumário, cartões, passo a passo, checklist, perguntas) abrem aqui como blocos, mas o editor não guarda negrito e link dentro das peças nem marcação própria fora delas. Título, resumo, capa, arquivos, acesso e SEO podem ser mudados à vontade. <strong>Mexer no texto abaixo e salvar tira essas partes.</strong></span>
                )}
              </div>
            )}
            <BlockNoteView editor={editor} theme={shell.dark ? 'dark' : 'light'} slashMenu={false} formattingToolbar={false}>
              <FormattingToolbarWithCrop />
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
                  { title: 'Chamada com botão', subtext: 'Frase em destaque e um botão', aliases: ['cta', 'botao', 'chamada'], group: 'Layout e Mídia', icon: <MousePointerClick size={16} />,
                    onItemClick: () => editor.insertBlocks([{ type: CTA_TYPE }], editor.getTextCursorPosition().block, 'after') },
                  ...guideSlashItems(editor),
                ], query)}
              />
            </BlockNoteView>
          </div>
        </div>

        <aside className="material-side">
          <section className="panel-card">
            <h2 className="section-title">Acesso</h2>
            <div className="material-access" role="radiogroup" aria-label="Acesso ao material">
              {([['CODE', 'Por código', 'O código vai no link e a pessoa só preenche os dados. Serve para saber de qual vídeo ou post ela veio.'], ['FREE', 'Livre', 'Qualquer pessoa com o link vê tudo.']] as [MaterialAccess, string, string][]).map(([v, label, hint]) => (
                <button key={v} type="button" role="radio" aria-checked={m.access === v} className={`material-access-opt ${m.access === v ? 'on' : ''}`} onClick={() => chooseAccess(v)}>
                  {v === 'CODE' ? <KeyRound size={14} /> : <Unlock size={14} />}<span><strong>{label}</strong><small>{hint}</small></span>
                </button>
              ))}
            </div>
            {m.access === 'CODE' && (
              <>
                <Field label="Código" hint="Criado sozinho. Um por vídeo ou post (ex.: agente7), para ver de onde veio cada lead. Maiúsculas, acentos e espaços não importam.">
                  <div className="material-code-chips">
                    {(m.codes ?? []).map((c) => (
                      <span key={c} className="material-chip">{c}<button type="button" aria-label={`Tirar o código ${c}`} onClick={() => set('codes', (m.codes ?? []).filter((x) => x !== c))}><X size={11} /></button></span>
                    ))}
                    <input className="material-chip-input" value={codeDraft} placeholder={(m.codes ?? []).length ? 'Outro código…' : 'ex.: 138dr'}
                      onChange={(e) => setCodeDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addCodes(codeDraft); } }}
                      onBlur={() => addCodes(codeDraft)} aria-label="Novo código" />
                  </div>
                  {!(m.codes ?? []).length && (
                    <button type="button" className="material-link-btn" onClick={() => set('codes', [generateCode()])}>Gerar um código</button>
                  )}
                </Field>
                {(m.codes ?? []).length > 0 && m.slug && (
                  <div className="material-code-links">
                    <p className="material-gate-note">Link para mandar na automação (um por código). A pessoa abre e já cai no formulário; o lead entra com a tag "Código …" e a tag "Material".</p>
                    {(m.codes ?? []).map((c) => <CodeLink key={c} code={c} url={codeLink(m.slug, c)} />)}
                  </div>
                )}
              </>
            )}
            {m.access === 'CODE' ? (
              <p className="material-gate-note">Material por código sempre pede nome, e-mail e WhatsApp antes de abrir. Cada envio vira um lead em Leads; quem já preencheu não vê o formulário de novo.</p>
            ) : (
              <label className="material-check material-require-form">
                <Switch checked={m.requireForm !== false} onChange={(v) => set('requireForm', v)} label="Pedir dados antes de abrir" />
                <span>
                  Pedir dados antes de abrir
                  <small>
                    {m.requireForm !== false
                      ? 'A pessoa preenche nome, e-mail e WhatsApp para ver o material. Cada envio vira um lead em Leads. Quem já preencheu não vê o formulário de novo.'
                      : 'Desligado: o material abre sem pedir nada.'}
                  </small>
                </span>
              </label>
            )}
            {(m.access === 'CODE' || m.requireForm !== false) && (
              <Field
                label="Formulário"
                hint={<>As perguntas e os textos ficam em <a href={`#/formularios/${m.formId || 'material'}`} target="_blank" rel="noreferrer">Formulários</a>. Lá você também cria um formulário só para alguns materiais.</>}
              >
                <select className="input" value={m.formId ?? ''} onChange={(e) => set('formId', e.target.value)}>
                  <option value="">Formulário padrão dos materiais</option>
                  {materialForms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  {m.formId && !materialForms.some((f) => f.id === m.formId) && <option value={m.formId}>{formsLoaded ? 'Formulário excluído (vale o padrão)' : 'Carregando…'}</option>}
                </select>
              </Field>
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
            <div className="material-address">
              <span className="material-address-label">Endereço</span>
              <code>{SITE_URL.replace(/^https?:\/\//, '')}/materiais/{m.slug || slugify(m.title) || '…'}</code>
              <small>{m.publishedAt ? 'Fixo desde a primeira publicação, para não quebrar links já compartilhados.' : 'Automático pelo título. Se já existir, ganha um número no fim. Fica fixo quando publicar.'}</small>
            </div>
            <div className="material-serp" aria-label="Prévia no Google">
              <span className="material-serp-url">{SITE_URL.replace(/^https?:\/\//, '')} › materiais › {m.slug || slugify(m.title) || '…'}</span>
              <span className="material-serp-title">{(m.seoTitle || m.title || 'Título do material').trim()}</span>
              <span className="material-serp-desc">{(m.seoDescription || m.excerpt || 'A descrição aparece aqui. Sem descrição, o Google usa o resumo do material.').trim()}</span>
            </div>
            <Field label="Título no Google" hint={`${(m.seoTitle || m.title).length}/60 · em branco, usa o título do material`}>
              <input className="input" value={m.seoTitle ?? ''} maxLength={255} onChange={(e) => set('seoTitle', e.target.value)} placeholder={m.title || 'Título do material'} />
            </Field>
            <Field label="Descrição no Google" hint={`${(m.seoDescription || m.excerpt).length}/160 · em branco, usa o resumo`}>
              <textarea className="input" rows={3} value={m.seoDescription ?? ''} maxLength={500} onChange={(e) => set('seoDescription', e.target.value)} placeholder={m.excerpt || 'Uma ou duas frases dizendo o que a pessoa leva.'} />
            </Field>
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

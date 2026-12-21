import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { filterSuggestionItems } from '@blocknote/core';
import type { PartialBlock } from '@blocknote/core';
import { pt as blockNoteLocalePt } from '@blocknote/core/locales';
import '@blocknote/mantine/style.css';
import '@blocknote/core/fonts/inter.css';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Copy, Columns, Crop, Divide, ExternalLink, FileText, ImagePlus, KeyRound, Layout, Link2, MousePointerClick, Plus, Trash2, Unlock, Upload, Users, X } from 'lucide-react';
import { blogSchema, CTA_TYPE, RICH_HTML_RE, SPLIT_MEDIA_TYPE, TWO_COLUMNS_TYPE } from '../../blog/pages/articleCardBlock';
import { guideSlashItems } from '../../blog/pages/guideBlocks';
import { FormattingToolbarWithCrop } from '../../blog/pages/ImageCropToolbar';
import { uploadImageNotifying } from '../../blog/lib/blog';
import { ImageEditor } from '../../../shared/components/ImageEditor';
import { ImageDropZone } from '../../../shared/components/ImageDropZone';
import { COVER_GUIDES, COVER_MIN_WIDTH, COVER_PRESETS } from '../../../shared/lib/imagePresets';
import { useImagePicker } from '../../../shared/lib/useImagePicker';
import { deleteMaterial, emptyMaterial, fileSize, generateCode, getMaterial, listMaterials, MATERIAL_FILE_ACCEPT, normalizeCode, saveMaterial, uploadMaterialFile } from '../lib/materials';
import type { Material, MaterialAccess, MaterialFile, MaterialLink } from '../lib/materials';
import { gatePlaceholders, mayBeTransparent } from '../lib/materialGate';
import '../materials.css';
import { countsByMaterialCode, formatEmailsList, leadMaterialCode, leadsForMaterial } from '../lib/materialLeads';
import { listForms, type SiteFormView } from '../../forms/lib/forms';
import { leadsStore } from '../../crm/mocks/leads';
import type { Lead } from '../../../shared/domain';
import { useStore } from '../../../shared/lib/store';
import { formatDate } from '../../../shared/lib/format';
import { SITE_URL } from '../../../shared/lib/site';
import { PreviewFrame } from '../../../shared/components/PreviewFrame';
import type { PreviewFocus } from '../../../shared/components/PreviewFrame';
import { useShell } from '../../../shared/lib/shell';
import { leaveTo, useLeaveGuard } from '../../../shared/lib/router';
import { EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, SearchBox, SidePanel, Switch } from '../../../shared/components/ui';
import { LabelBadge, LeadStatusBadge, StatusBadge } from '../../../shared/components/badges';

// Materiais Kalidash (apps/api/internal/materials): páginas de entrega no site, em /materiais/<slug>. Cada material tem
// conteúdo no editor do blog, arquivos para baixar, links e o modo de acesso (livre ou por código).

const siteLink = (slug: string) => `${SITE_URL}/materiais/${slug}`;
// Link com o código de acesso: no material por código o código é a senha, e sem ele o material não abre. O link vai
// direto ao formulário (site, MaterialGate) e o código fica no lead.
const codeLink = (slug: string, code: string) => `${siteLink(slug)}?codigo=${encodeURIComponent(code)}`;
// Link do material: o endereço normal, mais o primeiro código quando o material tem código. É o padrão em todo lugar.
const materialLink = (m: Pick<Material, 'slug' | 'access' | 'codes'>) =>
  m.access === 'CODE' && (m.codes ?? []).length > 0 ? codeLink(m.slug, m.codes![0]) : siteLink(m.slug);

function CodeLink({ code, url, count }: { code: string; url: string; count?: number }) {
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
      {typeof count === 'number' && (
        <span className="text-xs text-muted" title={`${count} ${count === 1 ? 'lead veio' : 'leads vieram'} por este código`}>
          {count} {count === 1 ? 'lead' : 'leads'}
        </span>
      )}
      <button type="button" className="icon-btn" onClick={copy} aria-label={`Copiar o link do código ${code}`} title={copied ? 'Copiado' : 'Copiar link'}>
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </div>
  );
}

/** Painel estilo LeadShark: mostra quem solicitou o material, com filtro por código e cópia rápida de e-mails. */
function MaterialLeadsPanel({ material, allLeads, onClose }: { material: Material; allLeads: Lead[]; onClose: () => void }) {
  const { navigate } = useShell();
  const [codeFilter, setCodeFilter] = useState<string>('all');
  const [copied, setCopied] = useState(false);

  const matched = useMemo(() => leadsForMaterial(allLeads, material.slug), [allLeads, material.slug]);
  const buckets = useMemo(() => countsByMaterialCode(matched, material.codes ?? []), [matched, material.codes]);
  const filtered = useMemo(() => {
    if (codeFilter === 'all') return matched;
    if (codeFilter === '__none__') return matched.filter((l) => !leadMaterialCode(l));
    return matched.filter((l) => leadMaterialCode(l) === codeFilter);
  }, [matched, codeFilter]);

  const emailsText = useMemo(() => formatEmailsList(filtered), [filtered]);
  const copyEmails = async () => {
    if (!emailsText) return;
    try {
      await navigator.clipboard.writeText(emailsText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* sem acesso à área de transferência */ }
  };

  return (
    <SidePanel
      title={`Leads · ${material.title}`}
      subtitle={`/materiais/${material.slug} · ${matched.length} ${matched.length === 1 ? 'lead captado' : 'leads captados'}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" disabled={!emailsText} onClick={() => void copyEmails()}>
            {copied ? <><Check size={13} /> E-mails copiados</> : <><Copy size={13} /> Copiar e-mails ({filtered.length})</>}
          </button>
          <button type="button" className="btn btn-solid" onClick={() => { onClose(); navigate('/leads'); }}>
            Abrir em Leads
          </button>
        </>
      }
    >
      <div className="form-stack">
        {(buckets.codes.length > 0 || buckets.withoutCode > 0) && (
          <div className="row-actions" style={{ flexWrap: 'wrap', gap: '6px' }}>
            <button
              type="button"
              className={`btn btn-sm ${codeFilter === 'all' ? 'btn-solid' : ''}`}
              onClick={() => setCodeFilter('all')}
            >
              Todos ({matched.length})
            </button>
            {buckets.codes.map((b) => (
              <button
                key={b.code}
                type="button"
                className={`btn btn-sm ${codeFilter === b.code ? 'btn-solid' : ''}`}
                onClick={() => setCodeFilter(b.code)}
              >
                {b.code} ({b.count})
              </button>
            ))}
            {buckets.withoutCode > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${codeFilter === '__none__' ? 'btn-solid' : ''}`}
                onClick={() => setCodeFilter('__none__')}
              >
                Sem código ({buckets.withoutCode})
              </button>
            )}
          </div>
        )}

        {filtered.length === 0 ? (
          <EmptyState title="Nenhum lead nesta lista ainda">
            Quando alguém preencher o formulário deste material{codeFilter !== 'all' && codeFilter !== '__none__' ? ` pelo código "${codeFilter}"` : ''}, o contato aparece aqui automaticamente.
          </EmptyState>
        ) : (
          <div className="table-card">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lead</th>
                    <th style={{ width: '96px' }}>Código</th>
                    <th style={{ width: '96px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((l) => {
                    const code = leadMaterialCode(l);
                    return (
                      <tr key={l.id} className="clickable" onClick={() => { onClose(); navigate('/leads'); }}>
                        <td>
                          <div className="cell-stack">
                            <span className="cell-primary">{l.name}</span>
                            <span className="text-xs text-muted">{[l.email, formatDate(l.createdAt)].filter(Boolean).join(' · ')}</span>
                          </div>
                        </td>
                        <td>{code ? <LabelBadge tone="info">{code}</LabelBadge> : <span className="text-xs text-muted">—</span>}</td>
                        <td><LeadStatusBadge status={l.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </SidePanel>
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
  const [leads] = useStore(leadsStore);
  const [items, setItems] = useState<Material[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [removing, setRemoving] = useState<Material | null>(null);
  const [leadsOf, setLeadsOf] = useState<Material | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyRowLink = async (m: Material) => {
    const url = materialLink(m);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(m.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1800);
    } catch { /* sem acesso à área de transferência */ }
  };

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
        subtitle="Guias, planilhas e templates com captura de leads."
        actions={<button type="button" className="btn btn-solid" onClick={() => navigate('/materiais/novo')}><Plus size={14} /> Novo material</button>}
      />
      {error && <ErrorBanner title="Não foi possível carregar." onRetry={load}>{error}</ErrorBanner>}
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por título, endereço ou código…" />
      </div>
      {items === null && !error && <EmptyState title="Carregando os materiais…" />}
      {items !== null && items.length === 0 && (
        <EmptyState title="Nenhum material ainda" action={<button type="button" className="btn btn-solid" onClick={() => navigate('/materiais/novo')}><Plus size={14} /> Criar o primeiro</button>}>
          Crie um material, suba os arquivos e escolha se ele é livre ou rastreado por código no link.
        </EmptyState>
      )}
      {items !== null && items.length > 0 && (
        <div className="table-card">
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <thead><tr><th>Material</th><th>Acesso</th><th>Leads</th><th>Arquivos</th><th>Status</th><th>Atualizado</th><th style={{ width: 120 }} /></tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={7}><EmptyState title="Nada encontrado">Tente outro termo.</EmptyState></td></tr>}
                {shown.map((m) => {
                  const matLeads = leadsForMaterial(leads, m.slug);
                  return (
                  <tr key={m.id} className="clickable material-row" onClick={() => navigate(`/materiais/${m.id}`)}>
                    <td className="cell-block" data-label="Material">
                      <div className="material-row-title">
                        <div className="material-row-thumb" data-plain={m.coverTransparent ? '' : undefined} aria-hidden>
                          {m.coverImageUrl
                            ? <img src={m.coverImageUrl} alt="" style={m.coverTransparent ? undefined : { objectPosition: `50% ${m.coverImagePos ?? 50}%` }} />
                            : <FileText size={14} />}
                        </div>
                        <div className="cell-stack">
                          <span className="cell-primary">{m.title}</span>
                          <span className="text-xs text-muted">/materiais/{m.slug}</span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Acesso">
                      {m.access === 'CODE' ? (
                        <div className="cell-stack">
                          <span className="material-codes"><LabelBadge tone="info" icon={<KeyRound size={11} aria-hidden="true" className="tagc-icon" />}>Por código</LabelBadge></span>
                          {(m.codes ?? []).length > 0 && (
                            <span className="text-xs text-muted">{(m.codes ?? []).slice(0, 3).join(', ')}{(m.codes ?? []).length > 3 ? ` +${(m.codes ?? []).length - 3}` : ''}</span>
                          )}
                        </div>
                      ) : (
                        <div className="tag-row">
                          <LabelBadge tone="neutral" icon={<Unlock size={11} aria-hidden="true" className="tagc-icon" />}>Livre</LabelBadge>
                        </div>
                      )}
                    </td>
                    <td data-label="Leads" className="tabular-nums" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setLeadsOf(m)}
                        title={`Ver leads de ${m.title}`}
                      >
                        <Users size={12} /> {matLeads.length}
                      </button>
                    </td>
                    <td data-label="Arquivos" className="tabular-nums">{m.files.length || <span className="text-muted">—</span>}</td>
                    <td data-label="Status"><StatusBadge tone={m.published ? 'success' : 'neutral'}>{m.published ? 'Publicado' : 'Rascunho'}</StatusBadge></td>
                    <td className="text-muted tabular-nums" data-label="Atualizado">{formatDate(m.updatedAt)}</td>
                    <td data-label="" onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions material-row-actions">
                        {m.slug && (
                          <button
                            type="button"
                            className="icon-btn"
                            title={m.access === 'CODE' && (m.codes ?? []).length > 0 ? `Copiar link (?codigo=${m.codes![0]})` : 'Copiar link do material'}
                            aria-label={`Copiar link de ${m.title}`}
                            onClick={() => void copyRowLink(m)}
                          >
                            {copiedId === m.id ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        )}
                        {m.published && <a className="icon-btn" href={materialLink(m)} target="_blank" rel="noreferrer" title="Abrir no site" aria-label={`Abrir ${m.title} no site`}><ExternalLink size={14} /></a>}
                        <button type="button" className="icon-btn" title="Excluir" aria-label={`Excluir ${m.title}`} onClick={() => setRemoving(m)}><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {leadsOf && <MaterialLeadsPanel material={leadsOf} allLeads={leads} onClose={() => setLeadsOf(null)} />}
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
  const [leads] = useStore(leadsStore);
  const isNew = !initial.id;
  const [m, setM] = useState<Material>(initial);
  const [savedSnapshot, setSavedSnapshot] = useState<Material>(initial);
  const [leadsOpen, setLeadsOpen] = useState(false);
  const materialLeads = useMemo(() => (m.slug ? leadsForMaterial(leads, m.slug) : []), [leads, m.slug]);
  const codeLeadCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of countsByMaterialCode(materialLeads, m.codes ?? []).codes) map.set(b.code, b.count);
    return map;
  }, [materialLeads, m.codes]);
  const [codeDraft, setCodeDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  useLayoutEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useLeaveGuard(() => dirtyRef.current, setLeaveTarget);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [coverEdit, setCoverEdit] = useState<{ source: File | string; mode: 'new' | 'edit' } | null>(null);
  // PNG/WebP/AVIF/GIF/SVG podem vir sem fundo (mockup de e-book): já sugere mostrar a capa inteira. A pessoa desmarca
  // se não for o caso; uma capa que já estava marcada não volta atrás sozinha.
  const guessPlainCover = (nameOrType: string) => { if (mayBeTransparent(nameOrType)) setM((p) => ({ ...p, coverTransparent: true })); };
  const coverPicker = useImagePicker((file) => { guessPlainCover(file.type || file.name); setCoverEdit({ source: file, mode: 'new' }); });

  const set = <K extends keyof Material>(k: K, v: Material[K]) => { setM((p) => ({ ...p, [k]: v })); setDirty(true); };
  // Formulários de material criados em Formulários (o padrão é a opção vazia do seletor).
  const [allForms, setAllForms] = useState<SiteFormView[]>([]);
  const [formsLoaded, setFormsLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    listForms()
      .then((f) => { if (live) setAllForms(f); })
      .catch(() => {})
      .finally(() => { if (live) setFormsLoaded(true); });
    return () => { live = false; };
  }, []);
  const materialForms = useMemo(() => allForms.filter((x) => x.removable), [allForms]);
  // O formulário que este material pede: os textos dele são o que vale quando o material não tem texto próprio.
  const gateForm = useMemo(() => allForms.find((f) => f.id === (m.formId || 'material')), [allForms, m.formId]);
  const gateHint = useMemo(() => gatePlaceholders(gateForm?.texts as Record<string, string> | undefined), [gateForm]);

  const initialContent = useRef<PartialBlock[] | undefined>(initial.bodyJson ? (JSON.parse(initial.bodyJson) as PartialBlock[]) : undefined);
  const editor = useCreateBlockNote({ schema: blogSchema, initialContent: initialContent.current as never, uploadFile: uploadImageNotifying, dictionary: blockNoteLocalePt });
  // Prévia ao lado do texto, como no blog (pedido da Carol na call de 04/12): o site desenha o material, no estado
  // aberto ou na tela que pede os dados antes de abrir.
  const [view, setView] = useState<'edit' | 'split' | 'preview'>(() => (window.innerWidth >= 1280 ? 'split' : 'edit'));
  const [previewGate, setPreviewGate] = useState(false);
  const [sideTab, setSideTab] = useState<'delivery' | 'files' | 'seo'>('delivery');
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
  useEffect(() => setTick((t) => t + 1), [m, previewGate, gateForm]);
  // Todo material pede os dados antes de abrir, livre ou por código (call de 16/12/2026).
  const asksForm = true;
  const buildPayload = () => ({
    id: m.id, slug: m.slug, title: m.title || 'Título do material', excerpt: m.excerpt, coverImageUrl: m.coverImageUrl || null,
    coverImagePos: m.coverImagePos, coverTransparent: m.coverTransparent, access: m.access, files: m.files,
    links: m.links.filter((l) => l.url.trim()), noindex: m.noindex, updatedAt: m.updatedAt, body: bodyHtml(),
    gateTitle: m.gateTitle, gateText: m.gateText, buttonLabel: m.buttonLabel,
    // needsForm: a prévia desenha a tela que pede os dados, com o formulário escolhido (sem as perguntas escondidas,
    // como na rota pública) em vez do material aberto.
    needsForm: previewGate && asksForm,
    form: previewGate && asksForm && gateForm
      ? { id: gateForm.id, steps: gateForm.steps, fields: gateForm.fields.filter((f) => !f.hidden), texts: gateForm.texts, skip: gateForm.skip }
      : undefined,
  });
  /** Clique na prévia: o título e o resumo vão para os campos; um trecho do texto vai para o bloco dele no editor. */
  const onPreviewFocus = (msg: PreviewFocus) => {
    setView((v) => (v === 'preview' ? 'split' : v));
    if (msg.focus === 'gate') { setSideTab('delivery'); window.setTimeout(() => document.querySelector<HTMLInputElement>('.material-gate-title')?.focus(), 50); return; }
    if (msg.focus === 'head') { document.querySelector<HTMLTextAreaElement>('.material-title-input')?.focus(); return; }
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
        coverImageUrl: m.coverImageUrl ?? '', coverImagePos: m.coverImagePos, coverTransparent: m.coverTransparent, published: m.published, access: m.access, codes: pendingCodes,
        files: m.files, links: m.links.filter((l) => l.url.trim()), gateTitle: m.gateTitle, gateText: m.gateText, buttonLabel: m.buttonLabel,
        seoTitle: m.seoTitle ?? '', seoDescription: m.seoDescription ?? '', noindex: m.noindex, requireForm: true, formId: m.formId ?? '',
      });
      dirtyRef.current = false;
      setDirty(false);
      setSavedSnapshot(saved);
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
      dirtyRef.current = false;
      navigate('/materiais');
    } catch (e) {
      setError((e as Error).message);
      setRemoving(false);
    }
  };

  const leave = () => (dirty ? setLeaveTarget('/materiais') : navigate('/materiais'));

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
            {!isNew && savedSnapshot.published && <a className="btn" href={materialLink(savedSnapshot)} target="_blank" rel="noreferrer">Ver no site <ExternalLink size={13} /></a>}
            <button type="button" className="btn btn-solid" disabled={saving} onClick={() => void save()}>{saving ? 'Salvando…' : dirty || isNew ? 'Salvar' : 'Salvo'}</button>
          </>
        }
      />
      {error && <ErrorBanner title="Atenção.">{error}</ErrorBanner>}
      {notice && <div className="notice" role="status"><span>{notice}</span><button type="button" className="icon-btn bare" onClick={() => setNotice(null)} aria-label="Dispensar">×</button></div>}

      <div className="material-bar">
        <div className="editor-views material-views" role="tablist" aria-label="Modo do editor">
          {(['edit', 'split', 'preview'] as const).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? 'btn-solid' : ''}`} onClick={() => setView(v)}>
              {{ edit: 'Editar', split: 'Lado a lado', preview: 'Pré-visualizar' }[v]}
            </button>
          ))}
        </div>
        {view !== 'edit' && asksForm && (
          <div className="editor-views material-views material-preview-state" role="tablist" aria-label="Estado na prévia">
            {([[false, 'Aberto'], [true, 'Antes de abrir']] as const).map(([v, label]) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={previewGate === v}
                className={`btn btn-sm ${previewGate === v ? 'btn-solid' : ''}`}
                title={v ? 'A tela que pede os dados, com o nome e a capa do material' : 'O material já aberto, com arquivos e texto'}
                onClick={() => setPreviewGate(v)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {richSource && !bodyChanged && (
          <span
            className="material-html-pill"
            title="Material criado em HTML avançado. Editar capa, acesso, arquivos e SEO preserva o HTML original; alterar o texto substitui pelo editor visual."
          >
            HTML avançado
          </span>
        )}
      </div>

      <div className="material-layout" data-view={view}>
        <div className="material-preview">
          {view !== 'edit' && <PreviewFrame kind="material" tick={tick} getPayload={buildPayload} onFocus={onPreviewFocus} />}
        </div>
        <div className="material-main">
          <textarea
            className="material-title-input"
            rows={1}
            value={m.title}
            onChange={(e) => onTitle(e.target.value.replace(/\r?\n/g, ' '))}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
            placeholder="Título do material"
            aria-label="Título do material"
          />
          <textarea className="material-excerpt-input" rows={2} value={m.excerpt} onChange={(e) => set('excerpt', e.target.value)} placeholder="Resumo curto do material." aria-label="Resumo" />
          <div className="material-cover">
            {m.coverImageUrl ? (
              <div className="material-cover-img" data-plain={m.coverTransparent ? '' : undefined}>
                <img src={m.coverImageUrl} alt="" style={m.coverTransparent ? undefined : { objectPosition: `50% ${m.coverImagePos}%` }} onDoubleClick={() => setCoverEdit({ source: m.coverImageUrl!, mode: 'edit' })} />
                <div className="material-cover-actions">
                  <button type="button" className="btn btn-sm" onClick={() => setCoverEdit({ source: m.coverImageUrl!, mode: 'edit' })}><Crop size={12} /> Enquadrar</button>
                  <button type="button" className="btn btn-sm" onClick={coverPicker.open}><ImagePlus size={12} /> Trocar</button>
                  <button type="button" className="btn btn-sm" onClick={() => { set('coverImageUrl', null); set('coverImagePos', 50); }}><X size={12} /> Tirar</button>
                  {!m.coverTransparent && (
                    <label className="material-cover-pos">Foco <input type="range" min={0} max={100} value={m.coverImagePos} onChange={(e) => set('coverImagePos', Number(e.target.value))} /></label>
                  )}
                </div>
                <label className="material-cover-plain">
                  <input type="checkbox" checked={m.coverTransparent} onChange={(e) => set('coverTransparent', e.target.checked)} />
                  <span>Imagem sem fundo<small>{m.coverTransparent ? 'Aparece inteira, sobre um fundo claro.' : 'Recortada em 16:9, como a capa do blog.'}</small></span>
                </label>
              </div>
            ) : (
              <ImageDropZone
                compact
                label="Adicionar capa (opcional)"
                onFile={(file) => { guessPlainCover(file.type || file.name); setCoverEdit({ source: file, mode: 'new' }); }}
                onUrl={(url) => { guessPlainCover(url); setCoverEdit({ source: url, mode: 'new' }); }}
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
            {richSource && bodyChanged && (
              <div className="blog-rich-notice" data-changed="true" role="alert">
                <span><strong>Texto alterado:</strong> salvar agora substitui o HTML original deste material.</span>
                <button type="button" className="btn btn-sm" onClick={() => {
                  editor.replaceBlocks(editor.document, editor.tryParseHTMLToBlocks(initial.body ?? ''));
                  parsedHtmlRef.current = editor.blocksToHTMLLossy(editor.document);
                  setBodyChanged(false);
                }}>Desfazer</button>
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
          <div className="panel-card material-side-card">
            <div className="material-side-tabs" role="tablist" aria-label="Configurações do material">
              <button type="button" role="tab" aria-selected={sideTab === 'delivery'} className={`material-side-tab ${sideTab === 'delivery' ? 'is-active' : ''}`} onClick={() => setSideTab('delivery')}>
                Entrega
              </button>
              <button type="button" role="tab" aria-selected={sideTab === 'files'} className={`material-side-tab ${sideTab === 'files' ? 'is-active' : ''}`} onClick={() => setSideTab('files')}>
                Arquivos{(m.files.length + m.links.length) > 0 ? ` (${m.files.length + m.links.length})` : ''}
              </button>
              <button type="button" role="tab" aria-selected={sideTab === 'seo'} className={`material-side-tab ${sideTab === 'seo' ? 'is-active' : ''}`} onClick={() => setSideTab('seo')}>
                SEO
              </button>
            </div>

            {sideTab === 'delivery' && (
              <div className="material-side-body">
                <div className="material-access" role="radiogroup" aria-label="Acesso ao material">
                  {([['CODE', 'Por código', 'Só abre com o código. Fora da galeria e do Google'], ['FREE', 'Livre', 'Abre sem código e aparece na galeria']] as [MaterialAccess, string, string][]).map(([v, label, hint]) => (
                    <button key={v} type="button" role="radio" aria-checked={m.access === v} className={`material-access-opt ${m.access === v ? 'on' : ''}`} onClick={() => chooseAccess(v)}>
                      {v === 'CODE' ? <KeyRound size={14} /> : <Unlock size={14} />}<span><strong>{label}</strong><small>{hint}</small></span>
                    </button>
                  ))}
                </div>
                {m.access === 'CODE' && (
                  <>
                    <Field label="Códigos de acesso" hint="A senha do material. Vai no link (?codigo=) e pode ser digitada no site.">
                      <div className="material-code-chips">
                        {(m.codes ?? []).map((c) => (
                          <span key={c} className="material-chip">{c}<button type="button" aria-label={`Tirar o código ${c}`} onClick={() => set('codes', (m.codes ?? []).filter((x) => x !== c))}><X size={11} /></button></span>
                        ))}
                        <input className="material-chip-input" value={codeDraft} placeholder={(m.codes ?? []).length ? 'Outro código…' : 'Novo código…'}
                          onChange={(e) => setCodeDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addCodes(codeDraft); } }}
                          onBlur={() => addCodes(codeDraft)} aria-label="Novo código" />
                      </div>
                      {!(m.codes ?? []).length && (
                        <button type="button" className="material-link-btn" onClick={() => set('codes', [generateCode()])}>Gerar código</button>
                      )}
                    </Field>
                    {(m.codes ?? []).length > 0 && m.slug && (
                      <div className="material-code-links">
                        <span className="material-address-label">Links prontos</span>
                        {(m.codes ?? []).map((c) => <CodeLink key={c} code={c} url={codeLink(m.slug, c)} count={codeLeadCounts.get(normalizeCode(c)) ?? 0} />)}
                      </div>
                    )}
                  </>
                )}
                {!isNew && m.slug && (
                  <div>
                    <button type="button" className="btn btn-sm" onClick={() => setLeadsOpen(true)}>
                      <Users size={12} /> Ver leads ({materialLeads.length})
                    </button>
                  </div>
                )}
                {asksForm && (
                  <>
                    <Field
                      label="Formulário"
                      hint={<a href={`#/formularios/${m.formId || 'material'}`} target="_blank" rel="noreferrer">Editar perguntas em Formulários ↗</a>}
                    >
                      <select className="input" value={m.formId ?? ''} onChange={(e) => set('formId', e.target.value)}>
                        <option value="">Formulário padrão dos materiais</option>
                        {materialForms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        {m.formId && !materialForms.some((f) => f.id === m.formId) && <option value={m.formId}>{formsLoaded ? 'Formulário excluído (vale o padrão)' : 'Carregando…'}</option>}
                      </select>
                    </Field>

                    {/* Textos só deste material na tela que pede os dados. Em branco, valem os do formulário acima —
                        por isso o placeholder mostra o texto que vale hoje. */}
                    <div className="material-gate">
                      <div className="material-side-head">
                        <span className="material-address-label">Tela de acesso deste material</span>
                        {view !== 'edit' && (
                          <button type="button" className="material-link-btn" onClick={() => setPreviewGate(true)}>Ver na prévia</button>
                        )}
                      </div>
                      <Field label="Título" hint={`${(m.gateTitle || '').length}/255`}>
                        <input
                          className="input material-gate-title"
                          value={m.gateTitle}
                          maxLength={255}
                          placeholder={gateHint.title}
                          onChange={(e) => set('gateTitle', e.target.value)}
                        />
                      </Field>
                      <Field label="Texto" hint={`${(m.gateText || '').length}/600`}>
                        <textarea
                          className="input"
                          rows={3}
                          value={m.gateText}
                          maxLength={600}
                          placeholder={gateHint.text}
                          onChange={(e) => set('gateText', e.target.value)}
                        />
                      </Field>
                      <Field label="Botão" hint={`${(m.buttonLabel || '').length}/80`}>
                        <input
                          className="input"
                          value={m.buttonLabel}
                          maxLength={80}
                          placeholder={gateHint.button}
                          onChange={(e) => set('buttonLabel', e.target.value)}
                        />
                      </Field>
                      <p className="text-xs text-muted material-gate-note">
                        Em branco, valem os textos do formulário{gateForm?.name ? ` "${gateForm.name}"` : ''}.
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}

            {sideTab === 'files' && (
              <div className="material-side-body">
                <div className="material-side-head">
                  <span className="material-address-label">Arquivos para baixar</span>
                  <button type="button" className="btn btn-sm" onClick={() => fileInput.current?.click()}><Upload size={12} /> Enviar</button>
                </div>
                <input ref={fileInput} type="file" multiple accept={MATERIAL_FILE_ACCEPT} hidden onChange={(e) => { void uploadFiles(e.target.files); e.target.value = ''; }} />
                {m.files.length === 0 && uploading.length === 0 && <p className="text-xs text-muted" style={{ margin: 0 }}>PDF, planilha, ZIP, imagem ou vídeo (até 50 MB).</p>}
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

                <div className="material-side-sep" />

                <div className="material-side-head">
                  <span className="material-address-label">Links externos</span>
                  <button type="button" className="btn btn-sm" onClick={() => set('links', [...m.links, { label: '', url: '' }])}><Link2 size={12} /> Adicionar</button>
                </div>
                {m.links.length === 0 && <p className="text-xs text-muted" style={{ margin: 0 }}>Notion, Drive, Figma ou vídeo (viram botões no topo).</p>}
                <ul className="material-links">
                  {m.links.map((l, i) => (
                    <li key={i}>
                      <input className="input material-input-sm" value={l.label} onChange={(e) => updateLink(i, { label: e.target.value })} placeholder="Texto do botão" aria-label="Texto do link" />
                      <input className="input material-input-sm" value={l.url} onChange={(e) => updateLink(i, { url: e.target.value })} placeholder="https://…" aria-label="Endereço do link" />
                      <button type="button" className="icon-btn" onClick={() => set('links', m.links.filter((_, j) => j !== i))} aria-label="Tirar link"><Trash2 size={13} /></button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {sideTab === 'seo' && (
              <div className="material-side-body">
                <div className="material-address">
                  <span className="material-address-label">Endereço</span>
                  <code>{SITE_URL.replace(/^https?:\/\//, '')}/materiais/{m.slug || slugify(m.title) || '…'}</code>
                  <small>{m.publishedAt ? 'Fixo após publicação.' : 'Gerado pelo título.'}</small>
                </div>
                <div className="material-serp" aria-label="Prévia no Google">
                  <span className="material-serp-url">{SITE_URL.replace(/^https?:\/\//, '')} › materiais › {m.slug || slugify(m.title) || '…'}</span>
                  <span className="material-serp-title">{(m.seoTitle || m.title || 'Título do material').trim()}</span>
                  <span className="material-serp-desc">{(m.seoDescription || m.excerpt || 'Resumo do material no Google.').trim()}</span>
                </div>
                <Field label="Título no Google" hint={`${(m.seoTitle || m.title).length}/60`}>
                  <input className="input" value={m.seoTitle ?? ''} maxLength={255} onChange={(e) => set('seoTitle', e.target.value)} placeholder={m.title || 'Título do material'} />
                </Field>
                <Field label="Descrição no Google" hint={`${(m.seoDescription || m.excerpt).length}/160`}>
                  <textarea className="input" rows={3} value={m.seoDescription ?? ''} maxLength={500} onChange={(e) => set('seoDescription', e.target.value)} placeholder={m.excerpt || 'Resumo nos resultados de busca.'} />
                </Field>
                <label className="material-check">
                  <Switch checked={m.noindex || m.access === 'CODE'} onChange={(v) => set('noindex', v)} label="Esconder do Google" />
                  <span>Esconder do Google{m.access === 'CODE' && <small> · automático em Por código</small>}</span>
                </label>
                {!isNew && (
                  <>
                    <div className="material-side-sep" />
                    <button type="button" className="btn btn-danger btn-sm material-delete" onClick={() => setRemoving(true)}><Trash2 size={13} /> Excluir material</button>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {leadsOpen && <MaterialLeadsPanel material={m} allLeads={leads} onClose={() => setLeadsOpen(false)} />}
      {leaveTarget && (
        <PopupDialog title="Sair sem salvar?" tone="warning" description="As mudanças deste material ainda não foram salvas." onClose={() => setLeaveTarget(null)}
          footer={<><button type="button" className="btn" onClick={() => setLeaveTarget(null)}>Continuar editando</button><button type="button" className="btn btn-solid material-danger-btn" onClick={() => { dirtyRef.current = false; const to = leaveTarget; setLeaveTarget(null); leaveTo(to); }}>Sair sem salvar</button></>} />
      )}
      {removing && (
        <PopupDialog title="Excluir material?" tone="danger" description={<>"{m.title}" sai do site na hora e os códigos dele param de funcionar. Não dá para desfazer.</>} onClose={() => setRemoving(false)}
          footer={<><button type="button" className="btn" onClick={() => setRemoving(false)}>Cancelar</button><button type="button" className="btn btn-solid material-danger-btn" onClick={() => void remove()}>Excluir</button></>} />
      )}
    </Page>
  );
}

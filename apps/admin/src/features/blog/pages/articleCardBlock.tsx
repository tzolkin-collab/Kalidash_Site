import { createContext, useContext, useEffect, useState } from 'react';
import { BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core';
import type { PartialBlock } from '@blocknote/core';
import { createReactBlockSpec } from '@blocknote/react';
import { Columns, Crop, ImagePlus, Layout, Mail, MousePointerClick, Trash2 } from 'lucide-react';
import type { Article, BlogCategory } from '../../../shared/domain';
import { formatDate } from '../../../shared/lib/format';
import { resolveAssetUrl } from '../../../shared/lib/site';
import { ImageEditor } from '../../../shared/components/ImageEditor';
import { ImageDropZone } from '../../../shared/components/ImageDropZone';
import { BODY_PRESETS, COVER_GUIDES, COVER_MIN_WIDTH, COVER_PRESETS } from '../../../shared/lib/imagePresets';
import { useImagePicker } from '../../../shared/lib/useImagePicker';
import { guideBlockSpecs } from './guideBlocks';

/** Foto em edição dentro de um bloco: arquivo/endereço novo ou a atual para reenquadrar. */
type Editing = { source: File | string; mode: 'new' | 'edit' } | null;

/* Cartão de artigo da Galeria Principal.
 *
 * É um bloco do BlockNote que aponta pra um Article real (articleId). As props são um retrato
 * do artigo — título, resumo e capa são editáveis aqui mesmo e o admin grava de volta no
 * Article quando a Galeria é salva (ver saveCardEdits em Blog.tsx). A posição do bloco no
 * documento é a ordem no site, e o primeiro cartão é o destaque (mesma regra do /blog: index 0).
 * A UI aqui é neutra (admin): o visual de verdade é o do site, visto no iframe de preview. */

export const CARD_TYPE = 'articleCard';

/** articles: artigos de verdade; flashId: cartão a destacar (clique no preview). Vai por contexto
 *  porque o BlockNote recria o DOM do bloco ao atualizar props, o que apagaria uma classe posta à mão. */
export const ArticleCardsContext = createContext<{ articles: Article[]; categories?: BlogCategory[]; flashId: string | null }>({ articles: [], categories: [], flashId: null });

/** Índice deste cartão entre os cartões do documento; recalcula quando o documento muda
 *  (arrastar um bloco não re-renderiza os vizinhos, então escutamos o editor). */
function useCardIndex(editor: { document: { id: string; type: string }[]; onChange: (cb: () => void) => () => void }, id: string) {
  const compute = () => editor.document.filter((b) => b.type === CARD_TYPE).findIndex((b) => b.id === id);
  const [index, setIndex] = useState(compute);
  useEffect(() => editor.onChange(() => setIndex(compute())), [editor, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return index;
}

const cardMeta = (a: Article) =>
  `${a.categories?.[0] || 'Kalidash'} · ${a.publishedAt ? formatDate(a.publishedAt) : 'Em breve'}`;

/** Props de um cartão a partir do artigo (retrato no momento da sincronização). */
export const cardPropsFrom = (a: Article) => ({
  articleId: a.id,
  title: a.title,
  excerpt: a.excerpt,
  coverImageUrl: a.coverImageUrl ?? '',
  coverImagePos: a.coverImagePos ?? 50,
  category: a.categories?.[0] ?? '',
  meta: cardMeta(a),
  authorName: a.authorName || 'Equipe Kalidash',
});

const createArticleCard = createReactBlockSpec(
  {
    type: CARD_TYPE,
    content: 'none',
    propSchema: {
      articleId: { default: '' },
      title: { default: '' },
      excerpt: { default: '' },
      coverImageUrl: { default: '' },
      coverImagePos: { default: 50 },
      category: { default: '' },
      meta: { default: '' },
      authorName: { default: '' },
    },
  },
  {
    // Função nomeada (componente): o BlockNote renderiza como componente e os hooks abaixo dependem disso.
    render: function ArticleCardView({ block, editor }) {
      const { articles, categories = [], flashId } = useContext(ArticleCardsContext);
      const index = useCardIndex(editor as never, block.id);
      const p = block.props;
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });
      const [editing, setEditing] = useState<Editing>(null);
      const picker = useImagePicker((file) => setEditing({ source: file, mode: 'new' }));

      if (!p.articleId) {
        const taken = new Set(editor.document.filter((b) => b.type === CARD_TYPE).map((b) => (b.props as { articleId: string }).articleId));
        const options = articles.filter((a) => a.published && !taken.has(a.id));
        return (
          <div className="gcard gcard-picker" contentEditable={false}>
            <span>Escolha o artigo deste cartão</span>
            <select value="" onChange={(e) => { const a = articles.find((x) => x.id === e.target.value); if (a) patch(cardPropsFrom(a)); }}>
              <option value="">{options.length ? 'Selecionar…' : 'Todos os artigos publicados já estão na galeria'}</option>
              {options.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
            <button type="button" onClick={() => editor.removeBlocks([block])}>Remover</button>
          </div>
        );
      }

      return (
        <div className={`gcard ${flashId === block.id ? 'block-flash' : ''}`} contentEditable={false}>
          {p.coverImageUrl
            ? <img className="gcard-cover" src={resolveAssetUrl(p.coverImageUrl)} alt="" style={{ objectPosition: `50% ${p.coverImagePos}%` }} />
            : <button type="button" className="gcard-cover gcard-cover-empty" onClick={picker.open}><ImagePlus size={14} /> Adicionar capa</button>}
          <div className="gcard-main">
            <div className="gcard-meta" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {index === 0 && <em>Destaque</em>}
              {categories.length > 0 ? (
                <select
                  className="input"
                  style={{ height: '24px', padding: '0 8px', fontSize: '11px', width: 'auto', fontWeight: 600 }}
                  value={p.category || ''}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    const datePart = p.meta.includes('·') ? p.meta.split('·').slice(1).join('·').trim() : 'Em breve';
                    patch({ category: nextCat, meta: `${nextCat || 'Kalidash'} · ${datePart}` });
                  }}
                  title="Categoria principal exibida no cartão"
                >
                  <option value="">Sem categoria</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                  {p.category && !categories.some((c) => c.name.toLowerCase() === p.category.toLowerCase()) && (
                    <option value={p.category}>{p.category}</option>
                  )}
                </select>
              ) : (
                <span>{p.meta}</span>
              )}
              {categories.length > 0 && p.meta.includes('·') && (
                <span>· {p.meta.split('·').slice(1).join('·').trim()}</span>
              )}
            </div>
            <input className="gcard-title" value={p.title} placeholder="Título" onChange={(e) => patch({ title: e.target.value })} />
            <textarea className="gcard-excerpt" value={p.excerpt} rows={2} placeholder="Resumo" onChange={(e) => patch({ excerpt: e.target.value })} />
            <div className="gcard-tools">
              {p.coverImageUrl && (
                <button type="button" onClick={() => setEditing({ source: p.coverImageUrl, mode: 'edit' })}><Crop size={12} /> Enquadrar</button>
              )}
              <button type="button" onClick={picker.open}><ImagePlus size={12} /> {p.coverImageUrl ? 'Trocar capa' : 'Adicionar capa'}</button>
              {picker.input}
              {p.coverImageUrl && (
                <span className="gcard-pos-tool" title="Que faixa da foto aparece (0% topo, 100% base)">
                  <span>Faixa:</span>
                  <input type="range" min={0} max={100} value={p.coverImagePos} aria-label="Faixa visível da capa" onChange={(e) => patch({ coverImagePos: Number(e.target.value) })} />
                </span>
              )}
              <button type="button" onClick={() => editor.removeBlocks([block])}>Tirar da galeria</button>
            </div>
          </div>
          {editing && (
            <ImageEditor
              source={editing.source}
              mode={editing.mode}
              title={`Capa de “${p.title || 'artigo'}”`}
              presets={COVER_PRESETS}
              guides={COVER_GUIDES}
              frameLabel="Lista do blog e e-mail"
              initialFocusY={p.coverImagePos}
              minWidth={COVER_MIN_WIDTH}
              onClose={() => setEditing(null)}
              onDone={({ url, focusY }) => { patch({ coverImageUrl: url, coverImagePos: focusY }); setEditing(null); }}
            />
          )}
        </div>
      );
    },
  },
);

/* ---------------- Bloco: Foto e Texto Lado a Lado ---------------- */
export const SPLIT_MEDIA_TYPE = 'splitMedia';

const createSplitMediaBlock = createReactBlockSpec(
  {
    type: SPLIT_MEDIA_TYPE,
    content: 'none',
    propSchema: {
      imageUrl: { default: '' },
      imageAlt: { default: '' },
      imagePos: { default: 'left' }, // 'left' | 'right'
      imageRatio: { default: '45' }, // '35' | '45' | '50'
      tag: { default: '' },
      title: { default: '' },
      text: { default: '' },
      caption: { default: '' },
    },
  },
  {
    render: function SplitMediaView({ block, editor }) {
      const p = block.props;
      const [editing, setEditing] = useState<Editing>(null);
      const picker = useImagePicker((file) => setEditing({ source: file, mode: 'new' }));
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });

      return (
        <div
          className={`split-editor-card pos-${p.imagePos}`}
          contentEditable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Barra Superior de Controles do Bloco */}
          <div className="split-toolbar" onMouseDown={(e) => e.stopPropagation()}>
            <span className="split-badge">
              <Layout size={12} />
              <span>Foto e Texto Lado a Lado</span>
            </span>

            <div className="split-toolbar-actions">
              <span className="split-tool-group">
                <span className="text-muted" style={{ fontSize: '11px' }}>Foto:</span>
                <button
                  type="button"
                  className={`btn-tool-pill ${p.imagePos === 'left' ? 'is-active' : ''}`}
                  onClick={() => patch({ imagePos: 'left' })}
                  title="Posicionar foto na esquerda"
                >
                  Esquerda
                </button>
                <button
                  type="button"
                  className={`btn-tool-pill ${p.imagePos === 'right' ? 'is-active' : ''}`}
                  onClick={() => patch({ imagePos: 'right' })}
                  title="Posicionar foto na direita"
                >
                  Direita
                </button>
              </span>

              <span className="split-tool-group">
                <span className="text-muted" style={{ fontSize: '11px' }}>Largura:</span>
                {(['35', '45', '50'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`btn-tool-pill ${p.imageRatio === r ? 'is-active' : ''}`}
                    onClick={() => patch({ imageRatio: r })}
                    title={`Largura da foto: ${r}%`}
                  >
                    {r}%
                  </button>
                ))}
              </span>

              <button
                type="button"
                className="btn-tool-pill is-danger"
                onClick={() => editor.removeBlocks([block])}
                title="Remover este bloco"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>

          {/* Grid Lado a Lado do Editor */}
          <div className={`split-body-grid ratio-${p.imageRatio} img-${p.imagePos}`}>
            {/* Coluna da Foto */}
            <div className="split-col-media">
              {p.imageUrl ? (
                <div className="split-image-preview-box">
                  <img src={resolveAssetUrl(p.imageUrl)} alt={p.imageAlt || ''} onDoubleClick={() => setEditing({ source: p.imageUrl, mode: 'edit' })} />
                  <div className="split-image-actions">
                    <button
                      type="button"
                      className="btn btn-xs btn-solid"
                      onClick={() => setEditing({ source: p.imageUrl, mode: 'edit' })}
                      title="Cortar, dar zoom e girar a foto (ou dois cliques nela)"
                    >
                      <Crop size={11} /> Cortar
                    </button>
                    <button type="button" className="btn btn-xs" onClick={picker.open}>
                      <ImagePlus size={11} /> Trocar
                    </button>
                    <button type="button" className="btn btn-xs" onClick={() => patch({ imageUrl: '' })} title="Tirar a foto do bloco">
                      <Trash2 size={11} />
                    </button>
                  </div>
                  {picker.input}
                </div>
              ) : (
                <ImageDropZone
                  compact
                  label="Adicionar foto"
                  hint="Arraste, cole (Ctrl+V) ou clique"
                  onFile={(file) => setEditing({ source: file, mode: 'new' })}
                  onUrl={(url) => setEditing({ source: url, mode: 'new' })}
                />
              )}

              <input
                className="split-caption-input"
                value={p.caption}
                placeholder="Legenda da foto (opcional)..."
                onChange={(e) => patch({ caption: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </div>

            {/* Coluna do Conteúdo / Texto */}
            <div className="split-col-content">
              <input
                className="split-tag-input"
                value={p.tag}
                placeholder="TAG OU ETIQUETA (EX: ANÁLISE, MÉTRICAS)"
                onChange={(e) => patch({ tag: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <input
                className="split-title-input"
                value={p.title}
                placeholder="Título da seção..."
                onChange={(e) => patch({ title: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <textarea
                className="split-text-area"
                rows={4}
                value={p.text}
                placeholder="Escreva o texto explicativo que acompanha a foto..."
                onChange={(e) => patch({ text: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </div>
          </div>

          {editing && (
            <ImageEditor
              source={editing.source}
              mode={editing.mode}
              title="Foto do bloco lado a lado"
              presets={BODY_PRESETS}
              onClose={() => setEditing(null)}
              onDone={({ url }) => { patch({ imageUrl: url }); setEditing(null); }}
              onUseUrlAsIs={(url) => { patch({ imageUrl: url }); setEditing(null); }}
            />
          )}
        </div>
      );
    },
    toExternalHTML: ({ block }) => {
      const p = block.props;
      return (
        <div className={`split-media-block ratio-${p.imageRatio} img-${p.imagePos}`} data-block="split-media">
          <div className="split-media-col">
            {p.imageUrl ? (
              <figure className="split-media-figure">
                <img src={resolveAssetUrl(p.imageUrl)} alt={p.imageAlt || p.title || ''} />
                {p.caption ? <figcaption className="split-caption">{p.caption}</figcaption> : null}
              </figure>
            ) : null}
          </div>
          <div className="split-content-col">
            {p.tag ? <span className="split-tag">{p.tag}</span> : null}
            {p.title ? <h3 className="split-title">{p.title}</h3> : null}
            {p.text ? <div className="split-text">{p.text}</div> : null}
          </div>
        </div>
      );
    },
  },
);

/* ---------------- Bloco: Duas Colunas de Texto ---------------- */
export const TWO_COLUMNS_TYPE = 'twoColumns';

const createTwoColumnsBlock = createReactBlockSpec(
  {
    type: TWO_COLUMNS_TYPE,
    content: 'none',
    propSchema: {
      colRatio: { default: '50' }, // '50' | '60-40' | '40-60'
      col1Tag: { default: '' },
      col1Title: { default: '' },
      col1Text: { default: '' },
      col2Tag: { default: '' },
      col2Title: { default: '' },
      col2Text: { default: '' },
    },
  },
  {
    render: ({ block, editor }) => {
      const p = block.props;
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });

      return (
        <div
          className="columns-editor-card"
          contentEditable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="split-toolbar" onMouseDown={(e) => e.stopPropagation()}>
            <span className="split-badge">
              <Columns size={12} />
              <span>Duas Colunas de Conteúdo</span>
            </span>

            <div className="split-toolbar-actions">
              <span className="split-tool-group">
                <span className="text-muted" style={{ fontSize: '11px' }}>Proporção:</span>
                <button
                  type="button"
                  className={`btn-tool-pill ${p.colRatio === '50' ? 'is-active' : ''}`}
                  onClick={() => patch({ colRatio: '50' })}
                >
                  50 / 50
                </button>
                <button
                  type="button"
                  className={`btn-tool-pill ${p.colRatio === '60-40' ? 'is-active' : ''}`}
                  onClick={() => patch({ colRatio: '60-40' })}
                >
                  60 / 40
                </button>
                <button
                  type="button"
                  className={`btn-tool-pill ${p.colRatio === '40-60' ? 'is-active' : ''}`}
                  onClick={() => patch({ colRatio: '40-60' })}
                >
                  40 / 60
                </button>
              </span>

              <button
                type="button"
                className="btn-tool-pill is-danger"
                onClick={() => editor.removeBlocks([block])}
                title="Remover colunas"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>

          <div className={`columns-body-grid ratio-${p.colRatio}`}>
            <div className="col-editor-pane">
              <input
                className="split-tag-input"
                value={p.col1Tag}
                placeholder="ETIQUETA DA COLUNA 1"
                onChange={(e) => patch({ col1Tag: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <input
                className="split-title-input"
                value={p.col1Title}
                placeholder="Título da coluna 1..."
                onChange={(e) => patch({ col1Title: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <textarea
                className="split-text-area"
                rows={4}
                value={p.col1Text}
                placeholder="Conteúdo da coluna 1..."
                onChange={(e) => patch({ col1Text: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </div>

            <div className="col-editor-pane">
              <input
                className="split-tag-input"
                value={p.col2Tag}
                placeholder="ETIQUETA DA COLUNA 2"
                onChange={(e) => patch({ col2Tag: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <input
                className="split-title-input"
                value={p.col2Title}
                placeholder="Título da coluna 2..."
                onChange={(e) => patch({ col2Title: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <textarea
                className="split-text-area"
                rows={4}
                value={p.col2Text}
                placeholder="Conteúdo da coluna 2..."
                onChange={(e) => patch({ col2Text: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </div>
          </div>
        </div>
      );
    },
    toExternalHTML: ({ block }) => {
      const p = block.props;
      return (
        <div className={`two-columns-block ratio-${p.colRatio}`} data-block="two-columns">
          <div className="col-item">
            {p.col1Tag ? <span className="col-tag">{p.col1Tag}</span> : null}
            {p.col1Title ? <h4 className="col-title">{p.col1Title}</h4> : null}
            {p.col1Text ? <div className="col-text">{p.col1Text}</div> : null}
          </div>
          <div className="col-item">
            {p.col2Tag ? <span className="col-tag">{p.col2Tag}</span> : null}
            {p.col2Title ? <h4 className="col-title">{p.col2Title}</h4> : null}
            {p.col2Text ? <div className="col-text">{p.col2Text}</div> : null}
          </div>
        </div>
      );
    },
  },
);

/* Chamada com botão (call de 04/12): a faixa entre réguas douradas com uma frase e um botão, a mesma dos guias
 * escritos em HTML (classe inline-cta, estilo em apps/site/.../article.module.css). Link vazio: o botão não sai. */
export const CTA_TYPE = 'inlineCta';

const createInlineCtaBlock = createReactBlockSpec(
  {
    type: CTA_TYPE,
    content: 'none',
    propSchema: {
      title: { default: '' },
      text: { default: '' },
      buttonLabel: { default: '' },
      href: { default: '' },
    },
  },
  {
    render: ({ block, editor }) => {
      const p = block.props;
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });
      const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
      return (
        <div className="cta-editor-card" contentEditable={false} onMouseDown={stop} onPointerDown={stop} onClick={stop}>
          <div className="split-toolbar" onMouseDown={stop}>
            <span className="split-badge"><MousePointerClick size={12} /><span>Chamada com botão</span></span>
            <div className="split-toolbar-actions">
              <button type="button" className="btn-tool-pill is-danger" onClick={() => editor.removeBlocks([block])} title="Remover chamada">
                <Trash2 size={12} />
              </button>
            </div>
          </div>
          <div className="cta-editor-body">
            <div className="cta-editor-text">
              <input className="split-title-input" value={p.title} placeholder="Frase em destaque (ex.: Quer tudo isso num material só?)"
                onChange={(e) => patch({ title: e.target.value })} onKeyDown={stop} />
              <textarea className="split-text-area" rows={2} value={p.text} placeholder="Complemento (opcional)"
                onChange={(e) => patch({ text: e.target.value })} onKeyDown={stop} />
            </div>
            <div className="cta-editor-button">
              <input className="split-tag-input" value={p.buttonLabel} placeholder="Texto do botão"
                onChange={(e) => patch({ buttonLabel: e.target.value })} onKeyDown={stop} />
              <input className="split-tag-input" value={p.href} placeholder="Link (https://… ou /diagnostico)"
                onChange={(e) => patch({ href: e.target.value })} onKeyDown={stop} inputMode="url" />
              <span className="cta-editor-preview" aria-hidden="true">{p.buttonLabel || 'Botão'}</span>
            </div>
          </div>
        </div>
      );
    },
    toExternalHTML: ({ block }) => {
      const p = block.props;
      const href = p.href.trim();
      const external = /^https?:\/\//i.test(href);
      return (
        <div className="inline-cta" data-block="cta">
          <p>
            {p.title ? <strong>{p.title}</strong> : null}
            {p.title && p.text ? ' ' : null}
            {p.text || null}
          </p>
          {href && p.buttonLabel ? (
            <a className="btn" href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{p.buttonLabel}</a>
          ) : null}
        </div>
      );
    },
  },
);

/* Formulário dentro do artigo: marca o lugar e guarda os textos (título, frase, botão). No site, o ArticleEnhancer
 * põe ali o formulário de inscrição (as perguntas são as de Formulários > Inscrição na newsletter). Cada bloco tem os
 * seus textos; a origem da inscrição leva o número do bloco, para comparar qual lugar do artigo converte mais. */
export const FORM_TYPE = 'siteForm';

const createSiteFormBlock = createReactBlockSpec(
  {
    type: FORM_TYPE,
    content: 'none',
    propSchema: {
      formId: { default: 'newsletter' },
      eyebrow: { default: '' },
      title: { default: '' },
      text: { default: '' },
      buttonLabel: { default: '' },
    },
  },
  {
    render: ({ block, editor }) => {
      const p = block.props;
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });
      const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
      return (
        <div className="cta-editor-card" contentEditable={false} onMouseDown={stop} onPointerDown={stop} onClick={stop}>
          <div className="split-toolbar" onMouseDown={stop}>
            <span className="split-badge"><Mail size={12} /><span>Formulário: inscrição na newsletter</span></span>
            <div className="split-toolbar-actions">
              <a className="btn-tool-pill" href="#/formularios/newsletter" target="_blank" rel="noreferrer" title="Abrir as perguntas deste formulário em Formulários">Perguntas</a>
              <button type="button" className="btn-tool-pill is-danger" onClick={() => editor.removeBlocks([block])} title="Remover formulário">
                <Trash2 size={12} />
              </button>
            </div>
          </div>
          <div className="cta-editor-body">
            <div className="cta-editor-text">
              <input className="split-tag-input" value={p.eyebrow} placeholder="Frase pequena acima do título (opcional)"
                onChange={(e) => patch({ eyebrow: e.target.value })} onKeyDown={stop} />
              <input className="split-title-input" value={p.title} placeholder="Título (ex.: Receba os próximos conteúdos por e-mail.)"
                onChange={(e) => patch({ title: e.target.value })} onKeyDown={stop} />
              <textarea className="split-text-area" rows={2} value={p.text} placeholder="Frase de apoio (opcional)"
                onChange={(e) => patch({ text: e.target.value })} onKeyDown={stop} />
            </div>
            <div className="cta-editor-button">
              <input className="split-tag-input" value={p.buttonLabel} placeholder="Texto do botão (padrão: Quero receber)"
                onChange={(e) => patch({ buttonLabel: e.target.value })} onKeyDown={stop} />
              <span className="cta-editor-preview" aria-hidden="true">{p.buttonLabel || 'Quero receber'}</span>
              <small className="text-muted">Pede nome e e-mail (e as perguntas que você criar em Formulários). Quem envia entra em Newsletter &gt; Inscritos.</small>
            </div>
          </div>
        </div>
      );
    },
    toExternalHTML: ({ block }) => {
      const p = block.props;
      return (
        <div className="form-block" data-block="form" data-form={p.formId || 'newsletter'} data-eyebrow={p.eyebrow || undefined}
          data-title={p.title || undefined} data-text={p.text || undefined} data-button={p.buttonLabel || undefined}>
          <p>
            <strong>{p.title || 'Receba os próximos conteúdos por e-mail.'}</strong>
            {p.text ? ` ${p.text}` : null}
          </p>
        </div>
      );
    },
  },
);

/** HTML que o editor de blocos não mantém (peças dos guias: sumário, cartões, passo a passo, checklist, calculadora,
 *  perguntas frequentes, comparação, alerta, bloco de material). Texto assim, sem o JSON do editor, só é regravado se a
 *  pessoa mexer nele: ver keepBody em Blog.tsx e Materials.tsx. */
export const RICH_HTML_RE = /<(section|nav|dl|form|input|select|label)|class=["'][^"']*(answer|warn|formula|cards|steps|checklist|check-result|prompt|calc|gate|error-card|compare|faq|table-scroll|toc)/i;

export const blogSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    [CARD_TYPE]: createArticleCard(),
    [SPLIT_MEDIA_TYPE]: createSplitMediaBlock(),
    [TWO_COLUMNS_TYPE]: createTwoColumnsBlock(),
    [CTA_TYPE]: createInlineCtaBlock(),
    [FORM_TYPE]: createSiteFormBlock(),
    ...guideBlockSpecs,
  },
});

type Card = PartialBlock<typeof blogSchema.blockSchema>;

/** Deixa os cartões do documento em dia com os artigos de verdade: atualiza o retrato, tira os
 *  cartões de artigos que não existem mais ou foram despublicados, e (com `appendMissing`)
 *  acrescenta no fim um cartão por artigo publicado que ainda não está na galeria. */
export function syncCards(blocks: Card[], articles: Article[], appendMissing: boolean): Card[] {
  const live = new Map(articles.filter((a) => a.published && a.slug !== 'blog-global').map((a) => [a.id, a]));
  const seen = new Set<string>();
  const out: Card[] = [];
  for (const b of blocks) {
    if (b.type !== CARD_TYPE) { out.push(b); continue; }
    const id = (b.props as { articleId?: string } | undefined)?.articleId ?? '';
    if (!id) { out.push(b); continue; }
    const a = live.get(id);
    if (!a || seen.has(id)) continue;
    seen.add(id);
    out.push({ ...b, props: cardPropsFrom(a) });
  }
  if (appendMissing) {
    for (const a of live.values()) if (!seen.has(a.id)) out.push({ type: CARD_TYPE, props: cardPropsFrom(a) });
  }
  return out;
}

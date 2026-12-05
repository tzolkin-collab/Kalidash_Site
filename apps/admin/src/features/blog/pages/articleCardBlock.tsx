import { createContext, useContext, useEffect, useState } from 'react';
import { BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core';
import type { PartialBlock } from '@blocknote/core';
import { createReactBlockSpec } from '@blocknote/react';
import { Crop, ImagePlus, Trash2 } from 'lucide-react';
import type { Article, BlogCategory } from '../../../shared/domain';
import { formatDate } from '../../../shared/lib/format';
import { resolveAssetUrl } from '../../../shared/lib/site';
import { ImageEditor } from '../../../shared/components/ImageEditor';
import { ImageDropZone } from '../../../shared/components/ImageDropZone';
import { BODY_PRESETS, COVER_GUIDES, COVER_MIN_WIDTH, COVER_PRESETS } from '../../../shared/lib/imagePresets';
import { useImagePicker } from '../../../shared/lib/useImagePicker';
import { F, guideBlockSpecs, Shell } from './guideBlocks';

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
        <Shell kind={`split ratio-${p.imageRatio} img-${p.imagePos}`} label="Foto e texto" onRemove={() => editor.removeBlocks([block])}
          extra={<>
            <button type="button" className="gp-opt" onClick={() => patch({ imagePos: p.imagePos === 'left' ? 'right' : 'left' })} title="Trocar a foto de lado">
              {p.imagePos === 'left' ? 'Foto à esquerda' : 'Foto à direita'}
            </button>
            {(['35', '45', '50'] as const).map((r) => (
              <button key={r} type="button" className="gp-opt" aria-pressed={p.imageRatio === r} onClick={() => patch({ imageRatio: r })} title={`Largura da foto: ${r}%`}>{r}%</button>
            ))}
          </>}>
          <div className="gp-split-media">
            {p.imageUrl ? (
              <div className="split-image-preview-box">
                <img src={resolveAssetUrl(p.imageUrl)} alt={p.imageAlt || ''} onDoubleClick={() => setEditing({ source: p.imageUrl, mode: 'edit' })} />
                <div className="split-image-actions">
                  <button type="button" className="btn btn-xs btn-solid" onClick={() => setEditing({ source: p.imageUrl, mode: 'edit' })} title="Cortar, dar zoom e girar a foto (ou dois cliques nela)">
                    <Crop size={11} /> Cortar
                  </button>
                  <button type="button" className="btn btn-xs" onClick={picker.open}>
                    <ImagePlus size={11} /> Trocar
                  </button>
                  <button type="button" className="btn btn-xs" onClick={() => patch({ imageUrl: '' })} title="Tirar a foto do bloco" aria-label="Tirar a foto do bloco">
                    <Trash2 size={11} />
                  </button>
                </div>
                {picker.input}
              </div>
            ) : (
              <ImageDropZone compact label="Adicionar foto" hint="Arraste, cole (Ctrl+V) ou clique"
                onFile={(file) => setEditing({ source: file, mode: 'new' })}
                onUrl={(url) => setEditing({ source: url, mode: 'new' })} />
            )}
            <F cls="is-caption is-opt" value={p.caption} placeholder="Legenda da foto (opcional)" onChange={(caption) => patch({ caption })} />
          </div>
          <div className="gp-split-copy">
            <F cls="is-label is-opt" value={p.tag} placeholder="Etiqueta (opcional)" onChange={(tag) => patch({ tag })} />
            <F cls="is-coltitle" value={p.title} placeholder="Título" onChange={(title) => patch({ title })} />
            <F multi cls="is-small" value={p.text} placeholder="O texto que acompanha a foto" onChange={(text) => patch({ text })} />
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
        </Shell>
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
      const ratios: [string, string][] = [['50', '50 / 50'], ['60-40', '60 / 40'], ['40-60', '40 / 60']];
      const col = (n: 1 | 2) => (
        <div className="gp-col">
          <F cls="is-label is-opt" value={p[`col${n}Tag`]} placeholder="Etiqueta (opcional)" onChange={(v) => patch({ [`col${n}Tag`]: v })} />
          <F cls="is-coltitle" value={p[`col${n}Title`]} placeholder={`Título da coluna ${n}`} onChange={(v) => patch({ [`col${n}Title`]: v })} />
          <F multi cls="is-small" value={p[`col${n}Text`]} placeholder={`Texto da coluna ${n}`} onChange={(v) => patch({ [`col${n}Text`]: v })} />
        </div>
      );
      return (
        <Shell kind={`cols ratio-${p.colRatio}`} label="Duas colunas" onRemove={() => editor.removeBlocks([block])}
          extra={ratios.map(([value, text]) => (
            <button key={value} type="button" className="gp-opt" aria-pressed={p.colRatio === value} onClick={() => patch({ colRatio: value })} title={`Largura das colunas: ${text}`}>{text}</button>
          ))}>
          {col(1)}
          {col(2)}
        </Shell>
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
      return (
        <Shell kind="cta" label="Chamada com botão" onRemove={() => editor.removeBlocks([block])}>
          <div className="gp-cta-copy">
            <F cls="is-bold" value={p.title} placeholder="Frase em destaque (ex.: Quer tudo isso num material só?)" onChange={(title) => patch({ title })} />
            <F multi cls="is-opt" value={p.text} placeholder="Complemento (opcional)" onChange={(text) => patch({ text })} />
          </div>
          <div className="gp-cta-side">
            <span className="gp-btn"><F cls="is-btn" value={p.buttonLabel} placeholder="Texto do botão" onChange={(buttonLabel) => patch({ buttonLabel })} /></span>
            <F cls="is-link" value={p.href} placeholder="Link: https://… ou /diagnostico" onChange={(href) => patch({ href })} />
          </div>
        </Shell>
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
      // Os textos em cinza são os que o site mostra quando o campo fica vazio.
      return (
        <Shell kind="form" label="Formulário: newsletter" onRemove={() => editor.removeBlocks([block])}
          extra={<a className="gp-opt" href="#/formularios/newsletter" target="_blank" rel="noreferrer" title="Abrir as perguntas deste formulário em Formulários">Perguntas</a>}>
          <div className="gp-form-copy">
            <F cls="is-label" value={p.eyebrow} placeholder="Newsletter" onChange={(eyebrow) => patch({ eyebrow })} />
            <F cls="is-bandtitle" value={p.title} placeholder="Receba os próximos conteúdos por e-mail." onChange={(title) => patch({ title })} />
            <F multi cls="is-small" value={p.text} placeholder="Um e-mail a cada quinze dias com os novos artigos, cases e materiais sobre IA aplicada à operação." onChange={(text) => patch({ text })} />
          </div>
          <div className="gp-form-fields" title="As perguntas vêm de Formulários > Inscrição na newsletter">
            <span className="gp-fake" aria-hidden="true"><small>Nome e sobrenome</small><span>Nome e sobrenome</span></span>
            <span className="gp-fake" aria-hidden="true"><small>E-mail corporativo</small><span>voce@empresa.com.br</span></span>
            <span className="gp-btn is-gold"><F cls="is-btn" value={p.buttonLabel} placeholder="Quero receber" onChange={(buttonLabel) => patch({ buttonLabel })} /></span>
            <span className="gp-form-note" aria-hidden="true">Sem spam; você sai quando quiser. Veja a Política de Privacidade.</span>
          </div>
        </Shell>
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
export { RICH_HTML_RE } from './guideParse';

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

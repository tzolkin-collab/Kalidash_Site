import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createReactBlockSpec } from '@blocknote/react';
import type { DefaultReactSuggestionItem } from '@blocknote/react';
import { errorPartsFrom, splitLead, tocEntries } from './guideParse';
import type { DocBlock } from './guideParse';
import { ArrowDown, ArrowUp, Calculator, CircleAlert, CircleHelp, Columns, LayoutGrid, List, ListChecks, ListOrdered, MessageSquareQuote, Plus, Terminal, Trash2, TriangleAlert } from 'lucide-react';

/* Peças dos guias como blocos do editor (blog e materiais).
 *
 * São as mesmas peças que os guias escritos em HTML usam: cada bloco exporta exatamente o HTML que o site já sabe
 * desenhar (classes de apps/site/src/app/blog/[slug]/article.module.css) e que o agente recebe na descrição do campo
 * body (bodyPieces, em apps/api/mcp_tools_content.go). Mudou uma peça no site, muda nos três lugares.
 *
 * Cada bloco também sabe LER o próprio HTML (parse): um texto que o agente escreveu com essas peças abre no editor
 * como bloco, e copiar e colar um bloco funciona. O texto dentro das peças é simples (sem negrito nem link).
 *
 * Listas (cartões, passos, perguntas) ficam numa prop só, em JSON, porque as props do BlockNote são texto. */

type Item = Record<string, string>;

const readItems = (s: string): Item[] => {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is Item => Boolean(x) && typeof x === 'object') : [];
  } catch {
    return [];
  }
};
const filled = (s: string, keys: string[]) => readItems(s).filter((it) => keys.some((k) => (it[k] ?? '').trim()));
const paras = (t: string) => t.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
const txt = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Texto de um elemento sem o de um filho (ex.: o <li> sem o <strong> do título). */
const txtWithout = (el: Element, child: Element | null) => {
  if (!child) return txt(el);
  const copy = el.cloneNode(true) as Element;
  copy.querySelector(child.tagName.toLowerCase())?.remove();
  return txt(copy);
};
const is = (el: HTMLElement, tag: string, cls: string) => el.tagName === tag && el.classList.contains(cls);

/* No editor o bloco tem o desenho da peça como ela sai no site (cores, réguas e letras de article.module.css,
 * copiadas em pages.css sob .gp) e a pessoa escreve direto nela: os campos não têm caixa. O nome do bloco e o botão de
 * tirar só aparecem ao passar o mouse ou ao escrever. */
export function Shell({ kind, label, onRemove, extra, children }: { kind: string; label: string; onRemove: () => void; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className={`gp gp--${kind}`} contentEditable={false} onMouseDown={stop} onPointerDown={stop} onClick={stop}>
      <div className="gp-bar">
        <span>{label}</span>
        {extra}
        <button type="button" className="gp-x" onClick={onRemove} title="Tirar este bloco" aria-label={`Tirar o bloco ${label}`}><Trash2 size={13} /></button>
      </div>
      {children}
    </div>
  );
}

/** Campo de texto sem caixa, que cresce com o que se escreve. `multi` aceita quebra de linha. */
export function F({ value, placeholder, onChange, cls = '', multi }: { value: string; placeholder: string; onChange: (v: string) => void; cls?: string; multi?: boolean }) {
  return (
    <textarea className={`gp-f ${cls}`} rows={1} value={value} placeholder={placeholder} aria-label={placeholder}
      onChange={(e) => onChange(multi ? e.target.value : e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => { e.stopPropagation(); if (!multi && e.key === 'Enter') e.preventDefault(); }} />
  );
}

type Field = { key: string; placeholder: string; cls?: string; multi?: boolean };

/** Lista de itens de um bloco, cada um no desenho da peça; subir, descer e tirar aparecem ao passar o mouse. */
function Items({ value, fields, onChange, addLabel, mark }: { value: string; fields: Field[]; onChange: (v: string) => void; addLabel: string; mark?: 'num' | 'sign' }) {
  const saved = readItems(value);
  const items = saved.length ? saved : [{}];
  const set = (next: Item[]) => onChange(JSON.stringify(next));
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set(next);
  };
  return (
    <div className="gp-items">
      {items.map((it, i) => (
        <div className="gp-it" key={i}>
          {mark ? <span className="gp-mark" aria-hidden="true">{mark === 'num' ? i + 1 : ''}</span> : null}
          <div className="gp-it-f">
            {fields.map((f) => (
              <F key={f.key} value={it[f.key] ?? ''} placeholder={f.placeholder} cls={f.cls} multi={f.multi}
                onChange={(v) => set(items.map((x, j) => (j === i ? { ...x, [f.key]: v } : x)))} />
            ))}
          </div>
          <div className="gp-it-act">
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} title="Subir" aria-label="Subir item"><ArrowUp size={13} /></button>
            <button type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)} title="Descer" aria-label="Descer item"><ArrowDown size={13} /></button>
            <button type="button" disabled={items.length === 1} onClick={() => set(items.filter((_, j) => j !== i))} title="Tirar" aria-label="Tirar item"><Trash2 size={13} /></button>
          </div>
        </div>
      ))}
      <button type="button" className="gp-add" onClick={() => set([...items, {}])}><Plus size={13} /> {addLabel}</button>
    </div>
  );
}

/* ---------------- Resposta curta ---------------- */
const createAnswer = createReactBlockSpec(
  { type: 'guideAnswer', content: 'none', propSchema: { text: { default: '' } } },
  {
    parse: (el) => (is(el, 'DIV', 'answer') ? { text: [...el.querySelectorAll('p')].map(txt).filter(Boolean).join('\n\n') || txt(el) } : undefined),
    render: ({ block, editor }) => (
      <Shell kind="answer" label="Resposta curta" onRemove={() => editor.removeBlocks([block])}>
        <F multi value={block.props.text} placeholder="A resposta direta à pergunta do título, em duas ou três frases."
          onChange={(text) => editor.updateBlock(block, { props: { text } })} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <div className="answer" data-block="answer">{paras(block.props.text).map((p, i) => <p key={i}>{p}</p>)}</div>
    ),
  },
);

/* ---------------- Alerta ---------------- */
/** Pontos de um alerta: os <li> da lista ou, sem lista, os parágrafos. O negrito só vira título se abrir a linha
 * (um emoji antes dele entra no título); negrito no meio da frase fica como texto. */
export function warnItems(el: Element): Item[] {
  const lis = [...el.querySelectorAll('li')];
  const rows = lis.length ? lis : [...el.querySelectorAll('p')];
  return (rows.length ? rows : [el]).map((row) => splitLead(txt(row), txt(row.querySelector('strong')))).filter((it) => it.title || it.text);
}
const createWarn = createReactBlockSpec(
  { type: 'guideWarn', content: 'none', propSchema: { items: { default: '[]' } } },
  {
    parse: (el) => (is(el, 'DIV', 'warn') ? { items: JSON.stringify(warnItems(el)) } : undefined),
    render: ({ block, editor }) => (
      <Shell kind="warn" label="Alerta" onRemove={() => editor.removeBlocks([block])}>
        <Items mark="sign" value={block.props.items} addLabel="Outro ponto" onChange={(items) => editor.updateBlock(block, { props: { items } })}
          fields={[{ key: 'title', placeholder: 'Em negrito (opcional)', cls: 'is-bold is-opt' }, { key: 'text', placeholder: 'Ponto de atenção', multi: true }]} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <div className="warn" data-block="warn">
        {((items) => {
          const line = (it: Item) => <>{it.title ? <strong>{it.title}</strong> : null}{it.title && it.text ? ' ' : null}{it.text || null}</>;
          // Um ponto só sai como parágrafo (é como os guias escrevem o lembrete); vários, como lista.
          return items.length === 1 ? <p>{line(items[0])}</p> : <ul>{items.map((it, i) => <li key={i}>{line(it)}</li>)}</ul>;
        })(filled(block.props.items, ['title', 'text']))}
      </div>
    ),
  },
);

/* ---------------- Cartões lado a lado ---------------- */
const createCards = createReactBlockSpec(
  { type: 'guideCards', content: 'none', propSchema: { items: { default: '[]' } } },
  {
    parse: (el) => (is(el, 'DIV', 'cards')
      ? { items: JSON.stringify([...el.querySelectorAll('.card')].map((c) => ({ title: txt(c.querySelector('h4, h3')), text: [...c.querySelectorAll('p')].map(txt).join(' ') }))) }
      : undefined),
    render: ({ block, editor }) => (
      <Shell kind="cards" label="Cartões lado a lado" onRemove={() => editor.removeBlocks([block])}>
        <Items value={block.props.items} addLabel="Outro cartão" onChange={(items) => editor.updateBlock(block, { props: { items } })}
          fields={[{ key: 'title', placeholder: 'Título do cartão', cls: 'is-title' }, { key: 'text', placeholder: 'Texto do cartão', cls: 'is-small', multi: true }]} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <div className="cards" data-block="cards">
        {filled(block.props.items, ['title', 'text']).map((it, i) => (
          <div className="card" key={i}>{it.title ? <h4>{it.title}</h4> : null}{it.text ? <p>{it.text}</p> : null}</div>
        ))}
      </div>
    ),
  },
);

/* ---------------- Passo a passo ---------------- */
const createSteps = createReactBlockSpec(
  { type: 'guideSteps', content: 'none', propSchema: { items: { default: '[]' } } },
  {
    runsBefore: ['numberedListItem'],
    parse: (el) => (is(el, 'OL', 'steps')
      ? { items: JSON.stringify([...el.children].map((li) => { const s = li.querySelector('strong'); return { title: txt(s), text: txt(li.querySelector('span')) || txtWithout(li, s) }; })) }
      : undefined),
    render: ({ block, editor }) => (
      <Shell kind="steps" label="Passo a passo" onRemove={() => editor.removeBlocks([block])}>
        <Items mark="num" value={block.props.items} addLabel="Outro passo" onChange={(items) => editor.updateBlock(block, { props: { items } })}
          fields={[{ key: 'title', placeholder: 'Nome do passo', cls: 'is-title' }, { key: 'text', placeholder: 'O que fazer neste passo', multi: true }]} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <ol className="steps" data-block="steps">
        {filled(block.props.items, ['title', 'text']).map((it, i) => (
          <li key={i}><strong>{it.title}</strong>{it.text ? <span>{it.text}</span> : null}</li>
        ))}
      </ol>
    ),
  },
);

/* ---------------- Erro numerado (como aparece / o que custa / como evitar) ---------------- */
/** As partes de um erro: a primeira é como aparece, a marcada com `fix` (ou a última) é como evitar, e o que fica
 * no meio é o custo. Nada do original fica de fora. */
export function errorParts(el: Element) {
  const dd = [...el.querySelectorAll('dd')];
  return errorPartsFrom([...el.querySelectorAll('dt')].map(txt), dd.map(txt), dd.findIndex((d) => d.classList.contains('fix')));
}
const createError = createReactBlockSpec(
  {
    type: 'guideError',
    content: 'none',
    propSchema: {
      num: { default: '1' },
      title: { default: '' },
      symptomLabel: { default: 'Como aparece' },
      symptom: { default: '' },
      costLabel: { default: 'O que custa' },
      cost: { default: '' },
      fixLabel: { default: 'Como evitar' },
      fix: { default: '' },
    },
  },
  {
    parse: (el) => {
      if (!is(el, 'DIV', 'error-card')) return undefined;
      return { num: txt(el.querySelector('.num')) || '1', title: txt(el.querySelector('h3, h4')), ...errorParts(el) };
    },
    render: ({ block, editor }) => {
      const p = block.props;
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });
      return (
        <Shell kind="error" label="Erro numerado" onRemove={() => editor.removeBlocks([block])}>
          <F cls="is-num" value={p.num} placeholder="1" onChange={(num) => patch({ num })} />
          <F cls="is-h3" value={p.title} placeholder="Nome do erro" onChange={(title) => patch({ title })} />
          <F cls="is-label" value={p.symptomLabel} placeholder="Como aparece" onChange={(symptomLabel) => patch({ symptomLabel })} />
          <F multi value={p.symptom} placeholder="Como esse erro aparece no dia a dia" onChange={(symptom) => patch({ symptom })} />
          <div className={p.cost ? undefined : 'gp-opt-row'}>
            <F cls="is-label" value={p.costLabel} placeholder="O que custa" onChange={(costLabel) => patch({ costLabel })} />
            <F multi value={p.cost} placeholder="O que esse erro custa (opcional)" onChange={(cost) => patch({ cost })} />
          </div>
          <F cls="is-label" value={p.fixLabel} placeholder="Como evitar" onChange={(fixLabel) => patch({ fixLabel })} />
          <div className="gp-fix"><F multi value={p.fix} placeholder="O que fazer no lugar" onChange={(fix) => patch({ fix })} /></div>
        </Shell>
      );
    },
    toExternalHTML: ({ block }) => {
      const p = block.props;
      return (
        <div className="error-card" data-block="error-card">
          <span className="num">{p.num}</span>
          <h3>{p.title}</h3>
          <dl>
            {p.symptom ? <><dt>{p.symptomLabel}</dt><dd>{p.symptom}</dd></> : null}
            {p.cost ? <><dt>{p.costLabel}</dt><dd>{p.cost}</dd></> : null}
            {p.fix ? <><dt>{p.fixLabel}</dt><dd className="fix">{p.fix}</dd></> : null}
          </dl>
        </div>
      );
    },
  },
);

/* ---------------- Comparação (vago × bem-feito) ---------------- */
const createCompare = createReactBlockSpec(
  {
    type: 'guideCompare',
    content: 'none',
    propSchema: {
      badTitle: { default: 'Vago' },
      badLead: { default: '' },
      badText: { default: '' },
      goodTitle: { default: 'Bem-feito' },
      goodLead: { default: '' },
      goodText: { default: '' },
    },
  },
  {
    parse: (el) => {
      if (!is(el, 'DIV', 'compare')) return undefined;
      const side = (cls: string) => {
        const box = el.querySelector(`.${cls}`);
        const ps = box ? [...box.querySelectorAll('p')].map(txt) : [];
        return { title: txt(box?.querySelector('h4, h3')), lead: ps[0] ?? '', text: ps.slice(1).join('\n\n') };
      };
      const bad = side('bad'), good = side('good');
      return { badTitle: bad.title || 'Vago', badLead: bad.lead, badText: bad.text, goodTitle: good.title || 'Bem-feito', goodLead: good.lead, goodText: good.text };
    },
    render: ({ block, editor }) => {
      const p = block.props;
      const patch = (props: Partial<typeof p>) => editor.updateBlock(block, { props });
      return (
        <Shell kind="compare" label="Comparação" onRemove={() => editor.removeBlocks([block])}>
          <div className="gp-side is-bad">
            <F cls="is-label" value={p.badTitle} placeholder="Rótulo do lado ruim" onChange={(badTitle) => patch({ badTitle })} />
            <F multi cls="is-lead" value={p.badLead} placeholder="O exemplo ruim" onChange={(badLead) => patch({ badLead })} />
            <F multi cls="is-small is-opt" value={p.badText} placeholder="Por que não funciona (opcional)" onChange={(badText) => patch({ badText })} />
          </div>
          <div className="gp-side is-good">
            <F cls="is-label" value={p.goodTitle} placeholder="Rótulo do lado bom" onChange={(goodTitle) => patch({ goodTitle })} />
            <F multi cls="is-lead" value={p.goodLead} placeholder="O exemplo bom" onChange={(goodLead) => patch({ goodLead })} />
            <F multi cls="is-small is-opt" value={p.goodText} placeholder="Por que funciona (opcional)" onChange={(goodText) => patch({ goodText })} />
          </div>
        </Shell>
      );
    },
    toExternalHTML: ({ block }) => {
      const p = block.props;
      const side = (cls: string, title: string, lead: string, text: string) => (
        <div className={cls}>
          <h4>{title}</h4>
          {lead ? <p>{lead}</p> : null}
          {paras(text).map((t, i) => <p key={i}>{t}</p>)}
        </div>
      );
      return (
        <div className="compare" data-block="compare">
          {side('bad', p.badTitle, p.badLead, p.badText)}
          {side('good', p.goodTitle, p.goodLead, p.goodText)}
        </div>
      );
    },
  },
);

/* ---------------- Checklist que a pessoa marca ---------------- */
const createChecklist = createReactBlockSpec(
  { type: 'guideChecklist', content: 'none', propSchema: { items: { default: '[]' } } },
  {
    runsBefore: ['bulletListItem', 'checkListItem'],
    parse: (el) => {
      const list = is(el, 'UL', 'checklist') ? el : el.tagName === 'DIV' && el.dataset.block === 'checklist' ? el.querySelector('ul.checklist') : null;
      return list ? { items: JSON.stringify([...list.children].map((li) => ({ text: txt(li) }))) } : undefined;
    },
    render: ({ block, editor }) => (
      <Shell kind="checklist" label="Checklist" onRemove={() => editor.removeBlocks([block])}>
        <Items mark="sign" value={block.props.items} addLabel="Outro item" onChange={(items) => editor.updateBlock(block, { props: { items } })}
          fields={[{ key: 'text', placeholder: 'Item para marcar' }]} />
        <p className="gp-note">No site a pessoa marca os itens e vê a contagem embaixo (só no primeiro checklist do texto).</p>
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <div data-block="checklist">
        <ul className="checklist">
          {filled(block.props.items, ['text']).map((it, i) => (
            <li key={i}><label><input type="checkbox" /><span>{it.text}</span></label></li>
          ))}
        </ul>
        <p className="check-result" />
      </div>
    ),
  },
);

/* ---------------- Perguntas frequentes ---------------- */
const createFaq = createReactBlockSpec(
  { type: 'guideFaq', content: 'none', propSchema: { items: { default: '[]' } } },
  {
    parse: (el) => (is(el, 'DIV', 'faq')
      ? { items: JSON.stringify([...el.querySelectorAll('details')].map((d) => ({ q: txt(d.querySelector('summary')), a: [...d.querySelectorAll('p')].map(txt).filter(Boolean).join('\n\n') }))) }
      : undefined),
    render: ({ block, editor }) => (
      <Shell kind="faq" label="Perguntas frequentes" onRemove={() => editor.removeBlocks([block])}>
        <Items mark="sign" value={block.props.items} addLabel="Outra pergunta" onChange={(items) => editor.updateBlock(block, { props: { items } })}
          fields={[{ key: 'q', placeholder: 'Pergunta', cls: 'is-q' }, { key: 'a', placeholder: 'Resposta', cls: 'is-small', multi: true }]} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <div className="faq" data-block="faq">
        {filled(block.props.items, ['q']).map((it, i) => (
          <details key={i}>
            <summary>{it.q}</summary>
            {paras(it.a ?? '').map((t, j) => <p key={j}>{t}</p>)}
          </details>
        ))}
      </div>
    ),
  },
);

/* ---------------- Fórmula ---------------- */
const createFormula = createReactBlockSpec(
  { type: 'guideFormula', content: 'none', propSchema: { text: { default: '' } } },
  {
    parse: (el) => (is(el, 'DIV', 'formula') ? { text: txt(el) } : undefined),
    render: ({ block, editor }) => (
      <Shell kind="formula" label="Fórmula" onRemove={() => editor.removeBlocks([block])}>
        <F cls="is-formula" value={block.props.text} placeholder="ROI = (ganho − custo) ÷ custo × 100" onChange={(text) => editor.updateBlock(block, { props: { text } })} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => <div className="formula" data-block="formula">{block.props.text}</div>,
  },
);

/* ---------------- Prompt com botão Copiar ---------------- */
const createPrompt = createReactBlockSpec(
  { type: 'guidePrompt', content: 'none', propSchema: { label: { default: '' }, text: { default: '' } } },
  {
    parse: (el) => (is(el, 'DIV', 'prompt') ? { label: txt(el.querySelector('.prompt-label')), text: (el.querySelector('pre')?.textContent ?? '').trim() } : undefined),
    render: ({ block, editor }) => (
      <Shell kind="prompt" label="Prompt com botão Copiar" onRemove={() => editor.removeBlocks([block])}>
        <span className="gp-copy" aria-hidden="true">Copiar</span>
        <F cls="is-label is-opt" value={block.props.label} placeholder="Rótulo (opcional)" onChange={(label) => editor.updateBlock(block, { props: { label } })} />
        <F multi cls="is-mono" value={block.props.text} placeholder="O texto do prompt, do jeito que a pessoa vai colar." onChange={(text) => editor.updateBlock(block, { props: { text } })} />
      </Shell>
    ),
    toExternalHTML: ({ block }) => (
      <div className="prompt" data-block="prompt">
        {block.props.label ? <p className="prompt-label">{block.props.label}</p> : null}
        <pre>{block.props.text}</pre>
      </div>
    ),
  },
);

/* ---------------- Sumário (sai dos títulos do texto) ---------------- */
type TocEditor = { document: DocBlock[]; onChange(cb: () => void): () => void };

/** A lista que o sumário vai ter, acompanhando os títulos enquanto a pessoa escreve. */
function TocPreview({ editor }: { editor: TocEditor }) {
  const [entries, setEntries] = useState(() => tocEntries(editor.document));
  useEffect(() => editor.onChange(() => setEntries(tocEntries(editor.document))), [editor]);
  return entries.length ? (
    <ol className="gp-toc">{entries.map((h) => <li key={h.id}>{h.text}</li>)}</ol>
  ) : (
    <p className="gp-note">O sumário se monta sozinho com os títulos grandes (Título 2) do texto. Ainda não há nenhum.</p>
  );
}

const createToc = createReactBlockSpec(
  { type: 'guideToc', content: 'none', propSchema: { title: { default: 'Neste guia' } } },
  {
    parse: (el) => (is(el, 'NAV', 'toc') ? { title: txt(el.querySelector('.toc-title')) || 'Neste guia' } : undefined),
    render: ({ block, editor }) => (
      <Shell kind="toc" label="Sumário" onRemove={() => editor.removeBlocks([block])}>
        <F cls="is-label" value={block.props.title} placeholder="Neste guia" onChange={(title) => editor.updateBlock(block, { props: { title } })} />
        <TocPreview editor={editor as unknown as TocEditor} />
      </Shell>
    ),
    toExternalHTML: ({ block, editor }) => (
      <nav className="toc" data-block="toc">
        <p className="toc-title">{block.props.title}</p>
        <ol>{tocEntries(editor.document as unknown as DocBlock[]).map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol>
      </nav>
    ),
  },
);

export const guideBlockSpecs = {
  guideAnswer: createAnswer(),
  guideWarn: createWarn(),
  guideCards: createCards(),
  guideSteps: createSteps(),
  guideError: createError(),
  guideCompare: createCompare(),
  guideChecklist: createChecklist(),
  guideFaq: createFaq(),
  guideFormula: createFormula(),
  guidePrompt: createPrompt(),
  guideToc: createToc(),
};

type GuideType = keyof typeof guideBlockSpecs;

const MENU: { type: GuideType; title: string; subtext: string; aliases: string[]; icon: ReactElement }[] = [
  { type: 'guideToc', title: 'Sumário', subtext: 'Lista dos títulos do texto, montada sozinha', aliases: ['sumario', 'indice', 'índice', 'toc', 'neste guia'], icon: <List size={16} /> },
  { type: 'guideAnswer', title: 'Resposta curta', subtext: 'A resposta direta em destaque, logo no começo', aliases: ['resposta', 'destaque', 'resumo', 'answer', 'callout'], icon: <MessageSquareQuote size={16} /> },
  { type: 'guideWarn', title: 'Alerta', subtext: 'Caixa com pontos de atenção', aliases: ['alerta', 'aviso', 'atencao', 'atenção', 'cuidado', 'warn'], icon: <TriangleAlert size={16} /> },
  { type: 'guideCards', title: 'Cartões lado a lado', subtext: 'Título e texto em duas colunas de cartões', aliases: ['cartoes', 'cartões', 'cards', 'grade'], icon: <LayoutGrid size={16} /> },
  { type: 'guideSteps', title: 'Passo a passo', subtext: 'Passos numerados com nome e explicação', aliases: ['passos', 'passo a passo', 'etapas', 'steps', 'como fazer'], icon: <ListOrdered size={16} /> },
  { type: 'guideError', title: 'Erro numerado', subtext: 'Um erro comum: como aparece e como evitar', aliases: ['erro', 'erros', 'problema', 'error'], icon: <CircleAlert size={16} /> },
  { type: 'guideCompare', title: 'Comparação', subtext: 'Exemplo ruim e exemplo bom, lado a lado', aliases: ['comparacao', 'comparação', 'antes e depois', 'versus', 'vs', 'compare'], icon: <Columns size={16} /> },
  { type: 'guideChecklist', title: 'Checklist', subtext: 'Lista que a pessoa marca no site, com contagem', aliases: ['checklist', 'lista de verificacao', 'verificação', 'marcar'], icon: <ListChecks size={16} /> },
  { type: 'guideFaq', title: 'Perguntas frequentes', subtext: 'Perguntas que abrem e fecham', aliases: ['faq', 'perguntas', 'duvidas', 'dúvidas'], icon: <CircleHelp size={16} /> },
  { type: 'guideFormula', title: 'Fórmula', subtext: 'Uma conta em destaque entre réguas douradas', aliases: ['formula', 'conta', 'calculo', 'cálculo'], icon: <Calculator size={16} /> },
  { type: 'guidePrompt', title: 'Prompt', subtext: 'Texto para copiar, com botão Copiar', aliases: ['prompt', 'copiar', 'comando', 'ia'], icon: <Terminal size={16} /> },
];

type MenuEditor<B> = { getTextCursorPosition(): { block: B }; insertBlocks(blocks: { type: GuideType }[], ref: B, placement: 'after'): unknown };

/** Itens do menu "/" para as peças dos guias (blog e materiais usam a mesma lista). */
export function guideSlashItems<B>(editor: MenuEditor<B>): DefaultReactSuggestionItem[] {
  return MENU.map((m) => ({
    title: m.title,
    subtext: m.subtext,
    aliases: m.aliases,
    group: 'Peças de guia',
    icon: m.icon,
    onItemClick: () => { editor.insertBlocks([{ type: m.type }], editor.getTextCursorPosition().block, 'after'); },
  }));
}

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Info,
  Lightbulb,
  Link2,
  Menu,
  Play,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useShell } from '../../../shared/lib/shell';
import { ALL_DOCS, DOC_AREAS, getAdjacentDocs, getDocById, searchDocs } from '../data';
import type { DocArea, DocAudience, DocBlock, DocCalloutTone, DocSection, DocVideo } from '../data/types';
import './docs.css';

/* Documentação estilo Stripe Docs: barra fixa com troca de audiência e atalho Ctrl+K,
 * árvore hierárquica à esquerda, leitura central com emblemas HTTP e blocos de código
 * escuros, e sumário sticky à direita acompanhando a rolagem. */

function CalloutIcon({ tone }: { tone: DocCalloutTone }) {
  switch (tone) {
    case 'tip':
      return <Lightbulb size={17} aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle size={17} aria-hidden="true" />;
    case 'danger':
      return <ShieldAlert size={17} aria-hidden="true" />;
    default:
      return <Info size={17} aria-hidden="true" />;
  }
}

type TokenKind = 'plain' | 'cm' | 'str' | 'key' | 'num' | 'kw' | 'url';

const CODE_TOKEN_RE = /(#.*$|\/\/.*$|"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|https?:\/\/[^\s"'`]+|\b(?:curl|pnpm|cd|go|export|const|let|async|await|import|from|return|true|false|null)\b|\b\d+(?:\.\d+)?\b)/gm;

function tokenizeLine(line: string): { kind: TokenKind; text: string }[] {
  const out: { kind: TokenKind; text: string }[] = [];
  let last = 0;
  CODE_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CODE_TOKEN_RE.exec(line)) !== null) {
    if (m.index > last) out.push({ kind: 'plain', text: line.slice(last, m.index) });
    const tok = m[0];
    let kind: TokenKind = 'plain';
    if (tok.startsWith('#') || tok.startsWith('//')) kind = 'cm';
    else if (tok.startsWith('http://') || tok.startsWith('https://')) kind = 'url';
    else if (tok.startsWith('"') || tok.startsWith("'")) {
      const after = line.slice(m.index + tok.length);
      kind = /^\s*:/.test(after) ? 'key' : 'str';
    } else if (/^\d/.test(tok)) kind = 'num';
    else kind = 'kw';
    out.push({ kind, text: tok });
    last = m.index + tok.length;
  }
  if (last < line.length) out.push({ kind: 'plain', text: line.slice(last) });
  return out;
}

function HighlightedCode({ code }: { code: string }) {
  const lines = useMemo(() => code.split('\n'), [code]);
  return (
    <code>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {tokenizeLine(line).map((t, j) =>
            t.kind === 'plain' ? (
              <Fragment key={j}>{t.text}</Fragment>
            ) : (
              <span key={j} className={`sdocs-tok-${t.kind}`}>{t.text}</span>
            ),
          )}
          {i < lines.length - 1 ? '\n' : null}
        </Fragment>
      ))}
    </code>
  );
}

function CodeBlock({ title, language, code }: { title?: string; language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  };

  return (
    <div className="sdocs-code">
      <div className="sdocs-code-head">
        <span className="sdocs-code-title">{title ?? language}</span>
        <div className="sdocs-code-actions">
          <span className="sdocs-code-lang">{language}</span>
          <button type="button" className="sdocs-copy-btn" onClick={handleCopy}>
            {copied ? <><Check size={12} /> Copiado</> : <><Copy size={12} /> Copiar</>}
          </button>
        </div>
      </div>
      <pre className="sdocs-pre"><HighlightedCode code={code} /></pre>
    </div>
  );
}

const HTTP_CELL_RE = /^((?:GET|POST|PUT|PATCH|DELETE)(?:\s*\/\s*(?:GET|POST|PUT|PATCH|DELETE))*)\s+(\/\S.*)$/;

function TableCell({ text }: { text: string }) {
  const m = HTTP_CELL_RE.exec(text.trim());
  if (!m) return <>{text}</>;
  const methods = m[1].split('/').map((s) => s.trim()).filter(Boolean);
  return (
    <div className="sdocs-http-cell">
      {methods.map((method) => (
        <span key={method} className={`sdocs-http is-${method.toLowerCase()}`}>{method}</span>
      ))}
      <code className="sdocs-route-code">{m[2]}</code>
    </div>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function VideoThumb({ video }: { video: DocVideo }) {
  return (
    <span className="sdocs-vthumb">
      <img src={video.poster} alt="" loading="lazy" />
      <span className="sdocs-vthumb-play" aria-hidden="true"><Play size={14} fill="currentColor" /></span>
      <span className="sdocs-vthumb-time">{clock(video.seconds)}</span>
    </span>
  );
}

/** Aulas ao lado do texto: uma linha com a capa; ao clicar, o vídeo abre ali mesmo e começa a tocar. */
function VideoRows({ items }: { items: DocVideo[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="sdocs-videos">
      {items.map((video) =>
        open === video.src ? (
          <figure key={video.src} className="sdocs-vplayer">
            <video src={video.src} poster={video.poster} controls autoPlay playsInline />
            <figcaption><strong>{video.title}</strong><span>{video.caption}</span></figcaption>
          </figure>
        ) : (
          <button key={video.src} type="button" className="sdocs-vrow" onClick={() => setOpen(video.src)}>
            <VideoThumb video={video} />
            <span className="sdocs-vrow-text">
              <span className="sdocs-vrow-kicker">Aula em vídeo</span>
              <strong>{video.title}</strong>
              <span>{video.caption}</span>
            </span>
          </button>
        ),
      )}
    </div>
  );
}

/** A série inteira: um player só e a lista das aulas; ao acabar uma, segue para a próxima. */
function VideoPlaylist({ items }: { items: DocVideo[] }) {
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const video = items[index];
  const play = (next: number) => {
    setIndex(next);
    setStarted(true);
  };
  return (
    <div className="sdocs-playlist">
      <figure className="sdocs-vplayer">
        <video
          key={video.src}
          src={video.src}
          poster={video.poster}
          controls
          autoPlay={started}
          preload="none"
          playsInline
          onEnded={() => index < items.length - 1 && play(index + 1)}
        />
        <figcaption><strong>{index + 1}. {video.title}</strong><span>{video.caption}</span></figcaption>
      </figure>
      <ol className="sdocs-playlist-list">
        {items.map((item, i) => (
          <li key={item.src}>
            <button type="button" className={i === index ? 'is-active' : ''} aria-current={i === index} onClick={() => play(i)}>
              <span className="sdocs-playlist-num">{i + 1}</span>
              <span className="sdocs-playlist-title">{item.title}</span>
              <span className="sdocs-playlist-time">{clock(item.seconds)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function BlockRenderer({ block, onNavigateRoute }: { block: DocBlock; onNavigateRoute: (to: string) => void }) {
  switch (block.kind) {
    case 'heading':
      return <h2 id={`doc-sec-${block.id}`} className="sdocs-h2">{block.text}</h2>;
    case 'prose':
      return (
        <div className="sdocs-prose">
          {block.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        </div>
      );
    case 'callout':
      return (
        <aside className={`sdocs-callout is-${block.tone}`}>
          <div className="sdocs-callout-icon"><CalloutIcon tone={block.tone} /></div>
          <div className="sdocs-callout-body">
            <strong>{block.title}</strong>
            <p>{block.body}</p>
          </div>
        </aside>
      );
    case 'steps':
      return (
        <div>
          {block.title && <h3 className="sdocs-h3">{block.title}</h3>}
          <ol className="sdocs-step-list">
            {block.items.map((item, idx) => (
              <li key={idx} className="sdocs-step-item">
                <span className="sdocs-step-num" aria-hidden="true">{idx + 1}</span>
                <div className="sdocs-step-content">
                  <strong>{item.title}</strong>
                  <p>{item.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      );
    case 'table':
      return (
        <div className="sdocs-table-wrap">
          {block.caption && <div className="sdocs-table-caption">{block.caption}</div>}
          <div className="sdocs-table-scroll">
            <table className="sdocs-table">
              <thead>
                <tr>
                  {block.columns.map((col, idx) => <th key={idx}>{col}</th>)}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{cIdx === 0 ? <TableCell text={cell} /> : cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    case 'cards':
      return (
        <div className={`sdocs-card-grid ${block.columns === 2 ? 'cols-2' : ''}`}>
          {block.items.map((item, idx) => (
            <div key={idx} className="sdocs-info-card">
              <div>
                <strong>{item.title}</strong>
                {item.subtitle && <span className="sdocs-info-card-sub">{item.subtitle}</span>}
              </div>
              <p className="sdocs-info-card-desc">{item.description}</p>
              <div className="sdocs-info-card-foot">
                <span>{item.meta ?? ''}</span>
                {item.routeLink && (
                  <button type="button" className="link-inline" onClick={() => onNavigateRoute(item.routeLink!)}>
                    Abrir <ArrowUpRight size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      );
    case 'code':
      return <CodeBlock title={block.title} language={block.language} code={block.code} />;
    case 'checklist':
      return (
        <div className="sdocs-checklist">
          {block.title && <h3 className="sdocs-h3">{block.title}</h3>}
          <ul>
            {block.items.map((item, idx) => (
              <li key={idx}>
                <CheckCircle2 size={16} className="sdocs-check-icon" aria-hidden="true" />
                <div>
                  <strong>{item.label}</strong>
                  <p>{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      );
    case 'faq':
      return (
        <div className="sdocs-faq">
          {block.items.map((item, idx) => (
            <details key={idx} className="sdocs-faq-item">
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      );
    case 'videos':
      // Vídeos do onboarding hospedados no R2: nada do vídeo é baixado até a pessoa dar play.
      return block.layout === 'playlist' ? <VideoPlaylist items={block.items} /> : <VideoRows items={block.items} />;
  }
}

function groupSections(sections: DocSection[]): { group: string; items: DocSection[] }[] {
  const map = new Map<string, DocSection[]>();
  for (const s of sections) {
    const arr = map.get(s.group) ?? [];
    arr.push(s);
    map.set(s.group, arr);
  }
  return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
}

export default function Docs({ sectionId }: { sectionId?: string }) {
  const { navigate, openMenu } = useShell();
  const resolvedDoc = useMemo(() => getDocById(sectionId), [sectionId]);

  const [manualAudience, setManualAudience] = useState<{ forSection?: string; value: DocAudience } | null>(null);
  const audience: DocAudience = manualAudience && manualAudience.forSection === sectionId
    ? manualAudience.value
    : resolvedDoc.audience;
  const [area, setArea] = useState<DocArea | 'all'>('all');
  const [cmdOpen, setCmdOpen] = useState(false);
  // Só no celular: lá o índice abre e fecha, para a tela começar pelo texto.
  const [indexOpen, setIndexOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [activeHeading, setActiveHeading] = useState<string>('');
  const [linkCopied, setLinkCopied] = useState(false);
  const articleRef = useRef<HTMLElement | null>(null);

  const navDocs = useMemo(
    () => searchDocs('', audience, audience === 'team' ? area : 'all'),
    [audience, area],
  );

  const activeDoc = useMemo(() => {
    if (navDocs.some((d) => d.id === resolvedDoc.id)) return resolvedDoc;
    return navDocs[0] ?? resolvedDoc;
  }, [navDocs, resolvedDoc]);

  const groupedNav = useMemo(() => groupSections(navDocs), [navDocs]);
  const headings = useMemo(
    () => activeDoc.blocks.filter((b): b is Extract<DocBlock, { kind: 'heading' }> => b.kind === 'heading'),
    [activeDoc],
  );
  const currentHeading = headings.some((h) => h.id === activeHeading) ? activeHeading : (headings[0]?.id ?? '');
  const { prev, next } = useMemo(() => getAdjacentDocs(activeDoc), [activeDoc]);
  const searchResults = useMemo(() => searchDocs(query, 'all', 'all'), [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        setSelectedIdx(0);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (headings.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible) setActiveHeading(visible.target.id.replace(/^doc-sec-/, ''));
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0 },
    );
    for (const h of headings) {
      const el = document.getElementById(`doc-sec-${h.id}`);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, [headings]);

  const openSection = (doc: DocSection) => {
    setManualAudience({ forSection: doc.id, value: doc.audience });
    navigate(`/docs/${doc.id}`);
    setCmdOpen(false);
    setIndexOpen(false);
    articleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const switchAudience = (nextAudience: DocAudience) => {
    if (nextAudience === 'dev') setArea('all');
    const candidates = searchDocs('', nextAudience, 'all');
    const first = candidates[0] ?? ALL_DOCS.find((d) => d.audience === nextAudience);
    if (first) {
      setManualAudience({ forSection: first.id, value: nextAudience });
      navigate(`/docs/${first.id}`);
    } else {
      setManualAudience({ forSection: sectionId, value: nextAudience });
    }
  };

  const copySectionLink = () => {
    const url = `${window.location.origin}/#/docs/${activeDoc.id}`;
    navigator.clipboard?.writeText(url).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    }).catch(() => {});
  };

  const scrollToHeading = (headingId: string) => {
    setActiveHeading(headingId);
    const el = document.getElementById(`doc-sec-${headingId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="sdocs">
      <header className="sdocs-top">
        <div className="sdocs-top-left">
          <button type="button" className="mobile-menu-btn" onClick={openMenu} aria-label="Abrir menu"><Menu size={24} /></button>
          {/* O cabeçalho do admin já diz "Documentação": aqui só a troca de público, para a barra não repetir marca. */}
          <div className="sdocs-seg" role="tablist" aria-label="Público da documentação">
            <button
              type="button"
              role="tab"
              aria-selected={audience === 'team'}
              className={`sdocs-seg-btn ${audience === 'team' ? 'is-active' : ''}`}
              onClick={() => switchAudience('team')}
            >
              <Users size={13} /> Guia da Equipe
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={audience === 'dev'}
              className={`sdocs-seg-btn ${audience === 'dev' ? 'is-active' : ''}`}
              onClick={() => switchAudience('dev')}
            >
              <Code2 size={13} /> API &amp; Devs
            </button>
          </div>
        </div>

        <div className="sdocs-top-right">
          <button
            type="button"
            className="sdocs-search-trigger"
            onClick={() => { setCmdOpen(true); setSelectedIdx(0); }}
            aria-label="Buscar em toda a documentação"
          >
            <Search size={14} />
            <span>Buscar na documentação…</span>
            <kbd className="sdocs-kbd">Ctrl K</kbd>
          </button>
          <button type="button" className="btn btn-sm" onClick={copySectionLink}>
            {linkCopied ? <><Check size={13} /> Copiado</> : <><Link2 size={13} /> Copiar link</>}
          </button>
        </div>
      </header>

      <div className="sdocs-layout">
        <button
          type="button"
          className="sdocs-index-toggle"
          aria-expanded={indexOpen}
          aria-controls="sdocs-index"
          onClick={() => setIndexOpen((v) => !v)}
        >
          <span>Capítulos</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <aside id="sdocs-index" className="sdocs-sidebar" data-open={indexOpen || undefined} aria-label="Índice de capítulos">
          {audience === 'team' && (
            <div className="sdocs-persona-box">
              <span className="sdocs-persona-label">Filtrar por área</span>
              <div className="sdocs-persona-pills">
                <button
                  type="button"
                  className={`sdocs-persona-pill ${area === 'all' ? 'is-active' : ''}`}
                  onClick={() => setArea('all')}
                >
                  Todas as áreas
                </button>
                {DOC_AREAS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className={`sdocs-persona-pill ${area === a ? 'is-active' : ''}`}
                    onClick={() => setArea(a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          )}

          {groupedNav.map(({ group, items }) => (
            <div key={group} className="sdocs-nav-group">
              <div className="sdocs-nav-group-title">{group}</div>
              <ul className="sdocs-nav-list">
                {items.map((item) => {
                  const isCurrent = item.id === activeDoc.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`sdocs-nav-item ${isCurrent ? 'is-active' : ''}`}
                        onClick={() => openSection(item)}
                        aria-current={isCurrent ? 'page' : undefined}
                      >
                        <span className="sdocs-nav-title">{item.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </aside>

        <main className="sdocs-main">
          <article ref={articleRef} className="sdocs-article">
            <header className="sdocs-article-header">
              <div className="sdocs-breadcrumbs">
                <span>{activeDoc.audience === 'team' ? 'Guia da Equipe' : 'API & Devs'}</span>
                <ChevronRight size={13} aria-hidden="true" />
                <span>{activeDoc.group}</span>
              </div>
              <h1 className="sdocs-title">{activeDoc.title}</h1>
              <p className="sdocs-subtitle">{activeDoc.subtitle}</p>
              <div className="sdocs-meta-row">
                <span className="sdocs-meta-chip">
                  <Clock size={12} aria-hidden="true" /> {activeDoc.readingTime}{activeDoc.readingTime.includes('vídeo') ? '' : ' de leitura'}
                </span>
                {activeDoc.areas?.map((a) => (
                  <span key={a} className="sdocs-meta-chip">{a}</span>
                ))}
                {activeDoc.routeLink && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate(activeDoc.routeLink!)}
                  >
                    {activeDoc.routeLabel ?? 'Abrir tela no Kalidash'} <ArrowUpRight size={13} />
                  </button>
                )}
              </div>
            </header>

            <div className="sdocs-blocks">
              {activeDoc.blocks.map((block, idx) => (
                <BlockRenderer key={idx} block={block} onNavigateRoute={navigate} />
              ))}
            </div>

            <footer className="sdocs-article-footer">
              <div className="sdocs-pager">
                {prev ? (
                  <button type="button" className="sdocs-pager-btn is-prev" onClick={() => openSection(prev)}>
                    <span className="sdocs-pager-dir"><ArrowLeft size={13} /> Anterior</span>
                    <strong>{prev.title}</strong>
                  </button>
                ) : (
                  <div />
                )}

                {next ? (
                  <button type="button" className="sdocs-pager-btn is-next" onClick={() => openSection(next)}>
                    <span className="sdocs-pager-dir">Próximo <ArrowRight size={13} /></span>
                    <strong>{next.title}</strong>
                  </button>
                ) : activeDoc.audience === 'team' ? (
                  <button type="button" className="sdocs-pager-btn is-next" onClick={() => switchAudience('dev')}>
                    <span className="sdocs-pager-dir">Referência técnica <Code2 size={13} /></span>
                    <strong>Ir para API &amp; Devs</strong>
                  </button>
                ) : (
                  <button type="button" className="sdocs-pager-btn is-next" onClick={() => switchAudience('team')}>
                    <span className="sdocs-pager-dir">Voltar para operação <Users size={13} /></span>
                    <strong>Ir para Guia da Equipe</strong>
                  </button>
                )}
              </div>
            </footer>
          </article>
        </main>

        <aside className="sdocs-rail" aria-label="Nesta página">
          {headings.length > 0 && (
            <div>
              <h3 className="sdocs-rail-title">Nesta página</h3>
              <ul className="sdocs-toc-list">
                {headings.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      className={`sdocs-toc-link ${currentHeading === h.id ? 'is-active' : ''}`}
                      onClick={() => scrollToHeading(h.id)}
                    >
                      {h.text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="sdocs-rail-card">
            <strong>Resumo rápido</strong>
            <span>{activeDoc.summary}</span>
          </div>
        </aside>
      </div>

      {cmdOpen && (
        <div
          className="sdocs-cmdk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Buscar na documentação"
          onClick={() => setCmdOpen(false)}
        >
          <div className="sdocs-cmdk" onClick={(e) => e.stopPropagation()}>
            <div className="sdocs-cmdk-head">
              <Search size={16} className="text-muted" aria-hidden="true" />
              <input
                type="search"
                autoFocus
                value={query}
                placeholder="Buscar capítulos, rotas (/api/...), escopos, connect.js…"
                onChange={(e) => { setQuery(e.target.value); setSelectedIdx(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedIdx((i) => Math.min(i + 1, Math.max(0, searchResults.length - 1)));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && searchResults[selectedIdx]) {
                    e.preventDefault();
                    openSection(searchResults[selectedIdx]);
                  }
                }}
              />
              {query && (
                <button type="button" className="icon-btn bare" onClick={() => setQuery('')} aria-label="Limpar busca">
                  <X size={14} />
                </button>
              )}
              <kbd className="sdocs-kbd">Esc</kbd>
            </div>
            <div className="sdocs-cmdk-list">
              {searchResults.length === 0 ? (
                <div className="sdocs-cmdk-empty">Nenhum capítulo encontrado para “{query}”.</div>
              ) : (
                searchResults.map((doc, idx) => (
                  <button
                    key={doc.id}
                    type="button"
                    className={`sdocs-cmdk-item ${idx === selectedIdx ? 'is-selected' : ''}`}
                    onClick={() => openSection(doc)}
                  >
                    <div>
                      <strong>{doc.title}</strong>
                      <span>{doc.audience === 'team' ? 'Guia da Equipe' : 'API & Devs'} · {doc.group}</span>
                    </div>
                    <ArrowRight size={14} className="text-muted" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

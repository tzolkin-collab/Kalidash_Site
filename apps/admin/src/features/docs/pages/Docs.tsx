import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Info,
  Lightbulb,
  Link2,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { Page, PageHeader } from '../../../shared/components/ui';
import { useShell } from '../../../shared/lib/shell';
import { ALL_DOCS, TEAM_PERSONAS, getAdjacentDocs, getDocById, searchDocs } from '../data';
import type { DocAudience, DocBlock, DocCalloutTone, DocSection, TeamPersona } from '../data/types';

function CalloutIcon({ tone }: { tone: DocCalloutTone }) {
  switch (tone) {
    case 'tip':
      return <Lightbulb size={18} aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle size={18} aria-hidden="true" />;
    case 'danger':
      return <ShieldAlert size={18} aria-hidden="true" />;
    default:
      return <Info size={18} aria-hidden="true" />;
  }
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
    <div className="docs-code-wrap">
      <div className="docs-code-head">
        <span className="docs-code-title">{title ?? language}</span>
        <div className="docs-code-actions">
          <span className="docs-code-lang">{language}</span>
          <button type="button" className="docs-copy-btn" onClick={handleCopy}>
            {copied ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar</>}
          </button>
        </div>
      </div>
      <pre className="docs-pre"><code>{code}</code></pre>
    </div>
  );
}

function BlockRenderer({ block, onNavigateRoute }: { block: DocBlock; onNavigateRoute: (to: string) => void }) {
  switch (block.kind) {
    case 'heading':
      return <h2 id={`doc-sec-${block.id}`} className="docs-h2">{block.text}</h2>;
    case 'prose':
      return (
        <div className="docs-prose">
          {block.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        </div>
      );
    case 'callout':
      return (
        <aside className={`docs-callout is-${block.tone}`}>
          <div className="docs-callout-icon"><CalloutIcon tone={block.tone} /></div>
          <div className="docs-callout-body">
            <strong>{block.title}</strong>
            <p>{block.body}</p>
          </div>
        </aside>
      );
    case 'steps':
      return (
        <div className="docs-steps">
          {block.title && <h3 className="docs-h3">{block.title}</h3>}
          <ol className="docs-step-list">
            {block.items.map((item, idx) => (
              <li key={idx} className="docs-step-item">
                <span className="docs-step-num" aria-hidden="true">{idx + 1}</span>
                <div className="docs-step-content">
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
        <div className="docs-table-wrap">
          {block.caption && <div className="docs-table-caption">{block.caption}</div>}
          <div className="docs-table-scroll">
            <table className="docs-table">
              <thead>
                <tr>
                  {block.columns.map((col, idx) => <th key={idx}>{col}</th>)}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => <td key={cIdx}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    case 'cards':
      return (
        <div className={`docs-card-grid cols-${block.columns ?? 3}`}>
          {block.items.map((item, idx) => (
            <div key={idx} className="docs-info-card">
              <div className="docs-info-card-top">
                <strong>{item.title}</strong>
                {item.subtitle && <span className="docs-info-card-sub">{item.subtitle}</span>}
              </div>
              <p className="docs-info-card-desc">{item.description}</p>
              <div className="docs-info-card-foot">
                {item.meta && <span className="docs-info-card-meta">{item.meta}</span>}
                {item.routeLink && (
                  <button type="button" className="docs-inline-link" onClick={() => onNavigateRoute(item.routeLink!)}>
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
        <div className="docs-checklist">
          {block.title && <h3 className="docs-h3">{block.title}</h3>}
          <ul>
            {block.items.map((item, idx) => (
              <li key={idx}>
                <CheckCircle2 size={16} className="docs-check-icon" aria-hidden="true" />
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
        <div className="docs-faq">
          {block.items.map((item, idx) => (
            <details key={idx} className="docs-faq-item">
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      );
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
  const { navigate } = useShell();
  const resolvedDoc = useMemo(() => getDocById(sectionId), [sectionId]);

  const [manualAudience, setManualAudience] = useState<{ forSection?: string; value: DocAudience } | null>(null);
  const audience: DocAudience = manualAudience && manualAudience.forSection === sectionId
    ? manualAudience.value
    : resolvedDoc.audience;
  const [persona, setPersona] = useState<TeamPersona | 'all'>('all');
  const [query, setQuery] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const articleRef = useRef<HTMLElement | null>(null);

  const filteredDocs = useMemo(
    () => searchDocs(query, audience, audience === 'team' ? persona : 'all'),
    [query, audience, persona],
  );

  const otherAudience: DocAudience = audience === 'team' ? 'dev' : 'team';
  const otherMatches = useMemo(
    () => (query.trim() ? searchDocs(query, otherAudience, 'all') : []),
    [query, otherAudience],
  );

  const activeDoc = useMemo(() => {
    if (filteredDocs.some((d) => d.id === resolvedDoc.id)) return resolvedDoc;
    return filteredDocs[0] ?? resolvedDoc;
  }, [filteredDocs, resolvedDoc]);

  const groupedNav = useMemo(() => groupSections(filteredDocs), [filteredDocs]);
  const headings = useMemo(
    () => activeDoc.blocks.filter((b): b is Extract<DocBlock, { kind: 'heading' }> => b.kind === 'heading'),
    [activeDoc],
  );
  const { prev, next } = useMemo(() => getAdjacentDocs(activeDoc), [activeDoc]);

  const openSection = (doc: DocSection) => {
    setManualAudience({ forSection: doc.id, value: doc.audience });
    navigate(`/docs/${doc.id}`);
    articleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const switchAudience = (nextAudience: DocAudience) => {
    if (nextAudience === 'dev') setPersona('all');
    const candidates = searchDocs(query, nextAudience, 'all');
    const first = candidates[0] ?? ALL_DOCS.find((d) => d.audience === nextAudience);
    if (first) {
      setManualAudience({ forSection: first.id, value: nextAudience });
      navigate(`/docs/${first.id}`);
    } else {
      setManualAudience({ forSection: sectionId, value: nextAudience });
    }
  };

  const copySectionLink = () => {
    const url = `${window.location.origin}/docs/${activeDoc.id}`;
    navigator.clipboard?.writeText(url).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    }).catch(() => {});
  };

  const scrollToHeading = (headingId: string) => {
    const el = document.getElementById(`doc-sec-${headingId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <Page>
      <PageHeader
        title="Documentação Kalidash"
        subtitle="Manual operacional da equipe (Iago, Cezar e Carol) e referência técnica completa para desenvolvedores"
        actions={
          <button type="button" className="btn btn-secondary" onClick={copySectionLink}>
            {linkCopied ? <><Check size={15} /> Link copiado</> : <><Link2 size={15} /> Copiar link</>}
          </button>
        }
      />

      <div className="docs-toolbar">
        <div className="docs-audience-switch" role="tablist" aria-label="Público da documentação">
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'team'}
            className={`docs-audience-tab ${audience === 'team' ? 'is-active' : ''}`}
            onClick={() => switchAudience('team')}
          >
            <Users size={16} />
            <span>Guia da Equipe</span>
            <span className="docs-audience-sub">Iago, Cezar e Carol</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'dev'}
            className={`docs-audience-tab ${audience === 'dev' ? 'is-active' : ''}`}
            onClick={() => switchAudience('dev')}
          >
            <Code2 size={16} />
            <span>Guia para Devs</span>
            <span className="docs-audience-sub">API, Connect, MCP & Stack</span>
          </button>
        </div>

        <div className="docs-search-box">
          <Search size={16} className="docs-search-icon" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar em toda a documentação (ex.: qualificar, connect.js, gate, CPF, UTM)..."
            aria-label="Buscar na documentação"
          />
          {query && (
            <button type="button" className="docs-search-clear" onClick={() => setQuery('')} aria-label="Limpar busca">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {audience === 'team' && (
        <div className="docs-persona-bar">
          <span className="docs-persona-label">Filtrar por rotina:</span>
          <div className="docs-persona-pills">
            <button
              type="button"
              className={`docs-persona-pill ${persona === 'all' ? 'is-active' : ''}`}
              onClick={() => setPersona('all')}
            >
              Toda a equipe
            </button>
            {TEAM_PERSONAS.map((p) => (
              <button
                key={p}
                type="button"
                className={`docs-persona-pill ${persona === p ? 'is-active' : ''}`}
                onClick={() => setPersona(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      )}

      {query.trim() && otherMatches.length > 0 && (
        <div className="docs-cross-hint">
          <span>
            Encontramos também <strong>{otherMatches.length}</strong>{' '}
            {otherMatches.length === 1 ? 'capítulo' : 'capítulos'} em{' '}
            <strong>{otherAudience === 'dev' ? 'Guia para Devs' : 'Guia da Equipe'}</strong>.
          </span>
          <button type="button" className="docs-inline-link" onClick={() => switchAudience(otherAudience)}>
            Ver resultados em {otherAudience === 'dev' ? 'Guia para Devs' : 'Guia da Equipe'} <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div className="docs-shell">
        <aside className="docs-sidebar" aria-label="Índice de capítulos">
          {groupedNav.length === 0 ? (
            <div className="docs-empty-nav">
              <BookOpen size={20} />
              <p>Nenhum capítulo corresponde ao filtro atual.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { setQuery(''); setPersona('all'); }}
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            groupedNav.map(({ group, items }) => (
              <div key={group} className="docs-nav-group">
                <div className="docs-nav-group-title">{group}</div>
                <ul className="docs-nav-list">
                  {items.map((item) => {
                    const isCurrent = item.id === activeDoc.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`docs-nav-item ${isCurrent ? 'is-active' : ''}`}
                          onClick={() => openSection(item)}
                          aria-current={isCurrent ? 'page' : undefined}
                        >
                          <span className="docs-nav-item-title">{item.title}</span>
                          <span className="docs-nav-item-meta">
                            <span>{item.readingTime}</span>
                            {item.personas && item.personas.length > 0 && (
                              <span className="docs-persona-chip">{item.personas.join(' · ')}</span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </aside>

        <article ref={articleRef} className="docs-article">
          <header className="docs-article-header">
            <div className="docs-breadcrumbs">
              <span>{activeDoc.audience === 'team' ? 'Guia da Equipe' : 'Guia para Devs'}</span>
              <ChevronRight size={14} aria-hidden="true" />
              <span>{activeDoc.group}</span>
            </div>

            <h1 className="docs-title">{activeDoc.title}</h1>
            <p className="docs-subtitle">{activeDoc.subtitle}</p>

            <div className="docs-meta-row">
              <span className="docs-meta-item">
                <Clock size={14} aria-hidden="true" /> Leitura: {activeDoc.readingTime}
              </span>
              {activeDoc.personas && activeDoc.personas.length > 0 && (
                <div className="docs-meta-personas">
                  {activeDoc.personas.map((p) => (
                    <span key={p} className="docs-persona-chip">{p}</span>
                  ))}
                </div>
              )}
              {activeDoc.routeLink && (
                <button
                  type="button"
                  className="docs-open-route-btn"
                  onClick={() => navigate(activeDoc.routeLink!)}
                >
                  {activeDoc.routeLabel ?? 'Abrir tela no Kalidash'} <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          </header>

          {headings.length >= 2 && (
            <nav className="docs-toc" aria-label="Nesta página">
              <span className="docs-toc-label">Nesta página</span>
              <div className="docs-toc-links">
                {headings.map((h) => (
                  <button key={h.id} type="button" className="docs-toc-link" onClick={() => scrollToHeading(h.id)}>
                    {h.text}
                  </button>
                ))}
              </div>
            </nav>
          )}

          <div className="docs-blocks">
            {activeDoc.blocks.map((block, idx) => (
              <BlockRenderer key={idx} block={block} onNavigateRoute={navigate} />
            ))}
          </div>

          <footer className="docs-article-footer">
            <div className="docs-pager">
              {prev ? (
                <button type="button" className="docs-pager-btn is-prev" onClick={() => openSection(prev)}>
                  <span className="docs-pager-dir"><ArrowLeft size={14} /> Anterior</span>
                  <strong>{prev.title}</strong>
                </button>
              ) : (
                <div />
              )}

              {next ? (
                <button type="button" className="docs-pager-btn is-next" onClick={() => openSection(next)}>
                  <span className="docs-pager-dir">Próximo <ArrowRight size={14} /></span>
                  <strong>{next.title}</strong>
                </button>
              ) : activeDoc.audience === 'team' ? (
                <button type="button" className="docs-pager-btn is-next" onClick={() => switchAudience('dev')}>
                  <span className="docs-pager-dir">Explorar área técnica <Code2 size={14} /></span>
                  <strong>Ir para o Guia para Devs</strong>
                </button>
              ) : (
                <button type="button" className="docs-pager-btn is-next" onClick={() => switchAudience('team')}>
                  <span className="docs-pager-dir">Voltar para operação <Users size={14} /></span>
                  <strong>Ir para o Guia da Equipe</strong>
                </button>
              )}
            </div>
          </footer>
        </article>
      </div>
    </Page>
  );
}

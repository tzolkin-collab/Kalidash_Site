import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Image, Images, MessageCircle, RefreshCw, Video } from 'lucide-react';
import { CustomSelect, EmptyState, ErrorBanner, SidePanel } from '../../../../shared/components/ui';
import { BrandLogo } from '../../../analytics/components/SourceLogo';
import { Segmented } from '../../../analytics/components/parts';
import { FORMAT_LABEL, averages, engagementRate, formatKey, interactions, sortMedia } from '../../lib/instagram';
import type { IgComment, IgFormat, IgMedia, IgReport, IgSortKey } from '../../lib/instagram';
import { loadInstagram, loadInstagramComments, saveIgAccount, savedIgAccount } from '../../lib/instagramApi';
import { LoadingState } from '../../../../shared/components/LoadingState';

// Instagram orgânico: perfil, resumo dos últimos 28 dias e os posts recentes com alcance e engajamento, lidos da Meta
// (nada é alterado lá). Sem conta conectada mostra como conectar; número que a Meta não entrega aparece como "—".

const int = (v: number | null | undefined) => (typeof v === 'number' ? v.toLocaleString('pt-BR') : '—');
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });

const ICON = { reels: Video, video: Video, carrossel: Images, imagem: Image } as const;

const COLUMNS: { id: IgSortKey; label: string; hint: string; value: (m: IgMedia) => string }[] = [
  { id: 'reach', label: 'Alcance', hint: 'Contas diferentes que viram o post', value: (m) => int(m.reach) },
  { id: 'views', label: 'Visualizações', hint: 'Vezes que o post foi visto (inclui repetições)', value: (m) => int(m.views) },
  { id: 'likes', label: 'Curtidas', hint: 'Curtidas no post', value: (m) => int(m.likes) },
  { id: 'comments', label: 'Comentários', hint: 'Comentários no post', value: (m) => int(m.comments) },
  { id: 'saved', label: 'Salvos', hint: 'Vezes que o post foi salvo', value: (m) => int(m.saved) },
  { id: 'shares', label: 'Compart.', hint: 'Vezes que o post foi compartilhado', value: (m) => int(m.shares) },
  { id: 'rate', label: 'Engaj.', hint: 'Interações ÷ alcance', value: (m) => pct(engagementRate(m)) },
];

export default function Instagram() {
  const [attempt, setAttempt] = useState(0);
  const [account, setAccount] = useState(savedIgAccount);
  const [loaded, setLoaded] = useState<{ key: string; report?: IgReport; error?: string } | null>(null);
  const requestKey = `${account}|${attempt}`;
  const [order, setOrder] = useState<{ id: IgSortKey; desc: boolean }>({ id: 'timestamp', desc: true });
  const [format, setFormat] = useState<IgFormat>('');
  const [open, setOpen] = useState('');

  useEffect(() => {
    let live = true;
    loadInstagram(account, attempt > 0)
      .then((report) => { if (live) setLoaded({ key: requestKey, report }); })
      .catch((e: unknown) => { if (live) setLoaded({ key: requestKey, error: e instanceof Error ? e.message : 'erro' }); });
    return () => { live = false; };
  }, [account, attempt, requestKey]);

  const current = loaded?.key === requestKey ? loaded : null;
  // Mantém o seletor enquanto a próxima conta carrega.
  const accounts = (current?.report ?? loaded?.report)?.accounts ?? [];
  const choose = (id: string) => {
    saveIgAccount(id);
    setOpen('');
    setAccount(id);
  };
  const report = current?.report;
  const failure = current?.error ?? report?.error;
  const media = useMemo(() => report?.media ?? [], [report]);
  const list = useMemo(() => sortMedia(media.filter((m) => !format || formatKey(m) === format), order.id, order.desc), [media, format, order]);
  const avg = useMemo(() => averages(media), [media]);
  const selected = media.find((m) => m.id === open);
  const acc = report?.account;
  const s = report?.summary;

  if (report && !report.configured) {
    return (
      <EmptyState title="Instagram não conectado">
        A API não tem o token da Meta. Grave <code>META_ADS_ACCESS_TOKEN</code> (o mesmo dos anúncios) com os escopos <code>instagram_basic</code>, <code>instagram_manage_insights</code> e <code>instagram_manage_comments</code>, e atribua a conta do Instagram ao usuário do sistema no Gerenciador de Negócios.
      </EmptyState>
    );
  }

  return (
    <>
      <div className="tr-subbar">
        {acc ? (
          <div className="ig-profile">
            <span className="ig-avatar">{acc.picture ? <img src={acc.picture} alt="" referrerPolicy="no-referrer" /> : <BrandLogo provider="instagram" name="Instagram" size={40} />}</span>
            <span>
              <a href={`https://www.instagram.com/${acc.username}/`} target="_blank" rel="noreferrer"><strong>@{acc.username}</strong> <ExternalLink size={12} aria-hidden /></a>
              <small>{int(acc.followers)} seguidores · {int(acc.mediaCount)} posts · segue {int(acc.follows)}</small>
            </span>
          </div>
        ) : <span className="tr-source" />}
        {accounts.length > 1 && (
          <CustomSelect className="select" value={report?.account?.id ?? account} onChange={(e) => choose(e.target.value)} aria-label="Conta do Instagram">
            {accounts.map((a) => <option key={a.id} value={a.id}>@{a.username}</option>)}
          </CustomSelect>
        )}
        {report?.account && <span className="tr-source" title="Lido da Meta, sem alterar nada. Atualiza a cada 15 minutos."><BrandLogo provider="instagram" name="Instagram" size={16} /> lido às {new Date(report.fetchedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}
        <button type="button" className="btn btn-sm" disabled={!current} onClick={() => setAttempt((n) => n + 1)}><RefreshCw size={13} aria-hidden /> Ler de novo</button>
      </div>

      {failure && <ErrorBanner title="Não consegui ler o Instagram" onRetry={() => setAttempt((n) => n + 1)}>{failure}</ErrorBanner>}
      {!current && <LoadingState prefix="Lendo" items={['a conta do Instagram', 'o perfil', 'os posts', 'o alcance do período', 'os números de cada post']} hint="A primeira leitura na Meta pode levar alguns segundos." />}
      {report?.warning && <p className="tr-hint">{report.warning}</p>}

      {s && (
        <>
          <p className="tr-hint">Conta inteira de {short(s.from)} a {short(s.to)} (últimos 28 dias).</p>
          <dl className="tr-summary">
            <div title="Contas diferentes que viram algum conteúdo"><dt>Alcance</dt><dd>{int(s.reach)}</dd></div>
            <div title="Vezes que o conteúdo foi visto"><dt>Visualizações</dt><dd>{int(s.views)}</dd></div>
            <div title="Contas que curtiram, comentaram, salvaram ou compartilharam"><dt>Contas engajadas</dt><dd>{int(s.engaged)}</dd></div>
            <div title="Curtidas, comentários, salvos e compartilhamentos somados"><dt>Interações</dt><dd>{int(s.interactions)}</dd></div>
            <div title="Visitas ao perfil"><dt>Visitas ao perfil</dt><dd>{int(s.profileViews)}</dd></div>
            <div title="Seguidores novos no período (a Meta não desconta quem deixou de seguir)"><dt>Novos seguidores</dt><dd>{int(s.followersGain)}</dd></div>
          </dl>
        </>
      )}

      {report?.account && (
        <>
          <div className="tr-filters">
            <Segmented<IgFormat> label="Formato" value={format} onChange={setFormat} options={[{ id: '', label: 'Todos' }, { id: 'reels', label: 'Reels' }, { id: 'carrossel', label: 'Carrossel' }, { id: 'imagem', label: 'Imagem' }, { id: 'video', label: 'Vídeo' }]} />
            <p className="tr-hint tr-tools">Os {media.length} posts mais recentes. Alcance médio {int(avg.reach === null ? null : Math.round(avg.reach))} · engajamento médio {pct(avg.rate)}.</p>
          </div>
          <div className="tr-table">
            <table className="data-table an-table">
              <thead>
                <tr>
                  <th className="tr-name" aria-sort={order.id === 'timestamp' ? (order.desc ? 'descending' : 'ascending') : undefined}>
                    <button type="button" className="tr-sort" onClick={() => setOrder((o) => ({ id: 'timestamp', desc: o.id === 'timestamp' ? !o.desc : true }))}>
                      Post{order.id === 'timestamp' && (order.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                    </button>
                  </th>
                  {COLUMNS.map((c) => (
                    <th key={c.id} className="an-num" aria-sort={order.id === c.id ? (order.desc ? 'descending' : 'ascending') : undefined}>
                      <button type="button" className="tr-sort" title={c.hint} onClick={() => setOrder((o) => ({ id: c.id, desc: o.id === c.id ? !o.desc : true }))}>
                        {c.label}{order.id === c.id && (order.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((m) => {
                  const Icon = ICON[formatKey(m)];
                  const above = avg.reach !== null && typeof m.reach === 'number' && m.reach > avg.reach * 1.5;
                  return (
                    <tr key={m.id} className="clickable" onClick={() => setOpen(m.id)}>
                      <td className="tr-name">
                        <span className="tr-cell">
                          <span className="tr-thumb" title={FORMAT_LABEL(m)}>
                            <Icon size={18} aria-hidden />
                            {m.thumbnail && <img src={m.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
                          </span>
                          <span className="tr-label">
                            <button type="button" className="tr-drill" onClick={(e) => { e.stopPropagation(); setOpen(m.id); }}>{m.caption?.split('\n')[0]?.slice(0, 80) || '(sem legenda)'}</button>
                            <span className="tr-meta">{FORMAT_LABEL(m)} · {day(m.timestamp)}{above && <> · <span className="tr-match" data-match="id" title="Alcance acima de 1,5× a média dos posts recentes">acima da média</span></>}</span>
                          </span>
                        </span>
                      </td>
                      {COLUMNS.map((c) => <td key={c.id} className="an-num">{c.value(m)}</td>)}
                    </tr>
                  );
                })}
                {!list.length && <tr><td colSpan={COLUMNS.length + 1}>Nenhum post com esse formato entre os recentes.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {selected && <PostPanel post={selected} account={report?.account?.id ?? ''} onClose={() => setOpen('')} />}
    </>
  );
}

function PostPanel({ post: m, account, onClose }: { post: IgMedia; account: string; onClose: () => void }) {
  const [comments, setComments] = useState<{ id: string; list?: IgComment[]; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    if (m.comments === 0) return;
    loadInstagramComments(m.id, account)
      .then((list) => { if (live) setComments({ id: m.id, list }); })
      .catch((e: unknown) => { if (live) setComments({ id: m.id, error: e instanceof Error ? e.message : 'erro' }); });
    return () => { live = false; };
  }, [m.id, m.comments, account]);
  const mine = comments?.id === m.id ? comments : null;

  return (
    <SidePanel title={FORMAT_LABEL(m)} subtitle={new Date(m.timestamp).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })} onClose={onClose}>
      <div className="tr-form">
        {m.thumbnail && <img className="ig-cover" src={m.thumbnail} alt="" referrerPolicy="no-referrer" />}
        {m.permalink && <p><a className="an-link" href={m.permalink} target="_blank" rel="noreferrer">Abrir no Instagram <ExternalLink size={12} aria-hidden /></a></p>}
        <dl className="tr-facts">
          {COLUMNS.map((c) => <div key={c.id}><dt>{c.label}</dt><dd>{c.value(m)}</dd></div>)}
          <div><dt>Interações</dt><dd>{int(interactions(m))}</dd></div>
        </dl>
        {m.caption && <><h3>Legenda</h3><p className="tr-caption">{m.caption}</p></>}
        <h3><MessageCircle size={14} aria-hidden /> Comentários ({int(m.comments)})</h3>
        {m.comments === 0 && <p className="tr-hint">Nenhum comentário.</p>}
        {m.comments > 0 && !mine && <p className="tr-hint" role="status">Lendo os comentários…</p>}
        {mine?.error && <ErrorBanner title="Não consegui ler os comentários">{mine.error}</ErrorBanner>}
        {mine?.list && (
          <ul className="ig-comments">
            {mine.list.map((c) => (
              <li key={c.id}>
                <strong>@{c.username}</strong> <small>{day(c.timestamp)}{c.likes > 0 ? ` · ${c.likes} curtida${c.likes === 1 ? '' : 's'}` : ''}{c.replies > 0 ? ` · ${c.replies} resposta${c.replies === 1 ? '' : 's'}` : ''}</small>
                <p>{c.text}</p>
              </li>
            ))}
            {mine.list.length < m.comments && <li className="tr-hint">O total inclui as respostas. A conversa completa está no Instagram.</li>}
          </ul>
        )}
      </div>
    </SidePanel>
  );
}

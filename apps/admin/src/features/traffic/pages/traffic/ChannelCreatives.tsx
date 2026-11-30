import { useState } from 'react';
import { conversion, change } from '../../lib/organicCompare';
import type { CreativeRow } from '../../lib/organicCompare';
import { formatLabel } from '../../lib/creatives';
import type { Creative } from '../../lib/creatives';

// Dentro de um canal aberto na tabela do Geral: um card por peça (foto e título) com os links dela nesse canal; o card
// aberto mostra cada lugar separado (bio, stories, DM…) com cliques, variação, leads e conversão.

const int = (v: number) => v.toLocaleString('pt-BR');
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
function signed(c: number | null): string {
  if (c === null) return '—';
  const v = `${Math.round(Math.abs(c) * 100)}%`;
  return c > 0 ? `+${v}` : c < 0 ? `−${v}` : v;
}
const toneOf = (c: number | null) => (c === null || c === 0 ? undefined : c > 0 ? 'up' : 'down');

function Thumb({ creative }: { creative: Creative | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="og-card-media">
      {creative?.mediaUrl && !failed
        ? <img src={creative.mediaUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <span>{creative ? `${formatLabel(creative.format)} sem imagem` : 'Links sem peça'}</span>}
    </span>
  );
}

export function ChannelCreatives({ network, rows }: { network: string; rows: CreativeRow<Creative>[] }) {
  const [open, setOpen] = useState<string | null>(rows.length === 1 ? rows[0].id : null);
  const chosen = rows.find((r) => r.id === open);

  if (!rows.length) return <p className="og-cards-empty">Nenhum link em {network} ainda.</p>;
  return (
    <div className="og-cards-wrap">
      <div className="og-cards" role="list" aria-label={`Peças em ${network}`}>
        {rows.map((r) => (
          <button key={r.id || 'solto'} type="button" role="listitem" className="og-card" aria-pressed={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
            <Thumb creative={r.creative} />
            <span className="og-card-body">
              <strong>{r.creative?.title ?? 'Sem peça'}</strong>
              <span className="og-card-meta">{r.creative ? formatLabel(r.creative.format) : 'Links avulsos'} · {r.links} {r.links === 1 ? 'link' : 'links'}</span>
              <span className="og-card-nums"><b>{int(r.clicks)}</b> cliques <b>{int(r.leads)}</b> leads{r.signups > 0 && <> <b>{int(r.signups)}</b> {r.signups === 1 ? 'inscrição' : 'inscrições'}</>}</span>
            </span>
          </button>
        ))}
      </div>

      {chosen && (
        <div className="og-detail" aria-label={`Lugares de ${chosen.creative?.title ?? 'links sem peça'} em ${network}`}>
          <h4>{chosen.creative?.title ?? 'Links sem peça'} <span>em {network}, por lugar</span></h4>
          <table className="data-table an-table">
            <thead>
              <tr>
                <th>Lugar</th>
                <th className="an-num">Cliques</th>
                <th className="an-num" title="Cliques contra o período anterior">Variação</th>
                <th className="an-num">Leads</th>
                <th className="an-num" title="Leads ÷ cliques">Clique → lead</th>
              </tr>
            </thead>
            <tbody>
              {chosen.parts.map((p) => {
                const c = p.prevClicks === null ? null : change(p.clicks, p.prevClicks);
                return (
                  <tr key={p.linkId}>
                    <td>{p.place}</td>
                    <td className="an-num">{int(p.clicks)}</td>
                    <td className="an-num" data-tone={toneOf(c)}>{signed(c)}</td>
                    <td className="an-num">{int(p.leads)}</td>
                    <td className="an-num">{pct(conversion(p))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

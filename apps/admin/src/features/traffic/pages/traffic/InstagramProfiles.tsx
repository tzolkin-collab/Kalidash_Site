import { useMemo } from 'react';
import { BrandLogo } from '../../../analytics/components/SourceLogo';
import { profileTotals, profileValue, sortProfiles } from '../../lib/instagram';
import type { IgOverview, IgProfileKey } from '../../lib/instagram';
import { MediaThumb } from '../../../../shared/components/MediaThumb';
import { SortHeader } from '../../../../shared/components/SortHeader';
import { useSort } from '../../../../shared/lib/sort';
import { changeRatio, changeTone, formatChange, formatNumber as int } from '../../../../shared/lib/format';

// Visão geral do Instagram (Orgânico > Instagram, "Todos os perfis"): cada perfil que o token alcança, com o resumo do
// período e a variação do alcance contra o período anterior. Clicar num perfil abre a tela dele, com os posts.

const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });

const COLUMNS: { id: IgProfileKey; label: string; hint: string }[] = [
  { id: 'followers', label: 'Seguidores', hint: 'Seguidores hoje' },
  { id: 'reach', label: 'Alcance', hint: 'Contas diferentes que viram algum conteúdo' },
  { id: 'views', label: 'Visualizações', hint: 'Vezes que o conteúdo foi visto' },
  { id: 'engaged', label: 'Contas engajadas', hint: 'Contas que curtiram, comentaram, salvaram ou compartilharam' },
  { id: 'interactions', label: 'Interações', hint: 'Curtidas, comentários, salvos e compartilhamentos somados' },
  { id: 'profileViews', label: 'Visitas ao perfil', hint: 'Visitas ao perfil' },
  { id: 'followersGain', label: 'Novos seguidores', hint: 'Seguidores novos no período (a Meta não desconta quem deixou de seguir)' },
];

/** Os totais da faixa: só o que soma entre perfis (alcance e contas engajadas contariam a mesma pessoa duas vezes). */
const TOTALS: { id: IgProfileKey; label: string }[] = [
  { id: 'followers', label: 'Seguidores' }, { id: 'views', label: 'Visualizações' }, { id: 'interactions', label: 'Interações' },
  { id: 'profileViews', label: 'Visitas ao perfil' }, { id: 'followersGain', label: 'Novos seguidores' },
];

export default function InstagramProfiles({ overview, onPick }: { overview: IgOverview; onPick: (id: string) => void }) {
  const sort = useSort<IgProfileKey>({ id: 'followers', desc: true });
  const { order } = sort;
  const list = useMemo(() => sortProfiles(overview.profiles, order.id, order.desc), [overview, order]);
  const totals = useMemo(() => profileTotals(overview.profiles), [overview]);
  const span = overview.profiles.find((p) => p.summary)?.summary;

  return (
    <>
      {span && <p className="tr-hint">Todos os perfis de {short(span.from)} a {short(span.to)} (últimos 28 dias). Alcance e contas engajadas não somam entre perfis: a mesma pessoa conta em mais de um.</p>}
      <dl className="tr-summary">
        <div><dt>Perfis</dt><dd>{int(overview.profiles.length)}</dd></div>
        {TOTALS.map((t) => <div key={t.id}><dt>{t.label}</dt><dd>{int(totals[t.id] ?? null)}</dd></div>)}
      </dl>
      <div className="tr-table">
        <table className="data-table an-table">
          <thead>
            <tr>
              <th className="tr-name">Perfil</th>
              {COLUMNS.map((c) => <SortHeader key={c.id} id={c.id} sort={sort} label={c.label} hint={c.hint} className="an-num" />)}
              <th className="an-num" title="Alcance contra o período anterior, do mesmo tamanho">Alcance vs. anterior</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => {
              const a = p.account;
              const change = changeRatio(profileValue(p, 'reach'), profileValue(p, 'reach', 'previous'));
              return (
                <tr key={a.id} className="clickable" onClick={() => onPick(a.id)}>
                  <td className="tr-name">
                    <span className="tr-cell">
                      <MediaThumb className="ig-avatar ig-avatar-sm" src={a.picture} fallback={<BrandLogo provider="instagram" name="Instagram" size={28} />} />
                      <span className="tr-label">
                        <button type="button" className="tr-drill" onClick={(e) => { e.stopPropagation(); onPick(a.id); }}>@{a.username}</button>
                        <span className="tr-meta">
                          {a.name && <span>{a.name}</span>}
                          {p.warning && <span className="tr-match" data-match="nome" title={p.warning}>números incompletos</span>}
                        </span>
                      </span>
                    </span>
                  </td>
                  {p.error
                    ? <td colSpan={COLUMNS.length + 1} className="tr-error">Não consegui ler este perfil: {p.error}</td>
                    : <>
                        {COLUMNS.map((c) => <td key={c.id} className="an-num">{int(profileValue(p, c.id))}</td>)}
                        <td className="an-num" data-tone={changeTone(change)}>{formatChange(change)}</td>
                      </>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

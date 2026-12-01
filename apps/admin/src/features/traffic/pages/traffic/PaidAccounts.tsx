import { BrandLogo } from '../../../analytics/components/SourceLogo';
import { METRICS } from '../../lib/paidMedia';
import type { AccountOverviewRow } from '../../lib/paidMedia';
import { show } from './paidFormat';

// Visão geral das contas de anúncio (Pago, com "Todas as contas"): cada conta que o token da Meta alcança, com os
// números do período (accountOverview, a mesma soma do nível Contas). Clicar numa conta filtra a tela por ela.

const COLUMNS = ['spend', 'leads', 'cpl', 'sales', 'revenue', 'roas', 'ctr'].map((id) => METRICS.find((m) => m.id === id)!);

export default function PaidAccounts({ rows, onPick }: { rows: AccountOverviewRow[]; onPick: (id: string) => void }) {
  return (
    <section className="tr-overview" aria-labelledby="tr-accounts-title">
      <div className="tr-section-head">
        <h2 id="tr-accounts-title">Visão geral das contas</h2>
        <p className="tr-hint">{rows.length} contas de anúncio no período. Clique numa conta para ver só ela.</p>
      </div>
      <div className="tr-table">
        <table className="data-table an-table">
          <thead>
            <tr>
              <th className="tr-name">Conta</th>
              {COLUMNS.map((m) => <th key={m.id} className="an-num" title={m.hint}>{m.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => onPick(r.id)}>
                <td className="tr-name">
                  <span className="tr-cell">
                    <BrandLogo provider="meta" name="Meta" size={20} />
                    <span className="tr-label">
                      <button type="button" className="tr-drill" onClick={(e) => { e.stopPropagation(); onPick(r.id); }}>{r.name}</button>
                      <span className="tr-meta">
                        {r.id}{r.currency ? ` · ${r.currency}` : ''}
                        {!r.error && r.impressions === 0 && r.spend === 0 && ' · sem entrega no período'}
                      </span>
                    </span>
                  </span>
                </td>
                {r.error
                  ? <td colSpan={COLUMNS.length} className="tr-error">Não consegui ler esta conta: {r.error}</td>
                  : COLUMNS.map((m) => <td key={m.id} className="an-num">{show(m.value(r), m.kind)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

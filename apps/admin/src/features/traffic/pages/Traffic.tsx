import { useShell } from '../../../shared/lib/shell';
import { Page, PageHeader, Tabs } from '../../../shared/components/ui';
import Organic from './traffic/Organic';
import OrganicOverview from './traffic/OrganicOverview';
import Instagram from './traffic/Instagram';
import Paid from './traffic/Paid';
import '../../analytics/pages/analytics/analytics.css';
import './traffic/traffic.css';

// Tráfego: um lugar só para o que a equipe divulga.
//   Orgânico: Geral (comparação entre canais e lugares), Links (peças cadastradas aqui, com um link por lugar) e
//             Instagram (perfil e posts lidos da Meta).
//   Pago:     anúncios lidos das plataformas.
// Endereços: /trafego (Geral), /trafego/links, /trafego/instagram, /trafego/pago[/criativos]. O antigo
// /trafego/criativos abre Links; /trafego/organico cai no Geral.

type Organic = 'geral' | 'links' | 'instagram';
const ORGANIC: { id: Organic; label: string }[] = [{ id: 'geral', label: 'Geral' }, { id: 'links', label: 'Links' }, { id: 'instagram', label: 'Instagram' }];
const organicPath = (id: Organic) => (id === 'geral' ? '/trafego' : `/trafego/${id}`);

export default function Traffic({ view, sub }: { view?: string; sub?: string }) {
  const { navigate } = useShell();
  const top = view === 'pago' ? 'pago' : 'organico';
  const organic = view === 'criativos' ? 'links' : ORGANIC.find((o) => o.id === view)?.id ?? 'geral';
  return (
    <Page>
      <PageHeader title="Tráfego" subtitle="Orgânico e pago: o que a equipe divulga e o que traz gente para o site." />
      <Tabs
        tabs={[{ id: 'organico' as const, label: 'Orgânico' }, { id: 'pago' as const, label: 'Pago' }]}
        value={top}
        onChange={(id) => navigate(id === 'pago' ? '/trafego/pago' : '/trafego')}
      />
      {top === 'organico' && (
        <>
          <div className="tr-subbar">
            <Tabs tabs={ORGANIC} value={organic} onChange={(id) => navigate(organicPath(id))} />
          </div>
          {organic === 'geral' && <OrganicOverview />}
          {organic === 'links' && <Organic />}
          {organic === 'instagram' && <Instagram />}
        </>
      )}
      {top === 'pago' && <Paid view={sub} />}
    </Page>
  );
}

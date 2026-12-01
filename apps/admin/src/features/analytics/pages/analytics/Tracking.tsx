import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { UNTRACKED_ALERT } from '../../lib/acquisitionMetrics';
import { deliveryLayers } from '../../lib/trackingHealth';
import { PLATFORM_LABEL } from '../../lib/spend';
import type { SpendPlatform } from '../../lib/spend';
import { formatDateTime } from '../../../../shared/lib/format';
import { ErrorBanner } from '../../../../shared/components/ui';
import { Section } from '../../components/parts';
import { pct, share } from '../../components/format';
import { BrandLogo } from '../../components/SourceLogo';
import type { Acquisition } from './useAcquisition';
import { useSiteSources } from './useSiteSources';
import type { Source } from './useSiteSources';

export default function Tracking({ a }: { a: Acquisition }) {
  const { q, health, healthError, spend } = a;
  const layers = useMemo(() => (health ? deliveryLayers(health.counts) : []), [health]);
  const leadsWord = q.inbound === 1 ? 'lead' : 'leads';
  const src = useSiteSources(a.period);
  return (
    <>
      <Section title="Fontes do site" note="De onde a Visão geral lê visitas e comportamento.">
        <dl className="an-rules">
          <SourceRule logo={<BrandLogo provider="ga4" name="GA4" />} name="Relatórios do Google Analytics" s={src.ga4}
            ok="Visitas, páginas e canais com o histórico desde que o GA4 foi instalado no site."
            off="A API não tem GA4_PROPERTY_ID e GA4_SERVICE_ACCOUNT. Sem eles, a Visão geral usa só o rastreador de sessões." />
          <SourceRule logo={<BrandLogo provider="clarity" name="Clarity" />} name="Microsoft Clarity" s={src.clarity}
            ok={src.clarity.status === 'ok' && src.clarity.data.sync?.error ? `Última leitura falhou: ${src.clarity.data.sync.error}` : 'Um resumo por dia, lido logo depois da meia-noite. O histórico começa no dia em que o token entrou.'}
            off="A API não tem CLARITY_API_TOKEN (Clarity › Settings › Data Export). O Clarity grava, mas o admin não lê." />
          <SourceRule logo={null} name="Rastreador de sessões" s={src.sessions}
            ok="Visitas, cliques em CTA, formulários começados e enviados, gravados pelo próprio site desde 01/12/2026." off="" />
        </dl>
      </Section>

      <Section title="Qualidade dos dados" note="Leads do site no período; outbound e projetos conectados ficam fora.">
        <dl className="an-rules">
          <div className="an-rule" data-state={q.alert ? 'warn' : undefined}>
            <dt>Sem origem</dt>
            <dd className="an-rule-value">{share(q.untracked, q.inbound)}</dd>
            <dd>{q.untracked} de {q.inbound} {leadsWord} sem UTM nem referrer. Acima de {pct(UNTRACKED_ALERT)}, a leitura por canal não é confiável.</dd>
          </div>
          <div className="an-rule">
            <dt>Com UTM</dt>
            <dd className="an-rule-value">{share(q.withUtm, q.inbound)}</dd>
            <dd>Leads que chegaram por um link com UTM.</dd>
          </div>
          <div className="an-rule">
            <dt><BrandLogo provider="meta" name="Meta" />Com cookie da Meta</dt>
            <dd className="an-rule-value">{share(q.withMetaCookie, q.inbound)}</dd>
            <dd>Leads com _fbp, _fbc ou fbclid: sobe a nota de correspondência da Meta.</dd>
          </div>
        </dl>
      </Section>

      <Section title="Envio de conversões" note="O que o CRM avisou à Meta e ao GA4 nos últimos 30 dias.">
        {healthError && <ErrorBanner title="Não consegui ler os envios de conversão">{healthError}</ErrorBanner>}
        <dl className="an-rules">
          {layers.map((l) => (
            <div key={l.name} className="an-rule">
              <dt>{/GA4/.test(l.name) && <BrandLogo provider="ga4" name="GA4" />}{/Meta|offline/i.test(l.name) && <BrandLogo provider="meta" name="Meta" />}{/offline/i.test(l.name) && <BrandLogo provider="ga4" name="GA4" />}{l.name}</dt>
              <dd className="an-rule-value"><span className="an-state" data-state={l.state}>{l.status}</span></dd>
              <dd>{l.detail}</dd>
            </div>
          ))}
          {spend && (['meta', 'google'] as SpendPlatform[]).map((p) => (
            <div key={p} className="an-rule">
              <dt><BrandLogo provider={p === 'google' ? 'google_ads' : p} name={PLATFORM_LABEL[p]} />Investimento · {PLATFORM_LABEL[p]}</dt>
              <dd className="an-rule-value"><span className="an-state" data-state={spend.configured[p] ? 'ok' : undefined}>{spend.configured[p] ? 'Conectado' : 'Não conectado'}</span></dd>
              <dd>{spend.configured[p] ? 'O gasto entra no custo por lead e no retorno.' : 'O gasto desta plataforma fica fora das contas.'}</dd>
            </div>
          ))}
        </dl>
        {health && health.errors.length > 0 && (
          <div className="an-errors">
            <h3>Últimos erros</h3>
            {health.errors.map((e, i) => (
              <p key={i}><strong>{e.name}</strong> · {e.source} · {formatDateTime(e.at)}: {e.error}</p>
            ))}
          </div>
        )}
        <p className="an-outlinks">
          Conferir na fonte:
          <a className="an-link" href="https://business.facebook.com/events_manager2" target="_blank" rel="noreferrer"><BrandLogo provider="meta" name="Meta" size={16} />Gerenciador de Eventos <ExternalLink size={13} /></a>
          <a className="an-link" href="https://analytics.google.com/" target="_blank" rel="noreferrer"><BrandLogo provider="ga4" name="GA4" size={16} />GA4 <ExternalLink size={13} /></a>
          <a className="an-link" href="https://clarity.microsoft.com/" target="_blank" rel="noreferrer"><BrandLogo provider="clarity" name="Clarity" size={16} />Clarity <ExternalLink size={13} /></a>
        </p>
      </Section>
    </>
  );
}

function SourceRule<T>({ logo, name, s, ok, off }: { logo: ReactNode; name: string; s: Source<T>; ok: string; off: string }) {
  const [state, label, text] = s.status === 'ok' ? (s.demo ? [undefined, 'Exemplo', 'Sem a API aqui: dados de exemplo.'] : ['ok', 'Conectado', ok])
    : s.status === 'off' ? [undefined, 'Não conectado', s.reason || off]
    : s.status === 'error' ? ['bad', 'Com erro', s.error]
    : [undefined, 'Lendo…', ''];
  return (
    <div className="an-rule">
      <dt>{logo}{name}</dt>
      <dd className="an-rule-value"><span className="an-state" data-state={state}>{label}</span></dd>
      <dd>{text}</dd>
    </div>
  );
}

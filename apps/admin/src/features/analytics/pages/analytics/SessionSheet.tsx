import { useEffect, useMemo, useState } from 'react';
import { FileText, MousePointerClick, X } from 'lucide-react';
import Peek from '../../../../shared/components/Peek';
import { ErrorBanner } from '../../../../shared/components/ui';
import { LoadingState } from '../../../../shared/components/LoadingState';
import { useStore } from '../../../../shared/lib/store';
import { leadsStore } from '../../../crm/mocks/leads';
import { useShell } from '../../../../shared/lib/shell';
import { ChannelLogo } from '../../components/SourceLogo';
import { loadSessionDetail } from '../../lib/analyticsApi';
import { attributionOf } from '../../lib/channels';
import { describeEvent, duration, formLabel, sessionChannel, timeline } from '../../lib/sessions';
import type { OtherVisit, SiteSession } from '../../lib/sessions';
import { StepBadge } from './StepBadge';

// Ficha de uma visita ao site: de onde veio, aparelho, cada página com o tempo nela, os cliques e as etapas de
// formulário na ordem, e as outras visitas do mesmo navegador. Se virou lead, o lead do CRM (pelo id da sessão ou do
// envio, que o site manda junto).

type Load = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ok'; session: SiteSession; others: OtherVisit[] };

const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dateTime = (iso: string) => new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/\./g, '');

const CLICK_LABEL: Record<string, string> = { gclid: 'Google Ads (gclid)', gbraid: 'Google Ads (gbraid)', wbraid: 'Google Ads (wbraid)', fbclid: 'Meta (fbclid)' };

export default function SessionSheet({ id, demo, onOpen, onClose }: { id: string; demo?: SiteSession[]; onOpen: (id: string) => void; onClose: () => void }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [leads] = useStore(leadsStore);
  const { navigate } = useShell();

  useEffect(() => {
    let live = true;
    if (demo) {
      const s = demo.find((x) => x.id === id);
      const others = s ? demo.filter((x) => x.visitorId === s.visitorId && x.id !== s.id).map((x) => ({ id: x.id, startedAt: x.startedAt, pageCount: x.pages?.length ?? 0, step: x.step, converted: x.converted })) : [];
      queueMicrotask(() => { if (live) setLoad(s ? { status: 'ok', session: s, others } : { status: 'error', error: 'Sessão não encontrada' }); });
      return () => { live = false; };
    }
    queueMicrotask(() => { if (live) setLoad({ status: 'loading' }); });
    loadSessionDetail(id)
      .then((r) => { if (live) setLoad({ status: 'ok', session: r.session, others: r.otherVisits ?? [] }); })
      .catch((e: unknown) => { if (live) setLoad({ status: 'error', error: e instanceof Error ? e.message : 'erro' }); });
    return () => { live = false; };
  }, [id, demo]);

  const s = load.status === 'ok' ? load.session : null;
  const items = useMemo(() => (s ? timeline(s) : []), [s]);
  // O lead desta visita: o site manda o id da sessão na atribuição; os mais antigos casam pelo id do envio.
  const lead = useMemo(() => {
    if (!s?.converted) return null;
    return leads.find((l) => {
      const a = attributionOf(l);
      const match = l.customData?.match as Record<string, unknown> | undefined;
      return a.session_id === s.id || (!!s.leadEventId && match?.event_id === s.leadEventId);
    }) ?? null;
  }, [leads, s]);

  return (
    <Peek mode="side" fontSize="md" onClose={onClose} label="Ficha da visita">
      <div className="peek-detail">
        <div className="peek-topbar">
          <button type="button" className="peek-icon-btn" onClick={onClose} title="Fechar (Esc)"><X size={18} /></button>
        </div>
        <div className="peek-scroll an-sheet">
          {load.status === 'loading' && <LoadingState prefix="Lendo" items={['a visita']} compact />}
          {load.status === 'error' && <ErrorBanner title="Não consegui abrir a visita">{load.error}</ErrorBanner>}
          {s && (() => {
            const c = sessionChannel(s);
            const clicks = Object.keys(CLICK_LABEL).filter((k) => s.origin[k]);
            return (
              <>
                <header className="an-sheet-head">
                  <p className="an-sheet-eyebrow">Visita ao site{s.live && <> · <span className="an-live-dot an-live-dot-inline" /> no site agora</>}</p>
                  <h2>{dateTime(s.startedAt)}</h2>
                  <div className="an-sheet-badges">
                    <StepBadge s={s} />
                    <span className="an-state">{s.newVisitor ? 'Primeira visita' : 'Voltou'}</span>
                  </div>
                </header>

                <dl className="an-sheet-facts">
                  <div><dt>Canal</dt><dd><span className="an-cell"><ChannelLogo channel={c.key} name={c.label} size={16} />{c.label}</span></dd></div>
                  {s.origin.utm_campaign && <div><dt>Campanha</dt><dd>{s.origin.utm_campaign}</dd></div>}
                  {(s.origin.utm_source || s.origin.utm_medium) && <div><dt>Fonte / meio</dt><dd>{s.origin.utm_source || '—'} / {s.origin.utm_medium || '—'}</dd></div>}
                  {s.origin.utm_content && <div><dt>Conteúdo</dt><dd>{s.origin.utm_content}</dd></div>}
                  {s.origin.utm_term && <div><dt>Termo</dt><dd>{s.origin.utm_term}</dd></div>}
                  {clicks.length > 0 && <div><dt>Clique de anúncio</dt><dd>{clicks.map((k) => CLICK_LABEL[k]).join(', ')}</dd></div>}
                  <div><dt>Veio de</dt><dd>{s.referrer || 'Sem site de origem (direto, app ou link sem referência)'}</dd></div>
                  <div><dt>Entrou por</dt><dd className="an-path">{s.landingPath || '/'}</dd></div>
                  <div><dt>Aparelho</dt><dd>{s.device} · {s.browser}</dd></div>
                  <div><dt>Duração</dt><dd>{duration(s.durationSecs)} · {s.pages?.length ?? 0} {(s.pages?.length ?? 0) === 1 ? 'página' : 'páginas'}</dd></div>
                  {s.formName && <div><dt>Formulário</dt><dd>{formLabel(s.formName)}</dd></div>}
                </dl>

                {s.converted && (
                  <div className="an-sheet-lead">
                    {lead ? (
                      <>
                        <span><strong>{lead.name}</strong> enviou nesta visita.</span>
                        <button type="button" className="an-link" onClick={() => { onClose(); navigate('/leads'); }}>Abrir leads</button>
                      </>
                    ) : (
                      <span>{s.converted === 'lead' ? 'Virou lead' : 'Inscreveu-se'} nesta visita{s.leadEventId ? ` (envio ${s.leadEventId.slice(0, 8)}…)` : ''}. {s.converted === 'signup' ? 'A inscrição está na lista da newsletter.' : 'O lead está no CRM.'}</span>
                    )}
                  </div>
                )}

                <h3 className="an-sheet-title">Linha do tempo</h3>
                <ol className="an-timeline">
                  {items.map((it, i) => (
                    <li key={i} data-kind={it.kind} data-name={it.kind === 'event' ? it.name : undefined}>
                      <time dateTime={it.at}>{time(it.at)}</time>
                      <span className="an-timeline-icon" aria-hidden>{it.kind === 'page' ? <FileText size={14} /> : <MousePointerClick size={14} />}</span>
                      {it.kind === 'page' ? (
                        <span><strong>{it.title || it.path}</strong><span className="an-sub">{it.path} · {duration(it.secs)} na página</span></span>
                      ) : (
                        <span>{describeEvent(it)}</span>
                      )}
                    </li>
                  ))}
                </ol>

                {load.status === 'ok' && load.others.length > 0 && (
                  <>
                    <h3 className="an-sheet-title">Outras visitas deste navegador</h3>
                    <ul className="an-sheet-visits">
                      {load.others.map((v) => (
                        <li key={v.id}>
                          <button type="button" className="an-link" onClick={() => onOpen(v.id)}>{dateTime(v.startedAt)}</button>
                          <span className="an-sub">{v.pageCount} {v.pageCount === 1 ? 'página' : 'páginas'} · <StepBadge s={{ step: v.step, converted: v.converted as SiteSession['converted'], formName: '', formStep: '' }} /></span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            );
          })()}
        </div>
      </div>
    </Peek>
  );
}

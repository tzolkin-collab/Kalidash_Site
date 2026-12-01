import { useState } from 'react';
import { ArrowRight, Copy, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';
import { useCan } from '../../access/lib/permissions';
import { EVENT_PT, hubspotLinks, loadHubspot, retryHubspot, syncHubspot, useHubspot } from '../lib/hubspotApi';
import type { HubspotJobStatus, HubspotStatus } from '../lib/hubspotApi';
import { EmptyState, StatCard } from '../../../shared/components/ui';
import { StatusBadge } from '../../../shared/components/badges';
import { monthlyEditionForHubspot } from '../lib/monthlyEdition';

// Painel da integração com o HubSpot (apps/api/internal/hubspot): estado da conexão, o que o Kalidash manda para lá e
// como montar os fluxos de e-mail no HubSpot a partir das propriedades "Kalidash · …".

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

const STATUS: Record<HubspotJobStatus, { label: string; tone: 'success' | 'danger' | 'info' }> = {
  QUEUED: { label: 'Na fila', tone: 'info' },
  SENDING: { label: 'Enviando', tone: 'info' },
  SENT: { label: 'No HubSpot', tone: 'success' },
  FAILED: { label: 'Falhou', tone: 'danger' },
};

/** Os fluxos que o Kalidash tinha no Resend e o gatilho equivalente no HubSpot. */
const RECIPES: { flow: string; event: string; prop: string; how: string }[] = [
  { flow: 'Boas-vindas ao lead', event: 'lead.criado', prop: 'kalidash_lead_em', how: '"Kalidash · lead criado em" é conhecido → enviar e-mail.' },
  { flow: 'Follow-up do lead sem contato', event: 'lead.criado', prop: 'kalidash_lead_em', how: 'Mesmo gatilho, atraso de 2 dias e ramificação: siga só se "Kalidash · etapa" ainda for a primeira etapa.' },
  { flow: 'Boas-vindas à newsletter', event: 'newsletter.inscrito', prop: 'kalidash_newsletter_em', how: '"Kalidash · newsletter desde" é conhecido → enviar e-mail.' },
  { flow: 'Material gratuito', event: 'newsletter.inscrito', prop: 'kalidash_material', how: '"Kalidash · material pedido" é conhecido → enviar o e-mail com o material.' },
  { flow: 'Boas-vindas ao cliente', event: 'oportunidade.ganha', prop: 'kalidash_cliente_em', how: '"Kalidash · cliente desde" é conhecido → enviar e-mail.' },
  { flow: 'E-mail por etapa do funil', event: 'etapa.mudou', prop: 'kalidash_etapa', how: '"Kalidash · etapa" é igual a <etapa>, com reinscrição ligada.' },
];

function Connect() {
  return (
    <section className="panel-card hubspot-stack">
      <h2 className="section-title">Conectar o HubSpot</h2>
      <p className="text-sm text-muted">Os e-mails automáticos e a newsletter passam a sair pelo HubSpot. O Kalidash continua sendo o CRM e manda cada lead, inscrição e mudança de etapa para o contato no HubSpot.</p>
      <ol className="hubspot-steps">
        <li>No HubSpot: <strong>Configurações → Integrações → Apps privados → Criar app privado</strong>.</li>
        <li>Na aba Escopos, marque <code>crm.objects.contacts.read</code>, <code>crm.objects.contacts.write</code>, <code>crm.schemas.contacts.read</code> e <code>crm.schemas.contacts.write</code>. Para inscrever na newsletter, também <code>communication_preferences.write</code>.</li>
        <li>Crie o app, copie o token de acesso e peça ao Claude para gravar como <code>HUBSPOT_TOKEN</code> na API (pelo cofre de segredos; em produção, nas variáveis do servidor).</li>
        <li>Reinicie a API. As propriedades "Kalidash · …" são criadas sozinhas no HubSpot.</li>
      </ol>
    </section>
  );
}

function Recipes({ s }: { s: HubspotStatus }) {
  const links = hubspotLinks(s);
  return (
    <section className="panel-card">
      <div className="hubspot-head">
        <h2 className="section-title">Montar os fluxos no HubSpot</h2>
        {links && <a className="btn btn-sm" href={links.workflows} target="_blank" rel="noreferrer">Abrir fluxos <ExternalLink size={12} /></a>}
      </div>
      <p className="text-sm text-muted">Em Automação → Fluxos de trabalho, crie um fluxo de contato e use estas propriedades como gatilho. O conteúdo de cada e-mail é feito no editor do HubSpot.</p>
      <div className="table-scroll">
        <table className="data-table data-table-cards">
          <thead><tr><th>Fluxo</th><th>Quando no Kalidash</th><th>Gatilho no HubSpot</th></tr></thead>
          <tbody>
            {RECIPES.map((r) => (
              <tr key={r.flow}>
                <td className="cell-primary" data-label="Fluxo">{r.flow}</td>
                <td data-label="Quando no Kalidash"><div className="flow-line"><span>{EVENT_PT[r.event]}</span><ArrowRight size={13} className="text-muted" /><code>{r.prop}</code></div></td>
                <td className="text-sm" data-label="Gatilho no HubSpot">{r.how}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="hubspot-props">
        <summary>Todas as propriedades que o Kalidash preenche ({s.properties.length})</summary>
        <ul>
          {s.properties.map((p) => <li key={p.name}><strong>{p.label}</strong> <code>{p.name}</code> · {p.trigger}</li>)}
        </ul>
        <p className="text-xs text-muted">Também atualiza nome, sobrenome e telefone. Oportunidade ganha muda a fase do ciclo de vida para Cliente.</p>
      </details>
    </section>
  );
}

export function HubspotPanel({ compact }: { compact?: boolean }) {
  const hs = useHubspot();
  const can = useCan();
  const manage = can.has('automations:manage');
  const [busy, setBusy] = useState<'sync' | 'retry' | 'reload' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (hs.mode === 'loading') return <EmptyState title="Carregando a integração com o HubSpot…" />;
  if (hs.mode === 'off') return <div className="sample-banner" role="note"><span><strong>Integração com o HubSpot indisponível.</strong> {hs.error ?? 'Esta API ainda não tem a rota /api/hubspot. Atualize a API.'}</span></div>;
  const s = hs.status;
  if (!s.configured) return <Connect />;

  const run = async (kind: 'sync' | 'retry' | 'reload') => {
    setBusy(kind);
    setMsg(null);
    try {
      if (kind === 'sync') {
        const n = await syncHubspot();
        setMsg({ ok: true, text: `${n} ${n === 1 ? 'contato entrou' : 'contatos entraram'} na fila. Eles chegam ao HubSpot em instantes.` });
      } else if (kind === 'retry') {
        const n = await retryHubspot();
        setMsg({ ok: true, text: `${n} ${n === 1 ? 'envio voltou' : 'envios voltaram'} para a fila.` });
      } else await loadHubspot();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const c = s.counts ?? { QUEUED: 0, SENDING: 0, SENT: 0, FAILED: 0 };
  const links = hubspotLinks(s);
  const recent = (s.recent ?? []).slice(0, compact ? 8 : 30);

  return (
    <div className="hubspot-stack">
      <section className="panel-card">
        <div className="hubspot-head">
          <h2 className="section-title">HubSpot {s.portalId ? <span className="text-muted">· conta {s.portalId}</span> : null}</h2>
          <div className="hubspot-actions">
            <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => void run('reload')}><RefreshCw size={12} /> Atualizar</button>
            {manage && c.FAILED > 0 && <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => void run('retry')}><RotateCcw size={12} /> Tentar de novo ({c.FAILED})</button>}
            {manage && <button type="button" className="btn btn-sm btn-solid" disabled={busy !== null || s.sync?.running || !!s.error} onClick={() => void run('sync')}>{busy === 'sync' ? 'Sincronizando…' : 'Sincronizar todos os contatos'}</button>}
            {links && <a className="btn btn-sm" href={links.contacts} target="_blank" rel="noreferrer">Contatos <ExternalLink size={12} /></a>}
          </div>
        </div>
        {s.error ? (
          <div className="sample-banner" role="alert"><span><strong>O HubSpot recusou.</strong> {s.error}</span></div>
        ) : (
          <p className="text-sm text-muted">Conectado. O Kalidash mantém os contatos do HubSpot em dia para os fluxos de lá, e os fluxos de Automações podem enviar um e-mail criado no HubSpot. Não ligue o mesmo e-mail nos dois lugares, ou a pessoa recebe duas vezes.</p>
        )}
        {msg && <div className={msg.ok ? 'notice' : 'sample-banner'} role={msg.ok ? 'status' : 'alert'}><span>{msg.text}</span></div>}
        <div className="stat-grid">
          <StatCard label="No HubSpot" value={c.SENT} hint="Atualizações entregues" tone="success" />
          <StatCard label="Na fila" value={c.QUEUED + c.SENDING} hint="Saem a cada 15 segundos" />
          <StatCard label="Com falha" value={c.FAILED} hint="Depois de 5 tentativas" tone={c.FAILED ? 'danger' : undefined} />
          <StatCard label="Última sincronização" value={s.sync?.finishedAt ? when(s.sync.finishedAt) : '—'} hint={s.sync?.finishedAt ? `${s.sync.queued} contatos` : 'Use para levar os leads antigos'} />
        </div>
        {!manage && <p className="text-xs text-muted">Só Admin e Gerente sincronizam e reenviam.</p>}
      </section>

      {!compact && <Recipes s={s} />}

      <section className="panel-card">
        <h2 className="section-title">Últimas atualizações enviadas</h2>
        {recent.length === 0 ? (
          <EmptyState title="Nada enviado ainda">Cada lead novo, inscrição ou mudança de etapa aparece aqui quando vai para o HubSpot.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-cards">
              <thead><tr><th>Quando</th><th>Contato</th><th>Evento</th><th>Status</th></tr></thead>
              <tbody>
                {recent.map((j) => {
                  const st = STATUS[j.status];
                  return (
                    <tr key={j.id}>
                      <td className="text-muted" data-label="Quando">{when(j.sentAt || j.createdAt)}</td>
                      <td data-label="Contato">{j.email}</td>
                      <td data-label="Evento">{EVENT_PT[j.event] ?? j.event}</td>
                      <td data-label="Status">
                        <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                        {j.lastError && j.status !== 'SENT' && <div className="text-xs text-muted">{j.lastError}{j.attempts > 1 ? ` (tentativa ${j.attempts})` : ''}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** Newsletter no HubSpot: onde fazer as edições e como os inscritos chegam lá. */
export function HubspotNewsletter() {
  const hs = useHubspot();
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  if (hs.mode !== 'api') return null;
  const copyMonthly = async () => {
    try {
      await navigator.clipboard.writeText(monthlyEditionForHubspot());
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
  };
  const s = hs.status;
  const links = hubspotLinks(s);
  return (
    <div className="hubspot-stack">
      <section className="panel-card">
        <div className="hubspot-head">
          <h2 className="section-title">As edições agora são feitas no HubSpot</h2>
          {links && <a className="btn btn-sm btn-solid" href={links.emails} target="_blank" rel="noreferrer">Abrir e-mails de marketing <ExternalLink size={12} /></a>}
        </div>
        <ol className="hubspot-steps">
          <li>Cada inscrição feita no blog vira um lead aqui e um contato no HubSpot, com "Kalidash · newsletter desde" preenchido.</li>
          <li>No HubSpot, crie uma lista ativa com o filtro <strong>"Kalidash · newsletter desde" é conhecido</strong>.</li>
          <li>Em Marketing → E-mail, crie a edição e envie para essa lista. O descadastro é o do HubSpot.</li>
        </ol>
        <div className="hubspot-head">
          <p className="text-sm text-muted">Modelo da edição mensal: o HTML já vem com o primeiro nome e o descadastro do HubSpot. Cole num modelo de e-mail em código e troque o que está entre [COLCHETES] (passo a passo em docs/newsletter/README.md).</p>
          <button type="button" className="btn btn-sm" onClick={() => void copyMonthly()}><Copy size={12} /> {copied === 'ok' ? 'Copiado' : 'Copiar modelo da edição mensal'}</button>
        </div>
        {copied === 'fail' && <p className="text-sm" role="alert">Não deu para copiar. O arquivo está em apps/admin/src/features/email/templates/edicao-mensal.html.</p>}
        {s.newsletterSubscription ? (
          <p className="text-sm text-muted">Quem se inscreve também entra no tipo de assinatura da newsletter no HubSpot.</p>
        ) : (
          <p className="text-sm text-muted">Opcional: para inscrever cada pessoa no tipo de assinatura "Newsletter" do HubSpot, grave o id dele em <code>HUBSPOT_NEWSLETTER_SUBSCRIPTION_ID</code>{links && <> (fica em <a href={links.subscriptions} target="_blank" rel="noreferrer">Tipos de assinatura</a>)</>}.</p>
        )}
      </section>
      <HubspotPanel compact />
    </div>
  );
}

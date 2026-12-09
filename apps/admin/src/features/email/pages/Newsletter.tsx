import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, LayoutTemplate, RefreshCw, Send, Upload, UserPlus } from 'lucide-react';
import { formatDate } from '../../../shared/lib/format';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { usePaged } from '../../../shared/lib/usePaged';
import { useShell } from '../../../shared/lib/shell';
import LeadSheet from '../../crm/components/LeadSheet';
import { NewsletterEditions } from '../components/NewsletterEditions';
import { HubspotNewsletter } from '../components/HubspotPanel';
import { NewsletterCtas } from '../components/NewsletterCtas';
import { useCan } from '../../access/lib/permissions';
import { useHubspotOn } from '../lib/hubspotApi';
import { SAMPLE_SUBSCRIBERS, loadSubscribers } from '../lib/newsletterApi';
import type { NewsletterSignup, NewsletterSubscriber } from '../lib/newsletterApi';
import { listMaterials } from '../../materials/lib/materials';
import PartySheets from '../../crm/components/PartySheets';
import type { PartyRef } from '../../crm/components/PartySheets';
import { CustomSelect, EmptyState, ErrorBanner, InfoPop, Page, PageHeader, Pagination, SampleBanner, SearchBox, StatCard, Tabs } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { LabelBadge } from '../../../shared/components/badges';

/* Newsletter do blog. Desde 30/11 a inscrição não vira lead: tem lista própria na API (internal/newsletter,
 * GET /api/email/newsletter/subscribers), uma linha por e-mail com as inscrições de cada pessoa. As inscrições de
 * antes, que estavam como leads no CRM (e os leads com a etiqueta Newsletter), foram copiadas para a lista e abrem o
 * lead de origem ao clicar.
 * Origens que o site manda (apps/site/src/app/blog/NewsletterSignup.tsx; leitura em shared/lib/signup.ts):
 *   blog-newsletter-topo               quadro no topo do artigo
 *   blog-newsletter-artigo             faixa no fim do artigo
 *   blog-newsletter-blog               faixa na página do blog
 *   blog-newsletter-material-<slug>    banner "Material gratuito" do artigo (slug = o material escolhido no artigo) */

type Lugar = 'topo' | 'artigo' | 'blog' | 'material' | 'crm' | 'outro';
const LUGAR: Record<Lugar, string> = {
  topo: 'Topo do artigo',
  artigo: 'Fim do artigo',
  blog: 'Página do blog',
  material: 'Material',
  crm: 'Etiqueta no CRM',
  outro: 'Blog',
};
const lugarDe = (s: NewsletterSignup): Lugar => (s.placement in LUGAR ? (s.placement as Lugar) : 'outro');

type Inscrito = {
  sub: NewsletterSubscriber;
  lugares: Lugar[];
  paginas: string[];
  materiais: string[];
  /** respostas das perguntas novas do formulário: a mais recente de cada pergunta */
  respostas: { label: string; value: string }[];
  /** lead do CRM de onde a inscrição mais recente veio (inscrições de antes de 30/11) */
  leadId?: string;
};

/** "https://kalidash.com.br/blog/agentes-de-ia?utm=…" → "/blog/agentes-de-ia" */
function caminho(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, 'https://kalidash.com.br').pathname;
  } catch {
    return url.split('?')[0];
  }
}

const tituloDoSlug = (slug: string) =>
  slug.split('-').map((w, i) => (w === 'ia' ? 'IA' : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');

function inscrito(sub: NewsletterSubscriber): Inscrito {
  const uniq = <T,>(xs: (T | undefined)[]) => [...new Set(xs.filter(Boolean))] as T[];
  // As inscrições vêm da mais recente para a mais antiga: vale a primeira resposta de cada pergunta.
  const respostas: Inscrito['respostas'] = [];
  for (const s of sub.signups) {
    for (const a of s.answers ?? []) {
      if (!respostas.some((r) => r.label === a.label)) respostas.push({ label: a.label, value: a.value });
    }
  }
  return {
    respostas,
    sub,
    lugares: uniq(sub.signups.map(lugarDe)),
    paginas: uniq(sub.signups.map((s) => caminho(s.attribution?.page_url || s.attribution?.landing_page))),
    materiais: uniq(sub.signups.map((s) => s.material)),
    leadId: sub.signups.find((s) => s.leadId)?.leadId,
  };
}

function csv(rows: Inscrito[], titulo: (slug: string) => string): string {
  const esc = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const linhas = rows.map((r) => [
    r.sub.name,
    r.sub.email,
    r.sub.subscribedAt.slice(0, 10),
    r.sub.status === 'ACTIVE' ? 'Ativo' : 'Descadastrado',
    r.lugares.map((k) => LUGAR[k]).join(' / '),
    r.materiais.map(titulo).join(' / '),
    r.respostas.map((a) => `${a.label}: ${a.value}`).join(' / '),
  ].map(esc).join(','));
  return ['Nome,E-mail,Inscrito em,Situação,Onde se inscreveu,Material pedido,Respostas', ...linhas].join('\n');
}

type Aba = 'edicoes' | 'ctas' | 'todos' | 'material';
type Lista = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ok'; subscribers: NewsletterSubscriber[]; sample?: boolean };
const LENDO: Lista = { status: 'loading' };
const EXEMPLO: Lista = { status: 'ok', subscribers: SAMPLE_SUBSCRIBERS, sample: true };

export default function Newsletter() {
  const crmMode = useCrmMode();
  const can = useCan();
  const { navigate } = useShell();
  const [aba, setAba] = useState<Aba>('edicoes');
  const hubspotOn = useHubspotOn();
  const [busca, setBusca] = useState('');
  const [lugar, setLugar] = useState<'' | Lugar>('');
  const [openLead, setOpenLead] = useState<string | null>(null);
  const [openParty, setOpenParty] = useState<PartyRef>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // A leitura de cada tentativa; sem API, os exemplos (decidido na renderização, não no efeito).
  const [lida, setLida] = useState<{ attempt: number; lista: Lista } | null>(null);
  const [titulos, setTitulos] = useState<Map<string, string>>(new Map());
  const lista: Lista = crmMode === 'loading' ? LENDO : crmMode !== 'api' ? EXEMPLO : lida?.attempt === attempt ? lida.lista : LENDO;

  useEffect(() => {
    if (crmMode !== 'api') return;
    let live = true;
    loadSubscribers()
      .then((subscribers) => { if (live) setLida({ attempt, lista: { status: 'ok', subscribers } }); })
      .catch((e: unknown) => { if (live) setLida({ attempt, lista: { status: 'error', error: e instanceof Error ? e.message : 'erro' } }); });
    // Títulos dos materiais (módulo Materiais); sem permissão ou sem API, o slug vira título.
    listMaterials()
      .then((ms) => { if (live) setTitulos(new Map(ms.map((m) => [m.slug, m.title]))); })
      .catch(() => {});
    return () => { live = false; };
  }, [crmMode, attempt]);

  const titulo = useCallback((slug: string) => titulos.get(slug) ?? tituloDoSlug(slug), [titulos]);
  const inscritos = useMemo(() => (lista.status === 'ok' ? lista.subscribers.map(inscrito) : []), [lista]);

  /* início da janela de 30 dias: fixado ao abrir a página (não muda a cada render) */
  const [desde] = useState(() => Date.now() - 30 * 24 * 60 * 60 * 1000);
  const stats = useMemo(() => {
    const ativos = inscritos.filter((r) => r.sub.status === 'ACTIVE');
    const por = (...k: Lugar[]) => ativos.filter((r) => r.lugares.some((l) => k.includes(l))).length;
    return {
      total: ativos.length,
      saíram: inscritos.length - ativos.length,
      mes: ativos.filter((r) => new Date(r.sub.subscribedAt).getTime() >= desde).length,
      topo: por('topo'),
      fim: por('artigo', 'blog', 'outro'),
      material: inscritos.filter((r) => r.materiais.length || r.lugares.includes('material')).length,
    };
  }, [inscritos, desde]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return inscritos.filter((r) => {
      if (aba === 'material' && !r.lugares.includes('material')) return false;
      if (lugar && !r.lugares.includes(lugar)) return false;
      if (!q) return true;
      return [r.sub.name, r.sub.email, ...r.materiais, ...r.materiais.map(titulo), ...r.paginas].some((v) => v.toLowerCase().includes(q));
    });
  }, [inscritos, aba, lugar, busca, titulo]);

  const paged = usePaged(filtrados, 20);
  // A coluna Respostas só aparece quando o formulário do blog tem pergunta nova respondida.
  const temRespostas = inscritos.some((r) => r.respostas.length > 0);

  const exportar = () => {
    const blob = new Blob(['﻿' + csv(filtrados, titulo)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newsletter-kalidash-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Page>
      <PageHeader
        title="Newsletter"
        subtitle={`Quem se inscreveu pelo blog para receber os conteúdos por e-mail ou pediu um material. A lista é da newsletter, fora do funil de vendas; cada pessoa também é um contato no ${hubspotOn ? 'HubSpot' : 'Resend'}. Aqui a mesma pessoa aparece uma vez só, com todos os lugares onde se inscreveu.`}
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            {crmMode === 'api' && (
              <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)} disabled={lista.status === 'loading'}>
                <RefreshCw size={14} /> Atualizar
              </button>
            )}
            <button type="button" className="btn btn-solid" onClick={exportar} disabled={!filtrados.length}>
              <Download size={14} /> Exportar CSV
            </button>
          </div>
        }
      />
      {lista.status === 'error' && <ErrorBanner title="Não consegui ler a lista da newsletter" onRetry={() => setAttempt((n) => n + 1)}>{lista.error}</ErrorBanner>}
      {lista.status === 'ok' && lista.sample && <SampleBanner offline>A lista da newsletter vem da API, que não está ligada aqui: os inscritos abaixo são exemplos.</SampleBanner>}
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button type="button" className="icon-btn bare" onClick={() => setNotice(null)} aria-label="Dispensar">×</button>
        </div>
      )}

      <div className="stat-grid">
        <StatCard label="Inscritos" value={stats.total} hint={stats.saíram ? `E-mails ativos; ${stats.saíram} saíram da lista` : 'E-mails únicos'} />
        <StatCard label="Últimos 30 dias" value={stats.mes} hint="Primeira inscrição no período" />
        <StatCard label="Topo do artigo" value={stats.topo} hint={`${stats.fim} pelo fim do artigo ou pelo blog`} />
        <StatCard label="Pediram material" value={stats.material} hint="No banner do artigo; com material escolhido, o link abre na hora" />
      </div>

      {!hubspotOn && <div className="info-row">
        <InfoPop icon={Send} label="Enviar edições" title="Edições pelo admin">
          Na aba Edições: escolha um modelo de E-mails (ou crie um a partir de um artigo), mande um teste para você e envie ou agende. Sai pelo Resend Broadcasts, no segmento "Newsletter do blog".
        </InfoPop>
        <InfoPop icon={UserPlus} label="Novas inscrições" title="Inscrição e descadastro">
          Cada inscrição feita no site entra na lista e no Resend sozinha, e o descadastro é do próprio Resend.
        </InfoPop>
        <InfoPop icon={Upload} label="Inscritos antigos" title="Quem se inscreveu antes da ligação">
          Use "Sincronizar inscritos" na aba Edições: leva a lista para o segmento, sem reinscrever quem saiu.
        </InfoPop>
        <InfoPop icon={LayoutTemplate} label="Modelos" title="Modelos visuais">
          Ficam em{' '}
          <a href="#/emails" onClick={(e) => { e.preventDefault(); navigate('/emails'); }}>E-mails</a>.
        </InfoPop>
      </div>}

      <Tabs
        tabs={[
          { id: 'edicoes' as const, label: 'Edições' },
          { id: 'ctas' as const, label: 'CTAs do site' },
          { id: 'todos' as const, label: 'Inscritos', count: inscritos.length },
          { id: 'material' as const, label: 'Pediram material', count: stats.material },
        ]}
        value={aba}
        onChange={(id) => {
          setAba(id);
          paged.setPage(1);
          if (crmMode === 'api' && id !== aba && (id === 'todos' || id === 'material')) setAttempt((n) => n + 1);
        }}
      />

      {aba === 'edicoes' ? (hubspotOn ? <HubspotNewsletter /> : <NewsletterEditions onOpenTemplates={() => navigate('/emails')} />) : aba === 'ctas' ? (
        <NewsletterCtas signups={inscritos.flatMap((r) => r.sub.signups)} offline={crmMode !== 'api'} canEdit={can.manageBlog} />
      ) : <>
      {lista.status === 'loading' && <LoadingState prefix="Lendo" items={['a lista da newsletter']} />}
      {lista.status === 'ok' && <>
      <div className="toolbar">
        <SearchBox value={busca} onChange={setBusca} placeholder="Buscar por nome, e-mail, material ou página…" />
        <CustomSelect className="select select-sm" value={lugar} onChange={(e) => setLugar(e.target.value as '' | Lugar)} aria-label="Filtrar por onde se inscreveu">
          <option value="">Todos os lugares</option>
          {(['topo', 'artigo', 'blog', 'material', 'crm'] as Lugar[]).map((k) => <option key={k} value={k}>{LUGAR[k]}</option>)}
        </CustomSelect>
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Inscrito</th><th>Onde se inscreveu</th><th>Página</th><th>Material pedido</th>{temRespostas && <th>Respostas</th>}<th>Situação</th><th>Inscrito em</th></tr>
            </thead>
            <tbody>
              {paged.rows.map((r) => (
                <tr
                  key={r.sub.id}
                  className={r.leadId ? 'clickable' : undefined}
                  onClick={r.leadId ? () => setOpenLead(r.leadId!) : undefined}
                  title={r.leadId ? 'Inscrição de antes de 30/11: abre o lead de origem no CRM' : undefined}
                >
                  <td>
                    <div className="cell-stack">
                      <span className="cell-primary">{r.sub.name || r.sub.email}</span>
                      <span className="text-xs text-muted">{r.sub.email}</span>
                    </div>
                  </td>
                  <td>
                    <div className="tag-row">
                      {r.lugares.map((k) => <LabelBadge key={k} tone={k === 'material' ? 'warning' : k === 'crm' ? 'neutral' : 'info'}>{LUGAR[k]}</LabelBadge>)}
                      {r.sub.signups.length > 1 && <span className="text-xs text-muted">{r.sub.signups.length}×</span>}
                    </div>
                  </td>
                  <td className="text-muted text-xs">{r.paginas.length ? r.paginas.join(', ') : '—'}</td>
                  <td>{r.materiais.length ? r.materiais.map(titulo).join(', ') : <span className="text-muted">—</span>}</td>
                  {temRespostas && (
                    <td className="text-xs">
                      {r.respostas.length
                        ? r.respostas.map((a) => <div key={a.label}><span className="text-muted">{a.label}:</span> {a.value}</div>)
                        : <span className="text-muted">—</span>}
                    </td>
                  )}
                  <td>
                    {r.sub.status === 'ACTIVE'
                      ? <LabelBadge tone="success">Ativo</LabelBadge>
                      : <LabelBadge tone="neutral">{r.sub.unsubscribedAt ? `Saiu em ${formatDate(r.sub.unsubscribedAt)}` : 'Saiu'}</LabelBadge>}
                  </td>
                  <td className="text-muted">{formatDate(r.sub.subscribedAt)}</td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={temRespostas ? 7 : 6}>
                    <EmptyState title={inscritos.length ? 'Ninguém com esses filtros' : 'Nenhum inscrito ainda'}>
                      {inscritos.length
                        ? 'Ajuste a busca ou o lugar.'
                        : 'As inscrições feitas no blog (topo e fim dos artigos, página do blog e materiais) aparecem aqui.'}
                    </EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />
      </div>
      </>}
      </>}

      {openLead && <LeadSheet key={openLead} leadId={openLead} onClose={() => setOpenLead(null)} onOpenParty={(ref) => { setOpenLead(null); setOpenParty(ref); }} onNotice={setNotice} />}
      <PartySheets open={openParty} onOpen={setOpenParty} />
    </Page>
  );
}

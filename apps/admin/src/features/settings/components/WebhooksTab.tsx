import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, Check, Copy, History, KeyRound, Pencil, Plus, RotateCcw, Send, Trash2 } from 'lucide-react';
import { ProviderLogo } from '../../../shared/components/ProviderLogo';
import { ago } from '../../access/lib/scopes';
import { API_URL, apiFetch } from '../../../shared/api/http';
import { useStore } from '../../../shared/lib/store';
import { CustomSelect, EmptyState, ErrorBanner, Field, PopupDialog, SidePanel, Switch } from '../../../shared/components/ui';
import { StatusBadge } from '../../../shared/components/badges';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import {
  automationStore, createInbound, createOutbound, deleteInbound, deleteOutbound, DELIVERY_STATUS, EMPTY_MAPPING, getOutbound, INBOUND_STATUS,
  listDeliveries, listInbound, listInboundEvents, listOutbound, retryDelivery, rotateInbound, testInbound, testOutbound,
  updateInbound, updateOutbound,
} from '../../email/lib/automationsApi';
import type { InboundEvent, InboundInput, InboundWebhook, OutboundInput, OutboundWebhook, WebhookDelivery } from '../../email/lib/automationsApi';

// Configurações → Webhooks. Entrada: uma ferramenta de fora (checkout, Simpla, Zapier) chama um endereço do
// Kalidash e a oportunidade nasce ou anda no funil. Saída: quando a oportunidade é criada, muda de etapa, é
// ganha ou perdida, o Kalidash manda um POST assinado. Tudo grava na API (webhooks_in.go, webhooks_out.go).

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const inboundURL = (h: InboundWebhook) => `${API_URL}${h.path ?? `/api/webhooks/in/${h.token ?? ''}`}`;

type Loaded = { mode: 'loading' | 'api' | 'off'; error?: string; outbound: OutboundWebhook[]; events: Record<string, string>; inbound: InboundWebhook[] };

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input mono" value={value} readOnly onFocus={(e) => e.target.select()} />
        <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true)).catch(() => undefined); }}>
          <Copy size={14} /> {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </Field>
  );
}

export function WebhooksTab() {
  const [state, setState] = useState<Loaded>({ mode: 'loading', outbound: [], events: {}, inbound: [] });
  const [editingOut, setEditingOut] = useState<OutboundWebhook | 'new' | null>(null);
  const [editingIn, setEditingIn] = useState<InboundWebhook | 'new' | null>(null);
  const [deliveriesOf, setDeliveriesOf] = useState<OutboundWebhook | null>(null);
  const [eventsOf, setEventsOf] = useState<InboundWebhook | null>(null);
  const [notice, setNotice] = useState<{ title: string; tone: 'success' | 'danger'; body: string } | null>(null);
  const [confirm, setConfirm] = useState<{ label: string; run: () => Promise<void> } | null>(null);

  const load = useCallback(async () => {
    try {
      const probe = await apiFetch('/api/webhooks/outbound');
      if (probe.status === 404) { setState({ mode: 'off', outbound: [], events: {}, inbound: [] }); return; }
      const [out, inbound] = await Promise.all([listOutbound(), listInbound()]);
      setState({ mode: 'api', outbound: out.webhooks, events: out.events, inbound });
      automationStore.set((s) => ({ ...s, outboundHooks: out.webhooks, outboundEvents: out.events, inboundHooks: inbound }));
    } catch (e) {
      setState({ mode: 'off', outbound: [], events: {}, inbound: [], error: e instanceof TypeError || !(e instanceof Error) ? 'A API não respondeu.' : e.message });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); await load(); } catch (e) { setNotice({ title: 'Não deu certo', tone: 'danger', body: e instanceof Error ? e.message : 'Erro' }); }
  };

  if (state.mode === 'loading') return <div className="settings-pane"><p className="text-muted">Carregando webhooks…</p></div>;
  if (state.mode === 'off') {
    return (
      <div className="settings-pane form-stack">
        {state.error
          ? <ErrorBanner title="Não foi possível ler os webhooks" onRetry={() => { void load(); }}>{state.error}</ErrorBanner>
          : <EmptyState title="Webhooks desligados neste servidor">Os webhooks de entrada e saída ligam junto com as automações de funil: a API precisa de <code className="mono">WORKFLOW_API=1</code> e <code className="mono">CRM_API=1</code> (e não ter <code className="mono">FUNNEL_AUTOMATIONS=0</code>).</EmptyState>}
      </div>
    );
  }

  return (
    <div className="settings-pane form-stack">
      <section className="form-stack">
        <div className="pane-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>Entrada: receber de outra ferramenta</h2>
            <p className="section-sub" style={{ margin: 0 }}>Cada webhook tem um endereço próprio. Quando o checkout, o Zapier ou a Simpla chamam esse endereço, o Kalidash acha a oportunidade pelo e-mail (ou cria uma) e leva para a etapa escolhida. Se for uma etapa de ganho, a venda fica marcada com o valor recebido.</p>
          </div>
          <button type="button" className="btn btn-solid" onClick={() => setEditingIn('new')}><Plus size={14} /> Novo webhook de entrada</button>
        </div>
        {state.inbound.length === 0 ? (
          <EmptyState title="Nenhum webhook de entrada">Crie um, por exemplo "compra paga no checkout → etapa Ganho do funil Q4".</EmptyState>
        ) : (
          <ul className="row-list">
            {state.inbound.map((h) => (
              <li key={h.id} className="row-item hook-row">
                <span className="hook-mark" aria-hidden><ArrowDownToLine size={15} /></span>
                <div className="cell-stack" style={{ minWidth: 0 }}>
                  <span className="cell-primary">{h.name}</span>
                  <span className="text-xs text-muted">Leva para {stageLabel(h.pipelineId, h.stageId)} · {h.received > 0 ? `${count(h.received, 'recebido', 'recebidos')}, o último ${ago(h.lastReceivedAt)}` : 'nada recebido ainda'}</span>
                  <span className="text-xs mono text-muted hook-url">{inboundURL(h)}</span>
                </div>
                <CopyIcon text={inboundURL(h)} label={`Copiar o endereço de ${h.name}`} />
                <Switch checked={h.active} onChange={(v) => { void act(() => updateInbound(h.id, { ...inputOfInbound(h), active: v })); }} label={`Webhook ${h.name} ativo`} />
                <button type="button" className="icon-btn bare" title="Enviar um exemplo de compra" aria-label={`Testar ${h.name}`} onClick={() => { void testInbound(h.id).then((r) => { setNotice({ title: `Teste: ${INBOUND_STATUS[r.result.status].label}`, tone: r.result.status === 'FAILED' ? 'danger' : 'success', body: r.result.note }); void load(); }).catch((e: Error) => setNotice({ title: 'Teste falhou', tone: 'danger', body: e.message })); }}><Send size={14} /></button>
                <button type="button" className="icon-btn bare" title="Últimos recebidos" aria-label={`Recebidos de ${h.name}`} onClick={() => setEventsOf(h)}><History size={14} /></button>
                <button type="button" className="icon-btn bare" title="Editar" aria-label={`Editar ${h.name}`} onClick={() => setEditingIn(h)}><Pencil size={14} /></button>
                <button type="button" className="icon-btn bare" title="Excluir" aria-label={`Excluir ${h.name}`} onClick={() => setConfirm({ label: `Excluir o webhook de entrada "${h.name}"? O endereço para de funcionar na hora.`, run: () => deleteInbound(h.id) })}><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="form-stack">
        <div className="pane-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="section-title" style={{ margin: 0 }}>Saída: avisar outra ferramenta</h2>
            <p className="section-sub" style={{ margin: 0 }}>Quando algo acontece com uma oportunidade, o Kalidash avisa o endereço que você cadastrar. Se o destino estiver fora do ar, tenta de novo até 5 vezes.</p>
          </div>
          <button type="button" className="btn btn-solid" onClick={() => setEditingOut('new')}><Plus size={14} /> Novo webhook de saída</button>
        </div>
        {state.outbound.length === 0 ? (
          <EmptyState title="Nenhum webhook de saída">Crie a primeira regra, por exemplo "quando uma oportunidade for ganha, avisar o HubSpot ou o Zapier".</EmptyState>
        ) : (
          <ul className="row-list">
            {state.outbound.map((h) => (
              <li key={h.id} className="row-item hook-row">
                <ProviderLogo name={h.name} domain={hostOf(h.url)} size={30} />
                <div className="cell-stack" style={{ minWidth: 0 }}>
                  <span className="cell-primary">{h.name}</span>
                  <span className="text-xs text-muted">
                    {h.events.length > 0 ? h.events.map((e) => state.events[e] ?? e).join(', ') : 'Chamado por regras de automação'}
                    {' · '}{h.pipelineId ? pipelineName(h.pipelineId) : 'todos os funis'}
                    {h.headerNames && h.headerNames.length > 0 ? ` · Headers: ${h.headerNames.join(', ')}` : ''}
                    {h.bodyTemplate ? ' · JSON customizado' : ''}
                  </span>
                  <span className="text-xs mono text-muted hook-url">{h.url}</span>
                </div>
                {h.failed > 0 && <StatusBadge tone="danger" title="Envios que esgotaram as tentativas">{count(h.failed, 'falha', 'falhas')}</StatusBadge>}
                {h.sent > 0 && <StatusBadge tone="success" title={`Último envio ${when(h.lastSentAt)}`}>{count(h.sent, 'entregue', 'entregues')}</StatusBadge>}
                <Switch checked={h.active} onChange={(v) => { void act(() => updateOutbound(h.id, { ...inputOfOutbound(h), active: v })); }} label={`Webhook ${h.name} ativo`} />
                <button type="button" className="icon-btn bare" title="Enviar um exemplo agora" aria-label={`Testar ${h.name}`} onClick={() => { void testOutbound(h.id).then((r) => setNotice({ title: r.status === 'SENT' ? 'O destino recebeu o teste' : 'O destino não aceitou o teste', tone: r.status === 'SENT' ? 'success' : 'danger', body: r.status === 'SENT' ? `Respondeu ${r.responseCode}.` : r.error || `Respondeu ${r.responseCode}.` })).catch((e: Error) => setNotice({ title: 'Teste falhou', tone: 'danger', body: e.message })); }}><Send size={14} /></button>
                <button type="button" className="icon-btn bare" title="Envios" aria-label={`Envios de ${h.name}`} onClick={() => setDeliveriesOf(h)}><History size={14} /></button>
                <button type="button" className="icon-btn bare" title="Editar" aria-label={`Editar ${h.name}`} onClick={() => setEditingOut(h)}><Pencil size={14} /></button>
                <button type="button" className="icon-btn bare" title="Excluir" aria-label={`Excluir ${h.name}`} onClick={() => setConfirm({ label: `Excluir o webhook de saída "${h.name}"? Os envios na fila são cancelados.`, run: () => deleteOutbound(h.id) })}><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editingOut && <OutboundPanel hook={editingOut === 'new' ? null : editingOut} events={state.events} onClose={() => setEditingOut(null)} onSaved={() => { void load(); }} />}
      {editingIn && <InboundPanel hook={editingIn === 'new' ? null : editingIn} onClose={() => setEditingIn(null)} onSaved={() => { void load(); }} />}
      {deliveriesOf && <DeliveriesPanel hook={deliveriesOf} events={state.events} onClose={() => setDeliveriesOf(null)} />}
      {eventsOf && <InboundEventsPanel hook={eventsOf} onClose={() => setEventsOf(null)} />}
      {notice && (
        <PopupDialog title={notice.title} tone={notice.tone} onClose={() => setNotice(null)} footer={<button type="button" className="btn btn-solid" onClick={() => setNotice(null)}>Ok</button>}>
          <p>{notice.body}</p>
        </PopupDialog>
      )}
      {confirm && (
        <PopupDialog title="Confirmar exclusão" tone="danger" onClose={() => setConfirm(null)} footer={<><button type="button" className="btn" onClick={() => setConfirm(null)}>Cancelar</button><button type="button" className="btn btn-solid" onClick={() => { const c = confirm; setConfirm(null); void act(c.run); }}>Excluir</button></>}>
          <p>{confirm.label}</p>
        </PopupDialog>
      )}
    </div>
  );
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function hostOf(url: string): string | undefined {
  try { return new URL(url).hostname; } catch { return undefined; }
}

function CopyIcon({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="icon-btn bare" title={copied ? 'Copiado' : 'Copiar endereço'} aria-label={label} onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => undefined); }}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}

function pipelineName(id: string): string {
  return pipelinesStore.get().find((p) => p.id === id)?.name ?? id;
}

function stageLabel(pipelineId: string, stageId: string): string {
  const p = pipelinesStore.get().find((x) => x.id === pipelineId);
  const s = p?.stages.find((x) => x.id === stageId);
  return `${p?.name ?? pipelineId} → ${s?.name ?? stageId}`;
}

const inputOfOutbound = (h: OutboundWebhook): OutboundInput => ({
  name: h.name,
  url: h.url,
  events: h.events,
  pipelineId: h.pipelineId,
  active: h.active,
  bodyTemplate: h.bodyTemplate ?? '',
});
const inputOfInbound = (h: InboundWebhook): InboundInput => ({ name: h.name, pipelineId: h.pipelineId, stageId: h.stageId, requireSignature: h.requireSignature, mapping: h.mapping, active: h.active });

export function OutboundPanel({ hook, events, preset, onClose, onSaved }: { hook: OutboundWebhook | null; events: Record<string, string>; preset?: Partial<OutboundInput>; onClose: () => void; onSaved: (h: OutboundWebhook) => void }) {
  const [pipelines] = useStore(pipelinesStore);
  const [form, setForm] = useState<OutboundInput>(() => (hook ? inputOfOutbound(hook) : { name: '', url: 'https://', events: ['oportunidade.ganha'], pipelineId: '', active: true, bodyTemplate: '', ...preset }));
  const [headerRows, setHeaderRows] = useState<{ key: string; value: string }[]>([]);
  const [clearHeaders, setClearHeaders] = useState(false);
  const [secret, setSecret] = useState<string | undefined>();
  const [saved, setSaved] = useState<OutboundWebhook | null>(hook);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const urlOk = /^https:\/\/[^\s/]+\.[^\s/]+/.test(form.url);
  const savedHeaderNames = saved?.headerNames ?? hook?.headerNames ?? [];

  useEffect(() => {
    if (hook) void getOutbound(hook.id).then((h) => setSecret(h.secret)).catch(() => undefined);
  }, [hook]);

  const save = async () => {
    setBusy(true); setError('');
    const headersMap: Record<string, string> = {};
    for (const r of headerRows) {
      const k = r.key.trim();
      const v = r.value.trim();
      if (k && v) headersMap[k] = v;
    }
    const payload: OutboundInput = {
      ...form,
      bodyTemplate: form.bodyTemplate?.trim() || '',
      ...(clearHeaders ? { clearHeaders: true } : Object.keys(headersMap).length > 0 ? { headers: headersMap } : {}),
    };
    try {
      const got = saved ? await updateOutbound(saved.id, payload) : await createOutbound(payload);
      if (got.secret) setSecret(got.secret);
      setSaved(got);
      onSaved(got);
      if (saved) onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } finally { setBusy(false); }
  };

  const toggle = (id: string, on: boolean) => setForm((f) => ({ ...f, events: on ? [...f.events, id] : f.events.filter((x) => x !== id) }));
  const created = !hook && saved;

  return (
    <SidePanel
      title={hook ? `Editar ${hook.name}` : created ? 'Webhook criado' : 'Novo webhook de saída'}
      subtitle="Só endereços https. Cada envio leva a assinatura no cabeçalho X-Kalidash-Signature."
      onClose={onClose}
      footer={created
        ? <button type="button" className="btn btn-solid" onClick={onClose}>Pronto</button>
        : <><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={busy || !form.name.trim() || !urlOk} onClick={() => { void save(); }}>{hook ? 'Salvar' : 'Criar'}</button></>}
    >
      <div className="form-stack">
        {error && <ErrorBanner title="Não foi possível salvar">{error}</ErrorBanner>}
        {created ? (
          <p className="text-sm">Copie a chave de assinatura agora e guarde no sistema de destino para conferir que o aviso veio do Kalidash. Por segurança, ela aparece inteira apenas na criação.</p>
        ) : (
          <>
            <Field label="Nome"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus placeholder="Ex.: WhatsApp Evolution, Slack Comercial, n8n" /></Field>
            <Field label="Enviar um POST para" hint={form.url && !urlOk ? 'Use um endereço https completo.' : undefined}><input className="input mono" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></Field>
            <Field label="Disparar automaticamente nestes eventos (opcional)" hint="Deixe desmarcado se quiser chamar este destino apenas dentro de regras específicas na aba Regras.">
              <div className="form-stack" style={{ gap: 6 }}>
                {Object.entries(events).map(([id, label]) => (
                  <label key={id} className="check-inline"><input type="checkbox" checked={form.events.includes(id)} onChange={(e) => toggle(id, e.target.checked)} /> {label} <code className="mono text-xs">{id}</code></label>
                ))}
              </div>
            </Field>
            <Field label="Só neste funil">
              <CustomSelect className="select" value={form.pipelineId} onChange={(e) => setForm({ ...form, pipelineId: e.target.value })}>
                <option value="">Todos os funis</option>
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </CustomSelect>
            </Field>

            <Field
              label="Cabeçalhos HTTP secretos (opcional)"
              hint="Cifrados no servidor com DATA_KEY (ex.: Authorization: Bearer ..., apikey). Nunca voltam em texto claro para o navegador."
            >
              <div className="form-stack" style={{ gap: 8 }}>
                {savedHeaderNames.length > 0 && !clearHeaders && headerRows.length === 0 && (
                  <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                    <span className="text-xs text-muted">Salvos no servidor: <strong className="mono">{savedHeaderNames.join(', ')}</strong></span>
                    <button type="button" className="btn btn-sm" onClick={() => setClearHeaders(true)}>Limpar cabeçalhos</button>
                  </div>
                )}
                {clearHeaders && (
                  <div className="row-actions" style={{ justifyContent: 'space-between' }}>
                    <span className="text-xs text-muted">Os cabeçalhos salvos serão removidos ao salvar.</span>
                    <button type="button" className="btn btn-sm" onClick={() => setClearHeaders(false)}>Desfazer</button>
                  </div>
                )}
                {headerRows.map((row, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr auto', gap: 6 }}>
                    <input
                      className="input mono"
                      value={row.key}
                      onChange={(e) => setHeaderRows((prev) => prev.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x)))}
                      placeholder="Authorization"
                      aria-label="Nome do cabeçalho"
                    />
                    <input
                      className="input mono"
                      type="password"
                      value={row.value}
                      onChange={(e) => setHeaderRows((prev) => prev.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))}
                      placeholder="Bearer seu-token…"
                      aria-label="Valor do cabeçalho"
                    />
                    <button type="button" className="icon-btn bare" onClick={() => setHeaderRows((prev) => prev.filter((_, i) => i !== idx))} aria-label="Remover cabeçalho">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                <div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => { setClearHeaders(false); setHeaderRows((prev) => [...prev, { key: '', value: '' }]); }}
                  >
                    <Plus size={12} /> {savedHeaderNames.length > 0 && headerRows.length === 0 ? 'Substituir cabeçalhos' : 'Adicionar cabeçalho'}
                  </button>
                </div>
              </div>
            </Field>

            <Field
              label="Corpo JSON customizado (opcional)"
              hint="Vazio envia o JSON padrão do Kalidash. Variáveis {{lead.nome}}, {{telefone}}, {{empresa}}, {{valor}}, {{fonte}}, {{custom.chave}} são escapadas automaticamente para JSON seguro."
            >
              <textarea
                className="textarea mono"
                rows={4}
                value={form.bodyTemplate ?? ''}
                onChange={(e) => setForm({ ...form, bodyTemplate: e.target.value })}
                placeholder={'{\n  "number": "{{telefone}}",\n  "text": "Olá {{lead.nome}}, recebemos seu contato!"\n}'}
              />
            </Field>
          </>
        )}
        {secret && <CopyField label="Chave de assinatura" value={secret} hint="HMAC-SHA256 de &quot;<t>.<corpo>&quot; com esta chave. Detalhes na Documentação → Webhooks." />}
      </div>
    </SidePanel>
  );
}

export function InboundPanel({ hook, preset, onClose, onSaved }: { hook: InboundWebhook | null; preset?: Partial<InboundInput>; onClose: () => void; onSaved: (h: InboundWebhook) => void }) {
  const [pipelines] = useStore(pipelinesStore);
  const [form, setForm] = useState<InboundInput>(() => (hook ? inputOfInbound(hook) : {
    name: '', pipelineId: pipelines.find((p) => p.isDefault)?.id ?? pipelines[0]?.id ?? '', stageId: '', requireSignature: false, mapping: EMPTY_MAPPING, active: true, ...preset,
  }));
  const [saved, setSaved] = useState<InboundWebhook | null>(hook);
  const [statusText, setStatusText] = useState((hook?.mapping.statusValues ?? []).join(', '));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const stages = useMemo(() => pipelines.find((p) => p.id === form.pipelineId)?.stages ?? [], [pipelines, form.pipelineId]);
  const setMap = (patch: Partial<InboundInput['mapping']>) => setForm((f) => ({ ...f, mapping: { ...f.mapping, ...patch } }));

  const save = async () => {
    setBusy(true); setError('');
    const input: InboundInput = { ...form, mapping: { ...form.mapping, statusValues: statusText.split(',').map((s) => s.trim()).filter(Boolean) } };
    try {
      const got = saved ? await updateInbound(saved.id, input) : await createInbound(input);
      setSaved(got);
      onSaved(got);
      if (saved) onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } finally { setBusy(false); }
  };

  const rotate = async () => {
    if (!saved) return;
    try { const got = await rotateInbound(saved.id); setSaved(got); onSaved(got); } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); }
  };

  const created = !hook && saved;
  return (
    <SidePanel
      title={hook ? `Editar ${hook.name}` : created ? 'Webhook criado' : 'Novo webhook de entrada'}
      subtitle="A ferramenta de fora faz um POST (JSON ou formulário) no endereço deste webhook."
      onClose={onClose}
      footer={created
        ? <button type="button" className="btn btn-solid" onClick={onClose}>Pronto</button>
        : <><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={busy || !form.name.trim() || !form.pipelineId || !form.stageId} onClick={() => { void save(); }}>{hook ? 'Salvar' : 'Criar'}</button></>}
    >
      <div className="form-stack">
        {error && <ErrorBanner title="Não foi possível salvar">{error}</ErrorBanner>}
        {!created && (
          <>
            <Field label="Nome" hint="Aparece no histórico da oportunidade (ex.: &quot;Checkout pago&quot;)."><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Funil">
              <CustomSelect className="select" value={form.pipelineId} onChange={(e) => setForm({ ...form, pipelineId: e.target.value, stageId: '' })}>
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </CustomSelect>
            </Field>
            <Field label="Levar para a etapa" hint="Se a etapa for de ganho, a oportunidade é ganha com o valor recebido: entra no dashboard e gera a conversão offline quando o lead veio de anúncio.">
              <CustomSelect className="select" value={form.stageId} onChange={(e) => setForm({ ...form, stageId: e.target.value })}>
                <option value="">Escolha a etapa</option>
                {stages.map((s) => <option key={s.id} value={s.id}>{s.name}{s.kind === 'WON' ? ' (ganho)' : s.kind === 'LOST' ? ' (perda)' : ''}</option>)}
              </CustomSelect>
            </Field>
            <h3 className="section-title" style={{ margin: '8px 0 0' }}>Onde estão os dados no corpo</h3>
            <p className="text-xs text-muted" style={{ margin: 0 }}>Caminho com pontos, como <code className="mono">customer.email</code> ou <code className="mono">data.items.0.price</code>. Em branco, o Kalidash tenta os nomes comuns (email, name, phone, value, amount, status…).</p>
            <Field label="E-mail (obrigatório no envio)"><input className="input mono" placeholder="email" value={form.mapping.email} onChange={(e) => setMap({ email: e.target.value })} /></Field>
            <Field label="Nome"><input className="input mono" placeholder="name" value={form.mapping.name} onChange={(e) => setMap({ name: e.target.value })} /></Field>
            <Field label="Telefone"><input className="input mono" placeholder="phone" value={form.mapping.phone} onChange={(e) => setMap({ phone: e.target.value })} /></Field>
            <Field label="Valor"><input className="input mono" placeholder="value" value={form.mapping.value} onChange={(e) => setMap({ value: e.target.value })} /></Field>
            <label className="check-inline"><input type="checkbox" checked={form.mapping.valueInCents} onChange={(e) => setMap({ valueInCents: e.target.checked })} /> O valor vem em centavos (49700 = R$ 497,00)</label>
            <Field label="Status"><input className="input mono" placeholder="status" value={form.mapping.status} onChange={(e) => setMap({ status: e.target.value })} /></Field>
            <Field label="Aceitar só estes status" hint="Separados por vírgula (ex.: paid, approved). Em branco aceita todos; os outros ficam registrados como ignorados."><input className="input mono" value={statusText} onChange={(e) => setStatusText(e.target.value)} /></Field>
            <label className="check-inline"><input type="checkbox" checked={form.requireSignature} onChange={(e) => setForm({ ...form, requireSignature: e.target.checked })} /> Exigir assinatura (cabeçalho X-Kalidash-Signature ou X-Hub-Signature-256: sha256=HMAC do corpo)</label>
          </>
        )}
        {saved && (
          <>
            <CopyField label="Endereço (POST)" value={inboundURL(saved)} hint="O endereço é a credencial: quem tiver ele consegue enviar. Gere outro se vazar." />
            {saved.secret && <CopyField label="Chave de assinatura" value={saved.secret} />}
            <div><button type="button" className="btn btn-sm" onClick={() => { void rotate(); }}><KeyRound size={12} /> Gerar novo endereço e chave</button></div>
          </>
        )}
      </div>
    </SidePanel>
  );
}

export function DeliveriesPanel({ hook, events, onClose }: { hook: OutboundWebhook; events: Record<string, string>; onClose: () => void }) {
  const [rows, setRows] = useState<WebhookDelivery[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { listDeliveries(hook.id).then(setRows).catch((e: Error) => setError(e.message)); }, [hook.id]);
  useEffect(load, [load]);
  return (
    <SidePanel title={`Envios de ${hook.name}`} subtitle="Os 50 mais recentes." onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>Fechar</button>}>
      {error && <ErrorBanner title="Não foi possível ler os envios">{error}</ErrorBanner>}
      {rows && rows.length === 0 && <EmptyState title="Nenhum envio ainda">Os envios aparecem aqui quando uma oportunidade dispara um dos eventos escolhidos.</EmptyState>}
      {rows && rows.length > 0 && (
        <ul className="row-list">
          {rows.map((d) => (
            <li key={d.id} className="row-item">
              <div className="cell-stack">
                <span className="cell-primary">{events[d.event] ?? d.event}</span>
                <span className="text-xs text-muted">{when(d.sentAt ?? d.createdAt)} · {d.attempts} tentativa(s){d.responseCode ? ` · HTTP ${d.responseCode}` : ''}</span>
                {d.lastError && <span className="text-xs text-danger">{d.lastError}</span>}
              </div>
              <StatusBadge tone={DELIVERY_STATUS[d.status].tone}>{DELIVERY_STATUS[d.status].label}</StatusBadge>
              {(d.status === 'FAILED' || d.status === 'CANCELED') && (
                <button type="button" className="icon-btn bare" title="Tentar de novo" aria-label="Tentar de novo" onClick={() => { void retryDelivery(d.id).then(load).catch((e: Error) => setError(e.message)); }}><RotateCcw size={14} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}

export function InboundEventsPanel({ hook, onClose }: { hook: InboundWebhook; onClose: () => void }) {
  const [rows, setRows] = useState<InboundEvent[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { listInboundEvents(hook.id).then(setRows).catch((e: Error) => setError(e.message)); }, [hook.id]);
  return (
    <SidePanel title={`Recebidos por ${hook.name}`} subtitle="Os 50 mais recentes (o registro guarda os últimos 200)." onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>Fechar</button>}>
      {error && <ErrorBanner title="Não foi possível ler o registro">{error}</ErrorBanner>}
      {rows && rows.length === 0 && <EmptyState title="Nada recebido ainda">Use o botão de teste ou chame o endereço do webhook.</EmptyState>}
      {rows && rows.length > 0 && (
        <ul className="row-list">
          {rows.map((e) => (
            <li key={e.id} className="row-item" style={{ flexWrap: 'wrap' }}>
              <div className="cell-stack" style={{ flex: 1, minWidth: 0 }}>
                <span className="cell-primary">{e.email || 'sem e-mail'}</span>
                <span className="text-xs text-muted">{when(e.receivedAt)} · {e.note}</span>
              </div>
              <StatusBadge tone={INBOUND_STATUS[e.status].tone}>{INBOUND_STATUS[e.status].label}</StatusBadge>
              {e.payload && <button type="button" className="btn btn-sm" onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? 'Esconder corpo' : 'Ver corpo'}</button>}
              {open === e.id && <pre className="mono text-xs" style={{ width: '100%', whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: 0 }}>{e.payload}</pre>}
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}

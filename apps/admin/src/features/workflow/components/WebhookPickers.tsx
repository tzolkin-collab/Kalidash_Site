import { Suspense, lazy, useState } from 'react';
import { Plus } from 'lucide-react';
import { CustomSelect, DockContext, Field } from '../../../shared/components/ui';
import { useAutomationServer } from '../../email/lib/automationsApi';

// Escolher um webhook já cadastrado (ou cadastrar um na hora) de dentro de uma regra. O cadastro abre por cima, sem
// perder a regra que está sendo montada.
const InboundPanel = lazy(() => import('../../settings/components/WebhooksTab').then((m) => ({ default: m.InboundPanel })));
const OutboundPanel = lazy(() => import('../../settings/components/WebhooksTab').then((m) => ({ default: m.OutboundPanel })));
const refresh = () => void import('../../email/lib/automationsApi').then((m) => m.refreshHooks()).catch(() => undefined);

/** Qual webhook de entrada dispara a regra. Vazio: qualquer um do funil. */
export function InboundPicker({ pipelineId, value, onChange }: { pipelineId?: string; value?: string; onChange: (id: string | undefined) => void }) {
  const { inboundHooks, mode } = useAutomationServer();
  const [creating, setCreating] = useState(false);
  const hooks = inboundHooks.filter((h) => h.pipelineId === pipelineId);
  const missing = value && !hooks.some((h) => h.id === value);
  return (
    <>
      <Field label="Qual webhook de entrada" hint={hooks.length === 0 ? 'Este funil ainda não tem webhook de entrada.' : 'A regra roda depois que a oportunidade chega à etapa do webhook.'}>
        <div className="hook-pick">
          <CustomSelect className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label="Webhook de entrada">
            <option value="">Qualquer webhook do funil</option>
            {hooks.map((h) => <option key={h.id} value={h.id}>{h.name}{h.active ? '' : ' (desligado)'}</option>)}
            {missing && <option value={value}>Webhook que não existe mais</option>}
          </CustomSelect>
          <button type="button" className="btn" disabled={mode !== 'api'} onClick={() => setCreating(true)}><Plus size={13} /> Cadastrar</button>
        </div>
      </Field>
      {creating && (
        <DockContext.Provider value={null}>
          <Suspense fallback={null}>
            <InboundPanel hook={null} preset={{ pipelineId }} onClose={() => setCreating(false)} onSaved={(h) => { refresh(); if (h.pipelineId === pipelineId) onChange(h.id); }} />
          </Suspense>
        </DockContext.Provider>
      )}
    </>
  );
}

/** Destino da ação "Chamar webhook": um webhook de saída cadastrado ("wh:<id>") ou um endereço direto. */
export function OutboundPicker({ detail, onChange }: { detail: string; onChange: (detail: string) => void }) {
  const { outboundHooks, outboundEvents, mode } = useAutomationServer();
  const [creating, setCreating] = useState(false);
  const saved = detail.startsWith('wh:') || detail.startsWith('wh_');
  const id = saved ? detail.replace(/^wh:/, '') : '';
  const [direct, setDirect] = useState(!saved && detail.trim() !== '');
  const hooks = outboundHooks.filter((h) => h.active || h.id === id);
  const missing = saved && !hooks.some((h) => h.id === id);
  return (
    <div className="form-stack" style={{ gap: 8 }}>
      <Field label="Webhook de saída" hint="Leva a assinatura, os cabeçalhos secretos e o corpo JSON do cadastro.">
        <div className="hook-pick">
          <CustomSelect
            className="select"
            value={saved ? `wh:${id}` : direct ? 'url' : ''}
            onChange={(e) => { const url = e.target.value === 'url'; setDirect(url); onChange(url ? '' : e.target.value); }}
            aria-label="Webhook de saída"
          >
            <option value="">Escolha o webhook…</option>
            {hooks.map((h) => <option key={h.id} value={`wh:${h.id}`}>{h.name}{h.active ? '' : ' (desligado)'}</option>)}
            {missing && <option value={`wh:${id}`}>Webhook que não existe mais</option>}
            <option value="url">Digitar um endereço, sem cadastro</option>
          </CustomSelect>
          <button type="button" className="btn" disabled={mode !== 'api'} onClick={() => setCreating(true)}><Plus size={13} /> Cadastrar</button>
        </div>
      </Field>
      {direct && !saved && (
        <Field label="Endereço" hint="Vai sem assinatura nem cabeçalhos secretos.">
          <input className="input mono" value={detail} onChange={(e) => onChange(e.target.value)} placeholder="https://seu-sistema.com/webhook" aria-label="Endereço do webhook" />
        </Field>
      )}
      {creating && (
        <DockContext.Provider value={null}>
          <Suspense fallback={null}>
            <OutboundPanel hook={null} events={outboundEvents} preset={{ events: [] }} onClose={() => setCreating(false)} onSaved={(h) => { refresh(); setDirect(false); onChange(`wh:${h.id}`); }} />
          </Suspense>
        </DockContext.Provider>
      )}
    </div>
  );
}

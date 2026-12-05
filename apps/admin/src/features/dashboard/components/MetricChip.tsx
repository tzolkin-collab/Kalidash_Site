import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical } from 'lucide-react';
import type { MeasureMeta } from '../lib/chartSpec';

// Uma métrica que dá para puxar. Arrasto por ponteiro (mouse, toque e caneta; o arrastar nativo do HTML falha com
// toque): enquanto arrasta, um rótulo segue o dedo e os destinos (`data-metric-drop`) que aceitam a métrica
// (`data-metric-accepts`, ou qualquer uma se o atributo não existe) ficam marcados com `data-metric-ok`. Clique
// simples ou Enter chama `onPick`, para quem não pode ou não quer arrastar.

export type MetricDrop = { target: string; element: HTMLElement; clientX: number; clientY: number };

const targets = () => [...document.querySelectorAll<HTMLElement>('[data-metric-drop]')];
const accepts = (el: HTMLElement, id: string) => el.dataset.metricAccepts === undefined || el.dataset.metricAccepts.split(' ').includes(id);

export default function MetricChip({ measure, onDrop, onPick, title }: { measure: MeasureMeta; onDrop: (d: MetricDrop) => void; onPick?: () => void; title?: string }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const wasDrag = useRef(false);

  const under = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-metric-drop]') ?? null;
  const clear = () => {
    for (const el of targets()) { delete el.dataset.metricOk; delete el.dataset.metricOver; }
    delete document.body.dataset.metricDragging;
    start.current = null;
    setGhost(null);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const s = start.current;
    if (!s) return;
    if (!ghost && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
    if (!ghost) {
      document.body.dataset.metricDragging = '1';
      for (const el of targets()) el.dataset.metricOk = String(accepts(el, measure.id));
    }
    setGhost({ x: e.clientX, y: e.clientY });
    const hit = under(e.clientX, e.clientY);
    for (const el of targets()) {
      if (el === hit && el.dataset.metricOk === 'true') el.dataset.metricOver = 'true';
      else delete el.dataset.metricOver;
    }
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const dragged = ghost !== null;
    wasDrag.current = dragged;
    const hit = dragged ? under(e.clientX, e.clientY) : null;
    const ok = hit?.dataset.metricOk === 'true';
    clear();
    if (dragged && hit && ok) onDrop({ target: hit.dataset.metricDrop ?? '', element: hit, clientX: e.clientX, clientY: e.clientY });
  };

  return (
    <>
      <button
        type="button"
        className="metric-chip"
        data-dragging={ghost !== null}
        title={title}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={clear}
        // O clique que o navegador dispara ao soltar um arrasto não conta como escolha.
        onClick={() => { if (wasDrag.current) wasDrag.current = false; else onPick?.(); }}
      >
        <GripVertical size={12} aria-hidden="true" />
        {measure.label}
      </button>
      {ghost && createPortal(<div className="metric-ghost" style={{ left: ghost.x, top: ghost.y }}>{measure.label}</div>, document.body)}
    </>
  );
}

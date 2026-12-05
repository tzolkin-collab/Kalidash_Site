import { createContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { COLS, GAP, ROW, compact, moveBox, pxHeight, resizeBox } from '../lib/dashboardGrid';
import type { Limits } from '../lib/dashboardGrid';
import type { Layout, LayoutItem } from '../lib/dashboardLayout';

// Grade livre da Dashboard. Fora do modo "Personalizar" só posiciona os blocos; nele, cada bloco pode ser
// arrastado para qualquer célula (pelo corpo inteiro) e redimensionado pelas bordas direita e de baixo ou pelo
// canto. A geometria (quem empurra quem) é de lib/dashboardGrid.ts; aqui ficam o ponteiro, o teclado e o desenho.
// Em tela estreita os blocos empilham em uma coluna, na ordem de leitura, e a edição de posição fica desligada.

/** Abaixo desta largura a grade vira uma coluna só. */
const NARROW = 760;
const STEP_Y = ROW + GAP;

/** `true` quando o bloco tem altura definida pela grade (o gráfico deve preencher); `false` no modo empilhado. */
export const DashFill = createContext(false);

export type GridBlock = { title: string; body: ReactNode; tools?: ReactNode; /** Medidas que este bloco aceita receber por arrasto (gráficos configuráveis). */ accepts?: string[] };

type Mode = 'move' | 'e' | 's' | 'se';
type Act = { id: string; mode: Mode; startX: number; startY: number; dx: number; dy: number; origin: LayoutItem; base: Layout; preview: Layout };

const colWidth = (width: number) => (width - (COLS - 1) * GAP) / COLS;

/** Célula da grade sob um ponto da tela (para soltar coisas vindas de fora, como uma métrica). */
export function cellAt(grid: HTMLElement, clientX: number, clientY: number): { x: number; y: number } {
  const r = grid.getBoundingClientRect();
  return { x: Math.max(0, Math.min(COLS - 1, Math.floor((clientX - r.left) / (colWidth(r.width) + GAP)))), y: Math.max(0, Math.floor((clientY - r.top) / STEP_Y)) };
}

function scrollParent(el: HTMLElement | null): HTMLElement | Window {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}

export default function DashGrid({ layout, editing, limits, onChange, render }: {
  layout: Layout; editing: boolean; limits: (id: string) => Limits; onChange: (next: Layout) => void; render: (item: LayoutItem) => GridBlock | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [act, setAct] = useState<Act | null>(null);
  const actRef = useRef<Act | null>(null);
  /** Altura que o conteúdo pediu, por bloco de altura automática (não vai para o disco até a pessoa mexer). */
  const [grown, setGrown] = useState<Record<string, number>>({});

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const narrow = width > 0 && width < NARROW;
  const col = colWidth(width || 1200);

  const settled = useMemo(
    () => compact(layout.map((i) => (i.auto && (grown[i.id] ?? 0) > i.h ? { ...i, h: grown[i.id] } : i))),
    [layout, grown],
  );
  const shown = act?.preview ?? settled;

  // Bloco de altura automática cujo conteúdo não coube: cresce até caber (nunca encolhe sozinho).
  useEffect(() => {
    if (act || narrow || !ref.current) return;
    const next: Record<string, number> = {};
    for (const it of settled) {
      if (!it.auto) continue;
      const card = ref.current.querySelector<HTMLElement>(`[data-id="${CSS.escape(it.id)}"] > .dash-body > *`);
      const over = card ? card.scrollHeight - card.clientHeight : 0;
      const need = over > 2 ? Math.ceil((pxHeight(it.h) + over + GAP) / STEP_Y) : 0;
      if (need > it.h && need <= 60) next[it.id] = need;
    }
    if (Object.keys(next).length) setGrown((g) => ({ ...g, ...next }));
  });

  // ---- Ponteiro ---------------------------------------------------------------------------------------------------

  const relative = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const begin = (e: ReactPointerEvent, item: LayoutItem, mode: Mode) => {
    if (!editing || narrow || e.button !== 0) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('button, a, input, select, .select')) return;
    e.preventDefault();
    e.stopPropagation();
    const p = relative(e);
    const start: Act = { id: item.id, mode, startX: p.x, startY: p.y, dx: 0, dy: 0, origin: item, base: settled, preview: settled };
    actRef.current = start;
    setAct(start);
  };

  useEffect(() => {
    if (!act) return;
    const scroller = scrollParent(ref.current);
    const onMove = (e: PointerEvent) => {
      const a = actRef.current;
      if (!a || !ref.current) return;
      const edge = 70;
      if (e.clientY > window.innerHeight - edge) scroller.scrollBy(0, 18);
      else if (e.clientY < edge + 40) scroller.scrollBy(0, -18);
      const p = relative(e);
      const dx = p.x - a.startX;
      const dy = p.y - a.startY;
      const cx = Math.round(dx / (col + GAP));
      const cy = Math.round(dy / STEP_Y);
      const o = a.origin;
      const preview = a.mode === 'move'
        ? moveBox(a.base, a.id, o.x + cx, o.y + cy)
        : resizeBox(a.base, a.id, a.mode === 's' ? o.w : o.w + cx, a.mode === 'e' ? o.h : o.h + cy, limits(a.id));
      const next = { ...a, dx, dy, preview };
      actRef.current = next;
      setAct(next);
    };
    const finish = (commit: boolean) => {
      const a = actRef.current;
      actRef.current = null;
      setAct(null);
      if (!a || !commit) return;
      const tall = a.mode === 's' || a.mode === 'se';
      // Mexeu na altura à mão: ela deixa de ser automática.
      onChange(a.preview.map((i) => (i.id === a.id && tall ? (({ auto: _auto, ...rest }) => rest)(i) : i)));
      if (tall) setGrown((g) => (({ [a.id]: _drop, ...rest }) => rest)(g));
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(false); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act?.id, act?.mode, col]);

  // Teclado: setas movem uma célula; com Shift, mudam o tamanho.
  const onKeyDown = (e: ReactKeyboardEvent, item: LayoutItem) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    if (!e.shiftKey) { onChange(moveBox(settled, item.id, item.x + d[0], item.y + d[1])); return; }
    const next = resizeBox(settled, item.id, item.w + d[0], item.h + d[1], limits(item.id));
    onChange(d[1] ? next.map((i) => (i.id === item.id ? (({ auto: _auto, ...rest }) => rest)(i) : i)) : next);
  };

  const ordered = narrow ? [...shown].sort((a, b) => a.y - b.y || a.x - b.x) : shown;
  const active = act ? shown.find((i) => i.id === act.id) : undefined;

  return (
    <DashFill.Provider value={!narrow}>
      <div
        ref={ref}
        className="dash-grid"
        data-editing={editing}
        data-narrow={narrow}
        data-acting={act?.mode}
        data-metric-drop={editing && !narrow ? 'grid' : undefined}
        style={{ '--dash-row': `${ROW}px`, '--dash-gap': `${GAP}px` } as CSSProperties}
      >
        {ordered.map((item) => {
          const block = render(item);
          if (!block) return null;
          const moving = act?.id === item.id;
          const style: CSSProperties = narrow ? {} : { gridColumn: `${item.x + 1} / span ${item.w}`, gridRow: `${item.y + 1} / span ${item.h}` };
          if (moving && act.mode === 'move') {
            style.transform = `translate(${act.dx - (item.x - act.origin.x) * (col + GAP)}px, ${act.dy - (item.y - act.origin.y) * STEP_Y}px)`;
          }
          return (
            <div
              key={item.id}
              className="dash-item"
              data-id={item.id}
              data-active={moving ? act.mode : undefined}
              data-metric-drop={editing && block.accepts ? item.id : undefined}
              data-metric-accepts={editing && block.accepts ? block.accepts.join(' ') : undefined}
              style={style}
              onPointerDown={(e) => begin(e, item, 'move')}
            >
              <div className="dash-body">{block.body}</div>
              {editing && (
                <>
                  <div className="dash-tools">
                    {!narrow && (
                      <button type="button" className="dash-grip" aria-label={`Mover ${block.title}: setas movem, Shift com setas muda o tamanho`} title="Arraste o bloco para mover. No teclado: setas movem, Shift + setas mudam o tamanho." onKeyDown={(e) => onKeyDown(e, item)}>
                        <GripVertical size={14} />
                      </button>
                    )}
                    {block.tools}
                  </div>
                  {!narrow && (
                    <>
                      <span className="dash-resize dash-resize-e" aria-hidden="true" onPointerDown={(e) => begin(e, item, 'e')} />
                      <span className="dash-resize dash-resize-s" aria-hidden="true" onPointerDown={(e) => begin(e, item, 's')} />
                      <span className="dash-resize dash-resize-se" aria-hidden="true" title="Puxe para mudar o tamanho" onPointerDown={(e) => begin(e, item, 'se')} />
                    </>
                  )}
                  {moving && act.mode !== 'move' && <span className="dash-size" aria-hidden="true">{item.w} × {item.h}</span>}
                </>
              )}
            </div>
          );
        })}
        {active && act?.mode === 'move' && (
          <div className="dash-ghost" aria-hidden="true" style={{ gridColumn: `${active.x + 1} / span ${active.w}`, gridRow: `${active.y + 1} / span ${active.h}` }} />
        )}
      </div>
    </DashFill.Provider>
  );
}

import { useEffect, useRef } from 'react';

type Slot = {
  clip: HTMLDivElement;
  beamX: HTMLDivElement;
  beamY: HTMLDivElement;
};

const POOL_SIZE = 10;
const SCROLL_HOLD_MS = 950;
const BEAM_LEN = 4;

const isScrollableStyle = (ov: string) => ov === 'auto' || ov === 'scroll' || ov === 'overlay';

function findScrollContainer(start: EventTarget | null): HTMLElement | null {
  let node = start instanceof HTMLElement ? start : start instanceof Node ? start.parentElement : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.dataset.noScrollLight !== undefined || node.classList.contains('email-editor-light')) return null;
    const hasX = node.scrollWidth > node.clientWidth + 2;
    const hasY = node.scrollHeight > node.clientHeight + 2;
    if (hasX || hasY) {
      const cs = getComputedStyle(node);
      if ((hasX && isScrollableStyle(cs.overflowX)) || (hasY && isScrollableStyle(cs.overflowY))) {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Luz global de scroll: ponto luminoso de 1px x 4px (com 0,25px cortado junto à borda)
 * que desliza de ponta a ponta sobre qualquer container rolável do app.
 */
export default function GlobalScrollLight() {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const contrastQuery = window.matchMedia('(prefers-contrast: more)');
    const pool: Slot[] = [];
    const activeUntil = new Map<HTMLElement, number>();
    let hovered: HTMLElement | null = null;
    let rafId = 0;

    const ensureSlot = (index: number): Slot => {
      if (pool[index]) return pool[index];
      const clip = document.createElement('div');
      clip.className = 'scroll-light-clip';
      const beamX = document.createElement('div');
      beamX.className = 'scroll-light-beam is-x';
      const beamY = document.createElement('div');
      beamY.className = 'scroll-light-beam is-y';
      clip.append(beamX, beamY);
      layer.appendChild(clip);
      const slot = { clip, beamX, beamY };
      pool[index] = slot;
      return slot;
    };

    const scheduleFrame = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(render);
    };

    const render = () => {
      rafId = 0;
      if (contrastQuery.matches) {
        for (const s of pool) s.clip.style.display = 'none';
        return;
      }

      const now = performance.now();
      const targets = new Map<HTMLElement, boolean>();

      for (const [el, until] of activeUntil) {
        if (!el.isConnected || now > until) {
          activeUntil.delete(el);
        } else {
          targets.set(el, true);
        }
      }
      if (hovered?.isConnected && !targets.has(hovered)) {
        targets.set(hovered, false);
      }

      let idx = 0;
      for (const [el, scrolling] of targets) {
        if (idx >= POOL_SIZE) break;
        const maxX = el.scrollWidth - el.clientWidth;
        const maxY = el.scrollHeight - el.clientHeight;
        if (maxX <= 2 && maxY <= 2) continue;

        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
          continue;
        }

        const slot = ensureSlot(idx++);
        const cs = getComputedStyle(el);
        slot.clip.style.display = 'block';
        slot.clip.style.left = `${rect.left}px`;
        slot.clip.style.top = `${rect.top}px`;
        slot.clip.style.width = `${rect.width}px`;
        slot.clip.style.height = `${rect.height}px`;
        slot.clip.style.borderRadius = cs.borderRadius;

        if (maxX > 2 && isScrollableStyle(cs.overflowX)) {
          const progress = Math.min(1, Math.max(0, el.scrollLeft / maxX));
          const x = progress * Math.max(0, rect.width - BEAM_LEN);
          slot.beamX.style.display = 'block';
          slot.beamX.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
          slot.beamX.classList.toggle('is-scrolling', scrolling);
        } else {
          slot.beamX.style.display = 'none';
        }

        if (maxY > 2 && isScrollableStyle(cs.overflowY)) {
          const progress = Math.min(1, Math.max(0, el.scrollTop / maxY));
          const y = progress * Math.max(0, rect.height - BEAM_LEN);
          slot.beamY.style.display = 'block';
          slot.beamY.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
          slot.beamY.classList.toggle('is-scrolling', scrolling);
        } else {
          slot.beamY.style.display = 'none';
        }
      }

      for (let i = idx; i < pool.length; i++) {
        pool[i].clip.style.display = 'none';
      }

      if (activeUntil.size > 0) scheduleFrame();
    };

    const onScroll = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.dataset.noScrollLight !== undefined || target.closest('.email-editor-light')) return;
      const maxX = target.scrollWidth - target.clientWidth;
      const maxY = target.scrollHeight - target.clientHeight;
      if (maxX <= 2 && maxY <= 2) return;
      activeUntil.set(target, performance.now() + SCROLL_HOLD_MS);
      scheduleFrame();
    };

    const onPointerOver = (e: PointerEvent) => {
      const next = findScrollContainer(e.target);
      if (next !== hovered) {
        hovered = next;
        scheduleFrame();
      }
    };

    const onPointerLeaveDoc = () => {
      if (hovered) {
        hovered = null;
        scheduleFrame();
      }
    };

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    document.addEventListener('pointerleave', onPointerLeaveDoc, { passive: true });
    window.addEventListener('resize', scheduleFrame, { passive: true });
    contrastQuery.addEventListener('change', scheduleFrame);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerleave', onPointerLeaveDoc);
      window.removeEventListener('resize', scheduleFrame);
      contrastQuery.removeEventListener('change', scheduleFrame);
      layer.replaceChildren();
    };
  }, []);

  return <div ref={layerRef} className="scroll-light-layer" aria-hidden="true" />;
}

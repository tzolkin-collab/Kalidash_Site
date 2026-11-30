import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/**
 * Fecha um popover aberto com clique fora da caixa (`ref`) ou com Esc. Antes cada popover (seletor, calendário do
 * período, colunas, notificações, visualização, ajuda) tinha a própria cópia, e o seletor não fechava com Esc.
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close.current(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, ref]);
}

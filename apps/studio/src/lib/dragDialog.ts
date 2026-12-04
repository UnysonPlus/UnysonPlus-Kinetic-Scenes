import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

/**
 * Lets a modal <dialog> be moved by dragging its header, so the stage behind it can be seen (for example while a
 * video renders). Returns the header's onPointerDown; a drag never starts on a button, link, tab or field in the
 * header. Part of the window always stays on screen, with its header reachable, and it goes back to the middle each
 * time it opens.
 */
export function useDraggableDialog(ref: RefObject<HTMLDialogElement | null>, open = true) {
  const pos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!open) return;
    pos.current = { x: 0, y: 0 };
    if (ref.current) ref.current.style.translate = '';
  }, [open, ref]);

  return useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = ref.current;
    if (!d || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea, [role="tab"]')) return;
    e.preventDefault();
    const head = e.currentTarget;
    head.setPointerCapture(e.pointerId);
    const from = { ...pos.current };
    const box = d.getBoundingClientRect();
    // Where the window sits with no move applied.
    const left0 = box.left - from.x, top0 = box.top - from.y;
    const keep = 160; // px of the window that always stays on screen: more than the header's close button, so there is always header left to grab
    const move = (ev: PointerEvent) => {
      const x = Math.max(keep - box.width - left0, Math.min(window.innerWidth - keep - left0, from.x + ev.clientX - e.clientX));
      const y = Math.max(-top0, Math.min(window.innerHeight - keep - top0, from.y + ev.clientY - e.clientY));
      pos.current = { x, y };
      d.style.translate = `${x}px ${y}px`;
    };
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  }, [ref]);
}

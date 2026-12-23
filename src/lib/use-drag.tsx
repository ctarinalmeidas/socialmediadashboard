"use client";
/**
 * Arrastar com rato, dedo ou caneta, sem bibliotecas. Os destinos são os elementos com `data-drop="…"`. Com o rato começa ao fim de
 * poucos píxeis; ao toque é preciso manter premido, para a página continuar a deslizar. Tudo o que se arrasta tem também um botão:
 * isto é um atalho, nunca o único caminho.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Active<T> { item: T; label: string; x: number; y: number }

export function useDrag<T>(onDrop: (item: T, target: string) => void) {
  const [active, setActive] = useState<Active<T> | null>(null);
  const [over, setOver] = useState("");
  const ghost = useRef<HTMLDivElement>(null);
  const drop = useRef(onDrop);
  useEffect(() => { drop.current = onDrop; });
  /** O clique que o navegador dispara ao largar não abre o cartão. */
  const moved = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const bind = useCallback((item: T, label: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("[data-nodrag]")) return;
      stop.current?.();
      const touch = e.pointerType === "touch", sx = e.clientX, sy = e.clientY, id = e.pointerId;
      let on = false, target = "", timer: ReturnType<typeof setTimeout> | undefined;
      moved.current = false;
      const begin = (x: number, y: number) => { on = true; moved.current = true; document.body.classList.add("dragging"); setActive({ item, label, x, y }); };
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        if (!on) {
          const far = Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6;
          if (touch) { if (far) end(); return; }
          if (!far) return;
          begin(ev.clientX, ev.clientY);
        }
        if (ghost.current) ghost.current.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
        const next = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? "";
        if (next !== target) { target = next; setOver(next); }
      };
      const up = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const t = on ? target : ""; end(); if (t) drop.current(item, t); };
      const cancel = (ev: Event) => { if (!(ev instanceof PointerEvent) || ev.pointerId === id) end(); };
      const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") end(); };
      const hold = (ev: TouchEvent) => { if (on) ev.preventDefault(); };
      const end = () => {
        clearTimeout(timer);
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key); window.removeEventListener("touchmove", hold);
        document.body.classList.remove("dragging");
        stop.current = null; setActive(null); setOver("");
        if (moved.current) setTimeout(() => { moved.current = false; }, 0);
      };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key); window.addEventListener("touchmove", hold, { passive: false });
      if (touch) timer = setTimeout(() => begin(sx, sy), 320);
      stop.current = end;
    },
    onClickCapture: (e: React.MouseEvent) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); } },
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
  }), []);

  const layer = active && typeof document !== "undefined"
    ? createPortal(<div ref={ghost} className="drag-ghost" aria-hidden style={{ transform: `translate(${active.x + 12}px, ${active.y + 12}px)` }}>{active.label}</div>, document.body)
    : null;
  return { active: active?.item ?? null, over, bind, layer };
}

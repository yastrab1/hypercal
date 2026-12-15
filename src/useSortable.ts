import { useEffect, useRef, useState } from "react";
import { moveKey } from "./sidebar-order.mjs";

// Pointer-based drag reordering for a vertical list whose children carry
// data-sort-key. Mouse/pen drags start after a small move; touch drags start
// after a long press so ordinary swipes still scroll the drawer.
export interface SortState {
  key: string;
  order: string[];
  offset: number;
}
export function useSortable(
  root: HTMLElement | null,
  keys: string[],
  onCommit: (order: string[]) => void,
) {
  const [drag, setDrag] = useState<SortState | null>(null);
  const latest = useRef({ keys, onCommit });
  latest.current = { keys, onCommit };
  useEffect(() => {
    if (!root) return;
    let pending: {
      key: string;
      id: number;
      x: number;
      y: number;
      touch: boolean;
      timer?: number;
    } | null = null;
    let active: {
      key: string;
      from: number;
      startY: number;
      tops: number[];
      order: string[];
    } | null = null;
    const items = () =>
      [...root.querySelectorAll<HTMLElement>("[data-sort-key]")].filter(
        (el) => el.parentElement === root,
      );
    const activate = () => {
      if (!pending) return;
      const els = items();
      const from = els.findIndex((el) => el.dataset.sortKey === pending!.key);
      if (from < 0) return void (pending = null);
      const tops = els.map((el) => el.getBoundingClientRect().top);
      active = {
        key: pending.key,
        from,
        startY: pending.y,
        tops,
        order: latest.current.keys,
      };
      if (pending.touch) navigator.vibrate?.(10);
      window.getSelection()?.removeAllRanges();
      document.documentElement.dataset.sorting = "true";
      setDrag({ key: active.key, order: active.order, offset: 0 });
    };
    const update = (y: number) => {
      if (!active) return;
      const { tops, from, startY } = active;
      const dy = y - startY;
      // Drop into the slot whose top is closest to the dragged item's top.
      const top = tops[from] + dy;
      let to = 0;
      tops.forEach((t, i) => {
        if (Math.abs(t - top) < Math.abs(tops[to] - top)) to = i;
      });
      active.order = moveKey(latest.current.keys, from, to);
      setDrag({
        key: active.key,
        order: active.order,
        offset: dy - (tops[to] - tops[from]),
      });
    };
    const reset = () => {
      if (pending?.timer) clearTimeout(pending.timer);
      pending = null;
      active = null;
      delete document.documentElement.dataset.sorting;
      setDrag(null);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary || pending || active) return;
      const item = (e.target as HTMLElement).closest<HTMLElement>(
        "[data-sort-key]",
      );
      if (!item || item.parentElement !== root) return;
      pending = {
        key: item.dataset.sortKey!,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        touch: e.pointerType === "touch",
      };
      if (pending.touch) pending.timer = window.setTimeout(activate, 350);
    };
    const move = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pending.id) return;
      if (active) return void update(e.clientY);
      const dx = e.clientX - pending.x,
        dy = e.clientY - pending.y;
      if (pending.touch) {
        if (Math.hypot(dx, dy) > 8) reset();
      } else if (Math.abs(dy) > 5 && Math.abs(dy) >= Math.abs(dx)) {
        activate();
        update(e.clientY);
      } else if (Math.abs(dx) > 8) reset();
    };
    const up = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pending.id) return;
      if (active) {
        const { order, key: dragged } = active;
        // The release would otherwise click the item that was dragged. Only
        // that item's click is swallowed, and not every release produces a
        // click, so the guard also expires shortly after.
        const swallow = (c: MouseEvent) => {
          const item = (c.target as HTMLElement).closest<HTMLElement>(
            "[data-sort-key]",
          );
          if (item?.dataset.sortKey !== dragged) return;
          c.stopPropagation();
          c.preventDefault();
          window.removeEventListener("click", swallow, { capture: true });
        };
        window.addEventListener("click", swallow, { capture: true });
        setTimeout(
          () => window.removeEventListener("click", swallow, { capture: true }),
          400,
        );
        if (order.join() !== latest.current.keys.join())
          latest.current.onCommit(order);
      }
      reset();
    };
    const cancel = (e: PointerEvent) => {
      if (pending && e.pointerId === pending.id) reset();
    };
    // Once a touch drag is active, stop the drawer from scrolling under it.
    const touchMove = (e: TouchEvent) => {
      if (active && e.cancelable) e.preventDefault();
    };
    // A long press would otherwise start text selection or the callout menu,
    // which steals the touch from the drag.
    const contextMenu = (e: Event) => {
      if (pending || active) e.preventDefault();
    };
    const selectStart = (e: Event) => {
      if (pending || active) e.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && active) {
        e.stopPropagation();
        reset();
      }
    };
    root.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    root.addEventListener("touchmove", touchMove, { passive: false });
    window.addEventListener("contextmenu", contextMenu, true);
    document.addEventListener("selectstart", selectStart, true);
    window.addEventListener("keydown", key, true);
    return () => {
      reset();
      root.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      root.removeEventListener("touchmove", touchMove);
      window.removeEventListener("contextmenu", contextMenu, true);
      document.removeEventListener("selectstart", selectStart, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [root]);
  return drag;
}

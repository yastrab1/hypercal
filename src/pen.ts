import { useEffect, type RefObject } from "react";
import { format } from "date-fns";
import { isGrabbing } from "./event-drag";

// Pen first: a stylus acts on the calendar (drag, draw, precise taps) while a
// finger moves around it. html[data-pen] is set while a pen is touching or
// hovering, which CSS uses to hand pen strokes to the app instead of scrolling.
const LINGER = 400;
let lastPen = -Infinity,
  contact = false,
  timer: ReturnType<typeof setTimeout> | undefined;
export const penNearby = () =>
  contact || performance.now() - lastPen < LINGER;

function track(e: PointerEvent) {
  if (e.pointerType !== "pen") return;
  lastPen = performance.now();
  if (e.type === "pointerdown") contact = true;
  if (e.type === "pointerup" || e.type === "pointercancel") contact = false;
  document.documentElement.dataset.pen = "";
  clearTimeout(timer);
  const clear = () => {
    // A long stationary stroke sends no events; keep pen mode until it lifts.
    if (contact) timer = setTimeout(clear, LINGER);
    else delete document.documentElement.dataset.pen;
  };
  timer = setTimeout(clear, LINGER);
}

/** Tracks the pen and ignores taps from a palm resting beside it. */
export function usePen() {
  useEffect(() => {
    // On-screen keyboards shrink only the visual viewport in some browsers;
    // dialogs size themselves to what is really visible.
    const view = window.visualViewport;
    const measure = () =>
      document.documentElement.style.setProperty(
        "--visible-height",
        `${view!.height}px`,
      );
    view?.addEventListener("resize", measure);
    if (view) measure();
    const palms = new Map<number, number>();
    const down = (e: PointerEvent) => {
      track(e);
      if (e.pointerType === "touch" && penNearby())
        palms.set(e.pointerId, performance.now());
      else palms.delete(e.pointerId);
    };
    const click = (e: MouseEvent) => {
      const pointer = e as PointerEvent;
      if (pointer.pointerType !== "touch" || !palms.has(pointer.pointerId))
        return;
      palms.delete(pointer.pointerId);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const names = ["pointermove", "pointerup", "pointercancel"] as const;
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("click", click, true);
    for (const name of names) window.addEventListener(name, track, true);
    return () => {
      view?.removeEventListener("resize", measure);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("click", click, true);
      for (const name of names) window.removeEventListener(name, track, true);
      clearTimeout(timer);
      delete document.documentElement.dataset.pen;
    };
  }, []);
}

/**
 * Calendar-surface behavior for pens and long presses: a hover line showing
 * the time a tap would pick, the S Pen button as "edit this", and keeping the
 * browser from scrolling or opening its menu once a drag owns the pointer.
 */
export function useCalendarPointer(
  surface: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const root = surface.current;
    if (!root || !enabled) return;
    const line = document.createElement("div");
    line.className = "pen-line";
    line.setAttribute("aria-hidden", "true");
    const hover = (e: PointerEvent) => {
      const slot =
        e.pointerType === "pen" && !e.buttons && !e.pressure
          ? (e.target as HTMLElement).closest<HTMLElement>(".hour-slot")
          : null;
      const column = slot?.parentElement;
      if (!slot || !column) return line.remove();
      const top = column.getBoundingClientRect().top;
      const minutes = Math.min(
        1425,
        Math.floor(((e.clientY - top) / 64) * 4) * 15,
      );
      line.style.top = `${(minutes / 60) * 64}px`;
      line.textContent = format(new Date(2000, 0, 1, 0, minutes), "HH:mm");
      if (line.parentElement !== column) column.append(line);
    };
    const hide = () => line.remove();
    const touchMove = (e: TouchEvent) => {
      if (isGrabbing() && e.cancelable) e.preventDefault();
    };
    const menu = (e: MouseEvent) => {
      const type = (e as PointerEvent).pointerType;
      // Android reports the S Pen button while hovering as a context menu
      // from a mouse; treat it as a request to edit the event underneath.
      if (penNearby() && !contact) {
        e.preventDefault();
        (e.target as HTMLElement)
          .closest(".time-event,.event-chip,.calendar-ribbon")
          ?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      } else if (type === "touch" || type === "pen" || isGrabbing())
        e.preventDefault();
    };
    root.addEventListener("pointermove", hover);
    root.addEventListener("pointerdown", hide);
    root.addEventListener("pointerleave", hide);
    root.addEventListener("touchmove", touchMove, { passive: false });
    root.addEventListener("contextmenu", menu);
    return () => {
      hide();
      root.removeEventListener("pointermove", hover);
      root.removeEventListener("pointerdown", hide);
      root.removeEventListener("pointerleave", hide);
      root.removeEventListener("touchmove", touchMove);
      root.removeEventListener("contextmenu", menu);
    };
  }, [surface, enabled]);
}

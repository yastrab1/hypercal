import { addDays, differenceInCalendarDays, format } from "date-fns";
import type { CalendarEvent } from "./types";

export type DragMode = "move" | "resize" | "days";
export type MoveEvent = (
  event: CalendarEvent,
  start: string,
  end: string,
) => Promise<boolean> | boolean;

const HOUR = 64,
  SNAP = 15,
  THRESHOLD = 4;

const parse = (value: string) =>
  new Date(value.length === 10 ? value + "T00:00:00" : value);
const dayKey = (el: Element | null | undefined) =>
  (el as HTMLElement | null)?.dataset?.dropDay;

// Finds the calendar day under the pointer. Time-grid columns and month cells
// carry data-drop-day; the week all-day row has none, so fall back to the
// column that spans the pointer's x position.
function dayAt(x: number, y: number, root: Element | null) {
  for (const el of document.elementsFromPoint(x, y)) {
    const key = dayKey(el.closest("[data-drop-day]"));
    if (key) return { key, el: el.closest("[data-drop-day]") as HTMLElement };
  }
  for (const el of root?.querySelectorAll<HTMLElement>(
    ".day-column[data-drop-day]",
  ) || []) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x < r.right) return { key: dayKey(el)!, el };
  }
  return null;
}

/** Shifts an event by whole days and minutes, keeping all-day values as dates. */
export function shiftEvent(
  event: CalendarEvent,
  days: number,
  startMinutes: number,
  endMinutes: number,
) {
  if (event.allDay) {
    const move = (v: string) => format(addDays(parse(v), days), "yyyy-MM-dd");
    return { start: move(event.start), end: move(event.end) };
  }
  const move = (v: string, minutes: number) =>
    new Date(+addDays(parse(v), days) + minutes * 60_000).toISOString();
  return {
    start: move(event.start, startMinutes),
    end: move(event.end, endMinutes),
  };
}

/**
 * Mouse drag for calendar events. Only transforms change while dragging; the
 * caller's onMove commits the new times, after which React repositions the
 * element and the temporary styles are cleared.
 */
export function startEventDrag(
  ev: React.PointerEvent<HTMLElement>,
  event: CalendarEvent,
  mode: DragMode,
  onMove: MoveEvent,
) {
  if (ev.pointerType !== "mouse" || ev.button !== 0 || event.readOnly) return;
  const element = (
    mode === "resize"
      ? ev.currentTarget.closest(".time-event")
      : ev.currentTarget
  ) as HTMLElement;
  const root = element.closest(".time-calendar, .month-view");
  const origin = dayAt(ev.clientX, ev.clientY, root);
  if (!origin) return;
  if (mode === "resize") ev.stopPropagation();
  const startX = ev.clientX,
    startY = ev.clientY,
    pointer = ev.pointerId,
    originRect = origin.el.getBoundingClientRect(),
    originHeight = element.offsetHeight,
    minimum = Math.max(
      SNAP,
      (parse(event.end).getTime() - parse(event.start).getTime()) / 60_000,
    );
  let active = false,
    target: HTMLElement | null = null,
    days = 0,
    minutes = 0;

  const highlight = (el: HTMLElement | null) => {
    if (target === el) return;
    target?.classList.remove("drop-target");
    target = el;
    if (mode === "days") target?.classList.add("drop-target");
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    const dx = e.clientX - startX,
      dy = e.clientY - startY;
    if (!active) {
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      active = true;
      element.classList.add("dragging");
      document.body.classList.add("event-dragging");
    }
    e.preventDefault();
    const over = dayAt(e.clientX, e.clientY, root);
    if (mode !== "resize" && over) {
      days = differenceInCalendarDays(parse(over.key), parse(origin.key));
      highlight(over.el);
    }
    if (mode === "days") {
      element.style.transform = `translate(${dx}px,${dy}px)`;
      return;
    }
    minutes = Math.round(((dy / HOUR) * 60) / SNAP) * SNAP;
    if (mode === "resize") {
      // Keep at least 15 minutes, measured from the event's real start.
      minutes = Math.max(minutes, SNAP - minimum);
      element.style.height = `${Math.max(25, originHeight + (minutes / 60) * HOUR)}px`;
      return;
    }
    const column = over?.el.getBoundingClientRect() || originRect;
    element.style.transform = `translate(${column.left - originRect.left}px,${(minutes / 60) * HOUR}px)`;
  };
  const reset = () => {
    element.style.transform = "";
    element.style.height = "";
    element.classList.remove("dragging");
  };
  const finish = async (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", escape, true);
    highlight(null);
    document.body.classList.remove("event-dragging");
    if (!active) return;
    // The click that follows pointerup must not open the event preview.
    const swallow = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    if (!days && !minutes) return reset();
    const next =
      mode === "resize"
        ? shiftEvent(event, 0, 0, minutes)
        : shiftEvent(event, days, minutes, minutes);
    try {
      await onMove(event, next.start, next.end);
    } finally {
      // Let React render the new position before dropping the transform.
      requestAnimationFrame(reset);
    }
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    active = false;
    days = minutes = 0;
    reset();
    finish(e);
  };
  const escape = (k: KeyboardEvent) => {
    if (k.key !== "Escape" || !active) return;
    k.stopPropagation();
    cancel(new PointerEvent("pointercancel", { pointerId: pointer }));
  };
  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", escape, true);
}

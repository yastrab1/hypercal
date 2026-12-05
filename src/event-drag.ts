import { addDays, differenceInCalendarDays, format } from "date-fns";
import type { CalendarEvent } from "./types";

/** move: time grid; resize/resize-start: an edge in the time grid; days: whole-day moves. */
export type DragMode = "move" | "resize" | "resize-start" | "days";
export type MoveEvent = (
  event: CalendarEvent,
  start: string,
  end: string,
) => Promise<boolean> | boolean;

const HOUR = 64,
  SNAP = 15,
  DAY = 1440,
  THRESHOLD = 4,
  EDGE = 48;

const parse = (value: string) =>
  new Date(value.length === 10 ? value + "T00:00:00" : value);
const minutesBetween = (a: Date, b: Date) => (+b - +a) / 60_000;
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

// Finds the calendar day under the pointer. Time-grid columns and month cells
// carry data-drop-day; the week all-day row has none, so fall back to the
// column that spans the pointer's x position.
function dayAt(x: number, y: number, root: Element | null) {
  for (const el of document.elementsFromPoint(x, y)) {
    const day = el.closest<HTMLElement>("[data-drop-day]");
    if (day) return { key: day.dataset.dropDay!, el: day };
  }
  for (const el of root?.querySelectorAll<HTMLElement>(
    ".day-column[data-drop-day]",
  ) || []) {
    const r = el.getBoundingClientRect();
    if (x >= r.left && x < r.right) return { key: el.dataset.dropDay!, el };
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

function scrollers(element: HTMLElement) {
  const list: { el: HTMLElement; top: number; left: number }[] = [];
  for (let el = element.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY + style.overflowX))
      list.push({ el, top: el.scrollTop, left: el.scrollLeft });
  }
  return list;
}

/**
 * Mouse drag for calendar events. Positions are always derived from where the
 * pointer is over the grid right now, so scrolling mid-drag (wheel or the
 * edge auto-scroll) never offsets the drop. Only inline styles change while
 * dragging; onMove commits, then React re-renders and the styles are cleared.
 */
export function startEventDrag(
  ev: React.PointerEvent<HTMLElement>,
  event: CalendarEvent,
  mode: DragMode,
  onMove: MoveEvent,
) {
  if (ev.pointerType !== "mouse" || ev.button !== 0 || event.readOnly) return;
  const element = (
    mode.startsWith("resize")
      ? ev.currentTarget.closest(".time-event")
      : ev.currentTarget
  ) as HTMLElement;
  const root = element.closest(".time-calendar, .month-view");
  const origin = dayAt(ev.clientX, ev.clientY, root);
  if (!origin) return;
  if (mode.startsWith("resize")) ev.stopPropagation();
  const timed = mode !== "days";
  const pointer = ev.pointerId,
    startX = ev.clientX,
    startY = ev.clientY,
    originHeight = element.offsetHeight,
    midnight = parse(origin.key),
    startMinute = minutesBetween(midnight, parse(event.start)),
    endMinute = minutesBetween(midnight, parse(event.end)),
    duration = endMinute - startMinute,
    scrolled = scrollers(element);
  const minuteAt = (column: HTMLElement, y: number) =>
    ((y - column.getBoundingClientRect().top) / HOUR) * 60;
  const grab = minuteAt(origin.el, startY);
  // Edge auto-scroll uses whichever ancestor actually scrolls on each axis:
  // the time grid alone, or the whole continuous calendar.
  const scrolls = (el: HTMLElement, axis: "X" | "Y") =>
    /(auto|scroll)/.test(getComputedStyle(el)[`overflow${axis}`]) &&
    (axis === "Y"
      ? el.scrollHeight > el.clientHeight
      : el.scrollWidth > el.clientWidth);
  const vertical = scrolled.find((c) => scrolls(c.el, "Y"))?.el;
  const horizontal = scrolled.find((c) => scrolls(c.el, "X"))?.el;

  let active = false,
    x = startX,
    y = startY,
    days = 0,
    startShift = 0,
    endShift = 0,
    frame = 0,
    target: HTMLElement | null = null,
    label: HTMLDivElement | null = null;

  const highlight = (el: HTMLElement | null) => {
    if (target === el) return;
    target?.classList.remove("drop-target");
    target = el;
    if (!timed) target?.classList.add("drop-target");
  };

  // Snaps the new edge to the 15-minute grid of the day, not the drag delta.
  const shiftTo = (edge: number, delta: number, lo: number, hi: number) =>
    edge >= 0 && edge <= DAY
      ? clamp(snap(edge + delta), edge + lo, edge + hi) - edge
      : clamp(snap(delta), lo, hi);

  const update = () => {
    const over = dayAt(x, y, root);
    if (mode === "move" || mode === "days") {
      if (over) {
        days = differenceInCalendarDays(parse(over.key), midnight);
        highlight(over.el);
      }
    }
    if (mode === "days") {
      // Follow the pointer, compensating for anything scrolled since the start.
      const dx = scrolled.reduce((s, c) => s + c.el.scrollLeft - c.left, 0);
      const dy = scrolled.reduce((s, c) => s + c.el.scrollTop - c.top, 0);
      element.style.transform = `translate(${x - startX + dx}px,${y - startY + dy}px)`;
    } else {
      const column =
        mode === "move" && over?.el.classList.contains("day-column")
          ? over.el
          : origin.el;
      const delta = minuteAt(column, y) - grab;
      if (mode === "move") {
        startShift = endShift = shiftTo(
          startMinute,
          delta,
          startMinute >= 0 ? -startMinute : -Infinity,
          startMinute >= 0 ? DAY - SNAP - startMinute : Infinity,
        );
        const left =
          column.getBoundingClientRect().left -
          origin.el.getBoundingClientRect().left;
        element.style.transform = `translate(${left}px,${(startShift / 60) * HOUR}px)`;
      } else if (mode === "resize") {
        endShift = shiftTo(endMinute, delta, SNAP - duration, DAY - endMinute);
        element.style.height = `${Math.max(25, originHeight + (endShift / 60) * HOUR)}px`;
      } else {
        startShift = shiftTo(startMinute, delta, -startMinute, duration - SNAP);
        element.style.transform = `translateY(${(startShift / 60) * HOUR}px)`;
        element.style.height = `${Math.max(25, originHeight - (startShift / 60) * HOUR)}px`;
      }
    }
    const next = shiftEvent(event, days, startShift, endShift);
    label!.textContent = describe(event, next.start, next.end, mode);
    label!.style.transform = `translate(${x + 14}px,${y + 16}px)`;
  };

  const autoscroll = () => {
    frame = 0;
    if (!active) return;
    let moved = false;
    const speed = (d: number) => Math.ceil(((EDGE - d) / EDGE) * 18);
    if (vertical) {
      const r = vertical.getBoundingClientRect();
      const before = vertical.scrollTop;
      if (y < r.top + EDGE) vertical.scrollTop -= speed(y - r.top);
      else if (y > r.bottom - EDGE) vertical.scrollTop += speed(r.bottom - y);
      moved ||= vertical.scrollTop !== before;
    }
    if (horizontal) {
      const r = horizontal.getBoundingClientRect();
      const before = horizontal.scrollLeft;
      if (x < r.left + EDGE) horizontal.scrollLeft -= speed(x - r.left);
      else if (x > r.right - EDGE) horizontal.scrollLeft += speed(r.right - x);
      moved ||= horizontal.scrollLeft !== before;
    }
    if (moved) update();
    frame = requestAnimationFrame(autoscroll);
  };

  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    x = e.clientX;
    y = e.clientY;
    if (!active) {
      if (Math.hypot(x - startX, y - startY) < THRESHOLD) return;
      active = true;
      element.classList.add("dragging");
      document.body.classList.add("event-dragging");
      label = document.createElement("div");
      label.className = "drag-label";
      document.body.append(label);
      frame = requestAnimationFrame(autoscroll);
    }
    e.preventDefault();
    update();
  };
  // Wheel scrolling mid-drag moves the grid under a still pointer.
  const scroll = () => active && update();
  const reset = () => {
    element.style.transform = "";
    element.style.height = "";
    element.classList.remove("dragging");
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", escape, true);
    window.removeEventListener("scroll", scroll, true);
    cancelAnimationFrame(frame);
    label?.remove();
    highlight(null);
    document.body.classList.remove("event-dragging");
  };
  const swallowClick = () => {
    // The click that follows pointerup must not open the event preview.
    const swallow = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 0);
  };
  const finish = async (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    stop();
    if (!active) return;
    swallowClick();
    if (!days && !startShift && !endShift) return reset();
    const next = shiftEvent(event, days, startShift, endShift);
    try {
      await onMove(event, next.start, next.end);
    } finally {
      // Let React render the new position before dropping the inline styles.
      requestAnimationFrame(reset);
    }
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    stop();
    reset();
  };
  const escape = (k: KeyboardEvent) => {
    if (k.key !== "Escape" || !active) return;
    k.stopPropagation();
    stop();
    reset();
    swallowClick();
  };
  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", escape, true);
  window.addEventListener("scroll", scroll, true);
}

function describe(event: CalendarEvent, start: string, end: string, mode: DragMode) {
  if (event.allDay) {
    const last = addDays(parse(end), -1);
    return +last > +parse(start)
      ? `${format(parse(start), "EEE, MMM d")} – ${format(last, "EEE, MMM d")}`
      : format(parse(start), "EEE, MMM d");
  }
  const s = parse(start),
    e = parse(end);
  const times = `${format(s, "HH:mm")} – ${format(e, "HH:mm")}`;
  if (mode === "days") return `${format(s, "EEE, MMM d")} · ${format(s, "HH:mm")}`;
  if (mode === "move") return `${format(s, "EEE d")} · ${times}`;
  const total = minutesBetween(s, e),
    h = Math.floor(total / 60),
    m = total % 60;
  return `${times} (${h ? `${h}h` : ""}${h && m ? " " : ""}${m ? `${m}m` : ""})`;
}

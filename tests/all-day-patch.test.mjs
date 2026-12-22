import test from "node:test";
import assert from "node:assert/strict";
import { recurrenceRule, scopedEventBody } from "../server/event-body.mjs";
import { changeRecurring } from "../server/recurrence.mjs";
// Google's PATCH semantics: objects merge, null deletes.
const merge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b))
    if (v === null) delete out[k];
    else out[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(out[k] || {}, v) : v;
  return out;
};
async function edit(stored, draft, scope) {
  const event = { id: "e", etag: "1", summary: "Trip", ...stored };
  let saved;
  await changeRecurring({
    id: "a", calendarId: "c", eventId: "e", etag: "1", scope,
    draft: { title: "Trip", description: "", location: "", timeZone: "Europe/Prague", ...draft },
    body: scopedEventBody,
    normalize: (x) => x,
    cache: { remember() {}, remove() {}, events: () => [] },
    request: async (_id, _path, options) => {
      if (options?.method !== "PATCH") return event;
      saved = merge(event, options.body);
      for (const t of [saved.start, saved.end])
        assert.notEqual(!!t.date, !!t.dateTime, "exactly one of date/dateTime");
      return saved;
    },
  });
  return saved;
}
const timed = {
  start: { dateTime: "2026-12-20T09:00:00Z", timeZone: "Europe/Prague" },
  end: { dateTime: "2026-12-20T10:00:00Z", timeZone: "Europe/Prague" },
};
const whole = { start: { date: "2026-12-20" }, end: { date: "2026-12-21" } };
test("a timed event can become all-day and back", async () => {
  const day = await edit(timed, { allDay: true, start: "2026-12-20", end: "2026-12-21" });
  assert.deepEqual([day.start, day.end], [whole.start, whole.end]);
  const time = await edit(whole, {
    allDay: false, start: "2026-12-20T09:00:00Z", end: "2026-12-20T10:00:00Z",
  });
  assert.equal(time.start.dateTime, "2026-12-20T09:00:00Z");
});
test("a whole timed series can become all-day", async () => {
  const day = await edit(
    { ...timed, recurrence: ["RRULE:FREQ=WEEKLY"] },
    { allDay: true, start: "2026-12-20", end: "2026-12-21" }, "all",
  );
  assert.deepEqual([day.start, day.end], [whole.start, whole.end]);
});
test("repeat rules carry weekdays and an inclusive end of the right type", () => {
  const base = { recurrence: "weekly", recurrenceDays: ["MO", "WE"], recurrenceUntil: "2026-12-20", timeZone: "Europe/Prague" };
  assert.equal(recurrenceRule({ ...base, allDay: false }), "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261220T225959Z");
  assert.equal(recurrenceRule({ ...base, allDay: true }), "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261220");
  assert.equal(
    recurrenceRule({ recurrence: "custom", recurrenceInterval: { every: 2, unit: "week" }, recurrenceCount: 5 }),
    "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=5",
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  describeRepeat,
  firstRepeatDay,
  parseQuickEntry,
  parseQuickRepeat,
  quickEntryTitle,
} from "../src/quick-entry.mjs";
const now = new Date(2026, 9, 29, 14, 0); // Thursday
const read = (text) => parseQuickEntry(text, { now, start: "2026-10-29" });

test("repeat phrases give an interval, unit and weekdays", () => {
  for (const [title, every, unit, days = []] of [
    ["Gym every day", 1, "day"],
    ["Gym everyday", 1, "day"],
    ["Gym daily", 1, "day"],
    ["Gym each week", 1, "week"],
    ["Gym weekly", 1, "week"],
    ["Rent monthly", 1, "month"],
    ["Birthday every year", 1, "year"],
    ["Birthday annually", 1, "year"],
    ["Sync every other week", 2, "week"],
    ["Sync biweekly", 2, "week"],
    ["Dentist every 6 months", 6, "month"],
    ["Class every mon", 1, "week", ["MO"]],
    ["Class every Mon, Wed and Fri", 1, "week", ["MO", "WE", "FR"]],
    ["Class every other tuesday", 2, "week", ["TU"]],
    ["Class on Tuesdays and Thursdays", 1, "week", ["TU", "TH"]],
    ["Standup every weekday", 1, "week", ["MO", "TU", "WE", "TH", "FR"]],
    ["Hike every weekend", 1, "week", ["SA", "SU"]],
  ]) {
    const entry = read(title);
    assert.deepEqual(
      [entry.repeat?.every, entry.repeat?.unit, entry.repeat?.days],
      [every, unit, days],
      title,
    );
    assert.equal(quickEntryTitle(title, entry), title.split(" ")[0], title);
    assert.equal(entry.date, null, title);
  }
});
test("ordinary words are not repeats", () => {
  for (const title of [
    "Everything meeting",
    "Everyone in",
    "every daylight",
    "every 0 days",
    "Weekly-report draft",
    "mail@daily.com",
    "Blue monday",
  ])
    assert.equal(parseQuickRepeat(title), null, title);
});
test("a leading adverb repeats the event but stays in its name", () => {
  const entry = read("Weekly review 10:00-11:00");
  assert.equal(entry.repeat.unit, "week");
  assert.equal(quickEntryTitle("Weekly review 10:00-11:00", entry), "Weekly review");
});
test("repeats combine with times, days, ends, reminders and tags", () => {
  const cases = [
    [
      "Algebra every mon and wed 10:00-11:30 until 20 dec remind 10 min before #school",
      { start: "10:00", end: "11:30", until: "2026-12-20", minutes: 10, tag: "school" },
      "Algebra",
    ],
    ["Pills every day at 8 for 2 weeks", { start: "08:00", until: "2026-11-11" }, "Pills"],
    ["Swim weekly 7am 10 times", { start: "07:00", count: 10 }, "Swim"],
    ["Run daily until 17:00", { end: "17:00" }, "Run"],
    ["Holiday full day every year", { allDay: true }, "Holiday"],
  ];
  for (const [title, expected, rest] of cases) {
    const e = read(title);
    assert.ok(e.repeat, title);
    for (const key of ["start", "end", "allDay"])
      if (expected[key]) assert.equal(e.time?.[key], expected[key], `${title} ${key}`);
    assert.equal(e.repeatEnd?.until, expected.until, title);
    assert.equal(e.repeatEnd?.count, expected.count, title);
    assert.equal(e.reminder?.minutes, expected.minutes, title);
    assert.equal(e.tags[0]?.name, expected.tag, title);
    assert.equal(e.date, null, title);
    assert.equal(quickEntryTitle(title, e), rest, title);
  }
});
test("a length counted in weeks starts at the first matching weekday", () => {
  // Thursday 29 Oct → first Monday is 2 Nov; two weeks end on Sunday 15 Nov.
  assert.equal(read("Class every monday for 2 weeks").repeatEnd.until, "2026-11-15");
  assert.equal(firstRepeatDay("2026-10-29", ["MO"]), "2026-11-02");
  assert.equal(firstRepeatDay("2026-10-29", ["TH"]), "2026-10-29");
});
test("durations and reminders are read without a repeat", () => {
  for (const [title, minutes, days] of [
    ["Study at 9 for 2 hours", 120],
    ["Study at 9 for 1.5h", 90],
    ["Study at 9 for 1h 30m", 90],
    ["Study at 9 for half an hour", 30],
    ["Study at 9 for 45 min", 45],
    ["Trip for 3 days", undefined, 3],
  ]) {
    const e = read(title);
    assert.equal(e.duration?.minutes, minutes, title);
    assert.equal(e.duration?.days, days, title);
    assert.equal(quickEntryTitle(title, e), title.split(" ")[0]);
  }
  assert.equal(read("Exam remind me 1 day before").reminder.minutes, 1440);
  assert.equal(read("Exam no reminder").reminder.minutes, null);
  assert.equal(read("Remind Adam about #3").reminder, null);
  assert.equal(read("Remind Adam about #3").tags.length, 0);
});
test("phrases marked literal stay in the title", () => {
  const e = parseQuickEntry("Gym daily 9am", { now, literal: { repeat: true } });
  assert.equal(e.repeat, null);
  assert.equal(quickEntryTitle("Gym daily 9am", e), "Gym daily");
});
test("repeat descriptions are readable", () => {
  assert.equal(describeRepeat({ every: 1, unit: "week", days: ["MO", "WE"] }), "Every Mon, Wed");
  assert.equal(describeRepeat({ every: 2, unit: "week", until: "2026-12-20" }), "Every 2 weeks until 20 Dec 2026");
});

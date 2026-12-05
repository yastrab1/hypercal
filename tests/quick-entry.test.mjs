import test from "node:test";
import assert from "node:assert/strict";
import {
  parseQuickDate,
  parseQuickTime,
  maskPhrase,
  withoutDatePhrase,
  findCalendars,
  calendarMention,
} from "../src/quick-entry.mjs";
const today = new Date(2026, 9, 29, 14, 0);
test("quick dates resolve relative days, short names, weekdays and European dates", () => {
  for (const [phrase, date] of [
    ["in 2 days", "2026-10-31"],
    ["tmrw", "2026-10-30"],
    ["tomorrow", "2026-10-30"],
    ["mon", "2026-11-02"],
    ["Monday", "2026-11-02"],
    ["11.2", "2027-02-11"],
    ["11.2.2028", "2028-02-11"],
    ["11.2.28", "2028-02-11"],
    ["11. 2.", "2027-02-11"],
    ["11.2.2028.", "2028-02-11"],
    ["next WED", "2026-11-04"],
    ["NEXT Wednesday", "2026-11-04"],
    ["next wed.", "2026-11-04"],
    ["today", "2026-10-29"],
    ["thu", "2026-10-29"],
    ["next thu", "2026-11-05"],
    ["in 2 weeks", "2026-11-12"],
    ["20 oct", "2027-10-20"],
    ["20 October 2025", "2025-10-20"],
    ["29 FEB", "2028-02-29"],
    ["29.2", "2028-02-29"],
  ]) {
    const input = `Test event ${phrase}`;
    const result = parseQuickDate(input, today);
    assert.equal(result?.date, date, phrase);
    assert.equal(withoutDatePhrase(input, result), "Test event");
  }
});
test("invalid dates and pieces of identifiers remain literal", () => {
  for (const title of [
    "Report 31.2",
    "31 April",
    "Version v11.2",
    "mail@mon.com",
    "in 2 daylight",
    "money",
    "11.2.2026extra",
    "31.4.2027",
  ])
    assert.equal(parseQuickDate(title, today), null, title);
});
test("date parsing uses calendar days across daylight-saving changes", () => {
  assert.equal(
    parseQuickDate("Walk in 2 days", new Date(2026, 2, 28, 23)).date,
    "2026-03-30",
  );
});
test("last date phrase wins and earlier title words are preserved", () => {
  const text = "Review mon tmrw";
  assert.equal(
    withoutDatePhrase(text, parseQuickDate(text, today)),
    "Review mon",
  );
});
test("calendar selection is accent-insensitive, fuzzy and excludes read-only calendars", () => {
  const calendars = [
    { id: "a", name: "Škola", readOnly: false },
    { id: "b", name: "Personal", readOnly: false },
    { id: "c", name: "School holidays", readOnly: true },
  ];
  assert.deepEqual(
    findCalendars(calendars, "skl").map((c) => c.id),
    ["a"],
  );
  assert.deepEqual(
    findCalendars(calendars, "PRS").map((c) => c.id),
    ["b"],
  );
  assert.equal(findCalendars(calendars, "absent").length, 0);
  const text = "Exam in 2 days @sko";
  assert.deepEqual(calendarMention(text, text.length), {
    from: 15,
    to: 19,
    query: "sko",
  });
  assert.equal(calendarMention("email@example.com", 17), null);
});

test("next weekday means that weekday in the following Monday-based week", () => {
  const sunday = new Date(2026, 10, 8), wednesday = new Date(2026, 10, 11);
  assert.equal(parseQuickDate("next wed", sunday).date, "2026-11-11");
  assert.equal(parseQuickDate("next mon", sunday).date, "2026-11-09");
  assert.equal(parseQuickDate("next wed", wednesday).date, "2026-11-18");
  assert.equal(parseQuickDate("next sun", wednesday).date, "2026-11-22");
  assert.equal(parseQuickDate("wed", sunday).date, "2026-11-11");
  assert.equal(parseQuickDate("1.2.26", sunday).date, "2026-02-01");
  assert.equal(parseQuickDate("1.2.31", sunday).date, "2031-02-01");
});

test("quick times read whole days, single times and ranges", () => {
  for (const [title, expected, rest] of [
    ["Standup 9 o'clock", { start: "09:00" }, "Standup"],
    ["Standup 9 oclock", { start: "09:00" }, "Standup"],
    ["Lunch at 12", { start: "12:00" }, "Lunch"],
    ["Exam 9:30", { start: "09:30" }, "Exam"],
    ["Exam 9.30", { start: "09:30" }, "Exam"],
    ["Gym 9am", { start: "09:00" }, "Gym"],
    ["Gym 9 p.m.", { start: "21:00" }, "Gym"],
    ["Jog 14h", { start: "14:00" }, "Jog"],
    ["Meet 9.00 until 1100", { start: "09:00", end: "11:00" }, "Meet"],
    ["Meet 9.00 - 11.00", { start: "09:00", end: "11:00" }, "Meet"],
    ["Meet 9:00–10:30", { start: "09:00", end: "10:30" }, "Meet"],
    ["Shift 9 until 11", { start: "09:00", end: "11:00" }, "Shift"],
    ["Talk from 9 to 11", { start: "09:00", end: "11:00" }, "Talk"],
    ["Talk between 9 and 11", { start: "09:00", end: "11:00" }, "Talk"],
    ["Call 9-11pm", { start: "21:00", end: "23:00" }, "Call"],
    ["Call 11-1pm", { start: "11:00", end: "13:00" }, "Call"],
    ["Work until 1700", { end: "17:00" }, "Work"],
    ["Party 22:00-01:00", { start: "22:00", end: "01:00", endNextDay: true }, "Party"],
    ["Trip all day", { allDay: true }, "Trip"],
    ["Trip all-day", { allDay: true }, "Trip"],
    ["Holiday the whole day", { allDay: true }, "Holiday"],
    ["Hike full day", { allDay: true }, "Hike"],
  ]) {
    const result = parseQuickTime(title);
    for (const [key, value] of Object.entries(expected))
      assert.equal(result?.[key], value, `${title}: ${key}`);
    if (!expected.allDay) assert.equal(!!result.allDay, false, title);
    if (!expected.endNextDay && expected.end)
      assert.equal(result.endNextDay, false, title);
    assert.equal(withoutDatePhrase(title, result), rest, title);
  }
});
test("numbers that are not clearly times stay in the title", () => {
  for (const title of [
    "Room 9",
    "Chapters 9-11",
    "Chapters 9 to 11",
    "Report 9.12",
    "Class 1.12 - 3.12",
    "Version v11.2",
    "Conf 20.10.2026",
    "Event at 2026",
    "Score 25:99",
    "Gym 13pm",
    "allday-pass",
  ])
    assert.equal(parseQuickTime(title), null, title);
});
test("times and dates combine without reading a time as a date", () => {
  for (const [title, time, date, rest] of [
    ["Meet 9.12 until 10.30", "09:12", null, "Meet"],
    ["Lunch at 12 tmrw", "12:00", "2026-10-30", "Lunch"],
    ["Dinner 7pm on 20 oct", "19:00", "2027-10-20", "Dinner"],
    ["Review 9:00–10:30 next wed", "09:00", "2026-11-04", "Review"],
    ["Holiday whole day 11.2", undefined, "2027-02-11", "Holiday"],
  ]) {
    const quickTime = parseQuickTime(title);
    const quickDate = parseQuickDate(maskPhrase(title, quickTime), today);
    assert.equal(quickTime?.start, time, title);
    assert.equal(quickDate?.date ?? null, date, title);
    assert.equal(withoutDatePhrase(title, quickDate, quickTime), rest, title);
  }
});

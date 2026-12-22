import test from "node:test";
import assert from "node:assert/strict";
import { parseQuickEntry, quickEntryTitle } from "../src/quick-entry.mjs";
const now = new Date(2026, 11, 22, 10, 20); // Tuesday
const read = (text) => {
  const e = parseQuickEntry(text, { now, start: "2026-12-22" });
  return { ...e, title: quickEntryTitle(text, e) };
};
test("date ranges give both days and leave a clean title", () => {
  for (const [text, date, endDate, title] of [
    ["Ski trip 28.12. - 31.12.", "2026-12-28", "2026-12-31", "Ski trip"],
    ["Vacation 28 dec to 3 jan", "2026-12-28", "2027-01-03", "Vacation"],
    ["Vacation from 28 dec until 3 jan", "2026-12-28", "2027-01-03", "Vacation"],
    ["Hike sat-sun", "2026-12-26", "2026-12-27", "Hike"],
    ["Conference 5-7 jan", "2027-01-05", "2027-01-07", "Conference"],
    ["Conference from 5 to 7 jan", "2027-01-05", "2027-01-07", "Conference"],
    ["Camp 5.-7.1.", "2027-01-05", "2027-01-07", "Camp"],
  ]) {
    const e = read(text);
    assert.deepEqual([e.date?.date, e.date?.endDate, e.title], [date, endDate, title], text);
    assert.equal(e.time, null, text);
  }
  const timed = read("Conference 5-7 jan 9:00-17:00");
  assert.deepEqual([timed.date.endDate, timed.time.end, timed.title], ["2027-01-07", "17:00", "Conference"]);
});
test("names that contain schedule words stay whole", () => {
  for (const text of [
    "Black Friday shopping",
    "Watch The Day After Tomorrow",
    "Sun protection talk",
    "Buy milk 2.5 l",
    "Buy tickets for 3 days pass",
    "Chapters 9-11",
    "Won 3-2",
    "Room 12-13",
    "School every day except friday",
  ]) {
    const e = read(text);
    assert.equal(e.title, text);
    assert.deepEqual([e.date, e.time, e.duration, e.repeat], [null, null, null, null], text);
  }
  const lunch = read("Team lunch at 12 at Mon Ami");
  assert.deepEqual([lunch.title, lunch.time.start, lunch.date], ["Team lunch at Mon Ami", "12:00", null]);
});
test("loose weekdays still work where a schedule belongs", () => {
  for (const [text, date, title] of [
    ["Lunch mon", "2026-12-28", "Lunch"],
    ["Lunch mon with Eva", "2026-12-28", "Lunch with Eva"],
    ["Algebra mon 10:00 room 3", "2026-12-28", "Algebra room 3"],
    ["friday dinner", "2026-12-25", "dinner"],
    ["Call mom the day after tomorrow", "2026-12-24", "Call mom"],
    ["Exam Jan 5", "2027-01-05", "Exam"],
    ["Exam on 5th january", "2027-01-05", "Exam"],
    ["Report by friday", "2026-12-25", "Report"],
  ]) {
    const e = read(text);
    assert.deepEqual([e.date?.date, e.title], [date, title], text);
  }
});
test("repeats accept a day of the month, a first day and weekday ranges", () => {
  const rent = read("Pay rent every month on the 15th");
  assert.deepEqual([rent.repeat.unit, rent.date.date, rent.title], ["month", "2027-01-15", "Pay rent"]);
  const seminar = read("Seminar every monday from 5 jan until 20 may");
  assert.deepEqual(
    [seminar.repeat.days, seminar.date.date, seminar.repeatEnd.until, seminar.title],
    [["MO"], "2027-01-05", "2027-05-20", "Seminar"],
  );
  assert.deepEqual(read("Work every mon-fri 9 to 5").repeat.days, ["MO", "TU", "WE", "TH", "FR"]);
});
test("short times are read the way people say them", () => {
  for (const [text, start, end] of [
    ["Lunch 12-13", "12:00", "13:00"],
    ["Meet May at 5", "17:00", undefined],
    ["Gym at 7", "07:00", undefined],
    ["Work from 9 to 5", "09:00", "17:00"],
    ["Party 3:00", "03:00", undefined],
    ["Nap from 2 to 4", "14:00", "16:00"],
  ]) {
    const e = read(text);
    assert.deepEqual([e.time?.start, e.time?.end], [start, end], text);
  }
});

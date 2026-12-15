import { addDays, format, startOfDay, startOfWeek } from "date-fns";

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
// All dates are local calendar dates. Never use elapsed milliseconds across DST.
export function parseQuickDate(text, now = new Date()) {
  const pattern =
    /\b(?:in\s+(\d{1,4})\s+(day|week)s?|today|tomorrow|tmrw|(?:next\s+)?(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)|(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?|\d{1,2}\.\s?\d{1,2}\.(?:\d{4}|\d{2})?|\d{1,2}\.\s?\d{1,2})\.?(?!\w)(?!\.\w)/gi;
  let result = null;
  for (const match of text.matchAll(pattern)) {
    // Avoid reading parts of emails, identifiers, decimals with extra dots, etc.
    if (match.index && !/[\s(]/.test(text[match.index - 1])) continue;
    const phrase = match[0].toLowerCase().replace(/\.$/, "");
    let date = startOfDay(now);
    if (match[1])
      date = addDays(
        date,
        Number(match[1]) * (match[2].toLowerCase() === "week" ? 7 : 1),
      );
    else if (["tomorrow", "tmrw"].includes(phrase)) date = addDays(date, 1);
    else if (phrase !== "today") {
      if (/^\d/.test(phrase)) {
        const [day, month, rawYear] = match[3]
          ? [Number(match[3]), months.indexOf(match[4].toLowerCase().slice(0, 3)) + 1, Number(match[5])]
          : phrase.split(".").map(Number);
        const specifiedYear = rawYear && rawYear < 100 ? 2000 + rawYear : rawYear;
        if (specifiedYear && specifiedYear < 1000) continue;
        if (month < 1 || month > 12 || day < 1 || day > 31) continue;
        let valid = null;
        for (
          let year = specifiedYear || date.getFullYear();
          year <= (specifiedYear || date.getFullYear() + 8);
          year++
        ) {
          const candidate = new Date(year, month - 1, day);
          if (
            candidate.getMonth() === month - 1 &&
            candidate.getDate() === day &&
            (specifiedYear || candidate >= date)
          ) {
            valid = candidate;
            break;
          }
        }
        if (!valid) continue;
        date = valid;
      } else {
        const weekday = weekdays.indexOf(
          phrase.replace(/^next\s+/, "").slice(0, 3),
        );
        if (phrase.startsWith("next ")) {
          // "next X" is X in the following Monday-based calendar week.
          date = addDays(
            startOfWeek(date, { weekStartsOn: 1 }),
            7 + ((weekday + 6) % 7),
          );
        } else date = addDays(date, (weekday - date.getDay() + 7) % 7);
      }
    }
    result = {
      from: match.index,
      to: match.index + match[0].length,
      phrase: match[0],
      date: format(date, "yyyy-MM-dd"),
    };
  }
  return result;
}
/** Removes every matched phrase (date, time, …) from a title. */
export function withoutDatePhrase(text, ...matches) {
  for (const match of matches
    .filter(Boolean)
    .sort((a, b) => b.from - a.from))
    // "Dinner on 20 oct" → "Dinner", not "Dinner on".
    text =
      text.slice(0, match.from).replace(/(^|\s)(?:on|at)\s*$/i, "$1") +
      text.slice(match.to);
  return text.replace(/\s+/g, " ").trim();
}
/** Blanks a matched phrase so other parsers skip it but keep its offsets. */
export function maskPhrase(text, match) {
  return match
    ? text.slice(0, match.from) +
        " ".repeat(match.to - match.from) +
        text.slice(match.to)
    : text;
}

// One time: 1100, 9, 9:30, 9.30, 9am, 9 p.m., 9 o'clock, 9h.
const TIME = String.raw`(\d{4}|\d{1,2}(?:[:.]\d{2})?)(?:\s*([ap])\.?m\b\.?)?(?:\s*(o['’]?\s?clock|h)\b)?`;
const SEPARATOR = String.raw`\s*(?:-|–|—)\s*|\s+(?:to|until|till|til|['’]til|and)\s+`;
const timePattern = new RegExp(
  String.raw`(?<![\w.:])(?:(from|at|between|until|till|by)\s+)?${TIME}(?:(${SEPARATOR})${TIME})?(?![\w:])(?!\.\d)`,
  "gi",
);
const allDayPattern =
  /(?<![\w-])(?:(?:the\s+)?(?:whole|all|full|entire)[\s-]+day|all-?day)(?![\w-])/gi;

function readTime(digits, meridiem, suffix) {
  let hour, minute, explicit, separator = "";
  if (/^\d{4}$/.test(digits)) {
    hour = Number(digits.slice(0, 2));
    minute = Number(digits.slice(2));
    explicit = false; // "1100" is only a time next to "at", "until", a range…
  } else {
    const parts = digits.split(/([:.])/);
    hour = Number(parts[0]);
    minute = Number(parts[2] || 0);
    separator = parts[1] || "";
    // "9.12" is also 9 December; "9.00" and "9.30" can only be times.
    explicit =
      separator === ":" ||
      (separator === "." && (minute === 0 || minute > 12));
  }
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem.toLowerCase() === "p" ? 12 : 0);
    explicit = true;
  }
  if (suffix) explicit = true;
  if (minute > 59 || hour > 24 || (hour === 24 && minute)) return null;
  return { minutes: hour * 60 + minute, explicit, meridiem: !!meridiem };
}
const clock = (minutes) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * Finds a time specification in an event title: "all day", "9 o'clock",
 * "at 9", "9am", "9:30", "9.00 until 1100", "from 9 to 11", "between 9 and
 * 11", "until 17:00". Bare numbers ("Room 9", "chapters 9-11") stay literal.
 * The last phrase wins. Times are wall-clock "HH:mm"; `endNextDay` is set when
 * the end is not after the start (e.g. "22:00-01:00").
 */
export function parseQuickTime(text) {
  let result = null;
  const accept = (match, value) => {
    if (match.index && !/[\s(,]/.test(text[match.index - 1])) return;
    if (!result || match.index >= result.from)
      result = {
        from: match.index,
        to: match.index + match[0].length,
        phrase: match[0],
        ...value,
      };
  };
  for (const match of text.matchAll(allDayPattern))
    accept(match, { allDay: true });
  for (const match of text.matchAll(timePattern)) {
    const prefix = (match[1] || "").toLowerCase();
    const first = readTime(match[2], match[3], match[4]);
    if (!first) continue;
    const word = (match[5] || "").trim().toLowerCase().replace(/^['’]/, "");
    if (!match[5]) {
      if (!first.explicit && !["at", "from", "until", "till", "by"].includes(prefix))
        continue;
      // "at 2026" is a year, not 20:26; ranges like "2000-2200" still work.
      if (/^(?:19|20)\d\d$/.test(match[2])) continue;
      if (first.minutes === 1440 && !["until", "till", "by"].includes(prefix))
        continue;
      accept(
        match,
        ["until", "till", "by"].includes(prefix)
          ? { end: clock(first.minutes), endNextDay: first.minutes === 1440 }
          : { start: clock(first.minutes) },
      );
      continue;
    }
    const second = readTime(match[6], match[7], match[8]);
    if (!second || first.minutes === 1440) continue;
    if ((word === "and") !== (prefix === "between")) continue;
    if (["until", "till", "by"].includes(prefix)) continue;
    const strong = ["until", "till", "til"].includes(word);
    if (
      !first.explicit &&
      !second.explicit &&
      !strong &&
      !["from", "between", "at"].includes(prefix)
    )
      continue;
    let start = first.minutes;
    // "9-11pm" means 21:00-23:00, but "11-1pm" means 11:00-13:00.
    if (match[7] && !match[3] && start < 720 && start + 720 <= second.minutes)
      start += 720;
    accept(match, {
      start: clock(start),
      end: clock(second.minutes),
      endNextDay: second.minutes <= start,
    });
  }
  return result;
}
const folded = (value) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
export function findCalendars(calendars, query) {
  const needle = folded(query).replace(/\s/g, "");
  return calendars
    .filter((c) => !c.readOnly)
    .map((c) => {
      const haystack = folded(c.name);
      let position = -1,
        gaps = 0,
        first = -1;
      for (const letter of needle) {
        const next = haystack.indexOf(letter, position + 1);
        if (next < 0) return { calendar: c, score: Infinity };
        if (first < 0) first = next;
        gaps += next - position - 1;
        position = next;
      }
      return {
        calendar: c,
        score: !needle
          ? 0
          : haystack === needle
            ? -100
            : haystack.startsWith(needle)
              ? -50
              : gaps + first,
      };
    })
    .filter((x) => Number.isFinite(x.score))
    .sort(
      (a, b) =>
        a.score - b.score || a.calendar.name.localeCompare(b.calendar.name),
    )
    .slice(0, 8)
    .map((x) => x.calendar);
}
export function calendarMention(text, caret) {
  const prefix = text.slice(0, caret);
  const match = /(?:^|\s)@([^@\n]*)$/.exec(prefix);
  return match
    ? { from: prefix.length - match[1].length - 1, to: caret, query: match[1] }
    : null;
}

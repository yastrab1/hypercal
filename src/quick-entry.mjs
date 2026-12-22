import { addDays, addMonths, format, startOfDay, startOfWeek } from "date-fns";

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const MONTH_FOLLOWS = new RegExp(String.raw`^(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}(?!\w)`, "i");
const MASK = "\u0001";
// What may follow a loose phrase for it to be a schedule and not part of a
// name: the end, another phrase, punctuation or a joining word. Keeps "Sun
// protection talk" and "Mon Ami" whole while reading "Lunch mon with Eva".
const scheduleFollows = (text, to) =>
  /^\s*(?:$|[\u0001,;:()#@&+–—-]|\d|(?:at|from|for|with|in|on|by|until|till|and|to|every|each|daily|weekly|monthly|yearly|all|full|whole|remind(?:er)?|no|morning|evening|afternoon|night)(?!\w))/i.test(
    text.slice(to),
  );
const UNIT_FOLLOWS =
  /^\s*(?:l|ml|dl|kg|g|km|m|cm|mm|%|€|\$|eur|czk|usd|gb|mb|tb|h|hrs?|hours?|min|x|times|stars?|points?|percent)(?!\w)/i;
// All dates are local calendar dates. Never use elapsed milliseconds across DST.
export function parseQuickDate(text, now = new Date()) {
  const worded = parseWordedDate(text, now);
  const plain = parsePlainDate(text, now);
  return worded && (!plain || worded.to >= plain.to) ? worded : plain;
}
// "on the 15th", "Jan 5".
function parseWordedDate(text, now) {
  let result = null;
  const pattern = new RegExp(
    String.raw`(?<![\w@#])(?:on\s+the\s+(\d{1,2})(?:st|nd|rd|th)(?!\s+(?:of\s+)?${MONTH})|(${MONTH})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?)(?![\w:]|\s*[-–]\s*\d|\.\d)`,
    "gi",
  );
  for (const match of text.matchAll(pattern)) {
    const day = Number(match[1] || match[3]);
    let date = null;
    if (match[2])
      date = parsePlainDate(
        `${day} ${match[2]}${match[4] ? ` ${match[4]}` : ""}`,
        now,
      )?.date;
    else
      for (let i = 0; i < 12 && !date; i++) {
        const candidate = new Date(now.getFullYear(), now.getMonth() + i, day);
        if (candidate.getDate() === day && candidate >= startOfDay(now))
          date = format(candidate, "yyyy-MM-dd");
      }
    if (date)
      result = {
        from: match.index,
        to: match.index + match[0].length,
        phrase: match[0],
        date,
      };
  }
  return result;
}
/** "28.12. - 31.12.", "28 dec to 3 jan", "5-7 jan", "sat-sun". */
export function parseQuickDateRange(text, now = new Date()) {
  const atom = String.raw`(?:\d{1,2}(?:st|nd|rd|th)?\s+${MONTH}(?:\s+\d{4})?|${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}\.\s?\d{1,2}(?:\.(?:\d{4}|\d{2})?)?|today|tomorrow|tmrw|(?:next\s+)?(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))`;
  const lead = String.raw`(?<![\w@#.])(?:(?:from|between)\s+)?`;
  const join = String.raw`\s*(?:[-–—]|(?<=\s)(?:to|until|till|through|and)(?=\s))\s*`;
  const found = (match, a, b) => {
    const start = parseQuickDate(a, now);
    const end =
      start && parseQuickDate(b, new Date(start.date + "T12:00:00"));
    if (!start || !end || end.date <= start.date) return null;
    return {
      from: match.index,
      to: match.index + match[0].length,
      phrase: match[0],
      date: start.date,
      endDate: end.date,
    };
  };
  const short = new RegExp(
    String.raw`${lead}(\d{1,2})(?:\.|st|nd|rd|th)?(?:\s*[-–—]\s*|\s+(?:to|until|till)\s+)(\d{1,2})(?:\.|st|nd|rd|th)?\s*(?:(?<=\s)(${MONTH})(?:\s+(\d{4}))?|(?<=\.\s?)(\d{1,2})\.(\d{4})?)(?!\w)`,
    "i",
  ).exec(text);
  if (short) {
    const month = short[3]
      ? ` ${short[3]}${short[4] ? ` ${short[4]}` : ""}`
      : `.${short[5]}.${short[6] || ""}`;
    const range = found(short, short[1] + month, short[2] + month);
    if (range) return range;
  }
  const long = new RegExp(
    String.raw`${lead}(${atom})${join}(${atom})(?!\w)`,
    "i",
  ).exec(text);
  // "between X and Y" is a range; "sat and sun" is not one stretch of time.
  if (!long || (/\sand\s/i.test(long[0]) && !/^between/i.test(long[0])))
    return null;
  return found(long, long[1], long[2]);
}
function parsePlainDate(text, now) {
  const pattern =
    /\b(?:(?:the\s+)?day\s+after\s+tomorrow|in\s+(\d{1,4})\s+(day|week)s?|today|tomorrow|tmrw|(?:next\s+)?(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)|(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?|\d{1,2}\.\s?\d{1,2}\.(?:\d{4}|\d{2})?|\d{1,2}\.\s?\d{1,2})\.?(?!\w)(?!\.\w)/gi;
  let result = null;
  for (const match of text.matchAll(pattern)) {
    // Avoid reading parts of emails, identifiers, decimals with extra dots, etc.
    if (match.index && !/[\s(]/.test(text[match.index - 1])) continue;
    const phrase = match[0].toLowerCase().replace(/\.$/, "");
    const end = match.index + match[0].length;
    // Names, not dates: "Black Friday", "Sun protection", "2.5 l".
    if (/^(?:mon|tue|wed|thu|fri|sat|sun)$/.test(phrase)) {
      if (
        !scheduleFollows(text, end) &&
        !/\bon\s+$/i.test(text.slice(0, match.index))
      )
        continue;
    } else if (
      phrase.endsWith("day") &&
      /(?:black|good|cyber|casual|easter|ash)\s+$/i.test(
        text.slice(0, match.index),
      )
    )
      continue;
    if (/^\d+\.\s?\d+$/.test(match[0]) && UNIT_FOLLOWS.test(text.slice(end)))
      continue;
    let date = startOfDay(now);
    if (phrase.endsWith("after tomorrow")) {
      if (/After/.test(match[0])) continue; // the film
      date = addDays(date, 2);
    } else if (match[1])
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
      text.slice(0, match.from).replace(/(^|\s)(?:on|at|by|from|since|starting(?:\s+(?:on|from))?)\s*$/i, "$1") +
      text.slice(match.to);
  return text.replace(/\s+/g, " ").trim();
}
/** Blanks a matched phrase so other parsers skip it but keep its offsets. */
export function maskPhrase(text, match) {
  return match
    ? text.slice(0, match.from) +
        MASK.repeat(match.to - match.from) +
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
  return {
    minutes: hour * 60 + minute,
    explicit,
    // A lone "5" says nothing about morning or afternoon.
    bare: /^\d{1,2}$/.test(digits) && !meridiem && !suffix,
  };
}
// Nobody means 03:00 by "at 3"; write 3:00 or 3am for the small hours.
const afternoon = (time) =>
  time.bare && time.minutes >= 60 && time.minutes <= 300
    ? time.minutes + 720
    : time.minutes;
const NUMBERED =
  /(?<![\p{L}\d])(?:chapters?|ch|pages?|pp?|rooms?|ex(?:ercises?)?|tasks?|problems?|units?|lessons?|levels?|sections?|parts?|vol|weeks?|grades?|ages?|aged|years?|groups?|teams?|scores?|seats?|numbers?|no|nr|rows?|questions?|q|slides?|episodes?|seasons?)\.?\s*$/iu;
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
    // "from 5 jan" names a day, not five o'clock.
    if (
      !/[:.]|[ap]\.?m/i.test(match[0]) &&
      MONTH_FOLLOWS.test(text.slice(match.index + match[0].length))
    )
      continue;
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
          ? { end: clock(afternoon(first)), endNextDay: first.minutes === 1440 }
          : { start: clock(afternoon(first)) },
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
    ) {
      // "Lunch 12-13" is a time; "Chapters 9-11" and "won 3-2" are not.
      const before = text.slice(0, match.index);
      if (
        !first.bare ||
        !second.bare ||
        !/^\s*[-–—]\s*$/.test(match[5]) ||
        first.minutes < 360 ||
        second.minutes <= first.minutes ||
        !before.trim() ||
        NUMBERED.test(before) ||
        !scheduleFollows(text, match.index + match[0].length)
      )
        continue;
    }
    let start = afternoon(first);
    let finish = afternoon(second);
    // "9 to 5" ends in the afternoon.
    if (second.bare && finish <= start && finish < 720 && finish + 720 > start)
      finish += 720;
    // "9-11pm" means 21:00-23:00, but "11-1pm" means 11:00-13:00.
    if (match[7] && !match[3] && start < 720 && start + 720 <= finish)
      start += 720;
    accept(match, {
      start: clock(start),
      end: clock(finish),
      endNextDay: finish <= start,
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

const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const WEEKDAY = String.raw`(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?`;
const WEEKDAY_LIST = String.raw`${WEEKDAY}(?:(?:\s*(?:,|&|\+|/)\s*(?:and\s+)?|\s+and\s+)${WEEKDAY})*`;
const repeatPattern = new RegExp(
  String.raw`(?<![\w@#.-])(?:` +
    String.raw`(?<adverb>daily|weekly|biweekly|bi-weekly|fortnightly|monthly|yearly|annually)` +
    String.raw`|(?:every|each)\s+(?:(?<other>other|second|2nd)\s+|(?<count>\d{1,3})\s+)?(?:(?<unit>day|week|month|year)s?|(?<group>weekday|workday|weekend)s?|(?<first>${WEEKDAY})\s*(?:[-–]|(?<=\s)to(?=\s))\s*(?<last>${WEEKDAY})|(?<days>${WEEKDAY_LIST}))` +
    String.raw`|(?<everyday>everyday)` +
    String.raw`|on\s+(?<plural>(?:mon|tues|wednes|thurs|fri|satur|sun)days(?:(?:\s*,\s*|\s+and\s+)(?:mon|tues|wednes|thurs|fri|satur|sun)days)*)` +
    String.raw`)(?![\w-])`,
  "gi",
);
const dayCodes = (text) => [
  ...new Set(
    (text.toLowerCase().match(/mon|tue|wed|thu|fri|sat|sun/g) || []).map(
      (day) => DAY_CODES[weekdays.indexOf(day)],
    ),
  ),
];

/**
 * Finds a repeat rule in an event title: "every day", "weekly", "every other
 * week", "every 3 months", "every mon, wed and fri", "every weekday", "on
 * Tuesdays". The last phrase wins. A leading adverb ("Weekly review") also
 * names the event, so `keep` asks callers to leave it in the title.
 */
export function parseQuickRepeat(text) {
  let result = null;
  for (const match of text.matchAll(repeatPattern)) {
    const g = match.groups;
    let every = g.other ? 2 : Number(g.count || 1);
    if (every < 1) continue;
    let unit = "week",
      days = [];
    const adverb = g.adverb?.toLowerCase();
    if (g.unit) unit = g.unit.toLowerCase();
    else if (g.everyday || adverb === "daily") unit = "day";
    else if (adverb === "monthly") unit = "month";
    else if (adverb === "yearly" || adverb === "annually") unit = "year";
    else if (/^(bi|fort)/.test(adverb || "")) every = 2;
    else if (g.group)
      days =
        g.group.toLowerCase() === "weekend"
          ? ["SA", "SU"]
          : ["MO", "TU", "WE", "TH", "FR"];
    else if (g.first) {
      const [a, b] = [g.first, g.last].map((d) =>
        weekdays.indexOf(d.toLowerCase().slice(0, 3)),
      );
      for (let d = a; ; d = (d + 1) % 7) {
        days.push(DAY_CODES[d]);
        if (d === b) break;
      }
    } else if (g.days || g.plural) days = dayCodes(g.days || g.plural);
    result = {
      from: match.index,
      to: match.index + match[0].length,
      phrase: match[0],
      every,
      unit,
      days,
      keep:
        !!(g.adverb || g.everyday) &&
        !text.slice(0, match.index).trim() &&
        /^\s+\p{L}/u.test(text.slice(match.index + match[0].length)),
    };
  }
  return result;
}

/**
 * Finds where a typed repeat stops: "until 20 dec", "10 times", "for 6 weeks".
 * Only meaningful next to a repeat phrase. `start` is the first day.
 */
export function parseQuickRepeatEnd(text, start, now = new Date()) {
  for (const match of text.matchAll(/(?<!\w)(?:until|till|til|ending)\s+(?:on\s+)?/gi)) {
    const at = match.index + match[0].length;
    // Read only what directly follows, stopping before any later phrase.
    const rest = text.slice(at);
    const words = rest.match(/\S+/g) || [];
    for (let n = Math.min(3, words.length); n > 0; n--) {
      const part = rest.match(new RegExp(String.raw`^\s*(?:\S+\s*){${n}}`))[0].trimEnd();
      const date = parseQuickDate(part, now);
      if (date?.from === 0 && date.to === part.length)
        return {
          from: match.index,
          to: at + part.length,
          phrase: text.slice(match.index, at + part.length),
          until: date.date,
        };
    }
  }
  const times = /(?<!\w)(?:for\s+)?(\d{1,3})\s*(?:times|x|occurrences)(?!\w)/i.exec(text);
  if (times && Number(times[1]) > 0)
    return {
      from: times.index,
      to: times.index + times[0].length,
      phrase: times[0],
      count: Number(times[1]),
    };
  const span = /(?<!\w)for\s+(\d{1,3}|an?)\s+(day|week|month|year)s?(?!\w)/i.exec(text);
  if (!span) return null;
  const n = Number(span[1]) || 1;
  const end = new Date(start + "T12:00:00");
  const unit = span[2].toLowerCase();
  const after =
    unit === "day" || unit === "week"
      ? addDays(end, n * (unit === "week" ? 7 : 1))
      : addMonths(end, n * (unit === "year" ? 12 : 1));
  return {
    from: span.index,
    to: span.index + span[0].length,
    phrase: span[0],
    until: format(addDays(after, -1), "yyyy-MM-dd"),
  };
}

/** "for 2 hours", "for 1.5h", "for 1h 30m", "for 90 min", "for 3 days". */
export function parseQuickDuration(text) {
  let result = null;
  const pattern =
    /(?<!\w)for\s+(?:(?:(\d{1,2}(?:[.,]\d{1,2})?|an?|half\s+an)\s*h(?:(?:ou)?rs?)?(?:\s*(?:and\s+)?(\d{1,2})\s*m(?:in(?:ute)?s?)?)?)|(\d{1,3})\s*m(?:in(?:ute)?s?)?|(\d{1,2})\s+days?)(?!\w)/gi;
  for (const match of text.matchAll(pattern)) {
    if (!scheduleFollows(text, match.index + match[0].length)) continue;
    const range = {
      from: match.index,
      to: match.index + match[0].length,
      phrase: match[0],
    };
    if (match[4]) {
      if (Number(match[4]) > 0) result = { ...range, days: Number(match[4]) };
      continue;
    }
    const hours = !match[1]
      ? 0
      : /^half/i.test(match[1])
        ? 0.5
        : /^an?$/i.test(match[1])
          ? 1
          : Number(match[1].replace(",", "."));
    const minutes = Math.round(hours * 60) + Number(match[2] || match[3] || 0);
    if (minutes > 0) result = { ...range, minutes };
  }
  return result;
}

/** "remind 10 min before", "reminder 1 hour", "alert 2 days before". */
export function parseQuickReminder(text) {
  const none = /(?<!\w)no\s+(?:reminders?|notifications?|alerts?)(?!\w)/i.exec(text);
  const match =
    none ||
    /(?<!\w)(?:remind(?:er)?(?:\s+me)?|notify(?:\s+me)?|alert)\s+(?:(\d{1,4}|an?)\s*(m(?:in(?:ute)?s?)?|h(?:(?:ou)?rs?)?|d(?:ays?)?|w(?:eeks?)?)(?:\s+(?:before|earlier|ahead))?)(?!\w)/i.exec(
      text,
    );
  if (!match) return null;
  const range = {
    from: match.index,
    to: match.index + match[0].length,
    phrase: match[0],
  };
  if (none) return { ...range, minutes: null };
  const scale = { m: 1, h: 60, d: 1440, w: 10080 }[match[2][0].toLowerCase()];
  const minutes = (Number(match[1]) || (/^\d/.test(match[1]) ? 0 : 1)) * scale;
  return minutes <= 40320 ? { ...range, minutes } : null;
}

/** "#exam" picks an existing tag or names a new one. "#3" stays literal. */
export function parseQuickTags(text) {
  return [...text.matchAll(/(?<![^\s(,])#([\p{L}][\p{L}\p{N}_-]{0,59})/gu)].map(
    (match) => ({
      from: match.index,
      to: match.index + match[0].length,
      phrase: match[0],
      name: match[1],
    }),
  );
}

const DAY_LABELS = { MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun" };
export function describeRepeat({ every, unit, days = [], until, count }) {
  const listed = days.join() === "MO,TU,WE,TH,FR" ? "weekdays" : days.map((d) => DAY_LABELS[d]).join(", ");
  const base =
    every === 1
      ? listed
        ? listed === "weekdays"
          ? "Every weekday"
          : `Every ${listed}`
        : `Every ${unit}`
      : `Every ${every} ${unit}s${listed ? ` on ${listed}` : ""}`;
  return (
    base +
    (count
      ? `, ${count} times`
      : until
        ? ` until ${format(new Date(until + "T12:00:00"), "d MMM yyyy")}`
        : "")
  );
}
/** First day on or after `date` that a weekday rule includes. */
export function firstRepeatDay(date, days) {
  if (!days?.length) return date;
  let day = new Date(date + "T12:00:00");
  for (let i = 0; i < 7 && !days.includes(DAY_CODES[day.getDay()]); i++)
    day = addDays(day, 1);
  return format(day, "yyyy-MM-dd");
}

/**
 * Reads everything a new-event title can say. Phrases are masked as they are
 * recognized so no text is used twice; `literal` holds kinds the user asked
 * to keep as plain words. `start` is the day the editor currently shows.
 */
export function parseQuickEntry(text, { now = new Date(), start, literal = {} } = {}) {
  let rest = text;
  const take = (kind, parse) => {
    if (literal[kind]) return null;
    const found = parse(rest);
    if (found) rest = maskPhrase(rest, found);
    return found;
  };
  const tags = literal.tags ? [] : parseQuickTags(rest);
  for (const tag of tags) rest = maskPhrase(rest, tag);
  const reminder = take("reminder", parseQuickReminder);
  let repeat = take("repeat", parseQuickRepeat);
  // "every day except friday" cannot be expressed; leave the words alone
  // instead of saving a different schedule.
  const except = repeat
    ? /(?<!\w)(?:except|excluding|but\s+not|skipping)(?!\w)/i.exec(rest)
    : null;
  if (except) {
    repeat = null;
    rest = maskPhrase(rest, { from: except.index, to: rest.length });
  }
  // An end can only be measured once the first day is known, and its date
  // must not be mistaken for the event's own date.
  let end = null;
  if (repeat) {
    const probe = parseQuickRepeatEnd(rest, start || format(now, "yyyy-MM-dd"), now);
    const masked = maskPhrase(rest, probe);
    const time = literal.time ? null : parseQuickTime(masked);
    const date = literal.date ? null : parseQuickDate(maskPhrase(masked, time), now);
    const first = firstRepeatDay(
      date?.date || start || format(now, "yyyy-MM-dd"),
      repeat.days,
    );
    end = parseQuickRepeatEnd(rest, first, now);
    rest = maskPhrase(rest, end);
  }
  // Date ranges go first: "from 5 to 7 jan" is not 05:00 to 07:00.
  const range = repeat
    ? null
    : take("date", (value) => parseQuickDateRange(value, now));
  const duration = take("duration", parseQuickDuration);
  // Times are read first so "9.12 until 10.30" is not also taken as a date.
  const time = take("time", parseQuickTime);
  const date =
    range || take("date", (value) => parseQuickDate(value, now));
  return { tags, reminder, repeat, repeatEnd: end, duration, time, date };
}
export function quickEntryTitle(text, entry) {
  return withoutDatePhrase(
    text,
    ...entry.tags,
    entry.reminder,
    entry.repeat?.keep ? null : entry.repeat,
    entry.repeatEnd,
    entry.duration,
    entry.time,
    entry.date,
  );
}

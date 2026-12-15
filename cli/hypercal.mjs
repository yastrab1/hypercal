#!/usr/bin/env node
import { parseArgs } from "node:util";
import { notificationFields } from "../src/notifications.mjs";
import { connect } from "./client.mjs";

const help = `Usage: hypercal COMMAND [options]

  login | logout | calendars
  calendars color ID COLOR|reset
  events list [--from DATE] [--to DATE] [--calendar ID ...]
  events get ID [--calendar ID]
  events create --title TEXT --start DATE --end DATE [options]
  events update ID [options] [--scope instance|all|following]
  events delete ID --yes [--calendar ID] [--scope instance|all|following]
  views list
  views add --name TEXT --layout day|week|month|year [--calendar ID ...]
            [--include TEXT] [--exclude TEXT] [--hide-all-day] [--default]
  views default LAYOUT VIEW_ID|builtin
  views order ITEM ...
  settings get
  settings set --notification calendar|none|MINUTES

Event options: --calendar ID, --title TEXT, --start DATE, --end DATE,
  --description TEXT, --location TEXT, --timezone IANA, --notification VALUE
Dates: YYYY-MM-DD (all-day, exclusive end) or ISO with Z or UTC offset.
  List defaults to the next 7 days. Date-only list bounds are midnight UTC.
  Events and new views default to your primary calendar.
Colors are #rrggbb. Google calendar colors change in Google Calendar when
  the account granted calendar list access (reconnect Google to grant it);
  otherwise they change in HyperCal only, and "reset" restores Google's color.
Views order sets the sidebar order. Items are day, week, month, year,
  view IDs from views list, or shared:ID; unlisted items keep their place.
Set HYPERCAL_URL to the server base URL (default http://127.0.0.1:3001).
Results are JSON. Sign-in instructions and errors go to stderr.`;

const string = { type: "string" };
const flag = { type: "boolean" };
const calendars = { ...string, multiple: true };
const fields = {
  title: string,
  start: string,
  end: string,
  description: string,
  location: string,
  timezone: string,
  notification: string,
};
const commands = {
  login: {},
  logout: {},
  calendars: {},
  "calendars color": {},
  "events list": { calendar: calendars, from: string, to: string },
  "events get": { calendar: string },
  "events create": { calendar: string, ...fields },
  "events update": { calendar: string, ...fields, scope: string },
  "events delete": { calendar: string, yes: flag, scope: string },
  "views list": {},
  "views add": {
    name: string,
    layout: string,
    calendar: calendars,
    include: string,
    exclude: string,
    "hide-all-day": flag,
    default: flag,
  },
  "views default": {},
  "views order": {},
  "settings get": {},
  "settings set": { notification: string },
};

function parse(args) {
  const group = args.shift();
  const command =
    ["events", "views", "settings"].includes(group) ||
    (group === "calendars" && args[0] && !args[0].startsWith("-"))
      ? group + " " + args.shift()
      : group;
  if (!Object.hasOwn(commands, command))
    throw new Error("Unknown command. Run hypercal --help.");
  const { values, positionals } = parseArgs({
    args,
    options: commands[command],
    allowPositionals: true,
  });
  const count =
    command === "views default" || command === "calendars color"
      ? 2
      : command === "views order"
        ? Math.max(1, positionals.length)
        : ["events get", "events update", "events delete"].includes(command)
          ? 1
          : 0;
  if (
    positionals.length !== count ||
    positionals.some((p) => !p || p === "." || p === "..")
  )
    throw new Error(`Invalid arguments for ${command}. Run hypercal --help.`);
  if (command === "events delete" && !values.yes)
    throw new Error("Pass --yes to confirm deletion.");
  if (
    command === "events create" &&
    (!values.title || !values.start || !values.end)
  )
    throw new Error("Creating an event requires --title, --start and --end.");
  if (
    command === "events update" &&
    !Object.keys(fields).some((k) => k in values)
  )
    throw new Error("Provide at least one event field to update.");
  if (command === "views add" && (!values.name || !values.layout))
    throw new Error("Adding a view requires --name and --layout.");
  if (
    command === "calendars color" &&
    positionals[1] !== "reset" &&
    !/^#[\da-f]{6}$/i.test(positionals[1])
  )
    throw new Error("Choose a color as #rrggbb, or reset.");
  if (command === "settings set" && !values.notification)
    throw new Error("Provide --notification calendar, none or minutes.");
  return { command, values, positionals };
}

function isDate(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value)
    throw new Error(`Invalid date: ${value}`);
  return true;
}

function bound(value) {
  return isDate(value) ? value + "T00:00:00Z" : value;
}

async function run({ command, values: v, positionals }) {
  const [id, viewId] = positionals;
  const { request, session } = await connect(command);
  switch (command) {
    case "login":
      return { user: session.user };
    case "logout":
      return { ok: true };
    case "calendars":
      return request("calendars");
    case "settings get":
      return { notificationDefault: session.notificationDefault };
    case "settings set":
      return request("preferences", "PATCH", {
        notificationDefault: v.notification,
      });
    case "calendars color":
      return request("calendars/" + encodeURIComponent(id), "PATCH", {
        color: viewId === "reset" ? null : viewId,
      });
    case "views list":
      return request("views");
    case "views order":
      return request("sidebar-order", "PUT", {
        order: positionals.map((item) =>
          ["day", "week", "month", "year"].includes(item)
            ? "layout:" + item
            : item.startsWith("shared:")
              ? item
              : "view:" + item,
        ),
      });
    case "views default":
      return request("view-defaults/" + encodeURIComponent(id), "PATCH", {
        viewId: viewId === "builtin" ? null : viewId,
      });
  }

  const available = await request("calendars");
  const selected = [v.calendar ?? available.find((c) => c.primary)?.id].flat();
  const chosen = selected.map((calendarId) => {
    const calendar = available.find((c) => c.id === calendarId);
    if (!calendar)
      throw new Error(
        "Unknown calendar. Choose an ID from hypercal calendars.",
      );
    return calendar;
  });
  if (command === "views add") {
    return request("views", "POST", {
      name: v.name,
      layout: v.layout,
      calendarIds: selected,
      include: v.include,
      exclude: v.exclude,
      hideAllDay: v["hide-all-day"],
      isDefault: v.default,
    });
  }
  if (command === "events list") {
    const from = bound(v.from ?? new Date().toISOString());
    const to = v.to
      ? bound(v.to)
      : new Date(Date.parse(from) + 7 * 86400000).toISOString();
    return request(
      "events?" +
        new URLSearchParams({
          from,
          to,
          calendars: JSON.stringify(selected),
        }),
    );
  }

  const { id: calendarId, readOnly } = chosen[0];
  const path = id ? "events/" + encodeURIComponent(id) : "events";
  if (readOnly && command !== "events get")
    throw new Error("Choose a writable Google calendar.");
  const event = id
    ? await request(path + "?" + new URLSearchParams({ calendarId }))
    : null;
  if (command === "events get") return event;
  if (event?.recurring && !event.recurringEventId && v.scope !== "all")
    throw new Error(
      "This ID is a series. Use an occurrence ID or specify --scope all.",
    );
  const target = { calendarId, etag: event?.etag, scope: v.scope };
  if (command === "events delete") return request(path, "DELETE", target);

  const start = v.start ?? event.start;
  const end = v.end ?? event.end;
  const allDay = isDate(start);
  if (allDay !== isDate(end))
    throw new Error("Use two dates or two timestamps.");
  // PATCH needs a complete draft. Omitting reminder fields preserves even
  // multi-reminder Google events when the user changes only the title.
  const notification =
    v.notification ?? (event ? undefined : session.notificationDefault);
  return request(path, event ? "PATCH" : "POST", {
    ...target,
    start,
    end,
    allDay,
    title: v.title ?? event.title,
    location: v.location ?? event?.location,
    description: v.description ?? event?.description,
    timeZone: v.timezone ?? event?.timeZone,
    ...(notification === undefined ? {} : notificationFields(notification)),
  });
}

try {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help") || args.includes("-h"))
    console.log(help);
  else console.log(JSON.stringify(await run(parse(args)), null, 2));
} catch (error) {
  console.error("hypercal: " + error.message);
  process.exitCode = 1;
}

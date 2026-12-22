import { EditorPicker } from "./EditorPicker";
import { eventInstant, zonedInput } from "./editor-time.mjs";
import { SmartEventTitle, type QuickChip } from "./SmartEventTitle";
import {
  describeRepeat,
  firstRepeatDay,
  parseQuickEntry,
  quickEntryTitle,
  type QuickKind,
  type RepeatEnd,
  type RepeatUnit,
} from "./quick-entry.mjs";
import { cleanTags } from "./tags.mjs";
import { NotificationPicker } from "./NotificationPicker";
import { notificationFields } from "./notifications.mjs";
import { defaultEventColors } from "./event-colors.mjs";
import { useEffect, useRef, useState } from "react";
import { addDays, differenceInCalendarDays, format } from "date-fns";
import {
  AlignLeft,
  Tags,
  CalendarDays,
  Bell,
  Check,
  Clock,
  ExternalLink,
  Globe,
  LoaderCircle,
  MapPin,
  Palette,
  Plus,
  Repeat2,
  Trash2,
  X,
} from "lucide-react";
import type { Calendar, CalendarEvent, Tag } from "./types";
import { eventDate } from "./Calendar";
export interface RepeatOptions extends RepeatEnd {
  every?: number;
  unit?: RepeatUnit;
  days?: string[];
}
export function EventEditor({
  event,
  tags,
  date,
  endDate,
  startAllDay = false,
  calendars,
  live,
  offline,
  email,
  notificationDefault,
  onSave,
  onDelete,
  onClose,
}: {
  tags: Tag[];
  event: CalendarEvent | null;
  date: Date;
  /** End of a range drawn on the calendar; one hour after `date` otherwise. */
  endDate?: Date | null;
  startAllDay?: boolean;
  calendars: Calendar[];
  live: boolean;
  offline: boolean;
  email?: string;
  notificationDefault: string;
  onSave: (
    e: CalendarEvent,
    recurrence: string,
    options?: RepeatOptions,
  ) => Promise<void>;
  onDelete: (e: CalendarEvent) => void;
  onClose: () => void;
}) {
  const [details, setDetails] = useState(!!event);
  const [title, setTitle] = useState(event?.title || "");
  const [today] = useState(() => new Date());
  const [eventTags, setEventTags] = useState<string[]>(event?.tags || []);

  const [color, setColor] = useState(event?.color || "");
  const [allDay, setAllDay] = useState(event?.allDay || startAllDay),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const defaultCalendarId = () =>
    calendars.find((c) => c.primary && !c.readOnly)?.id ||
    calendars.find((c) => !c.readOnly)?.id ||
    "";
  const [calendarId, setCalendarId] = useState(
    event?.calendarId || defaultCalendarId(),
  );
  const initialReminder = !event
    ? notificationDefault
    : event.reminderMinutes === null
      ? "none"
      : event.reminderMinutes === undefined
        ? "calendar"
        : String(event.reminderMinutes);
  const [reminder, setReminder] = useState(initialReminder),
    [reminderChanged, setReminderChanged] = useState(!event);
  const [repeat, setRepeat] = useState("none"),
    [every, setEvery] = useState("2"),
    [unit, setUnit] = useState<RepeatUnit>("week"),
    [repeatDays, setRepeatDays] = useState<string[]>([]),
    [repeatEnd, setRepeatEnd] = useState<RepeatEnd>({});
  const form = useRef<HTMLFormElement>(null);
  const readOnly = !!event?.readOnly;
  const disabled = readOnly || offline || busy;
  const start = event ? eventDate(event.start) : date,
    end = event ? eventDate(event.end) : endDate || new Date(+date + 3600000);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [timezone, setTimezone] = useState(event?.timeZone || localZone);
  const startWall = zonedInput(start, timezone);
  const endWall = zonedInput(end, timezone);
  const [startTime, setStartTime] = useState(
    // Turning all-day off should offer working hours, not midnight to midnight.
    event?.allDay || startAllDay ? "09:00" : startWall.slice(11),
  );
  const [endTime, setEndTime] = useState(
    event?.allDay || startAllDay ? "10:00" : endWall.slice(11),
  );
  const [startInput, setStartInput] = useState(
      event?.allDay ? event.start : startWall.slice(0, 10),
    ),
    [endInput, setEndInput] = useState(
      event?.allDay
        ? format(addDays(end, -1), "yyyy-MM-dd")
        : startAllDay
          ? format(addDays(end, -1), "yyyy-MM-dd")
          : endWall.slice(0, 10),
    );
  // Everything the title says ("every mon 9-11 remind 10 min #school")
  // overrides the fields below until the user edits a field directly.
  const [literal, setLiteral] = useState<Partial<Record<QuickKind, boolean>>>(
    {},
  );
  const entry = event
    ? null
    : parseQuickEntry(title, { now: today, start: startInput, literal });
  const quickTime = entry?.time || null;
  const quickDate = entry?.date || null;
  const quickRepeat = entry?.repeat || null;
  const quickDuration = entry?.duration || null;
  const quickReminder = entry?.reminder || null;
  const effectiveRepeat = !quickRepeat
    ? repeat
    : quickRepeat.every > 1
      ? "custom"
      : { day: "daily", week: "weekly", month: "monthly", year: "yearly" }[
          quickRepeat.unit
        ];
  const effectiveEvery = quickRepeat ? String(quickRepeat.every) : every;
  const effectiveUnit = quickRepeat?.unit || unit;
  const effectiveDays = quickRepeat ? quickRepeat.days : repeatDays;
  const effectiveRepeatEnd: RepeatEnd = quickRepeat
    ? { until: entry?.repeatEnd?.until, count: entry?.repeatEnd?.count }
    : repeatEnd;
  const effectiveReminder = quickReminder
    ? quickReminder.minutes === null
      ? "none"
      : String(quickReminder.minutes)
    : reminder;
  const effectiveTags = cleanTags([
    ...eventTags,
    ...(entry?.tags || []).map(
      ({ name }) =>
        tags.find((t) => t.name.toLowerCase() === name.toLowerCase())?.name ||
        name,
    ),
  ]);
  const effectiveStart = firstRepeatDay(
    quickDate?.date || startInput,
    quickRepeat?.days,
  );
  const datedEnd = quickDate?.endDate
    ? quickDate.endDate
    : quickDuration?.days
    ? format(
        addDays(
          new Date(effectiveStart + "T12:00:00"),
          quickDuration.days - 1,
        ),
        "yyyy-MM-dd",
      )
    : effectiveStart !== startInput
    ? format(
        addDays(
          new Date(effectiveStart + "T12:00:00"),
          Math.max(
            0,
            differenceInCalendarDays(
              new Date(endInput + "T12:00:00"),
              new Date(startInput + "T12:00:00"),
            ),
          ),
        ),
        "yyyy-MM-dd",
      )
    : endInput;
  // A time in the title ("9 o'clock", "9.00 until 1100", "whole day")
  // overrides the schedule fields; a start alone keeps the current duration.
  const minutesOf = (time: string) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const timeText = (minutes: number) =>
    `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const duration = Math.max(
    15,
    differenceInCalendarDays(
      new Date(endInput + "T12:00:00"),
      new Date(startInput + "T12:00:00"),
    ) *
      1440 +
      minutesOf(endTime) -
      minutesOf(startTime) || 60,
  );
  const timed = (!!quickTime && !quickTime.allDay) || !!quickDuration?.minutes;
  const effectiveAllDay = timed
    ? false
    : !!quickTime?.allDay ||
      !!quickDuration?.days ||
      !!quickDate?.endDate ||
      allDay;
  const effectiveStartTime = quickTime?.start || startTime;
  const quickEndMinutes = !timed
    ? null
    : quickTime?.end
      ? minutesOf(quickTime.end) +
        (quickTime.endNextDay ||
        (!quickTime.start && minutesOf(quickTime.end) <= minutesOf(startTime))
          ? 1440
          : 0)
      : minutesOf(effectiveStartTime) + (quickDuration?.minutes || duration);
  const effectiveEndTime =
    quickEndMinutes === null ? endTime : timeText(quickEndMinutes);
  const effectiveEnd =
    quickEndMinutes === null
      ? datedEnd
      : format(
          addDays(
            new Date((quickDate?.endDate || effectiveStart) + "T12:00:00"),
            Math.floor(
              quickEndMinutes / 1440,
            ),
          ),
          "yyyy-MM-dd",
        );
  const commitQuickDate = () => {
    if (!entry || quickEntryTitle(title, entry) === title.trim()) {
      if (!quickRepeat) return;
    }
    // A kept adverb ("Weekly review") would be read again and override edits.
    if (quickRepeat?.keep) setLiteral((l) => ({ ...l, repeat: true }));
    if (entry) setTitle(quickEntryTitle(title, entry));
    setEventTags(effectiveTags);
    if (quickReminder) {
      setReminder(effectiveReminder);
      setReminderChanged(true);
    }
    setRepeat(effectiveRepeat);
    setEvery(effectiveEvery);
    setUnit(effectiveUnit);
    setRepeatDays(effectiveDays);
    setRepeatEnd(effectiveRepeatEnd);
    setStartInput(effectiveStart);
    setEndInput(effectiveEnd);
    setAllDay(effectiveAllDay);
    setStartTime(effectiveStartTime);
    setEndTime(effectiveEndTime);
  };
  const repeatText =
    effectiveRepeat === "none"
      ? ""
      : describeRepeat({
          every: effectiveRepeat === "custom" ? Number(effectiveEvery) || 1 : 1,
          unit:
            effectiveRepeat === "custom"
              ? effectiveUnit
              : ({ daily: "day", weekly: "week", monthly: "month", yearly: "year" }[
                  effectiveRepeat
                ] as RepeatUnit),
          days: effectiveDays,
          ...effectiveRepeatEnd,
        });
  const dayText = (day: string) =>
    format(new Date(day + "T12:00:00"), "EEE, d MMM");
  // One chip per thing the title set; tapping it keeps the words as text.
  const chips: QuickChip[] = [];
  if (quickDate) chips.push({ kind: "date", label: quickDate.endDate ? `${dayText(effectiveStart)} – ${dayText(effectiveEnd)}` : format(new Date(effectiveStart + "T12:00:00"), "EEE, d MMM yyyy"), phrase: quickDate.phrase });
  if (quickTime)
    chips.push({
      kind: "time",
      label: quickTime.allDay
        ? "All day"
        : `${effectiveStartTime} – ${effectiveEndTime}`,
      phrase: quickTime.phrase,
    });
  if (quickDuration)
    chips.push({
      kind: "duration",
      label: quickDuration.days
        ? `${dayText(effectiveStart)} – ${dayText(effectiveEnd)}`
        : quickTime
          ? quickDuration.phrase.replace(/^for\s+/i, "")
          : `${effectiveStartTime} – ${effectiveEndTime}`,
      phrase: quickDuration.phrase,
    });
  if (quickRepeat)
    chips.push({ kind: "repeat", label: repeatText, phrase: quickRepeat.phrase });
  if (quickReminder)
    chips.push({
      kind: "reminder",
      label:
        quickReminder.minutes === null
          ? "No reminder"
          : quickReminder.phrase.replace(/^\S+(\s+me)?\s+/i, "").replace(/\s+(before|earlier|ahead)$/i, "") + " before",
      phrase: quickReminder.phrase,
    });
  if (entry?.tags.length)
    chips.push({
      kind: "tags",
      label: entry.tags.map((t) => t.phrase).join(" "),
      phrase: entry.tags.map((t) => t.phrase).join(" "),
    });
  const calendar = calendars.find((c) => c.id === calendarId);
  const writable = calendars.filter((c) => !c.readOnly);
  // Calendars can finish loading (or permissions change) after the editor
  // opens; never keep a missing/read-only selection for a new event.
  useEffect(() => {
    if (event || writable.some((c) => c.id === calendarId)) return;
    setCalendarId(defaultCalendarId());
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (!disabled) form.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [disabled]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (disabled) return;
    setError("");
    const cleanTitle = event
      ? title.trim()
      : quickEntryTitle(title, entry!);
    if (!cleanTitle) {
      setError("Add a name for the event, not only its schedule.");
      return;
    }
    if (!writable.some((c) => c.id === calendarId) && !event) {
      setError("Choose a calendar you can write to.");
      return;
    }
    if (color && !/^#[a-f0-9]{6}$/i.test(color)) {
      setDetails(true);
      setError("Enter a six-digit hex color.");
      return;
    }
    const everyNumber = Number(effectiveEvery);
    if (
      effectiveRepeat === "custom" &&
      !(/^\d+$/.test(effectiveEvery.trim()) && everyNumber >= 1 && everyNumber <= 999)
    ) {
      setError("Repeat interval must be a whole number from 1 to 999.");
      return;
    }
    if (effectiveTags.length > 12) {
      setError("Choose up to 12 tags.");
      return;
    }
    if (
      effectiveRepeat !== "none" &&
      effectiveRepeatEnd.until &&
      effectiveRepeatEnd.until < effectiveStart
    ) {
      setError("The repeat must end after the event starts.");
      return;
    }
    const f = new FormData(e.currentTarget);
    try {
      const s = effectiveAllDay
        ? effectiveStart
        : eventInstant(
            effectiveStart,
            effectiveStartTime,
            timezone,
            event?.allDay ? undefined : event?.start,
          );
      const t = effectiveAllDay
        ? format(addDays(new Date(effectiveEnd + "T12:00:00"), 1), "yyyy-MM-dd")
        : eventInstant(
            effectiveEnd,
            effectiveEndTime,
            timezone,
            event?.allDay ? undefined : event?.end,
          );
      if (new Date(t) <= new Date(s)) {
        setError("End must be after start.");
        return;
      }
      setBusy(true);
      await onSave(
        {
          id: event?.id || "",
          calendarId,
          title: cleanTitle,
          tags: effectiveTags,
          description: String(f.get("description")),
          location: String(f.get("location")),
          start: s,
          end: t,
          allDay: effectiveAllDay,
          color: color || null,
          readOnly: false,
          source: live ? "google" : "demo",
          etag: event?.etag,
          timeZone: timezone,
          ...(reminderChanged ? notificationFields(effectiveReminder) : {}),
        },
        effectiveRepeat,
        {
          ...(effectiveRepeat === "custom"
            ? { every: everyNumber, unit: effectiveUnit }
            : {}),
          days: effectiveDays,
          ...effectiveRepeatEnd,
        },
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      id="event-editor-form"
      ref={form}
      onSubmit={submit}
      className="editor-form event-editor"
    >
      <div className="event-editor-topbar">
        <button
          type="button"
          className="icon-button"
          aria-label="Close event editor"
          onClick={onClose}
        >
          <X size={24} />
        </button>
        {!readOnly && (
          <button
            type="submit"
            className="primary-button"
            disabled={disabled || !writable.length}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        )}
      </div>
      {offline && (
        <div className="inline-note event-status">
          Saved event. Connect and sync before editing.
        </div>
      )}
      {readOnly && (
        <div className="inline-note event-status">
          Read-only calendar. Edit this event with its provider.
        </div>
      )}
      {event?.recurring && (
        <div className="inline-note event-status">
          Choose which occurrences to update when you save.
        </div>
      )}
      <fieldset disabled={disabled}>
        <SmartEventTitle
          value={title}
          onChange={(value) => {
            setTitle(value);
            // A phrase kept as text is reconsidered once it changes.
            const all = { now: today, start: startInput };
            const before = parseQuickEntry(title, all),
              after = parseQuickEntry(value, all);
            const said = (e: typeof before, kind: QuickKind) =>
              kind === "tags"
                ? e.tags.map((t) => t.phrase).join()
                : e[kind]?.phrase;
            setLiteral((old) =>
              Object.fromEntries(
                Object.entries(old).filter(
                  ([kind]) =>
                    said(before, kind as QuickKind) ===
                    said(after, kind as QuickKind),
                ),
              ),
            );
          }}
          calendars={calendars}
          calendarId={calendarId}
          onCalendar={setCalendarId}
          chips={chips}
          savedTitle={entry ? quickEntryTitle(title, entry) : ""}
          onLiteral={(kind) => setLiteral((l) => ({ ...l, [kind]: true }))}
          smart={!event}
          defaultDate={effectiveStart}
          defaultTime={
            effectiveAllDay
              ? "All day"
              : `${effectiveStartTime} – ${effectiveEndTime}`
          }
          onDetails={() => setDetails(true)}
        />
        <div className="quick-event-details" hidden={!details}>
          {event && (
            <div className="event-editor-section editor-calendar-info">
              <CalendarDays size={17} />
              <span className="property-label">Calendar</span>
              {readOnly || event.recurring ? (
                <span>{calendar?.name || calendarId}</span>
              ) : (
                <EditorPicker
                  label="Change calendar"
                  value={calendarId}
                  onChange={setCalendarId}
                  options={writable.map((c) => ({
                    value: c.id,
                    label: c.name,
                    color: c.color,
                  }))}
                />
              )}
              {live && email && <small title={email}>{email}</small>}
            </div>
          )}
          <div className="event-editor-section editor-schedule">
            <div className="schedule-heading">
              <h3>
                <Clock size={16} />
                Schedule
              </h3>
              <label className="event-all-day">
                <span>All-day</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={effectiveAllDay}
                  onChange={(e) => {
                    commitQuickDate();
                    setAllDay(e.target.checked);
                  }}
                />
              </label>
            </div>
            <div className="event-datetime-row">
              <label className="field">
                <span className="editor-date-label">Starts</span>
                <input
                  aria-label="Start date"
                  required
                  type="date"
                  value={effectiveStart}
                  onChange={(e) => {
                    commitQuickDate();
                    setStartInput(e.target.value);
                    if (e.target.value > effectiveEnd)
                      setEndInput(e.target.value);
                  }}
                />
              </label>
              {!effectiveAllDay && (
                <label className="field">
                  <span className="sr-only">Start time</span>
                  <input
                    aria-label="Start time"
                    required
                    name="startTime"
                    type="time"
                    value={effectiveStartTime}
                    onChange={(e) => {
                      commitQuickDate();
                      setStartTime(e.target.value);
                    }}
                  />
                </label>
              )}
            </div>
            <div className="event-datetime-row">
              <label className="field">
                <span className="editor-date-label">
                  {effectiveAllDay ? "Last day" : "Ends"}
                </span>
                <input
                  aria-label={effectiveAllDay ? "Last day" : "End date"}
                  required
                  type="date"
                  value={effectiveEnd}
                  onChange={(e) => {
                    commitQuickDate();
                    setEndInput(e.target.value);
                  }}
                />
              </label>
              {!effectiveAllDay && (
                <label className="field">
                  <span className="sr-only">End time</span>
                  <input
                    aria-label="End time"
                    required
                    name="endTime"
                    type="time"
                    value={effectiveEndTime}
                    onChange={(e) => {
                      commitQuickDate();
                      setEndTime(e.target.value);
                    }}
                  />
                </label>
              )}
            </div>
            {!effectiveAllDay && (
              <div className="event-detail-row">
                <Globe size={16} />
                <span className="property-label">Time zone</span>
                <EditorPicker
                  label="Time zone"
                  value={timezone}
                  onChange={setTimezone}
                  searchable
                  options={Array.from(
                    new Set([
                      timezone,
                      localZone,
                      "UTC",
                      ...Intl.supportedValuesOf("timeZone"),
                    ]),
                  ).map((zone) => ({
                    value: zone,
                    label: zone.replaceAll("_", " "),
                  }))}
                />
              </div>
            )}
            {!event && (
              <div className="event-detail-row event-repeat-row">
                <Repeat2 size={20} />
                <span className="property-label">Repeat</span>
                <EditorPicker
                  label="Repeats"
                  value={effectiveRepeat}
                  onChange={(value) => {
                    commitQuickDate();
                    setRepeat(value);
                    setRepeatDays([]);
                    if (value === "none") setRepeatEnd({});
                  }}
                  options={[
                    ["none", "Does not repeat"],
                    ["daily", "Every day"],
                    ["weekly", "Every week"],
                    ["monthly", "Every month"],
                    ["yearly", "Every year"],
                    ["custom", "Custom…"],
                  ].map(([value, label]) => ({
                    value,
                    label,
                    disabled: value !== "none" && !live,
                  }))}
                />

                {effectiveRepeat === "custom" && (
                  <span className="event-repeat-custom">
                    Every
                    <input
                      aria-label="Repeat every"
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      inputMode="numeric"
                      required
                      value={effectiveEvery}
                      onChange={(e) => {
                        commitQuickDate();
                        setEvery(e.target.value);
                      }}
                    />
                    <EditorPicker
                      label="Repeat unit"
                      value={effectiveUnit}
                      onChange={(value) => {
                        commitQuickDate();
                        setUnit(value as RepeatUnit);
                        if (value !== "week") setRepeatDays([]);
                      }}
                      options={["day", "week", "month", "year"].map((value) => ({
                        value,
                        label: effectiveEvery.trim() === "1" ? value : value + "s",
                      }))}
                    />
                  </span>
                )}
              </div>
            )}
            {!event && (effectiveDays.length > 0 || effectiveRepeatEnd.until || effectiveRepeatEnd.count) && (
              <p className="repeat-summary">{repeatText}</p>
            )}
          </div>
          <div className="event-editor-section">
            <label className="event-detail-row">
              <MapPin size={20} />
              <span className="property-label">Location</span>
              <input
                name="location"
                aria-label="Location"
                placeholder="Place or meeting link"
                defaultValue={event?.location}
                maxLength={1024}
              />
            </label>
          </div>
          <div className="event-editor-section event-tag-section">
            <Tags size={17} />
            <span className="property-label">Tags</span>
            <EditorPicker
              label="Tags"
              value={effectiveTags}
              searchable
              multi
              options={[
                ...tags,
                ...effectiveTags
                  .filter((name) => !tags.some((t) => t.name === name))
                  .map((name) => ({ name, color: "#4b99d2" })),
              ].map((t) => ({
                value: t.name,
                label: t.name,
                color: t.color,
                disabled: tags.some(
                  (tag) =>
                    tag.name === t.name && tag.rule?.mode === "automatic",
                ),
              }))}
              onChange={(name) => {
                commitQuickDate();
                if (!effectiveTags.includes(name) && effectiveTags.length >= 12) {
                  setError("Choose up to 12 tags.");
                  return;
                }
                setEventTags(
                  effectiveTags.includes(name)
                    ? effectiveTags.filter((t) => t !== name)
                    : [...effectiveTags, name],
                );
              }}
            />
          </div>
          <div className="event-editor-section event-detail-row">
            <Palette size={17} />
            <span className="property-label">Color</span>
            <EditorPicker
              label="Event color"
              value={color}
              onChange={setColor}
              options={[
                { value: "", label: "Calendar color", color: calendar?.color },
                ...defaultEventColors.map((c) => ({
                  value: c.hex,
                  label: c.name,
                  color: c.hex,
                })),
                ...(color && !defaultEventColors.some((c) => c.hex === color)
                  ? [{ value: color, label: color, color }]
                  : []),
              ]}
              extra={
                <label className="custom-event-color">
                  Custom color
                  <input
                    type="color"
                    aria-label="Custom event color"
                    value={color || calendar?.color || "#039be5"}
                    onChange={(e) => setColor(e.target.value)}
                  />
                  <input
                    type="text"
                    className="color-hex"
                    aria-label="Custom color hex"
                    placeholder="#039be5"
                    value={color}
                    maxLength={7}
                    onChange={(e) => setColor(e.target.value)}
                  />
                </label>
              }
            />
          </div>
          <div className="event-editor-section">
            <div className="event-detail-row">
              <Bell size={20} />
              <span className="property-label">Reminder</span>
              <NotificationPicker
                value={effectiveReminder}
                onChange={(value) => {
                  commitQuickDate();
                  setReminder(value);
                  setReminderChanged(true);
                }}
              />
            </div>
          </div>
          <div className="event-editor-section">
            <label className="event-detail-row notes-row">
              <AlignLeft size={20} />
              <span className="property-label">Notes</span>
              <textarea
                name="description"
                aria-label="Notes"
                rows={2}
                placeholder="Add description"
                defaultValue={event?.description}
                maxLength={8000}
              />
            </label>
          </div>
        </div>
      </fieldset>
      {!event && (
        <button
          type="button"
          className="quick-more-details"
          aria-expanded={details}
          onClick={() => setDetails(!details)}
        >
          <Plus size={17} />
          {details ? "Fewer details" : "More details"}
        </button>
      )}
      {!live && (
        <small className="editor-storage-note">
          Demo · Saved on this device
        </small>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!readOnly && (
        <div className="form-actions">
          <button
            className="primary-button desktop-save"
            disabled={disabled || !writable.length}
            type="submit"
          >
            {busy ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Check size={16} />
            )}{" "}
            {busy ? "Saving…" : "Save event"}
            <kbd>Ctrl ↵</kbd>
          </button>
          {event && (
            <button
              type="button"
              className="danger-button"
              disabled={disabled}
              onClick={() => onDelete(event)}
            >
              <Trash2 size={16} />
              Delete event
            </button>
          )}
        </div>
      )}
      {event?.htmlLink && (
        <a
          className="subtle-link external-event"
          href={event.htmlLink}
          target="_blank"
          rel="noreferrer"
        >
          Open in Google Calendar <ExternalLink size={14} />
        </a>
      )}
    </form>
  );
}

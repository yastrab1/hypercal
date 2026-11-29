import { createHash } from "node:crypto";
import { RE2 } from "re2-wasm";

export function excludePattern(value) {
  if (!value) return null;
  try {
    return new RE2(value, "iu");
  } catch {
    throw Object.assign(
      new Error(
        "Invalid exclusion regex. Use a regular expression without lookarounds or backreferences.",
      ),
      { status: 400 },
    );
  }
}
export function filteredAssignments(items, config) {
  const pattern = excludePattern(config.excludeRegex);
  const excluded = new Set(
    config.excludeSubjects.map((s) => s.trim().toLocaleLowerCase()),
  );
  return items.filter(
    (item) =>
      (item.kind === "lesson"
        ? !!config.lessonCalendarId
        : item.kind === "exam"
          ? config.exams
          : config.homework) &&
      !excluded.has(item.subject.trim().toLocaleLowerCase()) &&
      !pattern?.test(
        `${item.subject}\n${item.title}\n${item.description || ""}`,
      ),
  );
}
const digest = (value) => createHash("sha256").update(value).digest("hex");
function lessonSummary(item, shortNames, original) {
  const name = lesson => (shortNames && lesson.shortSubject) || lesson.subject;
  const subject = name(item);
  if (item.cancelled) return "Canceled · " + subject;
  if (!item.substitute) return subject;
  const parts = [subject];
  if (!original) {
    if (item.teacher) parts.push("Teacher: " + item.teacher);
    if (item.room) parts.push("Učebňa: " + item.room);
    return ["Substitution", ...parts].join(" · ");
  }
  if (original.subject !== item.subject) parts[0] = name(original) + " → " + subject;
  for (const [key, label] of [["teacher","Teacher"], ["room","Učebňa"]]) {
    if ((original[key] || "") !== (item[key] || ""))
      parts.push(label + ": " + [original[key],item[key] || "Unassigned"].filter(Boolean).join(" → "));
  }
  const hours = lesson => lesson.start.slice(11,16) + "–" + lesson.end.slice(11,16);
  if (original.start !== item.start || original.end !== item.end)
    parts.push(hours(original) + " → " + hours(item));
  return (parts.length === 1 && original.subject === item.subject ? ["Substitution", ...parts] : parts).join(" · ");
}

export function assignmentEvent(instance, item, original = item.original) {
  if (item.kind === "lesson") {
    const zone = "Europe/Bratislava";
    return {
      id:
        "hc" +
        digest(`${instance.owner}:${instance.id}:${item.id}`).slice(0, 48),
      summary: lessonSummary(item, instance.shortLessonNames, original),
      location: item.room,
      description: [
        item.teacher && "Teacher: " + item.teacher,
        item.room && "Učebňa: " + item.room,
        "Source: " + item.url,
      ]
        .filter(Boolean)
        .join("\n"),
      start: { dateTime: item.start, timeZone: zone },
      end: { dateTime: item.end, timeZone: zone },
      transparency: item.cancelled ? "transparent" : "opaque",
      extendedProperties: {
        private: { hypercalPlugin: instance.id, hypercalSourceId: item.id },
      },
    };
  }
  const start = item.date;
  const endDate = new Date(start + "T12:00:00Z");
  endDate.setUTCDate(endDate.getUTCDate() + 1);
  return {
    id:
      "hc" + digest(`${instance.owner}:${instance.id}:${item.id}`).slice(0, 48),
    summary:
      `${item.kind === "exam" ? "Exam" : "Homework"} · ${item.subject ? item.subject + " · " : ""}${item.title}`.slice(
        0,
        900,
      ),
    description: [item.description, `Source: ${item.url}`]
      .filter(Boolean)
      .join("\n\n"),
    start: { date: start },
    end: { date: endDate.toISOString().slice(0, 10) },
    extendedProperties: {
      private: { hypercalPlugin: instance.id, hypercalSourceId: item.id },
    },
  };
}

function eventPatch(body, remote) {
  const { id, ...patch } = body;
  return {
    ...patch,
    extendedProperties: {
      ...remote.extendedProperties,
      private: {
        ...remote.extendedProperties?.private,
        ...body.extendedProperties.private,
      },
    },
  };
}

// Stable provider IDs make interrupted/retried inserts idempotent. Only events
// owned by this plugin instance may be updated; unrelated events are untouched.
export async function syncAssignments(
  instance,
  items,
  { request, save, check = () => {}, lessonDates = [] },
) {
  const cancellations = items.filter(item => item.kind === "lesson" && item.cancelled);
  const selected = filteredAssignments(items.filter(item => !(item.kind === "lesson" && item.cancelled)), instance);
  if (instance.lessonCalendarId) selected.push(...cancellations);
  const excluded = items.length - selected.length;
  const seen = new Set(
    items.filter((i) => i.kind === "lesson").map((i) => i.id),
  );
  const covered = new Set(lessonDates);
  for (const entry of Object.values(instance.sources)) {
    const lesson = entry.lesson;
    if (
      lesson &&
      entry.calendarId === instance.lessonCalendarId &&
      lesson.url === instance.schoolUrl + "/dashboard/eb.php?mode=ttday" &&
      covered.has(lesson.date) &&
      !seen.has(lesson.id)
    )
      selected.push({
        ...lesson,
        title: "Canceled · " + lesson.subject,
        cancelled: true,
      });
  }

  let created = 0,
    deleted = 0,
    updated = 0,
    unchanged = 0;
  for (const item of selected) {
    const destination =
      item.kind === "lesson" ? instance.lessonCalendarId : instance.calendarId;
    const calendar = `calendars/${encodeURIComponent(destination)}/events`;
    check();
    const key = `${destination}:${item.id}`;
    const existing = instance.sources[key];
    if (item.kind === "lesson" && item.cancelled) {
      if (!existing?.eventId) continue;
      const path = calendar + "/" + encodeURIComponent(existing.eventId);
      try {
        const remote = await request(instance.owner, path);
        if (remote.status !== "cancelled") {
          const owner = remote.extendedProperties?.private;
          if (owner?.hypercalPlugin !== instance.id || owner.hypercalSourceId !== item.id)
            throw new Error("Cannot remove a lesson that no longer belongs to this import.");
          check();
          await request(instance.owner, path, { method: "DELETE", etag: remote.etag });
          deleted++;
        }
      } catch (error) {
        if (![404, 410].includes(error.response?.status || error.status || error.code)) throw error;
      }
      // Google can retain deleted IDs. Reserve a repeatable ID for reinstatement.
      instance.sources[key] = {nextEventId: "hc" + digest(existing.eventId + ":restored").slice(0, 48)};
      save();
      continue;
    }
    const prior = existing?.lesson;
    const original = item.original || (item.substitute && (prior?.original ||
      (prior && !prior.cancelled && !prior.substitute && !prior.title.startsWith("Substitution · ") ? prior : undefined)));
    const body = assignmentEvent(instance, item, original);
    body.id = existing?.eventId || existing?.nextEventId || body.id;
    const fingerprint = digest(JSON.stringify(body));
    if (existing?.fingerprint === fingerprint) {
      unchanged++;
      continue;
    }
    if (!existing?.eventId) {
      try {
        await request(instance.owner, calendar, { method: "POST", body });
        created++;
      } catch (error) {
        if ((error.response?.status || error.status || error.code) !== 409)
          throw error;
        const remote = await request(instance.owner, `${calendar}/${body.id}`);
        if (remote.extendedProperties?.private?.hypercalPlugin !== instance.id)
          throw new Error(
            "An existing event has a conflicting source ID. No event was overwritten.",
          );
        await request(instance.owner, `${calendar}/${body.id}`, {
          method: "PATCH",
          body: eventPatch(body, remote),
          etag: remote.etag,
        });
        updated++;
      }
    } else {
      const remote = await request(
        instance.owner,
        `${calendar}/${existing.eventId}`,
      );
      if (remote.extendedProperties?.private?.hypercalPlugin !== instance.id)
        throw new Error(
          "An imported event no longer belongs to this plugin. No event was overwritten.",
        );
      await request(instance.owner, `${calendar}/${existing.eventId}`, {
        method: "PATCH",
        body: eventPatch(body, remote),
        etag: remote.etag,
      });
      updated++;
    }
    instance.sources[key] = {
      eventId: body.id,
      fingerprint,
      ...(item.kind === "lesson"
        ? { calendarId: destination, lesson: original ? {...item, original} : item }
        : {}),
    };
    save();
  }
  return {
    created,
    updated,
    unchanged,
    excluded,
    message: `${created} added, ${updated} updated, ${deleted} removed, ${unchanged} unchanged.`,
    deleted,
    changed: created + updated + deleted > 0,
  };
}

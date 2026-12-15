import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  chmodSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
export const dataDir = resolve(process.env.DATA_DIR || ".data");
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const file = join(dataDir, "accounts.json");
let db;
try {
  db = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
  db = { accounts: {} };
}
function save() {
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  renameSync(tmp, file);
  chmodSync(file, 0o600);
}
export function getAccount(id) {
  return db.accounts[id];
}
export function upsertAccount(id, patch) {
  db.accounts[id] = {
    views: [],
    subscriptions: [],
    ...db.accounts[id],
    ...patch,
  };
  save();
  return db.accounts[id];
}
export function addItem(id, kind, item) {
  const account = getAccount(id);
  const result = { ...item, id: randomUUID() };
  account[kind].push(result);
  save();
  return result;
}
export function updateItem(id, kind, itemId, patch) {
  const account = getAccount(id);
  const i = account[kind].findIndex((x) => x.id === itemId);
  if (i < 0) return null;
  account[kind][i] = { ...account[kind][i], ...patch, id: itemId };
  save();
  return account[kind][i];
}
export function removeItem(id, kind, itemId) {
  const a = getAccount(id);
  a[kind] = a[kind].filter((x) => x.id !== itemId);
  save();
}

export function saveViewDefinition(id, item, itemId) {
  const account = getAccount(id);
  if (itemId && !account.views.some((v) => v.id === itemId)) return null;
  if (item.isDefault)
    account.views = account.views.map((v) =>
      v.layout === item.layout ? { ...v, isDefault: false } : v,
    );
  return itemId
    ? updateItem(id, "views", itemId, item)
    : addItem(id, "views", item);
}
// Replace the saved order of an account's views. `ids` must name every view
// exactly once, so a stale client cannot drop or duplicate views.
export function reorderViews(id, ids) {
  const account = getAccount(id);
  const byId = new Map(account.views.map((v) => [v.id, v]));
  if (
    ids.length !== account.views.length ||
    new Set(ids).size !== ids.length ||
    ids.some((viewId) => !byId.has(viewId))
  )
    return null;
  account.views = ids.map((viewId) => byId.get(viewId));
  save();
  return account.views;
}
// Imported/subscribed calendars keep their color on the subscription. Google
// calendars get a HyperCal-only override; null restores Google's color.
export function setCalendarColor(id, calendarId, color) {
  const account = getAccount(id);
  const subscription = account.subscriptions.find((s) => s.id === calendarId);
  if (subscription) {
    if (!color) return false;
    subscription.color = color;
  } else {
    const colors = { ...account.calendarColors };
    if (color) colors[calendarId] = color;
    else delete colors[calendarId];
    account.calendarColors = colors;
  }
  save();
  return true;
}
export function setLayoutDefault(id, layout, viewId) {
  const account = getAccount(id);
  if (
    viewId &&
    !account.views.some((v) => v.id === viewId && v.layout === layout)
  )
    return null;
  account.views = account.views.map((v) =>
    v.layout === layout ? { ...v, isDefault: v.id === viewId } : v,
  );
  save();
  return account.views;
}
export function listAccountIds() {
  return Object.keys(db.accounts);
}

// Only newly discovered calendars are included. An initial inventory must not
// undo the user's existing deliberate exclusions.
export function includeNewCalendars(id, ids) {
  const account = getAccount(id);
  const known = [...new Set([...(account.knownCalendarIds || []), ...ids])];
  const views = account.views.map((view) => ({
    ...view,
    calendarIds: [...new Set([...view.calendarIds, ...ids])],
  }));
  return upsertAccount(id, {
    views,
    ...(account.knownCalendarIds ? { knownCalendarIds: known } : {}),
  });
}
export function discoverCalendars(id, ids) {
  const account = getAccount(id);
  const known = account.knownCalendarIds;
  if (known) {
    const added = ids.filter((calendarId) => !known.includes(calendarId));
    if (added.length) includeNewCalendars(id, added);
  }
  const current = [...new Set(ids)];
  if (
    JSON.stringify(current) !== JSON.stringify(getAccount(id).knownCalendarIds)
  )
    upsertAccount(id, { knownCalendarIds: current });
}

import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { OAuth2Client } from "google-auth-library";

const exec = promisify(execFile);
const cli = "cli/hypercal.mjs";

test("help and argument errors need no server or session", async () => {
  const { stdout } = await exec(process.execPath, [cli, "--help"]);
  assert.match(stdout, /events create/);
  for (const [args, message] of [
    [["events", "delete", "123"], /--yes/],
    [["events", "update", "123"], /at least one/],
    [["events", "list", "--typo"], /Unknown option/],
    [["views", "add", "--name", "Work"], /--layout/],
    [["calendars", "color", "work", "pink"], /#rrggbb/],
    [["views", "order"], /Invalid arguments/],
  ]) {
    await assert.rejects(exec(process.execPath, [cli, ...args]), {
      code: 1,
      stdout: "",
      stderr: message,
    });
  }
});

test("CLI signs in, manages Google events and HyperCal settings over prefixed HTTP, then logs out", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "hypercal-cli-"));
  Object.assign(process.env, {
    PORT: "0",
    HOST: "127.0.0.1",
    BASE_PATH: "/hypercal",
    APP_URL: "http://example.test/hypercal",
    DATA_DIR: dir,
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_CREDENTIALS_FILE: "",
    COOKIE_SECURE: "false",
  });

  // Replace only Google. Exercise the real session rotation and CSRF middleware.
  const google = OAuth2Client.prototype;
  t.mock.method(google, "getToken", async () => ({
    tokens: { id_token: "test-id-token", access_token: "test-access-token" },
  }));
  t.mock.method(google, "verifyIdToken", async () => ({
    getPayload: () => ({ sub: "alice", email: "alice@example.test" }),
  }));
  const calendarId = "alice+work@example.test";
  const eventsPath =
    "/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events";
  let event,
    calendarPatch,
    conflict = false;
  t.mock.method(google, "request", async ({ url, method, data, headers }) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/calendar/v3/users/me/calendarList")
      return {
        data: {
          items: [
            {
              id: calendarId,
              summary: "Work",
              primary: true,
              accessRole: "owner",
            },
            { id: "days", summary: "Holidays", accessRole: "reader" },
          ],
        },
      };
    if (pathname.startsWith("/calendar/v3/users/me/calendarList/")) {
      assert.equal(method, "PATCH");
      assert.equal(decodeURIComponent(pathname.split("/").at(-1)), calendarId);
      assert.equal(searchParams.get("colorRgbFormat"), "true");
      calendarPatch = data;
      return { data };
    }
    if (pathname === eventsPath && method === "POST") {
      event = { ...data, id: "abc123", etag: '"v1"' };
    } else if (pathname === eventsPath && method === "GET") {
      assert.equal(searchParams.get("timeMin"), "2027-01-01T00:00:00Z");
      return { data: { items: [structuredClone(event)] } };
    } else {
      assert.equal(pathname, eventsPath + "/abc123");
      if (method !== "GET") assert.equal(headers["If-Match"], event.etag);
      if (method === "PATCH") {
        if (conflict)
          throw Object.assign(new Error("Conflict"), { status: 412 });
        Object.assign(event, data, { etag: '"v2"' });
      } else if (method === "DELETE") {
        event = null;
      } else assert.equal(method, "GET");
    }
    return { data: structuredClone(event) };
  });
  const { server } = await import("../server/index.mjs");
  if (!server.listening) await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  const base = origin + "/hypercal";
  const env = {
    ...process.env,
    HYPERCAL_URL: base + "/",
    XDG_CONFIG_HOME: dir,
  };
  function invoke(...args) {
    return exec(process.execPath, [cli, ...args], { env, timeout: 10000 });
  }
  async function run(...args) {
    return JSON.parse((await invoke(...args)).stdout);
  }

  const login = invoke("login");
  const [instructions] = await once(login.child.stderr, "data");
  const link = new URL(instructions.toString().trim().split("\n").at(-1));
  assert.equal(link.pathname, "/hypercal/auth/google");
  const browser = await fetch(origin + link.pathname + link.search, {
    redirect: "manual",
  });
  const state = new URL(browser.headers.get("location")).searchParams.get(
    "state",
  );
  const callback = await fetch(
    base + "/auth/google/callback?code=test&state=" + state,
    {
      headers: { Cookie: browser.headers.get("set-cookie").split(";")[0] },
    },
  );
  assert.equal(callback.status, 200);
  assert.deepEqual(JSON.parse((await login).stdout), {
    user: { id: "alice", email: "alice@example.test" },
  });
  const config = join(dir, "hypercal");
  const [file] = await readdir(config);
  assert.equal((await stat(join(config, file))).mode & 0o777, 0o600);
  await assert.rejects(
    exec(process.execPath, [cli, "calendars"], {
      env: { ...env, HYPERCAL_URL: origin + "/other" },
    }),
    /Run hypercal login/,
  );

  assert.equal((await run("calendars"))[0].id, calendarId);
  await run("settings", "set", "--notification", "25");
  assert.deepEqual(await run("settings", "get"), { notificationDefault: "25" });
  await assert.rejects(
    run("settings", "set", "--notification", "40321"),
    /HTTP 400/,
  );
  const view = await run(
    "views",
    "add",
    "--name",
    "Team",
    "--layout",
    "week",
    "--calendar",
    calendarId,
    "--calendar",
    "days",
    "--include",
    "Sync",
    "--default",
  );
  assert.deepEqual(view.calendarIds, [calendarId, "days"]);
  assert.equal(view.isDefault, true);
  await run("views", "default", "week", "builtin");
  assert.equal((await run("views", "list"))[0].isDefault, false);
  const order = await run("views", "order", "month", view.id, "day");
  assert.deepEqual(order, {
    order: ["layout:month", "view:" + view.id, "layout:day"],
  });
  const { getAccount } = await import("../server/store.mjs");
  assert.deepEqual(getAccount("alice").preferences.sidebarOrder, order.order);
  await assert.rejects(run("views", "order", "day", "day"), /HTTP 400/);

  // Without Google's calendar list write scope, colors stay in HyperCal.
  assert.deepEqual(await run("calendars", "color", calendarId, "#FFB7CE"), {
    id: calendarId,
    color: "#ffb7ce",
    synced: false,
  });
  assert.equal((await run("calendars"))[0].color, "#ffb7ce");
  assert.equal(calendarPatch, undefined);
  assert.equal(
    (await run("calendars", "color", calendarId, "reset")).color,
    "#5750d9",
  );
  await assert.rejects(
    run("calendars", "color", "missing", "#000000"),
    /HTTP 404/,
  );
  getAccount("alice").tokens.scope =
    "openid https://www.googleapis.com/auth/calendar.calendarlist";
  assert.equal(
    (await run("calendars", "color", calendarId, "#123456")).synced,
    true,
  );
  assert.deepEqual(calendarPatch, {
    backgroundColor: "#123456",
    foregroundColor: "#ffffff",
  });

  const created = await run(
    "events",
    "create",
    "--title",
    "Sync",
    "--location",
    "HQ",
    "--start",
    "2027-01-02",
    "--end",
    "2027-01-03",
  );
  assert.deepEqual(created.start, { date: "2027-01-02" });
  assert.equal(event.reminders.overrides[0].minutes, 25);
  const list = await run("events", "list", "--from", "2027-01-01");
  assert.equal(list.events[0].id, created.id);
  event.location = "Changed in Google";
  event.etag = '"external"';
  event.reminders.overrides.push({ method: "email", minutes: 60 });
  const current = await run("events", "get", created.id);
  assert.equal(current.location, "Changed in Google");
  assert.equal(current.calendarId, calendarId);
  await run("events", "update", created.id, "--title", "Moved");
  assert.equal(event.summary, "Moved");
  assert.equal(event.location, "Changed in Google");
  assert.equal(event.reminders.overrides.length, 2);
  await run(
    "events",
    "update",
    created.id,
    "--start",
    "2027-01-02T10:00:00Z",
    "--end",
    "2027-01-02T11:00:00Z",
    "--timezone",
    "UTC",
  );
  assert.deepEqual(event.start, {
    dateTime: "2027-01-02T10:00:00Z",
    timeZone: "UTC",
    date: null, // the all-day value is cleared, not left beside the new time
  });
  conflict = true;
  await assert.rejects(
    run("events", "update", created.id, "--title", "Stale"),
    /HTTP 412/,
  );
  assert.equal(event.summary, "Moved");
  await assert.rejects(
    run("events", "delete", created.id, "--yes", "--calendar", "days"),
    /writable/,
  );
  event.recurrence = ["RRULE:FREQ=DAILY"];
  await assert.rejects(run("events", "delete", created.id, "--yes"), /series/);
  delete event.recurrence;
  await run("events", "delete", created.id, "--yes");
  assert.equal(event, null);
  await run("logout");
  assert.deepEqual(await readdir(config), []);
  await assert.rejects(run("settings", "get"), /Run hypercal login/);
});

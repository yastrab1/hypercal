import { tagRuleSchema, automaticEventTags } from "./tag-rules.mjs";
import { createAutomaticTags } from "./automatic-tags.mjs";
import {
  createPluginService,
  registerPluginHooks,
  registerPlugins,
} from "./plugins.mjs";
import { eventBody, scopedEventBody } from "./event-body.mjs";
import { applyTagAliases } from "./tag-aliases.mjs";
import { changeRecurring } from "./recurrence.mjs";
import { registerTagCrud } from "./tag-crud.mjs";
import { TagCache } from "./tag-cache.mjs";
import { tagKey, readEventTags } from "./tags.mjs";
import { registerSharedViews } from "./shared-views.mjs";
import { validNotification } from "../src/notifications.mjs";
import {
  normalizeBasePath,
  publicAppUrl,
  injectBase,
  updateMetadata,
  basePathMiddleware,
} from "./base-path.mjs";
import "dotenv/config";
import express from "express";
import session from "express-session";
import FileStoreFactory from "session-file-store";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import {
  dataDir,
  getAccount,
  upsertAccount,
  addItem,
  updateItem,
  removeItem,
  saveViewDefinition,
  setLayoutDefault,
  setCalendarColor,
  includeNewCalendars,
  discoverCalendars,
} from "./store.mjs";
import { fetchCalendar, parseFeed } from "./feeds.mjs";
import { sidebarKeyPattern } from "../src/sidebar-order.mjs";
import { copiedEventBody } from "./copy-event.mjs";
import {
  configured,
  oauth,
  scopes,
  googleRequest,
  allPages,
  normalizeEvent,
  invalidateGoogleCache,
} from "./google.mjs";
const tagCache = new TagCache(resolve(dataDir, "tagged-events"));
const tagRefreshes = new Map();
const automaticTags = createAutomaticTags(tagCache);
const nativeAttempts = new Map();
setInterval(() => {
  for (const [id, a] of nativeAttempts)
    if (Date.now() > a.expires) nativeAttempts.delete(id);
}, 60000).unref();
const app = express();
const FileStore = FileStoreFactory(session);
// Optional path prefix such as "/hypercal"; empty serves the app at "/".
const base = normalizeBasePath(process.env.BASE_PATH);
// Public app URL including the prefix (APP_URL may or may not already end with it).
const appUrl = publicAppUrl(
  process.env.APP_URL || "http://localhost:5173",
  base,
);
const allowedOrigins = new Set([
  new URL(appUrl).origin,
  ...(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => new URL(x).origin),
]);
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "data:"],
        "connect-src": ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity:
      process.env.COOKIE_SECURE === "true" ? undefined : false,
  }),
);
// Below this point routes are written without the prefix.
if (base) app.use(basePathMiddleware(base));
app.use("/api/imports", express.json({ limit: "5mb" }));
app.use(express.json({ limit: "256kb" }));
const plugins = createPluginService();
registerPluginHooks(app, plugins);
// Health probes do not allocate sessions or write files.
app.get("/api/health", (req, res) => res.json({ ok: true }));
const secretPath = resolve(dataDir, "session-secret");
let secret = process.env.SESSION_SECRET;
if (!secret) {
  if (existsSync(secretPath)) secret = readFileSync(secretPath, "utf8");
  else {
    secret = randomBytes(48).toString("hex");
    writeFileSync(secretPath, secret, { mode: 0o600 });
  }
}
app.use(
  session({
    secret,
    store: new FileStore({
      path: resolve(dataDir, "sessions"),
      logFn: () => {},
    }),
    resave: false,
    saveUninitialized: false,
    name: "hypercal.sid",
    cookie: {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE === "true",
      sameSite: "lax",
      maxAge: 30 * 86400000,
      // Every page and API call lives under the prefix on all origins (un-prefixed
      // requests only redirect), so the session never leaks to sibling apps.
      path: base || "/",
    },
  }),
);
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 180,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!req.session.csrf) req.session.csrf = randomBytes(24).toString("hex");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin))
      return res.status(403).json({ error: "Request origin is not allowed." });
    const token = req.headers["x-csrf-token"];
    const expected = req.session.csrf;
    if (
      typeof token !== "string" ||
      Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    )
      return res
        .status(403)
        .json({ error: "Session expired. Refresh the page and try again." });
  }
  next();
});
app.get("/api/session", (req, res) => {
  const a = getAccount(req.session.accountId);
  res.json({
    connected: !!a,
    configured,
    notificationDefault: a
      ? a.preferences?.notificationDefault || "calendar"
      : undefined,
    sidebarOrder: a ? a.preferences?.sidebarOrder || [] : undefined,
    user: a ? { id: req.session.accountId, email: a.email } : null,
    csrf: req.session.csrf,
    appUrl,
  });
});
app.post("/api/native-auth/start", (req, res) => {
  if (!configured)
    return res
      .status(400)
      .json({ error: "Google OAuth client is not configured." });
  if (req.session.nativeAttempt)
    nativeAttempts.delete(req.session.nativeAttempt);
  const id = randomBytes(32).toString("hex");
  nativeAttempts.set(id, { expires: Date.now() + 5 * 60000, launched: false });
  req.session.nativeAttempt = id;
  res.json({ url: `${appUrl}/auth/google?native=${id}` });
});
app.post("/api/native-auth/claim", async (req, res) => {
  const id = req.session.nativeAttempt;
  const attempt = nativeAttempts.get(id);
  if (!attempt || Date.now() > attempt.expires)
    return res
      .status(400)
      .json({ error: "Sign-in expired. Please try again." });
  if (!attempt.accountId) return res.json({ connected: false });
  nativeAttempts.delete(id);
  await new Promise((done, fail) =>
    req.session.regenerate((e) => (e ? fail(e) : done())),
  );
  req.session.accountId = attempt.accountId;
  res.json({ connected: true });
});
app.get("/auth/google", async (req, res) => {
  if (!configured) return res.redirect(`${base}/?authError=not_configured`);
  let nativeId;
  if (req.query.native) {
    nativeId = String(req.query.native);
    const a = nativeAttempts.get(nativeId);
    if (!a || a.launched || Date.now() > a.expires)
      return res
        .status(400)
        .send("Sign-in link expired. Start again in HyperCal.");
    a.launched = true;
  }
  const client = oauth();
  const { codeVerifier, codeChallenge } =
    await client.generateCodeVerifierAsync();
  req.session.oauth = {
    state: randomBytes(32).toString("hex"),
    verifier: codeVerifier,
    created: Date.now(),
    nativeId,
  };
  const url = client.generateAuthUrl({
    scope: scopes,
    access_type: "offline",
    prompt: "consent",
    state: req.session.oauth.state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  req.session.save((e) =>
    e ? res.status(500).send("Unable to start sign-in.") : res.redirect(url),
  );
});
app.get("/auth/google/callback", async (req, res) => {
  const pending = req.session.oauth;
  delete req.session.oauth;
  if (req.query.error) return res.redirect(`${base}/?authError=cancelled`);
  if (
    !pending ||
    pending.state !== req.query.state ||
    Date.now() - pending.created > 600000 ||
    typeof req.query.code !== "string"
  )
    return res
      .status(400)
      .send("Sign-in expired or invalid. Please retry from HyperCal.");
  try {
    const client = oauth();
    const { tokens } = await client.getToken({
      code: req.query.code,
      codeVerifier: pending.verifier,
    });
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: client._clientId,
    });
    const user = ticket.getPayload();
    const old = getAccount(user.sub);
    upsertAccount(user.sub, {
      email: user.email,
      tokens: { ...old?.tokens, ...tokens },
    });
    if (pending.nativeId) {
      const attempt = nativeAttempts.get(pending.nativeId);
      if (!attempt || Date.now() > attempt.expires)
        return res.status(400).send("HyperCal sign-in expired. Please retry.");
      attempt.accountId = user.sub;
      return res
        .type("html")
        .send(
          '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HyperCal connected</title><body><h1>Google Calendar connected</h1><p>Return to the HyperCal app or terminal where you started sign-in.</p></body></html>',
        );
    }
    await new Promise((done, fail) =>
      req.session.regenerate((e) => (e ? fail(e) : done())),
    );
    req.session.accountId = user.sub;
    req.session.save((e) =>
      e
        ? res.status(500).send("Unable to save sign-in.")
        : res.redirect(`${base}/`),
    );
  } catch (e) {
    console.error("Google sign-in failed:", e.code || "oauth_error");
    res.redirect(`${base}/?authError=failed`);
  }
});
function auth(req, res, next) {
  if (!getAccount(req.session.accountId))
    return res
      .status(401)
      .json({ error: "Connect Google to use live calendars." });
  next();
}
app.patch("/api/preferences", auth, (req, res) => {
  const { notificationDefault } = z
    .object({
      notificationDefault: z
        .string()
        .refine(
          validNotification,
          "Choose a notification from 0 minutes to 28 days.",
        ),
    })
    .parse(req.body);
  const account = getAccount(req.session.accountId);
  upsertAccount(req.session.accountId, {
    preferences: { ...account.preferences, notificationDefault },
  });
  res.json({ notificationDefault });
});
const sharedStore = registerSharedViews(app, auth, appUrl);
registerPlugins(app, auth, plugins, appUrl);
app.post("/api/logout", (req, res) =>
  req.session.destroy(() => {
    res.clearCookie("hypercal.sid", { path: base || "/" });
    // A cookie from before the prefix was configured would otherwise linger.
    if (base) res.clearCookie("hypercal.sid", { path: "/" });
    res.json({ ok: true });
  }),
);
app.post("/api/calendars", auth, async (req, res) => {
  const { name } = z
    .object({ name: z.string().trim().min(1).max(80) })
    .parse(req.body);
  try {
    const c = await googleRequest(req.session.accountId, "calendars", {
      method: "POST",
      body: {
        summary: name,
        timeZone: process.env.CALENDAR_TIMEZONE || "Europe/Prague",
      },
    });
    includeNewCalendars(req.session.accountId, [c.id]);
    await invalidateGoogleCache(req.session.accountId);
    res.status(201).json({
      id: c.id,
      name: c.summary,
      color: "#4b99d2",
      readOnly: false,
      source: "google",
    });
  } catch (error) {
    if (error.response?.status === 403 || error.status === 403)
      return res.status(403).json({
        error:
          "Reconnect Google in account settings to allow calendar creation, then try again.",
      });
    throw error;
  }
});
const tagsSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(60),
      color: z.string().regex(/^#[\da-f]{6}$/i),
      rule: tagRuleSchema.optional(),
    }),
  )
  .max(40)
  .refine(
    (tags) => new Set(tags.map((t) => t.name)).size === tags.length,
    "Tag names must be unique.",
  );
app.get("/api/tags", auth, (req, res) => {
  void automaticTags.scan(req.session.accountId);
  res.json(getAccount(req.session.accountId).tags || []);
});
app.get("/api/tag-rule-sync", auth, (req, res) =>
  res.json(automaticTags.status(req.session.accountId)),
);
app.get("/api/tag-tracking", auth, (req, res) =>
  res.json(getAccount(req.session.accountId).tagTracking || {}),
);
app.put("/api/tag-tracking", auth, (req, res) => {
  const { viewKey, tagName, tagNames } = z
    .object({
      viewKey: z.string().max(120),
      tagName: z.string().max(60).nullable().optional(),
      tagNames: z.array(z.string().min(1).max(60)).max(40).optional(),
    })
    .parse(req.body);
  const account = getAccount(req.session.accountId);
  if (!validTagView(account, viewKey))
    return res
      .status(400)
      .json({ error: "Choose one of your calendar views." });
  if (tagNames === undefined && tagName === undefined)
    return res.status(400).json({ error: "Choose tags to track." });
  const names = tagNames || (tagName ? [tagName] : []);
  if (names.some((name) => !(account.tags || []).some((t) => t.name === name)))
    return res.status(400).json({ error: "Choose an existing tag." });
  const tracking = {
    ...account.tagTracking,
    [viewKey]: tagNames ? [...new Set(tagNames)] : tagName,
  };
  upsertAccount(req.session.accountId, { tagTracking: tracking });
  res.json(tracking);
});
function validTagView(account, key) {
  return (
    /^layout:(day|week|month|year)$/.test(key) ||
    (key.startsWith("view:") &&
      account.views.some((v) => `view:${v.id}` === key))
  );
}
app.put("/api/tags", auth, (req, res) => {
  const tags = tagsSchema.parse(req.body);
  const account = getAccount(req.session.accountId);
  const added = tags.filter(
    (t) => !(account.tags || []).some((old) => old.name === t.name),
  );
  if (
    added.some((t) =>
      (account.tagJobs || []).some((job) => job.from === t.name),
    )
  )
    return res.status(409).json({
      error: "This name is still syncing. Try again after tag sync finishes.",
    });
  const aliases = { ...account.tagAliases };
  for (const tag of added) delete aliases[tag.name];
  upsertAccount(req.session.accountId, { tags, tagAliases: aliases });
  automaticTags.changed(req.session.accountId);
  for (const [key, state] of tagRefreshes)
    if (key.startsWith(JSON.stringify([req.session.accountId]).slice(0, -1)))
      state.checkedAt = 0;
  res.json(tags);
});
const tagCrud = registerTagCrud(app, auth, tagCache, (id) => {
  automaticTags.changed(id);
  for (const [key, state] of tagRefreshes)
    if (key.startsWith(JSON.stringify([id]).slice(0, -1))) state.checkedAt = 0;
});
app.get("/api/tag-countdowns", auth, async (req, res) => {
  const id = req.session.accountId,
    account = getAccount(id);
  const viewKey = z
    .string()
    .max(120)
    .parse(req.query.view || "layout:month");
  if (!validTagView(account, viewKey))
    return res
      .status(400)
      .json({ error: "Choose one of your calendar views." });
  const trackedValue = account.tagTracking?.[viewKey];
  const trackedNames = Array.isArray(trackedValue)
    ? trackedValue
    : trackedValue
      ? [trackedValue]
      : [];
  void automaticTags.scan(id);
  const tags = (account.tags || []).filter((t) =>
    trackedNames.includes(t.name),
  );
  if (!tags.length)
    return res.json({ next: {}, warnings: [], refreshing: false });
  const refreshKey = JSON.stringify([id, [...trackedNames].sort()]);
  const state = tagRefreshes.get(refreshKey) || {
    checkedAt: 0,
    warnings: [],
    running: false,
    allowed: null,
  };
  if (!state.running && Date.now() - state.checkedAt > 60_000) {
    state.running = true;
    state.warnings = [];
    tagRefreshes.set(refreshKey, state);
    (async () => {
      const warnings = new Set();
      try {
        const calendars = (
          await allPages(id, "users/me/calendarList?maxResults=250")
        ).filter((c) => c.accessRole !== "freeBusyReader");
        state.allowed = [
          ...calendars.map((c) => c.id),
          ...account.subscriptions.map((c) => c.id),
        ];
        const from = new Date();
        // Provider-side tag filtering avoids downloading entire school timetables.
        const jobs = calendars.flatMap((c) =>
          tags.map((t) => async () => {
            const query = new URLSearchParams({
              singleEvents: "true",
              orderBy: "startTime",
              maxResults: "1",
              timeMin: from.toISOString(),
              sharedExtendedProperty: `${tagKey(t.name)}=1`,
            });
            const result = await googleRequest(
              req.session.accountId,
              `calendars/${encodeURIComponent(c.id)}/events?${query}`,
            );
            tagCache.remember(
              req.session.accountId,
              (result.items || [])
                .filter((e) => e.status !== "cancelled" && e.start && e.end)
                .map((e) => normalizeEvent(e, c)),
            );
          }),
        );
        const feedTo = new Date(from);
        feedTo.setFullYear(feedTo.getFullYear() + 5);
        for (const sub of account.subscriptions)
          jobs.push(async () => {
            let text = sub.cached;
            if (
              sub.kind !== "import" &&
              (!text || Date.now() - (sub.refreshedAt || 0) > 5 * 60000)
            ) {
              text = await fetchCalendar(sub.url);
              updateItem(req.session.accountId, "subscriptions", sub.id, {
                cached: text,
                refreshedAt: Date.now(),
              });
            }
            if (!text) return;
            tagCache.remember(
              id,
              parseFeed(text, sub, from.toISOString(), feedTo.toISOString())
                .map((e) => ({
                  ...e,
                  tags: automaticEventTags(getAccount(id).tags, {
                    ...e,
                    tags: applyTagAliases(
                      e.tags || [],
                      getAccount(id).tagAliases,
                    ),
                  }),
                }))
                .filter((e) =>
                  trackedNames.some((name) => e.tags?.includes(name)),
                ),
            );
          });
        let cursor = 0;
        await Promise.all(
          Array.from({ length: Math.min(4, jobs.length) }, async () => {
            while (cursor < jobs.length) {
              const job = jobs[cursor++];
              try {
                await job();
              } catch {
                warnings.add(
                  "Some calendars could not be checked for tag countdowns.",
                );
              }
            }
          }),
        );

        // Independently revalidate saved candidates. Empty search results can lag,
        // so they alone must never erase a locally confirmed tagged event.
        const candidates = new Map();
        for (const event of tagCache
          .events(id)
          .sort((a, b) => new Date(a.start) - new Date(b.start))) {
          if (
            new Date(event.end) <= new Date() ||
            event.source !== "google" ||
            !trackedNames.some((name) => event.tags.includes(name)) ||
            !state.allowed.includes(event.calendarId)
          )
            continue;
          for (const name of trackedNames.filter((name) =>
            event.tags.includes(name),
          )) {
            const key = JSON.stringify([event.calendarId, name]);
            const list = candidates.get(key) || [];
            if (list.length < 2) list.push(event);
            candidates.set(key, list);
          }
        }
        for (const cached of [
          ...new Map(
            [...candidates.values()]
              .flat()
              .map((e) => [JSON.stringify([e.calendarId, e.id]), e]),
          ).values(),
        ].filter(
          (e) =>
            e.source === "google" &&
            trackedNames.some((name) => e.tags.includes(name)) &&
            state.allowed.includes(e.calendarId),
        )) {
          try {
            const fresh = await googleRequest(
              id,
              `calendars/${encodeURIComponent(cached.calendarId)}/events/${encodeURIComponent(cached.id)}`,
            );
            if (fresh.status === "cancelled")
              tagCache.remove(id, cached.calendarId, cached.id);
            else
              tagCache.remember(id, [
                normalizeEvent(
                  fresh,
                  calendars.find((c) => c.id === cached.calendarId),
                ),
              ]);
          } catch (error) {
            const status = error.response?.status || error.status || error.code;
            if (status === 404 || status === 410)
              tagCache.remove(id, cached.calendarId, cached.id);
            else
              warnings.add("Some saved tagged events could not be refreshed.");
          }
        }
      } catch {
        warnings.add(
          "Could not refresh tagged events. Showing saved events from disk.",
        );
      } finally {
        state.warnings = [...warnings];
        state.checkedAt = Date.now();
        state.running = false;
      }
    })();
  }
  const allowed = state.allowed || [
    ...new Set(tagCache.events(id).map((e) => e.calendarId)),
  ];
  res.json({
    next: Object.fromEntries(
      tags.map((tag) => {
        const event = tagCache.nearest(id, tag.name, allowed);
        return [
          tag.name,
          event
            ? { start: event.start, end: event.end, title: event.title }
            : null,
        ];
      }),
    ),
    warnings: state.warnings,
    refreshing: state.running || automaticTags.status(id).scanning,
  });
});
app.post("/api/cache/refresh", auth, async (req, res) => {
  await invalidateGoogleCache(req.session.accountId);
  res.json({ ok: true });
});
app.get("/api/calendars", auth, async (req, res) => {
  const items = await allPages(
    req.session.accountId,
    "users/me/calendarList?maxResults=250",
  );
  discoverCalendars(
    req.session.accountId,
    items
      .filter((c) => c.accessRole !== "freeBusyReader")
      .map((c) => c.id)
      .concat(getAccount(req.session.accountId).subscriptions.map((c) => c.id)),
  );
  res.json(
    items
      .filter((x) => x.accessRole !== "freeBusyReader")
      .map((c) => ({
        id: c.id,
        name: c.summaryOverride || c.summary,
        color:
          getAccount(req.session.accountId).calendarColors?.[c.id] ||
          c.backgroundColor ||
          "#5750d9",
        readOnly: !["owner", "writer"].includes(c.accessRole),
        primary: !!c.primary,
        owned: c.accessRole === "owner",
        source: "google",
      }))
      .concat(
        getAccount(req.session.accountId).subscriptions.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          readOnly: true,
          source: "ical",
        })),
      ),
  );
});
const colorSchema = z.string().regex(/^#[\da-f]{6}$/i);
app.patch("/api/calendars/:id", auth, async (req, res) => {
  const { color } = z.object({ color: colorSchema.nullable() }).parse(req.body);
  const id = req.params.id;
  const value = color?.toLowerCase() ?? null;
  const account = getAccount(req.session.accountId);
  let google;
  if (!account.subscriptions.some((s) => s.id === id)) {
    google = (
      await allPages(
        req.session.accountId,
        "users/me/calendarList?maxResults=250",
      )
    ).find((c) => c.id === id && c.accessRole !== "freeBusyReader");
    if (!google) return res.status(404).json({ error: "Calendar not found." });
  } else if (!value)
    return res
      .status(400)
      .json({ error: "Choose a color for an imported calendar." });
  // With the calendarList write scope, save the color in Google itself so it
  // also changes in Google Calendar; otherwise keep a HyperCal-only override.
  if (google && value && canWriteCalendarList(account)) {
    try {
      await googleRequest(
        req.session.accountId,
        `users/me/calendarList/${encodeURIComponent(id)}?colorRgbFormat=true`,
        {
          method: "PATCH",
          body: { backgroundColor: value, foregroundColor: textOn(value) },
        },
      );
      setCalendarColor(req.session.accountId, id, null);
      return res.json({ id, color: value, synced: true });
    } catch (error) {
      if ((error.response?.status ?? error.status) !== 403) throw error;
    }
  }
  setCalendarColor(req.session.accountId, id, value);
  // Return the color now in effect, so a reset shows Google's color again.
  res.json({
    id,
    color: value || google.backgroundColor || "#5750d9",
    synced: !google,
  });
});
function canWriteCalendarList(account) {
  return (account.tokens?.scope || "")
    .split(/\s+/)
    .includes("https://www.googleapis.com/auth/calendar.calendarlist");
}
function textOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#000000" : "#ffffff";
}
const rangeSchema = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    calendars: z.string().max(10000),
  })
  .refine(
    (x) =>
      new Date(x.to) > new Date(x.from) &&
      new Date(x.to) - new Date(x.from) <= 370 * 86400000,
    { message: "Choose a range of at most 370 days." },
  );
app.get("/api/events", auth, async (req, res) => {
  const { from, to, calendars } = rangeSchema.parse(req.query);
  const id = req.session.accountId;
  const selected = JSON.parse(calendars);
  if (
    !Array.isArray(selected) ||
    selected.length > 40 ||
    selected.some((x) => typeof x !== "string")
  )
    return res.status(400).json({ error: "Select at most 40 calendars." });
  const available = await allPages(id, "users/me/calendarList?maxResults=250");
  const account = getAccount(id);
  const events = [],
    warnings = [];
  const results = await Promise.allSettled(
    selected.map(async (calendarId) => {
      const sub = account.subscriptions.find((s) => s.id === calendarId);
      if (sub) {
        let text = sub.cached;
        try {
          if (
            sub.kind !== "import" &&
            (!text || Date.now() - (sub.refreshedAt || 0) > 5 * 60000)
          ) {
            text = await fetchCalendar(sub.url);
            updateItem(id, "subscriptions", sub.id, {
              cached: text,
              refreshedAt: Date.now(),
            });
          }
        } catch {
          warnings.push(
            `${sub.name}: feed refresh failed${text ? ", showing last saved copy" : ""}.`,
          );
        }
        return text
          ? tagCache.range(
              id,
              calendarId,
              from,
              to,
              parseFeed(text, sub, from, to).map((e) => ({
                ...e,
                tags: automaticEventTags(getAccount(id).tags, {
                  ...e,
                  tags: automaticEventTags(getAccount(id).tags, {
                    ...e,
                    tags: applyTagAliases(
                      e.tags || [],
                      getAccount(id).tagAliases,
                    ),
                  }),
                }),
              })),
            )
          : [];
      }
      const c = available.find((c) => c.id === calendarId);
      if (!c) return [];
      const items = await allPages(
        id,
        `calendars/${encodeURIComponent(calendarId)}/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${encodeURIComponent(from)}&timeMax=${encodeURIComponent(to)}`,
      );
      automaticTags.enqueue(id, c, items, false);
      return tagCache.range(
        id,
        calendarId,
        from,
        to,
        items
          .filter((e) => e.status !== "cancelled" && e.start && e.end)
          .map((e) => normalizeEvent(e, c)),
      );
    }),
  );
  results.forEach((r, i) =>
    r.status === "fulfilled"
      ? events.push(...r.value)
      : warnings.push(
          `Could not load ${available.find((c) => c.id === selected[i])?.summary || "calendar"}. Try refreshing.`,
        ),
  );
  if (results.length && results.every((r) => r.status === "rejected"))
    throw Object.assign(
      new Error("Unable to load calendars. Reconnect Google or try again."),
      { status: 502 },
    );
  res.json({ events, warnings, refreshedAt: new Date().toISOString() });
});
app.get("/api/events/:id", auth, async (req, res) => {
  const accountId = req.session.accountId;
  const calendarId = z.string().min(1).max(1024).parse(req.query.calendarId);
  const eventId = z.string().min(1).max(1024).parse(req.params.id);
  if (eventId === "." || eventId === "..")
    return res.status(400).json({ error: "Invalid event ID." });
  const calendars = await allPages(
    accountId,
    "users/me/calendarList?maxResults=250",
  );
  const calendar = calendars.find(
    (c) => c.id === calendarId && c.accessRole !== "freeBusyReader",
  );
  if (!calendar)
    return res.status(404).json({ error: "Google calendar not found." });
  // An edit needs the current ETag, even when a cached range is available.
  const event = await googleRequest(
    accountId,
    `calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
  );
  if (event.status === "cancelled" || !event.start || !event.end)
    return res.status(404).json({ error: "Event not found." });
  res.json(normalizeEvent(event, calendar));
});
const eventSchema = z
  .object({
    calendarId: z.string().min(1).max(1024),
    tags: z
      .array(z.string().trim().min(1).max(60))
      .max(12)
      .refine(
        (tags) => Buffer.byteLength(JSON.stringify(tags)) <= 1024,
        "Tags must fit in Google event metadata (1024 bytes).",
      )
      .optional(),
    title: z.string().trim().min(1).max(1024),
    description: z.string().max(8000).default(""),
    location: z.string().max(1024).default(""),
    start: z.string(),
    end: z.string(),
    allDay: z.boolean(),
    scope: z.enum(["instance", "all", "following"]).optional(),
    etag: z.string().optional(),
    color: z
      .string()
      .regex(/^#[\da-f]{6}$/i)
      .nullable()
      .optional(),
    recurrence: z
      .enum(["none", "daily", "weekly", "monthly", "yearly", "custom"])
      .optional(),
    recurrenceInterval: z
      .object({
        every: z.number().int().min(1).max(999),
        unit: z.enum(["day", "week", "month", "year"]),
      })
      .optional(),
    recurrenceDays: z
      .array(z.enum(["MO", "TU", "WE", "TH", "FR", "SA", "SU"]))
      .max(7)
      .optional(),
    recurrenceUntil: z.iso.date().optional(),
    recurrenceCount: z.number().int().min(1).max(999).optional(),
    timeZone: z
      .string()
      .max(80)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Invalid timezone.")
      .optional(),
    useDefaultReminders: z.boolean().optional(),
    reminderMinutes: z.number().int().min(0).max(40320).nullable().optional(),
  })
  .refine(
    (e) =>
      e.allDay
        ? /^\d{4}-\d{2}-\d{2}$/.test(e.start) &&
          /^\d{4}-\d{2}-\d{2}$/.test(e.end)
        : z.iso.datetime({ offset: true }).safeParse(e.start).success &&
          z.iso.datetime({ offset: true }).safeParse(e.end).success,
    { message: "Choose valid start and end dates." },
  )
  .refine((e) => e.recurrence !== "custom" || !!e.recurrenceInterval, {
    message: "Choose a repeat interval of 1 or more days, weeks, months or years.",
  })
  .refine(
    // A timed start is UTC and can already read as the next local day.
    (e) =>
      !e.recurrenceUntil ||
      Date.parse(e.recurrenceUntil) + 86400000 >=
        Date.parse(e.start.slice(0, 10)),
    { message: "The repeat must end after the event starts." },
  )
  .refine((e) => new Date(e.end) > new Date(e.start), {
    message: "End must be after start.",
  });
app.post("/api/events", auth, async (req, res) => {
  const e = eventSchema.parse(req.body);
  // The chosen destination must be a calendar this account can write to.
  const destination = (
    await allPages(
      req.session.accountId,
      "users/me/calendarList?maxResults=250",
    )
  ).find((c) => c.id === e.calendarId);
  if (!destination || !["owner", "writer"].includes(destination.accessRole))
    return res
      .status(403)
      .json({ error: "Choose a calendar you can write to." });
  e.tags = automaticEventTags(getAccount(req.session.accountId).tags, e);
  const result = await googleRequest(
    req.session.accountId,
    `calendars/${encodeURIComponent(e.calendarId)}/events`,
    { method: "POST", body: eventBody(e) },
  );
  for (const [key, state] of tagRefreshes)
    if (key.startsWith(JSON.stringify([req.session.accountId]).slice(0, -1)))
      state.checkedAt = 0;
  tagCache.remember(
    req.session.accountId,
    [
      normalizeEvent(result, {
        id: e.calendarId,
        accessRole: "writer",
        _hypercalAccountId: req.session.accountId,
      }),
    ],
    { local: true },
  );
  res.status(201).json(result);
});
app.post("/api/events/:id/move", auth, async (req, res) => {
  const { calendarId, destinationCalendarId, etag } = z
    .object({
      calendarId: z.string().min(1).max(1024),
      destinationCalendarId: z.string().min(1).max(1024),
      etag: z.string().min(1),
    })
    .parse(req.body);
  const accountId = req.session.accountId;
  const path = `calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(req.params.id)}`;
  const source = await googleRequest(accountId, path);
  if (source.recurringEventId || source.recurrence?.length)
    return res
      .status(400)
      .json({ error: "Recurring events must stay on their series calendar." });
  if (source.etag !== etag)
    return res
      .status(412)
      .json({ error: "This event changed. Refresh before moving it." });
  const moved = await googleRequest(
    accountId,
    path +
      "/move?" +
      new URLSearchParams({ destination: destinationCalendarId }),
    { method: "POST", etag },
  );
  const event = normalizeEvent(moved, {
    id: destinationCalendarId,
    accessRole: "writer",
    _hypercalAccountId: accountId,
  });
  tagCache.remove(accountId, calendarId, req.params.id);
  tagCache.remember(accountId, [event], { local: true });
  res.json(event);
});
app.post("/api/events/:id/copy", auth, async (req, res) => {
  const { calendarId, destinationCalendarId, etag } = z
    .object({
      calendarId: z.string().min(1).max(1024),
      destinationCalendarId: z.string().min(1).max(1024),
      etag: z.string().optional(),
    })
    .parse(req.body);
  if (calendarId === destinationCalendarId)
    return res
      .status(400)
      .json({ error: "Choose a different destination calendar." });
  const calendars = await allPages(
    req.session.accountId,
    "users/me/calendarList?maxResults=250",
  );
  const destination = calendars.find((c) => c.id === destinationCalendarId);
  if (!destination || !["owner", "writer"].includes(destination.accessRole))
    return res
      .status(403)
      .json({ error: "Choose a calendar you can write to." });
  const source = await googleRequest(
    req.session.accountId,
    `calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(req.params.id)}`,
  );
  if (etag && source.etag !== etag)
    return res.status(412).json({
      error:
        "This event changed in Google Calendar. Refresh before copying again.",
    });
  const copied = await googleRequest(
    req.session.accountId,
    `calendars/${encodeURIComponent(destinationCalendarId)}/events`,
    { method: "POST", body: copiedEventBody(source) },
  );
  tagCache.remember(
    req.session.accountId,
    [normalizeEvent(copied, destination)],
    { local: true },
  );
  res.status(201).json(normalizeEvent(copied, destination));
});
app.patch("/api/events/:id", auth, async (req, res) => {
  const draft = eventSchema.parse(req.body);
  if (!draft.etag)
    return res.status(400).json({ error: "Refresh the event before editing." });
  const result = await changeRecurring({
    id: req.session.accountId,
    calendarId: draft.calendarId,
    eventId: req.params.id,
    etag: draft.etag,
    scope: draft.scope,
    draft,
    body: (draft, target, occurrence) =>
      scopedEventBody(
        {
          ...draft,
          tags: automaticEventTags(getAccount(req.session.accountId).tags, {
            ...draft,
            tags: draft.tags || readEventTags(occurrence || target),
          }),
        },
        target,
        occurrence,
      ),
    normalize: normalizeEvent,
    request: googleRequest,
    cache: tagCache,
  });
  for (const [key, state] of tagRefreshes)
    if (key.startsWith(JSON.stringify([req.session.accountId]).slice(0, -1)))
      state.checkedAt = 0;
  res.json(result);
});
app.delete("/api/events/:id", auth, async (req, res) => {
  const input = z
    .object({
      calendarId: z.string(),
      etag: z.string(),
      scope: z.enum(["instance", "all", "following"]).optional(),
    })
    .parse(req.body);
  const result = await changeRecurring({
    id: req.session.accountId,
    calendarId: input.calendarId,
    eventId: req.params.id,
    etag: input.etag,
    scope: input.scope,
    remove: true,
    body: scopedEventBody,
    normalize: normalizeEvent,
    request: googleRequest,
    cache: tagCache,
  });
  for (const [key, state] of tagRefreshes)
    if (key.startsWith(JSON.stringify([req.session.accountId]).slice(0, -1)))
      state.checkedAt = 0;
  res.json(result);
});
const viewSchema = z.object({
  continuousScroll: z.boolean().default(true),
  continuousScrollWeb: z.boolean().optional(),
  continuousScrollPhone: z.boolean().optional(),
  name: z.string().trim().min(1).max(60),
  layout: z.enum(["day", "week", "month", "year"]),
  calendarIds: z.array(z.string()).max(40),
  include: z.string().max(200).default(""),
  exclude: z.string().max(200).default(""),
  hideAllDay: z.boolean().default(false),
  isDefault: z.boolean().default(false),
});
app.get("/api/views", auth, (req, res) =>
  res.json(getAccount(req.session.accountId).views),
);
app.post("/api/views", auth, (req, res) =>
  res.status(201).json(
    saveViewDefinition(req.session.accountId, {
      ...viewSchema.parse(req.body),
      schemaVersion: 1,
      ownerId: req.session.accountId,
      visibility: "private",
    }),
  ),
);
app.put("/api/sidebar-order", auth, (req, res) => {
  const { order } = z
    .object({
      order: z
        .array(z.string().regex(sidebarKeyPattern))
        .max(600)
        .refine((o) => new Set(o).size === o.length, "Duplicate entries."),
    })
    .parse(req.body);
  const account = getAccount(req.session.accountId);
  upsertAccount(req.session.accountId, {
    preferences: { ...account.preferences, sidebarOrder: order },
  });
  res.json({ order });
});
app.patch("/api/views/:id", auth, (req, res) => {
  const v = saveViewDefinition(
    req.session.accountId,
    viewSchema.parse(req.body),
    req.params.id,
  );
  if (!v) return res.status(404).json({ error: "View not found." });
  res.json(v);
});
app.delete("/api/views/:id", auth, (req, res) => {
  removeItem(req.session.accountId, "views", req.params.id);
  res.json({ ok: true });
});
app.patch("/api/view-defaults/:layout", auth, (req, res) => {
  const layout = z
    .enum(["day", "week", "month", "year"])
    .parse(req.params.layout);
  const { viewId } = z
    .object({ viewId: z.string().nullable() })
    .parse(req.body);
  const views = setLayoutDefault(req.session.accountId, layout, viewId);
  if (!views)
    return res
      .status(400)
      .json({ error: "Choose a view belonging to this layout." });
  res.json(views);
});
app.post("/api/subscriptions", auth, async (req, res) => {
  const { name, url, color } = z
    .object({
      name: z.string().trim().min(1).max(80),
      url: z.string().max(4000),
      color: z
        .string()
        .regex(/^#[0-9a-f]{6}$/i)
        .default("#08916d"),
    })
    .parse(req.body);
  if (getAccount(req.session.accountId).subscriptions.length >= 20)
    return res
      .status(400)
      .json({ error: "The prototype supports up to 20 subscriptions." });
  const text = await fetchCalendar(url);
  parseFeed(
    text,
    { id: "validate" },
    new Date().toISOString(),
    new Date(Date.now() + 86400000).toISOString(),
  );
  const s = addItem(req.session.accountId, "subscriptions", {
    name,
    url,
    color,
    cached: text,
    refreshedAt: Date.now(),
  });
  includeNewCalendars(req.session.accountId, [s.id]);
  res
    .status(201)
    .json({ id: s.id, name, color, readOnly: true, source: "ical" });
});
app.post("/api/imports", auth, (req, res) => {
  const { name, text, color } = z
    .object({
      name: z.string().trim().min(1).max(80),
      text: z.string().max(4 * 1024 * 1024),
      color: z
        .string()
        .regex(/^#[0-9a-f]{6}$/i)
        .default("#0b8043"),
    })
    .parse(req.body);
  if (getAccount(req.session.accountId).subscriptions.length >= 20)
    return res.status(400).json({
      error:
        "The prototype supports up to 20 imported calendars and subscriptions.",
    });
  if (!text.includes("BEGIN:VCALENDAR"))
    return res
      .status(400)
      .json({ error: "Choose a valid .ics calendar file." });
  parseFeed(
    text,
    { id: "validate" },
    new Date().toISOString(),
    new Date(Date.now() + 86400000).toISOString(),
  );
  const s = addItem(req.session.accountId, "subscriptions", {
    name,
    color,
    kind: "import",
    cached: text,
    refreshedAt: Date.now(),
  });
  includeNewCalendars(req.session.accountId, [s.id]);
  res
    .status(201)
    .json({ id: s.id, name, color, readOnly: true, source: "ical" });
});
app.delete("/api/subscriptions/:id", auth, (req, res) => {
  removeItem(req.session.accountId, "subscriptions", req.params.id);
  res.json({ ok: true });
});
app.get("/downloads/android-update.json", (req, res) => {
  res.set("Cache-Control", "no-store");
  const file = resolve("dist/downloads/android-update.json");
  if (!existsSync(file))
    return res.status(404).json({ error: "Android build unavailable" });
  if (!base) return res.sendFile(file);
  res.type("json").send(updateMetadata(readFileSync(file, "utf8"), base));
});
app.get(["/download", "/downloads/hypercal-debug.apk"], (req, res) => {
  res.download(
    resolve("dist/downloads/hypercal-debug.apk"),
    `HyperCal-${JSON.parse(readFileSync(resolve("package.json"), "utf8")).version}-debug.apk`,
    { headers: { "Cache-Control": "no-store" } },
  );
});
// With a prefix, index.html is never served as a raw static file: it gets the
// prefixed <base href> that relative asset, API and service-worker URLs use.
function sendIndex(req, res) {
  if (!base) return res.sendFile(resolve("dist/index.html"));
  res
    .type("html")
    .set("Cache-Control", "no-cache")
    .send(injectBase(readFileSync(resolve("dist/index.html"), "utf8"), base));
}
if (base) app.get("/index.html", sendIndex);
app.use(
  express.static(
    resolve("dist"),
    // Under a prefix the bare "/hypercal" is the app itself, not a directory
    // to redirect; the SPA handler below serves it.
    base ? { index: false, redirect: false } : {},
  ),
);
app.get("/{*path}", (req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/auth/"))
    return res.status(404).json({ error: "Route not found." });
  sendIndex(req, res);
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof z.ZodError)
    return res
      .status(400)
      .json({ error: err.issues[0]?.message || "Invalid input." });
  const status = err.status || err.response?.status || 400;
  const message = err.expose
    ? err.message
    : status === 412
      ? "This event changed in Google Calendar. Refresh before editing again."
      : status === 401
        ? "Google sign-in expired. Reconnect your account."
        : status === 403
          ? "Google denied access. Check Calendar API access and permissions."
          : status >= 500
            ? "The calendar service is unavailable. Please try again."
            : err.message || "Request failed.";
  console.error(req.method, req.route?.path || req.path, status);
  res
    .status(status >= 400 && status <= 599 ? status : 500)
    .json({ error: message });
});
const server = app.listen(
  Number(process.env.PORT || 3001),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log(
      `HyperCal listening on ${process.env.HOST || "127.0.0.1"}:${process.env.PORT || 3001}; Google ${configured ? "configured" : "needs OAuth client"}`,
    ),
);
process.on("SIGTERM", () => server.close(() => process.exit(0)));
export { app, server };

server.on("close", () => {
  sharedStore.close();
  tagCrud.close();
  automaticTags.close();
});

server.on("close", () => plugins.close());

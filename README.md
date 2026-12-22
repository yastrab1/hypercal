# HyperCal

[![Build and test](https://github.com/yastrab1/hypercal/actions/workflows/build.yml/badge.svg)](https://github.com/yastrab1/hypercal/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A keyboard-friendly web and Android interface for Google Calendar, with saved filters and a different default view for each layout.

Google Calendar remains the source of truth. HyperCal writes event changes directly to Google and reads changes made elsewhere. Use a detailed school timetable for your day and a quieter calendar for your month, without moving or duplicating events.

**[Download the latest Android APK](https://github.com/yastrab1/hypercal/releases/download/continuous/hypercal-debug.apk)** · [Releases](https://github.com/yastrab1/hypercal/releases) · [Builds](https://github.com/yastrab1/hypercal/actions)

## Features

- Day, week, month and year layouts, connected multi-day event bars, and expandable event lists for busy days.
- Tablet layout: the sidebar docks beside the calendar (remembered separately for portrait and landscape), and a full screen mode (`F`) leaves only a slim bar. A pen draws, moves and resizes events at once; a finger swipes to scroll, or holds and then drags. Moves can be undone.
- Type a whole event in its title: dates and ranges ("28 dec to 3 jan"), times ("10:00-11:00", "full day", "for 2 hours"), repeats ("weekly", "every mon and wed until 20 may", "every month on the 15th", "10 times"), "remind 10 min before", `#tag` and `@calendar`. The editor shows what it understood and the title it will save.
- Event detail popups with inline deletion confirmation and copying to another writable calendar, with a separate editor for changes. Copies leave the source unchanged and copy only the selected occurrence, without inviting guests. Create, edit and delete events, set locations, descriptions, notifications, custom event colors and repeating events. The default swatches match the supplied Google Calendar palette. Notifications support a custom amount in minutes, hours or days, with an account default in Settings for new events. Custom colors keep their exact hex value in private Google event metadata; Google Calendar uses the nearest supported event color.
- Change a calendar's color from the dot beside it in the sidebar, and drag any view in the sidebar (Day/Week/Month/Year, custom and shared views) to reorder it: long-press then drag on phones, or Alt+↑/↓ on a focused view. Number keys 1–9 follow the custom views' sidebar order. Colors are saved to Google Calendar when the account has granted calendar list access (Settings → Reconnect Google); otherwise they apply in HyperCal only. Imported and subscribed calendars keep their color in HyperCal.
- Saved views that filter calendars and event text. Built-in and custom views share one sidebar list. Replace each layout’s default with your own filtered view on the web; those choices also apply on Android. Clicking a date opens the default day view.
- Light, dark and system themes. Compact mobile calendar, animated swipe navigation, a week grid that fits the screen width, and a swipeable drawer containing your account and views. Android hides the status bar and keeps system navigation available, with no sync footer.
- Command palette and keyboard shortcuts. Arrow keys move by the displayed period; shortcuts pause while typing.
- Public iCalendar URL subscriptions, `webcal://` links and `.ics` snapshot imports, with recurrence support. Imported/subscribed calendars are read-only within HyperCal.
- Read-only offline caching of recently visited ranges. Sync runs on launch, resume, reconnect and every minute while visible; a small top indicator reports progress. Offline changes are not queued.
- Shared views with Google sign-in invitations, per-member calendar contributions and revocable export links.
- Android Back returns popups and other layouts to Month, then closes the app. Desktop navigation can be collapsed.
- Android sign-in through the system browser. OAuth credentials stay on the backend.

HyperCal is an early prototype. It does not yet include attendee management, drag-to-reschedule, series editing or offline edit queues. Shared views support email-bound invitations, contributions from each member’s Google calendars, detail policies and revocable read-only web/iCalendar links. See [sharing behavior and limits](docs/SHARED_VIEWS.md).

### Tags and date details

Create colored tags below the collapsible calendar list, or add them while editing an event. Click a tag name to track it for the current view: only that tag shows an eye icon. Each saved view and each built-in layout remembers its own selection. Its bright top-bar pill shows days (`12d`) or calendar months plus days (`2mo 3d`) until the nearest event; `—` means no upcoming event was found. The countdown checks calendars independently of the displayed period. Google lookups have no future cutoff; subscribed/imported feeds are expanded up to five years ahead. Tagged events are saved on disk in `.data/tagged-events/` with private per-account files. Successful writes update this cache immediately; stale Google list/search responses do not erase just-saved tags. Countdowns return saved values immediately, then refresh Google in the background. The cache survives app/container restarts. Failed lookups retain cached countdowns and expose the refresh status in the pill tooltip.


**Automatic tags can combine several matches (OR).** In a tag's settings choose *Automatic*, then add one or more matches. Each match has a calendar scope (*All calendars*, *Only the selected calendars*, or *All calendars except the selected*), an optional include regex and an optional exclude regex over title, notes and location (case-insensitive, no `/` delimiters, no lookarounds or backreferences). An event gets the tag when **any** match applies; inside one match the calendar scope and include regex must both match and its exclude regex wins. For example, "every event in *School*, or events matching `exam|deadline` in all other calendars" is two matches: *Only School* with no regex, and *All except School* with `exam|deadline`. A tag can have up to 20 matches. Rules saved by earlier versions keep working unchanged as a single match. Matching is shared by event editing, copies, feed and plugin imports, countdowns and the background scan of the next 12 months.

Use the pencil beside a tag to edit its name and color, or the trash icon to delete it after confirmation. Renaming updates event assignments and tracked-view selections; deletion clears those assignments without deleting calendar events. Google metadata changes run in a durable retry queue saved with the account, with pending/error status shown in the sidebar. Read-only sources use the renamed/hidden tag within HyperCal while keeping their provider data read-only.

Saving or deleting a recurring event opens a scope popup: **This event**, **All events**, or **This and following events**. Whole-series changes update the master. Following changes split the series at the occurrence's original scheduled start, preserve finite counts, and keep earlier occurrences unchanged. Existing exceptions after that boundary reset when a new future series is created, as described in the popup. A failed trim rolls back the newly created series.

Tags are stored in Google event extended properties and in HyperCal iCalendar exports as standard `CATEGORIES`; imported `CATEGORIES` are read back. Google's own export does not guarantee conversion of application properties into categories. Calendar creation uses the Google `calendar.calendars` permission. Existing users can reconnect from account settings to grant it; no subscription URL is required to create an empty Google calendar.

Click a date number in day, week or month view for its distance from today and its events. Clicking elsewhere in a month cell still opens the default day view. Double-click an editable event on the web to open its editor directly; single-click opens details. Ctrl/Cmd F or the “Filter visible events” command opens filtering without a permanent search row. Calendars and Tags start collapsed and remember expansion. Mobile months always show six weeks, with a small camera-safe toolbar inset. Keyboard shortcuts and Ctrl/Cmd K remain available.

## Plugins and mobile view settings

Open Calendar settings → Manage plugins on phone or web, or use Plugins in the sidebar. EduPage imports upcoming exams and homework into a chosen Google calendar, with subject/regex exclusions, private server credentials and an isolated browser session. The default trigger is opening or returning to HyperCal; interval schedules and authenticated webhooks are optional. View settings can also be created and edited on phones. [Setup, security boundaries and extension API](docs/plugins.md).

## Quick capture and continuous scrolling

New events use a compact capture dialog (a bottom sheet on phones). Choose the destination calendar from the calendar chip (a native picker on Android) or type `@` to fuzzy-find one, then use the arrow keys and Enter to select it. Only calendars you can write to are offered, and the server rejects creation in any other calendar. Dates such as `tmrw`, `in 2 days`, `mon`, and `11.2` are interpreted before saving; the date chip shows the exact result. Numeric dates use day.month and the next occurrence when no year is supplied. Remove the date chip to keep the phrase as literal title text. **More details** opens times, tags, reminders and other fields. Existing event titles are edited literally. **Repeats** offers every day, week, month or year, or **Custom…** to repeat every N days, months or years (N is a whole number from 1 to 999). Repeats are saved as standard Google Calendar recurrence rules and need a connected Google account. Months or years that lack the start date (for example the 31st, or 29 February) are skipped, as in Google Calendar; timed events keep their local time across daylight-saving changes. Repeat settings can only be chosen when creating an event; editing an existing recurring event changes its occurrences or series as before but does not change its repeat rule.

**Continuous scrolling** is enabled for built-in month/week layouts and new views. Each view has separate **Web** and **Phone** switches in the view editor, also for shared views. Existing saved views inherit their previous preference on both devices; enable it in the web view editor if an older view still pages. Months scroll vertically and settle onto week rows after the gesture ends; weeks scroll horizontally and settle onto individual days without returning to Monday. Nearby events load in the background, with cached ranges shown first. Scrolling keeps working while requests are pending. Horizontal trackpad gestures or phone swipes in continuous month view move one month backward/forward and restore the usual month alignment. The setting also applies to that view on Android and when shared.

### R2D2 provider cache

Google event ranges are cached in `DATA_DIR/google-read-cache` on the persistent server volume for five minutes; calendar lists for one minute. Reopening the app or revisiting a range reuses the same cache, including after a server restart. The cache is isolated by Google account, capped at 512 entries / 64 MiB, and uses private file permissions. Uncached provider reads are limited to four concurrent requests, with a one-minute pause after Google quota errors. Shared-view permission checks still query Google directly.

HyperCal writes invalidate that account’s provider cache before and after the write. The top-bar refresh button clears it explicitly, so external Google edits can be fetched immediately; otherwise they appear after the cache expires. Cached data never bypasses HyperCal sign-in or shared-view access checks.

## Performance

The indexed renderer reuses unchanged rows and columns, and skips repeated event/date parsing. Production benchmarks show 52.4% less render cost across standard day/week/month workloads on desktop and 55.0% in a phone viewport. Continuous month/week gains are larger. These are render benchmarks; physical Android timings remain unverified. [Measurements, limitations and reproduction steps](docs/performance.md).

## Android download

The release APK is a **debug build**, signed consistently across maintainer builds. It can update earlier debug installs signed with that identity. Installation and native behavior have not been tested on every Android device.

Maintainer builds may point at a private backend and require access to its network. Publishing the APK does not make that backend public. To run your own instance, deploy the server and build with your own `HYPERCAL_ANDROID_URL`. Without that variable, Android bundles the web interface for demo use; connecting a real account requires the configured HTTPS backend build.

**Updates:** an APK built with `HYPERCAL_ANDROID_URL` (the CI and maintainer builds) loads the interface from that server, so web/UI changes reach installed apps when the server is deployed; no reinstall is needed unless native code, permissions or the version changes. An APK built without it bundles the interface, so any UI change needs a rebuild and reinstall (or the in-app update once a new versionCode is published).

A first online launch is required before the application shell and calendar ranges can be used offline. Only visited ranges are cached, up to six ranges for 14 days, separately by account. Sign-out clears private device caches.

## Run locally

Requires Node.js 22.13 or later (for built-in SQLite).

```sh
git clone https://github.com/yastrab1/hypercal.git
cd hypercal
npm ci
cp .env.example .env
npm run dev
```

Open **http://localhost:5173**. Demo events work without a Google Cloud project. Vite proxies `/api` and `/auth` to the Node backend on port 3001.

```sh
npm test
npm run build
```

## Command line

Use Node.js 22.13+ and a running HyperCal server with [Google Calendar configured](#connect-google-calendar). From the repository root, run `npm link` to install the `hypercal` command, or run `./cli/hypercal.mjs` directly. The CLI uses the server's HTTP API. Google credentials stay on the server.

```sh
# Omit this for the local backend at http://127.0.0.1:3001.
export HYPERCAL_URL=https://calendar.example.com/hypercal
hypercal login
hypercal calendars
hypercal events list --from 2027-01-01 --to 2027-02-01
hypercal events create --title "Project sync" \
  --start 2027-01-15T10:00:00Z --end 2027-01-15T10:30:00Z --timezone UTC
hypercal events get EVENT_ID
hypercal events update EVENT_ID --location "Room 3"
hypercal events delete EVENT_ID --yes
```

Open the login link in your browser within five minutes. Include the deployment prefix in `HYPERCAL_URL` and use HTTPS for remote servers. The CLI saves a private session cookie per server under `$XDG_CONFIG_HOME/hypercal` (default `~/.config/hypercal`). Run `hypercal logout` to end that session. Commands print JSON to stdout and errors to stderr. Run `hypercal --help` for all options.

Use the `id` from creation or listing in place of `EVENT_ID`. Events and new views use your primary calendar unless you specify `--calendar ID`. Repeat it for lists and views. Lists default to the next seven days. Date-only list bounds are midnight UTC. For an all-day event, use two dates with an exclusive end, such as `--start 2027-01-15 --end 2027-01-16` for January 15. Timed events require a UTC offset or `Z`.

Get, update and delete require a server with `GET /api/events/:id`. Edits and deletions fetch the current Google event and use its ETag to detect conflicting writes. A recurring occurrence defaults to that instance. Use `--scope all` for the whole series or `--scope following` for that occurrence and later ones. Splitting a series resets future exceptions.

```sh
hypercal views add --name "Projects" --layout week --include "Project,sync" --default
hypercal views list
hypercal views default week builtin
hypercal views order week VIEW_ID month             # day|week|month|year, view IDs, shared:ID
hypercal calendars color CALENDAR_ID '#ffb7ce'       # or reset
hypercal settings get
hypercal settings set --notification 15
```

The notification default applies to new events. Use `calendar`, `none` or 0–40320 minutes. Override it per event with `--notification`. Device-local settings such as theme stay in the app.

## Docker and Compose

The multi-stage Docker image builds the web interface and installs production dependencies. Its build context excludes secrets, runtime data and Android signing keys. Node runs without root privileges; Compose keeps `/data` writable while the image filesystem is read-only.

```sh
cp .env.example .env
# Set APP_URL=http://localhost:3791 for a local Docker demo.
# For public HTTPS, set APP_URL to the public URL and COOKIE_SECURE=true.
mkdir -p dist/downloads
docker compose up -d --build
```

The standalone Compose file publishes only `127.0.0.1:3791` and persists accounts, sessions and shared views in the `hypercal-data` volume. Keep Google credentials in the private `.env`; they are passed at runtime. If using `GOOGLE_CREDENTIALS_FILE` instead, mount that JSON file read-only through a local Compose override and set its container path.

For public access through an existing Tailscale host, enable a narrowly scoped Funnel policy and forward an unused supported port, for example:

```sh
tailscale funnel --bg --https=10000 http://127.0.0.1:3791
```

Set `APP_URL` to the resulting HTTPS URL, register its `/auth/google/callback` with Google, and build Android using the same URL. Funnel exposes the application; Google sign-in and sharing permissions still apply. The [unified-stack Compose file and deployment notes](deploy/unified/README.md) document the R2D2 deployment and preserve its existing data and private services.

## Connect Google Calendar

1. Create or select a Google Cloud project and enable the **Google Calendar API**.
2. Configure the OAuth consent screen. If the app is in testing, add the intended Google accounts as test users.
3. Create a **Web application** OAuth client.
4. Add an authorized redirect URI matching your `APP_URL` exactly, followed by `/auth/google/callback`. For local development:

   ```text
   http://localhost:5173/auth/google/callback
   ```

5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the private server `.env`, then restart the server. Alternatively, set `GOOGLE_CREDENTIALS_FILE` to the path of your downloaded client JSON outside the repository.
6. Use **Connect Google** in HyperCal and review Google's consent screen.

Scopes: `openid`, `email`, `calendar.events`, `calendar.calendars`, and `calendar.calendarlist` (needed to save calendar colors to Google; accounts connected before this change keep HyperCal-only colors until they reconnect). Test-mode grants may expire according to Google's policies. Tokens and server sessions are stored under the ignored `.data/` directory with private filesystem permissions. Back that directory up securely. Never commit `.env`, credential files, tokens or cached personal calendar data.

## Self-host

Build the frontend and run the server from the project directory:

```sh
npm ci
npm run build
NODE_ENV=production npm start
```

Production serves the API and `dist/` together. Put it behind an HTTPS reverse proxy and set:

```dotenv
HOST=127.0.0.1
PORT=3001
APP_URL=https://calendar.example.com
TRUST_PROXY=1
COOKIE_SECURE=true
SESSION_SECRET=your-long-random-secret
DATA_DIR=.data
```

Register `https://calendar.example.com/auth/google/callback` with your OAuth client.

### Serving under a path prefix

Set `BASE_PATH` (for example `/hypercal`) when a reverse proxy serves HyperCal below a path and forwards requests **with** the prefix. It is read at runtime; the same build works at the root and under any prefix. Leave it unset or empty to serve at `/` exactly as before.

```dotenv
BASE_PATH=/hypercal
APP_URL=https://calendar.example.com/hypercal
```

With a prefix:

- Every route (pages, static assets, `/api/*`, `/auth/*`, `/download`, `/downloads/*`, health at `${BASE_PATH}/api/health`) is served under it. The server writes `<base href="${BASE_PATH}/">` into `index.html`, so assets, API calls, the service worker and its scope follow it.
- Un-prefixed `GET`/`HEAD` requests redirect (302) to the prefixed path, keeping the query string, so an origin that still forwards `/` lands in the app. Other un-prefixed methods get 404. The bare prefix (`/hypercal`, no trailing slash) serves the app directly.
- `/download`, `/downloads/android-update.json`, `/downloads/hypercal-debug.apk` and plugin webhooks (`/hooks/plugins/:id`) also keep answering un-prefixed without a redirect, for installed Android updaters and previously issued webhook URLs. An un-prefixed `/sw.js` returns a worker that retires any service worker registered by an earlier root deployment.
- `APP_URL` may include the prefix or not; the server appends it when missing. The Google OAuth redirect becomes `${APP_URL}/auth/google/callback` with the prefix, for example `https://calendar.example.com/hypercal/auth/google/callback`. **Add that URI to the Google Cloud OAuth client before switching.**
- The `hypercal.sid` session cookie is scoped to `Path=${BASE_PATH}`. Existing root-path session cookies remain valid; logout clears both.
- Point Android builds at the prefixed URL (`HYPERCAL_ANDROID_URL=https://calendar.example.com/hypercal`). Under a prefix the web app unregisters a service worker left at `/sw.js` by an earlier root deployment. Tailscale Serve is also suitable for a private installation. A systemd user service template is in [deploy/hypercal.service](deploy/hypercal.service); adjust the installation path as needed.

The current file store supports one Node process. Use a database before deploying multiple instances or shared views. Google changes are read on refresh rather than pushed; iCal URL feeds refresh on a five-minute cache. Feed URLs must be public HTTP(S) endpoints; arbitrary private-network fetches and custom authentication headers are not supported.

## Build Android

Requires Java 21 and Android SDK platform 36, with `ANDROID_HOME` configured.

```sh
HYPERCAL_ANDROID_URL=https://calendar.example.com npm run android:build
```

Outputs:

- `android/app/build/outputs/apk/debug/app-debug.apk`
- `artifacts/HyperCal-debug.apk`
- `dist/downloads/hypercal-debug.apk` and its SHA-256 checksum

With an emulator or test device connected, run the native fullscreen regression test (launch, resume, native window bounds and CSS viewport bounds):

```sh
npm run android:sync
cd android
./gradlew :app:connectedDebugAndroidTest
```

The backend directly downloads the latest packaged APK at [`/download`](https://r2d2.tail6caf54.ts.net:10000/download), with `/downloads/hypercal-debug.apk` kept as an alias. Build packaging runs after Capacitor sync so the APK is not recursively bundled into itself.

## CI and releases

Every push to `main` and every pull request runs tests, builds and smoke-tests the Docker image, builds the web app and builds an Android debug APK. Successful pushes to `main` update the **continuous** prerelease and its stable APK download URL. Version tags matching `v*` create versioned releases. Build artifacts are also available from the Actions run.

Repository configuration:

- Optional Actions variable **`HYPERCAL_ANDROID_URL`**: HTTPS backend included in Android builds. This URL is embedded in the APK and is not a secret.
- Optional Actions secret **`ANDROID_DEBUG_KEYSTORE_BASE64`**: persistent Android debug keystore, base64 encoded, for update-compatible maintainer builds. The raw keystore must never be committed. Fork pull requests do not receive this secret and use a temporary debug identity.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Ctrl/Cmd K | Command palette |
| Ctrl/Cmd F or / | Filter events in the current view |
| D / W / M / Y | Default day / week / month / year view |
| ← / →, K / J, P / N | Previous / next displayed period |
| T | Today |
| G | Go to a date |
| C | Create event |
| 1–9 | Saved views |
| / | Search visible events |
| Ctrl/Cmd Enter | Save editor |
| Escape | Close popup, drawer or editor |
| ? | Shortcut reference |

Single-key shortcuts can be disabled in settings. Within form fields and focused calendar grids, local editing/navigation keys take priority.

## Project structure

- `src/`: React UI, calendar layout, filtering, gestures and device cache.
- `server/`: Express API, Google OAuth adapter, private view storage and iCalendar parsing.
- `android/`: Capacitor Android project.
- `scripts/`: offline shell generation and APK packaging.
- `tests/`: calendar boundaries, filter semantics, account isolation, cache behavior and simulated Google API integration.

## License

[MIT](LICENSE). Google Calendar is a Google product; HyperCal is an independent interface and is not affiliated with or endorsed by Google.

Track multiple tags per view by toggling their eye icons in the sidebar. Colored countdowns fill the toolbar from right to left; on phones they occupy the inset beside the camera, with horizontal scrolling for overflow. Existing single-tag selections are preserved.

Android checks for updates on every open/resume and every 15 minutes while running. Failed checks retry after 30 seconds while the app is open. A download that finishes in the background is offered on the next resume. Settings shows the installed version/build at the bottom, alongside a Check for updates button that bypasses both the polling interval and a previous Later choice. A newer APK is downloaded in the background from `/download`, verified against `/downloads/android-update.json`, checked for the same package/signing certificate, then offered for installation. Android requires installation approval and, once, permission to install from HyperCal. “Later” postpones that version for 24 hours. Offline/failed checks leave the app usable. Install v0.10.3 manually once to enable this; older APKs cannot update themselves. Update origin is pinned in native `AppUpdater.java`.

Packaging generates `android-update.json` with version code, byte size and SHA-256. Deploy it together with the APK in `dist/downloads`; CI includes it in GitHub release assets. A mismatched or incomplete deployment is rejected by the updater.

Newly created, imported, subscribed or newly discovered Google calendars are included in all your saved views by default. You can subsequently exclude them in view settings. Existing exclusions are preserved when the initial calendar inventory is established. Shared views retain their explicit sharing permissions.

Calendar settings → Tags manages tag application on web and Android. Each tag defaults to **By event**; **Automatic** combines selected calendars (OR within the selection) with an optional include regex and an optional exclude regex. Calendar and include conditions are ANDed; an exclusion always wins. Empty calendar selection means all calendars. Regexes match title, notes and location case-insensitively using RE2; lookarounds/backreferences are unsupported.

Automatic tags are computed immediately when events are loaded. A bounded background queue writes only tag metadata to writable Google events, preserving other metadata and using etags to protect concurrent edits. Ordinary recurring instances update the master once; differing exceptions are handled separately. Read-only calendars/feed tags remain local and appear in HyperCal exports when sharing permissions allow details. Rules control their automatic tag assignments; switching back to By event retains assignments already saved to events. Up to 12 tags / 1024 metadata bytes per event are supported.

On opening HyperCal and saving rules, a scan of the next 12 months populates the persistent tagged-event cache for countdowns, throttled to once per 15 minutes unless rules change. Loaded dates outside that window are evaluated too. Scrolling never waits for metadata writes. The settings tab shows scan/write failures and queued progress; failed writes retry when rediscovered by the next scan or load. Queues are bounded to 2,000 jobs with at most one Google mutation per second; a restart rebuilds pending work from subsequent scans/loads. No automatic rule is enabled for existing tags by this update.

The automatic-tag calendar picker shows **Other calendars** (shared Google calendars, read-only calendars and iCalendar subscriptions) explicitly, including shared calendars where you have write access. Search by name to find a calendar; there is no nested scroll area hiding the rest of the list.

Imported Google all-day events that report the same start/end date are displayed as one civil day. The adapter repairs the read result and old offline/tag caches without modifying Google source events. Valid single-day and multi-day exclusive ends remain unchanged.

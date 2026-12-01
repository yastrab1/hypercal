// Optional URL path prefix (BASE_PATH), e.g. "/hypercal". Empty means the app
// is served at the origin root exactly as before.

/** Normalizes BASE_PATH to "" or "/segment[/segment...]" without a trailing slash. */
export function normalizeBasePath(raw = "") {
  const value = String(raw).trim().replace(/\/+$/, "");
  if (!value) return "";
  if (!/^(\/[A-Za-z0-9._~-]+)+$/.test(value) || /\/\.\.?(\/|$)/.test(value))
    throw new Error(
      `Invalid BASE_PATH ${JSON.stringify(raw)}: use a path such as /hypercal`,
    );
  return value;
}

/** Public URL of the app including the prefix; APP_URL may already contain it. */
export function publicAppUrl(appUrl, base) {
  if (!base) return appUrl;
  const url = appUrl.replace(/\/+$/, "");
  return new URL(url).pathname.endsWith(base) ? url : url + base;
}

/** Points the built index.html's static <base href="/"> at the prefix. */
export function injectBase(html, base) {
  if (!base) return html;
  return html.replace(/<base href="\/"\s*\/?>/, `<base href="${base}/"/>`);
}

/** Serves the Android update metadata with a prefixed download path. */
export function updateMetadata(json, base) {
  if (!base) return json;
  const metadata = JSON.parse(json);
  if (metadata.download === "/download") metadata.download = `${base}/download`;
  return JSON.stringify(metadata);
}

// Paths kept reachable without the prefix (no redirect): the native Android
// updater uses a fixed origin, fixed paths and refuses redirects, and plugin
// webhooks are POSTed by external services holding previously issued URLs.
const LEGACY = new Set([
  "/download",
  "/downloads/android-update.json",
  "/downloads/hypercal-debug.apk",
]);
function legacyPath(pathname) {
  return LEGACY.has(pathname) || /^\/hooks\/plugins\/[^/]+$/.test(pathname);
}

// Replaces a service worker that an earlier root deployment registered at
// /sw.js: it drops that worker's offline shell (only root-format cache names),
// unregisters itself and reloads open pages so they follow the redirect.
export const RETIRED_ROOT_WORKER = `self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>/^hypercal-shell-[0-9a-f]{12}$/.test(key)).map(key=>caches.delete(key)))).then(()=>self.registration.unregister()).then(()=>self.clients.matchAll({type:'window'})).then(clients=>Promise.all(clients.map(client=>client.navigate(client.url).catch(()=>{}))))));});
`;

/**
 * Strips BASE_PATH from prefixed requests so routes stay prefix-agnostic, and
 * sends un-prefixed GET/HEAD requests to the prefixed path. Other un-prefixed
 * requests get 404 rather than a redirect that would drop their body.
 */
export function basePathMiddleware(base) {
  return (req, res, next) => {
    const index = req.url.indexOf("?");
    const pathname = index < 0 ? req.url : req.url.slice(0, index);
    const search = index < 0 ? "" : req.url.slice(index);
    const read = req.method === "GET" || req.method === "HEAD";
    if (pathname.startsWith(base + "/")) {
      req.url = req.url.slice(base.length);
      return next();
    }
    // The bare prefix serves the app directly rather than redirecting: a
    // service worker left by a root deployment answers redirected navigations
    // with its stale root shell. <base href> keeps relative URLs correct.
    if (pathname === base) {
      if (!read) return res.status(404).json({ error: "Route not found." });
      req.url = "/" + search;
      return next();
    }
    if (legacyPath(pathname)) return next();
    if (pathname === "/sw.js" && read)
      return res
        .type("application/javascript")
        .set("Cache-Control", "no-store")
        .send(RETIRED_ROOT_WORKER);
    if (read) return res.redirect(302, base + req.url);
    res.status(404).json({ error: "Route not found." });
  };
}

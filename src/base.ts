// The server points index.html's <base href> at its BASE_PATH ("/" by default,
// "/hypercal/" under a prefix), so one bundle works at the root or a prefix.
export const basePath = new URL(document.baseURI).pathname.replace(
  /[^/]*$/,
  "",
);
/** Absolute path of an app route, e.g. appPath("api/session"). */
export function appPath(path: string) {
  return basePath + path.replace(/^\/+/, "");
}
/** Public URL of the app without a trailing slash, e.g. https://host/hypercal. */
export const appOrigin = location.origin + basePath.replace(/\/$/, "");

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import {
  normalizeBasePath,
  publicAppUrl,
  injectBase,
  updateMetadata,
} from "../server/base-path.mjs";

const INDEX =
  '<!doctype html><html><head><base href="/"/><link rel="icon" href="favicon.svg"/><script type="module" src="./assets/app.js"></script></head><body></body></html>';
const METADATA = JSON.stringify({
  packageId: "app.hypercal.calendar",
  versionCode: 7,
  versionName: "0.0.7",
  size: 3,
  sha256: "0".repeat(64),
  download: "/download",
});

test("BASE_PATH helpers normalize, prefix URLs and leave root untouched", () => {
  assert.equal(normalizeBasePath(undefined), "");
  assert.equal(normalizeBasePath(""), "");
  assert.equal(normalizeBasePath(" / "), "");
  assert.equal(normalizeBasePath("/hypercal/"), "/hypercal");
  assert.equal(normalizeBasePath("/a/b"), "/a/b");
  for (const bad of ["hypercal", "/a b", "/../x", "/a/./b", '/x"'])
    assert.throws(() => normalizeBasePath(bad));
  assert.equal(
    publicAppUrl("https://h.example:10000", ""),
    "https://h.example:10000",
  );
  assert.equal(
    publicAppUrl("https://h.example:10000", "/hypercal"),
    "https://h.example:10000/hypercal",
  );
  assert.equal(
    publicAppUrl("https://h.example:10000/hypercal/", "/hypercal"),
    "https://h.example:10000/hypercal",
  );
  assert.equal(injectBase(INDEX, ""), INDEX);
  assert.match(injectBase(INDEX, "/hypercal"), /<base href="\/hypercal\/"\/>/);
  assert.equal(updateMetadata(METADATA, ""), METADATA);
  assert.equal(
    JSON.parse(updateMetadata(METADATA, "/hypercal")).download,
    "/hypercal/download",
  );
});

async function startServer(port, env) {
  // A throwaway working directory stands in for the built dist/ so the suite
  // does not depend on `npm run build` and never touches real data.
  const cwd = await mkdtemp(join(tmpdir(), "hypercal-base-"));
  await mkdir(join(cwd, "dist/assets"), { recursive: true });
  await mkdir(join(cwd, "dist/downloads"), { recursive: true });
  await mkdir(join(cwd, "data"));
  await writeFile(join(cwd, "dist/index.html"), INDEX);
  await writeFile(join(cwd, "dist/assets/app.js"), "console.log(1);");
  await writeFile(join(cwd, "dist/sw.js"), "// prefixed worker");
  await writeFile(join(cwd, "dist/downloads/android-update.json"), METADATA);
  await writeFile(join(cwd, "dist/downloads/hypercal-debug.apk"), "apk");
  await writeFile(join(cwd, "package.json"), '{"version":"0.0.7"}');
  const server = spawn(process.execPath, [resolve("server/index.mjs")], {
    cwd,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DATA_DIR: join(cwd, "data"),
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      GOOGLE_CREDENTIALS_FILE: "",
      SESSION_SECRET: "x".repeat(48),
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw new Error("Server failed to start");
    }),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Startup timed out")), 7000).unref(),
    ),
  ]);
  return {
    origin: `http://127.0.0.1:${port}`,
    async stop() {
      server.kill();
      await once(server, "exit");
      await rm(cwd, { recursive: true, force: true });
    },
  };
}
const get = (url, init = {}) => fetch(url, { redirect: "manual", ...init });

test("without BASE_PATH the server keeps serving at the root", async () => {
  const s = await startServer(39741, {
    APP_URL: "http://127.0.0.1:39741",
    BASE_PATH: "",
  });
  try {
    const o = s.origin;
    const index = await get(`${o}/`);
    assert.equal(index.status, 200);
    assert.equal(await index.text(), INDEX);
    assert.equal((await get(`${o}/some/route`)).status, 200);
    assert.equal((await get(`${o}/assets/app.js`)).status, 200);
    assert.equal((await get(`${o}/api/health`)).status, 200);
    const session = await get(`${o}/api/session`);
    assert.equal((await session.json()).appUrl, o);
    assert.match(session.headers.get("set-cookie"), /Path=\/;/);
    assert.equal(
      await (await get(`${o}/downloads/android-update.json`)).text(),
      METADATA,
    );
    assert.equal(await (await get(`${o}/download`)).text(), "apk");
    const auth = await get(`${o}/auth/google`);
    assert.equal(auth.status, 302);
    assert.equal(auth.headers.get("location"), "/?authError=not_configured");
    assert.equal((await get(`${o}/hypercal/`)).status, 200); // SPA fallback
  } finally {
    await s.stop();
  }
});

test("with BASE_PATH routes live under the prefix and root requests redirect", async () => {
  const s = await startServer(39742, {
    APP_URL: "https://cal.example:10000/hypercal",
    BASE_PATH: "/hypercal/",
    ALLOWED_ORIGINS: "https://cal.example:8446",
  });
  try {
    const o = s.origin;
    const index = await get(`${o}/hypercal/`);
    assert.equal(index.status, 200);
    const html = await index.text();
    assert.match(html, /<base href="\/hypercal\/"\/>/);
    assert.doesNotMatch(html, /<base href="\/"/);
    for (const path of [
      "/hypercal",
      "/hypercal?q=1",
      "/hypercal/index.html",
      "/hypercal/some/route",
    ])
      assert.match(
        await (await get(o + path)).text(),
        /<base href="\/hypercal\/"\/>/,
      );
    assert.equal(
      await (await get(`${o}/hypercal/assets/app.js`)).text(),
      "console.log(1);",
    );
    assert.equal(
      await (await get(`${o}/hypercal/sw.js`)).text(),
      "// prefixed worker",
    );
    assert.equal((await get(`${o}/hypercal/api/health`)).status, 200);
    assert.equal((await get(`${o}/hypercal/api/nope`)).status, 404);

    for (const [path, location] of [
      ["/", "/hypercal/"],
      ["/?authError=x&y=1", "/hypercal/?authError=x&y=1"],
      ["/api/health", "/hypercal/api/health"],
      ["/assets/app.js", "/hypercal/assets/app.js"],
      ["//evil.example/x", "/hypercal//evil.example/x"],
    ]) {
      const r = await get(o + path);
      assert.equal(r.status, 302, path);
      assert.equal(r.headers.get("location"), location, path);
    }
    for (const method of ["POST", "PATCH", "DELETE"])
      for (const path of ["/api/views", "/hypercal"]) {
        const r = await get(o + path, { method, body: "{}" });
        assert.equal(r.status, 404, `${method} ${path}`);
      }

    // A root-scoped service worker from before the prefix retires itself.
    const retired = await get(`${o}/sw.js`);
    assert.equal(retired.status, 200);
    assert.match(await retired.text(), /unregister/);

    const session = await get(`${o}/hypercal/api/session`);
    const data = await session.json();
    assert.equal(data.appUrl, "https://cal.example:10000/hypercal");
    const cookie = session.headers.get("set-cookie");
    assert.match(cookie, /Path=\/hypercal;/);
    const sid = cookie.split(";")[0];
    // CSRF and origin checks still apply under the prefix, for both origins.
    for (const origin of [
      "https://cal.example:10000",
      "https://cal.example:8446",
    ]) {
      const r = await get(`${o}/hypercal/api/views`, {
        method: "POST",
        headers: {
          Cookie: sid,
          "X-CSRF-Token": data.csrf,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      assert.equal(r.status, 401, origin);
    }
    const logout = await get(`${o}/hypercal/api/logout`, {
      method: "POST",
      headers: { Cookie: sid, "X-CSRF-Token": data.csrf },
    });
    const cleared = logout.headers.getSetCookie();
    assert(cleared.some((c) => /Path=\/hypercal;/.test(c)));
    assert(cleared.some((c) => /Path=\/;/.test(c)));

    const auth = await get(`${o}/hypercal/auth/google`);
    assert.equal(
      auth.headers.get("location"),
      "/hypercal/?authError=not_configured",
    );

    // Prefixed and fixed legacy update endpoints (the native updater refuses
    // redirects) both serve prefixed metadata and the APK.
    for (const prefix of ["/hypercal", ""]) {
      const meta = await get(`${o}${prefix}/downloads/android-update.json`);
      assert.equal(meta.status, 200, prefix);
      const json = await meta.json();
      assert.equal(json.download, "/hypercal/download");
      assert.equal(json.sha256, "0".repeat(64));
      const apk = await get(`${o}${prefix}/download`);
      assert.equal(apk.status, 200, prefix);
      assert.equal(await apk.text(), "apk");
    }
  } finally {
    await s.stop();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";

async function buildWorker() {
  const cwd = await mkdtemp(join(tmpdir(), "hypercal-sw-"));
  await mkdir(join(cwd, "dist/assets"), { recursive: true });
  await writeFile(join(cwd, "dist/index.html"), "<html></html>");
  await writeFile(join(cwd, "dist/assets/index-a.js"), "");
  await writeFile(join(cwd, "dist/assets/index-a.css"), "");
  execFileSync(process.execPath, [resolve("scripts/build-sw.mjs")], { cwd });
  const source = await readFile(join(cwd, "dist/sw.js"), "utf8");
  await rm(cwd, { recursive: true, force: true });
  return source;
}

// Loads the generated worker as if served from `script` and reports which
// requests it would answer and what it caches.
function loadWorker(source, script) {
  const listeners = {};
  const opened = [];
  const self = {
    location: new URL(script),
    addEventListener: (type, fn) => (listeners[type] = fn),
  };
  const caches = {
    open: async (name) => (
      opened.push(name),
      {
        addAll: async (files) => (opened.files = [...files]),
        match: async () => null,
      }
    ),
    match: async () => null,
  };
  vm.runInNewContext(source, {
    self,
    caches,
    URL,
    Promise,
    Response: {},
    fetch: () => new Promise(() => {}),
  });
  const handles = (url, mode = "no-cors", method = "GET") => {
    let handled = false;
    listeners.fetch({
      request: { url, mode, method },
      respondWith: () => (handled = true),
    });
    return handled;
  };
  const install = async () => {
    let wait;
    listeners.install({ waitUntil: (p) => (wait = p) });
    self.skipWaiting = () => {};
    await wait.catch(() => {});
    return opened;
  };
  return { handles, install };
}

test("service worker stays at the root when served from /sw.js", async () => {
  const sw = loadWorker(await buildWorker(), "https://h.example/sw.js");
  const opened = await sw.install();
  assert.match(opened[0], /^hypercal-shell-[0-9a-f]{12}$/);
  assert.deepEqual(opened.files.slice(0, 2), ["/", "/favicon.svg"]);
  assert(sw.handles("https://h.example/", "navigate"));
  assert(sw.handles("https://h.example/assets/index-a.js"));
  assert(!sw.handles("https://h.example/api/session"));
  assert(!sw.handles("https://h.example/auth/google", "navigate"));
  assert(!sw.handles("https://h.example/download", "navigate"));
  assert(!sw.handles("https://h.example/", "navigate", "POST"));
});

test("service worker under a prefix never captures paths outside it", async () => {
  const sw = loadWorker(
    await buildWorker(),
    "https://h.example/hypercal/sw.js",
  );
  const opened = await sw.install();
  assert.match(opened[0], /^hypercal-shell-hypercal-[0-9a-f]{12}$/);
  assert.deepEqual(opened.files, [
    "/hypercal/",
    "/hypercal/favicon.svg",
    "/hypercal/assets/index-a.css",
    "/hypercal/assets/index-a.js",
  ]);
  assert(sw.handles("https://h.example/hypercal/", "navigate"));
  assert(sw.handles("https://h.example/hypercal/assets/index-a.js"));
  for (const outside of [
    "https://h.example/",
    "https://h.example/slide",
    "https://h.example/slide/x",
    "https://h.example/assets/index-a.js",
    "https://h.example/hypercalx/",
  ])
    assert(!sw.handles(outside, "navigate"), outside);
  for (const excluded of [
    "/hypercal/api/session",
    "/hypercal/auth/google",
    "/hypercal/download",
    "/hypercal/downloads/android-update.json",
  ])
    assert(!sw.handles("https://h.example" + excluded, "navigate"), excluded);
});

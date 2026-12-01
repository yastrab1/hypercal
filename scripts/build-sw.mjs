import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const assets = readdirSync("dist/assets")
  .filter((x) => /\.(js|css)$/.test(x))
  .map((x) => "assets/" + x);
const version = createHash("sha256")
  .update(assets.join("|") + readFileSync("dist/index.html"))
  .digest("hex")
  .slice(0, 12);
// Paths are relative to the worker's own directory (its scope), so the same
// sw.js works at "/" and under a BASE_PATH prefix such as "/hypercal/".
const files = ["", "favicon.svg", ...assets];
writeFileSync(
  "dist/sw.js",
  `const SCOPE=new URL('./',self.location).pathname;const PREFIX='hypercal-shell-'+(SCOPE==='/'?'':SCOPE.slice(1,-1).replace(/[^A-Za-z0-9]/g,'_')+'-');const NAME=PREFIX+'${version}';const FILES=${JSON.stringify(files)}.map(file=>SCOPE+file);
self.addEventListener('install',event=>{event.waitUntil(caches.open(NAME).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&/^[0-9a-f]{12}$/.test(key.slice(PREFIX.length))).slice(0,-2).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(SCOPE))return;const path=url.pathname.slice(SCOPE.length);if(path.startsWith('api/')||path.startsWith('auth/')||path==='download'||path.startsWith('downloads/'))return;
if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).then(response=>response.ok?response:Promise.reject()).catch(()=>caches.open(NAME).then(cache=>cache.match(SCOPE)).then(response=>response||Response.error())));return;}
if(path.startsWith('assets/')||path==='favicon.svg')event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));});
`,
);
console.log(
  `Offline shell ${version}: ${files.length} assets; API responses are never service-worker cached.`,
);

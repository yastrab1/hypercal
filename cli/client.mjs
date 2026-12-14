import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export async function connect(command) {
  const url = new URL(process.env.HYPERCAL_URL || "http://127.0.0.1:3001");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Set HYPERCAL_URL to the HTTP(S) base URL of HyperCal.");
  const base = url.href.replace(/\/+$/, "");
  const dir = join(
    process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
    "hypercal",
  );
  // Include the path prefix so two apps on the same host never share a cookie.
  const key = createHash("sha256").update(base).digest("hex");
  const file = join(dir, key + ".session");
  let cookie, session;

  async function request(path, method = "GET", data) {
    const headers = { Accept: "application/json" };
    if (cookie) headers.Cookie = cookie;
    if (method !== "GET") {
      headers["X-CSRF-Token"] = session.csrf;
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(base + "/api/" + path, {
      method,
      headers,
      body: JSON.stringify(data),
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    }).catch((error) => {
      throw new Error(
        `Cannot reach ${base}: ${error.cause?.message || error.message}`,
      );
    });
    if (response.status >= 300 && response.status < 400)
      throw new Error(
        "HyperCal redirected the request. Check HYPERCAL_URL including the path prefix.",
      );
    const body = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(
        `HTTP ${response.status}: ${body?.error || response.statusText}`,
      );
    if (body === null)
      throw new Error("Expected JSON from HyperCal. Check HYPERCAL_URL.");
    const sid = response.headers
      .getSetCookie()
      .find((s) => s.startsWith("hypercal.sid="));
    if (sid) cookie = sid.split(";")[0];
    return body;
  }

  if (command !== "login") {
    try {
      cookie = await readFile(file, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      throw new Error(`Run hypercal login for ${base} first.`);
    }
  }

  session = await request("session");
  if (!session.csrf || !cookie)
    throw new Error(
      "Missing session cookie or CSRF token. Check HYPERCAL_URL and server cookie settings.",
    );

  if (command === "login") {
    const { url } = await request("native-auth/start", "POST", {});
    console.error(`Open this link to sign in within five minutes:\n${url}`);
    const deadline = Date.now() + 300000;
    while (true) {
      await sleep(2000);
      if (Date.now() > deadline)
        throw new Error("Sign-in timed out. Run hypercal login again.");
      if ((await request("native-auth/claim", "POST", {})).connected) break;
    }
    // Claim regenerates the session. Verify the replacement cookie before saving.
    session = await request("session");
    if (session.connected) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const tmp = file + "." + randomUUID();
      await writeFile(tmp, cookie, { mode: 0o600, flag: "wx" });
      await rename(tmp, file);
    }
  }

  if (command === "logout") {
    if (session.connected) await request("logout", "POST", {});
    await rm(file, { force: true });
  } else if (!session.connected)
    throw new Error("Session expired. Run hypercal login again.");
  return { request, session };
}

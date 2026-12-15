import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("calendar colors: subscriptions keep a color, Google overrides reset", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hypercal-order-"));
  process.env.DATA_DIR = dir;
  const { upsertAccount, getAccount, setCalendarColor } =
    await import("../server/store.mjs");
  try {
    upsertAccount("alice", {
      views: [],
      subscriptions: [{ id: "feed", color: "#0b8043" }],
    });
    assert.equal(setCalendarColor("alice", "feed", "#ffb7ce"), true);
    assert.equal(getAccount("alice").subscriptions[0].color, "#ffb7ce");
    assert.equal(setCalendarColor("alice", "feed", null), false);
    assert.equal(getAccount("alice").subscriptions[0].color, "#ffb7ce");

    setCalendarColor("alice", "work@example.test", "#123456");
    assert.deepEqual(getAccount("alice").calendarColors, {
      "work@example.test": "#123456",
    });
    setCalendarColor("alice", "work@example.test", null);
    assert.deepEqual(getAccount("alice").calendarColors, {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

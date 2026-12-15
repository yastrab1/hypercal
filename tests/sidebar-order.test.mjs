import test from "node:test";
import assert from "node:assert/strict";
import {
  moveKey,
  orderSidebar,
  sidebarKeyPattern,
} from "../src/sidebar-order.mjs";

const defaults = [
  "layout:day",
  "layout:week",
  "layout:month",
  "layout:year",
  "view:a",
  "view:b",
  "shared:s",
];

test("saved order applies to layouts, views and shared views alike", () => {
  assert.deepEqual(
    orderSidebar(defaults, [
      "view:b",
      "layout:month",
      "shared:s",
      "layout:day",
      "view:a",
      "layout:week",
      "layout:year",
    ]),
    [
      "view:b",
      "layout:month",
      "shared:s",
      "layout:day",
      "view:a",
      "layout:week",
      "layout:year",
    ],
  );
  assert.deepEqual(orderSidebar(defaults, []), defaults);
});

test("unsaved items follow their default neighbour; stale entries are ignored", () => {
  // view:b is new: it lands after view:a wherever view:a was moved.
  assert.deepEqual(
    orderSidebar(defaults, [
      "view:a",
      "layout:day",
      "layout:week",
      "layout:month",
      "layout:year",
      "shared:s",
      "view:deleted",
    ]),
    [
      "view:a",
      "view:b",
      "layout:day",
      "layout:week",
      "layout:month",
      "layout:year",
      "shared:s",
    ],
  );
});

test("moveKey and key validation", () => {
  assert.deepEqual(moveKey(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveKey(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  for (const ok of ["layout:week", "view:3f2a", "shared:x-1"])
    assert.match(ok, sidebarKeyPattern);
  for (const bad of ["layout:decade", "view:", "plugins", "view:a b"])
    assert.doesNotMatch(bad, sidebarKeyPattern);
});

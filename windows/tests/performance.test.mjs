// The Performance tab (src/views/performance.ts): chip names short enough for a gauge.

import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeDom } from "./fakedom.mjs";

installFakeDom();
const { shortChipName } = await import("../src/views/performance.ts");

test("chip names lose the brand words a gauge has no room for", () => {
  assert.equal(shortChipName("AMD Ryzen 7 5800H with Radeon Graphics"), "Ryzen 7 5800H");
  assert.equal(shortChipName("NVIDIA GeForce RTX 4060 Laptop GPU"), "RTX 4060");
  assert.equal(shortChipName("Intel(R) Core(TM) i7-1165G7 @ 2.80GHz"), "i7-1165G7");
  assert.equal(shortChipName("12th Gen Intel(R) Core(TM) i5-12400F"), "12th Gen i5-12400F");
  assert.equal(shortChipName("Apple M2"), "Apple M2");
});

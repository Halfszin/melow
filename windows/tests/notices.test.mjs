// The notification history (src/core/notices.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { NOTICES_MAX, remember } from "../src/core/notices.ts";

const n = (body) => ({ app: "WhatsApp", title: "Erika", body });

test("newest first, at most NOTICES_MAX", () => {
  let list = [];
  for (let i = 0; i < NOTICES_MAX + 5; i++) list = remember(list, n(`m${i}`), i * 10_000);
  assert.equal(list.length, NOTICES_MAX);
  assert.equal(list[0].body, `m${NOTICES_MAX + 4}`);
});

test("the same notice twice in a row is kept once, unless it comes back later", () => {
  let list = remember([], n("oi"), 1000);
  list = remember(list, n("oi"), 2000);
  assert.equal(list.length, 1);
  list = remember(list, n("oi"), 9000);
  assert.equal(list.length, 2);
});

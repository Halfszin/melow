// The closed island (src/core/closed.ts): what stays at the top of the screen
// once the island is folded, where a Mac has its notch.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BATTERY_W, CLOSED_ISLANDS, heat, CLOSED_MAX_W, CLOSED_MIN_W, CLOSED_PAD, batterySvg, closedContent, closedIsland, closedWidth,
} from "../src/core/closed.ts";

const NOW = new Date(2026, 10, 2, 20, 28);
const input = (over = {}) => ({ now: NOW, locale: "en-GB", planUsage: null, music: null, ...over });

test("an unknown or missing choice reads as Maru, the Mac's own look", () => {
  assert.equal(closedIsland(undefined), "maru");
  assert.equal(closedIsland("sparkles"), "maru");
  for (const style of CLOSED_ISLANDS) assert.equal(closedIsland(style), style);
});

test("Maru, the empty island and no island show no line", () => {
  for (const style of ["maru", "empty", "hidden"]) assert.equal(closedContent(style, input()), null);
});

test("the time, and the date with it", () => {
  assert.deepEqual(closedContent("time", input()), { text: "20:28", dot: null, note: false });
  const both = closedContent("datetime", input());
  assert.match(both.text, /2 Nov/);
  assert.match(both.text, /20:28$/);
});

test("Claude's usage with its colour, the time while there are no numbers yet", () => {
  assert.equal(closedContent("claude", input()).text, "20:28");
  const planUsage = {
    fiveHour: { usedPct: 48, resetsAt: NOW.getTime() + 3_600_000 },
    sevenDay: { usedPct: 20, resetsAt: NOW.getTime() + 86_400_000 },
    updatedAt: NOW.getTime(),
  };
  const shown = closedContent("claude", input({ planUsage }));
  assert.equal(shown.text, "Claude 48%");
  assert.equal(shown.dot, "#22C55E");
});

test("what plays, with its note; the time when nothing plays", () => {
  assert.equal(closedContent("music", input()).text, "20:28");
  const shown = closedContent("music", input({ music: { title: "Midnight City", artist: "M83" } }));
  assert.deepEqual(shown, { text: "Midnight City · M83", dot: null, note: true });
  assert.equal(closedContent("music", input({ music: { title: "Intro", artist: "" } })).text, "Intro");
});

test("the island is as wide as its line, within bounds", () => {
  assert.equal(closedWidth(0), CLOSED_MIN_W);
  assert.equal(closedWidth(Number.NaN), CLOSED_MIN_W);
  assert.equal(closedWidth(100), 100 + CLOSED_PAD * 2);
  assert.equal(closedWidth(100, 12), 112 + CLOSED_PAD * 2);
  assert.equal(closedWidth(5000), CLOSED_MAX_W);
});

test("the battery is a coloured dot in every closed island but the hidden one", () => {
  const battery = { pct: 82.4, charging: false };
  assert.deepEqual(closedContent("maru", input({ battery })), { text: "", dot: null, note: false, battery: "#34d399", level: 82, charging: false });
  assert.deepEqual(closedContent("time", input({ battery })), { text: "20:28", dot: null, note: false, battery: "#34d399", level: 82, charging: false });
  assert.equal(closedContent("hidden", input({ battery })), null);
  assert.equal(closedContent("maru", input()), null, "no battery to read: Maru alone, as before");
});

test("green above half or charging, amber down to 20 %, red below", () => {
  const dot = (pct, charging = false) => closedContent("empty", input({ battery: { pct, charging } })).battery;
  assert.equal(dot(51), "#34d399");
  assert.equal(dot(45), "#f5a524");
  assert.equal(dot(21), "#f5a524");
  assert.equal(dot(20), "#f4505e");
  assert.equal(dot(10, true), "#34d399");
  assert.equal(closedContent("empty", input({ battery: { pct: 10, charging: true } })).charging, true);
});

test("the battery's two looks: a dot ringed while charging, a ring that empties with a bolt", () => {
  const dot = batterySvg("dot", "#34d399", 80, false);
  assert.match(dot, new RegExp(`width="${BATTERY_W}"`));
  assert.equal((dot.match(/<circle/g) ?? []).length, 1);
  assert.equal((batterySvg("dot", "#34d399", 80, true).match(/<circle/g) ?? []).length, 2);
  const full = 2 * Math.PI * 5.4;
  assert.match(batterySvg("ring", "#f5a524", 50, false), new RegExp(`stroke-dasharray="${(full / 2).toFixed(2)} `));
  assert.doesNotMatch(batterySvg("ring", "#f5a524", 50, false), /<path/);
  assert.match(batterySvg("ring", "#34d399", 50, true), /<path/);
});

test("the closed island warns when the CPU reaches 90 °C or the GPU 85 °C", () => {
  assert.equal(heat(89, 84), null);
  assert.equal(heat(90.4, null), 90);
  assert.equal(heat(70, 86), 86);
  assert.equal(heat(95, 88), 95);
  assert.equal(heat(null, undefined), null);
  assert.deepEqual(closedContent("maru", input({ heat: 92 })), { text: "🌡 92°C", dot: null, note: false, alert: true });
  const withBattery = closedContent("time", input({ heat: 92, battery: { pct: 60, charging: false } }));
  assert.equal(withBattery.text, "🌡 92°C");
  assert.equal(withBattery.battery, "#34d399");
});

test("an empty ring draws no arc at all (a round cap would leave a dot)", () => {
  assert.equal((batterySvg("ring", "#f4505e", 0, false).match(/<circle/g) ?? []).length, 1);
  assert.equal((batterySvg("ring", "#f4505e", 2, false).match(/<circle/g) ?? []).length, 2);
});

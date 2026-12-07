// The closed island: what stays at the top of the screen once the island is
// folded all the way, where a Mac has its notch. A PC has no notch to hide
// behind, so instead of vanishing (which left nothing to find it by) the
// island keeps a small black shape there, with one thing in it: Maru (what a
// Mac shows on a screen without a notch), the time, the date and the time, the
// Claude plan's usage, what plays, or nothing at all.
// "hidden" keeps the old behaviour: nothing shows, the top edge wakes it.
// No DOM here: the island draws what this returns.

import { dominantPct, planColor, type PlanUsage } from "./plan";

export type ClosedIsland = "maru" | "time" | "datetime" | "claude" | "music" | "empty" | "hidden";

export const CLOSED_ISLANDS: readonly ClosedIsland[] = ["maru", "time", "datetime", "claude", "music", "empty", "hidden"];

/** A value this build doesn't know (written by a newer one) reads as the default. */
export function closedIsland(value: unknown): ClosedIsland {
  return CLOSED_ISLANDS.includes(value as ClosedIsland) ? (value as ClosedIsland) : "maru";
}

/** The closed island's size where there is nothing but Maru, in CSS px: the
 *  Mac's resting island on a screen without a notch (IslandScreenGeometry). */
export const CLOSED_H = 24;
export const CLOSED_MIN_W = 80;
/** Maru in it, as on that Mac: centred, a little smaller than the island is tall. */
export const CLOSED_BOT_D = 18;
/** Widest: a long song title is cut, the island doesn't run across the screen. */
export const CLOSED_MAX_W = 280;
/** Room on each side of the text. */
export const CLOSED_PAD = 16;

export interface ClosedContent {
  text: string;
  /** A coloured dot before the text (the plan's gauge colour). */
  dot: string | null;
  /** A note before the text (what plays). */
  note: boolean;
  /** A warning (the PC runs hot): the text turns red. */
  alert?: boolean;
  /** The battery after the text: its colour, its level (0–100) and whether it charges. */
  battery?: string;
  level?: number;
  charging?: boolean;
}

/** How the battery shows: a coloured dot, or a ring that empties (Settings → General). */
export type BatteryStyle = "dot" | "ring";

/** The battery's square, in CSS px: the same for both styles, so switching never resizes the island. */
export const BATTERY_W = 14;

/**
 * The battery as an SVG, BATTERY_W square. "dot": a coloured dot, ringed while
 * charging. "ring": an arc that empties as the charge goes down, a bolt inside
 * while charging.
 */
export function batterySvg(style: BatteryStyle, color: string, level: number, charging: boolean): string {
  const s = BATTERY_W;
  const c = s / 2;
  const bolt = (k: number, fill: string) =>
    `<path fill="${fill}" d="M${c + 0.6 * k} ${c - 3.6 * k}L${c - 2.2 * k} ${c + 0.6 * k}H${c - 0.1 * k}L${c - 0.7 * k} ${c + 3.6 * k}L${c + 2.2 * k} ${c - 0.7 * k}H${c + 0.1 * k}Z"/>`;
  let body: string;
  if (style === "ring") {
    const r = 5.4;
    const len = 2 * Math.PI * r;
    const on = (len * Math.max(0, Math.min(100, level))) / 100;
    body = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2.2"/>`
      // A round cap draws a dot even at 0: no arc below half a pixel.
      + (on < 0.5 ? "" : `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"`
      + ` stroke-dasharray="${on.toFixed(2)} ${len.toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>`)
      + (charging ? bolt(1.15, color) : "");
  } else {
    body = `<circle cx="${c}" cy="${c}" r="3.4" fill="${color}"/>`
      + (charging ? `<circle cx="${c}" cy="${c}" r="5.9" fill="none" stroke="${color}" stroke-opacity="0.45" stroke-width="1.2"/>` : "");
  }
  return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true">${body}</svg>`;
}

export interface ClosedInputs {
  now: Date;
  /** The interface's language, for the date and the time. */
  locale?: string;
  planUsage: PlanUsage | null;
  /** The song playing, if one plays on a declared music pill. */
  music: { title: string; artist: string } | null;
  /** The battery, shown in every closed island but "hidden" (null: none, or turned off). */
  battery?: { pct: number; charging: boolean } | null;
  /** The hottest of the CPU and the GPU, °C, when one runs hot (see `heat`): it takes the line. */
  heat?: number | null;
}

/** The CPU at 90 °C or the GPU at 85 °C: the closed island warns. */
export const CPU_HOT = 90;
export const GPU_HOT = 85;

/** The temperature to warn about, or null while nothing runs hot. */
export function heat(cpuTemp: number | null | undefined, gpuTemp: number | null | undefined): number | null {
  const hot = [cpuTemp != null && cpuTemp >= CPU_HOT ? cpuTemp : null, gpuTemp != null && gpuTemp >= GPU_HOT ? gpuTemp : null]
    .filter((t): t is number => t != null);
  return hot.length ? Math.round(Math.max(...hot)) : null;
}

/** The battery's dot: green above half or while charging, amber down to 20 %, red below. */
export const BATTERY_LOW = 20;
export function batteryColor(pct: number, charging: boolean): string {
  if (charging || pct > 50) return "#34d399";
  return pct > BATTERY_LOW ? "#f5a524" : "#f4505e";
}

function time(now: Date, locale?: string): string {
  return now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/**
 * What the closed island shows, or null when it shows nothing (the empty
 * shape, or no island at all). The Claude usage and the music fall back to
 * the time while there is nothing to show, so the island is never blank by
 * surprise.
 */
export function closedContent(style: ClosedIsland, input: ClosedInputs): ClosedContent | null {
  if (style === "hidden") return null;
  const b = input.battery;
  const hot = input.heat != null ? { text: `🌡 ${input.heat}°C`, dot: null, note: false, alert: true } : null;
  if (!b) return hot ?? content(style, input);
  // A dot, not a number: the colour says enough at a glance.
  const level = Math.max(0, Math.min(100, Math.round(b.pct)));
  const c = hot ?? content(style, input) ?? { text: "", dot: null, note: false };
  return { ...c, battery: batteryColor(level, b.charging), level, charging: b.charging };
}

function content(style: ClosedIsland, input: ClosedInputs): ClosedContent | null {
  const plain = (text: string): ClosedContent => ({ text, dot: null, note: false });
  switch (style) {
    case "hidden":
    case "empty":
    case "maru":
      return null;
    case "time":
      return plain(time(input.now, input.locale));
    case "datetime": {
      const date = input.now.toLocaleDateString(input.locale, { weekday: "short", day: "numeric", month: "short" });
      return plain(`${date}  ${time(input.now, input.locale)}`);
    }
    case "claude": {
      const pct = dominantPct(input.planUsage, input.now.getTime());
      if (pct == null) return plain(time(input.now, input.locale));
      return { text: `Claude ${Math.round(pct)}%`, dot: planColor(pct), note: false };
    }
    case "music": {
      const m = input.music;
      if (!m || !m.title) return plain(time(input.now, input.locale));
      return { text: m.artist ? `${m.title} · ${m.artist}` : m.title, dot: null, note: true };
    }
  }
}

/** The closed island's width for a text `textWidth` px wide (0 for none). */
export function closedWidth(textWidth: number, extras = 0): number {
  if (!(textWidth > 0)) return CLOSED_MIN_W;
  const w = Math.ceil(textWidth + extras + CLOSED_PAD * 2);
  return Math.max(CLOSED_MIN_W, Math.min(CLOSED_MAX_W, w));
}

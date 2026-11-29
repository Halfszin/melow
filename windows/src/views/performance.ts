// The Performance tab: CPU, GPU, RAM and temperature as four rings, from what
// src-tauri/src/sysmon.rs sends every 3 s. Green up to 60 %, amber up to 85 %,
// red above. GPU and temperature show only when this computer gives them. Maru on the left.

import { h } from "./dom";
import { washRGBA } from "../core/layout";
import { State } from "../core/state";
import { CPU_HOT } from "../core/closed";
import type { ViewHost } from "./views";
import { language, t } from "../i18n/i18n";

/** What sysmon.rs sends as `system-stats`. */
export interface SystemStats {
  cpu: number;
  cpuName: string;
  ramUsed: number;
  ramTotal: number;
  cpuTemp: number | null;
  gpu: number | null;
  gpuTemp: number | null;
  gpuName: string | null;
}

/** "AMD Ryzen 7 5800H with Radeon Graphics" → "Ryzen 7 5800H", "NVIDIA GeForce RTX 4060 Laptop GPU" → "RTX 4060". */
export function shortChipName(name: string): string {
  return name
    .replace(/\((R|TM)\)/gi, "")
    .replace(/\b(AMD|Intel|NVIDIA|GeForce|Core|Processor|CPU|Laptop GPU|GPU)\b/gi, "")
    .replace(/\bwith Radeon Graphics\b/gi, "")
    .replace(/@.*$/, "")
    .replace(/\d+-Core/gi, "")
    .replace(/\s+/g, " ")
    .trim() || name;
}

const color = (f: number) => (f < 0.6 ? "#34d399" : f < 0.85 ? "#f5a524" : "#f4505e");
const GB = 1024 ** 3;

function ring(f: number | null): string {
  const r = 16, w = 3.6, s = (r + w) * 2, c = s / 2, len = 2 * Math.PI * r;
  const on = f == null ? 0 : len * Math.max(0, Math.min(1, f));
  return `<svg width="${s}" height="${s}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="${w}"/>`
    + (f == null ? "" : `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color(f)}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${on.toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 ${c} ${c})"/>`)
    + "</svg>";
}

function gauge() {
  const svg = h("div", { class: "perf-ring" });
  const value = h("div", { class: "perf-value" });
  const label = h("div", { class: "perf-label" });
  const sub = h("div", { class: "perf-sub" });
  const el = h("div", { class: "perf-gauge" }, svg, h("div", { class: "perf-text" }, value, label, sub));
  let drawn = "";
  return {
    el,
    set(f: number | null, v: string, l: string, s: string) {
      const key = `${f?.toFixed(2)}|${v}|${l}|${s}`;
      if (key === drawn) return;
      drawn = key;
      svg.innerHTML = ring(f);
      value.textContent = v;
      label.textContent = l;
      sub.textContent = s;
      sub.title = s;
    },
  };
}

export function buildPerformance(): ViewHost {
  const cpu = gauge(), gpu = gauge(), ram = gauge(), temp = gauge();
  const grid = h("div", { class: "perf-grid" }, cpu.el, gpu.el, ram.el, temp.el);
  const stack = h("div", { class: "stack" }, grid);
  stack.style.padding = "4px 14px 4px 104px";
  const card = h("div", { class: "card wash" }, stack);
  card.style.setProperty("--wash", washRGBA("indigo"));
  const el = h("div", { class: "view" }, card);

  return {
    el,
    sync() {
      const s = State.system;
      const dash = "—";
      if (!s) {
        for (const g of [cpu, gpu, ram, temp]) g.set(null, dash, "", t("Reading…"));
        return;
      }
      // GPU and temperature only when this computer gives them; the rest share the room.
      gpu.el.style.display = s.gpu == null ? "none" : "";
      temp.el.style.display = s.cpuTemp == null ? "none" : "";
      grid.style.gridTemplateColumns = `repeat(${2 + (s.gpu == null ? 0 : 1) + (s.cpuTemp == null ? 0 : 1)}, minmax(0, 1fr))`;
      cpu.set(s.cpu / 100, `${Math.round(s.cpu)}%`, "CPU", shortChipName(s.cpuName));
      gpu.set(
        s.gpu == null ? null : s.gpu / 100,
        s.gpu == null ? dash : `${Math.round(s.gpu)}%`,
        "GPU",
        `${shortChipName(s.gpuName ?? "")}${s.gpuTemp != null ? ` · ${Math.round(s.gpuTemp)}°C` : ""}`,
      );
      const used = s.ramUsed / GB, total = s.ramTotal / GB;
      const gb = used.toLocaleString(language(), { maximumFractionDigits: 1, minimumFractionDigits: 1 });
      ram.set(total ? used / total : null, `${gb} GB`, "RAM", t("of {total} GB", { total: total.toFixed(0) }));
      temp.set(
        s.cpuTemp == null ? null : s.cpuTemp / CPU_HOT,
        s.cpuTemp == null ? dash : `${Math.round(s.cpuTemp)}°C`,
        t("Temperature"),
        "CPU",
      );
    },
  };
}

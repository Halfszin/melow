// Maru in full screen: an orb that follows what he is doing, the chat, today's
// weather and headlines. Weather asks Open-Meteo only once a city is typed, and
// headlines ask Google News only after the button is clicked. The first time it
// opens each day, Maru says good morning: weather, today's reminders and the top
// headline, in the system's voice. A question no AI can answer gets Wikipedia's
// summary instead.

import { invoke } from "@tauri-apps/api/core";
import { Bridge, onEvent } from "../core/bridge";
import { localCommand } from "../core/commands";
import { loadReminders } from "../core/reminders";
import { N_, language, resolveLanguage, setLanguage, systemLanguages, t } from "../i18n/i18n";
import { renderMarkdown } from "../views/markdown";

type Phase = "idle" | "listening" | "thinking" | "speaking";
interface Weather { city: string; temp: number; feels: number; max: number; min: number; rain: number; code: number }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LOOK: Record<Phase, { color: string; speed: number; pulse: number; label: string }> = {
  idle: { color: "255,170,130", speed: 0.12, pulse: 0.015, label: N_("Online") },
  listening: { color: "130,235,170", speed: 0.25, pulse: 0.06, label: N_("Listening") },
  thinking: { color: "190,160,255", speed: 0.9, pulse: 0.03, label: N_("Thinking") },
  speaking: { color: "255,140,110", speed: 0.35, pulse: 0.1, label: N_("Speaking") },
};
let phase: Phase = "idle";
let weather: Weather | null = null;
let news: string[] = [];
let playing: HTMLAudioElement | null = null;
let frame = 0;

// Points spread evenly on a sphere (golden angle).
const POINTS = Array.from({ length: 900 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 900;
  const r = Math.sqrt(1 - y * y);
  return { x: Math.cos(i * 2.39996) * r, y, z: Math.sin(i * 2.39996) * r };
});

let angle = 0;
let last = 0;
function draw(now: number) {
  const canvas = $<HTMLCanvasElement>("orb");
  const g = canvas.getContext("2d")!;
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  const look = LOOK[phase];
  angle += Math.min(now - last, 50) * 0.001 * look.speed;
  last = now;
  const radius = Math.min(innerWidth, innerHeight) * 0.3 * (1 + Math.sin(now / 160) * look.pulse);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  g.clearRect(0, 0, canvas.width, canvas.height);
  const glow = g.createRadialGradient(innerWidth / 2, innerHeight / 2, 0, innerWidth / 2, innerHeight / 2, radius);
  glow.addColorStop(0, `rgba(${look.color},0.35)`);
  glow.addColorStop(1, `rgba(${look.color},0)`);
  g.fillStyle = glow;
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (const p of POINTS) {
    const x = p.x * cos + p.z * sin;
    const z = p.z * cos - p.x * sin;
    g.fillStyle = `rgba(${look.color},${0.25 + (z + 1) * 0.35})`;
    g.fillRect(innerWidth / 2 + x * radius, innerHeight / 2 + p.y * radius, 2.2 + z, 2.2 + z);
  }
  frame = requestAnimationFrame(draw);
}

function setPhase(next: Phase) {
  phase = next;
  $("state").textContent = t(LOOK[next].label);
}

function list(id: string, lines: string[]) {
  $(id).replaceChildren(...lines.map((line) => Object.assign(document.createElement("li"), { textContent: line })));
}

function drawReminders() {
  const lines = loadReminders().map((r) =>
    `${new Date(r.at).toLocaleString(language(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${r.text}`);
  list("reminders", lines.length ? lines : [t("No reminders")]);
}

const sky = (code: number) =>
  code === 0 ? "☀️" : code <= 3 ? "⛅" : code <= 48 ? "🌫️" : code >= 95 ? "⛈️" : code >= 71 && code <= 77 ? "❄️" : "🌧️";

async function showWeather() {
  const city = localStorage.getItem("maru.city");
  if (!city) return;
  try {
    const w = (weather = await invoke<Weather>("screen_weather", { city, lang: language() }));
    const big = Object.assign(document.createElement("div"), { className: "big", textContent: `${sky(w.code)} ${Math.round(w.temp)}°` });
    const rest = Object.assign(document.createElement("div"), {
      textContent: `${w.city} · ${Math.round(w.min)}° / ${Math.round(w.max)}° · ${t("Feels like")} ${Math.round(w.feels)}° · 💧 ${w.rain}%`,
    });
    $("weather").replaceChildren(big, rest);
  } catch {
    $("weather").textContent = t("Couldn't load it");
  }
}

async function showNews() {
  if (!localStorage.getItem("maru.news")) return;
  $("news-on").hidden = true;
  try {
    list("news", (news = await invoke<string[]>("screen_news")));
  } catch {
    list("news", [t("Couldn't load it")]);
  }
}

async function ask(query: string) {
  $("answer-card").hidden = false;
  $("question").textContent = query;
  $("answer").textContent = "";
  setPhase("thinking");
  try {
    const text = (await localCommand(query)) ?? (await Bridge.chatSend(query, null)).text;
    renderMarkdown($("answer"), text);
  } catch (err) {
    // No AI answered: Wikipedia's summary instead, else why there was no answer.
    try {
      renderMarkdown($("answer"), await invoke<string>("screen_search", { query, lang: language() }));
    } catch {
      $("answer").textContent = String(err).replace(/^Error:\s*/, "");
    }
  }
  setPhase("idle");
  drawReminders();
}

const greeting = () => {
  const hour = new Date().getHours();
  return t(hour < 12 ? N_("Good morning") : hour < 18 ? N_("Good afternoon") : N_("Good evening"));
};

/** The voice chosen in the settings: ElevenLabs, or the system's voice in the interface language. */
async function say(text: string) {
  const [output, audio] = await invoke<[string, string | null]>("voice_for_screen", { text }).catch(() => ["system", null]);
  if (output === "off") return;
  if (audio) {
    const mp3 = new Audio(URL.createObjectURL(new Blob([Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))], { type: "audio/mpeg" })));
    playing = mp3;
    const ended = new Promise<void>((resolve) => {
      mp3.onended = () => resolve();
      mp3.onerror = () => resolve();
      mp3.onpause = () => resolve();
    });
    if (await mp3.play().then(() => true, () => false)) return ended;
  }
  const synth = window.speechSynthesis;
  if (synth && synth.getVoices().length === 0) {
    await new Promise((r) => {
      synth.addEventListener("voiceschanged", r, { once: true });
      setTimeout(r, 600);
    });
  }
  const lang = language();
  const voices = synth?.getVoices() ?? [];
  const voice = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase())
    ?? voices.find((v) => v.lang.toLowerCase().startsWith(lang.split("-")[0].toLowerCase()));
  if (!synth || !voice) {
    await invoke("voice_say_native", { text, lang }).catch(() => {});
    return;
  }
  await new Promise<void>((resolve) => {
    const u = Object.assign(new SpeechSynthesisUtterance(text), { voice, lang: voice.lang, onend: resolve, onerror: resolve });
    synth.cancel();
    synth.speak(u);
  });
}

/** Good morning: the weather, today's reminders and the top headline, shown and said. */
async function briefing() {
  const [name] = await Promise.all([invoke<string | null>("screen_name").catch(() => null), showWeather(), showNews()]);
  drawReminders();
  const hello = `${greeting()}${name ? `, ${name}` : ""}!`;
  const parts = [hello];
  if (weather) {
    parts.push(t("It's {temp}° in {city}, with a high of {max}° and {rain}% chance of rain.", {
      temp: Math.round(weather.temp), city: weather.city, max: Math.round(weather.max), rain: weather.rain,
    }));
  }
  const today = loadReminders().filter((r) => new Date(r.at).toDateString() === new Date().toDateString());
  parts.push(today.length
    ? t("Your reminders today: {list}.", {
      list: today.map((r) => `${new Date(r.at).toLocaleTimeString(language(), { hour: "2-digit", minute: "2-digit" })} ${r.text}`).join("; "),
    })
    : t("No reminders today."));
  if (news[0]) parts.push(t("Top headline: {title}.", { title: news[0] }));
  $("answer-card").hidden = false;
  $("question").textContent = hello;
  $("answer").textContent = parts.slice(1).join(" ");
  setPhase("speaking");
  await say(parts.join(" "));
  if (phase === "speaking") setPhase("idle");
}

function refresh() {
  drawReminders();
  void showWeather();
  void showNews();
}

function show(on: boolean) {
  cancelAnimationFrame(frame);
  if (!on) {
    window.speechSynthesis?.cancel();
    playing?.pause();
    return;
  }
  frame = requestAnimationFrame(draw);
  const day = new Date().toDateString();
  if (localStorage.getItem("maru.briefed") !== day) {
    localStorage.setItem("maru.briefed", day);
    void briefing();
  } else refresh();
  $("query").focus();
}

async function main() {
  const boot = await Bridge.boot();
  const applyLanguage = (picked?: string) => {
    setLanguage(resolveLanguage(picked ?? "", systemLanguages()));
    $("h-weather").textContent = t("Weather");
    $("h-news").textContent = t("News");
    $("h-reminders").textContent = t("Reminders");
    $("news-on").textContent = t("Show headlines");
    $<HTMLInputElement>("city").placeholder = t("Your city");
    $<HTMLInputElement>("query").placeholder = t("Type to Maru…");
    $("close").title = t("Close");
    $("brief").textContent = greeting();
    setPhase(phase);
  };
  applyLanguage(boot?.settings.language);
  await onEvent<{ language: string }>("settings-changed", (s) => applyLanguage(s.language));

  const close = () => void invoke("hide_screen");
  $("close").addEventListener("click", close);
  $("brief").addEventListener("click", () => phase !== "speaking" && void briefing());
  addEventListener("keydown", (e) => e.key === "Escape" && close());
  $<HTMLInputElement>("city").value = localStorage.getItem("maru.city") ?? "";
  $("city-form").addEventListener("submit", (e) => {
    e.preventDefault();
    localStorage.setItem("maru.city", $<HTMLInputElement>("city").value.trim());
    void showWeather();
  });
  $("news-on").addEventListener("click", () => {
    localStorage.setItem("maru.news", "1");
    void showNews();
  });
  $("ask").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>("query");
    const query = input.value.trim();
    if (!query || phase === "thinking") return;
    input.value = "";
    void ask(query);
  });

  // « OK Maru » drives the orb too, and its question and answer show here.
  await onEvent<{ phase: Phase; heard: string; answer: string } | null>("voice-view", (v) => {
    setPhase(v?.phase ?? "idle");
    if (!v?.heard && !v?.answer) return;
    $("answer-card").hidden = false;
    if (v.heard) $("question").textContent = v.heard;
    $("answer").textContent = v.answer;
    drawReminders();
  });
  await onEvent<boolean>("screen-visible", show);
  // Keeps the numbers current while it stays open.
  setInterval(() => frame && !document.hidden && refresh(), 600_000);
}

void main();

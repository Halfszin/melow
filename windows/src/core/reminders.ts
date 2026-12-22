// Reminders: typed in the chat or asked to « OK Maru ». Kept in this webview's
// storage, so they survive a restart; one that came due while Maru was closed
// fires on the next launch.

export interface Reminder {
  text: string;
  /** Epoch ms. */
  at: number;
}

const KEY = "maru.reminders";
const ASK = /^(?:me\s+)?(?:lembr(?:e|a|ar)(?:[- ]me)?|lembrete:?|remind me)\s+(.+)$/iu;
const IN = /(?<![\p{L}\d])(?:em|daqui a|in)\s+(\d{1,4})\s*(minutos?|minutes?|mins?|horas?|hours?|h)(?![\p{L}\d])/iu;
const AT = /(?<![\p{L}\d])(?:(hoje|amanh[ãa]|today|tomorrow)\s+)?(?:às|as|à|at)\s+([01]?\d|2[0-3])(?:[:h]([0-5]\d)|h)?(?![\p{L}\d])(?:\s+(?:de\s+)?(hoje|amanh[ãa]|today|tomorrow))?/iu;

/** "me lembre de ligar pro banco às 15h" → what and when; null if it isn't a reminder with a time. */
export function parseReminder(input: string, now: number): Reminder | null {
  const rest = ASK.exec(input.trim())?.[1];
  if (!rest) return null;
  const inside = IN.exec(rest);
  const m = inside ?? AT.exec(rest);
  if (!m) return null;
  let at: number;
  if (inside) {
    at = now + Number(m[1]) * (/^h/i.test(m[2]) ? 3_600_000 : 60_000);
  } else {
    const d = new Date(now);
    d.setHours(Number(m[2]), Number(m[3] ?? 0), 0, 0);
    const tomorrow = /^(amanh|tomorrow)/i.test(m[1] ?? m[4] ?? "");
    if (tomorrow || d.getTime() <= now) d.setDate(d.getDate() + 1);
    at = d.getTime();
  }
  const text = (rest.slice(0, m.index) + rest.slice(m.index + m[0].length))
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:de|que|para|pra|to)\s+/i, "");
  return text ? { text, at } : null;
}

export function loadReminders(): Reminder[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list)
      ? list.filter((r): r is Reminder => typeof r?.text === "string" && Number.isFinite(r?.at))
      : [];
  } catch {
    return [];
  }
}

function save(list: Reminder[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function addReminder(r: Reminder) {
  save([...loadReminders(), r].sort((a, b) => a.at - b.at));
}

export function clearReminders() {
  save([]);
}

/** Removes and returns the ones whose time has come. */
export function takeDue(now: number): Reminder[] {
  const all = loadReminders();
  const due = all.filter((r) => r.at <= now);
  if (due.length) save(all.filter((r) => r.at > now));
  return due;
}

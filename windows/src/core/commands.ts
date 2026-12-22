// What the chat answers on its own, without any AI: reminders, "tela cheia" and "abrir X".

import { invoke } from "@tauri-apps/api/core";
import { IS_TAURI } from "./bridge";
import { addReminder, clearReminders, loadReminders, parseReminder } from "./reminders";
import { language, t } from "../i18n/i18n";

const when = (at: number) =>
  new Date(at).toLocaleString(language(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** The answer to a local command, or null: then it goes to the AI. */
export async function localCommand(query: string, now = Date.now()): Promise<string | null> {
  const q = query.trim();
  const r = parseReminder(q, now);
  if (r) {
    addReminder(r);
    return t("Reminder set: {text} ({when})", { text: r.text, when: when(r.at) });
  }
  if (/^(?:(?:meus|ver|listar)\s+)?lembretes$/i.test(q)) {
    const list = loadReminders();
    return list.length ? list.map((x) => `- ${when(x.at)}: ${x.text}`).join("\n") : t("No reminders");
  }
  if (/^(?:apagar|limpar|cancelar)\s+(?:os\s+)?lembretes$/i.test(q)) {
    clearReminders();
    return t("Reminders cleared");
  }
  if (IS_TAURI && /^(?:(?:modo\s+)?tela cheia|modo jarvis)$/i.test(q)) {
    void invoke("show_screen").catch(() => {});
    return t("Jarvis mode");
  }
  // Short names only, so "abra um parêntese sobre…" still reaches the AI.
  const name = /^(?:abrir|abra|abre)\s+(?:o\s+|a\s+)?(\S{3,}(?:\s+\S+){0,2})$/i.exec(q)?.[1];
  if (name && IS_TAURI && (await invoke<boolean>("open_app_named", { name }).catch(() => false))) {
    return t("{name} opened", { name });
  }
  return null;
}

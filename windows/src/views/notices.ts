// The notification history: what the island showed from WhatsApp, Discord,
// Outlook, Claude and the rest, newest first, so a glance that was missed is
// still there. In memory only; Clear empties it.

import { h, clear } from "./dom";
import { washRGBA } from "../core/layout";
import { State } from "../core/state";
import { ago } from "../island/phone-services";
import { appIcon } from "../island/app-icons";
import type { ViewHost } from "./views";
import { language, t } from "../i18n/i18n";

export function buildNotices(): ViewHost {
  const title = h("div", { class: "title one-line", text: "" });
  const clearBtn = h("button", { class: "btn secondary notices-clear", onclick: () => {
    State.notices = [];
    State.noticesUnread = 0;
    State.notify();
  } }, h("span", { text: "" }));
  const list = h("div", { class: "notices-list" });
  const stack = h("div", { class: "stack" }, h("div", { class: "notices-head" }, title, clearBtn), list);
  stack.style.padding = "4px 14px 4px 104px";
  const card = h("div", { class: "card wash" }, stack);
  card.style.setProperty("--wash", washRGBA("soft"));
  const el = h("div", { class: "view" }, card);
  let key = "";

  return {
    el,
    sync() {
      if (State.mode === "expanded" && State.view === "notices") State.noticesUnread = 0;
      const now = Date.now();
      const next = `${State.notices.length}|${State.notices[0]?.at}|${language()}|${Math.floor(now / 60_000)}`;
      if (next === key) return;
      key = next;
      title.textContent = t("Notifications");
      (clearBtn.firstChild as HTMLElement).textContent = t("Clear");
      clearBtn.style.display = State.notices.length ? "" : "none";
      clear(list);
      if (!State.notices.length) {
        list.append(h("div", { class: "sub notices-empty", text: t("No notifications yet") }));
        return;
      }
      for (const n of State.notices) {
        const icon = h("img", { class: "notice-icon", alt: "", src: appIcon(n.app) });
        const text = h("div", { class: "notice-text" },
          h("b", { text: n.body ? `${n.title}:` : n.title }), n.body ? ` ${n.body}` : "");
        text.title = n.body ? `${n.title}: ${n.body}` : n.title;
        list.append(h("div", { class: "notice-row" }, icon, text, h("span", { class: "notice-when", text: ago(n.at, now) })));
      }
    },
  };
}

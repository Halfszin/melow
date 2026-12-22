// The clock that rings the reminders on the island.

import { takeDue } from "../core/reminders";
import { Sound } from "../core/sound";
import { t } from "../i18n/i18n";
import { handleWindowsNotification } from "./integrations";
import type { Island } from "./island";

export function registerReminders(island: Island) {
  const ring = () => {
    for (const r of takeDue(Date.now())) {
      Sound.play("approval");
      handleWindowsNotification(island, { app: "Maru", title: t("Reminder"), body: r.text });
    }
  };
  ring();
  window.setInterval(ring, 15_000);
}

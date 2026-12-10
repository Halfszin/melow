// A Windows notification's app → the icon the island shows for it (on Maru's
// corner, and in the notification history). The others get a bell.

import whatsappIcon from "../assets/apps/whatsapp.svg";
import discordIcon from "../assets/apps/discord.svg";
import outlookIcon from "../assets/apps/outlook.svg";
import gmailIcon from "../assets/apps/gmail.svg";

const svg = (body: string) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`);

const BELL_ICON = svg(
  '<rect width="24" height="24" rx="7" fill="#3b3e45"/>'
  + '<path d="M8 10a4 4 0 1 1 8 0c0 4.5 2 6 2 6H6s2-1.5 2-6M10.6 18.5a1.5 1.5 0 0 0 2.8 0" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
);
/** Claude (Duet and the rest, from claude.ai): a plain sparkle in Claude's orange, not its logo. */
const CLAUDE_ICON = svg(
  '<rect width="24" height="24" rx="7" fill="#d97757"/>'
  + '<path d="M12 5.5l1.5 4.9 4.9 1.6-4.9 1.6-1.5 4.9-1.5-4.9-4.9-1.6 4.9-1.6z" fill="#fff"/>',
);

const ICONS: Record<string, string> = {
  whatsapp: whatsappIcon, discord: discordIcon, outlook: outlookIcon, gmail: gmailIcon, claude: CLAUDE_ICON,
};

export function appIcon(app: string): string {
  return ICONS[app.toLowerCase()] ?? BELL_ICON;
}

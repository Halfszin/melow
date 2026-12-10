// Windows notifications in the island (Settings → General, off by default).
//
// Windows keeps the toasts it shows in the user's own database,
// %LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db. While the
// switch is on, Maru checks it every 2 s and, when it changed, reads a copy of
// it (with its -wal, where new toasts land first) and hands each new toast's app,
// title and text to the island. Reading it needs no package identity, unlike
// UserNotificationListener. Nothing of a toast is stored, logged or sent anywhere
// (the log only gets counts); the copy is deleted at once, and the toasts already
// there when the switch turns on are skipped.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Toast {
    pub app: String,
    pub title: String,
    pub body: String,
}

/// The `<text>` elements of a toast's XML, in order, entities decoded, empty ones
/// left out, without the attribution line (see `parts`).
pub fn texts(xml: &str) -> Vec<String> {
    parts(xml).0
}

/// The texts, and the `placement="attribution"` one apart: where a browser puts
/// the site ("web.whatsapp.com").
fn parts(xml: &str) -> (Vec<String>, Option<String>) {
    let mut out = Vec::new();
    let mut attribution = None;
    let mut rest = xml;
    while let Some(start) = rest.find("<text") {
        rest = &rest[start + 5..];
        // `<text>` or `<text id="1" …>`, not `<textBox>`.
        if !rest.starts_with('>') && !rest.starts_with(char::is_whitespace) {
            continue;
        }
        let Some(open_end) = rest.find('>') else { break };
        if rest[..open_end].ends_with('/') {
            rest = &rest[open_end + 1..];
            continue;
        }
        let is_attribution = rest[..open_end].contains("placement=\"attribution\"");
        rest = &rest[open_end + 1..];
        let Some(close) = rest.find("</text>") else { break };
        let text = decode(&rest[..close]);
        let text = text.trim();
        if is_attribution {
            attribution = Some(text.to_string()).filter(|t| !t.is_empty());
        } else if !text.is_empty() {
            out.push(text.to_string());
        }
        rest = &rest[close + 7..];
    }
    (out, attribution)
}

const BROWSERS: [&str; 7] = ["chrome", "msedge", "edge", "firefox", "brave", "opera", "vivaldi"];

/// "web.whatsapp.com" → "WhatsApp", "mail.google.com" → "Gmail", "discord.com" → "Discord".
pub fn site_name(host: &str) -> String {
    let host = host.trim().trim_start_matches("https://").trim_start_matches("http://");
    let host = host.split('/').next().unwrap_or(host).to_ascii_lowercase();
    let host = host.trim_start_matches("www.").trim_start_matches("web.").trim_start_matches("m.");
    const KNOWN: [(&str, &str); 8] = [
        ("whatsapp.", "WhatsApp"), ("mail.google.", "Gmail"), ("youtube.", "YouTube"), ("github.", "GitHub"),
        ("linkedin.", "LinkedIn"), ("teams.microsoft.", "Teams"), ("outlook.", "Outlook"),
        // Claude Duet and the rest of claude.ai.
        ("claude.", "Claude"),
    ];
    if let Some((_, name)) = KNOWN.iter().find(|(k, _)| host.starts_with(k)) {
        return name.to_string();
    }
    let first = host.split('.').next().unwrap_or(&host);
    let mut c = first.chars();
    c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
}

/// The host of the first URL in the toast's `launch` attribute
/// (`launch="1|0|Default|0|https://web.whatsapp.com/|…"`).
fn launch_host(xml: &str) -> Option<String> {
    let open = &xml[xml.find("<toast")?..];
    let open = &open[..open.find('>')?];
    let launch = &open[open.find("launch=\"")? + 8..];
    let launch = &launch[..launch.find('"')?];
    let url = &launch[launch.find("http")?..];
    let host = url.split("://").nth(1)?.split(['/', '|', '?', '&', ':']).next()?;
    Some(host.to_string()).filter(|h| looks_like_host(h))
}

/// A host on its own, like a browser's last line ("web.whatsapp.com").
fn looks_like_host(s: &str) -> bool {
    s.contains('.') && !s.contains(' ') && s.chars().all(|c| c.is_ascii_alphanumeric() || ".-:/".contains(c))
}

/// Windows' own toasts (screenshots, security, devices…): not messages, never shown.
fn is_system(app_id: &str) -> bool {
    let id = app_id.to_ascii_lowercase();
    id.starts_with("windows.systemtoast") || id.contains("screensketch") || id.contains("snippingtool") || id.contains("kohako")
}

fn decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        rest = &rest[amp..];
        let Some(semi) = rest.find(';').filter(|&i| i <= 10) else {
            out.push('&');
            rest = &rest[1..];
            continue;
        };
        let entity = &rest[1..semi];
        let ch = match entity {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ => entity
                .strip_prefix("#x")
                .and_then(|h| u32::from_str_radix(h, 16).ok())
                .or_else(|| entity.strip_prefix('#').and_then(|d| d.parse().ok()))
                .and_then(char::from_u32),
        };
        match ch {
            Some(c) => {
                out.push(c);
                rest = &rest[semi + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// A readable name from the app id Windows files a toast under:
/// "com.squirrel.Discord.Discord" → "Discord",
/// "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App" → "WhatsApp".
pub fn app_name(id: &str) -> String {
    let id = id.split('!').next().unwrap_or(id);
    let id = id.split('_').next().unwrap_or(id);
    let id = id.rsplit(['\\', '/']).next().unwrap_or(id);
    let id = id.strip_suffix(".exe").unwrap_or(id);
    let part = id
        .split('.')
        .rev()
        .find(|p| {
            // Skip "App", "EXE", Edge's channel ("Microsoft.MicrosoftEdge.Stable"),
            // version numbers and publisher hashes like "5319275A".
            let hash = p.chars().all(|c| c.is_ascii_hexdigit()) && p.chars().any(|c| c.is_ascii_digit());
            let skip = ["app", "exe", "stable", "beta", "dev", "canary"].iter().any(|s| p.eq_ignore_ascii_case(s));
            !p.is_empty() && !skip && !hash
        })
        .unwrap_or(id);
    let part = part.strip_suffix("Desktop").filter(|p| !p.is_empty()).unwrap_or(part);
    let part = part.strip_prefix("Microsoft").filter(|p| !p.is_empty()).unwrap_or(part);
    // Classic Office files its toasts as "Microsoft.Office.OUTLOOK.EXE.15": "Outlook".
    if part.len() > 3 && part.chars().all(|c| c.is_ascii_uppercase()) {
        let lower = part.to_ascii_lowercase();
        return lower[..1].to_ascii_uppercase() + &lower[1..];
    }
    part.to_string()
}

/// One toast row → what the island shows, or None for an empty one, Maru's own
/// or Windows' own. A browser's toast is named after its site ("WhatsApp", not "Chrome").
pub fn toast(app_id: &str, payload: &str) -> Option<Toast> {
    if is_system(app_id) {
        return None;
    }
    let (mut lines, mut site) = parts(payload);
    let app = app_name(app_id);
    let browser = BROWSERS.contains(&app.to_ascii_lowercase().as_str());
    if site.is_none() && browser && lines.len() > 1 {
        site = lines.pop_if(|l| looks_like_host(l));
    }
    // Edge gives no attribution line: the site is in the URL the toast opens.
    if site.is_none() && browser {
        site = launch_host(payload);
    }
    let mut t = lines.into_iter();
    let title = t.next()?;
    let body = t.collect::<Vec<_>>().join(" ");
    let app = site.filter(|s| looks_like_host(s)).map(|s| site_name(&s)).unwrap_or(app);
    Some(Toast { app, title, body })
}

/// A row of the database, newest first: a key for (row, content), the toast it
/// shows, and the app it came from (named in the log when it could not be read).
pub type Row = (u64, Option<Toast>, String);

/// The toasts among `rows` whose key `seen` lacks, oldest first. A new row has a new
/// key, and so does a row Windows updated in place (Chrome replaces a site's toast).
pub fn fresh(seen: &std::collections::HashSet<u64>, rows: &[Row]) -> Vec<Toast> {
    rows.iter().rev().filter(|(k, ..)| !seen.contains(k)).filter_map(|(_, t, _)| t.clone()).collect()
}

/// The apps among the new rows whose toast could not be read (not Windows' own), for the log.
pub fn unread(seen: &std::collections::HashSet<u64>, rows: &[Row]) -> Vec<String> {
    let mut apps: Vec<String> = rows
        .iter()
        .filter(|(k, t, app)| !seen.contains(k) && t.is_none() && !is_system(app))
        .map(|(.., app)| app_name(app))
        .collect();
    apps.dedup();
    apps
}

/// A toast's stored XML as text: UTF-8, or UTF-16 (little-endian), which some
/// Store apps' toasts are kept in.
pub fn payload_text(bytes: &[u8]) -> String {
    let utf16 = bytes.starts_with(&[0xFF, 0xFE]) || (bytes.len() >= 4 && bytes[1] == 0 && bytes[3] == 0);
    let text = if utf16 {
        let units: Vec<u16> = bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(bytes).into_owned()
    };
    text.trim_start_matches('\u{feff}').to_string()
}

#[cfg(windows)]
pub fn start(app: tauri::AppHandle) {
    use std::time::Duration;
    use tauri::{Emitter, Manager};

    std::thread::spawn(move || {
        // The keys of the latest rows; None until the first read since the switch went on.
        let mut known: Option<std::collections::HashSet<u64>> = None;
        let mut failed = false;
        // The database files as last read: nothing changed, nothing to read.
        let mut stamped: Option<read::Stamp> = None;
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let on = app
                .state::<crate::Shared>()
                .settings
                .lock()
                .map(|s| s.windows_notifications)
                .unwrap_or(false);
            if !on {
                known = None;
                stamped = None;
                continue;
            }
            let stamp = read::stamp();
            if known.is_some() && stamp.is_some() && stamp == stamped {
                continue;
            }
            match read::latest() {
                Ok(rows) => {
                    failed = false;
                    stamped = stamp;
                    match &known {
                        None => crate::log::line("windows notifications: watching"),
                        Some(seen) => {
                            let toasts = fresh(seen, &rows);
                            for app in unread(seen, &rows) {
                                // The app's name only, never what the toast said.
                                crate::log::line(format!("windows notifications: unreadable toast from {app}"));
                            }
                            if !toasts.is_empty() {
                                crate::log::line(format!("windows notifications: +{}", toasts.len()));
                            }
                            for t in toasts {
                                let _ = app.emit("windows-notification", t);
                            }
                        }
                    }
                    known = Some(rows.iter().map(|(k, ..)| *k).collect());
                }
                Err(err) => {
                    if !failed {
                        crate::log::line(format!("windows notifications: {err}"));
                    }
                    failed = true;
                }
            }
        }
    });
}

#[cfg(not(windows))]
pub fn start(_app: tauri::AppHandle) {}

#[cfg(windows)]
mod read {
    use super::{payload_text, toast, Row};
    use rusqlite::{Connection, OpenFlags};
    use std::path::PathBuf;


    fn database() -> Option<PathBuf> {
        let base = std::env::var_os("LOCALAPPDATA")?;
        Some(PathBuf::from(base).join(r"Microsoft\Windows\Notifications\wpndatabase.db"))
    }

    /// Sizes and write times of the database and its -wal.
    pub type Stamp = [(u64, Option<std::time::SystemTime>); 2];

    pub fn stamp() -> Option<Stamp> {
        let db = database()?;
        let meta = |p: PathBuf| std::fs::metadata(p).map(|m| (m.len(), m.modified().ok())).unwrap_or((0, None));
        Some([meta(db.clone()), meta(PathBuf::from(format!("{}-wal", db.display())))])
    }

    /// The latest toast rows, newest first (see `fresh`).
    ///
    /// Reads a copy: new toasts sit in the -wal until Windows checkpoints, and a
    /// read-only open of the live file can miss them (or be refused while it is held).
    pub fn latest() -> Result<Vec<Row>, String> {
        let db = database().ok_or("no LOCALAPPDATA")?;
        let dir = std::env::temp_dir().join(format!("kohako-wpn-{}", std::process::id()));
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let copy = dir.join("wpn.db");
        let result = (|| {
            for ext in ["", "-wal"] {
                let src = PathBuf::from(format!("{}{ext}", db.display()));
                if src.exists() {
                    std::fs::copy(&src, PathBuf::from(format!("{}{ext}", copy.display()))).map_err(|e| format!("copy{ext}: {e}"))?;
                }
            }
            query(&copy).map_err(|e| e.to_string())
        })();
        let _ = std::fs::remove_dir_all(&dir);
        result
    }

    fn query(db: &std::path::Path) -> rusqlite::Result<Vec<Row>> {
        // A plain open, so SQLite replays the copied -wal into the copy.
        let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
        const SQL: &str = "SELECT n.rowid, h.PrimaryId, n.Payload FROM Notification n \
             JOIN NotificationHandler h ON h.RecordId = n.HandlerId WHERE n.Type = 'toast' ";
        // Latest by arrival, so an old toast Windows just replaced counts; by row if a
        // Windows build names the column otherwise.
        let mut stmt = conn
            .prepare(&format!("{SQL} ORDER BY n.ArrivalTime DESC, n.rowid DESC LIMIT 100"))
            .or_else(|_| conn.prepare(&format!("{SQL} ORDER BY n.rowid DESC LIMIT 100")))?;
        let rows = stmt.query_map([], |r| {
            let row: i64 = r.get(0)?;
            let app: String = r.get(1)?;
            // Stored as a BLOB, but a TEXT one reads the same.
            let payload = r.get_ref(2)?.as_bytes().map(<[u8]>::to_vec).unwrap_or_default();
            Ok((row, app, payload))
        })?;
        let mut out = Vec::new();
        for r in rows {
            let (row, app, payload) = r?;
            let mut h = std::collections::hash_map::DefaultHasher::new();
            std::hash::Hash::hash(&(row, &payload), &mut h);
            out.push((std::hash::Hasher::finish(&h), toast(&app, &payload_text(&payload)), app));
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_texts_of_a_toast_in_order() {
        let xml = r#"<toast launch="x"><visual><binding template="ToastGeneric"><text id="1">Ana</text><text>Oi &amp; tudo bem? &#x1F600;</text><text/><image src="a.png"/></binding></visual></toast>"#;
        assert_eq!(texts(xml), ["Ana", "Oi & tudo bem? 😀"]);
        assert_eq!(texts("<toast><textBox>no</textBox></toast>"), Vec::<String>::new());
        assert_eq!(texts("<text>a &bogus; b &lt;c&gt;</text>"), ["a &bogus; b <c>"]);
    }

    #[test]
    fn readable_app_names() {
        assert_eq!(app_name("com.squirrel.Discord.Discord"), "Discord");
        assert_eq!(app_name("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"), "WhatsApp");
        assert_eq!(app_name("Microsoft.Office.OUTLOOK.EXE.15"), "Outlook");
        assert_eq!(app_name("Chrome"), "Chrome");
        assert_eq!(app_name(r"C:\Program Files\Slack\slack.exe"), "slack");
    }

    #[test]
    fn new_and_updated_rows_are_fresh_oldest_first() {
        let t = |s: &str| Some(Toast { app: "Chrome".into(), title: s.into(), body: String::new() });
        let seen: std::collections::HashSet<u64> = [1, 2].into_iter().collect();
        // Newest first: 4 is new, 3 is row 1 updated in place (a new key), 2 unchanged, 9 not a toast.
        let app = |s: &str| s.to_string();
        let rows = vec![(4, t("d"), app("Chrome")), (9, None, app("Chrome")), (3, t("a again"), app("Chrome")), (2, t("b"), app("Chrome"))];
        assert_eq!(fresh(&seen, &rows), vec![t("a again").unwrap(), t("d").unwrap()]);
        assert!(fresh(&rows.iter().map(|r| r.0).collect(), &rows).is_empty());
        // Unread: named once, Windows' own left out.
        let rows = vec![(7, None, app("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App")), (8, None, app("Windows.SystemToast.ScreenClip"))];
        assert_eq!(unread(&seen, &rows), vec!["WhatsApp".to_string()]);
    }

    #[test]
    fn a_store_apps_utf16_toast_reads_like_any_other() {
        let xml = "<toast><visual><binding><text>Erika</text><text>oi</text></binding></visual></toast>";
        let mut utf16 = vec![0xFF, 0xFE];
        utf16.extend(xml.encode_utf16().flat_map(u16::to_le_bytes));
        assert_eq!(payload_text(&utf16), xml);
        let bare: Vec<u8> = xml.encode_utf16().flat_map(u16::to_le_bytes).collect();
        assert_eq!(payload_text(&bare), xml);
        assert_eq!(payload_text(xml.as_bytes()), xml);
        assert_eq!(
            toast("5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App", &payload_text(&utf16)),
            Some(Toast { app: "WhatsApp".into(), title: "Erika".into(), body: "oi".into() })
        );
    }

    #[test]
    fn a_browser_toast_is_named_after_its_site() {
        let chrome = r#"<toast><visual><binding template="ToastGeneric"><text>Rafa</text><text>Dnv</text><text placement="attribution">web.whatsapp.com</text></binding></visual></toast>"#;
        assert_eq!(toast("Chrome", chrome), Some(Toast { app: "WhatsApp".into(), title: "Rafa".into(), body: "Dnv".into() }));
        // Without the attribute, a browser's last line that is a host is the site too.
        let plain = "<toast><text>Ana</text><text>oi</text><text>discord.com</text></toast>";
        assert_eq!(toast("Chrome", plain), Some(Toast { app: "Discord".into(), title: "Ana".into(), body: "oi".into() }));
        assert_eq!(site_name("mail.google.com"), "Gmail");
        assert_eq!(site_name("claude.ai"), "Claude");
        assert_eq!(site_name("https://www.example.org/x"), "Example");
        // Another app's last line is left alone.
        let slack = "<toast><text>Ana</text><text>see example.com</text></toast>";
        assert_eq!(toast("com.squirrel.slack.slack", slack).unwrap().body, "see example.com");
    }

    #[test]
    fn an_edge_toast_takes_its_site_from_the_url_it_opens() {
        let edge = r#"<toast launch="1|0|Default|0|https://web.whatsapp.com/|0|0"><visual><binding template="ToastGeneric"><text>+55 11 94170-6514</text><text>Rafael</text></binding></visual></toast>"#;
        assert_eq!(
            toast("Microsoft.MicrosoftEdge.Stable_8wekyb3d8bbwe!App", edge),
            Some(Toast { app: "WhatsApp".into(), title: "+55 11 94170-6514".into(), body: "Rafael".into() })
        );
        // No URL to go by: at least "Edge", never "Stable".
        let bare = "<toast><text>Ana</text><text>oi</text></toast>";
        assert_eq!(toast("Microsoft.MicrosoftEdge.Stable_8wekyb3d8bbwe!App", bare).unwrap().app, "Edge");
        assert_eq!(app_name("MSEdge"), "MSEdge");
    }

    #[test]
    fn windows_own_toasts_never_show() {
        let xml = "<toast><text>Screenshot copied</text></toast>";
        assert_eq!(toast("Microsoft.ScreenSketch_8wekyb3d8bbwe!App", xml), None);
        assert_eq!(toast("Windows.SystemToast.ScreenClip", xml), None);
        assert_eq!(toast("Windows.SystemToast.SecurityAndMaintenance", xml), None);
    }

    #[test]
    fn a_toast_needs_a_title_and_is_never_kohakos_own() {
        let xml = "<toast><visual><binding><text>Ana</text><text>Oi</text><text>tudo bem?</text></binding></visual></toast>";
        assert_eq!(
            toast("com.squirrel.Discord.Discord", xml),
            Some(Toast { app: "Discord".into(), title: "Ana".into(), body: "Oi tudo bem?".into() })
        );
        assert_eq!(toast("io.github.halfszin.kohako", xml), None);
        assert_eq!(toast("Chrome", "<toast></toast>"), None);
    }
}

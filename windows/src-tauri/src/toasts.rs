// Windows notifications in the island (Settings → General, off by default).
//
// Windows keeps the toasts it shows in the user's own database,
// %LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db. While the
// switch is on, Kohako opens it read-only every 2 s and hands each new toast's
// app, title and text to the island. Reading it needs no package identity, unlike
// UserNotificationListener. Nothing is stored, logged or sent anywhere; the toasts
// already there when the switch turns on are skipped.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Toast {
    pub app: String,
    pub title: String,
    pub body: String,
}

/// The `<text>` elements of a toast's XML, in order, entities decoded, empty ones left out.
pub fn texts(xml: &str) -> Vec<String> {
    let mut out = Vec::new();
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
        rest = &rest[open_end + 1..];
        let Some(close) = rest.find("</text>") else { break };
        let text = decode(&rest[..close]);
        let text = text.trim();
        if !text.is_empty() {
            out.push(text.to_string());
        }
        rest = &rest[close + 7..];
    }
    out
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
            // Skip "App", "EXE", version numbers and publisher hashes like "5319275A".
            let hash = p.chars().all(|c| c.is_ascii_hexdigit()) && p.chars().any(|c| c.is_ascii_digit());
            !p.is_empty() && !p.eq_ignore_ascii_case("app") && !p.eq_ignore_ascii_case("exe") && !hash
        })
        .unwrap_or(id);
    let part = part.strip_suffix("Desktop").filter(|p| !p.is_empty()).unwrap_or(part);
    part.to_string()
}

/// One toast row → what the island shows, or None for an empty one or Kohako's own.
pub fn toast(app_id: &str, payload: &str) -> Option<Toast> {
    if app_id.to_ascii_lowercase().contains("kohako") {
        return None;
    }
    let mut t = texts(payload).into_iter();
    let title = t.next()?;
    let body = t.collect::<Vec<_>>().join(" ");
    Some(Toast { app: app_name(app_id), title, body })
}

#[cfg(windows)]
pub fn start(app: tauri::AppHandle) {
    use std::time::Duration;
    use tauri::{Emitter, Manager};

    std::thread::spawn(move || {
        // The highest toast id seen; None until the first read since the switch went on.
        let mut last: Option<i64> = None;
        let mut failed = false;
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let on = app
                .state::<crate::Shared>()
                .settings
                .lock()
                .map(|s| s.windows_notifications)
                .unwrap_or(false);
            if !on {
                last = None;
                continue;
            }
            match read::since(last) {
                Ok((max, toasts)) => {
                    failed = false;
                    if last.is_some() {
                        for t in toasts {
                            let _ = app.emit("windows-notification", t);
                        }
                    }
                    last = Some(max.max(last.unwrap_or(0)));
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
    use super::{toast, Toast};
    use rusqlite::{Connection, OpenFlags};
    use std::path::PathBuf;

    fn database() -> Option<PathBuf> {
        let base = std::env::var_os("LOCALAPPDATA")?;
        Some(PathBuf::from(base).join(r"Microsoft\Windows\Notifications\wpndatabase.db"))
    }

    /// (highest id, the toasts after `after`). With `after` None only the highest id.
    pub fn since(after: Option<i64>) -> Result<(i64, Vec<Toast>), String> {
        let db = database().ok_or("no LOCALAPPDATA")?;
        match query(&db, after) {
            Ok(r) => Ok(r),
            // Windows holding the file in a way a read-only open refuses: read a copy.
            Err(_) => {
                let dir = std::env::temp_dir().join("kohako-wpn");
                std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
                let copy = dir.join("wpndatabase.db");
                for ext in ["", "-wal", "-shm"] {
                    let src = PathBuf::from(format!("{}{ext}", db.display()));
                    let dst = PathBuf::from(format!("{}{ext}", copy.display()));
                    let _ = std::fs::remove_file(&dst);
                    if src.exists() {
                        std::fs::copy(&src, &dst).map_err(|e| e.to_string())?;
                    }
                }
                let r = query(&copy, after).map_err(|e| e.to_string());
                let _ = std::fs::remove_dir_all(&dir);
                r
            }
        }
    }

    fn query(db: &std::path::Path, after: Option<i64>) -> rusqlite::Result<(i64, Vec<Toast>)> {
        let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
        let max: i64 = conn.query_row("SELECT COALESCE(MAX(Id), 0) FROM Notification", [], |r| r.get(0))?;
        let Some(after) = after else { return Ok((max, Vec::new())) };
        let mut stmt = conn.prepare(
            "SELECT h.PrimaryId, n.Payload FROM Notification n \
             JOIN NotificationHandler h ON h.RecordId = n.HandlerId \
             WHERE n.Id > ?1 AND n.Type = 'toast' ORDER BY n.Id LIMIT 20",
        )?;
        let rows = stmt.query_map([after], |r| {
            let app: String = r.get(0)?;
            // Stored as a BLOB, but a TEXT one reads the same.
            let payload = r.get_ref(1)?.as_bytes().map(<[u8]>::to_vec).unwrap_or_default();
            Ok((app, payload))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (app, payload) = row?;
            if let Some(t) = toast(&app, &String::from_utf8_lossy(&payload)) {
                out.push(t);
            }
        }
        Ok((max, out))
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
        assert_eq!(app_name("Microsoft.Office.OUTLOOK.EXE.15"), "OUTLOOK");
        assert_eq!(app_name("Chrome"), "Chrome");
        assert_eq!(app_name(r"C:\Program Files\Slack\slack.exe"), "slack");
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

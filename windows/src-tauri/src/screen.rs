// Maru in full screen (screen.html): the window, and the weather and headlines
// it shows. Created hidden at launch, like the others: see create_settings_window.

use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "screen";

fn page_url(app: &AppHandle) -> WebviewUrl {
    #[cfg(dev)]
    if let Some(mut base) = app.config().build.dev_url.clone() {
        base.set_path("/screen.html");
        return WebviewUrl::External(base);
    }
    let _ = app;
    WebviewUrl::App("screen.html".into())
}

pub fn create(app: &AppHandle) {
    let built = WebviewWindowBuilder::new(app, LABEL, page_url(app))
        .additional_browser_args(crate::BROWSER_ARGS)
        .title("Maru")
        .decorations(false)
        .visible(false)
        .build();
    match built {
        Ok(win) => {
            let app = app.clone();
            win.on_window_event(move |event| {
                // Closing it must only hide it, or it could never be reopened.
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    hide_screen(app.clone());
                }
            });
            crate::webview_memory::set_low(&win, true);
        }
        Err(err) => crate::log::line(format!("full screen window failed: {err}")),
    }
}

#[tauri::command]
pub fn show_screen(app: AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    crate::webview_memory::set_low(&win, false);
    let _ = win.show();
    let _ = win.set_fullscreen(true);
    let _ = win.set_focus();
    let _ = win.emit_to(LABEL, "screen-visible", true);
}

#[tauri::command]
pub fn hide_screen(app: AppHandle) {
    let Some(win) = app.get_webview_window(LABEL) else { return };
    let _ = win.emit_to(LABEL, "screen-visible", false);
    let _ = win.hide();
    crate::webview_memory::set_low(&win, true);
}

async fn get(url: &str, query: &[(&str, &str)]) -> Result<String, String> {
    // Wikipedia refuses requests without a user agent.
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("Maru (desktop app)")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client.get(url).query(query).send().await.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
    response.text().await.map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct Weather {
    city: String,
    temp: f64,
    feels: f64,
    max: f64,
    min: f64,
    rain: u64,
    code: u64,
}

#[tauri::command]
pub async fn screen_weather(city: String, lang: String) -> Result<Weather, String> {
    let lang = lang.split('-').next().unwrap_or("pt");
    let found = get("https://geocoding-api.open-meteo.com/v1/search", &[("name", &city), ("count", "1"), ("language", lang)]).await?;
    let place = serde_json::from_str::<Value>(&found).map_err(|e| e.to_string())?["results"][0].clone();
    let (Some(lat), Some(lon)) = (place["latitude"].as_f64(), place["longitude"].as_f64()) else {
        return Err("city not found".into());
    };
    let body = get(
        "https://api.open-meteo.com/v1/forecast",
        &[
            ("latitude", &lat.to_string()),
            ("longitude", &lon.to_string()),
            ("current", "temperature_2m,apparent_temperature,weather_code"),
            ("daily", "temperature_2m_max,temperature_2m_min,precipitation_probability_max"),
            ("forecast_days", "1"),
            ("timezone", "auto"),
        ],
    )
    .await?;
    let v: Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let number = |x: &Value| x.as_f64().ok_or_else(|| "unexpected answer".to_string());
    Ok(Weather {
        city: place["name"].as_str().unwrap_or(&city).to_string(),
        temp: number(&v["current"]["temperature_2m"])?,
        feels: number(&v["current"]["apparent_temperature"])?,
        max: number(&v["daily"]["temperature_2m_max"][0])?,
        min: number(&v["daily"]["temperature_2m_min"][0])?,
        rain: v["daily"]["precipitation_probability_max"][0].as_u64().unwrap_or(0),
        code: v["current"]["weather_code"].as_u64().unwrap_or(0),
    })
}

/// The first five item titles of an RSS feed.
fn titles(rss: &str) -> Vec<String> {
    rss.split("<item>")
        .skip(1)
        .filter_map(|item| item.split_once("<title>")?.1.split_once("</title>"))
        .map(|(title, _)| {
            title
                .trim_start_matches("<![CDATA[")
                .trim_end_matches("]]>")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&amp;", "&")
        })
        .take(5)
        .collect()
}

// shortcut: Brazilian headlines whatever the interface language; add a setting if someone wants another country.
/// The user's first name, for the greeting.
#[tauri::command]
pub fn screen_name() -> Option<String> {
    crate::identity::first_name().map(str::to_string)
}

#[tauri::command]
pub async fn screen_news() -> Result<Vec<String>, String> {
    let rss = get("https://news.google.com/rss", &[("hl", "pt-BR"), ("gl", "BR"), ("ceid", "BR:pt-419")]).await?;
    Ok(titles(&rss))
}

/// A question with no AI to answer it: the summary of the best Wikipedia
/// article in the interface language, as Markdown with its source.
#[tauri::command]
pub async fn screen_search(query: String, lang: String) -> Result<String, String> {
    let lang = lang.split('-').next().filter(|l| l.chars().all(|c| c.is_ascii_lowercase())).unwrap_or("pt").to_string();
    let host = format!("https://{lang}.wikipedia.org");
    let found: Value = serde_json::from_str(
        &get(&format!("{host}/w/api.php"), &[("action", "query"), ("list", "search"), ("srsearch", &query), ("srlimit", "1"), ("format", "json")]).await?,
    )
    .map_err(|e| e.to_string())?;
    let title = found["query"]["search"][0]["title"].as_str().ok_or("not found")?.to_string();
    let page: Value = serde_json::from_str(&get(&format!("{host}/api/rest_v1/page/summary/{}", title.replace(' ', "_")), &[]).await?)
        .map_err(|e| e.to_string())?;
    summary(&page).ok_or_else(|| "not found".into())
}

fn summary(page: &Value) -> Option<String> {
    let extract = page["extract"].as_str().filter(|s| !s.trim().is_empty())?;
    let title = page["title"].as_str().unwrap_or_default();
    let link = page["content_urls"]["desktop"]["page"].as_str().unwrap_or_default();
    Some(format!("**{title}**\n\n{extract}\n\n[Wikipedia]({link})"))
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_answer_is_the_summary_with_its_source() {
        let page = serde_json::json!({ "title": "Gato", "extract": "O gato é um mamífero.", "content_urls": { "desktop": { "page": "https://pt.wikipedia.org/wiki/Gato" } } });
        assert_eq!(super::summary(&page).unwrap(), "**Gato**\n\nO gato é um mamífero.\n\n[Wikipedia](https://pt.wikipedia.org/wiki/Gato)");
        assert_eq!(super::summary(&serde_json::json!({ "title": "Vazio", "extract": " " })), None);
    }

    #[test]
    fn headlines_come_from_the_items_only() {
        let rss = "<title>Feed</title><item><title>A &amp; B</title></item><item><title><![CDATA[C]]></title></item>";
        assert_eq!(super::titles(rss), ["A & B", "C"]);
    }
}

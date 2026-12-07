//! Clear logos and clear art from Fanart.tv, with the user's own key, saved next to the library for offline use.
//! Films are looked up by TMDB or IMDb id, series by TheTVDB id (which TMDB supplies).
use crate::library::Item;
use crate::{save, AppState};
use serde_json::Value;
use std::fs;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://webservice.fanart.tv/v3";

/// `PROJECTOR_FANART_URL` points lookups at a local stand-in server for tests.
fn api() -> String {
    std::env::var("PROJECTOR_FANART_URL").unwrap_or_else(|_| API.into())
}

/// The best image of the first kind that has any: English first, then textless, then the most liked.
pub fn pick(v: &Value, kinds: &[&str]) -> Option<String> {
    kinds.iter().find_map(|k| {
        let mut a: Vec<&Value> = v[*k].as_array()?.iter().filter(|x| x["url"].as_str().is_some_and(|u| !u.is_empty())).collect();
        let lang = |x: &Value| match x["lang"].as_str().unwrap_or("") {
            "en" => 0,
            "" | "00" => 1,
            _ => 2,
        };
        let likes = |x: &Value| x["likes"].as_str().and_then(|l| l.parse::<i64>().ok()).or(x["likes"].as_i64()).unwrap_or(0);
        a.sort_by_key(|x| (lang(x), -likes(x)));
        a.first().and_then(|x| x["url"].as_str()).map(str::to_string)
    })
}

/// What to ask Fanart.tv for: titles not tried yet (or just `only`), each with the path to look it up by.
/// Series without a TheTVDB id are left for the caller to resolve. Nothing without a key.
pub fn todo(items: &[Item], key: &str, only: Option<&str>) -> Vec<Item> {
    if key.trim().is_empty() {
        return vec![];
    }
    items.iter().filter(|i| only.map_or(!i.fanart_tried, |id| i.id == id)).filter(|i| if i.kind == "show" { !i.tvdb_id.is_empty() || !i.tmdb_id.is_empty() } else { !i.tmdb_id.is_empty() || !i.imdb_id.is_empty() }).cloned().collect()
}

/// A calm message for a status Fanart.tv answers with, or None when it's fine (or just has nothing for this title).
pub fn problem(status: u16) -> Option<String> {
    match status {
        401 | 403 => Some("Fanart.tv rejected the key. Check it in the Booth.".into()),
        429 => Some("Fanart.tv is busy. The rest come with the next fetch.".into()),
        s if s >= 500 => Some("Fanart.tv isn't answering right now. The rest come with the next fetch.".into()),
        _ => None,
    }
}

async fn download(http: &reqwest::Client, url: &str, dest: &std::path::Path) -> Option<String> {
    let bytes = http.get(url).send().await.ok()?.error_for_status().ok()?.bytes().await.ok()?;
    fs::write(dest, &bytes).ok()?;
    Some(dest.to_string_lossy().into_owned())
}

/// Fetches logos and clear art for titles that have none yet, or only for `only` (a title just fixed by hand).
/// Stops at a key, limit or network problem; what was saved before is never removed.
pub async fn fetch(app: AppHandle, only: Option<String>) -> Result<(), String> {
    let (key, tmdb_key, todo, dir) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        (d.settings.fanart_key.trim().to_string(), d.settings.tmdb_key.trim().to_string(), todo(&d.items, &d.settings.fanart_key, only.as_deref()), d.dir.join("art"))
    };
    if todo.is_empty() {
        return Ok(());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let http = reqwest::Client::builder().timeout(std::time::Duration::from_secs(20)).build().map_err(|e| e.to_string())?;
    let (total, mut out) = (todo.len(), Ok(()));
    for (n, mut it) in todo.into_iter().enumerate() {
        if only.is_none() {
            let _ = app.emit("metadata-progress", serde_json::json!({ "done": n, "total": total, "title": it.title }));
        }
        let tv = it.kind == "show";
        if tv && it.tvdb_id.is_empty() && !tmdb_key.is_empty() {
            it.tvdb_id = crate::tmdb::tvdb_id(&tmdb_key, &it.tmdb_id).await.unwrap_or_default();
        }
        let id = if tv { it.tvdb_id.clone() } else if it.tmdb_id.is_empty() { it.imdb_id.clone() } else { it.tmdb_id.clone() };
        let (mut logo, mut clear) = (String::new(), String::new());
        if !id.is_empty() {
            let res = match http.get(format!("{}/{}/{id}", api(), if tv { "tv" } else { "movies" })).query(&[("api_key", &key)]).send().await {
                Ok(r) => r,
                Err(_) => {
                    out = Err("Couldn't reach Fanart.tv. Art fetched earlier stays.".into());
                    break;
                }
            };
            if let Some(e) = problem(res.status().as_u16()) {
                out = Err(e);
                break;
            }
            let v: Value = if res.status().is_success() { res.json().await.unwrap_or(Value::Null) } else { Value::Null };
            let (lk, ck): (&[&str], &[&str]) = if tv { (&["hdtvlogo", "clearlogo"], &["hdclearart", "clearart"]) } else { (&["hdmovielogo", "movielogo"], &["hdmovieclearart", "movieart"]) };
            if let Some(u) = pick(&v, lk) {
                logo = download(&http, &u, &dir.join(format!("{}-logo.png", it.id))).await.unwrap_or_default();
            }
            if let Some(u) = pick(&v, ck) {
                clear = download(&http, &u, &dir.join(format!("{}-clearart.png", it.id))).await.unwrap_or_default();
            }
        }
        let st = app.state::<AppState>();
        let mut d = st.0.lock().unwrap();
        if let Some(slot) = d.items.iter_mut().find(|x| x.id == it.id) {
            if !logo.is_empty() {
                slot.logo = logo;
            }
            if !clear.is_empty() {
                slot.clearart = clear;
            }
            if slot.tvdb_id.is_empty() {
                slot.tvdb_id = it.tvdb_id;
            }
            slot.fanart_tried = true;
        }
        if n % 10 == 9 {
            let _ = save(&d);
        }
    }
    let st = app.state::<AppState>();
    save(&st.0.lock().unwrap())?;
    if only.is_none() {
        let _ = app.emit("metadata-progress", serde_json::json!({ "done": total, "total": total, "title": "" }));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn picks_english_then_textless_then_likes() {
        let v = json!({
            "hdmovielogo": [{ "url": "u-de", "lang": "de", "likes": "40" }, { "url": "u-en-3", "lang": "en", "likes": "3" }, { "url": "u-en-9", "lang": "en", "likes": "9" }],
            "movielogo": [{ "url": "old", "lang": "en", "likes": "99" }],
            "movieart": [{ "url": "c-00", "lang": "00", "likes": "1" }, { "url": "c-fr", "lang": "fr", "likes": "50" }],
        });
        assert_eq!(pick(&v, &["hdmovielogo", "movielogo"]).as_deref(), Some("u-en-9"));
        assert_eq!(pick(&v, &["hdmovieclearart", "movieart"]).as_deref(), Some("c-00"));
        assert_eq!(pick(&v, &["hdtvlogo", "clearlogo"]), None);
        assert_eq!(pick(&Value::Null, &["hdmovielogo"]), None);
    }

    #[test]
    fn no_key_asks_nothing_and_ids_decide() {
        let it = |id: &str, kind: &str, tmdb: &str, tvdb: &str, tried: bool| Item { id: id.into(), kind: kind.into(), tmdb_id: tmdb.into(), tvdb_id: tvdb.into(), fanart_tried: tried, ..Default::default() };
        let items = vec![it("a", "movie", "949", "", false), it("b", "movie", "", "", false), it("c", "show", "", "81189", false), it("d", "movie", "11", "", true)];
        assert!(todo(&items, "  ", None).is_empty());
        assert_eq!(todo(&items, "k", None).iter().map(|i| i.id.as_str()).collect::<Vec<_>>(), vec!["a", "c"]);
        assert_eq!(todo(&items, "k", Some("d")).len(), 1);
        assert_eq!(problem(401).unwrap(), "Fanart.tv rejected the key. Check it in the Booth.");
        assert_eq!(problem(404), None);
    }
}

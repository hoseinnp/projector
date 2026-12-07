//! Fills in posters, backdrops and details from TMDB with the user's own key.
//! Images are saved next to the library so everything still works offline.
use crate::library::{gaps, now, Absent, Item};
use crate::{save, AppState, Data};
use serde_json::Value;
use std::fs;
use std::path::Path;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://api.themoviedb.org/3";
const IMG: &str = "https://image.tmdb.org/t/p";

/// The API and image addresses; `PROJECTOR_TMDB_URL` points both at a local stand-in server for tests.
fn api() -> String {
    std::env::var("PROJECTOR_TMDB_URL").unwrap_or_else(|_| API.into())
}
fn img() -> String {
    std::env::var("PROJECTOR_TMDB_URL").map(|u| u + "/t/p").unwrap_or_else(|_| IMG.into())
}

struct Client {
    http: reqwest::Client,
    key: String,
}

impl Client {
    async fn get(&self, path: &str, query: &[(&str, String)]) -> Result<Value, String> {
        let mut req = self.http.get(format!("{}{path}", api())).query(query);
        // v4 read tokens are long JWTs sent as a bearer token; v3 keys go in the query
        req = if self.key.len() > 40 { req.bearer_auth(&self.key) } else { req.query(&[("api_key", &self.key)]) };
        let res = req.send().await.map_err(|e| e.to_string())?;
        if res.status() == 401 {
            return Err("TMDB rejected the key. Check it in the Booth.".into());
        }
        res.error_for_status().map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())
    }
    async fn image(&self, path: &str, size: &str, dest: &std::path::Path) -> Option<String> {
        if dest.is_file() {
            return Some(dest.to_string_lossy().into_owned());
        }
        let bytes = self.http.get(format!("{}/{size}{path}", img())).send().await.ok()?.error_for_status().ok()?.bytes().await.ok()?;
        fs::write(dest, &bytes).ok()?;
        Some(dest.to_string_lossy().into_owned())
    }
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
}

fn client(key: String) -> Result<Client, String> {
    Ok(Client {
        http: reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| e.to_string())?,
        key,
    })
}

/// Writes TMDB details for `tmdb_id` into `it`. `fix` (a match picked by hand) replaces every field and saves the
/// art under new names; otherwise only empty fields are filled. On error `it` may be half written: drop it.
async fn details(
    c: &Client,
    it: &mut Item,
    tmdb_id: &str,
    dir: &Path,
    fix: bool,
) -> Result<(), String> {
    let tv = it.kind == "show";
    let kind = if tv { "tv" } else { "movie" };
    let v = c
        .get(
            &format!("/{kind}/{tmdb_id}"),
            &[(
                "append_to_response",
                "credits,release_dates,content_ratings,external_ids".into(),
            )],
        )
        .await?;
    it.tmdb_id = tmdb_id.to_string();
    let put = |a: &mut String, b: String| {
        if fix || a.is_empty() {
            *a = b
        }
    };
    if fix || (it.source != "nfo" && it.source != "fixed") {
        let t = s(&v, if tv { "name" } else { "title" });
        if !t.is_empty() {
            it.title = t;
        }
        let date = s(&v, if tv { "first_air_date" } else { "release_date" });
        if let Some(y) = date.get(0..4).and_then(|y| y.parse().ok()) {
            it.year = y;
        } else if fix {
            it.year = 0;
        }
        // "fixed" keeps the hand-picked match over NFO data and local art on a rescan
        it.source = if fix { "fixed" } else { "tmdb" }.into();
    }
    let imdb = {
        let i = s(&v, "imdb_id");
        if i.is_empty() {
            s(&v["external_ids"], "imdb_id")
        } else {
            i
        }
    };
    put(&mut it.imdb_id, imdb);
    if tv {
        if let Some(t) = v["external_ids"]["tvdb_id"].as_u64() {
            put(&mut it.tvdb_id, t.to_string());
        }
    }
    if fix {
        // another title now: its logo, clear art and hand-picked cover belonged to the old one
        (it.logo, it.clearart, it.fanart_tried, it.hand_poster) = Default::default();
    }
    put(
        &mut it.original_title,
        s(
            &v,
            if tv {
                "original_name"
            } else {
                "original_title"
            },
        ),
    );
    put(&mut it.plot, s(&v, "overview"));
    put(&mut it.tagline, s(&v, "tagline"));
    if fix || it.genres.is_empty() {
        it.genres = v["genres"]
            .as_array()
            .map(|a| a.iter().map(|g| s(g, "name")).collect())
            .unwrap_or_default();
    }
    if fix || it.rating == 0.0 {
        it.rating = v["vote_average"].as_f64().unwrap_or(0.0) as f32;
    }
    if fix || it.runtime == 0 {
        it.runtime = v["runtime"]
            .as_u64()
            .or_else(|| v["episode_run_time"][0].as_u64())
            .unwrap_or(0) as u32;
    }
    if fix || it.director.is_empty() {
        it.director = v["credits"]["crew"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter(|p| s(p, "job") == "Director")
                    .map(|p| s(p, "name"))
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .unwrap_or_default();
        if it.director.is_empty() && tv {
            it.director = v["created_by"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .map(|p| s(p, "name"))
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .unwrap_or_default();
        }
    }
    if fix || it.cast.is_empty() {
        it.cast = v["credits"]["cast"]
            .as_array()
            .map(|a| a.iter().take(8).map(|p| s(p, "name")).collect())
            .unwrap_or_default();
    }
    if fix {
        it.studio = v["production_companies"][0]["name"]
            .as_str()
            .or(v["networks"][0]["name"].as_str())
            .unwrap_or("")
            .to_string();
    }
    if !tv {
        put(
            &mut it.mpaa,
            v["release_dates"]["results"]
                .as_array()
                .and_then(|a| a.iter().find(|r| s(r, "iso_3166_1") == "US"))
                .and_then(|r| r["release_dates"].as_array())
                .and_then(|d| {
                    d.iter()
                        .map(|x| s(x, "certification"))
                        .find(|c| !c.is_empty())
                })
                .unwrap_or_default(),
        );
    } else if fix {
        it.mpaa = v["content_ratings"]["results"]
            .as_array()
            .and_then(|a| a.iter().find(|r| s(r, "iso_3166_1") == "US"))
            .map(|r| s(r, "rating"))
            .unwrap_or_default();
    }
    // a fix saves under the TMDB id too, so the old match's files are never reused
    let name = |what: &str| {
        if fix {
            format!("{}-{tmdb_id}-{what}.jpg", it.id)
        } else {
            format!("{}-{what}.jpg", it.id)
        }
    };
    for (what, field, size) in [
        ("poster", "poster_path", "w500"),
        ("fanart", "backdrop_path", "w1280"),
    ] {
        let slot = if what == "poster" {
            &it.poster
        } else {
            &it.fanart
        };
        if !(fix || slot.is_empty()) {
            continue;
        }
        let p = s(&v, field);
        let got = if p.is_empty() {
            String::new()
        } else {
            match c.image(&p, size, &dir.join(name(what))).await {
                Some(f) => f,
                None if fix => return Err(format!("Couldn't download the {what}.")),
                None => String::new(),
            }
        };
        if what == "poster" {
            it.poster = got
        } else {
            it.fanart = got
        }
    }
    if tv {
        // every season TMDB lists (specials only when some are on disk): details for the episodes on disk,
        // and the guide of what isn't, for the missing and upcoming rows
        let mut seasons: Vec<u32> = it.episodes.iter().map(|e| e.season).collect();
        seasons.extend(v["seasons"].as_array().into_iter().flatten().filter_map(|x| x["season_number"].as_u64()).map(|n| n as u32).filter(|&n| n > 0));
        seasons.sort();
        seasons.dedup();
        seasons.truncate(40);
        let (mut guide, mut fetched) = (Vec::new(), false);
        for sn in seasons {
            let Ok(sv) = c.get(&format!("/tv/{tmdb_id}/season/{sn}"), &[]).await else { continue };
            fetched = true;
            for ev in sv["episodes"].as_array().into_iter().flatten() {
                let n = ev["episode_number"].as_u64().unwrap_or(0) as u32;
                guide.push(Absent { season: sn, episode: n, title: s(ev, "name"), aired: s(ev, "air_date"), upcoming: false });
                let Some(e) = it.episodes.iter_mut().find(|e| e.season == sn && e.episode == n) else { continue };
                if fix || e.title.is_empty() {
                    e.title = s(ev, "name");
                }
                if fix || e.plot.is_empty() {
                    e.plot = s(ev, "overview");
                }
                if fix || e.aired.is_empty() {
                    e.aired = s(ev, "air_date");
                }
                let still = s(ev, "still_path");
                if (fix || e.still.is_empty()) && !still.is_empty() {
                    if let Some(f) = c.image(&still, "w300", &dir.join(format!("{}-{}-still.jpg", it.id, e.id))).await {
                        e.still = f;
                    }
                }
            }
        }
        if fetched {
            it.absent = gaps(&guide, &it.episodes);
            it.guide_at = now();
        }
    }
    Ok(())
}

/// Puts a fetched item back into the library, keeping what changed while we were waiting on TMDB.
fn store(d: &mut Data, mut it: Item) {
    if let Some(slot) = d.items.iter_mut().find(|x| x.id == it.id) {
        it.state = slot.state.clone();
        it.last_played = slot.last_played;
        it.resume = slot.resume;
        it.length = slot.length;
        if slot.hand_poster && it.tmdb_id == slot.tmdb_id {
            // a cover picked by hand while TMDB was being asked stays
            it.poster = slot.poster.clone();
            it.hand_poster = true;
        }
        if it.imdb_id == slot.imdb_id {
            it.imdb_rating = slot.imdb_rating.clone();
            it.rt_rating = slot.rt_rating.clone();
            it.mc_rating = slot.mc_rating.clone();
            it.omdb_tried = slot.omdb_tried;
        } else {
            // a different title now: its scores are fetched again
            (it.imdb_rating, it.rt_rating, it.mc_rating, it.omdb_tried) = Default::default();
        }
        for e in it.episodes.iter_mut() {
            if let Some(o) = slot.episodes.iter().find(|o| o.id == e.id) {
                e.state = o.state.clone();
                e.last_played = o.last_played;
                e.resume = o.resume;
                e.length = o.length;
            }
        }
        *slot = it;
    }
}

pub async fn enrich(app: AppHandle) -> Result<(), String> {
    let (key, todo, dir) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        let todo: Vec<_> = d
            .items
            .iter()
            .filter(|i| {
                !i.tmdb_tried
                    || (i.poster.is_empty() && !i.tmdb_id.is_empty())
                    || (i.kind == "show" && !i.tmdb_id.is_empty() && now().saturating_sub(i.guide_at) > 7 * 86400)
            })
            .cloned()
            .collect();
        (
            d.settings.tmdb_key.trim().to_string(),
            todo,
            d.dir.join("art"),
        )
    };
    if key.is_empty() {
        return Err("Add a TMDB key in the Booth first.".into());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let c = client(key)?;
    let total = todo.len();
    for (n, mut it) in todo.into_iter().enumerate() {
        let _ = app.emit(
            "metadata-progress",
            serde_json::json!({ "done": n, "total": total, "title": it.title }),
        );
        let tv = it.kind == "show";
        let kind = if tv { "tv" } else { "movie" };
        let mut tmdb_id = it.tmdb_id.clone();
        if tmdb_id.is_empty() && !it.imdb_id.is_empty() {
            if let Ok(v) = c
                .get(
                    &format!("/find/{}", it.imdb_id),
                    &[("external_source", "imdb_id".into())],
                )
                .await
            {
                let list = if tv { "tv_results" } else { "movie_results" };
                tmdb_id = v[list][0]["id"]
                    .as_i64()
                    .map(|x| x.to_string())
                    .unwrap_or_default();
            }
        }
        if tmdb_id.is_empty() {
            let mut q = vec![("query", it.title.clone())];
            if it.year > 0 {
                q.push((
                    if tv { "first_air_date_year" } else { "year" },
                    it.year.to_string(),
                ));
            }
            match c.get(&format!("/search/{kind}"), &q).await {
                Ok(v) => {
                    tmdb_id = v["results"][0]["id"]
                        .as_i64()
                        .map(|x| x.to_string())
                        .unwrap_or_default()
                }
                Err(e) if e.contains("rejected") => return Err(e),
                Err(_) => {}
            }
        }
        if !tmdb_id.is_empty() {
            let before = it.clone();
            if details(&c, &mut it, &tmdb_id, &dir, false).await.is_err() {
                it = before;
            }
        }
        it.tmdb_tried = true;
        let st = app.state::<AppState>();
        let mut d = st.0.lock().unwrap();
        store(&mut d, it);
        if n % 10 == 9 {
            let _ = save(&d);
        }
    }
    let st = app.state::<AppState>();
    let d = st.0.lock().unwrap();
    save(&d)?;
    let _ = app.emit(
        "metadata-progress",
        serde_json::json!({ "done": total, "total": total, "title": "" }),
    );
    Ok(())
}

fn key_and_item(
    app: &AppHandle,
    id: Option<&str>,
) -> Result<(String, Option<Item>, std::path::PathBuf), String> {
    let st = app.state::<AppState>();
    let d = st.0.lock().unwrap();
    let key = d.settings.tmdb_key.trim().to_string();
    if key.is_empty() {
        return Err("Add a TMDB key in the Booth first.".into());
    }
    Ok((
        key,
        id.and_then(|id| d.items.iter().find(|i| i.id == id).cloned()),
        d.dir.join("art"),
    ))
}

/// Splits a trailing year off a typed query: "heat 1995" searches "heat" in 1995.
fn split_year(q: &str) -> (String, Option<u32>) {
    let q = q.trim();
    if let Some((head, tail)) = q.rsplit_once(' ') {
        let tail = tail.trim_matches(|c| c == '(' || c == ')');
        if let Ok(y) = tail.parse::<u32>() {
            if (1880..=2100).contains(&y) && !head.trim().is_empty() {
                return (head.trim().to_string(), Some(y));
            }
        }
    }
    (q.to_string(), None)
}

/// Hand search for the fix-match screen: films or series, like the item being fixed.
pub async fn search(app: AppHandle, query: String, kind: String) -> Result<Vec<Value>, String> {
    let (key, _, _) = key_and_item(&app, None)?;
    let (text, year) = split_year(&query);
    if text.is_empty() {
        return Ok(vec![]);
    }
    let tv = kind == "show";
    let c = client(key)?;
    let path = if tv { "/search/tv" } else { "/search/movie" };
    let mut q = vec![("query", text), ("include_adult", "false".into())];
    if let Some(y) = year {
        q.push((
            if tv { "first_air_date_year" } else { "year" },
            y.to_string(),
        ));
    }
    let mut v = c.get(path, &q).await?;
    // the number may be part of the title ("Blade Runner 2049"): try the whole query too
    if year.is_some() && v["results"].as_array().map_or(true, |a| a.is_empty()) {
        v = c
            .get(
                path,
                &[
                    ("query", query.trim().to_string()),
                    ("include_adult", "false".into()),
                ],
            )
            .await?;
    }
    Ok(v["results"]
        .as_array()
        .map(|a| {
            a.iter().take(12).map(|r| {
        let date = s(r, if tv { "first_air_date" } else { "release_date" });
        let poster = s(r, "poster_path");
        serde_json::json!({
            "id": r["id"].as_i64().map(|x| x.to_string()).unwrap_or_default(),
            "title": s(r, if tv { "name" } else { "title" }),
            "original": s(r, if tv { "original_name" } else { "original_title" }),
            "year": date.get(0..4).and_then(|y| y.parse::<u32>().ok()).unwrap_or(0),
            "kind": if tv { "show" } else { "movie" },
            "overview": s(r, "overview"),
            "poster": if poster.is_empty() { String::new() } else { format!("{}/w185{poster}", img()) },
        })
    }).collect()
        })
        .unwrap_or_default())
}

/// TheTVDB id of a TMDB series, which Fanart.tv looks series up by.
pub async fn tvdb_id(key: &str, tmdb_id: &str) -> Option<String> {
    let v = client(key.to_string()).ok()?.get(&format!("/tv/{tmdb_id}/external_ids"), &[]).await.ok()?;
    v["tvdb_id"].as_u64().map(|t| t.to_string())
}

/// Covers to choose from on the Find cover screen: the title's own TMDB posters (English and textless first),
/// then the main poster of each search result for `query`.
pub async fn covers(app: AppHandle, id: String, query: String) -> Result<Vec<Value>, String> {
    let (key, item, _) = key_and_item(&app, Some(&id))?;
    let it = item.ok_or("That title is no longer in the library.")?;
    let c = client(key)?;
    let tv = it.kind == "show";
    let kind = if tv { "tv" } else { "movie" };
    let mut out: Vec<Value> = Vec::new();
    let mut add = |path: String, title: String, year: u32, note: String| {
        if !path.is_empty() && !out.iter().any(|o| o["path"] == path.as_str()) {
            out.push(serde_json::json!({ "path": path, "thumb": format!("{}/w342{path}", img()), "title": title, "year": year, "note": note }));
        }
    };
    if !it.tmdb_id.is_empty() {
        match c.get(&format!("/{kind}/{}/images", it.tmdb_id), &[("include_image_language", "en,null".into())]).await {
            Ok(v) => {
                let mut ps: Vec<&Value> = v["posters"].as_array().map(|a| a.iter().collect()).unwrap_or_default();
                ps.sort_by(|a, b| b["vote_average"].as_f64().unwrap_or(0.0).total_cmp(&a["vote_average"].as_f64().unwrap_or(0.0)));
                for p in ps.into_iter().take(30) {
                    let lang = if p["iso_639_1"].is_null() { "No text".to_string() } else { s(p, "iso_639_1").to_uppercase() };
                    add(s(p, "file_path"), it.title.clone(), it.year, format!("{lang} · {}×{}", p["width"].as_u64().unwrap_or(0), p["height"].as_u64().unwrap_or(0)));
                }
            }
            Err(e) if e.contains("rejected") => return Err(e),
            Err(_) => {}
        }
    }
    let (text, year) = split_year(&query);
    if !text.is_empty() {
        let mut q = vec![("query", text), ("include_adult", "false".into())];
        if let Some(y) = year {
            q.push((if tv { "first_air_date_year" } else { "year" }, y.to_string()));
        }
        let v = c.get(&format!("/search/{kind}"), &q).await?;
        for r in v["results"].as_array().into_iter().flatten().take(12) {
            let date = s(r, if tv { "first_air_date" } else { "release_date" });
            add(s(r, "poster_path"), s(r, if tv { "name" } else { "title" }), date.get(0..4).and_then(|y| y.parse().ok()).unwrap_or(0), "Main poster".into());
        }
    }
    Ok(out)
}

/// A TMDB image path as the cover search gives it: "/" and a plain file name.
pub fn cover_path_ok(p: &str) -> bool {
    let name = p.strip_prefix('/').unwrap_or("");
    !name.is_empty() && name.len() < 120 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.') && !name.contains("..") && (name.ends_with(".jpg") || name.ends_with(".png"))
}

/// Saves the picked cover locally and makes it the poster; it wins over NFO, folder and TMDB art from now on.
pub async fn set_cover(app: AppHandle, id: String, path: String) -> Result<(), String> {
    if !cover_path_ok(&path) {
        return Err("That isn't a cover from the search.".into());
    }
    let (key, item, dir) = key_and_item(&app, Some(&id))?;
    let it = item.ok_or("That title is no longer in the library.")?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let dest = dir.join(format!("{}-cover-{}", it.id, &path[1..]));
    let f = client(key)?.image(&path, "w780", &dest).await.ok_or("Couldn't download that cover. The old one stays.")?;
    let st = app.state::<AppState>();
    let mut d = st.0.lock().unwrap();
    let slot = d.items.iter_mut().find(|x| x.id == id).ok_or("That title is no longer in the library.")?;
    let old = std::mem::replace(&mut slot.poster, f.clone());
    slot.hand_poster = true;
    save(&d)?;
    // a cover we downloaded ourselves goes; the user's own files stay
    if !old.is_empty() && old != f && Path::new(&old).starts_with(&dir) {
        let _ = fs::remove_file(&old);
    }
    Ok(())
}

/// Replaces an item's match with the one picked by hand. Nothing is changed unless every step succeeds.
pub async fn fix(app: AppHandle, id: String, tmdb_id: String) -> Result<(), String> {
    let (key, item, dir) = key_and_item(&app, Some(&id))?;
    let mut it = item.ok_or("That title is no longer in the library.")?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let old = [it.poster.clone(), it.fanart.clone()];
    details(&client(key)?, &mut it, &tmdb_id, &dir, true).await?;
    it.tmdb_tried = true;
    let st = app.state::<AppState>();
    let mut d = st.0.lock().unwrap();
    store(&mut d, it.clone());
    save(&d)?;
    // old art we downloaded ourselves goes; files from the user's own folders stay
    for f in old {
        let p = Path::new(&f);
        if !f.is_empty() && p.starts_with(&dir) && f != it.poster && f != it.fanart {
            let _ = fs::remove_file(p);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{cover_path_ok, split_year};

    #[test]
    fn cover_paths() {
        assert!(cover_path_ok("/kqjL17yufvn9OVLyXYpvtyrFfak.jpg"));
        assert!(!cover_path_ok("/../../etc/passwd.jpg"));
        assert!(!cover_path_ok("https://evil.example/x.jpg"));
        assert!(!cover_path_ok("/a/b.jpg"));
        assert!(!cover_path_ok("/x.exe"));
        assert!(!cover_path_ok("/"));
    }
    #[test]
    fn year_in_query() {
        assert_eq!(split_year("heat 1995"), ("heat".into(), Some(1995)));
        assert_eq!(split_year("Heat (1995)"), ("Heat".into(), Some(1995)));
        assert_eq!(split_year("2001"), ("2001".into(), None));
        assert_eq!(
            split_year("blade runner 2049"),
            ("blade runner".into(), Some(2049))
        );
        assert_eq!(split_year("  "), ("".into(), None));
    }
}

//! Fills in posters, backdrops and details from TMDB with the user's own key.
//! Images are saved next to the library so everything still works offline.
use crate::{save, AppState};
use serde_json::Value;
use std::fs;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://api.themoviedb.org/3";
const IMG: &str = "https://image.tmdb.org/t/p";

struct Client {
    http: reqwest::Client,
    key: String,
}

impl Client {
    async fn get(&self, path: &str, query: &[(&str, String)]) -> Result<Value, String> {
        let mut req = self.http.get(format!("{API}{path}")).query(query);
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
        let bytes = self.http.get(format!("{IMG}/{size}{path}")).send().await.ok()?.error_for_status().ok()?.bytes().await.ok()?;
        fs::write(dest, &bytes).ok()?;
        Some(dest.to_string_lossy().into_owned())
    }
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
}

pub async fn enrich(app: AppHandle) -> Result<(), String> {
    let (key, todo, dir) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        let todo: Vec<_> = d.items.iter().filter(|i| !i.tmdb_tried || (i.poster.is_empty() && !i.tmdb_id.is_empty())).cloned().collect();
        (d.settings.tmdb_key.trim().to_string(), todo, d.dir.join("art"))
    };
    if key.is_empty() {
        return Err("Add a TMDB key in the Booth first.".into());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let c = Client { http: reqwest::Client::builder().timeout(std::time::Duration::from_secs(20)).build().map_err(|e| e.to_string())?, key };
    let total = todo.len();
    for (n, mut it) in todo.into_iter().enumerate() {
        let _ = app.emit("metadata-progress", serde_json::json!({ "done": n, "total": total, "title": it.title }));
        let tv = it.kind == "show";
        let kind = if tv { "tv" } else { "movie" };
        let mut tmdb_id = it.tmdb_id.clone();
        if tmdb_id.is_empty() && !it.imdb_id.is_empty() {
            if let Ok(v) = c.get(&format!("/find/{}", it.imdb_id), &[("external_source", "imdb_id".into())]).await {
                let list = if tv { "tv_results" } else { "movie_results" };
                tmdb_id = v[list][0]["id"].as_i64().map(|x| x.to_string()).unwrap_or_default();
            }
        }
        if tmdb_id.is_empty() {
            let mut q = vec![("query", it.title.clone())];
            if it.year > 0 {
                q.push((if tv { "first_air_date_year" } else { "year" }, it.year.to_string()));
            }
            match c.get(&format!("/search/{kind}"), &q).await {
                Ok(v) => tmdb_id = v["results"][0]["id"].as_i64().map(|x| x.to_string()).unwrap_or_default(),
                Err(e) if e.contains("rejected") => return Err(e),
                Err(_) => {}
            }
        }
        if !tmdb_id.is_empty() {
            if let Ok(v) = c.get(&format!("/{kind}/{tmdb_id}"), &[("append_to_response", "credits,release_dates,content_ratings".into())]).await {
                it.tmdb_id = tmdb_id.clone();
                if it.source != "nfo" {
                    let t = s(&v, if tv { "name" } else { "title" });
                    if !t.is_empty() {
                        it.title = t;
                    }
                    let date = s(&v, if tv { "first_air_date" } else { "release_date" });
                    if let Some(y) = date.get(0..4).and_then(|y| y.parse().ok()) {
                        it.year = y;
                    }
                    it.source = "tmdb".into();
                }
                if it.original_title.is_empty() {
                    it.original_title = s(&v, if tv { "original_name" } else { "original_title" });
                }
                if it.plot.is_empty() {
                    it.plot = s(&v, "overview");
                }
                if it.tagline.is_empty() {
                    it.tagline = s(&v, "tagline");
                }
                if it.genres.is_empty() {
                    it.genres = v["genres"].as_array().map(|a| a.iter().map(|g| s(g, "name")).collect()).unwrap_or_default();
                }
                if it.rating == 0.0 {
                    it.rating = v["vote_average"].as_f64().unwrap_or(0.0) as f32;
                }
                if it.runtime == 0 {
                    it.runtime = v["runtime"].as_u64().or_else(|| v["episode_run_time"][0].as_u64()).unwrap_or(0) as u32;
                }
                if it.director.is_empty() {
                    it.director = v["credits"]["crew"].as_array().map(|a| a.iter().filter(|p| s(p, "job") == "Director").map(|p| s(p, "name")).collect::<Vec<_>>().join(", ")).unwrap_or_default();
                    if it.director.is_empty() && tv {
                        it.director = v["created_by"].as_array().map(|a| a.iter().map(|p| s(p, "name")).collect::<Vec<_>>().join(", ")).unwrap_or_default();
                    }
                }
                if it.cast.is_empty() {
                    it.cast = v["credits"]["cast"].as_array().map(|a| a.iter().take(8).map(|p| s(p, "name")).collect()).unwrap_or_default();
                }
                if it.mpaa.is_empty() && !tv {
                    it.mpaa = v["release_dates"]["results"].as_array().and_then(|a| a.iter().find(|r| s(r, "iso_3166_1") == "US")).and_then(|r| r["release_dates"].as_array()).and_then(|d| d.iter().map(|x| s(x, "certification")).find(|c| !c.is_empty())).unwrap_or_default();
                }
                if it.poster.is_empty() {
                    let p = s(&v, "poster_path");
                    if !p.is_empty() {
                        it.poster = c.image(&p, "w500", &dir.join(format!("{}-poster.jpg", it.id))).await.unwrap_or_default();
                    }
                }
                if it.fanart.is_empty() {
                    let p = s(&v, "backdrop_path");
                    if !p.is_empty() {
                        it.fanart = c.image(&p, "w1280", &dir.join(format!("{}-fanart.jpg", it.id))).await.unwrap_or_default();
                    }
                }
                if tv {
                    // episode titles for the seasons on disk
                    let mut seasons: Vec<u32> = it.episodes.iter().map(|e| e.season).collect();
                    seasons.dedup();
                    for sn in seasons {
                        if let Ok(sv) = c.get(&format!("/tv/{tmdb_id}/season/{sn}"), &[]).await {
                            for e in it.episodes.iter_mut().filter(|e| e.season == sn && e.title.is_empty()) {
                                if let Some(ev) = sv["episodes"].as_array().and_then(|a| a.iter().find(|x| x["episode_number"].as_u64() == Some(e.episode as u64))) {
                                    e.title = s(ev, "name");
                                }
                            }
                        }
                    }
                }
            }
        }
        it.tmdb_tried = true;
        let st = app.state::<AppState>();
        let mut d = st.0.lock().unwrap();
        if let Some(slot) = d.items.iter_mut().find(|x| x.id == it.id) {
            // keep watch state changed while we were fetching
            it.state = slot.state.clone();
            it.last_played = slot.last_played;
            *slot = it;
        }
        if n % 10 == 9 {
            let _ = save(&d);
        }
    }
    let st = app.state::<AppState>();
    let d = st.0.lock().unwrap();
    save(&d)?;
    let _ = app.emit("metadata-progress", serde_json::json!({ "done": total, "total": total, "title": "" }));
    Ok(())
}

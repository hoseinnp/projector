//! IMDb, Rotten Tomatoes and Metacritic scores from OMDb, with the user's own key.
//! Scores are kept on the item, so they still show offline and without a key.
use crate::library::Item;
use crate::{save, AppState};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://www.omdbapi.com/";

/// Writes the scores in an OMDb reply into `it`. Ok(false): OMDb has no such title.
/// Err: the key or the daily limit is the problem, so the run should stop.
pub fn apply(it: &mut Item, v: &Value) -> Result<bool, String> {
    let s = |k: &str| v.get(k).and_then(|x| x.as_str()).filter(|x| !x.is_empty() && *x != "N/A").unwrap_or("").to_string();
    if v["Response"] != "True" {
        let e = s("Error");
        if e.contains("API key") || e.contains("No API") {
            return Err("OMDb rejected the key. Check it in the Booth.".into());
        }
        if e.contains("limit") {
            return Err("OMDb's daily limit is used up. The rest come with the next fetch tomorrow.".into());
        }
        return Ok(false);
    }
    let from = |src: &str| {
        v["Ratings"].as_array().and_then(|a| a.iter().find(|r| r["Source"] == src)).and_then(|r| r["Value"].as_str()).unwrap_or("").to_string()
    };
    it.imdb_rating = s("imdbRating");
    it.rt_rating = from("Rotten Tomatoes");
    it.mc_rating = match s("Metascore") {
        m if !m.is_empty() => m,
        _ => from("Metacritic").split('/').next().unwrap_or("").to_string(),
    };
    if it.imdb_id.is_empty() {
        it.imdb_id = s("imdbID");
    }
    Ok(true)
}

async fn lookup(http: &reqwest::Client, key: &str, it: &Item) -> Result<Value, String> {
    let mut q = vec![("apikey", key.to_string())];
    if it.imdb_id.starts_with("tt") {
        q.push(("i", it.imdb_id.clone()));
    } else {
        q.push(("t", it.title.clone()));
        q.push(("type", if it.kind == "show" { "series" } else { "movie" }.into()));
        if it.year > 0 {
            q.push(("y", it.year.to_string()));
        }
    }
    // a throwaway stand-in server for tests; normally unset
    let url = std::env::var("PROJECTOR_OMDB_URL").unwrap_or_else(|_| API.into());
    // OMDb answers a bad key with 401 and a JSON reason, so the body is read whatever the status
    let res = http.get(url).query(&q).send().await.map_err(|_| "Couldn't reach OMDb. Scores fetched earlier stay.".to_string())?;
    res.json().await.map_err(|e| e.to_string())
}

/// Fetches scores for titles that have none yet, or only for `only` (a title just fixed by hand).
/// Stops at the first key, limit or network problem; titles not reached are tried on the next fetch.
pub async fn rate(app: AppHandle, only: Option<String>) -> Result<(), String> {
    let (key, todo) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        let todo: Vec<Item> = d.items.iter().filter(|i| only.as_ref().map_or(!i.omdb_tried, |id| &i.id == id)).cloned().collect();
        (d.settings.omdb_key.trim().to_string(), todo)
    };
    if key.is_empty() || todo.is_empty() {
        return Ok(());
    }
    let http = reqwest::Client::builder().timeout(std::time::Duration::from_secs(15)).build().map_err(|e| e.to_string())?;
    let total = todo.len();
    let mut out = Ok(());
    for (n, mut it) in todo.into_iter().enumerate() {
        if only.is_none() {
            let _ = app.emit("metadata-progress", serde_json::json!({ "done": n, "total": total, "title": it.title }));
        }
        let got = match lookup(&http, &key, &it).await.and_then(|v| apply(&mut it, &v)) {
            Ok(g) => g,
            Err(e) => {
                out = Err(e);
                break;
            }
        };
        let st = app.state::<AppState>();
        let mut d = st.0.lock().unwrap();
        if let Some(slot) = d.items.iter_mut().find(|x| x.id == it.id) {
            if got {
                slot.imdb_rating = it.imdb_rating;
                slot.rt_rating = it.rt_rating;
                slot.mc_rating = it.mc_rating;
                if slot.imdb_id.is_empty() {
                    slot.imdb_id = it.imdb_id;
                }
            }
            slot.omdb_tried = true;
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
    fn reads_scores() {
        let mut it = Item { title: "Heat".into(), ..Default::default() };
        let v = json!({ "Response": "True", "imdbID": "tt0113277", "imdbRating": "8.3", "Metascore": "76",
            "Ratings": [{ "Source": "Internet Movie Database", "Value": "8.3/10" }, { "Source": "Rotten Tomatoes", "Value": "83%" }, { "Source": "Metacritic", "Value": "76/100" }] });
        assert_eq!(apply(&mut it, &v), Ok(true));
        assert_eq!((&*it.imdb_rating, &*it.rt_rating, &*it.mc_rating, &*it.imdb_id), ("8.3", "83%", "76", "tt0113277"));
    }

    #[test]
    fn missing_scores_stay_empty() {
        // a series: IMDb only, N/A for the rest, and an IMDb id we already had is kept
        let mut it = Item { imdb_id: "tt0903747".into(), ..Default::default() };
        let v = json!({ "Response": "True", "imdbID": "tt9999999", "imdbRating": "9.5", "Metascore": "N/A", "Ratings": [{ "Source": "Internet Movie Database", "Value": "9.5/10" }] });
        assert_eq!(apply(&mut it, &v), Ok(true));
        assert_eq!((&*it.imdb_rating, &*it.rt_rating, &*it.mc_rating, &*it.imdb_id), ("9.5", "", "", "tt0903747"));
        // Metacritic only in Ratings
        let v = json!({ "Response": "True", "Metascore": "N/A", "Ratings": [{ "Source": "Metacritic", "Value": "61/100" }] });
        apply(&mut it, &v).unwrap();
        assert_eq!(it.mc_rating, "61");
    }

    #[test]
    fn errors_keep_cached_scores() {
        let mut it = Item { imdb_rating: "7.0".into(), rt_rating: "90%".into(), ..Default::default() };
        assert_eq!(apply(&mut it, &json!({ "Response": "False", "Error": "Movie not found!" })), Ok(false));
        assert!(apply(&mut it, &json!({ "Response": "False", "Error": "Invalid API key!" })).unwrap_err().contains("rejected"));
        assert!(apply(&mut it, &json!({ "Response": "False", "Error": "Request limit reached!" })).unwrap_err().contains("limit"));
        assert_eq!((&*it.imdb_rating, &*it.rt_rating), ("7.0", "90%"));
    }
}

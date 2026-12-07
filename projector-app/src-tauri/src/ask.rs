//! Plain-words search over the user's own library. With the user's AI key, an OpenAI-compatible chat endpoint
//! ranks library titles against the query; without one (or when it fails) a local text match does.
//! Results are only ever ids of titles in the library.
use crate::library::Item;
use crate::AppState;
use serde_json::{json, Value};
use std::collections::HashSet;
use tauri::{AppHandle, Manager};

const MAX_HITS: usize = 12;
/// titles sent to the AI at most; bigger libraries send their best local matches first
const MAX_CATALOG: usize = 300;
const STOP: &[&str] = &[
    "a", "an", "and", "the", "of", "in", "on", "with", "to", "for", "one", "that", "this", "is", "it", "i", "me", "my", "we", "some", "any", "about", "where", "who", "what", "film", "movie", "show", "series", "something",
];

fn words(q: &str) -> Vec<String> {
    q.to_lowercase()
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .map(|w| w.trim_matches('\'').to_string())
        .filter(|w| !w.is_empty() && !STOP.contains(&w.as_str()))
        .collect()
}

/// How well an item matches the query's words, by plain text: title first, then people, year and the rest.
fn score(it: &Item, q: &str, ws: &[String]) -> u32 {
    let title = format!("{} {}", it.title, it.original_title).to_lowercase();
    let people = format!("{} {}", it.director, it.cast.join(" ")).to_lowercase();
    let rest = format!("{} {} {} {}", it.genres.join(" "), it.plot, it.tagline, it.studio).to_lowercase();
    let mut s = 0;
    let q = q.trim().to_lowercase();
    if q.len() > 2 && title.contains(&q) {
        s += 10;
    }
    for w in ws {
        let decade = w.strip_suffix('s').and_then(|d| d.parse::<u32>().ok()).map(|d| if d < 100 { 1900 + d } else { d });
        if title.contains(w.as_str()) {
            s += 3;
        } else if people.contains(w.as_str()) {
            s += 2;
        } else if w.parse::<u32>().ok() == Some(it.year) && it.year > 0 {
            s += 3;
        } else if decade.is_some_and(|d| d % 10 == 0 && it.year >= d && it.year < d + 10) {
            s += 2;
        } else if w.len() > 2 && rest.contains(w.as_str()) {
            s += 1;
        }
    }
    s
}

/// Library ids by local text match, best first.
pub fn local(items: &[Item], q: &str) -> Vec<String> {
    let ws = words(q);
    let mut v: Vec<(u32, &Item)> = items.iter().map(|i| (score(i, q, &ws), i)).filter(|(s, _)| *s > 0).collect();
    v.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.title.cmp(&b.1.title)));
    v.into_iter().take(MAX_HITS).map(|(_, i)| i.id.clone()).collect()
}

/// One line per title for the prompt, kept short so big libraries stay within a sensible size.
fn catalog(items: &[Item], q: &str) -> String {
    let ws = words(q);
    let mut v: Vec<&Item> = items.iter().collect();
    if v.len() > MAX_CATALOG {
        v.sort_by_key(|i| std::cmp::Reverse(score(i, q, &ws)));
        v.truncate(MAX_CATALOG);
    }
    v.iter()
        .map(|i| {
            let seen = if i.resume > 0 || (i.state != "watched" && i.episodes.iter().any(|e| e.state == "watched")) { "in progress" } else { i.state.as_str() };
            let plot: String = i.plot.chars().take(140).collect();
            let cast = i.cast.iter().take(3).cloned().collect::<Vec<_>>().join(", ");
            format!("{}|{}|{}|{}|{}|{}|{}|{}|{}", i.id, i.title, i.year, if i.kind == "show" { "series" } else { "film" }, i.genres.join(", "), i.director, cast, seen, plot.replace(['\n', '|'], " "))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// The ids in the AI's reply that are really in the library, in its order, without repeats.
pub fn parse_ids(content: &str, known: &HashSet<&str>) -> Vec<String> {
    let pick = |open: char, close: char| -> Option<Value> {
        let (a, b) = (content.find(open)?, content.rfind(close)?);
        serde_json::from_str(content.get(a..=b)?).ok()
    };
    let v = pick('{', '}').map(|o| o["ids"].clone()).filter(|x| x.is_array()).or_else(|| pick('[', ']')).unwrap_or(Value::Null);
    let mut seen = HashSet::new();
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| x.as_str().map(str::to_string).or_else(|| x.as_u64().map(|n| n.to_string())))
        .filter(|id| known.contains(id.as_str()) && seen.insert(id.clone()))
        .take(MAX_HITS)
        .collect()
}

async fn ask_ai(url: &str, key: &str, model: &str, items: &[Item], q: &str) -> Result<Vec<String>, String> {
    let body = json!({
        "model": model,
        "temperature": 0,
        "messages": [
            { "role": "system", "content": "You find titles in the user's own film and TV library. Each catalog line is id|title|year|kind|genres|director|cast|watched state|plot. Read the request in plain words (a mood, a half-remembered plot or title, a decade, people, whether it is watched or in progress) and reply with JSON only: {\"ids\": [...]}, up to 12 catalog ids, best match first. Use only ids from the catalog. If nothing fits, reply {\"ids\": []}." },
            { "role": "user", "content": format!("Catalog:\n{}\n\nRequest: {}", catalog(items, q), q) },
        ],
    });
    let http = reqwest::Client::builder().timeout(std::time::Duration::from_secs(40)).build().map_err(|e| e.to_string())?;
    let res = http
        .post(format!("{}/chat/completions", url.trim().trim_end_matches('/')))
        .bearer_auth(key)
        .json(&body)
        .send()
        .await
        .map_err(|_| "Couldn't reach the AI service.".to_string())?;
    match res.status().as_u16() {
        401 | 403 => return Err("The AI service rejected the key. Check it in the Booth.".into()),
        429 => return Err("The AI service is busy or out of credit.".into()),
        s if s >= 400 => return Err(format!("The AI service answered with an error ({s}). Check the address and model in the Booth.")),
        _ => {}
    }
    let v: Value = res.json().await.map_err(|_| "The AI service sent something unreadable.".to_string())?;
    let content = v["choices"][0]["message"]["content"].as_str().unwrap_or("");
    let known: HashSet<&str> = items.iter().map(|i| i.id.as_str()).collect();
    Ok(parse_ids(content, &known))
}

/// `{ ids, ai, note }`: ranked library ids, whether the AI ranked them, and a calm note when it couldn't.
pub async fn search(app: AppHandle, query: String) -> Result<Value, String> {
    let (items, key, url, model) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        let s = &d.settings;
        (d.items.clone(), s.ai_key.trim().to_string(), s.ai_url.trim().to_string(), s.ai_model.trim().to_string())
    };
    let q = query.trim();
    if q.is_empty() {
        return Ok(json!({ "ids": [], "ai": false, "note": "" }));
    }
    if key.is_empty() {
        return Ok(json!({ "ids": local(&items, q), "ai": false, "note": "" }));
    }
    match ask_ai(if url.is_empty() { crate::AI_URL } else { &url }, &key, if model.is_empty() { crate::AI_MODEL } else { &model }, &items, q).await {
        Ok(ids) => Ok(json!({ "ids": ids, "ai": true, "note": "" })),
        Err(e) => Ok(json!({ "ids": local(&items, q), "ai": false, "note": format!("{e} Showing plain text matches.") })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lib() -> Vec<Item> {
        let mk = |id: &str, title: &str, year: u32, plot: &str, director: &str| Item { id: id.into(), title: title.into(), year, plot: plot.into(), director: director.into(), kind: "movie".into(), state: "unwatched".into(), ..Default::default() };
        vec![
            mk("a1", "Heat", 1995, "A thief and a detective in Los Angeles.", "Michael Mann"),
            mk("b2", "My Neighbor Totoro", 1988, "Two sisters move to the country and meet forest spirits in the rain.", "Hayao Miyazaki"),
            mk("c3", "Collateral", 2004, "A cab driver takes a hitman across Los Angeles.", "Michael Mann"),
        ]
    }

    #[test]
    fn local_match() {
        let l = lib();
        assert_eq!(local(&l, "heat"), vec!["a1"]);
        assert_eq!(local(&l, "michael mann"), vec!["c3", "a1"]); // same score: by title
        assert_eq!(local(&l, "the rainy one with the spirits")[0], "b2");
        assert_eq!(local(&l, "80s"), vec!["b2"]);
        assert_eq!(local(&l, "1995"), vec!["a1"]);
        assert!(local(&l, "xyzzy qwerty").is_empty());
        assert!(local(&l, "the one with a").is_empty());
    }

    #[test]
    fn ai_reply_keeps_only_library_ids() {
        let l = lib();
        let known: HashSet<&str> = l.iter().map(|i| i.id.as_str()).collect();
        assert_eq!(parse_ids(r#"{"ids":["b2","zz9","a1","b2"]}"#, &known), vec!["b2", "a1"]);
        assert_eq!(parse_ids("Sure! ```json\n{\"ids\": [\"c3\"]}\n```", &known), vec!["c3"]);
        assert_eq!(parse_ids(r#"["a1", 42]"#, &known), vec!["a1"]);
        assert!(parse_ids("I could not find anything.", &known).is_empty());
        assert!(parse_ids(r#"{"ids": "a1"}"#, &known).is_empty());
    }

    #[test]
    fn old_settings_load_with_ai_defaults() {
        let s: crate::Settings = serde_json::from_str(r#"{"roots":["D:/Films"],"tmdbKey":"k","sound":false}"#).unwrap();
        assert_eq!((s.roots.len(), s.ai_key.as_str(), s.ai_url.as_str(), s.ai_model.as_str(), s.sound), (1, "", crate::AI_URL, crate::AI_MODEL, false));
    }

    #[test]
    fn catalog_is_capped() {
        let many: Vec<Item> = (0..MAX_CATALOG + 50).map(|n| Item { id: format!("x{n}"), title: format!("Title {n}"), plot: "p".repeat(500), ..Default::default() }).collect();
        let c = catalog(&many, "title 7");
        assert_eq!(c.lines().count(), MAX_CATALOG);
        assert!(c.lines().all(|l| l.len() < 260));
    }
}

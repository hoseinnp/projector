//! Trakt: sign in with a device code, then keep watched state, the watchlist and ratings in step,
//! and show "watching now" while the player is open.
//! Changes made in Projector go into a queue saved with the library, so they reach Trakt even after
//! being made offline.
use crate::library::{now, roll_up, Episode, Item};
use crate::{save, AppState, Data};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const API: &str = "https://api.trakt.tv";
const EXPIRED: &str = "Trakt sign-in has expired. Connect again in the Booth.";

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Trakt {
    pub access: String,
    pub refresh: String,
    pub expires: u64,
    pub user: String,
    pub last_sync: u64,
    /// local film and episode ids that Trakt had as watched after the last sync,
    /// so a title missing on Trakt now can be told apart from one never sent
    pub synced: HashSet<String>,
    pub queue: Vec<Op>,
    /// titles already looked up on Trakt by name
    pub tried: HashSet<String>,
    pub watchlist: Vec<String>,
    pub ratings: HashMap<String, u8>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Op {
    pub path: String,
    pub body: Value,
    /// local ids this op marks watched (add) or unwatched on Trakt
    #[serde(default)]
    pub ids: Vec<String>,
    #[serde(default)]
    pub add: bool,
}

/// What the UI sees: no tokens.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    user: String,
    last_sync: u64,
    watchlist: Vec<String>,
    ratings: HashMap<String, u8>,
    pending: usize,
}

impl Trakt {
    pub fn view(&self) -> View {
        View { user: self.user.clone(), last_sync: self.last_sync, watchlist: self.watchlist.clone(), ratings: self.ratings.clone(), pending: self.queue.len() }
    }
    pub fn connected(&self) -> bool {
        !self.access.is_empty()
    }
}

struct Client {
    http: reqwest::Client,
    id: String,
    secret: String,
}

impl Client {
    fn new(app: &AppHandle) -> Result<Client, String> {
        let (id, secret) = with(app, |d| (d.settings.trakt_id.trim().to_string(), d.settings.trakt_secret.trim().to_string()));
        if id.is_empty() || secret.is_empty() {
            return Err("Add your Trakt client ID and secret in the Booth first.".into());
        }
        // Trakt's firewall turns away requests without a user agent
        let http = reqwest::Client::builder().user_agent("Projector/0.1").timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())?;
        Ok(Client { http, id, secret })
    }
    async fn call(&self, method: Method, path: &str, token: Option<&str>, body: Option<&Value>) -> Result<(u16, Value), String> {
        let mut r = self.http.request(method, format!("{API}{path}")).header("trakt-api-version", "2").header("trakt-api-key", &self.id);
        if let Some(t) = token {
            r = r.bearer_auth(t);
        }
        if let Some(b) = body {
            r = r.json(b);
        }
        let res = r.send().await.map_err(|_| "Trakt can't be reached right now.".to_string())?;
        let st = res.status().as_u16();
        Ok((st, res.json().await.unwrap_or(Value::Null)))
    }
    async fn get(&self, path: &str, token: &str) -> Result<Value, String> {
        match self.call(Method::GET, path, Some(token), None).await? {
            (200..=299, v) => Ok(v),
            (401 | 403, _) => Err(EXPIRED.into()),
            (st, _) => Err(format!("Trakt answered {st} for {path}.")),
        }
    }
}

fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Data) -> T) -> T {
    let st = app.state::<AppState>();
    let mut d = st.0.lock().unwrap();
    f(&mut d)
}

fn arr(v: &Value) -> &[Value] {
    v.as_array().map(|a| a.as_slice()).unwrap_or(&[])
}

fn store_tokens(d: &mut Data, v: &Value) {
    d.trakt.access = v["access_token"].as_str().unwrap_or("").into();
    d.trakt.refresh = v["refresh_token"].as_str().unwrap_or("").into();
    d.trakt.expires = v["created_at"].as_u64().unwrap_or_else(now) + v["expires_in"].as_u64().unwrap_or(0);
}

/// A valid access token, refreshed when it is about to run out.
async fn token(app: &AppHandle, c: &Client) -> Result<String, String> {
    let (access, refresh, expires) = with(app, |d| (d.trakt.access.clone(), d.trakt.refresh.clone(), d.trakt.expires));
    if access.is_empty() {
        return Err("Connect Trakt in the Booth first.".into());
    }
    if expires > now() + 3600 {
        return Ok(access);
    }
    let body = json!({ "refresh_token": refresh, "client_id": c.id, "client_secret": c.secret, "redirect_uri": "urn:ietf:wg:oauth:2.0:oob", "grant_type": "refresh_token" });
    match c.call(Method::POST, "/oauth/token", None, Some(&body)).await? {
        (200, v) => with(app, |d| {
            store_tokens(d, &v);
            let _ = save(d);
            Ok(d.trakt.access.clone())
        }),
        _ => Err(EXPIRED.into()),
    }
}

// ---- sign in ----

static POLLING: AtomicBool = AtomicBool::new(false);

/// Starts the device-code sign-in: opens trakt.tv/activate and returns the code to type there.
/// The result arrives later as a `trakt-auth` event.
pub async fn connect(app: AppHandle) -> Result<Value, String> {
    let c = Client::new(&app)?;
    let (st, v) = c.call(Method::POST, "/oauth/device/code", None, Some(&json!({ "client_id": c.id }))).await?;
    if st != 200 {
        return Err("Trakt didn't accept the client ID. Check it in the Booth.".into());
    }
    let code = v["device_code"].as_str().unwrap_or("").to_string();
    let url = v["verification_url"].as_str().unwrap_or("https://trakt.tv/activate").to_string();
    let mut wait = v["interval"].as_u64().unwrap_or(5);
    let until = now() + v["expires_in"].as_u64().unwrap_or(600);
    let _ = std::process::Command::new("explorer").arg(&url).spawn();
    // shortcut: a second Connect while one is waiting only reuses the running poll, which keeps the first code
    if !POLLING.swap(true, Ordering::SeqCst) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let body = json!({ "code": code, "client_id": c.id, "client_secret": c.secret });
            let result = loop {
                sleep(wait).await;
                if now() > until {
                    break Err("The code ran out. Press Connect to get a new one.".to_string());
                }
                match c.call(Method::POST, "/oauth/device/token", None, Some(&body)).await {
                    Ok((200, v)) => {
                        with(&app, |d| store_tokens(d, &v));
                        let user = match token(&app, &c).await {
                            Ok(t) => c.get("/users/settings", &t).await.ok().and_then(|u| u["user"]["username"].as_str().map(String::from)).unwrap_or_default(),
                            Err(_) => String::new(),
                        };
                        break with(&app, |d| {
                            d.trakt.user = if user.is_empty() { "you".into() } else { user };
                            save(d).map(|_| d.trakt.user.clone())
                        });
                    }
                    Ok((400, _)) | Err(_) => {} // not approved yet, or a network blip
                    Ok((429, _)) => wait += 1,
                    Ok((418, _)) => break Err("Sign-in was declined on Trakt.".into()),
                    Ok((410, _)) => break Err("The code ran out. Press Connect to get a new one.".into()),
                    Ok((st, _)) => break Err(format!("Trakt sign-in failed ({st}).")),
                }
            };
            POLLING.store(false, Ordering::SeqCst);
            let _ = app.emit("trakt-auth", match result {
                Ok(user) => json!({ "ok": true, "user": user }),
                Err(e) => json!({ "ok": false, "error": e }),
            });
        });
    }
    Ok(json!({ "userCode": v["user_code"], "url": url }))
}

async fn sleep(secs: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_secs(secs))).await;
}

pub async fn disconnect(app: AppHandle) -> Result<(), String> {
    if let (Ok(c), access) = (Client::new(&app), with(&app, |d| d.trakt.access.clone())) {
        let _ = c.call(Method::POST, "/oauth/revoke", None, Some(&json!({ "token": access, "client_id": c.id, "client_secret": c.secret }))).await;
    }
    with(&app, |d| {
        d.trakt = Trakt::default();
        save(d)
    })
}

// ---- bodies ----

fn ids(it: &Item) -> Option<Value> {
    let mut ids = json!({});
    if let Ok(n) = it.tmdb_id.parse::<u64>() {
        ids["tmdb"] = n.into();
    }
    if !it.imdb_id.is_empty() {
        ids["imdb"] = it.imdb_id.clone().into();
    }
    (ids.as_object()?.len() > 0).then_some(ids)
}

/// One entry for /sync/history or /sync/ratings: (section, entry). `extra` goes on the film, episode or series.
fn entry(it: &Item, ep: Option<&Episode>, extra: Value) -> Option<(&'static str, Value)> {
    let ids = ids(it)?;
    let mut leaf = if extra.is_object() { extra } else { json!({}) };
    Some(match (it.kind == "show", ep) {
        (false, _) => {
            leaf["ids"] = ids;
            ("movies", leaf)
        }
        (true, None) => {
            leaf["ids"] = ids;
            ("shows", leaf)
        }
        (true, Some(e)) => {
            leaf["number"] = e.episode.into();
            ("shows", json!({ "ids": ids, "seasons": [{ "number": e.season, "episodes": [leaf] }] }))
        }
    })
}

fn group(entries: Vec<(&'static str, Value)>) -> Value {
    let mut body = json!({ "movies": [], "shows": [] });
    for (k, v) in entries {
        body[k].as_array_mut().unwrap().push(v);
    }
    body
}

fn find<'a>(d: &'a Data, id: &str, ep: Option<&str>) -> Option<(&'a Item, Option<&'a Episode>)> {
    let it = d.items.iter().find(|i| i.id == id)?;
    match ep {
        Some(e) => Some((it, Some(it.episodes.iter().find(|x| x.id == e)?))),
        None => Some((it, None)),
    }
}

// ---- pushing changes ----

static FLUSHING: AtomicBool = AtomicBool::new(false);

/// Sends queued changes in order. A change Trakt refuses outright is dropped so it can't block the rest.
async fn flush(app: &AppHandle) -> Result<(), String> {
    if FLUSHING.swap(true, Ordering::SeqCst) {
        return Ok(()); // the running flush picks up whatever was just queued
    }
    let r: Result<(), String> = async {
        let c = Client::new(app)?;
        loop {
            let Some(op) = with(app, |d| d.trakt.queue.first().cloned()) else { return Ok(()) };
            let t = token(app, &c).await?;
            let (st, _) = c.call(Method::POST, &op.path, Some(&t), Some(&op.body)).await?;
            match st {
                401 | 403 => return Err(EXPIRED.to_string()),
                429 | 500.. => return Err(format!("Trakt is busy ({st}). Changes wait for the next sync.")),
                _ => {}
            }
            let more = with(app, |d| {
                d.trakt.queue.remove(0);
                if (200..300).contains(&st) {
                    for id in &op.ids {
                        if op.add {
                            d.trakt.synced.insert(id.clone());
                        } else {
                            d.trakt.synced.remove(id);
                        }
                    }
                }
                let _ = save(d);
                !d.trakt.queue.is_empty()
            });
            if more {
                sleep(1).await; // Trakt allows about one write a second
            }
        }
    }
    .await;
    FLUSHING.store(false, Ordering::SeqCst);
    r
}

fn queue_and_send(app: &AppHandle, d: &mut Data, op: Op) {
    d.trakt.queue.push(op);
    let _ = save(d);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = flush(&app).await;
    });
}

/// Called after a film or episode is marked watched or unwatched in Projector.
pub fn changed(app: &AppHandle, d: &mut Data, id: &str, ep: Option<&str>, watched: bool) {
    if !d.trakt.connected() {
        return;
    }
    let Some((it, e)) = find(d, id, ep) else { return };
    let local = e.map(|e| e.id.clone()).unwrap_or_else(|| it.id.clone());
    // finished in the player: ending the scrobble records the play and clears "watching now"
    if watched && d.watching.as_ref().is_some_and(|(wi, we)| wi == id && we.as_deref() == ep) {
        if let Some(body) = scrobble_body(it, e, 100.0) {
            d.watching = None;
            let (app, id, ep) = (app.clone(), id.to_string(), ep.map(String::from));
            tauri::async_runtime::spawn(async move {
                if !send_scrobble(&app, "stop", body).await {
                    with(&app, |d| changed_history(&app, d, &id, ep.as_deref(), true));
                } else {
                    with(&app, |d| {
                        d.trakt.synced.insert(local);
                        let _ = save(d);
                    });
                }
            });
            return;
        }
    }
    changed_history(app, d, id, ep, watched);
}

fn changed_history(app: &AppHandle, d: &mut Data, id: &str, ep: Option<&str>, watched: bool) {
    let Some((it, e)) = find(d, id, ep) else { return };
    // no watched_at: Trakt records it as now
    let Some(en) = entry(it, e, json!({})) else { return };
    let local = e.map(|e| e.id.clone()).unwrap_or_else(|| it.id.clone());
    let path = if watched { "/sync/history" } else { "/sync/history/remove" };
    queue_and_send(app, d, Op { path: path.into(), body: group(vec![en]), ids: vec![local], add: watched });
}

/// Rates a film or series 1 to 10 on Trakt; 0 removes the rating.
pub fn rate(app: &AppHandle, d: &mut Data, id: &str, rating: u8) -> Result<(), String> {
    if !d.trakt.connected() {
        return Err("Connect Trakt in the Booth first.".into());
    }
    let (it, _) = find(d, id, None).ok_or("not in library")?;
    let extra = if rating > 0 { json!({ "rating": rating.min(10), "rated_at": iso(now()) }) } else { json!({}) };
    let en = entry(it, None, extra).ok_or("Trakt doesn't know this title yet. Fetch details in the Booth or sync first.")?;
    let path = if rating > 0 { "/sync/ratings" } else { "/sync/ratings/remove" };
    if rating > 0 {
        d.trakt.ratings.insert(id.into(), rating.min(10));
    } else {
        d.trakt.ratings.remove(id);
    }
    queue_and_send(app, d, Op { path: path.into(), body: group(vec![en]), ids: vec![], add: false });
    Ok(())
}

fn iso(secs: u64) -> String {
    // days-from-civil, so no date crate is needed for a few timestamps
    let s = secs as i64;
    let (days, rem) = (s.div_euclid(86400), s.rem_euclid(86400));
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.000Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

// ---- watching now ----

fn scrobble_body(it: &Item, ep: Option<&Episode>, progress: f32) -> Option<Value> {
    let ids = ids(it)?;
    Some(match ep {
        Some(e) => json!({ "show": { "ids": ids }, "episode": { "season": e.season, "number": e.episode }, "progress": progress }),
        None => json!({ "movie": { "ids": ids }, "progress": progress }),
    })
}

async fn send_scrobble(app: &AppHandle, action: &str, body: Value) -> bool {
    let Ok(c) = Client::new(app) else { return false };
    let Ok(t) = token(app, &c).await else { return false };
    // 409 means Trakt already has this play, which is what we wanted
    matches!(c.call(Method::POST, &format!("/scrobble/{action}"), Some(&t), Some(&body)).await, Ok((200..=299 | 409, _)))
}

/// The player opened (`start`) or closed (`pause`, with how far in it probably got).
pub fn scrobble(app: &AppHandle, d: &mut Data, id: &str, ep: Option<&str>, action: &'static str, seconds: u64) {
    if !d.trakt.connected() {
        return;
    }
    let Some((it, e)) = find(d, id, ep) else { return };
    let progress = match (action, it.runtime) {
        ("start", _) | (_, 0) => 0.0,
        // shortcut: the default player can't report its position, so this guesses from wall time; mpv will report it
        (_, mins) => (seconds as f32 / (mins as f32 * 60.0) * 100.0).clamp(1.0, 99.0),
    };
    let Some(body) = scrobble_body(it, e, progress) else { return };
    d.watching = if action == "start" { Some((id.to_string(), ep.map(String::from))) } else { d.watching.take() };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        send_scrobble(&app, action, body).await;
    });
}

// ---- full sync ----

/// Index of local titles by the ids Trakt reports, e.g. "movie:tmdb:603".
fn index(items: &[Item]) -> HashMap<String, usize> {
    let mut idx = HashMap::new();
    for (i, it) in items.iter().enumerate() {
        let k = if it.kind == "show" { "show" } else { "movie" };
        if !it.tmdb_id.is_empty() {
            idx.insert(format!("{k}:tmdb:{}", it.tmdb_id), i);
        }
        if !it.imdb_id.is_empty() {
            idx.insert(format!("{k}:imdb:{}", it.imdb_id), i);
        }
    }
    idx
}

fn lookup(idx: &HashMap<String, usize>, kind: &str, ids: &Value) -> Option<usize> {
    let tmdb = ids["tmdb"].as_u64().and_then(|n| idx.get(&format!("{kind}:tmdb:{n}")));
    let imdb = ids["imdb"].as_str().and_then(|s| idx.get(&format!("{kind}:imdb:{s}")));
    tmdb.or(imdb).copied()
}

/// Three-way merge of one film or episode. Returns true when Projector has it watched and Trakt
/// never did, so it should be sent.
fn merge(state: &mut String, id: &str, remote: &HashSet<String>, synced: &HashSet<String>) -> bool {
    let local = state == "watched";
    let on = remote.contains(id);
    if on && !local {
        *state = "watched".into();
    } else if local && !on {
        if synced.contains(id) {
            *state = "unwatched".into(); // removed on Trakt since the last sync
        } else {
            return true;
        }
    }
    false
}

/// Watched state both ways, then the watchlist and ratings from Trakt.
pub async fn sync(app: AppHandle) -> Result<(), String> {
    let c = Client::new(&app)?;
    let t = token(&app, &c).await?;
    find_ids(&app, &c, &t).await;
    flush(&app).await?;
    let mut got = Vec::new();
    for p in ["/sync/watched/movies", "/sync/watched/shows", "/sync/watchlist/movies", "/sync/watchlist/shows", "/sync/ratings/movies", "/sync/ratings/shows"] {
        got.push(c.get(p, &t).await?);
    }
    let [wm, ws, lm, ls, rm, rs] = <[Value; 6]>::try_from(got).unwrap();
    with(&app, |d| {
        let idx = index(&d.items);
        let mut remote = HashSet::new();
        for m in arr(&wm) {
            if let Some(i) = lookup(&idx, "movie", &m["movie"]["ids"]) {
                remote.insert(d.items[i].id.clone());
            }
        }
        for s in arr(&ws) {
            let Some(i) = lookup(&idx, "show", &s["show"]["ids"]) else { continue };
            for season in arr(&s["seasons"]) {
                for e in arr(&season["episodes"]) {
                    let (sn, en) = (season["number"].as_u64(), e["number"].as_u64());
                    if let Some(ep) = d.items[i].episodes.iter().find(|x| Some(x.season as u64) == sn && Some(x.episode as u64) == en) {
                        remote.insert(ep.id.clone());
                    }
                }
            }
        }
        let synced = std::mem::take(&mut d.trakt.synced);
        let mut push = Vec::new();
        for it in d.items.iter_mut() {
            if it.kind == "show" {
                for e in it.episodes.iter_mut() {
                    if merge(&mut e.state, &e.id.clone(), &remote, &synced) {
                        push.push((it.id.clone(), Some(e.id.clone())));
                    }
                }
                roll_up(it);
            } else if merge(&mut it.state, &it.id.clone(), &remote, &synced) {
                push.push((it.id.clone(), None));
            }
        }
        d.trakt.synced = remote;
        let (mut entries, mut sent) = (Vec::new(), Vec::new());
        for (id, ep) in &push {
            if let Some((it, e)) = find(d, id, ep.as_deref()) {
                let lp = e.map(|e| e.last_played).unwrap_or(it.last_played);
                let at = if lp > 0 { iso(lp).into() } else { Value::from("released") };
                if let Some(en) = entry(it, e, json!({ "watched_at": at })) {
                    entries.push(en);
                    sent.push(ep.clone().unwrap_or_else(|| id.clone()));
                }
            }
        }
        if !entries.is_empty() {
            d.trakt.queue.push(Op { path: "/sync/history".into(), body: group(entries), ids: sent, add: true });
        }
        let pick = |v: &Value, kind: &str| -> Vec<(usize, Value)> { arr(v).iter().filter_map(|x| lookup(&idx, kind, &x[kind]["ids"]).map(|i| (i, x.clone()))).collect() };
        d.trakt.watchlist = pick(&lm, "movie").into_iter().chain(pick(&ls, "show")).map(|(i, _)| d.items[i].id.clone()).collect();
        d.trakt.ratings = pick(&rm, "movie").into_iter().chain(pick(&rs, "show")).filter_map(|(i, x)| Some((d.items[i].id.clone(), x["rating"].as_u64()? as u8))).collect();
        d.trakt.last_sync = now();
        save(d)
    })?;
    flush(&app).await
}

/// Titles with no TMDB or IMDb id yet get one from a Trakt search by name and year.
async fn find_ids(app: &AppHandle, c: &Client, t: &str) {
    let todo: Vec<(String, String, String, u32)> = with(app, |d| {
        d.items.iter().filter(|i| i.tmdb_id.is_empty() && i.imdb_id.is_empty() && !d.trakt.tried.contains(&i.id)).map(|i| (i.id.clone(), i.kind.clone(), i.title.clone(), i.year)).collect()
    });
    for (id, kind, title, year) in todo {
        let k = if kind == "show" { "show" } else { "movie" };
        let mut q: Vec<(&str, String)> = vec![("query", title), ("limit", "1".into())];
        if year > 0 {
            q.push(("years", year.to_string()));
        }
        let path = format!("/search/{k}?{}", q.iter().map(|(a, b)| format!("{a}={}", urlenc(b))).collect::<Vec<_>>().join("&"));
        let Ok(v) = c.get(&path, t).await else { return }; // offline: try again next sync
        with(app, |d| {
            d.trakt.tried.insert(id.clone());
            let ids = &v[0][k]["ids"];
            if let Some(it) = d.items.iter_mut().find(|i| i.id == id) {
                if let Some(n) = ids["tmdb"].as_u64() {
                    it.tmdb_id = n.to_string();
                }
                if let Some(s) = ids["imdb"].as_str() {
                    it.imdb_id = s.into();
                }
            }
        });
    }
}

fn urlenc(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn three_way_merge() {
        let remote: HashSet<String> = ["a".into(), "b".into()].into();
        let synced: HashSet<String> = ["b".into(), "c".into()].into();
        let mut s = "unwatched".to_string();
        assert!(!merge(&mut s, "a", &remote, &synced));
        assert_eq!(s, "watched"); // watched elsewhere
        let mut s = "watched".to_string();
        assert!(!merge(&mut s, "c", &remote, &synced));
        assert_eq!(s, "unwatched"); // removed on Trakt
        let mut s = "watched".to_string();
        assert!(merge(&mut s, "d", &remote, &synced)); // only here: send it
        assert_eq!(s, "watched");
    }

    #[test]
    fn bodies_and_lookup() {
        let mut it = Item { id: "x".into(), kind: "show".into(), tmdb_id: "1399".into(), ..Default::default() };
        it.episodes.push(Episode { id: "e".into(), season: 2, episode: 3, ..Default::default() });
        let (k, v) = entry(&it, it.episodes.first(), json!({ "watched_at": "released" })).unwrap();
        assert_eq!(k, "shows");
        assert_eq!(v, json!({ "ids": { "tmdb": 1399 }, "seasons": [{ "number": 2, "episodes": [{ "number": 3, "watched_at": "released" }] }] }));
        let idx = index(std::slice::from_ref(&it));
        assert_eq!(lookup(&idx, "show", &json!({ "tmdb": 1399, "imdb": null })), Some(0));
        assert_eq!(lookup(&idx, "movie", &json!({ "tmdb": 1399 })), None);
        let bare = Item { kind: "movie".into(), ..Default::default() };
        assert!(entry(&bare, None, json!({})).is_none());
        assert_eq!(urlenc("Amélie & co"), "Am%C3%A9lie%20%26%20co");
        assert_eq!(iso(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(951_782_400 + 3661), "2000-02-29T01:01:01.000Z");
    }
}

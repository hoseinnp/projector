#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ask;
mod library;
mod fanart;
mod mpv;
mod omdb;
mod tmdb;
mod trakt;

use library::{now, roll_up, Item};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub roots: Vec<String>,
    pub tmdb_key: String,
    pub omdb_key: String,
    /// Fanart.tv personal key, for clear logos and clear art
    pub fanart_key: String,
    /// plain-words search: the user's own key for an OpenAI-compatible chat endpoint
    pub ai_key: String,
    pub ai_url: String,
    pub ai_model: String,
    pub laserdisc: bool,
    pub sound: bool,
    pub motion: bool,
    pub trakt_id: String,
    pub trakt_secret: String,
    pub in_app_player: bool,
    /// blur stills and hide titles and synopses of episodes not watched yet
    pub spoiler_blur: bool,
    /// bitstream Dolby/DTS to the receiver; shared WASAPI stays the default
    pub audio_passthrough: bool,
    /// WASAPI exclusive mode (lower latency, takes the device)
    pub audio_exclusive: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Settings { roots: vec![], tmdb_key: String::new(), omdb_key: String::new(), fanart_key: String::new(), ai_key: String::new(), ai_url: AI_URL.into(), ai_model: AI_MODEL.into(), laserdisc: true, sound: true, motion: true, trakt_id: String::new(), trakt_secret: String::new(), in_app_player: true, spoiler_blur: true, audio_passthrough: false, audio_exclusive: false }
    }
}

pub const AI_URL: &str = "https://api.openai.com/v1";
pub const AI_MODEL: &str = "gpt-4.1-mini";

#[derive(Default)]
pub struct Data {
    pub settings: Settings,
    pub items: Vec<Item>,
    pub dir: PathBuf,
    pub trakt: trakt::Trakt,
    /// the title the player has open, for Trakt's "watching now"
    pub watching: Option<(String, Option<String>)>,
}
pub struct AppState(pub Mutex<Data>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    settings: Settings,
    items: Vec<Item>,
    art_dir: String,
    trakt: trakt::View,
}

fn save(d: &Data) -> Result<(), String> {
    fs::create_dir_all(&d.dir).map_err(|e| e.to_string())?;
    let write = |name: &str, body: String| -> Result<(), String> {
        // write then rename, so a crash mid-write never leaves a half library file
        let tmp = d.dir.join(format!("{name}.tmp"));
        fs::write(&tmp, body).map_err(|e| e.to_string())?;
        fs::rename(&tmp, d.dir.join(name)).map_err(|e| e.to_string())
    };
    write("settings.json", serde_json::to_string_pretty(&d.settings).map_err(|e| e.to_string())?)?;
    write("trakt.json", serde_json::to_string(&d.trakt).map_err(|e| e.to_string())?)?;
    write("library.json", serde_json::to_string(&d.items).map_err(|e| e.to_string())?)
}

fn allow_dirs(app: &AppHandle, d: &Data) {
    let scope = app.asset_protocol_scope();
    for r in &d.settings.roots {
        let _ = scope.allow_directory(r, true);
    }
    let _ = scope.allow_directory(d.dir.join("art"), true);
}

fn snapshot(d: &Data) -> Snapshot {
    let t = now();
    let items = d.items.iter().map(|it| library::for_screen(it, t)).collect();
    Snapshot { settings: d.settings.clone(), items, art_dir: d.dir.join("art").to_string_lossy().into_owned(), trakt: d.trakt.view() }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ShowEpisodes {
    episodes: Vec<library::Episode>,
    absent: Vec<library::Absent>,
}

/// The episode list for one series, loaded when its detail screen opens.
#[tauri::command]
fn show_episodes(state: State<AppState>, id: String) -> Result<ShowEpisodes, String> {
    let d = state.0.lock().unwrap();
    let mut it = d.items.iter().find(|i| i.id == id).cloned().ok_or_else(|| "That title is not in the library.".to_string())?;
    if !it.absent.is_empty() {
        library::classify(&mut it, now());
    }
    Ok(ShowEpisodes { episodes: it.episodes, absent: it.absent })
}

#[tauri::command]
fn get_state(state: State<AppState>) -> Snapshot {
    snapshot(&state.0.lock().unwrap())
}

#[tauri::command]
fn set_settings(app: AppHandle, state: State<AppState>, settings: Settings) -> Result<Snapshot, String> {
    let mut d = state.0.lock().unwrap();
    d.settings = settings;
    allow_dirs(&app, &d);
    save(&d)?;
    Ok(snapshot(&d))
}

#[tauri::command]
async fn pick_folder(app: AppHandle) -> Option<String> {
    let picked = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_title("Add a library folder").blocking_pick_folder()).await.ok()??;
    picked.into_path().ok().map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
async fn scan_library(app: AppHandle) -> Result<Snapshot, String> {
    let (roots, old) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        (d.settings.roots.clone(), d.items.clone())
    };
    let items = tauri::async_runtime::spawn_blocking(move || library::scan(&roots, &old)).await.map_err(|e| e.to_string())?;
    let st = app.state::<AppState>();
    let mut d = st.0.lock().unwrap();
    d.items = items;
    allow_dirs(&app, &d);
    save(&d)?;
    Ok(snapshot(&d))
}

#[tauri::command]
fn set_watch_state(app: AppHandle, state: State<AppState>, id: String, episode: Option<String>, value: String) -> Result<(), String> {
    let mut d = state.0.lock().unwrap();
    let it = d.items.iter_mut().find(|i| i.id == id).ok_or("not in library")?;
    match &episode {
        Some(eid) => {
            let e = it.episodes.iter_mut().find(|e| &e.id == eid).ok_or("episode not found")?;
            e.state = value.clone();
            e.last_played = now();
            if value == "watched" {
                e.resume = 0;
            }
            roll_up(it);
            it.last_played = now();
        }
        None => {
            it.state = value.clone();
            it.last_played = now();
            if value == "watched" {
                it.resume = 0;
            }
        }
    }
    trakt::changed(&app, &mut d, &id, episode.as_deref(), value == "watched");
    save(&d)
}

/// Marks a title started and returns its file and running time in minutes.
fn begin(d: &mut Data, id: &str, episode: Option<&str>) -> Result<(String, u32), String> {
    let it = d.items.iter_mut().find(|i| i.id == id).ok_or("not in library")?;
    let p = match episode {
        Some(eid) => {
            let e = it.episodes.iter_mut().find(|e| e.id == eid).ok_or("episode not found")?;
            if e.state == "unwatched" {
                e.state = "started".into();
            }
            e.last_played = now();
            e.path.clone()
        }
        None => it.path.clone(),
    };
    if it.state == "unwatched" {
        it.state = "started".into();
    }
    it.last_played = now();
    let runtime = it.runtime;
    save(d)?;
    if !PathBuf::from(&p).is_file() {
        return Err("The file isn't there any more. Its drive may be offline.".into());
    }
    Ok((p, runtime))
}

/// For the built-in player: marks the title started and returns the file to play.
#[tauri::command]
fn open_in_app(state: State<AppState>, id: String, episode: Option<String>) -> Result<String, String> {
    begin(&mut state.0.lock().unwrap(), &id, episode.as_deref()).map(|(p, _)| p)
}

/// Where the built-in player is, so it can resume there.
#[tauri::command]
fn set_progress(state: State<AppState>, id: String, episode: Option<String>, position: u64, length: u64) -> Result<(), String> {
    let mut d = state.0.lock().unwrap();
    let it = d.items.iter_mut().find(|i| i.id == id).ok_or("not in library")?;
    let (resume, len) = match &episode {
        Some(eid) => {
            let e = it.episodes.iter_mut().find(|e| &e.id == eid).ok_or("episode not found")?;
            (&mut e.resume, &mut e.length)
        }
        None => (&mut it.resume, &mut it.length),
    };
    *resume = position;
    *len = length;
    save(&d)
}

/// Trakt "watching now" from the built-in player, which knows the real position.
#[tauri::command]
fn player_scrobble(app: AppHandle, state: State<AppState>, id: String, episode: Option<String>, action: String, progress: f32) {
    let action = if action == "start" { "start" } else { "pause" };
    trakt::scrobble(&app, &mut state.0.lock().unwrap(), &id, episode.as_deref(), action, progress);
}

#[tauri::command]
fn subtitles(path: String) -> Vec<library::Sub> {
    library::subtitles(std::path::Path::new(&path))
}

#[tauri::command]
fn mpv_available() -> bool {
    mpv::available()
}

// sync, so it runs on the UI thread that owns the video layer
#[tauri::command]
fn mpv_open(app: AppHandle, path: String, start: f64, volume: f64, muted: bool) -> Result<(), String> {
    mpv::open(&app, &path, start, volume, muted)
}

#[tauri::command]
fn mpv_command(app: AppHandle, args: Vec<String>) -> Result<(), String> {
    mpv::run(&app, &args)
}

#[tauri::command]
fn mpv_set(app: AppHandle, name: String, value: String) -> Result<(), String> {
    mpv::set_property(&app, &name, &value)
}

/// For test runs: what mpv reports about the playing file.
#[tauri::command]
fn mpv_get(app: AppHandle, name: String) -> Option<String> {
    mpv::get_property(&app, &name)
}

#[tauri::command]
fn mpv_close(app: AppHandle) {
    mpv::close(&app)
}

/// PROJECTOR_QUERY opens a room or plays a title on start, like the ?room= options in a browser.
#[tauri::command]
fn start_query() -> String {
    std::env::var("PROJECTOR_QUERY").unwrap_or_default()
}

/// Test runs (PROJECTOR_DATA set) write what the player saw here.
#[tauri::command]
fn diag(state: State<AppState>, text: String) {
    use std::io::Write;
    if std::env::var_os("PROJECTOR_DATA").is_some() {
        let d = state.0.lock().unwrap();
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(d.dir.join("diag.txt")) {
            let _ = writeln!(f, "{text}");
        }
    }
}

/// Opens the file with Windows' default app and reports back when that player exits.
#[tauri::command]
fn play(app: AppHandle, state: State<AppState>, id: String, episode: Option<String>) -> Result<(), String> {
    let (path, runtime) = begin(&mut state.0.lock().unwrap(), &id, episode.as_deref())?;
    trakt::scrobble(&app, &mut state.0.lock().unwrap(), &id, episode.as_deref(), "start", 0.0);
    std::thread::spawn(move || {
        use std::os::windows::process::CommandExt;
        let t0 = std::time::Instant::now();
        // shortcut: `start /WAIT` returns early when the player hands off to an already-open instance; the UI then asks later instead
        let status = std::process::Command::new("cmd").raw_arg(format!("/C start \"\" /WAIT \"{path}\"")).creation_flags(0x0800_0000).status();
        let secs = t0.elapsed().as_secs();
        if secs >= 15 {
            // shortcut: the default player can't report its position, so this guesses from wall time; the built-in player reports it
            let progress = if runtime > 0 { secs as f32 / (runtime as f32 * 60.0) * 100.0 } else { 0.0 };
            trakt::scrobble(&app, &mut app.state::<AppState>().0.lock().unwrap(), &id, episode.as_deref(), "pause", progress.max(1.0));
        }
        let _ = app.emit("player-closed", serde_json::json!({ "id": id, "episode": episode, "seconds": secs, "ok": status.map(|s| s.success()).unwrap_or(false) }));
    });
    Ok(())
}

#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("explorer").raw_arg(format!("/select,\"{path}\"")).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_metadata(app: AppHandle) -> Result<(), String> {
    let (tmdb, omdb, fan) = {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        let s = &d.settings;
        (!s.tmdb_key.trim().is_empty(), !s.omdb_key.trim().is_empty(), !s.fanart_key.trim().is_empty())
    };
    if !tmdb && !omdb && !fan {
        return Err("Add a TMDB, OMDb or Fanart.tv key in the Booth first.".into());
    }
    // each service runs even if one before it stopped; the first problem is the one reported
    let mut first = Ok(());
    if tmdb {
        first = tmdb::enrich(app.clone()).await;
    }
    let o = omdb::rate(app.clone(), None).await;
    let f = fanart::fetch(app.clone(), None).await;
    {
        let st = app.state::<AppState>();
        let d = st.0.lock().unwrap();
        library::prune_art(&d.dir.join("art"), &d.items);
    }
    first.and(o).and(f)
}

#[tauri::command]
async fn cover_search(app: AppHandle, id: String, query: String) -> Result<Vec<serde_json::Value>, String> {
    tmdb::covers(app, id, query).await
}

#[tauri::command]
async fn cover_apply(app: AppHandle, id: String, path: String) -> Result<Snapshot, String> {
    tmdb::set_cover(app.clone(), id, path).await?;
    Ok(snapshot(&app.state::<AppState>().0.lock().unwrap()))
}

#[tauri::command]
async fn ask_library(app: AppHandle, query: String) -> Result<serde_json::Value, String> {
    ask::search(app, query).await
}

#[tauri::command]
async fn tmdb_search(app: AppHandle, query: String, kind: String) -> Result<Vec<serde_json::Value>, String> {
    tmdb::search(app, query, kind).await
}

#[tauri::command]
async fn tmdb_fix(app: AppHandle, id: String, tmdb_id: String) -> Result<Snapshot, String> {
    tmdb::fix(app.clone(), id.clone(), tmdb_id).await?;
    // the new match's scores; if OMDb can't be reached they come with the next fetch
    let _ = omdb::rate(app.clone(), Some(id.clone())).await;
    let _ = fanart::fetch(app.clone(), Some(id)).await;
    Ok(snapshot(&app.state::<AppState>().0.lock().unwrap()))
}

#[tauri::command]
async fn trakt_connect(app: AppHandle) -> Result<serde_json::Value, String> {
    trakt::connect(app).await
}

#[tauri::command]
async fn trakt_disconnect(app: AppHandle) -> Result<(), String> {
    trakt::disconnect(app).await
}

#[tauri::command]
async fn trakt_sync(app: AppHandle) -> Result<Snapshot, String> {
    trakt::sync(app.clone()).await?;
    Ok(snapshot(&app.state::<AppState>().0.lock().unwrap()))
}

#[tauri::command]
fn trakt_rate(app: AppHandle, state: State<AppState>, id: String, rating: u8) -> Result<(), String> {
    trakt::rate(&app, &mut state.0.lock().unwrap(), &id, rating)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(mpv::Player::default())
        .on_window_event(|w, e| {
            use tauri::WindowEvent::*;
            if matches!(e, Resized(_) | Moved(_) | Focused(true) | ScaleFactorChanged { .. }) {
                mpv::fit(w.app_handle());
            }
        })
        .setup(|app| {
            // PROJECTOR_DATA points a test run at a throwaway library instead of yours
            let dir = std::env::var_os("PROJECTOR_DATA").map(PathBuf::from).map_or_else(|| app.path().app_data_dir(), Ok)?;
            // files edited in Notepad may start with a byte order mark, which serde_json rejects
            let read = |name: &str| fs::read_to_string(dir.join(name)).ok().map(|s| s.trim_start_matches('\u{feff}').to_string());
            let settings = read("settings.json").and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            let items = read("library.json").and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            let trakt = read("trakt.json").and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
            let d = Data { settings, items, dir, trakt, watching: None };
            allow_dirs(app.handle(), &d);
            app.manage(AppState(Mutex::new(d)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_state, set_settings, pick_folder, scan_library, show_episodes, set_watch_state, play, open_in_app, set_progress, player_scrobble, subtitles, diag, start_query, mpv_available, mpv_open, mpv_command, mpv_set, mpv_get, mpv_close, reveal, fetch_metadata, tmdb_search, tmdb_fix, ask_library, cover_search, cover_apply, trakt_connect, trakt_disconnect, trakt_sync, trakt_rate])
        .run(tauri::generate_context!())
        .expect("error while running Projector");
}

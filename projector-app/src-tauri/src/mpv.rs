//! mpv draws the picture: libmpv-2.dll (loaded at run time from next to the exe) renders into its
//! own borderless window kept exactly behind the app window. While a film plays the app window
//! turns see-through, so the player's controls float over the video. (A child window under the
//! page doesn't work: Windows treats the page's host window as solid and hides what's beneath.)
//! Without the DLL the page's own <video> player is used.
use serde_json::{json, Value};
use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::os::windows::ffi::OsStrExt;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{GetStockObject, BLACK_BRUSH};
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress, LoadLibraryW};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

#[repr(C)]
struct Event {
    id: c_int,
    error: c_int,
    reply: u64,
    data: *mut c_void,
}
#[repr(C)]
struct Property {
    name: *const c_char,
    format: c_int,
    data: *mut c_void,
}

struct Lib {
    create: unsafe extern "C" fn() -> *mut c_void,
    initialize: unsafe extern "C" fn(*mut c_void) -> c_int,
    set_option: unsafe extern "C" fn(*mut c_void, *const c_char, *const c_char) -> c_int,
    set_property: unsafe extern "C" fn(*mut c_void, *const c_char, *const c_char) -> c_int,
    get_property: unsafe extern "C" fn(*mut c_void, *const c_char) -> *mut c_char,
    command: unsafe extern "C" fn(*mut c_void, *const *const c_char) -> c_int,
    observe: unsafe extern "C" fn(*mut c_void, u64, *const c_char, c_int) -> c_int,
    wait: unsafe extern "C" fn(*mut c_void, f64) -> *mut Event,
    free: unsafe extern "C" fn(*mut c_void),
    destroy: unsafe extern "C" fn(*mut c_void),
}

fn lib() -> Option<&'static Lib> {
    static L: OnceLock<Option<Lib>> = OnceLock::new();
    L.get_or_init(|| unsafe { load() }).as_ref()
}

unsafe fn load() -> Option<Lib> {
    let path = std::env::current_exe().ok()?.with_file_name("libmpv-2.dll");
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let h = LoadLibraryW(wide.as_ptr());
    if h.is_null() {
        return None;
    }
    macro_rules! f {
        ($n:literal) => {
            std::mem::transmute(GetProcAddress(h, concat!($n, "\0").as_ptr())?)
        };
    }
    Some(Lib {
        create: f!("mpv_create"),
        initialize: f!("mpv_initialize"),
        set_option: f!("mpv_set_option_string"),
        set_property: f!("mpv_set_property_string"),
        get_property: f!("mpv_get_property_string"),
        command: f!("mpv_command"),
        observe: f!("mpv_observe_property"),
        wait: f!("mpv_wait_event"),
        free: f!("mpv_free"),
        destroy: f!("mpv_terminate_destroy"),
    })
}

pub fn available() -> bool {
    lib().is_some()
}

#[derive(Clone, Copy)]
struct Handle(*mut c_void);
unsafe impl Send for Handle {}
unsafe impl Sync for Handle {}

pub struct Session {
    h: Handle,
}
/// The open player, if any.
#[derive(Default)]
pub struct Player(pub Mutex<Option<Session>>);

fn cs(s: &str) -> CString {
    CString::new(s.replace('\0', "")).unwrap()
}

fn command(l: &Lib, h: Handle, args: &[&str]) -> Result<(), String> {
    let owned: Vec<CString> = args.iter().map(|a| cs(a)).collect();
    let mut ptrs: Vec<*const c_char> = owned.iter().map(|c| c.as_ptr()).collect();
    ptrs.push(std::ptr::null());
    match unsafe { (l.command)(h.0, ptrs.as_ptr()) } {
        0.. => Ok(()),
        e => Err(format!("mpv command {} failed ({e})", args.first().unwrap_or(&""))),
    }
}

fn get(l: &Lib, h: Handle, name: &str) -> Option<String> {
    let n = cs(name);
    let p = unsafe { (l.get_property)(h.0, n.as_ptr()) };
    if p.is_null() {
        return None;
    }
    let s = unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned();
    unsafe { (l.free)(p as *mut c_void) };
    Some(s)
}

fn set(l: &Lib, h: Handle, name: &str, value: &str) -> Result<(), String> {
    let (n, v) = (cs(name), cs(value));
    match unsafe { (l.set_property)(h.0, n.as_ptr(), v.as_ptr()) } {
        0.. => Ok(()),
        e => Err(format!("mpv couldn't set {name} ({e})")),
    }
}

// ---- the native video layer ----

static VIDEO: Mutex<isize> = Mutex::new(0);

unsafe extern "system" fn proc_(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    DefWindowProcW(h, msg, w, l)
}

/// A black borderless window for mpv, placed behind the app window. Must run on the UI thread.
unsafe fn make_layer(main: HWND) -> HWND {
    static CLASS: OnceLock<Vec<u16>> = OnceLock::new();
    let class = CLASS.get_or_init(|| {
        let name: Vec<u16> = "ProjectorVideo\0".encode_utf16().collect();
        let wc = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(proc_),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: GetModuleHandleW(std::ptr::null()),
            hIcon: std::ptr::null_mut(),
            hCursor: std::ptr::null_mut(),
            hbrBackground: GetStockObject(BLACK_BRUSH) as _,
            lpszMenuName: std::ptr::null(),
            lpszClassName: name.as_ptr(),
        };
        RegisterClassW(&wc);
        name
    });
    // disabled, no taskbar button, never activated: the app window in front takes every click and key
    let h = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, class.as_ptr(), std::ptr::null(), WS_POPUP | WS_DISABLED | WS_CLIPCHILDREN, 0, 0, 0, 0, std::ptr::null_mut(), std::ptr::null_mut(), GetModuleHandleW(std::ptr::null()), std::ptr::null());
    place(h, main);
    h
}

/// Puts the video window over the app window's client area, directly behind it in the stacking
/// order, sized like it; hidden while the app is minimized.
unsafe fn place(video: HWND, main: HWND) {
    if IsIconic(main) != 0 {
        ShowWindow(video, SW_HIDE);
        return;
    }
    let mut r: RECT = std::mem::zeroed();
    GetClientRect(main, &mut r);
    let mut p = windows_sys::Win32::Foundation::POINT { x: 0, y: 0 };
    windows_sys::Win32::Graphics::Gdi::ClientToScreen(main, &mut p);
    SetWindowPos(video, main, p.x, p.y, r.right, r.bottom, SWP_NOACTIVATE | SWP_SHOWWINDOW);
    EnumChildWindows(video, Some(fit_child), (r.right as isize & 0xffff) | ((r.bottom as isize & 0xffff) << 16));
}

unsafe extern "system" fn fit_child(child: HWND, size: LPARAM) -> i32 {
    let (w, h) = ((size & 0xffff) as i32, ((size >> 16) & 0xffff) as i32);
    SetWindowPos(child, std::ptr::null_mut(), 0, 0, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
    1
}

/// Keeps the video window locked behind the app window as it moves, resizes, minimizes or comes
/// back to the front. Called from the app window's events, on the UI thread.
pub fn fit(app: &AppHandle) {
    let layer = *VIDEO.lock().unwrap();
    let Some(Ok(main)) = app.get_webview_window("main").map(|w| w.hwnd()) else { return };
    if layer != 0 {
        unsafe { place(layer as HWND, main.0 as HWND) };
    }
}

fn page_transparent(app: &AppHandle, on: bool) {
    if let Some(w) = app.get_webview_window("main") {
        let c = if on { tauri::window::Color(0, 0, 0, 0) } else { tauri::window::Color(7, 7, 10, 255) };
        let _ = w.set_background_color(Some(c));
    }
}

// ---- playing ----

/// Plays a file, starting `start` seconds in. Runs on the UI thread (a sync command), which
/// owns the video layer.
pub fn open(app: &AppHandle, path: &str, start: f64, volume: f64, muted: bool) -> Result<(), String> {
    let l = lib().ok_or("mpv isn't installed next to Projector.")?;
    let (passthrough, exclusive) = app.try_state::<crate::AppState>().map(|s| {
        let d = s.0.lock().unwrap();
        (d.settings.audio_passthrough, d.settings.audio_exclusive)
    }).unwrap_or((false, false));
    let st = app.state::<Player>();
    let mut cur = st.0.lock().unwrap();
    if let Some(s) = cur.as_ref() {
        // the next episode reuses the open player
        set(l, s.h, "start", &format!("{start}"))?;
        set(l, s.h, "pause", "yes")?;
        return command(l, s.h, &["loadfile", path, "replace"]);
    }
    let main = app.get_webview_window("main").ok_or("no window")?;
    let parent = main.hwnd().map_err(|e| e.to_string())?.0 as HWND;
    let mut layer = VIDEO.lock().unwrap();
    if *layer == 0 {
        *layer = unsafe { make_layer(parent) } as isize;
    }
    let h = Handle(unsafe { (l.create)() });
    if h.0.is_null() {
        return Err("mpv couldn't start.".into());
    }
    let opts = [
        ("wid", (*layer).to_string()),
        // the user's own mpv.conf and scripts stay out of it
        ("config", "no".into()),
        ("load-scripts", "no".into()),
        ("ytdl", "no".into()),
        ("terminal", "no".into()),
        ("idle", "yes".into()),
        ("keep-open", "no".into()),
        ("osc", "no".into()),
        ("osd-level", "0".into()),
        ("input-default-bindings", "no".into()),
        ("input-vo-keyboard", "no".into()),
        ("input-cursor", "no".into()),
        ("cursor-autohide", "no".into()),
        ("vo", "gpu-next".into()),
        ("gpu-api", "d3d11".into()),
        ("hwdec", "d3d11va".into()),
        ("video-sync", "display-resample".into()),
        ("interpolation", "no".into()),
        ("dither-depth", "auto".into()),
        ("target-colorspace-hint", "yes".into()),
        ("sub-auto", "fuzzy".into()),
        // plain-text subtitles in the app's own type; styled (ASS) ones keep their look
        ("sub-font", "Segoe UI Variable Display Semibold".into()),
        ("sub-font-size", "44".into()),
        ("sub-border-size", "2.2".into()),
        ("sub-shadow-offset", "1.2".into()),
        ("sub-shadow-color", "#A0000000".into()),
        ("sub-blur", "0.3".into()),
        ("audio-client-name", "Projector".into()),
        ("volume", format!("{}", (volume * 100.0).round())),
        ("mute", if muted { "yes" } else { "no" }.into()),
        ("start", format!("{start}")),
        // the page starts playback once the load sequence has faded
        ("pause", "yes".into()),
    ];
    for (k, v) in opts {
        let (k, v) = (cs(k), cs(&v));
        unsafe { (l.set_option)(h.0, k.as_ptr(), v.as_ptr()) };
    }
    if passthrough {
        let (k, v) = (cs("audio-spdif"), cs("ac3,eac3,dts,dts-hd,truehd"));
        unsafe { (l.set_option)(h.0, k.as_ptr(), v.as_ptr()) };
    }
    if exclusive {
        let (k, v) = (cs("audio-exclusive"), cs("yes"));
        unsafe { (l.set_option)(h.0, k.as_ptr(), v.as_ptr()) };
    }
    if unsafe { (l.initialize)(h.0) } < 0 {
        unsafe { (l.destroy)(h.0) };
        return Err("mpv couldn't start.".into());
    }
    for (i, (name, format)) in [("time-pos", 5), ("duration", 5), ("pause", 3), ("demuxer-cache-time", 5)].iter().enumerate() {
        let n = cs(name);
        unsafe { (l.observe)(h.0, i as u64, n.as_ptr(), *format) };
    }
    command(l, h, &["loadfile", path, "replace"])?;
    *cur = Some(Session { h });
    drop(layer);
    page_transparent(app, true);
    let app = app.clone();
    std::thread::spawn(move || events(app, l, h));
    Ok(())
}

pub fn run(app: &AppHandle, args: &[String]) -> Result<(), String> {
    let (Some(l), Some(s)) = (lib(), app.state::<Player>().0.lock().unwrap().as_ref().map(|s| s.h)) else { return Ok(()) };
    command(l, s, &args.iter().map(String::as_str).collect::<Vec<_>>())
}

pub fn get_property(app: &AppHandle, name: &str) -> Option<String> {
    let (l, s) = (lib()?, app.state::<Player>().0.lock().unwrap().as_ref().map(|s| s.h)?);
    get(l, s, name)
}

pub fn set_property(app: &AppHandle, name: &str, value: &str) -> Result<(), String> {
    let (Some(l), Some(s)) = (lib(), app.state::<Player>().0.lock().unwrap().as_ref().map(|s| s.h)) else { return Ok(()) };
    set(l, s, name, value)
}

/// Stops playback; the event thread then shuts mpv down and removes the video layer.
pub fn close(app: &AppHandle) {
    if let (Some(l), Some(s)) = (lib(), app.state::<Player>().0.lock().unwrap().take()) {
        let _ = command(l, s.h, &["quit"]);
    }
}

fn tracks(l: &Lib, h: Handle) -> Value {
    let n: usize = get(l, h, "track-list/count").and_then(|s| s.parse().ok()).unwrap_or(0);
    (0..n)
        .map(|i| {
            let g = |k: &str| get(l, h, &format!("track-list/{i}/{k}")).unwrap_or_default();
            json!({ "type": g("type"), "id": g("id"), "lang": g("lang"), "title": g("title"), "codec": g("codec"), "external": g("external") == "yes", "selected": g("selected") == "yes", "channels": g("demux-channel-count").parse::<u32>().unwrap_or(0) })
        })
        .collect()
}

/// Relays mpv's events to the page as `mpv` events until mpv shuts down.
fn events(app: AppHandle, l: &'static Lib, h: Handle) {
    let mut last = Instant::now();
    loop {
        let ev = unsafe { &*(l.wait)(h.0, 1.0) };
        match ev.id {
            1 => break, // shutdown
            8 => {
                let num = |k: &str| get(l, h, k).and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0);
                let _ = app.emit("mpv", json!({ "e": "loaded", "duration": num("duration"), "w": num("width"), "h": num("height"), "tracks": tracks(l, h) }));
            }
            7 => {
                // end of file: 0 played to the end, 2 replaced or stopped, 3 quit, 4 error
                let reason = unsafe { *(ev.data as *const c_int) };
                let _ = app.emit("mpv", json!({ "e": "end", "reason": match reason { 0 => "eof", 4 => "error", _ => "stop" } }));
            }
            21 => {
                let _ = app.emit("mpv", json!({ "e": "restart" }));
            }
            22 => {
                let p = unsafe { &*(ev.data as *const Property) };
                if p.data.is_null() {
                    continue;
                }
                let name = unsafe { CStr::from_ptr(p.name) }.to_string_lossy();
                let v = match p.format {
                    5 => json!(unsafe { *(p.data as *const f64) }),
                    3 => json!(unsafe { *(p.data as *const c_int) } != 0),
                    _ => continue,
                };
                // time moves every frame; four updates a second is plenty for the timeline
                if name == "time-pos" || name == "demuxer-cache-time" {
                    if last.elapsed().as_millis() < 250 {
                        continue;
                    }
                    last = Instant::now();
                }
                let _ = app.emit("mpv", json!({ "e": "prop", "name": name, "value": v }));
            }
            _ => {}
        }
    }
    unsafe { (l.destroy)(h.0) };
    let a = app.clone();
    let _ = app.run_on_main_thread(move || {
        // a new film may already have opened in the meantime
        if a.state::<Player>().0.lock().unwrap().is_some() {
            return;
        }
        let mut layer = VIDEO.lock().unwrap();
        if *layer != 0 {
            unsafe { DestroyWindow(*layer as HWND) };
            *layer = 0;
        }
        page_transparent(&a, false);
    });
    let _ = app.emit("mpv", json!({ "e": "closed" }));
}

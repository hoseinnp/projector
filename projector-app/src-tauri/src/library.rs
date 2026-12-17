//! Library scanning: finds films and series in Kodi-style or messy folders,
//! reads NFO files and local artwork, and keeps watched state across rescans.
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use walkdir::WalkDir;

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Episode {
    pub id: String,
    pub season: u32,
    pub episode: u32,
    /// for multi-episode files (S01E01E02, S01E01-E02), the last episode covered; 0 for single episodes
    pub episode_end: u32,
    pub title: String,
    pub path: String,
    pub size: u64,
    pub state: String,
    pub last_played: u64,
    /// where the built-in player stopped, and the file's length, in seconds
    pub resume: u64,
    pub length: u64,
    /// the episode's still (a `-thumb` image beside it, or TMDB's), its synopsis and first air date (YYYY-MM-DD)
    pub still: String,
    pub plot: String,
    pub aired: String,
}

/// An episode TMDB lists that is not on disk: missing, or upcoming when it has not aired yet.
#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Absent {
    pub season: u32,
    pub episode: u32,
    pub title: String,
    pub aired: String,
    /// worked out when the library is sent to the screen, so it follows the calendar
    pub upcoming: bool,
}

/// Every TMDB episode of the fetched seasons that has no file, in order.
pub fn gaps(guide: &[Absent], eps: &[Episode]) -> Vec<Absent> {
    let mut v: Vec<Absent> = guide
        .iter()
        .filter(|g| !eps.iter().any(|e| e.season == g.season && g.episode >= e.episode && g.episode <= e.episode.max(e.episode_end)))
        .cloned()
        .collect();
    v.sort_by_key(|a| (a.season, a.episode));
    v.dedup_by_key(|a| (a.season, a.episode));
    v
}

/// Coming or not on disk, for an episode TMDB lists that isn't in the library. A date after today is Coming; a date
/// today or earlier is not on disk. No date is not on disk too (TMDB leaves dates off old episodes), unless the
/// episode comes after every dated one (`after_dated`) of a series whose latest date is on or after `year_ago`:
/// the next, still unannounced episode of a running show.
pub fn upcoming(aired: &str, today: &str, after_dated: bool, latest: &str, year_ago: &str) -> bool {
    if aired.is_empty() {
        after_dated && !latest.is_empty() && latest >= year_ago
    } else {
        aired > today
    }
}

/// Marks each absent episode upcoming or missing, as of `now` (seconds).
pub fn classify(it: &mut Item, now: u64) {
    let (today, year_ago) = (date_of(now), date_of(now.saturating_sub(365 * 86400)));
    let dated = it.episodes.iter().map(|e| (e.season, e.episode, e.aired.as_str())).chain(it.absent.iter().map(|a| (a.season, a.episode, a.aired.as_str()))).filter(|d| !d.2.is_empty());
    let (last, latest) = dated.fold(((0, 0), String::new()), |(p, l), (s, e, d)| (p.max((s, e)), l.max(d.to_string())));
    for a in it.absent.iter_mut() {
        a.upcoming = upcoming(&a.aired, &today, (a.season, a.episode) > last, &latest, &year_ago);
    }
}

/// Today's date as YYYY-MM-DD (UTC), from the clock in seconds.
pub fn date_of(secs: u64) -> String {
    // days to civil date (Howard Hinnant's algorithm)
    let z = (secs / 86400) as i64 + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub original_title: String,
    pub year: u32,
    pub plot: String,
    pub tagline: String,
    pub genres: Vec<String>,
    pub rating: f32,
    pub runtime: u32,
    pub director: String,
    pub cast: Vec<String>,
    pub studio: String,
    pub mpaa: String,
    pub folder: String,
    pub path: String,
    pub size: u64,
    pub resolution: String,
    pub poster: String,
    pub fanart: String,
    pub tmdb_id: String,
    pub imdb_id: String,
    pub tmdb_tried: bool,
    pub episodes: Vec<Episode>,
    pub state: String,
    pub last_played: u64,
    pub added: u64,
    pub source: String,
    pub resume: u64,
    pub length: u64,
    /// OMDb scores as OMDb prints them ("7.8", "92%", "74"); empty when OMDb has none
    pub imdb_rating: String,
    pub rt_rating: String,
    pub mc_rating: String,
    pub omdb_tried: bool,
    /// series: TMDB episodes not on disk, and when the season lists were last fetched
    pub absent: Vec<Absent>,
    pub guide_at: u64,
    /// TheTVDB id (Fanart.tv looks series up by it), and Fanart.tv's clear logo and clear art, saved locally
    pub tvdb_id: String,
    pub logo: String,
    pub clearart: String,
    pub fanart_tried: bool,
    /// the poster was picked by hand on the Find cover screen: it wins over NFO, folder and TMDB art
    pub hand_poster: bool,
    /// filled when a series is sent to the screen, so the browse rooms do not carry every episode
    pub episode_count: u32,
    pub season_count: u32,
    pub next_up: Option<NextMark>,
}

/// Enough of the next episode for a card or a Play button, without its path, still, or plot.
#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct NextMark {
    pub id: String,
    pub season: u32,
    pub episode: u32,
    pub episode_end: u32,
    pub title: String,
    pub state: String,
}

/// The same pick the screen uses: the first unwatched episode after the last watched one.
pub fn next_mark(eps: &[Episode]) -> Option<NextMark> {
    if eps.is_empty() {
        return None;
    }
    let mut eps: Vec<&Episode> = eps.iter().collect();
    eps.sort_by_key(|e| (e.season, e.episode));
    let mut last = None;
    for (i, e) in eps.iter().enumerate() {
        if e.state == "watched" {
            last = Some(i);
        }
    }
    let start = last.map(|i| i + 1).unwrap_or(0);
    let e = eps.iter().skip(start).find(|e| e.state != "watched").or_else(|| eps.iter().find(|e| e.state != "watched")).or_else(|| eps.first())?;
    Some(NextMark { id: e.id.clone(), season: e.season, episode: e.episode, episode_end: e.episode_end, title: e.title.clone(), state: e.state.clone() })
}

/// A copy for the screen. Series keep counts and the next episode, and drop the episode bodies.
pub fn for_screen(it: &Item, now: u64) -> Item {
    let mut it = it.clone();
    if it.kind == "show" {
        if !it.absent.is_empty() {
            classify(&mut it, now);
        }
        it.episode_count = it.episodes.len() as u32;
        it.season_count = it.episodes.iter().map(|e| e.season).collect::<std::collections::HashSet<_>>().len() as u32;
        it.next_up = next_mark(&it.episodes);
        it.episodes.clear();
        it.absent.clear();
    }
    it
}

// Containers and elementary streams a home-theater folder actually holds.
// Disc images stay in the index for libmpv; the WebView2 <video> fallback does not play them.
// Subtitles, images, nfo, text playlists, archives, and audio-only files are not films.
const VIDEO: &[&str] = &[
    "mkv", "mk3d", "mp4", "m4v", "m4p", "avi", "mov", "qt", "wmv", "wm", "asf", "webm", "ogm", "ogv", "flv", "f4v",
    "divx", "xvid", "3gp", "3g2", "nut", "nsv", "rm", "rmvb", "mxf", "y4m", "ivf",
    "ts", "m2ts", "mts", "m2t", "m2p", "tp", "trp", "ts4", "mpg", "mpeg", "mpeg2", "mpe", "mp2", "mpv", "m1v", "m2v",
    "vob", "evob", "dat", "tod", "mod", "wtv", "dvr-ms", "vdr", "rec", "movie",
    "h264", "264", "avc", "h265", "265", "hevc", "iso", "img",
];

fn re(cell: &'static OnceLock<Regex>, pat: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pat).expect("valid regex"))
}
static EP: OnceLock<Regex> = OnceLock::new();
static EP_END: OnceLock<Regex> = OnceLock::new();
static ABS_EP: OnceLock<Regex> = OnceLock::new();
static YEAR: OnceLock<Regex> = OnceLock::new();
static JUNK: OnceLock<Regex> = OnceLock::new();
static SEASON_DIR: OnceLock<Regex> = OnceLock::new();
static PART: OnceLock<Regex> = OnceLock::new();
static RES: OnceLock<Regex> = OnceLock::new();
static IMDB: OnceLock<Regex> = OnceLock::new();

fn ep_re() -> &'static Regex {
    re(&EP, r"(?i)(?:^|[\. _\-\[(])s(\d{1,2})[\. _\-]?e(\d{1,3})|(?:^|[\. _\-\[(])(\d{1,2})x(\d{2,3})(?:[\. _\-\])]|$)")
}
fn ep_end_re() -> &'static Regex {
    re(&EP_END, r"(?i)^(?:[\. _\-]?e|[\. _\-]?x|-)(\d{1,3})(?:[\. _\-\])]|$)")
}
fn abs_ep_re() -> &'static Regex {
    re(&ABS_EP, r"(?i)(?:^|[\s\._\-])(?:ep\.?\s*|episode\s+|-\s*)(\d{2,4})(?:[\s\.\-_\[\(]|$)")
}
fn year_re() -> &'static Regex {
    re(&YEAR, r"^(.*)[\s\._\-\(\[]+((?:19|20)\d{2})(?:[\)\]\s\._\-]|$)")
}
fn junk_re() -> &'static Regex {
    re(&JUNK, r"(?i)[\s\.\-_\[(](2160p|1080p|1080i|720p|576p|480p|4k|uhd|bluray|blu-ray|bdrip|brrip|bdremux|remux|webrip|web-dl|webdl|web|hdtv|dvdrip|dvd|hdrip|x264|x265|h\.?264|h\.?265|hevc|avc|xvid|proper|repack|extended|unrated|imax|criterion|multi|hdr|dv|atmos|dts|ac3|aac)([\s\.\-_\])]|$).*$")
}
fn season_dir_re() -> &'static Regex {
    re(&SEASON_DIR, r"(?i)^(season|series|staffel|saison|temporada)[\s\._\-]*\d+$|^s\d{1,2}$|^specials$")
}
fn part_re() -> &'static Regex {
    re(&PART, r"(?i)[\s\._\-\[(](cd|part|pt|disc|disk)[\s\._\-]?\d")
}
fn res_re() -> &'static Regex {
    re(&RES, r"(?i)(2160p|4k|uhd|1080p|1080i|720p|576p|480p)")
}
fn imdb_re() -> &'static Regex {
    re(&IMDB, r"tt\d{7,9}")
}

/// Stable id for a path, so watched state survives rescans.
pub fn id_of(key: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in key.to_lowercase().bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

fn clean(t: &str) -> String {
    let t = junk_re().replace(&format!("{t} "), "").into_owned();
    let t: String = t.chars().map(|c| if c == '.' || c == '_' { ' ' } else { c }).collect();
    let t = t.trim().trim_matches(|c: char| c == '-' || c == '[' || c == '(' || c.is_whitespace());
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// "The.Thing.1982.1080p.BluRay" -> ("The Thing", 1982); "Heat (1995)" -> ("Heat", 1995)
pub fn parse_name(name: &str) -> (String, u32) {
    if let Some(c) = year_re().captures(name) {
        let t = clean(&c[1]);
        if !t.is_empty() {
            return (t, c[2].parse().unwrap_or(0));
        }
    }
    (clean(name), 0)
}

fn resolution(name: &str) -> String {
    match res_re().find(name).map(|m| m.as_str().to_lowercase()) {
        Some(r) if r == "4k" || r == "uhd" || r == "2160p" => "2160p".into(),
        Some(r) => r,
        None => String::new(),
    }
}

fn unescape(s: &str) -> String {
    let s = s.trim();
    let s = s.strip_prefix("<![CDATA[").and_then(|x| x.strip_suffix("]]>")).unwrap_or(s);
    s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&#39;", "'")
}

fn tags(xml: &str, tag: &str) -> Vec<String> {
    let r = Regex::new(&format!(r"(?s)<{tag}(?:\s[^>]*)?>(.*?)</{tag}>")).expect("tag regex");
    r.captures_iter(xml).map(|c| unescape(&c[1])).filter(|s| !s.is_empty()).collect()
}
fn tag(xml: &str, t: &str) -> String {
    tags(xml, t).into_iter().next().unwrap_or_default()
}

/// Reads the Kodi NFO fields we use. Unknown or missing tags are left empty.
fn read_nfo(item: &mut Item, path: &Path) -> bool {
    let Ok(xml) = fs::read_to_string(path) else { return false };
    let t = tag(&xml, "title");
    if !t.is_empty() {
        item.title = t;
        item.source = "nfo".into();
    }
    item.original_title = tag(&xml, "originaltitle");
    if let Ok(y) = tag(&xml, "year").parse::<u32>() {
        item.year = y;
    } else if let Some(y) = tag(&xml, "premiered").get(0..4).and_then(|y| y.parse().ok()) {
        item.year = y;
    }
    item.plot = tag(&xml, "plot");
    item.tagline = tag(&xml, "tagline");
    item.runtime = tag(&xml, "runtime").trim().parse().unwrap_or(0);
    item.mpaa = tag(&xml, "mpaa").replace("Rated ", "");
    item.genres = tags(&xml, "genre").into_iter().flat_map(|g| g.split(['/', ','].as_ref()).map(|s| s.trim().to_string()).collect::<Vec<_>>()).filter(|g| !g.is_empty()).collect();
    item.director = tags(&xml, "director").join(", ");
    item.studio = tag(&xml, "studio");
    item.cast = tags(&xml, "actor").iter().map(|a| tag(a, "name")).filter(|n| !n.is_empty()).take(8).collect();
    let rating = tag(&xml, "value");
    let rating = if rating.is_empty() { tag(&xml, "rating") } else { rating };
    item.rating = rating.parse().unwrap_or(0.0);
    for u in Regex::new(r#"(?s)<uniqueid[^>]*type="(\w+)"[^>]*>(.*?)</uniqueid>"#).expect("uid").captures_iter(&xml) {
        match &c_str(&u, 1).to_lowercase()[..] {
            "tmdb" => item.tmdb_id = unescape(&u[2]),
            "imdb" => item.imdb_id = unescape(&u[2]),
            _ => {}
        }
    }
    if item.tmdb_id.is_empty() {
        item.tmdb_id = tag(&xml, "tmdbid");
    }
    if item.imdb_id.is_empty() {
        item.imdb_id = imdb_re().find(&xml).map(|m| m.as_str().to_string()).unwrap_or_default();
    }
    true
}
fn c_str<'a>(c: &'a regex::Captures, i: usize) -> &'a str {
    c.get(i).map(|m| m.as_str()).unwrap_or("")
}

fn first_existing(dir: &Path, names: &[String]) -> String {
    for n in names {
        let p = dir.join(n);
        if p.is_file() {
            return p.to_string_lossy().into_owned();
        }
    }
    String::new()
}
fn art_names(stem: Option<&str>, kind: &str, shared_folder: bool) -> Vec<String> {
    let mut v = Vec::new();
    for ext in ["jpg", "png", "jpeg", "webp"] {
        if let Some(s) = stem {
            v.push(format!("{s}-{kind}.{ext}"));
        }
        if !shared_folder {
            match kind {
                "poster" => ["poster", "folder", "cover", "movie"].iter().for_each(|n| v.push(format!("{n}.{ext}"))),
                _ => ["fanart", "backdrop", "background", "landscape"].iter().for_each(|n| v.push(format!("{n}.{ext}"))),
            }
        }
    }
    v
}

fn is_video(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).map(|e| VIDEO.contains(&e.to_lowercase().as_str())).unwrap_or(false)
}
fn skip_dir(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with('.') || matches!(n.as_str(), "extras" | "featurettes" | "behind the scenes" | "deleted scenes" | "trailers" | "sample" | "samples" | "$recycle.bin" | "system volume information" | "subs" | "subtitles")
}

pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// A series is watched when every episode is, started when any one is.
pub fn roll_up(it: &mut Item) {
    if it.episodes.is_empty() {
        return;
    }
    let all = it.episodes.iter().all(|e| e.state == "watched");
    let any = it.episodes.iter().any(|e| e.state != "unwatched");
    it.state = if all { "watched" } else if any { "started" } else { "unwatched" }.into();
}

struct Video {
    path: PathBuf,
    size: u64,
}

/// Walks every root, groups video files into films and series, and carries over
/// watched state and fetched metadata from the previous library.
pub fn scan(roots: &[String], old: &[Item]) -> Vec<Item> {
    let mut videos: Vec<Video> = Vec::new();
    for root in roots {
        let walker = WalkDir::new(root).max_depth(8).into_iter().filter_entry(|e| e.depth() == 0 || !e.file_type().is_dir() || !skip_dir(&e.file_name().to_string_lossy()));
        for e in walker.flatten() {
            if !e.file_type().is_file() || !is_video(e.path()) {
                continue;
            }
            let size = e.metadata().map(|m| m.len()).unwrap_or(0);
            let lname = e.file_name().to_string_lossy().to_lowercase();
            if (lname.contains("sample") && size < 400_000_000) || lname.contains("-trailer") {
                continue;
            }
            videos.push(Video { path: e.path().to_path_buf(), size });
        }
    }
    let root_set: Vec<PathBuf> = roots.iter().map(PathBuf::from).collect();
    let mut per_dir: HashMap<PathBuf, usize> = HashMap::new();
    for v in &videos {
        let name = v.path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if !part_re().is_match(&name) && ep_re().find(&name).is_none() {
            *per_dir.entry(v.path.parent().unwrap_or(Path::new("")).to_path_buf()).or_default() += 1;
        }
    }

    let mut movies: HashMap<String, Item> = HashMap::new();
    let mut shows: HashMap<String, Item> = HashMap::new();
    for v in &videos {
        let fname = v.path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let stem = v.path.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let dir = v.path.parent().unwrap_or(Path::new("")).to_path_buf();
        let dname = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let show_dir_cand = if season_dir_re().is_match(&dname) { dir.parent().unwrap_or(&dir).to_path_buf() } else { dir.clone() };
        let parsed_ep = if let Some(c) = ep_re().captures(&stem) {
            let (s, e) = match (c.get(1), c.get(2)) {
                (Some(s), Some(e)) => (s.as_str().parse().unwrap_or(0), e.as_str().parse().unwrap_or(0)),
                _ => (c_str(&c, 3).parse().unwrap_or(0), c_str(&c, 4).parse().unwrap_or(0)),
            };
            let m = c.get(0).unwrap();
            let mut after = &stem[m.end()..];
            let mut e_end = 0;
            if let Some(ec) = ep_end_re().captures(after) {
                let n: u32 = ec.get(1).and_then(|x| x.as_str().parse().ok()).unwrap_or(0);
                if n > e && n <= e + 10 {
                    e_end = n;
                    after = &after[ec.get(0).unwrap().end()..];
                }
            }
            Some((s, e, e_end, &stem[..m.start()], after))
        } else if show_dir_cand.join("tvshow.nfo").is_file() {
            // absolute-numbered episodes (e.g. "Show - 012.mkv") when the folder is explicitly a series
            abs_ep_re().captures(&stem).and_then(|c| {
                let e: u32 = c.get(1)?.as_str().parse().ok()?;
                let m = c.get(0)?;
                Some((1, e, 0, &stem[..m.start()], &stem[m.end()..]))
            })
        } else {
            None
        };
        if let Some((s, e, episode_end, before, after)) = parsed_ep {
            let mut show_dir = show_dir_cand;
            let loose = root_set.iter().any(|r| r == &show_dir);
            let key = if loose {
                format!("{}|{}", show_dir.to_string_lossy(), clean(before).to_lowercase())
            } else {
                show_dir.to_string_lossy().into_owned()
            };
            let show = shows.entry(key.clone()).or_insert_with(|| {
                let (t, y) = if loose { parse_name(before) } else { parse_name(&show_dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()) };
                let mut it = Item { id: id_of(&key), kind: "show".into(), title: t, year: y, folder: show_dir.to_string_lossy().into_owned(), source: "filename".into(), ..Default::default() };
                if !loose {
                    let nfo = show_dir.join("tvshow.nfo");
                    if nfo.is_file() {
                        read_nfo(&mut it, &nfo);
                    }
                    it.poster = first_existing(&show_dir, &art_names(None, "poster", false));
                    it.fanart = first_existing(&show_dir, &art_names(None, "fanart", false));
                } else {
                    show_dir = dir.clone();
                    let _ = &show_dir;
                }
                it
            });
            show.size += v.size;
            if show.resolution.is_empty() {
                show.resolution = resolution(&fname);
            }
            let thumb = |ext: &str| dir.join(format!("{stem}-thumb.{ext}"));
            show.episodes.push(Episode {
                still: ["jpg", "png"].iter().map(|x| thumb(x)).find(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
                id: id_of(&v.path.to_string_lossy()),
                season: s,
                episode: e,
                episode_end,
                title: clean(after.trim_start_matches(|c: char| c == '.' || c == '-' || c == '_' || c == ' ')),
                path: v.path.to_string_lossy().into_owned(),
                size: v.size,
                ..Default::default()
            });
            continue;
        }
        // films: one per folder, unless several unrelated films share a folder
        let shared = per_dir.get(&dir).copied().unwrap_or(0) > 1 || root_set.iter().any(|r| r == &dir);
        let key = if shared { v.path.with_extension("").to_string_lossy().into_owned() } else { dir.to_string_lossy().into_owned() };
        let key = if shared && part_re().is_match(&fname) { part_re().split(&key).next().unwrap_or(&key).to_string() } else { key };
        if let Some(m) = movies.get_mut(&key) {
            m.size += v.size;
            continue;
        }
        let base_name = if shared { stem.clone() } else { dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| stem.clone()) };
        let (t, y) = parse_name(&base_name);
        let (t, y) = if y == 0 && !shared {
            let (t2, y2) = parse_name(&stem);
            if y2 > 0 { (t2, y2) } else { (t, y) }
        } else {
            (t, y)
        };
        let mut it = Item {
            id: id_of(&key),
            kind: "movie".into(),
            title: t,
            year: y,
            folder: dir.to_string_lossy().into_owned(),
            path: v.path.to_string_lossy().into_owned(),
            size: v.size,
            resolution: resolution(&format!("{fname} {base_name}")),
            source: "filename".into(),
            ..Default::default()
        };
        for nfo in [dir.join(format!("{stem}.nfo")), dir.join("movie.nfo")] {
            if (nfo.file_name().map(|n| n == "movie.nfo").unwrap_or(false) && shared) || !nfo.is_file() {
                continue;
            }
            if read_nfo(&mut it, &nfo) {
                break;
            }
        }
        it.poster = first_existing(&dir, &art_names(Some(&stem), "poster", shared));
        it.fanart = first_existing(&dir, &art_names(Some(&stem), "fanart", shared));
        movies.insert(key, it);
    }

    let prev: HashMap<&str, &Item> = old.iter().map(|i| (i.id.as_str(), i)).collect();
    let t = now();
    let mut out: Vec<Item> = movies.into_values().chain(shows.into_values()).collect();
    for it in out.iter_mut() {
        it.episodes.sort_by_key(|e| (e.season, e.episode));
        it.episodes.dedup_by_key(|e| (e.season, e.episode));
        if let Some(p) = prev.get(it.id.as_str()) {
            it.state = p.state.clone();
            it.last_played = p.last_played;
            it.resume = p.resume;
            it.length = p.length;
            it.added = p.added;
            it.tmdb_tried = p.tmdb_tried;
            let fill = |a: &mut String, b: &String| {
                if a.is_empty() {
                    *a = b.clone()
                }
            };
            fill(&mut it.poster, &p.poster);
            fill(&mut it.fanart, &p.fanart);
            fill(&mut it.plot, &p.plot);
            fill(&mut it.tagline, &p.tagline);
            fill(&mut it.director, &p.director);
            fill(&mut it.tmdb_id, &p.tmdb_id);
            fill(&mut it.imdb_id, &p.imdb_id);
            fill(&mut it.tvdb_id, &p.tvdb_id);
            fill(&mut it.logo, &p.logo);
            fill(&mut it.clearart, &p.clearart);
            it.fanart_tried = p.fanart_tried;
            if p.hand_poster {
                // a cover picked by hand on the Find cover screen wins over the folder's poster
                it.poster = p.poster.clone();
                it.hand_poster = true;
            }
            fill(&mut it.mpaa, &p.mpaa);
            if it.genres.is_empty() {
                it.genres = p.genres.clone();
            }
            if it.cast.is_empty() {
                it.cast = p.cast.clone();
            }
            if it.rating == 0.0 {
                it.rating = p.rating;
            }
            if it.runtime == 0 {
                it.runtime = p.runtime;
            }
            // scores belong to the title OMDb matched: kept unless the NFO now names another one
            if it.imdb_id == p.imdb_id {
                it.imdb_rating = p.imdb_rating.clone();
                it.rt_rating = p.rt_rating.clone();
                it.mc_rating = p.mc_rating.clone();
                it.omdb_tried = p.omdb_tried;
            }
            if p.source == "fixed" {
                // a match picked by hand on the fix-match screen wins over NFO files and local art
                let eps = std::mem::take(&mut it.episodes);
                let (folder, path, size, resolution) = (it.folder.clone(), it.path.clone(), it.size, it.resolution.clone());
                *it = Item { episodes: eps, folder, path, size, resolution, ..(*p).clone() };
            } else if it.source == "filename" && p.source == "tmdb" {
                it.title = p.title.clone();
                if p.year > 0 {
                    it.year = p.year;
                }
                it.source = "tmdb".into();
            }
            // an episode that turned up on disk is no longer missing
            it.absent = gaps(&p.absent, &it.episodes);
            it.guide_at = p.guide_at;
            let eps: HashMap<&str, &Episode> = p.episodes.iter().map(|e| (e.id.as_str(), e)).collect();
            for e in it.episodes.iter_mut() {
                if let Some(pe) = eps.get(e.id.as_str()) {
                    e.state = pe.state.clone();
                    e.last_played = pe.last_played;
                    e.resume = pe.resume;
                    e.length = pe.length;
                    if e.title.is_empty() || p.source == "fixed" {
                        e.title = pe.title.clone();
                    }
                    for (a, b) in [(&mut e.still, &pe.still), (&mut e.plot, &pe.plot), (&mut e.aired, &pe.aired)] {
                        if a.is_empty() {
                            *a = b.clone();
                        }
                    }
                }
            }
        } else {
            it.added = t;
        }
        if it.state.is_empty() {
            it.state = "unwatched".into();
        }
        for e in it.episodes.iter_mut() {
            if e.state.is_empty() {
                e.state = "unwatched".into();
            }
        }
    }
    out.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()).then(a.year.cmp(&b.year)));
    out
}

/// Deletes leftover files in the art cache that no title still points at (old posters after a
/// fix-match, stills for episodes that left the library). Referenced files are kept.
pub fn prune_art(art: &Path, items: &[Item]) -> usize {
    let mut keep = std::collections::HashSet::new();
    let take = |keep: &mut std::collections::HashSet<std::ffi::OsString>, p: &str| {
        if let Some(n) = Path::new(p).file_name() {
            keep.insert(n.to_os_string());
        }
    };
    for it in items {
        take(&mut keep, &it.poster);
        take(&mut keep, &it.fanart);
        take(&mut keep, &it.logo);
        take(&mut keep, &it.clearart);
        for e in &it.episodes {
            take(&mut keep, &e.still);
        }
    }
    let Ok(rd) = fs::read_dir(art) else { return 0 };
    let mut n = 0;
    for e in rd.flatten() {
        if keep.contains(e.file_name().as_os_str()) {
            continue;
        }
        if fs::remove_file(e.path()).is_ok() {
            n += 1;
        }
    }
    n
}

#[derive(Serialize)]
pub struct Sub {
    pub label: String,
    pub lang: String,
    pub vtt: String,
}

/// Subtitle files beside a video ("Film.srt", "Film.en.srt", "Film.English.forced.vtt"), as WebVTT text.
pub fn subtitles(video: &Path) -> Vec<Sub> {
    let (Some(dir), Some(stem)) = (video.parent(), video.file_stem().map(|s| s.to_string_lossy().to_lowercase())) else { return vec![] };
    let Ok(rd) = fs::read_dir(dir) else { return vec![] };
    let mut out = vec![];
    for e in rd.flatten() {
        let p = e.path();
        let ext = p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
        let name = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        if (ext != "srt" && ext != "vtt") || !name.to_lowercase().starts_with(&stem) {
            continue;
        }
        let Ok(bytes) = fs::read(&p) else { continue };
        // old subtitle files are often Windows-1252; reading them as Latin-1 keeps most accents
        let text = String::from_utf8(bytes).unwrap_or_else(|e| e.into_bytes().iter().map(|&b| b as char).collect());
        let tag = name.get(stem.len()..).unwrap_or("").trim_matches(|c: char| ".-_ ".contains(c)).to_string();
        out.push(Sub {
            label: if tag.is_empty() { "Subtitles".into() } else { tag.replace('.', " ") },
            lang: tag.split('.').next().unwrap_or("").to_lowercase(),
            vtt: if ext == "vtt" { text.trim_start_matches('\u{feff}').to_string() } else { srt_to_vtt(&text) },
        });
    }
    out.sort_by(|a, b| a.label.cmp(&b.label));
    out
}

pub fn srt_to_vtt(s: &str) -> String {
    let mut out = String::from("WEBVTT\n\n");
    for line in s.trim_start_matches('\u{feff}').lines() {
        // only the timing lines change: 00:01:02,500 becomes 00:01:02.500
        out.push_str(&if line.contains("-->") { line.replace(',', ".") } else { line.to_string() });
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(parse_name("The.Thing.1982.1080p.BluRay.x264"), ("The Thing".into(), 1982));
        assert_eq!(parse_name("Heat (1995)"), ("Heat".into(), 1995));
        assert_eq!(parse_name("Blade Runner 2049 (2017)"), ("Blade Runner 2049".into(), 2017));
        assert_eq!(parse_name("Amelie_2001_[1080p]"), ("Amelie".into(), 2001));
        assert_eq!(parse_name("Some Movie 720p WEB-DL"), ("Some Movie".into(), 0));
        assert_eq!(parse_name("2001.A.Space.Odyssey.1968.1080p"), ("2001 A Space Odyssey".into(), 1968));
    }

    #[test]
    fn episodes() {
        assert!(ep_re().is_match("Chernobyl.S01E02.1080p.mkv"));
        assert!(ep_re().is_match("The Office - 2x05 - Halloween.avi"));
        assert!(!ep_re().is_match("Heat (1995).mkv"));
    }

    #[test]
    fn lean_show_keeps_the_next_episode_and_drops_the_bodies() {
        let mut it = Item { kind: "show".into(), ..Item::default() };
        it.episodes = vec![
            Episode { id: "a".into(), season: 1, episode: 1, state: "watched".into(), ..Episode::default() },
            Episode { id: "b".into(), season: 1, episode: 2, state: "unwatched".into(), title: "Next".into(), ..Episode::default() },
            Episode { id: "c".into(), season: 2, episode: 1, state: "unwatched".into(), ..Episode::default() },
        ];
        it.absent = vec![Absent { season: 1, episode: 3, ..Absent::default() }];
        let lean = for_screen(&it, 0);
        assert!(lean.episodes.is_empty());
        assert!(lean.absent.is_empty());
        assert_eq!(lean.episode_count, 3);
        assert_eq!(lean.season_count, 2);
        assert_eq!(lean.next_up.unwrap().id, "b");
        assert_eq!(it.episodes.len(), 3, "the library copy keeps every episode");
        let film = for_screen(&Item { kind: "film".into(), path: "a.mkv".into(), ..Item::default() }, 0);
        assert_eq!(film.path, "a.mkv");
        assert!(film.next_up.is_none());
    }

    #[test]
    fn video_extensions() {
        for ext in ["mts", "m2v", "ogv", "dvr-ms", "mk3d", "hevc", "img", "evob", "wtv"] {
            assert!(is_video(Path::new(&format!("film.{ext}"))), "{ext}");
        }
        assert!(is_video(Path::new("FILM.ISO")), "extension check is case-insensitive");
        for ext in ["srt", "nfo", "jpg", "strm", "m3u", "m3u8", "pls", "mp3", "flac", "rar"] {
            assert!(!is_video(Path::new(&format!("film.{ext}"))), "{ext}");
        }
    }

    #[test]
    fn subtitle_files() {
        assert_eq!(srt_to_vtt("\u{feff}1\r\n00:00:01,500 --> 00:00:03,000\r\nHi, you\r\n"), "WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000\nHi, you\n");
        let dir = std::env::temp_dir().join(format!("projector-subs-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("Heat (1995).mkv"), b"").unwrap();
        fs::write(dir.join("Heat (1995).en.srt"), b"1\n00:00:01,000 --> 00:00:02,000\nCaf\xe9\n").unwrap();
        fs::write(dir.join("Heat (1995).vtt"), "WEBVTT\n").unwrap();
        fs::write(dir.join("Other.srt"), b"").unwrap();
        let subs = subtitles(&dir.join("Heat (1995).mkv"));
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(subs.iter().map(|s| (s.label.as_str(), s.lang.as_str())).collect::<Vec<_>>(), [("Subtitles", ""), ("en", "en")]);
        assert!(subs[1].vtt.contains("Café"));
    }

    #[test]
    fn scan_folders() {
        let tmp = std::env::temp_dir().join(format!("projector-scan-{}", now()));
        let mk = |p: &str| {
            let f = tmp.join(p);
            fs::create_dir_all(f.parent().unwrap()).unwrap();
            fs::write(&f, b"x").unwrap();
        };
        mk("Films/Heat (1995)/Heat (1995).mkv");
        fs::write(tmp.join("Films/Heat (1995)/movie.nfo"), "<movie><title>Heat</title><year>1995</year><genre>Crime</genre><genre>Thriller</genre><uniqueid type=\"tmdb\">949</uniqueid></movie>").unwrap();
        mk("Films/Heat (1995)/poster.jpg");
        mk("Films/The.Thing.1982.1080p.BluRay.mkv");
        mk("Films/Alien.1979.mkv");
        mk("Series/Chernobyl/Season 1/Chernobyl.S01E01.mkv");
        mk("Series/Chernobyl/Season 1/Chernobyl.S01E02.mkv");
        let roots = vec![tmp.join("Films").to_string_lossy().into_owned(), tmp.join("Series").to_string_lossy().into_owned()];
        let items = scan(&roots, &[]);
        let heat = items.iter().find(|i| i.title == "Heat").expect("heat");
        assert_eq!(heat.year, 1995);
        assert_eq!(heat.genres, vec!["Crime", "Thriller"]);
        assert_eq!(heat.tmdb_id, "949");
        assert!(heat.poster.ends_with("poster.jpg"));
        assert!(items.iter().any(|i| i.title == "The Thing" && i.year == 1982 && i.resolution == "1080p"));
        assert!(items.iter().any(|i| i.title == "Alien" && i.poster.is_empty()));
        let ch = items.iter().find(|i| i.kind == "show").expect("show");
        assert_eq!(ch.title, "Chernobyl");
        assert_eq!(ch.episodes.len(), 2);
        // a match fixed by hand survives a rescan, over the NFO and the folder poster
        let mut old = items.clone();
        let h = old.iter_mut().find(|i| i.title == "Heat").unwrap();
        (h.title, h.year, h.tmdb_id, h.poster, h.genres, h.source) = ("Heat".into(), 1986, "5643".into(), "art/x-5643-poster.jpg".into(), vec!["Drama".into()], "fixed".into());
        let again = scan(&roots, &old);
        let heat = again.iter().find(|i| i.tmdb_id == "5643").expect("fixed heat");
        assert_eq!((heat.year, heat.poster.as_str(), heat.genres.len()), (1986, "art/x-5643-poster.jpg", 1));
        assert!(heat.path.ends_with("Heat (1995).mkv"));
        // a -thumb image beside an episode is its still; an absent episode that is now on disk drops off the list
        mk("Series/Chernobyl/Season 1/Chernobyl.S01E01-thumb.jpg");
        let mut old = items.clone();
        let c = old.iter_mut().find(|i| i.kind == "show").unwrap();
        c.absent = vec![Absent { season: 1, episode: 2, ..Default::default() }, Absent { season: 1, episode: 3, ..Default::default() }];
        let ch = scan(&roots, &old).into_iter().find(|i| i.kind == "show").unwrap();
        assert!(ch.episodes.iter().find(|e| e.episode == 1).unwrap().still.ends_with("S01E01-thumb.jpg"));
        assert_eq!(ch.absent.iter().map(|a| a.episode).collect::<Vec<_>>(), vec![3]);
        // a cover picked by hand beats the folder's poster.jpg; the logo and clear art stay too
        let mut old = items.clone();
        let h = old.iter_mut().find(|i| i.title == "Heat").unwrap();
        (h.poster, h.hand_poster, h.logo, h.clearart, h.fanart_tried) = ("art/x-cover-abc.jpg".into(), true, "art/x-logo.png".into(), "art/x-clearart.png".into(), true);
        let heat = scan(&roots, &old).into_iter().find(|i| i.title == "Heat").unwrap();
        assert_eq!((heat.poster.as_str(), heat.hand_poster, heat.logo.as_str(), heat.clearart.as_str(), heat.fanart_tried), ("art/x-cover-abc.jpg", true, "art/x-logo.png", "art/x-clearart.png", true));
        // OMDb scores survive a rescan
        let mut old = items.clone();
        let a = old.iter_mut().find(|i| i.title == "Alien").unwrap();
        (a.imdb_rating, a.rt_rating, a.omdb_tried) = ("8.5".into(), "93%".into(), true);
        let alien = scan(&roots, &old).into_iter().find(|i| i.title == "Alien").unwrap();
        assert_eq!((alien.imdb_rating.as_str(), alien.rt_rating.as_str(), alien.omdb_tried), ("8.5", "93%", true));
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn missing_and_upcoming() {
        let ep = |s, e| Episode { season: s, episode: e, ..Default::default() };
        let g = |s, e, aired: &str| Absent { season: s, episode: e, title: format!("E{e}"), aired: aired.into(), upcoming: false };
        let guide = vec![g(1, 3, "2020-01-15"), g(1, 1, "2020-01-01"), g(1, 2, "2020-01-08"), g(2, 1, "2031-05-01"), g(2, 2, ""), g(1, 2, "2020-01-08")];
        let got: Vec<(u32, u32)> = gaps(&guide, &[ep(1, 1), ep(1, 3)]).iter().map(|a| (a.season, a.episode)).collect();
        assert_eq!(got, vec![(1, 2), (2, 1), (2, 2)]);
        assert!(gaps(&guide, &[ep(1, 1), ep(1, 2), ep(1, 3), ep(2, 1), ep(2, 2)]).is_empty());
        let (t, y) = ("2026-12-07", "2025-12-07");
        assert!(!upcoming("2020-01-08", t, false, "2020-01-08", y), "dated past: not on disk");
        assert!(!upcoming("2026-12-07", t, false, "2026-12-07", y)); // airs today: out, so missing
        assert!(upcoming("2026-12-08", t, false, "2026-12-08", y), "dated future: coming");
        assert!(upcoming("", t, true, "2026-03-01", y), "no date, after every dated episode of a series that aired this year");
        assert!(upcoming("", t, true, "2027-02-01", y), "no date, after a dated future episode");
        assert!(!upcoming("", t, false, "2026-03-01", y), "no date, before the latest dated episode: an old one, not on disk");
        assert!(!upcoming("", t, true, "1991-06-10", y), "no date on a series that ended long ago: not on disk");
        assert!(!upcoming("", t, true, "", y), "no dates known at all: not on disk");
        // the whole item, as the screen gets it: an old undated special season and a current one
        let now = 1_796_601_600; // 2026-12-07
        let mut old = Item { episodes: vec![Episode { aired: "1990-04-08".into(), ..ep(1, 1) }], absent: vec![g(1, 2, ""), g(1, 3, "1990-04-19")], ..Default::default() };
        classify(&mut old, now);
        assert_eq!(old.absent.iter().map(|a| a.upcoming).collect::<Vec<_>>(), vec![false, false]);
        // a running show: an undated old season-1 episode and special are not on disk; the undated one after a
        // future-dated sibling is coming
        let mut cur = Item { episodes: vec![Episode { aired: "2026-11-30".into(), ..ep(2, 1) }], absent: vec![g(0, 1, ""), g(1, 4, ""), g(2, 2, "2026-12-14"), g(2, 3, "")], ..Default::default() };
        classify(&mut cur, now);
        assert_eq!(cur.absent.iter().map(|a| a.upcoming).collect::<Vec<_>>(), vec![false, false, true, true]);
        assert_eq!(date_of(0), "1970-01-01");
        assert_eq!(date_of(951_782_400), "2000-02-29");
        assert_eq!(date_of(1_796_601_600), "2026-12-07");
    }

    #[test]
    fn old_library_without_episode_fields_loads() {
        let v: Vec<Item> = serde_json::from_str(r#"[{"id":"s1","kind":"show","title":"Twin Peaks","episodes":[{"id":"e1","season":1,"episode":1,"state":"watched"}]}]"#).unwrap();
        assert_eq!((v[0].episodes[0].still.as_str(), v[0].absent.len(), v[0].guide_at), ("", 0, 0));
        let s: crate::Settings = serde_json::from_str(r#"{"roots":[],"sound":false}"#).unwrap();
        assert!(s.spoiler_blur, "spoiler blur is on unless switched off");
        assert!(!s.audio_passthrough && !s.audio_exclusive, "bitstream and exclusive audio stay off unless switched on");
        assert_eq!(s.fanart_key, "");
        assert!(!v[0].hand_poster && v[0].logo.is_empty() && v[0].tvdb_id.is_empty());
    }

    #[test]
    fn old_library_without_scores_loads() {
        let v: Vec<Item> = serde_json::from_str(r#"[{"id":"m1","kind":"movie","title":"Heat","year":1995,"rating":7.9,"imdbId":"tt0113277","tmdbTried":true}]"#).unwrap();
        assert_eq!((v[0].title.as_str(), v[0].imdb_rating.as_str(), v[0].omdb_tried), ("Heat", "", false));
    }

    #[test]
    fn multi_episode_and_absolute_numbering() {
        let tmp = std::env::temp_dir().join(format!("projector-test-epnum-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let mk = |rel: &str| {
            let p = tmp.join(rel);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(&p, vec![0u8; 2048]).unwrap();
        };
        mk("Series/Lost/Season 1/Lost.S01E01E02.Pilot.mkv");
        mk("Series/Lost/Season 1/Lost.S01E03-E04.mkv");
        mk("Series/Lost/Season 1/Lost.S01E05-06.mkv");
        mk("Series/Cowboy Bebop/tvshow.nfo");
        mk("Series/Cowboy Bebop/Cowboy Bebop - 012.mkv");
        mk("Series/Cowboy Bebop/Cowboy Bebop - 013.mkv");
        let items = scan(&[tmp.to_string_lossy().into_owned()], &[]);
        let lost = items.iter().find(|i| i.title == "Lost").unwrap();
        assert_eq!(
            lost.episodes.iter().map(|e| (e.season, e.episode, e.episode_end)).collect::<Vec<_>>(),
            vec![(1, 1, 2), (1, 3, 4), (1, 5, 6)]
        );
        assert_eq!(lost.episodes[0].title, "Pilot");
        let guide: Vec<Absent> = (1..=7).map(|e| Absent { season: 1, episode: e, ..Default::default() }).collect();
        let missing: Vec<u32> = gaps(&guide, &lost.episodes).into_iter().map(|a| a.episode).collect();
        assert_eq!(missing, vec![7], "episodes covered by multi-episode files are not marked missing");
        let bebop = items.iter().find(|i| i.title == "Cowboy Bebop").unwrap();
        assert_eq!(
            bebop.episodes.iter().map(|e| (e.season, e.episode)).collect::<Vec<_>>(),
            vec![(1, 12), (1, 13)]
        );
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn prune_art_drops_orphans() {
        let tmp = std::env::temp_dir().join(format!("projector-test-art-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("keep.jpg"), b"ok").unwrap();
        fs::write(tmp.join("gone.jpg"), b"x").unwrap();
        let items = vec![Item { poster: tmp.join("keep.jpg").to_string_lossy().into_owned(), ..Default::default() }];
        assert_eq!(prune_art(&tmp, &items), 1);
        assert!(tmp.join("keep.jpg").is_file());
        assert!(!tmp.join("gone.jpg").is_file());
        let _ = fs::remove_dir_all(&tmp);
    }
}

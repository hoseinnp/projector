// Library access. Inside the desktop app it talks to the Rust side; opened as a plain
// web page (for screenshots) it runs on a small built-in demo library instead.
const T = window.__TAURI__;
export const inApp = !!T;

const listeners = {};
export const on = (ev, fn) => inApp ? T.event.listen(ev, e => fn(e.payload)) : (listeners[ev] = listeners[ev] || []).push(fn);
const emit = (ev, p) => (listeners[ev] || []).forEach(fn => fn(p));

export const art = p => !p ? '' : inApp ? T.core.convertFileSrc(p) : p;
// a video file for the built-in player; in a browser, ?video=<url> stands in for every file
export const media = p => inApp ? T.core.convertFileSrc(p) : new URLSearchParams(location.search).get('video') || '';
export const win = inApp ? T.window.getCurrentWindow() : null;

// ---- demo library ----
const D = (title, year, genres, runtime, rating, director, plot) => ({ kind: 'movie', title, year, genres, runtime, rating, director, plot });
const DEMO = [
  D('Casablanca', 1942, ['Drama', 'Romance'], 102, 8.2, 'Michael Curtiz', 'A cynical club owner in wartime Morocco has to choose between the woman he loves and helping her husband escape.'),
  D('The Third Man', 1949, ['Crime', 'Mystery', 'Thriller'], 104, 8.0, 'Carol Reed', 'A pulp novelist arrives in postwar Vienna to find that the friend who invited him has died in suspicious circumstances.'),
  D('Vertigo', 1958, ['Mystery', 'Romance', 'Thriller'], 128, 8.2, 'Alfred Hitchcock', 'A retired detective with a fear of heights is hired to follow an old friend\'s wife.'),
  D('Lawrence of Arabia', 1962, ['Adventure', 'Drama', 'History'], 228, 8.1, 'David Lean', 'A British officer unites warring Arab tribes against the Ottoman Empire.'),
  D('2001: A Space Odyssey', 1968, ['Science Fiction', 'Mystery'], 149, 8.1, 'Stanley Kubrick', 'A black monolith appears at the dawn of humanity, and again on the Moon.'),
  D('The Godfather', 1972, ['Drama', 'Crime'], 175, 8.7, 'Francis Ford Coppola', 'The ageing head of a crime family hands control of his empire to his reluctant son.'),
  D('Jaws', 1975, ['Horror', 'Thriller', 'Adventure'], 124, 7.7, 'Steven Spielberg', 'A police chief, a marine biologist and a shark hunter go after a great white terrorising a beach town.'),
  D('Alien', 1979, ['Horror', 'Science Fiction'], 117, 8.2, 'Ridley Scott', 'The crew of a commercial towing ship answers a distress call and brings something back on board.'),
  D('The Shining', 1980, ['Horror', 'Thriller'], 144, 8.2, 'Stanley Kubrick', 'A writer takes a winter caretaker job at an isolated hotel with his wife and son.'),
  D('Raiders of the Lost Ark', 1981, ['Adventure', 'Action'], 115, 7.9, 'Steven Spielberg', 'An archaeologist races Nazi agents to find the Ark of the Covenant.'),
  D('Blade Runner', 1982, ['Science Fiction', 'Drama', 'Thriller'], 117, 7.9, 'Ridley Scott', 'A blade runner must pursue and retire four replicants who have come back to Earth.'),
  D('The Thing', 1982, ['Horror', 'Mystery', 'Science Fiction'], 109, 8.1, 'John Carpenter', 'Researchers in Antarctica find a shape-shifting creature that imitates whatever it kills.'),
  D('Ghostbusters', 1984, ['Comedy', 'Fantasy'], 105, 7.4, 'Ivan Reitman', 'Three unemployed parapsychologists start a ghost removal service in New York.'),
  D('Back to the Future', 1985, ['Adventure', 'Comedy', 'Science Fiction'], 116, 8.3, 'Robert Zemeckis', 'A teenager is sent thirty years into the past in a time-travelling DeLorean.'),
  D('Aliens', 1986, ['Action', 'Science Fiction', 'Thriller'], 137, 7.9, 'James Cameron', 'Ripley returns to the moon where her crew found the creature, this time with marines.'),
  D('Die Hard', 1988, ['Action', 'Thriller'], 132, 7.8, 'John McTiernan', 'A New York cop takes on a group of thieves in a Los Angeles office tower on Christmas Eve.'),
  D('Akira', 1988, ['Animation', 'Science Fiction', 'Action'], 124, 7.9, 'Katsuhiro Otomo', 'A biker gang member gains psychic powers in a sprawling Neo-Tokyo.'),
  D('Heat', 1995, ['Crime', 'Drama', 'Action'], 170, 7.9, 'Michael Mann', 'A detective and a master thief, each obsessed with his work, circle each other across Los Angeles.'),
  D('Fargo', 1996, ['Crime', 'Drama', 'Thriller'], 98, 7.9, 'Joel Coen', 'A car salesman in debt hires two men to kidnap his own wife.'),
  D('The Matrix', 1999, ['Action', 'Science Fiction'], 136, 8.2, 'Lana Wachowski', 'A hacker learns that the world he lives in is a simulation.'),
  D('Spirited Away', 2001, ['Animation', 'Family', 'Fantasy'], 125, 8.5, 'Hayao Miyazaki', 'A girl wanders into a world of spirits and has to work in a bathhouse to free her parents.'),
  D('Amélie', 2001, ['Comedy', 'Romance'], 122, 7.9, 'Jean-Pierre Jeunet', 'A shy waitress in Montmartre decides to change the lives of the people around her.'),
  D('Oldboy', 2003, ['Thriller', 'Mystery', 'Drama'], 120, 8.2, 'Park Chan-wook', 'A man imprisoned for fifteen years without explanation is suddenly released.'),
  D('Zodiac', 2007, ['Crime', 'Drama', 'Mystery'], 157, 7.5, 'David Fincher', 'A cartoonist becomes obsessed with the hunt for the Zodiac killer.'),
  D('There Will Be Blood', 2007, ['Drama'], 158, 8.1, 'Paul Thomas Anderson', 'A ruthless oilman builds his fortune at the turn of the century.'),
  D('The Dark Knight', 2008, ['Drama', 'Action', 'Crime', 'Thriller'], 152, 8.5, 'Christopher Nolan', 'Batman faces a criminal who wants to show Gotham its worst self.'),
  D('Inception', 2010, ['Action', 'Science Fiction', 'Adventure'], 148, 8.4, 'Christopher Nolan', 'A thief who steals secrets through shared dreams is asked to plant one instead.'),
  D('Drive', 2011, ['Drama', 'Thriller', 'Crime'], 100, 7.6, 'Nicolas Winding Refn', 'A stunt driver who moonlights as a getaway driver falls for his neighbour.'),
  D('Mad Max: Fury Road', 2015, ['Action', 'Adventure', 'Science Fiction'], 120, 7.6, 'George Miller', 'In a desert wasteland, a drifter and a rebel commander flee a warlord.'),
  D('Arrival', 2016, ['Drama', 'Science Fiction', 'Mystery'], 116, 7.6, 'Denis Villeneuve', 'A linguist is recruited to talk to the visitors in twelve ships that have landed.'),
  D('Blade Runner 2049', 2017, ['Science Fiction', 'Drama'], 164, 7.6, 'Denis Villeneuve', 'A new blade runner uncovers a secret that could plunge society into chaos.'),
  D('Parasite', 2019, ['Comedy', 'Thriller', 'Drama'], 133, 8.5, 'Bong Joon Ho', 'A poor family schemes its way into working for a wealthy household.'),
  D('Dune', 2021, ['Science Fiction', 'Adventure'], 155, 7.8, 'Denis Villeneuve', 'A noble family takes control of the desert planet that produces the most valuable substance in the universe.'),
  D('Everything Everywhere All at Once', 2022, ['Action', 'Adventure', 'Science Fiction'], 140, 7.8, 'Daniel Kwan', 'A laundromat owner discovers she can access the lives of her other selves.'),
  D('Oppenheimer', 2023, ['Drama', 'History'], 181, 8.1, 'Christopher Nolan', 'The story of the physicist who led the project to build the atomic bomb.'),
];
const SHOW = (title, year, genres, director, plot, seasons) => ({ kind: 'show', title, year, genres, director, plot, runtime: 50, rating: 8.6, seasons });
const DEMO_SHOWS = [
  SHOW('Twin Peaks', 1990, ['Drama', 'Mystery', 'Crime'], 'David Lynch, Mark Frost', 'An FBI agent investigates the murder of a homecoming queen in a small logging town.', [8, 22]),
  SHOW('The Wire', 2002, ['Crime', 'Drama'], 'David Simon', 'Baltimore drug scene, seen through the eyes of dealers and law enforcement.', [13, 12, 12]),
  SHOW('Chernobyl', 2019, ['Drama', 'History'], 'Craig Mazin', 'The 1986 nuclear accident and the cleanup that followed.', [5]),
  SHOW('Severance', 2022, ['Drama', 'Mystery', 'Sci-Fi & Fantasy'], 'Dan Erickson', 'Office workers have their memories surgically divided between work and home.', [9, 10]),
];
function demoState() {
  let n = 0;
  const id = () => 'd' + (++n);
  const items = DEMO.map((d, i) => ({ ...d, id: id(), cast: [], tagline: '', poster: '', fanart: '', path: 'C:\\Films\\' + d.title + '.mkv', resolution: d.year > 2015 ? '2160p' : '1080p', state: i % 7 === 3 ? 'watched' : i % 9 === 4 ? 'started' : 'unwatched', lastPlayed: i % 9 === 4 ? 1700000000 + i : 0, added: 1700000000 - i * 9000, episodes: [], mpaa: '' }));
  DEMO_SHOWS.forEach((s, k) => {
    const it = { ...s, id: id(), cast: [], tagline: '', poster: '', fanart: '', path: '', resolution: '1080p', state: 'unwatched', lastPlayed: 0, added: 1700000500 - k, mpaa: '', episodes: [] };
    s.seasons.forEach((count, si) => { for (let e = 1; e <= count; e++) it.episodes.push({ id: id(), season: si + 1, episode: e, title: '', path: '', size: 0, state: k === 1 && si === 0 && e < 6 ? 'watched' : 'unwatched', lastPlayed: k === 1 && e === 5 && si === 0 ? 1700001000 : 0 }); });
    if (k === 1) it.state = 'started', it.lastPlayed = 1700001000;
    // the demo's empty seats: a gap in Twin Peaks, and Severance's next season announced
    if (k === 0) { it.episodes = it.episodes.filter(e => !(e.season === 1 && e.episode === 3)); it.absent = [{ season: 1, episode: 3, title: '', aired: '1990-04-19', upcoming: false }]; }
    if (k === 3) it.absent = [1, 2, 3].map(e => ({ season: 3, episode: e, title: '', aired: e === 1 ? '2031-01-17' : '', upcoming: true }));
    items.push(it);
  });
  // demo Trakt account, so the watchlist shelf and ratings can be seen in a browser
  const trakt = { user: 'demo', lastSync: 1700002000, watchlist: ['d3', 'd12', 'd27', 'd33', 'd36'], ratings: { d6: 9 }, pending: 0 };
  return { settings: { roots: ['C:\\Films', 'D:\\Series'], tmdbKey: '', omdbKey: '', fanartKey: '', aiKey: '', aiUrl: 'https://api.openai.com/v1', aiModel: 'gpt-4.1-mini', laserdisc: true, sound: true, motion: true, traktId: '', traktSecret: '', inAppPlayer: true, spoilerBlur: true }, items, artDir: '', trakt };
}

let demo = null;
const call = async (cmd, args = {}) => {
  if (inApp) return T.core.invoke(cmd, args);
  demo = demo || demoState();
  switch (cmd) {
    case 'get_state': case 'scan_library': return structuredClone(demo);
    case 'set_settings': demo.settings = args.settings; return structuredClone(demo);
    case 'pick_folder': return null;
    case 'set_watch_state': {
      const it = demo.items.find(i => i.id === args.id);
      if (args.episode) it.episodes.find(e => e.id === args.episode).state = args.value; else it.state = args.value;
      return null;
    }
    case 'play': setTimeout(() => emit('player-closed', { id: args.id, episode: args.episode, seconds: 5400, ok: true }), 6000); return null;
    case 'fetch_metadata': throw 'Metadata needs the desktop app.';
    case 'trakt_connect': throw 'Trakt needs the desktop app.';
    // hand matching against the demo titles themselves; posters need the desktop app
    case 'ask_library': {
      // the demo has no AI: a plain text match, like the app without a key
      const ws = args.query.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(w => w.length > 1 && !['the', 'and', 'one', 'with', 'film', 'movie'].includes(w));
      const score = i => { const t = i.title.toLowerCase(), rest = [i.plot, i.director, ...(i.cast || []), ...(i.genres || [])].join(' ').toLowerCase(); return ws.reduce((s, w) => s + (t.includes(w) ? 3 : String(i.year) === w ? 3 : w.length > 2 && rest.includes(w) ? 1 : 0), 0); };
      const ids = demo.items.map(i => [score(i), i]).filter(x => x[0]).sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title)).slice(0, 12).map(x => x[1].id);
      return { ids, ai: false, note: demo.settings.aiKey ? 'Plain-words search needs the desktop app. Showing plain text matches.' : '' };
    }
    case 'tmdb_search': {
      if (!demo.settings.tmdbKey) throw 'Add a TMDB key in the Booth first.';
      const show = args.kind === 'show', words = args.query.toLowerCase().replace(/\b(18|19|20)\d\d\b/g, '').trim();
      if (!words) return [];
      return (show ? DEMO_SHOWS : DEMO).map((d, i) => ({ id: 't' + (show ? 900 + i : 100 + i), title: d.title, original: '', year: d.year, kind: args.kind, overview: d.plot, poster: '' }))
        .filter(r => r.title.toLowerCase().includes(words) || words.split(/\s+/).every(w => r.title.toLowerCase().includes(w)));
    }
    case 'cover_search': {
      // the demo has no TMDB: generated stand-ins, so the screen can be tried
      if (!demo.settings.tmdbKey) throw 'Add a TMDB key in the Booth first.';
      const it = demo.items.find(i => i.id === args.id);
      return Array.from({ length: 10 }, (_, k) => ({ path: `/demo-${k}.jpg`, thumb: '', title: it.title, year: it.year, note: k % 3 ? 'EN · 2000×3000' : 'No text · 1400×2100' }));
    }
    case 'cover_apply': { const it = demo.items.find(i => i.id === args.id); it.handPoster = true; return structuredClone(demo); }
    case 'tmdb_fix': {
      const it = demo.items.find(i => i.id === args.id), show = it.kind === 'show', k = +args.tmdbId.slice(1) - (show ? 900 : 100), d = (show ? DEMO_SHOWS : DEMO)[k];
      if (!d) throw 'TMDB has no title with that id.';
      Object.assign(it, { title: d.title, year: d.year, genres: d.genres, plot: d.plot, director: d.director, runtime: d.runtime || 0, rating: d.rating || 0, tmdbId: args.tmdbId, source: 'fixed' });
      return structuredClone(demo);
    }
    case 'show_episodes': { const it = demo.items.find(i => i.id === args.id); return it ? { episodes: it.episodes || [], absent: it.absent || [] } : { episodes: [], absent: [] }; }
    case 'open_in_app': { const it = demo.items.find(i => i.id === args.id); return args.episode ? it.episodes.find(e => e.id === args.episode).path : it.path; }
    case 'set_progress': { const it = demo.items.find(i => i.id === args.id), t = args.episode ? it.episodes.find(e => e.id === args.episode) : it; t.resume = args.position; t.length = args.length; return null; }
    case 'subtitles': return [{ label: 'English', lang: 'en', vtt: 'WEBVTT\n\n00:00:01.000 --> 00:00:09.000\nThis is how subtitles look in Projector.\n' }];
    case 'trakt_sync': return structuredClone(demo);
    case 'trakt_disconnect': demo.trakt = { user: '', lastSync: 0, watchlist: [], ratings: {}, pending: 0 }; return null;
    case 'trakt_rate': if (args.rating) demo.trakt.ratings[args.id] = args.rating; else delete demo.trakt.ratings[args.id]; return null;
    default: return null;
  }
};
export const api = {
  state: () => call('get_state'),
  setSettings: settings => call('set_settings', { settings }),
  pickFolder: () => call('pick_folder'),
  scan: () => call('scan_library'),
  showEpisodes: id => call('show_episodes', { id }),
  watch: (id, episode, value) => call('set_watch_state', { id, episode: episode || null, value }),
  play: (id, episode) => call('play', { id, episode: episode || null }),
  reveal: path => call('reveal', { path }),
  fetchMeta: () => call('fetch_metadata'),
  tmdbSearch: (query, kind) => call('tmdb_search', { query, kind }),
  askLibrary: query => call('ask_library', { query }),
  coverSearch: (id, query) => call('cover_search', { id, query }),
  coverApply: (id, path) => call('cover_apply', { id, path }),
  tmdbFix: (id, tmdbId) => call('tmdb_fix', { id, tmdbId }),
  openInApp: (id, episode) => call('open_in_app', { id, episode: episode || null }),
  progress: (id, episode, position, length) => call('set_progress', { id, episode: episode || null, position: Math.floor(position), length: Math.floor(length) }),
  scrobble: (id, episode, action, progress) => call('player_scrobble', { id, episode: episode || null, action, progress }),
  subtitles: path => call('subtitles', { path }),
  diag: text => call('diag', { text }),
  startQuery: () => call('start_query'),
  mpvAvailable: () => call('mpv_available'),
  mpvOpen: (path, start, volume, muted) => call('mpv_open', { path, start, volume, muted }),
  mpvCommand: args => call('mpv_command', { args: args.map(String) }),
  mpvSet: (name, value) => call('mpv_set', { name, value: String(value) }),
  mpvClose: () => call('mpv_close'),
  mpvGet: name => call('mpv_get', { name }),
  traktConnect: () => call('trakt_connect'),
  traktDisconnect: () => call('trakt_disconnect'),
  traktSync: () => call('trakt_sync'),
  traktRate: (id, rating) => call('trakt_rate', { id, rating }),
};

// ---- moods: TMDB genre names to a family, its light and its lettering ----
// type: the display lettering (see .t-* in app.css)
export const FAM = {
  horror: { name: 'Horror', acc: '#c3122f', type: 'serif-i', mood: 'dark' },
  scifi: { name: 'Science fiction', acc: '#5fd4ff', type: 'wide', mood: 'future' },
  animation: { name: 'Animation', acc: '#8fd6c8', type: 'round', mood: 'light' },
  documentary: { name: 'Documentary', acc: '#e7e2d6', type: 'serif', mood: 'true' },
  comedy: { name: 'Comedy', acc: '#ffd23f', type: 'round', mood: 'light' },
  romance: { name: 'Romance', acc: '#ff8fa3', type: 'serif-i', mood: 'light' },
  war: { name: 'War', acc: '#a7a36a', type: 'cond', mood: 'epic' },
  western: { name: 'Western', acc: '#d08a3e', type: 'serif', mood: 'epic' },
  fantasy: { name: 'Fantasy', acc: '#d9b86a', type: 'serif', mood: 'epic' },
  action: { name: 'Action', acc: '#ff6b2c', type: 'cond', mood: 'epic' },
  adventure: { name: 'Adventure', acc: '#e8a33d', type: 'round', mood: 'epic' },
  noir: { name: 'Noir', acc: '#c9b48a', type: 'serif-i', mood: 'dark' },
  thriller: { name: 'Thriller', acc: '#dfe6ea', type: 'cond', mood: 'dark' },
  crime: { name: 'Crime', acc: '#d4a24c', type: 'cond', mood: 'dark' },
  mystery: { name: 'Mystery', acc: '#c8a96a', type: 'serif-i', mood: 'dark' },
  musical: { name: 'Music', acc: '#ff5fa2', type: 'round', mood: 'light' },
  family: { name: 'Family', acc: '#ffb86b', type: 'round', mood: 'light' },
  period: { name: 'History', acc: '#c9a36a', type: 'serif', mood: 'true' },
  drama: { name: 'Drama', acc: '#d9b26f', type: 'serif', mood: 'true' },
};
const ORDER = [['Horror', 'horror'], ['Science Fiction', 'scifi'], ['Sci-Fi & Fantasy', 'scifi'], ['Animation', 'animation'], ['Documentary', 'documentary'], ['Comedy', 'comedy'], ['Romance', 'romance'], ['War', 'war'], ['War & Politics', 'war'], ['Western', 'western'], ['Fantasy', 'fantasy'], ['Action', 'action'], ['Action & Adventure', 'action'], ['Adventure', 'adventure'], ['Thriller', 'thriller'], ['Crime', 'crime'], ['Mystery', 'mystery'], ['Music', 'musical'], ['Family', 'family'], ['Kids', 'family'], ['History', 'period'], ['Drama', 'drama']];
export function famOf(it) {
  const g = it.genres || [];
  for (const [name, k] of ORDER) if (g.includes(name)) return k === 'crime' && it.year && it.year < 1960 ? 'noir' : k;
  return 'drama';
}
export const MOODS = [
  { k: 'dark', name: 'Dark and tense', line: 'Thrillers, crime, mystery and horror.', acc: '#c3122f' },
  { k: 'future', name: 'Future worlds', line: 'Science fiction, from rockets to replicants.', acc: '#5fd4ff' },
  { k: 'epic', name: 'Epic scale', line: 'Action, adventure, war, westerns and fantasy.', acc: '#ff6b2c' },
  { k: 'light', name: 'Light and warm', line: 'Comedy, romance, animation and family.', acc: '#ffd23f' },
  { k: 'true', name: 'True stories', line: 'Drama, history and documentary.', acc: '#d9b26f' },
];

// next episode to watch: the first unwatched one after the last watched
export function nextUp(it) {
  const eps = [...(it.episodes || [])].sort((a, b) => a.season - b.season || a.episode - b.episode);
  if (!eps.length) return it.nextUp || null;
  let last = -1;
  eps.forEach((e, i) => { if (e.state === 'watched') last = i; });
  return eps.slice(last + 1).find(e => e.state !== 'watched') || eps.find(e => e.state !== 'watched') || eps[0];
}
export const epCode = e => `S${String(e.season).padStart(2, '0')}E${String(e.episode).padStart(2, '0')}${e.episodeEnd > e.episode ? '-' + String(e.episodeEnd).padStart(2, '0') : ''}`;
export const runtime = m => !m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}`.trim();

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// the title's own poster, or a lettered one in its family's colour until artwork arrives
export function posterHTML(it, lazy = true) {
  const f = FAM[famOf(it)];
  return it.poster ? `<img src="${art(it.poster)}" ${lazy ? 'loading="lazy" ' : ''}decoding="async" alt="">`
    : `<div class="gen t-${f.type}" style="--acc:${f.acc}"><b>${esc(it.title)}</b><i>${it.year || ''}</i></div>`;
}

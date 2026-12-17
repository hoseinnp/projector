import { api, on, art, media, win, inApp, FAM, famOf, MOODS, nextUp, epCode, runtime, esc, posterHTML } from './data.js';
import { sceneSVG, ERA, eraOf, BADGE, GATE } from './scenes.js';
import { SFX, unlock, setSound } from './sound.js';
import { playSequence, loading, skip, cancel } from './load.js';
import { spineInfo } from './packaging.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const frag = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let L = { settings: { roots: [] }, items: [], trakt: { user: '', watchlist: [], ratings: {}, pending: 0 } };
const motion = () => L.settings.motion !== false;
const byId = id => L.items.find(i => i.id === id);
const films = () => L.items.filter(i => i.kind === 'movie');
const shows = () => L.items.filter(i => i.kind === 'show');
const era = it => eraOf(it, L.settings.laserdisc);
const sortTitle = t => t.toLowerCase().replace(/^(the|a|an) /, '');
const byTitle = (a, b) => sortTitle(a.title).localeCompare(sortTitle(b.title));
const inProgress = () => L.items.filter(i => i.state === 'started').sort((a, b) => b.lastPlayed - a.lastPlayed);
const pool = () => L.items.filter(i => i.state !== 'watched');

// ---------- title bar ----------
const ICON = {
  min: '<svg viewBox="0 0 10 10"><path d="M0 5h10" stroke="currentColor"/></svg>',
  max: '<svg viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9" fill="none" stroke="currentColor"/></svg>',
  close: '<svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor"/></svg>',
  play: '<svg viewBox="0 0 10 10"><path d="M1.5 0.5v9l8-4.5z" fill="currentColor"/></svg>',
};
$('#bar').innerHTML = `<span class="mark" data-tauri-drag-region>${GATE}</span><span data-tauri-drag-region>Projector</span><span class="crumb" data-tauri-drag-region></span><div class="grow" data-tauri-drag-region></div>
  <button class="wb" tabindex="-1" data-w="min" aria-label="Minimize">${ICON.min}</button><button class="wb" tabindex="-1" data-w="max" aria-label="Maximize">${ICON.max}</button><button class="wb x" tabindex="-1" data-w="close" aria-label="Close">${ICON.close}</button>`;
$('#bar').addEventListener('click', e => { const w = e.target.closest('[data-w]')?.dataset.w; if (w && win) ({ min: () => win.minimize(), max: () => win.toggleMaximize(), close: () => win.close() })[w](); });
const crumb = name => { $('#bar .crumb').innerHTML = name ? `/ <b>${esc(name)}</b>` : ''; };
async function toggleFull() { if (win) win.setFullscreen(!(await win.isFullscreen())); else if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3600); }

// ---------- rooms and the cut between them ----------
const rooms = {}, hist = [];
let cur = null, busy = false;
function room(id, def) { def.id = id; def.el = frag(`<section class="room ${id}"></section>`); $('#stage').append(def.el); rooms[id] = def; def.build?.(); return def; }
const dirtyAll = () => Object.values(rooms).forEach(r => r.dirty = true);

// one camera move over the whole frame: push in, focus falls off, a soft black beat, then the next room clears
const LENS = { forward: { dur: 920, scale: 1.045, blur: 14 }, back: { dur: 460, scale: 1.02, blur: 7 } };
async function lensCut(prev, next, back) {
  const spec = back ? LENS.back : LENS.forward;
  const lens = $('#lens'), stage = $('#stage');
  const ease = 'cubic-bezier(.65, 0, .35, 1)';
  const half = Math.round(spec.dur * 0.46);
  lens.style.display = 'block';
  try {
    await Promise.all([
      stage.animate([{ transform: 'none', filter: 'blur(0px)' }, { transform: `scale(${spec.scale})`, filter: `blur(${spec.blur}px)` }], { duration: half, easing: ease, fill: 'forwards' }).finished,
      lens.animate([{ opacity: 0 }, { opacity: 1 }], { duration: half, easing: ease, fill: 'forwards' }).finished,
    ]);
    prev.el.classList.remove('on');
    next.el.classList.add('on');
    await Promise.all([
      stage.animate([{ transform: `scale(${spec.scale})`, filter: `blur(${spec.blur}px)` }, { transform: 'none', filter: 'blur(0px)' }], { duration: spec.dur - half, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }).finished,
      lens.animate([{ opacity: 1 }, { opacity: 0 }], { duration: spec.dur - half, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }).finished,
    ]);
  } finally {
    stage.getAnimations().forEach(a => a.cancel());
    lens.getAnimations().forEach(a => a.cancel());
    stage.style.transform = '';
    stage.style.filter = '';
    lens.style.opacity = '0';
    lens.style.display = 'none';
  }
}

async function go(id, arg, { back = false, replace = false } = {}) {
  if (busy) return;
  const next = rooms[id], prev = cur;
  if (!next) return;
  if (prev && !back) {
    if (replace) hist.length = 0;
    else hist.push({ id: prev.id, arg: prev.arg, focus: document.activeElement });
  }
  prev?.leave?.();
  next.arg = arg;
  next.enter?.(arg, back);
  crumb(next.name);
  cur = next;
  if (!prev || prev === next) next.el.classList.add('on');
  else {
    busy = true;
    try {
      if (motion()) {
        (back ? SFX.cutBack() : SFX.cut());
        await lensCut(prev, next, back);
      } else {
        prev.el.style.zIndex = 1; next.el.style.zIndex = 2;
        next.el.classList.add('on');
        await next.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }).finished;
      }
    } finally {
      // even if an animation threw: one room up, the lens down
      Object.values(rooms).forEach(r => r.el.classList.toggle('on', r === cur));
      prev.el.style.zIndex = next.el.style.zIndex = '';
      busy = false;
    }
  }
  next.shown?.(back);
}
function back() {
  if (modal.open) return modal.close();
  if (dir.open) return dir.hide();
  if (busy) return;
  if (cur.back?.()) return;
  const h = hist.pop();
  if (!h) {
    // root rooms have nowhere to pop to: open the theater directory instead of a lobby room
    if (cur?.id !== 'player') dir.show();
    return;
  }
  SFX.back();
  go(h.id, h.arg, { back: true }).then(() => { if (h.focus?.isConnected && cur.el.contains(h.focus)) h.focus.focus({ preventScroll: true }); });
}

// ---------- input: keys, gamepad, mouse ----------
let kbd = false;
function setKbd(v) {
  if (kbd === v) return; kbd = v;
  document.body.classList.toggle('mouse-idle', v);
  if (v) document.activeElement?.classList.add('kf'); else $$('.kf').forEach(e => e.classList.remove('kf'));
}
document.addEventListener('focusin', e => { if (kbd) e.target.classList?.add('kf'); });
document.addEventListener('focusout', e => e.target.classList?.remove('kf'));
let idleT;
document.addEventListener('mousemove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) < 2) return; setKbd(false); document.body.classList.remove('mouse-idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('mouse-idle'), 3000); });
document.addEventListener('pointerdown', e => { unlock(); lastPad = false; if (osk.open && !e.target.closest('#osk')) osk.close(); });
document.addEventListener('wheel', e => {
  if (loading() || modal.open) return;
  const d = Math.sign(e.deltaY || e.deltaX);
  if (dir.open) return dir.wheel(d);
  cur?.wheel?.(d, e);
}, { passive: true });

const focusables = scope => $$('button, input, [tabindex="0"]', scope).filter(e => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length);
function spatial(dir, scope) {
  const a = document.activeElement, list = focusables(scope);
  if (!scope.contains(a) || a === scope) { list[0]?.focus({ preventScroll: true }); return !!list[0]; }
  const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bs = Infinity;
  for (const e of list) {
    if (e === a) continue;
    const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy;
    const main = { left: -dx, right: dx, up: -dy, down: dy }[dir];
    if (main <= 4) continue;
    const s = main + (dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)) * 2.2;
    if (s < bs) { bs = s; best = e; }
  }
  if (!best) return false;
  best.focus({ preventScroll: true });
  if (best.closest('.list, .folders')) best.scrollIntoView({ block: 'nearest', behavior: motion() ? 'smooth' : 'auto' });
  return true;
}
function act(k) {
  if (loading()) { if (k === 'back') cancel(); else if (k === 'ok' || k === 'alt') skip(); return; }
  if (busy) return;
  if (osk.open) return osk.key(k);
  if (modal.open) {
    const scope = $('#modal');
    if (k === 'back') return back();
    if (k === 'ok' || k === 'alt') { const a = document.activeElement; if (scope.contains(a) && a !== scope) a.click(); else spatial('down', scope); return; }
    if (['left', 'right', 'up', 'down'].includes(k) && spatial(k, scope)) SFX.tick();
    return;
  }
  if (dir.open) {
    if (k === 'start') return dir.hide();
    return dir.key(k);
  }
  // A on a search field (a controller: Enter from a keyboard never gets here) opens the on-screen keyboard
  if (k === 'ok' && document.activeElement?.type === 'search' && cur.el.contains(document.activeElement)) return osk.show(document.activeElement);
  if (k === 'start') {
    // player keeps Y / Start for waking the OSD; everywhere else opens the directory
    if (cur?.id === 'player') return cur.key?.(k);
    return dir.show();
  }
  const scope = cur.el;
  if (cur.key?.(k)) return;
  if (k === 'back') return back();
  if (k === 'ok' || k === 'alt') { const a = document.activeElement; if (scope.contains(a) && a !== scope) { a.click(); } else spatial('down', scope); return; }
  if (['left', 'right', 'up', 'down'].includes(k) && spatial(k, scope)) SFX.tick();
}
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', ' ': 'alt', Escape: 'back', Backspace: 'back', PageUp: 'pgup', PageDown: 'pgdn', Home: 'home', End: 'end' };
document.addEventListener('keydown', e => {
  unlock();
  if (e.key === 'F11') { e.preventDefault(); return toggleFull(); }
  lastPad = false;
  // a physical keyboard still types while the on-screen one is up
  if (osk.open && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'Backspace' || e.key.length === 1)) { e.preventDefault(); return osk.press(e.key === 'Backspace' ? 'del' : e.key); }
  const k = KEYS[e.key];
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); (e.target.closest('.panel') || cur.el).querySelector('[data-after-input]')?.focus(); }
    else if (k === 'up' || k === 'down') { e.preventDefault(); setKbd(true); spatial(k, cur.el); }
    return;
  }
  if (e.key === '/' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); return openSearch(); }
  if (!k) { if (e.key.length === 1 && /\w/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) cur?.letter?.(e.key.toLowerCase()); return; }
  e.preventDefault();
  setKbd(true);
  act(k);
});
// Xbox layout: A ok, B back, X play, Y directory, bumpers page, Start directory
const PAD = { 0: 'ok', 1: 'back', 2: 'alt', 3: 'start', 4: 'pgup', 5: 'pgdn', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
let padHeld = {}, padNext = {}, padLoop = false, lastPad = false;
function pollPad(t) {
  const p = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (p) {
    const held = {};
    p.buttons.forEach((b, i) => { if (b.pressed && PAD[i]) held[PAD[i]] = 1; });
    const [x = 0, y = 0] = p.axes;
    if (x < -.55) held.left = 1; if (x > .55) held.right = 1; if (y < -.55) held.up = 1; if (y > .55) held.down = 1;
    for (const k in held) {
      const repeat = ['left', 'right', 'up', 'down', 'pgup', 'pgdn'].includes(k);
      if (!padHeld[k]) { padNext[k] = t + 380; setKbd(true); lastPad = true; act(k); }
      else if (repeat && t > padNext[k]) { padNext[k] = t + 110; act(k); }
    }
    padHeld = held;
  }
  requestAnimationFrame(pollPad);
}
addEventListener('gamepadconnected', () => { if (!padLoop) { padLoop = true; requestAnimationFrame(pollPad); } toast('Controller connected.'); });
document.addEventListener('visibilitychange', () => document.body.classList.toggle('away', document.hidden));

// ---------- shared pieces ----------
const hints = list => `<div class="hints">${list.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}</div>`;
const badge = it => `<div class="badge">${BADGE[era(it)]}<span>${ERA[era(it)].name.toUpperCase()}${it.year ? ' · ' + it.year : ''}</span></div>`;
const typeOf = it => FAM[famOf(it)].type;
const long = t => t.length > 24 ? ' long' : '';
function metaLine(it) {
  const bits = [];
  if (it.kind === 'show') {
    const seasons = it.seasonCount || new Set((it.episodes || []).map(e => e.season)).size, n = nextUp(it);
    const count = it.episodeCount || (it.episodes || []).length;
    bits.push(`<b>${seasons} season${seasons === 1 ? '' : 's'}</b>`, `${count} episodes`);
    if (n && it.state === 'started') bits.push(`Next <b>${epCode(n)}</b>`);
  } else {
    if (it.year) bits.push(`<b>${it.year}</b>`);
    if (it.runtime) bits.push(runtime(it.runtime));
  }
  if (it.rating) bits.push(`★ ${it.rating.toFixed(1)}`);
  if (it.state === 'watched') bits.push('<b style="color:var(--amber)">Watched</b>');
  return bits.map(b => `<span>${b}</span>`).join('');
}
function cardHTML(it, i) {
  let st = '';
  if (it.state === 'watched') st = '<span class="st watched"></span>';
  else if (it.kind === 'show' && it.state === 'started') { const n = nextUp(it); if (n) st = `<span class="next">Next ${epCode(n)}</span>`; }
  else if (it.state === 'started') st = `<i class="prog"${it.length ? ` style="--p:${Math.round(it.resume / it.length * 100)}%"` : ''}></i>`;
  return `<button class="card" data-i="${i}" aria-label="${esc(it.title)}">${posterHTML(it)}${st}</button>`;
}
// two stacked backdrops so a new one can fade over the old
// the title: Fanart.tv's clear logo when there is one, the typeset title otherwise (and if the logo fails to load)
function titleHTML(it, f) {
  const t = `<h1 class="t-${f.type}${long(it.title)}">${esc(it.title)}</h1>`;
  return it.logo ? `<h1 class="logo t-${f.type}${long(it.title)}"><img src="${esc(art(it.logo))}" alt="${esc(it.title)}" decoding="async" onerror="this.parentNode.classList.add('nologo')"><span aria-hidden="true">${esc(it.title)}</span></h1>` : t;
}
function backdrop(bg, it) {
  const [a, b] = $$('img', bg), next = a.classList.contains('on') ? b : a, prev = next === a ? b : a;
  const src = art(it?.fanart || it?.poster || '');
  if (!src) { a.classList.remove('on'); b.classList.remove('on'); return; }
  if (prev.classList.contains('on') && prev.getAttribute('src') === src) return;
  next.style.filter = it.fanart ? '' : 'blur(2.4rem) saturate(1.3) brightness(.7)';
  next.onload = () => { next.classList.add('on'); prev.classList.remove('on'); };
  next.src = src;
}
const reveal = (el, dy = '.6rem') => motion() && el.animate([{ opacity: 0, transform: `translateY(${dy})` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });

let DIAG = null; // a test run: the player reports what it saw
let pending = null; // what the outside player is showing, for the "Finished it?" question
// The page player can try these. libmpv, when it is beside the app, plays every file the scanner indexed, including disc images.
const PLAYABLE = /\.(mp4|m4v|mkv|webm|mov|ogv)$/i;
let MPV = false;
const playable = p => MPV || PLAYABLE.test(p);
async function playItem(it, ep) {
  if (it.kind === 'show' && !ep) ep = nextUp(it);
  if (it.kind === 'show' && !ep) return toast('No episodes found for this series.');
  SFX.select();
  const builtIn = L.settings.inAppPlayer !== false && playable((ep || it).path || '');
  const same = L.items.filter(x => x.id !== it.id && era(x) === era(it)).map(spineInfo);
  const launch = builtIn ? async () => go('player', { it, ep, path: await api.openInApp(it.id, ep?.id) }) : () => api.play(it.id, ep?.id);
  const r = await playSequence(it, ep, { laserdisc: L.settings.laserdisc, motion: motion(), titles: shuffle(same), launch, ...(builtIn && { note: '', hold: 1400 }) });
  if (r.error) return toast(r.error);
  if (!r.launched) return;
  if (!builtIn) {
    if (!motion()) toast(`Playing ${it.title}${ep ? ' ' + epCode(ep) : ''} in your player.`);
    pending = { id: it.id, ep: ep?.id, t0: Date.now() };
  }
  if (it.state === 'unwatched') it.state = 'started';
  if (ep && ep.state === 'unwatched') ep.state = 'started';
  it.lastPlayed = Date.now() / 1000;
  dirtyAll();
}

// ---------- theater directory: overlay program board (not a room) ----------
const STOPS = [
  ['movies', 'Movies', () => `${films().length} films`, 'Every film on your drives'],
  ['tv', 'TV', () => `${shows().length} series`, 'Series, seasons and what comes next'],
  ['moods', 'Moods', () => `${MOODS.length} moods`, 'Pick a feeling, not a title'],
  ['eras', 'Eras and years', () => `${Object.keys(ERA).length - (L.settings.laserdisc ? 0 : 1)} formats`, 'From film reels to 4K'],
  ['continue', 'Continue', () => `${inProgress().length} in progress`, 'Pick up where you left off'],
  ['surprise', 'Surprise me', () => `${pool().length} unwatched`, 'Let the projector choose'],
  ['search', 'Search', () => L.settings.aiKey ? 'Plain words' : 'Titles and names', 'Describe it the way you remember it'],
  ['booth', 'Booth', () => `${L.settings.roots.length} folder${L.settings.roots.length === 1 ? '' : 's'}`, 'Folders, details and switches'],
];
const ERA_HUE = { film: '#ffd38a', vhs: '#4f78ff', ld: '#ffb45a', dvd: '#2a5cff', br: '#1d6bff', k: '#ff8a3d' };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function hue(hex, deg) {
  let [r, g, b] = rgb(hex).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; }
  h = (h * 60 + deg + 360) % 360; const c = (1 - Math.abs(2 * l - 1)) * Math.max(s, .55), x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [R, G, B].map(v => Math.round(clamp(v + m, 0, 1) * 255));
}
function homeId() {
  if (!L.settings.roots.length || !L.items.length) return 'booth';
  if (inProgress().length) return 'continue';
  return 'movies';
}
const dir = {
  open: false, i: 0, raf: 0, feat: null, ret: null,
  build() {
    const el = frag(`<div id="dir" aria-hidden="true"><canvas class="lf"></canvas><div class="vig"></div>
      <div class="gate-mark">${GATE}</div>
      <div class="board">${STOPS.map(([, n], j) => `<button class="stop" data-j="${j}" type="button"><span class="name">${n}</span><span class="count"></span></button>`).join('')}</div>
      <div class="label"><p></p></div><div class="showing"></div>
      ${hints([['▲ ▼', 'Choose'], ['Enter', 'Go'], ['Esc', 'Close']])}</div>`);
    document.body.append(el);
    this.el = el;
    $$('.stop', el).forEach(b => {
      b.onmouseenter = () => { if (!kbd) this.set(+b.dataset.j); };
      b.onclick = () => { this.set(+b.dataset.j, true); this.pick(); };
    });
    this.cv = $('canvas', el); this.cx = this.cv.getContext('2d');
    this.blobs = Array.from({ length: 30 }, (_, j) => ({ x: Math.random(), y: .1 + Math.random() * .8, r: .04 + Math.random() ** 2 * .13, c: j % 4, a: .1 + Math.random() * .26, ph: Math.random() * 6.3, sp: .2 + Math.random() * .6 }));
    this.pal = [[255, 181, 71], [63, 210, 255], [255, 79, 163], [143, 122, 255]].map(c => ({ c: [...c], t: [...c] }));
  },
  set(j, quiet) {
    j = (j + STOPS.length) % STOPS.length;
    if (j !== this.i && !quiet) SFX.detent();
    this.i = j;
    $$('.stop', this.el).forEach((b, k) => {
      b.classList.toggle('on', k === j);
      $('.count', b).textContent = STOPS[k][2]();
      if (k === j && this.open) b.focus({ preventScroll: true });
    });
    const [, , , line] = STOPS[j];
    $('.label p', this.el).textContent = line;
    if (this.open) reveal($('.label', this.el), '.25rem');
  },
  pick() {
    const id = STOPS[this.i][0];
    SFX.select();
    this.hide(true);
    if (cur?.id === id) return;
    go(id, null, { replace: true });
  },
  key(k) {
    if (k === 'up' || k === 'left') { this.set(this.i - 1); return true; }
    if (k === 'down' || k === 'right') { this.set(this.i + 1); return true; }
    if (k === 'ok') { this.pick(); return true; }
    if (k === 'back') { this.hide(); return true; }
    return true;
  },
  wheel(d) { this.set(this.i + d); },
  feature() {
    const list = inProgress().concat(L.items.filter(i => i.fanart)).concat(L.items);
    if (!list.length) { $('.showing', this.el).innerHTML = ''; return; }
    this.feat = list[Math.floor(Math.random() * Math.min(list.length, 12))];
    const it = this.feat, f = FAM[famOf(it)];
    [f.acc, hue(f.acc, 45), hue(f.acc, -55), ERA_HUE[era(it)]].forEach((c, j) => this.pal[j].t = Array.isArray(c) ? c : rgb(c));
    $('.showing', this.el).innerHTML = `Now showing<b>${esc(it.title)}${it.year ? ' (' + it.year + ')' : ''}</b>`;
  },
  draw(t) {
    if (!this.open) { this.raf = 0; return; }
    const { cv, cx } = this, W = cv.width = Math.round(innerWidth / 2), H = cv.height = Math.round(innerHeight / 2);
    cx.clearRect(0, 0, W, H); cx.globalCompositeOperation = 'lighter';
    this.pal.forEach(p => p.c = p.c.map((v, j) => v + (p.t[j] - v) * .02));
    const s = t / 1000;
    for (const b of this.blobs) {
      const x = (b.x + Math.sin(s * .05 * b.sp + b.ph) * .06) * W, y = (b.y + Math.cos(s * .04 * b.sp + b.ph) * .05) * H, r = b.r * Math.max(W, H) * (1 + Math.sin(s * .3 + b.ph) * .05);
      const [R, G, B] = this.pal[b.c].c.map(Math.round), al = b.a * (.55 + Math.sin(s * .5 * b.sp + b.ph) * .2);
      const g = cx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${R},${G},${B},${al})`); g.addColorStop(.72, `rgba(${R},${G},${B},${al * .75})`); g.addColorStop(1, `rgba(${R},${G},${B},0)`);
      cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
    }
    cx.globalCompositeOperation = 'source-over';
    this.raf = requestAnimationFrame(tt => this.draw(tt));
  },
  show() {
    if (this.open || busy || modal.open || loading() || cur?.id === 'player') return;
    this.open = true;
    this.ret = document.activeElement;
    this.el.classList.add('on');
    this.el.setAttribute('aria-hidden', 'false');
    const here = STOPS.findIndex(([id]) => id === cur?.id);
    this.set(here >= 0 ? here : (!L.items.length ? STOPS.length - 1 : 0), true);
    this.feature();
    if (!this.raf) this.raf = requestAnimationFrame(t => this.draw(t));
    SFX.open();
    if (motion()) {
      this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      $('.board', this.el).animate([{ opacity: 0, filter: 'blur(8px)', transform: 'translateY(.8rem)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }
    $('.stop.on', this.el)?.focus({ preventScroll: true });
  },
  hide(silent) {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove('on');
    this.el.setAttribute('aria-hidden', 'true');
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (!silent) SFX.back();
    const ret = this.ret;
    this.ret = null;
    if (ret?.isConnected && cur?.el.contains(ret)) ret.focus({ preventScroll: true });
    else cur?.shown?.(true);
  },
};
dir.build();

// ---------- browse rooms: one screen, a rail of posters, a row of shelves ----------
function browse(id, name, base, chips, opts = {}) {
  return room(id, {
    name, chip: 0, i: 0, list: [],
    build() {
      this.el.style.setProperty('--room', base);
      this.el.innerHTML = `<div class="bg"><div class="base"></div>${opts.world ? '<div class="world"><div class="scene"></div><div class="scr"><img alt=""></div></div>' : ''}<img alt=""><img alt=""><div class="tint"></div><div class="scrim"></div></div>
        <div class="info"></div><div class="chips"></div><div class="rail"><div class="track"></div></div><div class="vig"></div>
        ${hints([['Enter', 'Details'], ['Space', 'Play'], ['▲', 'Shelves'], ['/', 'Search'], ['Esc', 'Directory']])}`;
      this.track = $('.track', this.el); this.chipsEl = $('.chips', this.el); this.info = $('.info', this.el);
      this.track.addEventListener('focusin', e => { const c = e.target.closest('.card'); if (c) this.setI(+c.dataset.i, kbd || this.edge(c)); });
      this.track.addEventListener('mouseover', e => { const c = e.target.closest('.card'); if (c && !kbd && document.activeElement !== c) c.focus({ preventScroll: true }); });
      this.track.addEventListener('click', e => { const c = e.target.closest('.card'); if (c) this.open(+c.dataset.i); });
      this.chipsEl.addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) this.setChip(+c.dataset.c); });
      if (opts.world) addEventListener('resize', () => this.fit());
    },
    edge(c) { const r = c.getBoundingClientRect(); return r.right > innerWidth - 2 * rem() || r.left < 0; },
    enter(arg, back) {
      if (arg?.chip != null && !back) this.chip = arg.chip;
      if (!back || this.dirty) this.render(back);
      if (opts.world) this.fit();
    },
    shown() { if (!this.el.contains(document.activeElement)) this.focusCard() || $('.chip.sel', this.el)?.focus(); },
    fit() { const w = $('.world', this.el); if (w) w.style.transform = `scale(${Math.max(innerWidth / 1600, innerHeight / 900)})`; },
    render(keep) {
      const prevId = keep ? this.list[this.i]?.id : null;
      this.dirty = false;
      const C = chips();
      this.chip = clamp(this.chip, 0, C.length - 1);
      this.chipsEl.innerHTML = C.map((c, j) => `<button class="chip${j === this.chip ? ' sel' : ''}" data-c="${j}"${c.acc ? ` style="--c:${c.acc}"` : ''}>${c.acc ? '<span class="dot"></span>' : ''}${c.icon || ''}${esc(c.label)}</button>`).join('') + '<span class="count"></span>';
      const c = C[this.chip];
      this.list = c.list();
      if (c.acc) this.el.style.setProperty('--room', `color-mix(in srgb, ${c.acc} 16%, #060608)`);
      if (opts.world) $('.world .scene', this.el).innerHTML = sceneSVG(c.era), this.screen(c.era);
      $('.count', this.chipsEl).textContent = `${this.list.length} title${this.list.length === 1 ? '' : 's'}`;
      this.track.innerHTML = this.list.length ? this.list.map(cardHTML).join('') : '';
      $('.rail', this.el).querySelector('.none')?.remove();
      if (!this.list.length) $('.rail', this.el).insertAdjacentHTML('beforeend', `<p class="none">${esc(c.empty || 'Nothing on this shelf yet.')}</p>`);
      this.cards = $$('.card', this.track);
      const j = prevId ? this.list.findIndex(x => x.id === prevId) : -1;
      this.i = -1;
      this.setI(j >= 0 ? j : 0, true);
    },
    screen(e) { const s = ERA[e].screen, scr = $('.world .scr', this.el); Object.assign(scr.style, { left: s[0] + 'px', top: s[1] + 'px', width: s[2] + 'px', height: s[3] + 'px', borderRadius: s[4] + 'px' }); },
    setI(i, recentre) {
      const it = this.list[i];
      if (!it) { this.info.innerHTML = `<div class="kicker"><i></i>${esc(name)}</div><p class="empty">${esc(chips()[this.chip]?.empty || 'Nothing on this shelf yet.')}</p>`; backdrop($('.bg', this.el), null); return; }
      if (recentre) this.track.style.transform = `translateX(${-(this.cards[i].offsetLeft - this.cards[0].offsetLeft)}px)`;
      if (i === this.i) return;
      this.cards[this.i]?.classList.remove('on'); this.cards[i].classList.add('on');
      this.i = i;
      const f = FAM[famOf(it)];
      this.el.style.setProperty('--tint', f.acc);
      this.info.innerHTML = `<div class="kicker"><i></i>${esc(f.name)}${it.kind === 'show' ? ' · Series' : ''}</div>${badge(it)}${titleHTML(it, f)}<div class="meta">${metaLine(it)}</div><p class="plot">${esc(it.plot)}</p>`;
      reveal(this.info);
      clearTimeout(this.bgT);
      this.bgT = setTimeout(() => {
        backdrop($('.bg', this.el), it);
        if (opts.world) { const img = $('.world .scr img', this.el), src = art(it.fanart || it.poster); img.classList.remove('on'); if (src) { img.onload = () => img.classList.add('on'); img.src = src; } }
      }, 140);
    },
    focusCard() { const c = this.cards?.[this.i]; if (c) { c.focus({ preventScroll: true }); this.setI(this.i, true); } return !!c; },
    move(d) { if (!this.cards.length) return; const j = clamp(this.i + d, 0, this.cards.length - 1); if (j === this.i) return; this.cards[j].focus({ preventScroll: true }); this.setI(j, true); SFX.tick(); },
    setChip(j, focusChip) {
      const C = chips(); if (j < 0 || j >= C.length) return;
      this.chip = j; SFX.detent(); this.render();
      if (focusChip) $(`.chip[data-c="${j}"]`, this.chipsEl).focus({ preventScroll: true });
      if (motion()) this.track.animate([{ opacity: 0, translate: '3rem 0' }, { opacity: 1, translate: '0 0' }], { duration: 500, easing: 'cubic-bezier(.16,1,.3,1)' });
    },
    open(i) { const it = this.list[i]; if (!it) return; SFX.select(); go('detail', it); },
    key(k) {
      const a = document.activeElement, onCard = a?.classList.contains('card'), onChip = a?.classList.contains('chip');
      if (onCard) {
        if (k === 'left' || k === 'right') return this.move(k === 'left' ? -1 : 1), true;
        if (k === 'pgup' || k === 'pgdn') return this.move(k === 'pgup' ? -10 : 10), true;
        if (k === 'home' || k === 'end') return this.move(k === 'home' ? -1e9 : 1e9), true;
        if (k === 'up') return $('.chip.sel', this.el)?.focus(), SFX.tick(), true;
        if (k === 'down') return true;
        if (k === 'ok') return this.open(this.i), true;
        if (k === 'alt') return playItem(this.list[this.i]), true;
      }
      if (onChip) {
        if (k === 'left' || k === 'right') return this.setChip(this.chip + (k === 'left' ? -1 : 1), true), true;
        if (k === 'pgup' || k === 'pgdn') return this.setChip(this.chip + (k === 'pgup' ? -1 : 1), true), true;
        if (k === 'down') return this.focusCard(), SFX.tick(), true;
        if (k === 'up') return true;
      }
      if (!onCard && !onChip && ['left', 'right', 'up', 'down', 'ok'].includes(k)) return this.focusCard() || $('.chip.sel', this.el)?.focus(), true;
      if (k === 'pgup' || k === 'pgdn') return this.setChip(this.chip + (k === 'pgup' ? -1 : 1)), true;
      return false;
    },
    wheel(d, e) { if (e.target.closest('.rail, .info')) this.move(d); },
    letter(ch) { const j = this.list.findIndex(x => sortTitle(x.title).startsWith(ch)); if (j >= 0) { this.cards[j].focus({ preventScroll: true }); this.setI(j, true); SFX.tick(); } },
  });
}
const added = (a, b) => b.added - a.added;
const onWatchlist = i => L.trakt.watchlist.includes(i.id);
// only once Trakt is connected
const watchlistChip = list => L.trakt.user ? [{ label: 'Watchlist', list: () => list().filter(onWatchlist).sort(byTitle), empty: 'Nothing on your Trakt watchlist is in your library yet.' }] : [];
browse('movies', 'Movies', '#1a0d08', () => [
  { label: 'Recently added', list: () => films().sort(added) },
  { label: 'Unwatched', list: () => films().filter(i => i.state !== 'watched').sort(added), empty: 'You have seen everything here. Impressive.' },
  ...watchlistChip(films),
  { label: 'A to Z', list: () => films().sort(byTitle) },
  { label: 'By year', list: () => films().sort((a, b) => (a.year || 9999) - (b.year || 9999)) },
  { label: 'Top rated', list: () => films().filter(i => i.rating).sort((a, b) => b.rating - a.rating), empty: 'Ratings arrive when details are fetched in the Booth.' },
].map(c => ({ empty: 'No films yet. Add your folders in the Booth.', ...c })));
browse('tv', 'TV', '#07101c', () => [
  { label: 'Recently added', list: () => shows().sort(added) },
  { label: 'A to Z', list: () => shows().sort(byTitle) },
  { label: 'Still to watch', list: () => shows().filter(i => i.state !== 'watched').sort(byTitle) },
  ...watchlistChip(shows),
  { label: 'Finished', list: () => shows().filter(i => i.state === 'watched').sort(byTitle), empty: 'No finished series yet.' },
].map(c => ({ empty: 'No series yet. Folders with S01E01-style files show up here.', ...c })));
browse('continue', 'Continue', '#120f14', () => [
  { label: 'Keep watching', list: inProgress, empty: 'Nothing in progress. Start something from Movies or TV.' },
  { label: 'Up next', list: () => shows().filter(i => i.state === 'started' && nextUp(i)).sort((a, b) => b.lastPlayed - a.lastPlayed), empty: 'No series in progress.' },
  { label: 'Recently watched', list: () => L.items.filter(i => i.state === 'watched').sort((a, b) => b.lastPlayed - a.lastPlayed), empty: 'Nothing marked watched yet.' },
]);
browse('moods', 'Moods', '#120a0c', () => MOODS.map(m => ({ label: m.name, acc: m.acc, empty: `Nothing in ${m.name.toLowerCase()} yet. Genres arrive with NFO files or the Booth's details.`, list: () => L.items.filter(i => FAM[famOf(i)].mood === m.k).sort((a, b) => (b.rating || 0) - (a.rating || 0) || byTitle(a, b)) })));
browse('eras', 'Eras and years', '#08070a', () => Object.keys(ERA).filter(e => e !== 'ld' || L.settings.laserdisc).map(e => ({
  label: ERA[e].years, icon: BADGE[e], era: e, empty: `No ${ERA[e].name} era titles in your library.`,
  list: () => L.items.filter(i => era(i) === e).sort((a, b) => (a.year || 0) - (b.year || 0) || byTitle(a, b)),
})), { world: true });

// ---------- detail ----------
room('detail', {
  name: 'Details', season: 0,
  build() { this.el.innerHTML = `<div class="bg"><div class="base"></div><img alt=""><img alt=""><div class="tint"></div><div class="scrim"></div></div><div class="body"></div><div class="vig"></div>${hints([['Enter', 'Choose'], ['Space', 'Play'], ['Esc', 'Back']])}`; },
  async enter(arg, back) {
    const it = byId(arg?.id) || arg || L.items[0];
    if (!it) return;
    if (it.kind === 'show' && !(it.episodes || []).length && it.episodeCount > 0 && !it._epsFull) {
      try {
        const pack = await api.showEpisodes(it.id);
        it.episodes = pack.episodes || [];
        it.absent = pack.absent || [];
        it._epsFull = true;
      } catch (e) { toast(String(e)); }
    }
    if (!back || this.dirty || this.it !== it) { if (this.it !== it) { this.season = null; this.peek = false; this.seen = new Set(); } this.it = it; this.render(); }
  },
  shown() { if (!this.el.contains(document.activeElement)) $('.btn.play', this.el)?.focus({ preventScroll: true }); },
  render() {
    this.dirty = false;
    const it = this.it, f = FAM[famOf(it)], show = it.kind === 'show', n = show ? nextUp(it) : null;
    this.el.style.setProperty('--tint', f.acc);
    this.el.classList.toggle('isshow', show);
    backdrop($('.bg', this.el), it);
    const people = [['Director', it.director], ['With', (it.cast || []).slice(0, 5).join(', ')], ['Studio', it.studio]].filter(p => p[1]);
    if (show && this.season == null) this.season = n ? n.season : it.episodes[0]?.season || 1;
    const epCount = it.episodeCount || it.episodes.length;
    const seasons = show ? [...new Set([...it.episodes, ...(it.absent || [])].map(e => e.season))].sort((a, b) => a - b) : [];
    $('.body', this.el).innerHTML = `<div class="col"><div class="kicker"><i></i>${show ? 'Series' : 'Film'} · ${esc(f.name)}</div>${badge(it)}
      ${titleHTML(it, f)}${it.tagline ? `<p class="tag">${esc(it.tagline)}</p>` : ''}
      <div class="meta">${[it.year, !show && runtime(it.runtime), it.rating && '★ ' + it.rating.toFixed(1), it.mpaa, it.resolution, show && `${epCount} episodes`, onWatchlist(it) && 'On your watchlist'].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}${[['IMDb', it.imdbRating], ['RT', it.rtRating], ['MC', it.mcRating]].filter(x => x[1]).map(([k, v]) => `<span class="score"><small>${k}</small>${esc(v)}</span>`).join('')}</div>
      ${it.plot ? `<p class="plot">${esc(it.plot)}</p>` : ''}
      ${people.length ? `<dl class="people">${people.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
      <div class="acts"><button class="btn play" data-a="play">${ICON.play}${show && n ? 'Play ' + epCode(n) : it.resume > 30 ? `Resume <small>${clock(it.resume)}</small>` : 'Play'}</button>
        ${show ? '' : `<button class="btn" data-a="watch">${it.state === 'watched' ? 'Mark unwatched' : 'Mark watched'}</button>`}
        <button class="btn" data-a="folder">Show in folder</button><button class="btn" data-a="fix">Fix match</button><button class="btn" data-a="cover">Find cover</button></div>${L.trakt.user ? rateHTML(L.trakt.ratings[it.id] || 0) : ''}</div>
      ${show ? this.seasonHTML(it, seasons, n)
        : `<div class="poster">${posterHTML(it, false)}</div>`}${it.clearart ? `<img class="clear${show ? ' show' : ''}" src="${esc(art(it.clearart))}" alt="" decoding="async" onerror="this.remove()">` : ''}`;
    const body = $('.body', this.el);
    reveal($('.col', body), '1rem');
    if (motion()) $('.clear', body)?.animate([{ opacity: 0, transform: 'translateY(.8rem)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: 220, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    body.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'play') playItem(it);
      else if (b.dataset.a === 'watch') this.mark(it, null, it.state === 'watched' ? 'unwatched' : 'watched');
      else if (b.dataset.a === 'folder') api.reveal(it.path || it.folder).catch(e => toast(String(e)));
      else if (b.dataset.a === 'fix') { if (L.settings.tmdbKey) go('match', it); else { SFX.error(); toast('Add a TMDB key in the Booth to fix matches.'); } }
      else if (b.dataset.a === 'cover') { if (L.settings.tmdbKey) go('cover', it); else { SFX.error(); toast('Add a TMDB key in the Booth to find covers.'); } }
      else if (b.dataset.r) this.rate(it, +b.dataset.r);
      else if (b.dataset.a === 'peek') { this.peek = !this.peek; SFX.detent(); this.render(); $('[data-a="peek"]', this.el)?.focus({ preventScroll: true }); }
      else if (b.dataset.s) { this.season = +b.dataset.s; SFX.detent(); this.render(); $(`.chip[data-s="${b.dataset.s}"]`, this.el).focus({ preventScroll: true }); }
      else if (b.dataset.e) { this.seen.add(b.dataset.e); playItem(it, it.episodes.find(x => x.id === b.dataset.e)); }
    };
  },
  // one season: episodes on disk (stills and synopses blurred until watched, unless shown), then the empty seats
  seasonHTML(it, seasons, n) {
    const rows = [...it.episodes.filter(e => e.season === this.season).map(e => ({ e })), ...(it.absent || []).filter(a => a.season === this.season).map(a => ({ a }))]
      .sort((x, y) => (x.e || x.a).episode - (y.e || y.a).episode);
    const stills = it.episodes.some(e => e.still), anySpoil = rows.some(r => r.a ? true : spoils(r.e) && !this.seen.has(r.e.id));
    const day = d => d ? new Date(d + 'T00:00').toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const html = rows.map(({ e, a }) => {
      const x = e || a, hide = !this.peek && (a ? L.settings.spoilerBlur : spoils(e) && !this.seen.has(e.id));
      const title = esc(hide || !x.title ? 'Episode ' + x.episode : x.title);
      const still = stills ? `<span class="st">${e?.still ? `<img src="${esc(art(e.still))}" loading="lazy" decoding="async" alt="">` : '<i></i>'}</span>` : '';
      if (a) return `<div class="ep absent ${a.upcoming ? 'upcoming' : 'missing'}">${still}<span class="tx"><b><code>${epCode(a)}</code>${title}</b><small>${a.upcoming ? (a.aired ? 'Coming ' + day(a.aired) : 'Coming, date not announced') : 'Not in your library'}</small></span><em></em></div>`;
      const line = hide ? (e.aired ? 'Aired ' + day(e.aired) : '') : e.plot;
      return `<button class="ep ${e.state}${hide ? ' spoil' : ''}${n && e.id === n.id ? ' next' : ''}" data-e="${e.id}">${still}<span class="tx"><b><code>${epCode(e)}</code>${title}</b>${line ? `<small>${esc(line)}</small>` : ''}</span><em>${e.state === 'watched' ? '✓' : e.state === 'started' ? '◐' : ''}</em></button>`;
    }).join('');
    const peek = L.settings.spoilerBlur && (anySpoil || this.peek) ? `<button class="chip peek" data-a="peek" aria-pressed="${!!this.peek}">${this.peek ? 'Hide unwatched' : 'Show unwatched'}</button>` : '';
    return `<div class="eps"><div class="seasons">${seasons.map(s => `<button class="chip${s === this.season ? ' sel' : ''}" data-s="${s}">${s === 0 ? 'Specials' : 'Season ' + s}</button>`).join('')}${peek}</div><div class="list${stills ? ' stills' : ''}">${html}</div></div>`;
  },
  async mark(it, ep, value) {
    try { await api.watch(it.id, ep?.id, value); } catch (e) { return toast(String(e)); }
    if (ep) { ep.state = value; const all = it.episodes.every(x => x.state === 'watched'); it.state = all ? 'watched' : it.episodes.some(x => x.state !== 'unwatched') ? 'started' : 'unwatched'; }
    else it.state = value;
    SFX.done(); dirtyAll();
    if (cur !== this) return;
    const f = document.activeElement?.dataset; this.render();
    const again = f?.e ? $(`[data-e="${f.e}"]`, this.el) : f?.a ? $(`[data-a="${f.a}"]`, this.el) : null;
    again?.focus({ preventScroll: true });
  },
  async rate(it, r) {
    const v = L.trakt.ratings[it.id] === r ? 0 : r; // choosing your current rating again clears it
    try { await api.traktRate(it.id, v); } catch (e) { return toast(String(e)); }
    if (v) L.trakt.ratings[it.id] = v; else delete L.trakt.ratings[it.id];
    SFX.detent();
    if (cur !== this || this.it !== it) return;
    this.render(); $(`[data-r="${r}"]`, this.el)?.focus({ preventScroll: true });
  },
  key(k) {
    const a = document.activeElement;
    if (k === 'alt') { const e = a?.dataset?.e; if (e) { const ep = this.it.episodes.find(x => x.id === e); this.mark(this.it, ep, ep.state === 'watched' ? 'unwatched' : 'watched'); } else playItem(this.it); return true; }
    return false;
  },
});

// ---------- fix match: search TMDB by hand when the automatic match picked the wrong title ----------
room('match', {
  name: 'Fix match', seq: 0,
  build() {
    this.el.innerHTML = `<div class="bg"><div class="base"></div><img alt=""><img alt=""><div class="tint"></div><div class="scrim"></div></div>
      <div class="col"><div class="kicker"><i></i>Fix match</div><h1>Wrong title?</h1><p class="now"></p>
        <div class="field"><label for="mq">Search TMDB</label><input id="mq" type="search" spellcheck="false" autocomplete="off" placeholder="Title, and the year if you know it"></div>
        <div class="status" aria-live="polite"></div><div class="list" role="list"></div></div>
      <div class="pick"><div class="poster"></div><p></p></div><div class="vig"></div>${hints([['Enter', 'Search · Pick'], ['↓', 'Results'], ['Esc', 'Back']])}`;
    const q = $('#mq', this.el), list = $('.list', this.el);
    // Enter searches and Esc leaves, before the app's own input handling sees the key
    q.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setKbd(true); this.search(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); q.blur(); back(); }
    });
    list.onclick = e => { const b = e.target.closest('.hit'); if (b) this.apply(b.dataset.id); };
    list.addEventListener('focusin', e => { const b = e.target.closest('.hit'); if (b) this.preview(this.hits[+b.dataset.n]); });
    list.addEventListener('mouseover', e => { const b = e.target.closest('.hit'); if (b && !kbd && this.shownHit !== b) { this.shownHit = b; this.preview(this.hits[+b.dataset.n]); } });
  },
  enter(arg, back) {
    if (back) return;
    const it = byId(arg?.id) || arg; if (!it) return;
    this.it = it; this.hits = []; this.busy = false;
    this.el.style.setProperty('--tint', FAM[famOf(it)].acc);
    backdrop($('.bg', this.el), it);
    $('.now', this.el).innerHTML = `Matched now to <b>${esc(it.title)}${it.year ? ' (' + it.year + ')' : ''}</b>${it.tmdbId ? ` <code>TMDB ${esc(it.tmdbId)}</code>` : ' · no TMDB match'}`;
    $('#mq', this.el).value = it.title + (it.year ? ' ' + it.year : '');
    $('.list', this.el).innerHTML = '';
    this.preview(null);
    this.search(false);
  },
  shown() { if (!this.el.contains(document.activeElement)) $('#mq', this.el).focus({ preventScroll: true }); },
  async search(focusFirst) {
    const q = $('#mq', this.el).value.trim(), st = $('.status', this.el), list = $('.list', this.el), n = ++this.seq;
    if (!q) { this.hits = []; list.innerHTML = ''; st.textContent = 'Type a title to search.'; return; }
    st.textContent = 'Searching TMDB…';
    let hits;
    try { hits = await api.tmdbSearch(q, this.it.kind); }
    catch (e) { if (n === this.seq) { st.textContent = String(e); list.innerHTML = ''; this.hits = []; SFX.error(); } return; }
    if (n !== this.seq || cur !== this) return; // a newer search, or the user left
    this.hits = hits;
    const kind = this.it.kind === 'show' ? 'Series' : 'Film';
    st.textContent = hits.length ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : `Nothing on TMDB for “${q}”. Try the original title, or drop the year.`;
    list.innerHTML = hits.map((h, i) => `<button class="hit${h.id === this.it.tmdbId ? ' current' : ''}" role="listitem" data-id="${esc(h.id)}" data-n="${i}">
      <span class="th">${h.poster ? `<img src="${esc(h.poster)}" loading="lazy" decoding="async" alt="">` : '<i></i>'}</span>
      <span class="tx"><b>${esc(h.title)}</b><small>${[h.year || 'Year unknown', kind, h.original && h.original !== h.title && h.original].filter(Boolean).map(x => esc(String(x))).join(' · ')}</small>${h.overview ? `<em>${esc(h.overview)}</em>` : ''}</span>
      ${h.id === this.it.tmdbId ? '<span class="cur">Current</span>' : ''}</button>`).join('');
    if (motion()) $$('.hit', list).forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(.5rem)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 35, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    if (focusFirst && hits.length) { $('.hit', list).focus({ preventScroll: true }); SFX.tick(); }
  },
  // the poster on the right follows the result under focus, so you can see which release it is
  preview(h) {
    const box = $('.pick', this.el), it = this.it;
    $('.poster', box).innerHTML = h ? (h.poster ? `<img src="${esc(h.poster.replace('/w185/', '/w500/'))}" decoding="async" alt="">` : posterHTML({ ...h, genres: it.genres }, false)) : posterHTML(it, false);
    $('p', box).textContent = !h || h.id === it.tmdbId ? 'The current match' : 'Enter to use this match';
    if (motion()) $('.poster', box).animate([{ opacity: .3, filter: 'blur(.6rem)' }, { opacity: 1, filter: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  },
  async apply(tmdbId) {
    if (this.busy) return;
    const it = this.it, h = this.hits.find(x => x.id === tmdbId), st = $('.status', this.el);
    if (!h) return;
    if (tmdbId === it.tmdbId) { toast('That is already the match.'); return; }
    this.busy = true; st.textContent = `Fetching ${h.title}…`; SFX.select();
    try { L = await api.tmdbFix(it.id, tmdbId); }
    catch (e) { this.busy = false; st.textContent = ''; SFX.error(); return toast(`${e} The old match is kept.`); }
    this.busy = false;
    dirtyAll(); SFX.done();
    toast(`Matched to ${h.title}${h.year ? ' (' + h.year + ')' : ''}.`);
    if (cur === this) back();
  },
  key(k) {
    const a = document.activeElement;
    if (k === 'ok' && a?.id === 'mq') { this.search(true); return true; }
    if (k === 'up' && a?.classList.contains('hit') && !a.previousElementSibling) { $('#mq', this.el).focus({ preventScroll: true }); SFX.tick(); return true; }
    return false;
  },
  letter(c) { const q = $('#mq', this.el); q.focus({ preventScroll: true }); q.value += c; },
});

// ---------- find cover: pick a better poster from TMDB; it wins over folder and NFO art ----------
room('cover', {
  name: 'Find cover', seq: 0,
  build() {
    this.el.classList.add('match');
    this.el.innerHTML = `<div class="bg"><div class="base"></div><img alt=""><img alt=""><div class="tint"></div><div class="scrim"></div></div>
      <div class="col"><div class="kicker"><i></i>Find cover</div><h1>A better cover?</h1><p class="now"></p>
        <div class="field"><label for="cq">Search TMDB</label><input id="cq" type="search" spellcheck="false" autocomplete="off" placeholder="Title, and the year if you know it"></div>
        <div class="status" aria-live="polite"></div><div class="list grid" role="list"></div></div>
      <div class="pick"><div class="poster"></div><p></p></div><div class="vig"></div>${hints([['Enter', 'Search · Use'], ['Arrows', 'Covers'], ['Esc', 'Back']])}`;
    const q = $('#cq', this.el), list = $('.list', this.el);
    q.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setKbd(true); this.search(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); q.blur(); back(); }
      else if (e.key === 'ArrowDown' && this.hits.length) { e.preventDefault(); e.stopPropagation(); setKbd(true); this.first(); }
    });
    list.onclick = e => { const b = e.target.closest('.cv'); if (b) this.apply(+b.dataset.n); };
    list.addEventListener('focusin', e => { const b = e.target.closest('.cv'); if (b) this.preview(this.hits[+b.dataset.n]); });
    list.addEventListener('mouseover', e => { const b = e.target.closest('.cv'); if (b && !kbd && this.hovered !== b) { this.hovered = b; this.preview(this.hits[+b.dataset.n]); } });
  },
  enter(arg, back) {
    if (back) return;
    const it = byId(arg?.id) || arg; if (!it) return;
    this.it = it; this.hits = []; this.busy = false;
    this.el.style.setProperty('--tint', FAM[famOf(it)].acc);
    backdrop($('.bg', this.el), it);
    $('.now', this.el).innerHTML = `For <b>${esc(it.title)}${it.year ? ' (' + it.year + ')' : ''}</b>. The one you pick is saved on this PC and kept over folder and NFO art.`;
    $('#cq', this.el).value = it.title + (it.year ? ' ' + it.year : '');
    $('.list', this.el).innerHTML = '';
    this.preview(null);
    this.search(false);
  },
  shown() { if (!this.el.contains(document.activeElement)) $('#cq', this.el).focus({ preventScroll: true }); },
  async search(focusFirst) {
    const q = $('#cq', this.el).value.trim(), st = $('.status', this.el), list = $('.list', this.el), n = ++this.seq;
    st.textContent = 'Looking for covers…';
    let hits;
    try { hits = await api.coverSearch(this.it.id, q); }
    catch (e) { if (n === this.seq) { st.textContent = String(e); list.innerHTML = ''; this.hits = []; SFX.error(); } return; }
    if (n !== this.seq || cur !== this) return;
    this.hits = hits;
    st.textContent = hits.length ? `${hits.length} cover${hits.length === 1 ? '' : 's'}` : `No covers on TMDB for “${q}”. Try the original title, or drop the year.`;
    list.innerHTML = hits.map((h, i) => `<button class="cv" role="listitem" data-n="${i}" aria-label="${esc(h.title)}${h.year ? ' ' + h.year : ''}, ${esc(h.note)}">${h.thumb ? `<img src="${esc(h.thumb)}" loading="lazy" decoding="async" alt="">` : posterHTML({ title: h.title, year: h.year, genres: this.it.genres }, false)}</button>`).join('');
    if (motion()) $$('.cv', list).forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(.6rem)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 25, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    if (focusFirst && hits.length) { $('.cv', list).focus({ preventScroll: true }); SFX.tick(); }
  },
  // the big poster on the right is the one under focus; the current cover until then
  preview(h) {
    const box = $('.pick', this.el), it = this.it;
    $('.poster', box).innerHTML = h ? (h.thumb ? `<img src="${esc(h.thumb.replace('/w342/', '/w500/'))}" decoding="async" alt="">` : posterHTML({ title: h.title, year: h.year, genres: it.genres }, false)) : posterHTML(it, false);
    $('p', box).textContent = h ? `${h.title}${h.year ? ' (' + h.year + ')' : ''} · ${h.note} · Enter to use` : 'The current cover';
    if (motion()) $('.poster', box).animate([{ opacity: .3, filter: 'blur(.6rem)' }, { opacity: 1, filter: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  },
  async apply(n) {
    const h = this.hits[n], st = $('.status', this.el);
    if (!h || this.busy) return;
    this.busy = true; st.textContent = 'Saving the cover…'; SFX.select();
    try { L = await api.coverApply(this.it.id, h.path); }
    catch (e) { this.busy = false; st.textContent = ''; SFX.error(); return toast(`${e}`); }
    this.busy = false; dirtyAll(); SFX.done();
    toast(inApp ? 'New cover saved.' : 'In the desktop app this cover is saved and kept.');
    if (cur === this) back();
  },
  // down from the field lands on the first cover, not whichever sits under the field's middle
  first() { $('.cv', this.el)?.focus({ preventScroll: true }); SFX.tick(); },
  key(k) {
    if (k === 'ok' && document.activeElement?.id === 'cq') { this.search(true); return true; }
    if (k === 'down' && document.activeElement?.id === 'cq' && this.hits.length) { this.first(); return true; }
    return false;
  },
  letter(c) { const q = $('#cq', this.el); q.focus({ preventScroll: true }); q.value += c; },
});

// ---------- search: the library by title, name or plain words ----------
function openSearch() {
  if (loading() || busy || modal.open || cur?.id === 'player') return;
  if (cur?.id === 'search') return $('#sq', cur.el).focus({ preventScroll: true });
  if (dir.open) dir.hide(true);
  SFX.select();
  go('search');
}
room('search', {
  name: 'Search', seq: 0, hits: [],
  build() {
    this.el.classList.add('match');
    this.el.innerHTML = `<div class="bg"><div class="base"></div><img alt=""><img alt=""><div class="tint"></div><div class="scrim"></div></div>
      <div class="col"><div class="kicker"><i></i>Search</div><h1>What are we watching?</h1><p class="now"></p>
        <div class="field"><label for="sq">Your library</label><input id="sq" type="search" spellcheck="false" autocomplete="off"></div>
        <div class="status" aria-live="polite"></div><div class="list" role="list"></div></div>
      <div class="pick"><div class="poster"></div><p></p></div><div class="vig"></div>${hints([['Enter', 'Search · Open'], ['↓', 'Results'], ['Esc', 'Back']])}`;
    const q = $('#sq', this.el), list = $('.list', this.el);
    q.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setKbd(true); this.search(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); q.blur(); back(); }
    });
    list.onclick = e => { const b = e.target.closest('.hit'); if (b) this.open(b.dataset.id); };
    list.addEventListener('focusin', e => { const b = e.target.closest('.hit'); if (b) this.preview(byId(b.dataset.id)); });
    list.addEventListener('mouseover', e => { const b = e.target.closest('.hit'); if (b && !kbd && this.shownHit !== b) { this.shownHit = b; this.preview(byId(b.dataset.id)); } });
  },
  enter(arg, back) {
    if (back && !this.dirty) return;
    this.dirty = false;
    const ai = !!L.settings.aiKey;
    $('.now', this.el).innerHTML = ai ? 'Describe it in plain words: a plot, a mood, a decade, who is in it, what you haven’t finished.'
      : 'Type a title, a year or a name. <b>Add an AI key in the Booth</b> to describe it in plain words instead.';
    $('#sq', this.el).placeholder = ai ? 'The rainy one with the two sisters…' : 'Title, year, director or actor';
    if (back) return this.render(); // came back from a title: keep the search, refresh what changed
    $('#sq', this.el).value = ''; this.hits = []; this.render(); $('.status', this.el).textContent = '';
  },
  shown(back) {
    if (!back || !this.el.contains(document.activeElement)) $('#sq', this.el).focus({ preventScroll: true });
    if (!back && lastPad) osk.show($('#sq', this.el)); // came here on a controller: the keyboard is the way to type
  },
  async search(focusFirst) {
    const q = $('#sq', this.el).value.trim(), st = $('.status', this.el), n = ++this.seq;
    if (!q) { this.hits = []; this.render(); st.textContent = 'Type something to search for.'; return; }
    st.textContent = L.settings.aiKey ? 'Asking about your library…' : 'Searching…';
    let r;
    try { r = await api.askLibrary(q); }
    catch (e) { if (n === this.seq) { st.textContent = String(e); SFX.error(); } return; }
    if (n !== this.seq || cur !== this) return; // a newer search, or the user left
    this.hits = r.ids.map(byId).filter(Boolean);
    this.render(true);
    st.textContent = r.note || (this.hits.length ? `${this.hits.length} in your library${r.ai ? ', best match first' : ''}` : `Nothing in your library for “${q}”.${r.ai ? '' : ' Try a title, a year or a name.'}`);
    if (r.note) SFX.error();
    if (focusFirst && this.hits.length) { $('.hit', this.el).focus({ preventScroll: true }); SFX.tick(); }
  },
  render(animate) {
    const list = $('.list', this.el);
    list.innerHTML = this.hits.map(it => `<button class="hit" role="listitem" data-id="${esc(it.id)}">
      <span class="th">${it.poster ? `<img src="${esc(art(it.poster))}" loading="lazy" decoding="async" alt="">` : '<i></i>'}</span>
      <span class="tx"><b>${esc(it.title)}</b><small>${[it.year || 'Year unknown', it.kind === 'show' ? 'Series' : 'Film', it.state === 'watched' ? 'Watched' : inProgress().includes(it) && 'In progress'].filter(Boolean).map(x => esc(String(x))).join(' · ')}</small>${it.plot ? `<em>${esc(it.plot)}</em>` : ''}</span></button>`).join('');
    if (animate && motion()) $$('.hit', list).forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(.5rem)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 35, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    this.preview(this.hits[0]);
  },
  // the poster on the right and the room's light follow the result under focus
  preview(it) {
    const box = $('.pick', this.el);
    box.style.visibility = it ? '' : 'hidden';
    if (!it) return;
    this.el.style.setProperty('--tint', FAM[famOf(it)].acc);
    backdrop($('.bg', this.el), it);
    $('.poster', box).innerHTML = posterHTML(it, false);
    $('p', box).textContent = 'Enter to open';
    if (motion()) $('.poster', box).animate([{ opacity: .3, filter: 'blur(.6rem)' }, { opacity: 1, filter: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  },
  open(id) { const it = byId(id); if (!it) return; SFX.select(); go('detail', it); },
  key(k) {
    const a = document.activeElement;
    if (k === 'ok' && a?.id === 'sq') { this.search(true); return true; }
    if (k === 'up' && a?.classList.contains('hit') && !a.previousElementSibling) { $('#sq', this.el).focus({ preventScroll: true }); SFX.tick(); return true; }
    return false;
  },
  letter(c) { const q = $('#sq', this.el); q.focus({ preventScroll: true }); q.value += c; },
});

function rateHTML(r) {
  return `<div class="rate"><span>Your rating</span><div class="stars" role="group" aria-label="Your rating on Trakt">${Array.from({ length: 10 }, (_, k) => `<button class="${k < r ? 'on' : ''}" data-r="${k + 1}" aria-label="${k + 1} out of 10" aria-pressed="${k + 1 === r}"></button>`).join('')}</div><b>${r ? r + ' / 10' : 'Not rated'}</b></div>`;
}

// ---------- surprise ----------
room('surprise', {
  name: 'Surprise me', chip: 0,
  CH: [['Anything', () => true], ['Films', i => i.kind === 'movie'], ['Series', i => i.kind === 'show'], ['Under two hours', i => i.kind === 'movie' && i.runtime && i.runtime <= 120]],
  build() {
    this.el.style.setProperty('--room', '#0c0a10');
    this.el.innerHTML = `<div class="bg"><div class="base"></div><img alt=""><img alt=""><div class="tint"></div><div class="scrim"></div></div>
      <div class="slot"><div class="reel"></div></div><div class="col"></div><div class="vig"></div>${hints([['Space', 'Spin again'], ['Enter', 'Choose'], ['Esc', 'Directory']])}`;
  },
  enter(arg, back) { if (!back) this.spin(); },
  shown() { if (!this.el.contains(document.activeElement)) $('[data-a="play"]', this.el)?.focus({ preventScroll: true }); },
  async spin() {
    const f = this.CH[this.chip][1], list = pool().filter(f), all = list.length ? list : L.items.filter(f);
    const col = $('.col', this.el), reel = $('.reel', this.el);
    if (!all.length) { reel.innerHTML = ''; col.innerHTML = `<div class="kicker"><i></i>Surprise me</div><h1 class="t-wide">Nothing to pick</h1><p class="plot" style="margin-top:1.4rem;color:var(--dim)">Add folders in the Booth, then come back.</p>${this.chipsHTML()}`; return; }
    const pick = all[Math.floor(Math.random() * all.length)], strip = shuffle(L.items).slice(0, 15).concat(pick);
    this.pick = pick;
    reel.innerHTML = strip.map(it => `<div>${posterHTML(it, false)}</div>`).join('');
    const hpx = 34.5 * rem();
    col.style.opacity = .25;
    if (motion()) { SFX.spin(); await reel.animate([{ transform: 'translateY(0)', filter: 'blur(6px)' }, { filter: 'blur(3px)', offset: .7 }, { transform: `translateY(${-hpx * (strip.length - 1)}px)`, filter: 'blur(0)' }], { duration: 2400, easing: 'cubic-bezier(.15,.55,.1,1)', fill: 'forwards' }).finished.catch(() => {}); }
    else reel.style.transform = `translateY(${-hpx * (strip.length - 1)}px)`;
    if (this.pick !== pick) return;
    SFX.select();
    const fm = FAM[famOf(pick)];
    this.el.style.setProperty('--tint', fm.acc);
    backdrop($('.bg', this.el), pick);
    col.style.opacity = 1;
    col.innerHTML = `<div class="kicker"><i></i>The projector picked</div>${badge(pick)}<h1 class="t-${fm.type}${long(pick.title)}">${esc(pick.title)}</h1><div class="info" style="position:static;width:auto"><div class="meta">${metaLine(pick)}</div><p class="plot">${esc(pick.plot)}</p></div>
      <div class="acts"><button class="btn play" data-a="play">${ICON.play}Play</button><button class="btn" data-a="details">Details</button><button class="btn" data-a="spin">Spin again</button></div>${this.chipsHTML()}`;
    reveal(col, '1rem');
    col.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'play') playItem(this.pick);
      else if (b.dataset.a === 'details') go('detail', this.pick);
      else if (b.dataset.a === 'spin') this.spin().then(() => $('[data-a="spin"]', this.el)?.focus({ preventScroll: true }));
      else if (b.dataset.c) { this.chip = +b.dataset.c; this.spin().then(() => $(`[data-c="${this.chip}"]`, this.el)?.focus({ preventScroll: true })); }
    };
    if (!this.el.contains(document.activeElement)) $('[data-a="play"]', this.el).focus({ preventScroll: true });
  },
  chipsHTML() { return `<div class="chips">${this.CH.map(([n], j) => `<button class="chip${j === this.chip ? ' sel' : ''}" data-c="${j}">${n}</button>`).join('')}</div>`; },
  key(k) { if (k === 'alt') { this.spin(); return true; } return false; },
});

// ---------- booth ----------
// an episode not watched yet keeps its still, title and synopsis back while Spoiler blur is on
const spoils = e => L.settings.spoilerBlur !== false && e.state !== 'watched';
const SWITCHES = [
  ['laserdisc', 'LaserDisc era', 'Films from 1980 to 1990 load as LaserDiscs instead of VHS.'],
  ['sound', 'Sound', 'Clicks, machine sounds and room cuts.'],
  ['motion', 'Motion', 'Cinematic cuts and the load sequence. Off means quick fades and straight to play.'],
  ['inAppPlayer', 'Built-in player', 'Plays your films inside Projector and remembers where you stopped. Off opens everything in your own player.'],
  ['spoilerBlur', 'Spoiler blur', 'Unwatched episodes keep their stills soft and their titles back.'],
  ['audioPassthrough', 'Bitstream audio', 'Sends Dolby and DTS as-is to an AVR. Off (the default) mixes in Windows so desktop sound still works.'],
  ['audioExclusive', 'Exclusive audio', 'WASAPI exclusive: lower latency, the device is taken while a film plays. Applies the next time you press Play.'],
];
room('booth', {
  name: 'Booth',
  build() {
    this.el.innerHTML = `<div class="head"><div class="kicker"><i></i>Projection booth</div><h1>Booth</h1></div>
      <div class="rack">
        <section class="panel reels"><h3>Reels · library folders</h3><div class="folders"></div>
          <div class="row"><button class="btn small" data-a="add">Add folder</button><button class="btn small play" data-a="scan">Scan library</button></div><div class="status scanst"></div></section>
        <section class="panel aip"><h3>Ask · plain-words search</h3>
          <p class="note">With your own AI key (OpenAI or compatible), <b>/</b> finds titles from plain words. Only your library's titles are sent.</p>
          <div class="field"><label for="aikey">AI API key</label><input id="aikey" type="password" spellcheck="false" autocomplete="off" placeholder="Paste your key"></div>
          <div class="pair"><div class="field"><label for="aiurl">Address</label><input id="aiurl" spellcheck="false" autocomplete="off"></div><div class="field"><label for="aimodel">Model</label><input id="aimodel" spellcheck="false" autocomplete="off"></div></div></section>
        <section class="panel lens"><h3>Lens · details</h3>
          <p class="note">Projector reads Kodi NFO files and the artwork already in your folders. For everything else it can ask TMDB with your own free API key. Scores come from OMDb (free key at omdbapi.com), title logos from Fanart.tv (personal key on your fanart.tv profile). Everything is saved locally for offline use.</p>
          <div class="field"><label for="tmdb">TMDB API key or read access token</label><input id="tmdb" type="password" spellcheck="false" autocomplete="off" placeholder="Paste your key"></div>
          <div class="field"><label for="omdb">OMDb API key</label><input id="omdb" type="password" spellcheck="false" autocomplete="off" placeholder="Paste your key"></div>
          <div class="field"><label for="fanart">Fanart.tv personal API key</label><input id="fanart" type="password" spellcheck="false" autocomplete="off" placeholder="Paste your key"></div>
          <div class="row"><button class="btn small play" data-a="fetch" data-after-input>Fetch details</button></div><div class="meter"><i></i></div><div class="status metast"></div></section>
        <section class="panel trakt"><h3>Trakt · sync</h3><div class="tk"></div><div class="status tkst"></div></section>
        <section class="panel switches"><h3>Switches</h3>${SWITCHES.map(([k, n, d]) => `<button class="switch" role="switch" data-s="${k}"><span class="tog"></span><span><b>${n}</b><small>${d}</small></span></button>`).join('')}<div class="stats"></div></section>
      </div>${hints([['Arrows', 'Move'], ['Enter', 'Choose'], ['Esc', 'Directory']])}`;
    this.el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'add') this.add();
      else if (b.dataset.a === 'scan') this.scan();
      else if (b.dataset.a === 'fetch') this.fetch();
      else if (b.dataset.a === 'tconnect') this.connect();
      else if (b.dataset.a === 'tsync') this.sync();
      else if (b.dataset.a === 'tout') this.disconnect();
      else if (b.dataset.rm != null) this.remove(+b.dataset.rm);
      else if (b.dataset.s) this.toggle(b.dataset.s);
    });
    $('#tmdb', this.el).addEventListener('change', e => this.save({ tmdbKey: e.target.value.trim() }));
    $('#omdb', this.el).addEventListener('change', e => this.save({ omdbKey: e.target.value.trim() }));
    $('#fanart', this.el).addEventListener('change', e => this.save({ fanartKey: e.target.value.trim() }));
    $('#aikey', this.el).addEventListener('change', e => this.save({ aiKey: e.target.value.trim() }));
    $('#aiurl', this.el).addEventListener('change', e => this.save({ aiUrl: e.target.value.trim() || 'https://api.openai.com/v1' }));
    $('#aimodel', this.el).addEventListener('change', e => this.save({ aiModel: e.target.value.trim() || 'gpt-4.1-mini' }));
    this.el.addEventListener('change', e => { const k = { tkid: 'traktId', tksec: 'traktSecret' }[e.target.id]; if (k) this.save({ [k]: e.target.value.trim() }); });
    on('trakt-auth', async p => {
      this.code = null;
      if (!p.ok) { this.renderTrakt(); $('.tkst', this.el).textContent = p.error; return SFX.error(); }
      try { L = await api.state(); } catch (e) { toast(String(e)); }
      this.renderTrakt(); toast(`Trakt connected as ${p.user}.`);
      this.sync();
    });
    on('metadata-progress', p => {
      $('.meter i', this.el).style.width = (p.total ? p.done / p.total * 100 : 100) + '%';
      $('.metast', this.el).textContent = p.done < p.total ? `Fetching ${p.done + 1} of ${p.total}: ${p.title}` : 'Details are up to date.';
    });
  },
  enter() { this.render(); },
  shown() { if (!this.el.contains(document.activeElement)) $('[data-a="scan"]', this.el).focus({ preventScroll: true }); },
  render() {
    const s = L.settings;
    $('.folders', this.el).innerHTML = s.roots.length ? s.roots.map((r, j) => `<div class="folder"><span title="${esc(r)}">${esc(r)}</span><button class="rm" data-rm="${j}" aria-label="Remove ${esc(r)}">✕</button></div>`).join('')
      : '<p class="note">No folders yet. Add the drives or folders that hold your films and series. Kodi-style folders work as they are.</p>';
    $('#tmdb', this.el).value = s.tmdbKey || '';
    $('#omdb', this.el).value = s.omdbKey || '';
    $('#fanart', this.el).value = s.fanartKey || '';
    $('#aikey', this.el).value = s.aiKey || '';
    $('#aiurl', this.el).value = s.aiUrl || 'https://api.openai.com/v1';
    $('#aimodel', this.el).value = s.aiModel || 'gpt-4.1-mini';
    $$('.switch', this.el).forEach(b => b.setAttribute('aria-checked', String(!!s[b.dataset.s])));
    const eps = shows().reduce((n, i) => n + (i.episodeCount || (i.episodes || []).length), 0);
    this.renderTrakt();
    $('.stats', this.el).innerHTML = [[films().length, 'Films'], [shows().length, 'Series'], [eps, 'Episodes'], [L.items.filter(i => i.state === 'watched').length, 'Watched']].map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
  },
  renderTrakt() {
    const t = L.trakt, s = L.settings, box = $('.tk', this.el);
    const mode = t.user ? 'on' : this.code ? 'code' : 'off';
    // rebuilt only when the mode changes, so typing in the fields never loses focus
    if (mode !== this.tkMode) {
      this.tkMode = mode;
      box.innerHTML = mode === 'on' ? `<p class="note tkinfo"></p><div class="row"><button class="btn small play" data-a="tsync">Sync now</button><button class="btn small" data-a="tout">Disconnect</button></div>`
        : mode === 'code' ? `<p class="note">On <b>trakt.tv/activate</b>, which just opened in your browser, enter this code:</p><div class="code"></div><p class="note">This panel updates once you approve.</p><div class="row"><button class="btn small" data-a="tconnect">New code</button></div>`
        : `<p class="note">Keeps watched titles, your watchlist and ratings in step with Trakt. Create an API app at <b>trakt.tv/oauth/applications</b> with the redirect URI <b>urn:ietf:wg:oauth:2.0:oob</b>, then paste its two keys here.</p>
          <div class="field"><label for="tkid">Client ID</label><input id="tkid" type="password" spellcheck="false" autocomplete="off" placeholder="Paste the client ID"></div>
          <div class="field"><label for="tksec">Client secret</label><input id="tksec" type="password" spellcheck="false" autocomplete="off" placeholder="Paste the client secret"></div>
          <div class="row"><button class="btn small play" data-a="tconnect" data-after-input>Connect</button></div>`;
    }
    if (mode === 'off') { $('#tkid', box).value = s.traktId || ''; $('#tksec', box).value = s.traktSecret || ''; }
    if (mode === 'code') $('.code', box).textContent = this.code;
    if (mode === 'on') $('.tkinfo', box).innerHTML = `Signed in as <b>${esc(t.user)}</b>. ${t.lastSync ? 'Last synced ' + new Date(t.lastSync * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + '.' : 'Not synced yet.'}${t.pending ? ` ${t.pending} change${t.pending === 1 ? '' : 's'} waiting to send.` : ''}`;
  },
  async connect() {
    const st = $('.tkst', this.el);
    if (!inApp) return st.textContent = 'Trakt needs the desktop app.';
    if (!L.settings.traktId || !L.settings.traktSecret) { st.textContent = 'Paste the client ID and secret first.'; return $('#tkid', this.el)?.focus(); }
    st.textContent = 'Asking Trakt for a code…';
    try { this.code = (await api.traktConnect()).userCode; st.textContent = ''; this.renderTrakt(); $('[data-a="tconnect"]', this.el).focus({ preventScroll: true }); }
    catch (e) { st.textContent = String(e); SFX.error(); }
  },
  // quiet: the startup sync, which only speaks up when something goes wrong
  async sync(quiet) {
    if (this.syncing || !L.trakt.user) return;
    const st = $('.tkst', this.el);
    this.syncing = true; st.textContent = 'Syncing with Trakt…';
    try {
      L = await api.traktSync(); dirtyAll(); this.render();
      if (cur !== this && cur.dirty) cur.render?.(true);
      st.textContent = 'In step with Trakt.'; if (!quiet) SFX.done();
    } catch (e) { st.textContent = String(e); if (quiet) toast(`Trakt: ${e}`); else SFX.error(); }
    this.syncing = false;
  },
  async disconnect() {
    try { await api.traktDisconnect(); L = await api.state(); } catch (e) { return toast(String(e)); }
    dirtyAll(); this.render(); $('.tkst', this.el).textContent = 'Disconnected. Your watched marks stay here.';
    $('[data-a="tconnect"]', this.el)?.focus({ preventScroll: true });
  },
  async save(patch) {
    try { L = { ...L, ...(await api.setSettings({ ...L.settings, ...patch })) }; } catch (e) { toast(String(e)); }
    setSound(L.settings.sound); document.body.classList.toggle('calm', !motion()); dirtyAll(); this.render();
  },
  async toggle(k) { const f = document.activeElement; await this.save({ [k]: !L.settings[k] }); SFX.detent(); f?.focus({ preventScroll: true }); },
  async add() {
    const p = await api.pickFolder().catch(e => toast(String(e)));
    if (!inApp) return toast('Adding folders needs the desktop app.');
    if (!p || L.settings.roots.includes(p)) return;
    await this.save({ roots: [...L.settings.roots, p] });
    this.scan();
  },
  async remove(j) { await this.save({ roots: L.settings.roots.filter((_, k) => k !== j) }); this.scan(); $('[data-a="add"]', this.el).focus({ preventScroll: true }); },
  async scan() {
    const st = $('.scanst', this.el); st.textContent = 'Scanning your folders…';
    try {
      L = await api.scan(); dirtyAll(); this.render();
      st.textContent = `Found ${films().length} films and ${shows().length} series.`; SFX.done();
      if (L.settings.tmdbKey && L.items.some(i => !i.tmdbTried) || L.settings.omdbKey && L.items.some(i => !i.omdbTried) || L.settings.fanartKey && L.items.some(i => !i.fanartTried)) this.fetch();
    } catch (e) { st.textContent = String(e); SFX.error(); }
  },
  async fetch() {
    const st = $('.metast', this.el);
    if (!L.settings.tmdbKey && !L.settings.omdbKey && !L.settings.fanartKey) { st.textContent = 'Paste a TMDB key first. It is free at themoviedb.org under Settings, API.'; $('#tmdb', this.el).focus(); return; }
    if (this.fetching) return;
    this.fetching = true; st.textContent = L.settings.tmdbKey ? 'Asking TMDB…' : L.settings.omdbKey ? 'Asking OMDb…' : 'Asking Fanart.tv…';
    try { await api.fetchMeta(); SFX.done(); }
    catch (e) { st.textContent = String(e); SFX.error(); }
    // whatever arrived before a stop (a bad OMDb key, the daily limit) still shows
    try { L = await api.state(); dirtyAll(); this.render(); } catch {}
    this.fetching = false;
  },
});

// ---------- the built-in player ----------
const clock = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const PI = {
  play: ICON.play,
  pause: '<svg viewBox="0 0 10 10"><path d="M2 1h2.2v8H2zM5.8 1H8v8H5.8z" fill="currentColor"/></svg>',
  back: '<svg viewBox="0 0 20 20"><path d="M9 4.5A6 6 0 1 1 4 10" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M9 1.5v6L5.5 4.5z" fill="currentColor"/><text x="10.5" y="13.2" font-size="5.6" text-anchor="middle" fill="currentColor" font-family="Bahnschrift">10</text></svg>',
  fwd: '<svg viewBox="0 0 20 20"><path d="M11 4.5A6 6 0 1 0 16 10" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M11 1.5v6l3.5-3z" fill="currentColor"/><text x="9.5" y="13.2" font-size="5.6" text-anchor="middle" fill="currentColor" font-family="Bahnschrift">30</text></svg>',
  subs: '<svg viewBox="0 0 20 20"><rect x="2" y="4" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 11.5h4M11 11.5h4M5 8.5h7" stroke="currentColor" stroke-width="1.5"/></svg>',
  vol: '<svg viewBox="0 0 20 20"><path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor"/><path d="M13 7a4 4 0 0 1 0 6M15.5 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  mute: '<svg viewBox="0 0 20 20"><path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor"/><path d="M13 7.5l5 5M18 7.5l-5 5" stroke="currentColor" stroke-width="1.5"/></svg>',
  ext: '<svg viewBox="0 0 20 20"><path d="M11 3h6v6M17 3l-8 8M14 12v5H3V6h5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  full: '<svg viewBox="0 0 20 20"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
};
// track labels for the audio and subtitle menu
const LANG_B = { fre: 'fr', ger: 'de', chi: 'zh', dut: 'nl', gre: 'el', per: 'fa', cze: 'cs', rum: 'ro', slo: 'sk', ice: 'is', arm: 'hy', geo: 'ka', mac: 'mk', may: 'ms', alb: 'sq', baq: 'eu', bur: 'my', tib: 'bo', wel: 'cy', scc: 'sr', scr: 'hr' };
const langNames = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; } })();
const langName = c => { if (!c || c === 'und') return ''; try { const n = langNames?.of(LANG_B[c.toLowerCase()] || c); if (n && n.toLowerCase() !== c.toLowerCase()) return n; } catch {} return c.toUpperCase(); };
const CODEC = { ac3: 'Dolby Digital', eac3: 'Dolby Digital Plus', truehd: 'Dolby TrueHD', dts: 'DTS', aac: 'AAC', flac: 'FLAC', opus: 'Opus', vorbis: 'Vorbis', mp3: 'MP3', pcm_s16le: 'PCM', pcm_s24le: 'PCM', subrip: 'SRT', ass: 'ASS', ssa: 'SSA', webvtt: 'WebVTT', mov_text: 'Text', hdmv_pgs_subtitle: 'PGS', dvd_subtitle: 'VobSub', dvb_subtitle: 'DVB' };
const codecName = c => c ? CODEC[c] || c.toUpperCase() : '';
const chanName = n => ({ 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' })[n] || (n ? n + ' ch' : '');
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('player.' + k); localStorage.setItem('player.' + k, v); } catch { return null; } };
async function openOutside(it, ep) {
  try { await api.play(it.id, ep?.id); } catch (e) { return toast(String(e)); }
  pending = { id: it.id, ep: ep?.id, t0: Date.now() };
}
// mpv plays in a native layer under the page; this stands in for the <video> element, so the
// player room drives either one the same way
class MpvEngine extends EventTarget {
  constructor() { super(); this.vol = 1; this.mute = false; this.live = false; this.reset(); on('mpv', m => this.event(m)); }
  reset() { Object.assign(this, { t: 0, duration: NaN, paused: true, ended: false, videoWidth: 0, videoHeight: 0, error: null, textTracks: [], audio: [], aIndex: 0, buffered: { length: 0 }, playbackRate: 1, webkitAudioDecodedByteCount: 1 }); }
  fire(n) { this.dispatchEvent(new Event(n)); }
  get currentTime() { return this.t; }
  set currentTime(s) { this.t = s; api.mpvCommand(['seek', s, 'absolute']).catch(() => {}); this.fire('timeupdate'); }
  get volume() { return this.vol; }
  set volume(x) { this.vol = x; if (this.live) api.mpvSet('volume', Math.round(x * 100)).catch(() => {}); this.fire('volumechange'); }
  get muted() { return this.mute; }
  set muted(x) { this.mute = !!x; if (this.live) api.mpvSet('mute', x ? 'yes' : 'no').catch(() => {}); this.fire('volumechange'); }
  open(path) { this.reset(); this.live = true; this.room.subsUp = false; return api.mpvOpen(path, 0, this.vol, this.mute); }
  play() { return api.mpvSet('pause', 'no'); }
  pause() { api.mpvSet('pause', 'yes').catch(() => {}); }
  close() { if (this.live) { this.live = false; api.mpvClose().catch(() => {}); } }
  setAudio(i) { const a = this.audio[i]; if (!a) return; this.aIndex = i; api.mpvSet('aid', a.id).catch(() => {}); }
  event(m) {
    if (!this.live) return;
    if (m.e === 'loaded') {
      Object.assign(this, { duration: m.duration || NaN, videoWidth: m.w, videoHeight: m.h, ended: false });
      const eng = this;
      this.textTracks = m.tracks.filter(t => t.type === 'sub').map(t => ({
        id: t.id, language: t.lang, raw: t, label: [t.title || t.lang.toUpperCase() || 'Subtitles', t.external && 'file'].filter(Boolean).join(' · '), _m: 'disabled',
        get mode() { return this._m; },
        set mode(v) { this._m = v; if (v === 'showing') api.mpvSet('sid', this.id).catch(() => {}); else if (!eng.textTracks.some(x => x._m === 'showing')) api.mpvSet('sid', 'no').catch(() => {}); },
      }));
      this.audio = m.tracks.filter(t => t.type === 'audio');
      this.aIndex = Math.max(0, this.audio.findIndex(t => t.selected));
      this.fire('loadedmetadata');
    } else if (m.e === 'prop') {
      if (m.name === 'time-pos') { this.t = m.value; this.fire('timeupdate'); }
      else if (m.name === 'duration') this.duration = m.value;
      else if (m.name === 'demuxer-cache-time') { const c = m.value; this.buffered = { length: 1, end: () => c }; this.fire('progress'); }
      else if (m.name === 'pause' && m.value !== this.paused) { this.paused = m.value; this.fire(m.value ? 'pause' : 'playing'); }
    } else if (m.e === 'restart' && !this.paused) this.fire('playing');
    else if (m.e === 'end' && m.reason === 'eof') { this.ended = true; this.paused = true; this.fire('ended'); }
    else if (m.e === 'end' && m.reason === 'error') { this.error = { code: 'mpv' }; this.fire('error'); }
  }
}
room('player', {
  name: 'Now playing',
  build() {
    const b = (p, label, extra = '') => `<button class="pb${extra}" tabindex="-1" data-p="${p}" aria-label="${label}">${PI[p] || ''}</button>`;
    this.el.innerHTML = `<video playsinline preload="auto"></video><div class="shade"></div>
      <div class="pausecard"><small>Paused</small><h1></h1><p></p></div>
      <div class="flash"></div><div class="notice"></div>
      <div class="tracks" role="dialog" aria-label="Audio and subtitles"><section data-c="audio"><h4>Audio</h4><div class="rows"></div></section><section data-c="sub"><h4>Subtitles</h4><div class="rows"></div></section></div>
      <div class="top"><div class="kicker"><i></i><span></span></div><h2></h2></div>
      <div class="bottom"><div class="tl"><div class="buf"></div><div class="done"></div><div class="knob"></div><div class="tip"></div></div>
        <div class="bar"><div class="grp">${b('toggle', 'Play or pause')}${b('back', 'Back 10 seconds')}${b('fwd', 'Forward 30 seconds')}<span class="time"></span></div>
          <div class="grp"><span class="ends"></span>${b('subs', 'Audio and subtitles', ' subs')}${b('mute', 'Sound')}<input class="vol" type="range" min="0" max="1" step=".05" tabindex="-1" aria-label="Volume">${b('ext', 'Open in my player')}${b('full', 'Full screen')}</div></div></div>
      <div class="endcard"></div>`;
    const video = this.video = $('video', this.el);
    this.mpv = new MpvEngine(); this.mpv.room = this;
    this.v = video;
    for (const v of [video, this.mpv]) {
      v.volume = +(pref('volume') ?? 1);
      v.addEventListener('timeupdate', () => v === this.v && this.paint());
      v.addEventListener('progress', () => v === this.v && this.paint());
      v.addEventListener('loadedmetadata', () => v === this.v && this.ready());
      v.addEventListener('playing', () => { if (v !== this.v) return; this.el.classList.remove('paused'); this.paint(); this.wake(); this.scrobble('start'); this.checkSound(); });
      v.addEventListener('pause', () => { if (v !== this.v || v.ended || !this.it) return; this.el.classList.add('paused'); this.paint(); this.wake(true); this.save(); this.scrobble('pause'); });
      v.addEventListener('ended', () => v === this.v && this.ended());
      v.addEventListener('error', () => v === this.v && this.failed(`error ${v.error?.code}`));
      v.addEventListener('volumechange', () => { if (v !== this.v) return; this.paintVol(); pref('volume', v.volume); });
    }
    $('.vol', this.el).value = video.volume;
    // the <video> element covers the picture either way, so it takes the clicks for both
    video.addEventListener('click', () => this.menuOpen ? this.closeMenu() : this.toggle());
    video.addEventListener('dblclick', () => toggleFull());
    this.el.addEventListener('mousemove', () => this.wake());
    $('.vol', this.el).addEventListener('input', e => { this.v.volume = +e.target.value; this.v.muted = false; });
    this.el.addEventListener('click', e => {
      const r = e.target.closest('.trk'); if (r) return this.pick(r.dataset.k, +r.dataset.i);
      const p = e.target.closest('[data-p]')?.dataset.p; if (!p) return;
      ({ toggle: () => this.toggle(), back: () => this.seek(-10), fwd: () => this.seek(30), subs: () => this.menu('sub'), mute: () => { this.v.muted = !this.v.muted; }, ext: () => this.outside(), full: () => toggleFull(), next: () => this.playNext(), done: () => back() })[p]?.();
    });
    // the timeline: click or drag to seek, hover for a time
    const tl = $('.tl', this.el), tip = $('.tip', this.el);
    const at = e => { const r = tl.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); };
    tl.addEventListener('pointermove', e => { const f = at(e); tip.textContent = clock(f * (this.v.duration || 0)); tip.style.left = f * 100 + '%'; });
    tl.addEventListener('pointerdown', e => {
      tl.setPointerCapture(e.pointerId); this.scrub = true;
      const move = ev => { const v = this.v; if (v.duration) { v.currentTime = at(ev) * v.duration; this.paint(); } };
      move(e); tl.onpointermove = move;
      tl.onpointerup = () => { tl.onpointermove = null; this.scrub = false; };
    });
  },
  enter(arg) { document.body.classList.add('playing'); this.load(arg.it, arg.ep, arg.path); },
  async load(it, ep, path) {
    const f = FAM[famOf(it)];
    const v = this.v = MPV ? this.mpv : this.video;
    document.body.classList.toggle('mpv', MPV);
    Object.assign(this, { it, ep, path, marked: false, scrobbling: false, lastSave: Date.now(), next: null });
    clearTimeout(this.countT); this.el.classList.remove('ending', 'paused');
    this.el.style.setProperty('--tint', f.acc);
    $('.top .kicker span', this.el).textContent = ep ? `${it.title} · ${epCode(ep)}` : `${it.kind === 'show' ? 'Series' : 'Film'} · ${f.name}`;
    const h = $('.top h2', this.el); h.className = 't-' + f.type; h.textContent = ep ? ep.title || 'Episode ' + ep.episode : it.title;
    const pc = $('.pausecard', this.el); $('h1', pc).className = 't-' + f.type; $('h1', pc).textContent = it.title; $('p', pc).textContent = ep ? `${epCode(ep)}${ep.title ? ' · ' + ep.title : ''}` : it.tagline || it.plot || '';
    this.closeMenu(true); this.subs = 0; this.paintSubs(); this.paintVol();
    if (v === this.mpv) {
      // mpv finds subtitle files itself and reads the ones inside the file; they arrive with 'loadedmetadata'
      try { await v.open(path); } catch (e) { return this.failed(String(e)); }
    } else {
      [...v.querySelectorAll('track')].forEach(t => { URL.revokeObjectURL(t.src); t.remove(); });
      v.src = media(path);
      api.subtitles(path).then(list => {
        if (this.path !== path) return;
        list.forEach(s => v.insertAdjacentHTML('beforeend', `<track kind="subtitles" label="${esc(s.label)}" srclang="${esc(s.lang)}" src="${URL.createObjectURL(new Blob([s.vtt], { type: 'text/vtt' }))}">`));
        this.pickSubs();
        if (this.menuOpen) this.renderMenu();
      }).catch(() => {});
    }
    // the load sequence's last card is still up: start once it has faded
    const start = () => {
      if (this.path !== path) return;
      if (loading()) return setTimeout(start, 150);
      // a test run starts with no key press, which autoplay rules may refuse with sound
      v.play().catch(e => { if (DIAG && !v.muted) { this.report('autoplay: ' + e.message); v.muted = true; return start(); } this.note(`Press Enter to play. (${e.message})`); });
    };
    start();
  },
  // the subtitle language chosen last time, if this file has it
  pickSubs() { const want = pref('subs'), k = [...this.v.textTracks].findIndex(t => want && (t.language === want || t.label === want)); this.setSubs(k + 1); },
  ready() {
    const v = this.v, t = this.ep || this.it;
    if (v === this.mpv) this.pickSubs();
    else if (!v.videoWidth && !v.videoHeight) return this.failed('no picture');
    if (this.menuOpen) this.renderMenu();
    if (t.resume > 30 && t.resume < v.duration * .95) { v.currentTime = t.resume; this.note(`Resumed at ${clock(t.resume)}. Home starts from the beginning.`); }
    this.paint();
  },
  paint() {
    const v = this.v, d = v.duration || 0, t = v.currentTime, f = d ? t / d * 100 : 0;
    const buf = d && v.buffered.length ? v.buffered.end(v.buffered.length - 1) / d * 100 : 0;
    $('.done', this.el).style.width = f + '%'; $('.knob', this.el).style.left = f + '%'; $('.buf', this.el).style.width = buf + '%';
    $('.time', this.el).innerHTML = `<b>${clock(t)}</b> / ${clock(d)}`;
    $('.ends', this.el).textContent = d ? 'Ends ' + new Date(Date.now() + (d - t) * 1000 / (v.playbackRate || 1)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    $('[data-p="toggle"]', this.el).innerHTML = v.paused ? PI.play : PI.pause;
    $('.pausecard small', this.el).textContent = `Paused at ${clock(t)} of ${clock(d)}`;
    if (!v.paused && Date.now() - this.lastSave > 30000) this.save();
  },
  paintVol() { const v = this.v; $('[data-p="mute"]', this.el).innerHTML = v.muted || !v.volume ? PI.mute : PI.vol; $('.vol', this.el).value = v.muted ? 0 : v.volume; },
  // controls show on any input and fade after three quiet seconds of playback
  wake(stay) {
    this.osd(true);
    clearTimeout(this.idleT);
    if (!stay && !this.v.paused && !this.menuOpen) this.idleT = setTimeout(() => this.osd(false), 3000);
  },
  osd(on) {
    this.el.classList.toggle('osd', on); document.body.classList.toggle('osd', on);
    // mpv draws subtitles itself: lift them above the control bar while it shows
    if (this.v === this.mpv && this.subsUp !== on) { this.subsUp = on; api.mpvSet('sub-pos', on ? 84 : 100).catch(() => {}); }
  },
  note(text, html = '') { const n = $('.notice', this.el); n.innerHTML = esc(text) + html; n.classList.add('on'); clearTimeout(this.noteT); this.noteT = setTimeout(() => n.classList.remove('on'), 9000); },
  flash(text) { const f = $('.flash', this.el); f.textContent = text; if (motion()) f.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.8)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: .25 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.15)' }], { duration: 700, easing: 'ease-out' }); },
  toggle() { const v = this.v; if (v.paused) v.play().catch(() => {}); else v.pause(); },
  seek(s) { const v = this.v; if (!v.duration) return; v.currentTime = clamp(v.currentTime + s, 0, v.duration - .5); this.flash((s > 0 ? '+' : '−') + Math.abs(s) + 's'); this.wake(); this.paint(); },
  volume(d) { const v = this.v; v.muted = false; v.volume = clamp(Math.round((v.volume + d) * 20) / 20, 0, 1); this.flash(`Volume ${Math.round(v.volume * 100)}`); },
  // the audio and subtitle menu: S opens it on Subtitles, A on Audio; Enter picks, Esc closes
  menu(col) {
    if (this.menuOpen && this.menuCol === col) return this.closeMenu();
    const was = this.menuOpen;
    this.menuOpen = true; this.menuCol = col;
    this.renderMenu();
    const box = $('.tracks', this.el);
    this.el.classList.add('menu');
    if (!was && motion()) box.animate([{ opacity: 0, transform: 'translateY(.6rem)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' });
    ($(`[data-c="${col}"] .trk.sel`, box) || $(`[data-c="${col}"] .trk`, box) || $('.trk', box))?.focus({ preventScroll: true });
    this.wake(true);
  },
  closeMenu(quiet) {
    if (!this.menuOpen) return;
    this.menuOpen = false; this.el.classList.remove('menu');
    if (document.activeElement?.closest?.('.tracks')) document.activeElement.blur();
    if (!quiet) this.wake();
  },
  renderMenu() {
    const v = this.v, mpv = v === this.mpv, box = $('.tracks', this.el);
    const row = (k, i, sel, main, bits) => `<button class="trk${sel ? ' sel' : ''}" data-k="${k}" data-i="${i}" aria-pressed="${sel}"><i></i><span><b>${esc(main)}</b>${bits.filter(Boolean).length ? `<small>${bits.filter(Boolean).map(esc).join(' · ')}</small>` : ''}</span></button>`;
    const audio = mpv ? v.audio.map((a, i) => { const main = langName(a.lang) || a.title || `Soundtrack ${i + 1}`; return row('a', i, i === v.aIndex, main, [a.title !== main && a.title, codecName(a.codec), chanName(a.channels)]); }).join('') : '';
    $('[data-c="audio"] .rows', box).innerHTML = audio || `<p>${mpv ? 'No soundtrack in this file.' : "This player plays the file's main soundtrack only. Open it in your own player to choose another."}</p>`;
    const subs = [...v.textTracks].map((t, j) => {
      const r = t.raw, main = langName(r ? r.lang : t.language) || (r ? r.title : t.label) || `Subtitles ${j + 1}`;
      return row('s', j + 1, this.subs === j + 1, main, r ? [!r.external && r.title !== main && r.title, codecName(r.codec), r.external && 'File beside the video'] : [t.label !== main && t.label, 'File beside the video']);
    }).join('');
    $('[data-c="sub"] .rows', box).innerHTML = row('s', 0, !this.subs, 'Off', []) + (subs || '<p>No subtitles in or beside this file.</p>');
  },
  pick(k, i) {
    if (k === 'a') { if (this.v !== this.mpv) return; this.mpv.setAudio(i); }
    else { this.setSubs(i); const t = this.v.textTracks[i - 1]; pref('subs', t ? t.language || t.label : ''); }
    SFX.detent();
    this.renderMenu();
    $(`.trk[data-k="${k}"][data-i="${i}"]`, this.el)?.focus({ preventScroll: true });
  },
  setSubs(k) { [...this.v.textTracks].forEach((t, j) => t.mode = j === k - 1 ? 'showing' : 'disabled'); this.subs = k; this.paintSubs(); },
  paintSubs() { $('.subs', this.el).classList.toggle('on', this.subs > 0); },
  pct() { const v = this.v; return v.duration ? v.currentTime / v.duration * 100 : 0; },
  scrobble(action) { if (action === 'start' && this.scrobbling) return; this.scrobbling = action === 'start'; api.scrobble(this.it.id, this.ep?.id, action, this.pct()).catch(() => {}); },
  save() {
    const v = this.v, t = this.ep || this.it;
    if (!t || !v.duration || this.marked) return;
    this.lastSave = Date.now();
    t.resume = v.currentTime > 30 ? Math.floor(v.currentTime) : 0; t.length = Math.floor(v.duration);
    api.progress(this.it.id, this.ep?.id, t.resume, t.length).catch(() => {});
  },
  // most of the way through counts as watched, so the end credits needn't be sat through
  finish() {
    if (this.marked || !this.it) return;
    if (this.pct() >= 90) { this.marked = true; (this.ep || this.it).resume = 0; rooms.detail.mark(this.it, this.ep, 'watched'); }
    else { this.save(); if (this.scrobbling) this.scrobble('pause'); }
  },
  checkSound() {
    clearTimeout(this.soundT);
    this.soundT = setTimeout(() => {
      const v = this.v;
      if (v === this.mpv || v.paused || v.muted || !v.volume || v.webkitAudioDecodedByteCount !== 0) return;
      this.note("No sound? This file's audio format (often Dolby or DTS) needs your own player. ", '<button class="btn small" data-p="ext">Open in my player</button>');
    }, 4000);
    if (DIAG && DIAG !== 'end' && !this.diagSeeked) { this.diagSeeked = true; setTimeout(() => { this.report('playing'); this.v.currentTime = 20; setTimeout(() => { this.report('seeked to 20'); this.v.pause(); }, 1500); }, 5000); }
  },
  async report(what) {
    const v = this.v, m = {};
    if (v === this.mpv) {
      if (v.textTracks[0] && v.textTracks[0].mode !== 'showing') { v.textTracks[0].mode = 'showing'; await new Promise(r => setTimeout(r, 600)); }
      for (const k of ['audio-codec-name', 'audio-params/channel-count', 'video-codec', 'video-params/w', 'hwdec-current', 'current-vo', 'video-sync', 'dropped-frames', 'estimated-display-fps', 'container-fps', 'sub-text', 'current-ao', 'audio-exclusive', 'audio-spdif']) m[k] = await api.mpvGet(k).catch(() => null);
    }
    this.report2(what, m);
  },
  report2(what, mpv) { const v = this.v; api.diag(JSON.stringify({ what, mpv, engine: v === this.mpv ? 'mpv' : 'web', audioTracks: v.audio?.map(a => a.codec), subTracks: [...v.textTracks].map(t => t.label), file: this.path, w: v.videoWidth, h: v.videoHeight, dur: Math.round(v.duration || 0), t: Math.round(v.currentTime), audio: v.webkitAudioDecodedByteCount, video: v.webkitVideoDecodedByteCount, subs: v.textTracks.length, err: v.error?.code || null })).catch(() => {}); },
  failed(why) {
    if (!this.it || cur !== this) return;
    this.report('failed: ' + why);
    const { it, ep } = this;
    this.it = null; // nothing to save or mark
    toast("Projector can't play this file's format, so it opens in your own player.");
    this.handOff(it, ep);
  },
  outside() { const { it, ep } = this; this.finish(); this.it = null; this.handOff(it, ep); },
  // leave the room (once any cut has finished), then open the file outside
  handOff(it, ep) { if (busy) return setTimeout(() => this.handOff(it, ep), 120); back(); if (!DIAG) setTimeout(() => openOutside(it, ep), 900); },
  ended() {
    this.finish();
    const { it, ep } = this, eps = ep ? [...it.episodes].sort((a, b) => a.season - b.season || a.episode - b.episode) : [];
    this.next = ep ? eps[eps.indexOf(ep) + 1] : null;
    const card = $('.endcard', this.el), f = FAM[famOf(it)], nx = this.next;
    card.innerHTML = nx ? `<small>Up next</small><h2 class="t-${f.type}">${epCode(nx)}${nx.title && !spoils(nx) ? ' · ' + esc(nx.title) : ''}</h2><svg class="ring" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle class="run" cx="20" cy="20" r="17"/></svg><div class="acts"><button class="btn play" data-p="next">${ICON.play}Play now</button><button class="btn" data-p="done">Back</button></div>`
      : `<small>The end</small><h2 class="t-${f.type}">${esc(it.title)}</h2><p>Marked watched.</p>`;
    this.el.classList.add('ending');
    $('.btn.play', card)?.focus({ preventScroll: true });
    this.countT = setTimeout(() => nx ? this.playNext() : back(), nx ? 10000 : 3500);
  },
  async playNext() {
    clearTimeout(this.countT);
    const { it, next } = this; if (!next) return;
    try { this.load(it, next, await api.openInApp(it.id, next.id)); } catch (e) { toast(String(e)); back(); }
  },
  leave() {
    clearTimeout(this.countT); clearTimeout(this.idleT); clearTimeout(this.soundT);
    this.finish();
    const v = this.v;
    if (v === this.mpv) v.close();
    else { v.pause(); v.removeAttribute('src'); v.load(); [...v.querySelectorAll('track')].forEach(t => { URL.revokeObjectURL(t.src); t.remove(); }); }
    document.body.classList.remove('mpv');
    this.closeMenu(true);
    this.it = null; this.path = null;
    document.body.classList.remove('playing', 'osd'); this.el.classList.remove('osd', 'ending', 'paused');
    dirtyAll();
  },
  key(k) {
    if (this.el.classList.contains('ending')) { if (k === 'ok' || k === 'alt') { this.next ? this.playNext() : back(); return true; } return k !== 'back'; }
    if (this.menuOpen) {
      const box = $('.tracks', this.el), a = document.activeElement;
      if (k === 'back') this.closeMenu();
      else if (k === 'alt') this.toggle();
      else if (k === 'ok') { if (box.contains(a) && a.classList.contains('trk')) a.click(); else $('.trk', box)?.focus({ preventScroll: true }); }
      // up and down stay in the column; left and right cross to the other one
      else if (['up', 'down', 'left', 'right'].includes(k)) { if (spatial(k, (k === 'up' || k === 'down') && a?.closest?.('.tracks section') || box)) { SFX.tick(); this.menuCol = document.activeElement.closest('section')?.dataset.c || this.menuCol; } }
      this.wake(true);
      return true;
    }
    const acts = { ok: () => this.toggle(), alt: () => this.toggle(), left: () => this.seek(-10), right: () => this.seek(10), pgup: () => this.seek(-30), pgdn: () => this.seek(30), up: () => this.volume(.05), down: () => this.volume(-.05), home: () => { this.v.currentTime = 0; this.flash('From the start'); }, start: () => this.wake() };
    if (!acts[k]) return false;
    acts[k](); return true;
  },
  letter(ch) { if (loading()) return; ({ f: () => toggleFull(), m: () => { this.v.muted = !this.v.muted; this.flash(this.v.muted ? 'Muted' : 'Sound on'); }, s: () => this.menu('sub'), c: () => this.menu('sub'), a: () => this.menu('audio'), o: () => this.outside() })[ch]?.(); if (!this.menuOpen) this.wake(); },
  wheel(d) { if (!this.menuOpen) this.volume(-d * .05); },
});

// ---------- "Finished it?" ----------
// ---------- on-screen keyboard: a controller types into a search field ----------
const OSK_ROWS = ['1234567890', 'qwertyuiop', "asdfghjkl'", 'zxcvbnm,.-'];
const osk = {
  open: false, input: null,
  show(input) {
    const el = $('#osk'), r = input.getBoundingClientRect();
    this.input = input; this.open = true;
    el.innerHTML = `<div class="keys">${OSK_ROWS.map(row => `<div class="row">${[...row].map(c => `<button data-k="${esc(c)}">${esc(c)}</button>`).join('')}</div>`).join('')}
      <div class="row wide"><button data-k=" ">Space</button><button data-k="del">Delete</button><button data-k="clear">Clear</button><button data-k="done" class="go">Search</button></div></div>
      ${hints([['A', 'Type'], ['X', 'Delete'], ['Y', 'Search'], ['B', 'Close']])}`;
    Object.assign(el.style, { left: r.left + 'px', top: r.bottom + 'px', width: r.width + 'px' });
    el.classList.add('on'); input.closest('.field')?.classList.add('osking');
    SFX.open();
    if (motion()) {
      el.animate([{ opacity: 0, clipPath: 'inset(0 0 100% 0 round .5rem)' }, { opacity: 1, clipPath: 'inset(0 0 0 0 round .5rem)' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' });
      $$('.row', el).forEach((row, i) => row.animate([{ opacity: 0, transform: 'translateY(-.4rem)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 60 + i * 35, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    }
    $('[data-k="q"]', el).focus({ preventScroll: true });
  },
  // closes and hands focus back to the field; `search` runs the field's own Enter
  close(search) {
    const i = this.input; this.open = false;
    $('#osk').classList.remove('on'); $('#osk').innerHTML = '';
    i.closest('.field')?.classList.remove('osking');
    if (!i.isConnected) return;
    i.focus({ preventScroll: true });
    if (search) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  },
  press(k) {
    const i = this.input;
    if (k === 'done') return this.close(true);
    if (k === 'del') i.value = i.value.slice(0, -1); else if (k === 'clear') i.value = ''; else i.value += k;
    SFX.detent();
  },
  key(k) {
    if (k === 'back') { SFX.back(); return this.close(); }
    if (k === 'alt') return this.press('del');
    if (k === 'start') return this.press('done');
    if (k === 'ok') { const a = document.activeElement; if ($('#osk').contains(a)) a.click(); return; }
    if (['left', 'right', 'up', 'down'].includes(k) && spatial(k, $('#osk'))) SFX.tick();
  },
};
$('#osk').onclick = e => { const b = e.target.closest('button'); if (b) osk.press(b.dataset.k); };

const modal = {
  open: false, ret: null,
  show(html) { this.ret = document.activeElement; this.open = true; const m = $('#modal'); m.innerHTML = html; m.classList.add('on'); if (motion()) m.firstElementChild.animate([{ opacity: 0, transform: 'translateY(1.4rem) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }); $('button', m)?.focus({ preventScroll: true }); },
  close() { this.open = false; $('#modal').classList.remove('on'); $('#modal').innerHTML = ''; this.ret?.isConnected && this.ret.focus({ preventScroll: true }); },
};
async function askFinished(id, epId) {
  if (loading() || busy) return setTimeout(() => askFinished(id, epId), 500);
  const it = byId(id); if (!it) return;
  if (epId && !(it.episodes || []).length && it.episodeCount > 0) {
    try {
      const pack = await api.showEpisodes(it.id);
      it.episodes = pack.episodes || [];
      it.absent = pack.absent || [];
      it._epsFull = true;
    } catch (e) { /* the question still works without the list */ }
  }
  const ep = epId ? (it.episodes || []).find(e => e.id === epId) || (it.nextUp?.id === epId ? it.nextUp : null) : null;
  const eps = ep && (it.episodes || []).length ? [...it.episodes].sort((a, b) => a.season - b.season || a.episode - b.episode) : [];
  const nx = ep ? eps[eps.indexOf(ep) + 1] : null;
  const f = FAM[famOf(it)];
  pending = null;
  SFX.open();
  modal.show(`<div class="ask" style="--tint:${f.acc}"><div class="kicker"><i></i>Back from the screen</div><h2 class="t-${f.type}">Finished ${esc(it.title)}${ep ? ' ' + epCode(ep) : ''}?</h2>
    <p>${ep ? 'Mark the episode watched and Projector will line up the next one.' : 'Mark it watched and it moves off your Continue shelf.'}</p>
    <div class="acts"><button class="btn play" data-a="yes">Yes, watched</button>${nx ? `<button class="btn" data-a="next">Watched, play ${epCode(nx)}</button>` : ''}<button class="btn" data-a="no">Not yet</button></div></div>`);
  $('#modal').onclick = async e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    modal.close();
    if (a === 'no') return SFX.back();
    try { await api.watch(it.id, ep?.id, 'watched'); } catch (err) { return toast(String(err)); }
    if (ep) {
      ep.state = 'watched';
      if (!(it.episodes || []).some(e => e.id === ep.id) && it.episodeCount > 0) {
        const pack = await api.showEpisodes(it.id);
        it.episodes = pack.episodes || [];
        it.absent = pack.absent || [];
        const live = it.episodes.find(e => e.id === ep.id);
        if (live) live.state = 'watched';
        it._epsFull = true;
      }
      it.state = (it.episodes || []).length && (it.episodes || []).every(x => x.state === 'watched') ? 'watched' : 'started';
    } else it.state = 'watched';
    SFX.done(); dirtyAll();
    if (cur.dirty) cur.render?.(true);
    if (a === 'next') playItem(it, nx);
  };
}
on('player-closed', p => {
  // shortcut: some players hand the file to an already-open window and return at once; then ask when Projector gets focus back instead
  if (p.seconds < 15) { if (pending) pending.waitFocus = true; return; }
  askFinished(p.id, p.episode);
});
addEventListener('focus', () => { if (pending?.waitFocus && Date.now() - pending.t0 > 60000 && !modal.open && !loading()) askFinished(pending.id, pending.ep); });
addEventListener('resize', () => { if (cur?.cards) cur.setI(cur.i, true); });

// ---------- start ----------
(async () => {
  document.body.classList.toggle('web', !inApp);
  try { L = await api.state(); } catch (e) { toast(String(e)); }
  if (inApp && L.settings.roots.length && !L.items.length) try { L = await api.scan(); } catch (e) { toast(String(e)); }
  setSound(L.settings.sound !== false);
  document.body.classList.toggle('calm', !motion());
  const q = new URLSearchParams(location.search.slice(1) || (inApp && await api.startQuery().catch(() => '')) || '');
  DIAG = q.get('diag'); // 'end' plays straight through, anything else also seeks and pauses
  MPV = inApp && await api.mpvAvailable().catch(() => false);
  const startRoom = (() => { const r = q.get('room'); return r && r !== 'lobby' && rooms[r] ? r : homeId(); })();
  await go(startRoom, q.get('item') ? byId(q.get('item')) || L.items[+q.get('item')] : null);
  if (q.get('chip')) cur.setChip?.(+q.get('chip'));
  if (q.get('play') != null) playItem(L.items[+q.get('play')]);
  if (inApp) rooms.booth.sync(true);
})();

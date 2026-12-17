// The load sequence: a shelf of the title's era, its box pulled out and turned to face you,
// the media taken out and put into that era's machine, then the camera flies into the screen.
// Layered 2.5D: one 1600x900 world moved by a camera transform, with CSS 3D for the box.
import { ERA, eraOf, sceneSVG, BADGE } from './scenes.js';
import { FAM, famOf, art, esc, posterHTML, epCode } from './data.js';
import { front, spine, spineInfo } from './packaging.js';
import { SFX } from './sound.js';

const el = document.getElementById('load');
let ctl = null;
export const loading = () => !!ctl;
export const skip = () => { if (ctl && !ctl.mode) { ctl.mode = 'skip'; ctl.wake(); } };
export const cancel = () => { if (ctl) { ctl.mode = 'cancel'; ctl.wake(); } };

try { CSS.registerProperty({ name: '--a', syntax: '<angle>', inherits: false, initialValue: '0deg' }); } catch (e) { /* already registered */ }

const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); ctl.wakers.push(() => { clearTimeout(t); r(); }); });
const step = async ms => { await sleep(ms); if (ctl.mode) throw ctl.mode; };
const IO = 'cubic-bezier(.65,0,.35,1)', OUT = 'cubic-bezier(.16,1,.3,1)', IN = 'cubic-bezier(.5,0,.75,0)';
const A = (n, frames, dur, ease = IO, delay = 0) => n && n.animate(frames, { duration: dur, easing: ease, delay, fill: 'both' });
const bt = (x, y, ry = 0, s = 1, rx = 0, z = 0) => `translate3d(${x}px,${y}px,${z}px) rotateY(${ry}deg) rotateX(${rx}deg) scale(${s})`;
const base = () => Math.max(innerWidth / 1600, innerHeight / 900);
const camT = c => `scale(${base() * c.z}) translate(${800 - c.x}px,${450 - c.y}px)`;

// ---- the physical things (the box and its spines are in packaging.js) ----
function media(era, it) {
  // the poster prints on the face; the photograph's own hole stays clear
  const label = it.poster ? `<div class="label">${posterHTML(it, false)}</div>` : '';
  const disc = (size, filter) => ({ w: size, h: size, html: `<img class="plate" src="print/media/disc-face.webp" alt="" style="filter:${filter}">${label}<div class="glint"></div>` });
  switch (era) {
    case 'film': return { w: 320, h: 320, html: `<img class="plate" src="print/media/film-reel.webp" alt="">` };
    case 'vhs': return { w: 240, h: 130, html: `<img class="plate" src="print/media/vhs-cassette.webp" alt=""><div class="tape-name">${esc(it.title)}</div>` };
    case 'ld': return disc(300, 'saturate(1.12) contrast(1.04)');
    case 'dvd': return disc(240, 'saturate(.94) contrast(1.03)');
    case 'br': return disc(240, 'saturate(1.04) hue-rotate(8deg) contrast(1.04)');
    default: return disc(240, 'saturate(1.02) sepia(.16) contrast(1.03)');
  }
}
const CAM = { vhs: 2, ld: 1.7, dvd: 2, br: 2.2, k: 2.2 };
const PRESENT = { film: 1.55, vhs: 1.6, ld: 1.55, dvd: 1.95, br: 2.15, k: 2.15 };
const MEDIA_S = { film: 1.3, vhs: 2, ld: 1.25, dvd: 1.5, br: 1.5, k: 1.5 };

/**
 * Runs the sequence for a title and calls launch() when the picture comes up.
 * Resolves with { launched, error }.
 */
export async function playSequence(it, ep, { laserdisc, motion, launch, titles = [], note = 'Projector waits here. When your player closes, it will ask if you finished.', hold = 2400 }) {
  const era = eraOf(it, laserdisc), E = ERA[era], fam = FAM[famOf(it)];
  const res = { launched: false, error: null };
  const go = async () => { if (res.launched) return; res.launched = true; try { await launch(); } catch (e) { res.error = String(e); } };
  if (!motion) {
    await go();
    return res;
  }
  ctl = { mode: null, wakers: [], wake() { this.wakers.splice(0).forEach(f => f()); } };

  const { w, h, d } = E.box, PL = E.shelfY;
  const pic = it.fanart ? `<img class="pic" src="${art(it.fanart)}" alt="">` : it.poster ? `<img class="pic" src="${art(it.poster)}" alt="" style="object-fit:contain;background:#000">` : `<div class="pic" style="position:absolute;inset:0">${posterHTML(it, false)}</div>`;
  const [sx, sy, sw, sh, sr] = E.screen;
  // neighbors with a real title sit beside the one you picked; the rest of the row is quiet cases, never the same title stamped across the shelf
  const tones = ['#1a2744', '#3a1218', '#1c1c1e', '#2a2418', '#14261c', '#2c1a28', '#241810', '#121820'];
  const seen = new Set(), unique = [];
  for (const raw of titles) {
    const s = typeof raw === 'string' ? { title: raw, acc: '#666' } : raw;
    const key = (s.title || '').trim().toLowerCase();
    if (!key || key === (it.title || '').trim().toLowerCase() || seen.has(key)) continue;
    seen.add(key);
    unique.push(s);
  }
  const left = [], right = [];
  unique.forEach((s, i) => (i % 2 ? right : left).push(s));
  const quiet = i => ({ title: '', acc: tones[i % tones.length], poster: '' });
  const pickSpine = (side, i) => side[i] || quiet(i * 3 + side.length);
  const shelfSpine = (x0, s, i) => {
    const c = spine(era, s, d, i), hh = era === 'vhs' ? h * (.93 + (i * 37 % 8) / 100) : h;
    return `<div class="spine pk-sp ${era}" style="left:${x0}px;top:${PL - hh}px;width:${d}px;height:${hh}px;${c.style}">${c.html}</div>`;
  };
  let spines = '', x = 800 - d / 2 - 4, n = 0;
  while (x > -80) { x -= d + 4; spines += shelfSpine(x, pickSpine(left, n), n); n++; }
  x = 800 + d / 2 + 4; n = 0;
  while (x < 1680) { spines += shelfSpine(x, pickSpine(right, n), n + 40); x += d + 4; n++; }
  const m = media(era, it), under = era === 'vhs' || era === 'ld';
  const mediaEl = `<div class="media ${era}" style="left:${-m.w / 2}px;top:${-m.h / 2}px;width:${m.w}px;height:${m.h}px">${m.html}</div>`;
  const sp = spine(era, spineInfo(it), d);
  el.innerHTML = `<div class="world" style="perspective:2400px">
      <div class="scene">${sceneSVG(era)}</div>
      ${era === 'film' ? `<svg class="beam" viewBox="0 0 1600 900" width="1600" height="900"><defs><linearGradient id="bm" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff6e0" stop-opacity=".9"/><stop offset="1" stop-color="#fff6e0" stop-opacity=".15"/></linearGradient><filter id="bmb"><feGaussianBlur stdDeviation="12"/></filter></defs><polygon points="1560,790 1100,160 500,160 500,480" fill="url(#bm)" filter="url(#bmb)"/></svg>` : ''}
      <div class="scr" style="left:${sx}px;top:${sy}px;width:${sw}px;height:${sh}px;border-radius:${sr}px;opacity:0">
        <div class="intro ${era}"></div>${pic}${era === 'vhs' ? '<div class="track-band"></div>' : ''}</div>
      ${E.disp ? `<div class="disp" style="left:${E.disp[0]}px;top:${E.disp[1]}px;width:${E.disp[2]}px;height:${E.disp[3]}px;--c:${E.disp[4]}">${E.disp[5]}</div>` : ''}
      ${E.tray ? `<div class="tray" style="left:${E.tray[0]}px;top:${E.tray[1]}px;width:${E.tray[2]}px"></div>` : ''}
      ${E.ring || E.led ? `<div class="glowdot" style="left:${(E.ring || E.led)[0]}px;top:${(E.ring || E.led)[1]}px;${E.led ? 'background:#fff;box-shadow:0 0 10px 3px #fff' : ''}"></div>` : ''}
      <div class="shelf"><div class="plank" style="top:${PL}px"></div>${spines}</div>
      ${under ? mediaEl : ''}
      <div class="box" style="left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px">
        <div class="k" style="transform:translateZ(${-d / 2}px) rotateY(180deg)${era === 'film' ? ';border-radius:50%' : ''}"></div>
        ${(era === 'dvd' || era === 'br' || era === 'k') ? `<div class="well" style="transform:translateZ(${d / 2 - 1}px)"></div>` : ''}
        <div class="s pk-sp ${era}" style="width:${d}px;margin-left:${-d / 2}px;transform:rotateY(-90deg) translateZ(${w / 2}px);${sp.style}">${sp.html}</div>
        ${front(era, it).replace('class="f" style="', `class="f" style="transform:translateZ(${d / 2}px);`)}
      </div>
      ${under ? '' : mediaEl}
    </div>
    <div class="gate" aria-hidden="true"><i></i><i></i></div>
    <div class="cap"><div class="b">${BADGE[era]}</div><h2 class="t-${fam.type}">${esc(it.title)}</h2><p>${E.name} · ${it.year || ''}${ep ? ' · ' + epCode(ep) : ''}</p></div>
    <div class="black"><div><small>Now playing</small><h2 class="t-${fam.type}">${esc(it.title)}${ep ? ' <span style="opacity:.6">' + epCode(ep) + '</span>' : ''}</h2><p>${esc(note)}</p></div></div>
    <div class="hints skip"><span><kbd>Enter</kbd>Skip</span><span><kbd>Esc</kbd>Cancel</span></div>`;
  el.classList.add('on');
  const world = el.querySelector('.world'), scene = el.querySelector('.scene'), shelf = el.querySelector('.shelf'), box = el.querySelector('.box'),
    face = box.querySelector('.f'), med = el.querySelector('.media'), cap = el.querySelector('.cap'), black = el.querySelector('.black'),
    scr = el.querySelector('.scr'), intro = el.querySelector('.intro'), picEl = scr.querySelector('.pic'), disp = el.querySelector('.disp'),
    tray = el.querySelector('.tray'), dot = el.querySelector('.glowdot'), beam = el.querySelector('.beam'), band = el.querySelector('.track-band');
  const OPEN = { film: [800, 560, 1.38], vhs: [800, 540, 1.36], ld: [800, 600, 1.42], dvd: [800, 600, 1.48], br: [800, 580, 1.44], k: [800, 570, 1.4] };
  let cam = { x: OPEN[era][0], y: OPEN[era][1], z: OPEN[era][2] };
  const camTo = (x, y, z, dur, ease = IO) => { const from = camT(cam); cam = { x, y, z }; return A(world, [{ transform: from }, { transform: camT(cam) }], dur, ease); };
  world.style.transform = camT(cam);

  const ps = PRESENT[era], ms = MEDIA_S[era], boxY = PL - h / 2;
  // a VHS sleeve holds its cassette on its side
  let boxT = bt(800, boxY, 90), medT = bt(800, 400, 0, era === 'vhs' ? 1.5 : under ? ms : ms * .92);
  box.style.transform = boxT; med.style.transform = medT;
  if (era === 'vhs') med.style.rotate = '90deg';
  const boxTo = (t, dur, ease = OUT, delay = 0) => { const a = A(box, [{ transform: boxT }, { transform: t }], dur, ease, delay); boxT = t; return a; };
  const medTo = (frames, dur, ease = OUT, delay = 0) => { const a = A(med, [{ transform: medT }, ...frames], dur, ease, delay); medT = frames[frames.length - 1].transform; return a; };
  const SOFT = 'cubic-bezier(.22,.8,.24,1)';
  const glint = (deg, dur, delay = 0) => {
    const g = med.querySelector('.glint');
    if (g) A(g, [{ rotate: '0deg' }, { rotate: deg + 'deg' }], dur, 'linear', delay);
  };

  try {
    A(el, [{ opacity: 0 }, { opacity: 1 }], 380, 'linear');
    A(scene, [{ filter: 'blur(14px) brightness(.35)' }, { filter: 'blur(10px) brightness(.5)' }], 900);
    A(shelf, [{ transform: 'translateY(420px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 900, OUT);
    A(box, [{ opacity: 0 }, { opacity: 1 }], 400, 'linear', 250);
    // the box arrives with the shelf
    A(box, [{ translate: '0 420px' }, { translate: '0 0' }], 900, OUT);
    SFX.shelf();
    await step(950);

    // pull it off the shelf and turn it to face you
    SFX.pull();
    boxTo(bt(800, boxY - 70, 90), 320, OUT);
    await step(300);
    boxTo(bt(800, 400, -6, ps, 4), 1000, OUT);
    camTo(800, 450, 1.18, 1000);
    A(shelf, [{ opacity: 1, filter: 'none' }, { opacity: .35, filter: 'blur(4px)' }], 900);
    A(cap, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 700, OUT, 450);
    await step(900);
    boxTo(bt(800, 400, 0, ps, 0), 600, IO);
    await step(900);

    // take the media out
    A(cap, [{ opacity: 1 }, { opacity: 0 }], 400, 'linear');
    if (under) med.style.opacity = '1';
    if (era === 'vhs') {
      boxTo(bt(380, 430, -32, ps * .92), 900, IO);
      A(box, [{ opacity: 1 }, { opacity: 0 }], 500, 'linear', 450);
      medTo([{ transform: bt(800, 400, 0, ms, 0) }, { transform: bt(820, 390, -6, ms * 1.04, 8) }], 900, IO);
      A(med, [{ rotate: '90deg' }, { rotate: '0deg' }], 800, IO, 250);
    } else if (era === 'ld') {
      // the disc slides up out of the jacket, catches its edge, then lies flat
      medTo([{ transform: bt(800, 240, 0, ms, 54) }, { transform: bt(800, 170, 0, ms * 1.04, 6) }], 900, OUT);
      await step(940);
      boxTo(bt(800, 900, 0, ps, 18), 800, IN);
      A(box, [{ opacity: 1 }, { opacity: 0 }], 400, 'linear', 400);
      medTo([{ transform: bt(800, 400, 0, ms) }], 800, IO, 160);
    } else if (era === 'film') {
      A(face, [{ transform: `translateZ(${d / 2}px)` }, { transform: `translateZ(${d / 2 + 60}px) translateY(-520px) rotate(24deg)` }], 800, IN);
      A(med, [{ opacity: 0 }, { opacity: 1 }], 300, 'linear', 120);
      boxTo(bt(800, 900, 0, ps, 25), 800, IN, 500);
      medTo([{ transform: bt(800, 400, 0, ms) }, { transform: bt(800, 380, 0, ms * 1.05) }], 900, IO);
    } else {
      // keep case: the cover hinges open, the disc is already on the hub, then it lifts and you see how thin it is
      face.style.transformOrigin = 'left center';
      const fit = (w * 0.84 * ps) / m.w;
      const seated = bt(800, 400, 0, fit, 0, 6);
      medT = seated;
      med.style.transform = seated;
      A(face, [{ transform: `translateZ(${d / 2}px) rotateY(0deg)` }, { transform: `translateZ(${d / 2}px) translateX(${-Math.round(w * 0.78)}px) rotateY(-56deg)` }], 860, IO);
      A(med, [{ opacity: 0 }, { opacity: 1 }], 260, 'linear', 340);
      medTo([
        { transform: bt(800, 348, 0, fit * 1.03, 64, 30) },
        { transform: bt(800, 300, 0, fit * 1.1, 5, 48) },
      ], 860, IO, 880);
      boxTo(bt(1120, 980, -16, ps * .88, 12), 740, IN, 1080);
      A(box, [{ opacity: 1 }, { opacity: 0 }], 360, 'linear', 1320);
    }
    await step(era === 'dvd' || era === 'br' || era === 'k' ? 1780 : era === 'ld' ? 1500 : 1100);

    // into the machine
    A(shelf, [{ opacity: .35 }, { opacity: 0 }], 400, 'linear');
    A(scene, [{ filter: 'blur(10px) brightness(.5)' }, { filter: 'blur(0px) brightness(1)' }], 1100);
    if (era === 'film') {
      SFX.load.film();
      medTo([{ transform: bt(1700, 820, 0, .25, 0) }], 1300, IN);
      A(med, [{ rotate: '0deg' }, { rotate: '540deg' }], 1300, IN);
      A(beam, [{ opacity: 0 }, { opacity: .55 }], 900, 'linear', 900);
      camTo(800, 330, 1.12, 1600);
      await step(1700);
    } else {
      const [lx, ly, lw] = E.slot, scx = lx + lw / 2;
      camTo(scx * .6 + 320, ly - 85, CAM[era], 1300);
      SFX.load[era](.7);
      if (era === 'vhs') {
        medTo([{ transform: bt(scx, ly - 34, 0, lw / m.w * 1.02, -2) }], 1000, SOFT);
        await step(1020);
        medTo([{ transform: bt(scx, ly + 18, 0, lw / m.w * .96, 4) }], 340, IN);
        await step(320);
        medTo([{ transform: bt(scx, ly + 7, 0, lw / m.w * .99, 1) }], 150, OUT);
        A(med, [{ opacity: 1 }, { opacity: 0 }], 200, 'linear', 40);
        await step(240);
      } else if (E.tray) {
        const [tx, ty, tw, th] = E.tray;
        const cx = tx + tw / 2, cy = ty + th / 2, fit = tw * 0.9 / m.w;
        // arrive above the tray at the tray's size, then lower onto the spindle
        A(tray, [{ height: '0px' }, { height: th + 'px' }], 460, SOFT, 160);
        glint(50, 900, 180);
        medTo([{ transform: bt(cx, cy - 34, 0, fit * 1.02, 24) }], 800, IO);
        await step(820);
        // lay the disc flat on the tray, so it reads as a disc and not a coin hanging under the slot
        medTo([{ transform: bt(cx, cy - 1, 0, fit, 66) }], 500, SOFT);
        await step(520);
        medTo([{ transform: bt(cx, cy, 0, fit, 68) }], 120, OUT);
        await step(140);
        A(tray, [{ height: th + 'px' }, { height: '0px' }], 480, SOFT);
        medTo([{ transform: bt(cx, ty - 2, 0, fit * .96, 72) }], 460, SOFT);
        A(med, [{ opacity: 1 }, { opacity: 0 }], 200, 'linear', 260);
        await step(500);
      } else {
        // slot-load: turn the disc edge-on and slide it in
        const fit = lw / m.w * 1.25;
        glint(36, 800);
        medTo([{ transform: bt(scx, ly - 22, 0, fit, 72) }], 760, SOFT);
        await step(780);
        medTo([{ transform: bt(scx, ly + 2, 0, fit * .84, 78) }], 320, IN);
        A(med, [{ opacity: 1 }, { opacity: 0 }], 160, 'linear', 170);
        await step(380);
      }
      // the machine answers
      if (disp) { disp.textContent = E.disp[6]; A(disp, [{ opacity: .25 }, { opacity: 1 }, { opacity: .5 }, { opacity: 1 }], 600, 'linear'); }
      if (dot) A(dot, [{ opacity: 0 }, { opacity: 1 }], 400, 'linear');
      await step(650);
    }

    // into the screen: a shutter blinks, then the camera settles on the gate
    const z = Math.max(innerWidth / (sw * base()), innerHeight / (sh * base())) * 1.03;
    const bars = el.querySelectorAll('.gate i');
    if (bars[0] && bars[1]) {
      A(bars[0], [{ transform: 'scaleY(0)' }, { transform: 'scaleY(.22)' }, { transform: 'scaleY(0)' }], 860, SOFT, 140);
      A(bars[1], [{ transform: 'scaleY(0)' }, { transform: 'scaleY(.22)' }, { transform: 'scaleY(0)' }], 860, SOFT, 140);
    }
    SFX.shutter();
    camTo(sx + sw / 2, sy + sh / 2, z, 1680, 'cubic-bezier(.4,0,.14,1)');
    A(scr, [{ opacity: 0, filter: 'brightness(2.1) blur(8px)' }, { opacity: 1, filter: 'brightness(1) blur(0px)' }], 820, SOFT, 360);
    A(intro, [{ opacity: 0 }, { opacity: 1 }], 240, 'linear', 420);
    SFX.screen[era]?.();
    if (era === 'film') {
      const b = document.createElement('b'), ring = document.createElement('div'), sw2 = document.createElement('div');
      ring.className = 'ring'; sw2.className = 'sweep'; intro.append(sw2, ring, b);
      for (const n of ['5', '4', '3', '2']) { b.textContent = n; A(sw2, [{ '--a': '0deg' }, { '--a': '360deg' }], 340, 'linear'); await step(340); }
    } else if (era === 'vhs') {
      intro.innerHTML = '<b>PLAY ►</b><i>SP 0:00:00</i>';
      await step(1500);
    } else if (era === 'ld') {
      intro.innerHTML = '<b>CHAP 01</b>';
      await step(1400);
    } else if (era === 'dvd') {
      intro.textContent = 'LOADING';
      A(intro, [{ letterSpacing: '2px' }, { letterSpacing: '6px' }], 1200, 'linear');
      await step(1400);
    } else {
      A(intro, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.1)' }, { opacity: 0, transform: 'scale(1.4)' }], 1300, IO, 200);
      await step(1300);
    }

    // the picture
    go();
    A(intro, [{ opacity: 1 }, { opacity: 0 }], 300, 'linear');
    if (era === 'film') A(picEl, [{ opacity: 0, filter: 'sepia(.5) contrast(1.2)' }, { opacity: .9 }, { opacity: .6 }, { opacity: 1 }, { opacity: .85 }, { opacity: 1, filter: 'sepia(.15) contrast(1.08)' }], 900, 'linear');
    else if (era === 'vhs') { A(picEl, [{ opacity: 0, filter: 'saturate(1.5) blur(1px)' }, { opacity: 1, filter: 'saturate(1.25) blur(.4px)' }], 500, 'linear'); A(band, [{ top: '-20%', opacity: .9 }, { top: '110%', opacity: .6 }], 900, 'linear', 100); }
    else if (era === 'br' || era === 'k') A(picEl, [{ opacity: 0, filter: 'brightness(2.2) saturate(.6)' }, { opacity: 1, filter: 'brightness(1) saturate(1.05)' }], 1100, OUT);
    else A(picEl, [{ opacity: 0 }, { opacity: 1 }], 600, 'linear');
    camTo(cam.x, cam.y, cam.z * 1.04, 2400, 'linear');
    await step(1900);
  } catch (e) { if (e !== 'skip' && e !== 'cancel') console.error(e); }

  const cancelled = ctl.mode === 'cancel' && !res.launched;
  ctl.mode = null;
  if (!cancelled) {
    await go();
    if (res.error) { black.querySelector('small').textContent = "Couldn't open it"; black.querySelector('p').textContent = res.error; SFX.error(); }
    A(black, [{ opacity: 0 }, { opacity: 1 }], 600, 'linear');
    A(black.firstElementChild, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 700, OUT, 300);
    await sleep(res.error ? 3200 : hold);
  }
  await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' }).finished;
  el.classList.remove('on');
  el.getAnimations().forEach(a => a.cancel());
  el.innerHTML = '';
  ctl = null;
  return res;
}

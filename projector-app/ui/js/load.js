// The load sequence: a shelf of the title's era, its box pulled out and turned to face you,
// the media taken out and put into that era's machine, then the camera flies into the screen.
// Layered 2.5D: one 1600x900 world moved by a camera transform, with CSS 3D for the box.
import { ERA, eraOf, sceneSVG, BADGE } from './scenes.js';
import { FAM, famOf, art, esc, posterHTML, epCode } from './data.js';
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

// ---- the physical things ----
const SPINE = {
  film: () => ({ bg: 'linear-gradient(90deg,#4a4a4e,#b4b4b8 35%,#7a7a7e 60%,#3a3a3e)', fg: '#1a1a1c' }),
  vhs: () => [{ bg: '#0d0d0f', fg: '#f3efe6' }, { bg: '#f1ede4', fg: '#111' }, { bg: '#b8141f', fg: '#fff' }, { bg: '#16306b', fg: '#fff' }, { bg: '#1b1b1d', fg: '#ffd23f' }][Math.floor(Math.random() * 5)],
  ld: () => [{ bg: '#0c0c0e', fg: '#e8e8f0' }, { bg: '#e9e4d8', fg: '#222' }, { bg: '#3a1020', fg: '#ffd9a0' }][Math.floor(Math.random() * 3)],
  dvd: () => ({ bg: 'linear-gradient(90deg,#060607,#1a1a1d 50%,#060607)', fg: '#f3efe6' }),
  br: () => ({ bg: 'linear-gradient(90deg,#123a8a,#2a66d0 50%,#123a8a)', fg: '#fff' }),
  k: () => ({ bg: 'linear-gradient(90deg,#050506,#18181b 50%,#050506)', fg: '#f3efe6' }),
};
function front(era, it) {
  const cover = r => `<div class="cover" style="inset:${r}">${posterHTML(it, false)}</div>`;
  switch (era) {
    case 'film': return `<div class="f" style="border-radius:50%;background:radial-gradient(circle at 38% 32%,#e4e4e8,#8a8a8f 45%,#4a4a4e 75%,#2a2a2e);box-shadow:inset 0 0 0 10px rgba(0,0,0,.25),inset 0 0 0 14px rgba(255,255,255,.18)">
      <div style="position:absolute;left:50%;top:50%;width:62%;height:62%;margin:-31%;border-radius:50%;box-shadow:inset 0 0 0 2px rgba(0,0,0,.25),0 0 0 6px rgba(255,255,255,.12)"></div>
      <div style="position:absolute;left:18%;right:18%;top:38%;height:24%;background:#efe6cf;box-shadow:0 2px 6px rgba(0,0,0,.4);padding:8px 10px;font:700 15px/1.1 'Cascadia Mono',monospace;color:#2a2418;text-transform:uppercase;overflow:hidden">${esc(it.title)}<br><span style="font-weight:400;font-size:12px">35MM · ${it.year || ''} · REEL 1</span></div></div>`;
    case 'vhs': return `<div class="f" style="background:#111;box-shadow:inset 0 0 0 1px rgba(0,0,0,.6)">${cover('0')}<div style="position:absolute;inset:0;box-shadow:inset 0 0 18px rgba(0,0,0,.55);background:linear-gradient(0deg,rgba(0,0,0,.55),transparent 22%)"></div>
      <div class="band" style="top:auto;bottom:10px;left:10px;right:auto;width:70px;height:30px">${BADGE.vhs}</div><div class="sheen" style="opacity:.5"></div></div>`;
    case 'ld': return `<div class="f" style="background:#0a0a0c"><div class="band" style="height:40px;background:#050506">${BADGE.ld}</div>${cover('40px 0 0 0')}<div class="sheen" style="opacity:.6"></div></div>`;
    case 'dvd': return `<div class="f" style="background:#0b0b0d;border-radius:5px"><div class="band" style="height:30px;background:#000">${BADGE.dvd}</div>${cover('30px 7px 7px 7px')}<div class="sheen"></div></div>`;
    case 'br': return `<div class="f" style="background:linear-gradient(#1f5fd0,#123a8a);border-radius:5px"><div class="band" style="height:26px;background:linear-gradient(90deg,#0a58d0,#1e90ff)">${BADGE.br}</div>${cover('26px 6px 6px 6px')}<div class="sheen"></div></div>`;
    default: return `<div class="f" style="background:#050506;border-radius:5px"><div class="band" style="height:28px;background:#000;justify-content:flex-start;padding-left:6px">${BADGE.k}</div>${cover('28px 6px 6px 6px')}<div class="sheen"></div></div>`;
  }
}
function media(era, it) {
  const label = `<div style="position:absolute;inset:23%;border-radius:50%;overflow:hidden;box-shadow:0 0 0 2px rgba(0,0,0,.2)">${posterHTML(it, false)}</div><div style="position:absolute;left:50%;top:50%;width:15%;height:15%;margin:-7.5%;border-radius:50%;background:#0a0a0c;box-shadow:0 0 0 5px rgba(255,255,255,.45)"></div>`;
  const disc = (size, bg) => ({ w: size, h: size, html: `<div style="position:absolute;inset:0;border-radius:50%;background:${bg};box-shadow:0 10px 40px rgba(0,0,0,.6),inset 0 0 0 1px rgba(255,255,255,.4)"></div>${label}` });
  switch (era) {
    case 'film': return { w: 320, h: 320, html: `<svg viewBox="0 0 320 320" width="320" height="320"><circle cx="160" cy="160" r="156" fill="#9a9aa0"/><circle cx="160" cy="160" r="150" fill="#3a2a1c"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="160" cy="160" r="${70 + i * 9}" fill="none" stroke="#2a1d12" stroke-width="1"/>`).join('')}<circle cx="160" cy="160" r="66" fill="#b4b4ba"/>${Array.from({ length: 6 }, (_, i) => { const a = i * Math.PI / 3; return `<circle cx="${160 + Math.cos(a) * 40}" cy="${160 + Math.sin(a) * 40}" r="16" fill="#1a1a1c"/>`; }).join('')}<circle cx="160" cy="160" r="12" fill="#2a2a2e"/></svg>` };
    case 'vhs': return { w: 188, h: 103, html: `<div style="position:absolute;inset:0;border-radius:5px;background:linear-gradient(#232326,#0e0e10);box-shadow:0 10px 30px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.12)"></div>
      <div style="position:absolute;left:18px;right:18px;top:8px;height:30px;background:#f4f1e8;border-radius:2px;padding:5px 8px;font:400 15px/1 'Ink Free','Segoe Print',cursive;color:#1c2a7a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.title)}</div>
      <div style="position:absolute;left:46px;width:96px;top:50px;height:34px;border-radius:3px;background:rgba(40,32,26,.85);box-shadow:inset 0 0 0 1px #000;overflow:hidden">${[22, 74].map(x => `<div style="position:absolute;left:${x - 15}px;top:2px;width:30px;height:30px;border-radius:50%;background:radial-gradient(circle,#eee 0 5px,#2a2018 6px 9px,#5a4636 10px)"></div>`).join('')}</div>` };
    case 'ld': return disc(300, 'conic-gradient(from 20deg,#c8c8d0,#ffb3b3,#fff1a8,#b3ffc0,#a8e6ff,#d4b3ff,#c8c8d0)');
    case 'dvd': return disc(240, 'conic-gradient(from 10deg,#d8d8dc,#f6f0ff,#b8c6d8,#f0e6d0,#cfd8e6,#e8d8f0,#d8d8dc)');
    case 'br': return disc(240, 'conic-gradient(from 10deg,#9fb2e0,#d8c8ff,#7f9ad8,#e0d0ff,#a8c0f0,#9fb2e0)');
    default: return disc(240, 'conic-gradient(from 10deg,#c8ccd8,#e8e0ff,#a0a8c0,#f0e8d8,#c0c8e0,#c8ccd8)');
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
  // spines either side of the chosen one, named after other titles from the same era
  let spines = '', x = 800 - d / 2 - 4, k = 0;
  const names = titles.filter(t => t !== it.title);
  const spine = (x0, i) => { const c = SPINE[era](), hh = era === 'vhs' ? h * (.93 + Math.random() * .07) : h; return `<div class="spine" style="left:${x0}px;top:${PL - hh}px;width:${d}px;height:${hh}px;background:${c.bg};color:${c.fg}${era === 'film' ? ';border-radius:3px' : ''}"><b style="${d < 30 ? 'font-size:10px' : ''}">${esc(names[i % Math.max(1, names.length)] || '')}</b></div>`; };
  while (x > -80) { x -= d + 4; spines += spine(x, k++); }
  x = 800 + d / 2 + 4;
  while (x < 1680) { spines += spine(x, k++); x += d + 4; }
  const m = media(era, it), under = era === 'vhs' || era === 'ld';
  const mediaEl = `<div class="media" style="left:${-m.w / 2}px;top:${-m.h / 2}px;width:${m.w}px;height:${m.h}px">${m.html}</div>`;
  const sp = SPINE[era]();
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
        <div class="s" style="width:${d}px;margin-left:${-d / 2}px;transform:rotateY(-90deg) translateZ(${w / 2}px);background:${sp.bg};color:${sp.fg}"><b style="writing-mode:vertical-rl;transform:rotate(180deg);font:700 ${d < 30 ? 11 : 14}px/1 Bahnschrift,sans-serif;letter-spacing:1px;text-transform:uppercase;white-space:nowrap;max-height:88%;overflow:hidden">${esc(it.title)}</b></div>
        ${front(era, it).replace('class="f" style="', `class="f" style="transform:translateZ(${d / 2}px);`)}
      </div>
      ${under ? '' : mediaEl}
    </div>
    <div class="cap"><div class="b">${BADGE[era]}</div><h2 class="t-${fam.type}">${esc(it.title)}</h2><p>${E.name} · ${it.year || ''}${ep ? ' · ' + epCode(ep) : ''}</p></div>
    <div class="black"><div><small>Now playing</small><h2 class="t-${fam.type}">${esc(it.title)}${ep ? ' <span style="opacity:.6">' + epCode(ep) + '</span>' : ''}</h2><p>${esc(note)}</p></div></div>
    <div class="hints skip"><span><kbd>Enter</kbd>Skip</span><span><kbd>Esc</kbd>Cancel</span></div>`;
  el.classList.add('on');
  const world = el.querySelector('.world'), scene = el.querySelector('.scene'), shelf = el.querySelector('.shelf'), box = el.querySelector('.box'),
    face = box.querySelector('.f'), med = el.querySelector('.media'), cap = el.querySelector('.cap'), black = el.querySelector('.black'),
    scr = el.querySelector('.scr'), intro = el.querySelector('.intro'), picEl = scr.querySelector('.pic'), disp = el.querySelector('.disp'),
    tray = el.querySelector('.tray'), dot = el.querySelector('.glowdot'), beam = el.querySelector('.beam'), band = el.querySelector('.track-band');
  let cam = { x: 800, y: 450, z: 1 };
  const camTo = (x, y, z, dur, ease = IO) => { const from = camT(cam); cam = { x, y, z }; return A(world, [{ transform: from }, { transform: camT(cam) }], dur, ease); };
  world.style.transform = camT(cam);

  const ps = PRESENT[era], ms = MEDIA_S[era], boxY = PL - h / 2;
  // a VHS sleeve holds its cassette on its side
  let boxT = bt(800, boxY, 90), medT = bt(800, 400, 0, era === 'vhs' ? 1.5 : under ? ms : ms * .92);
  box.style.transform = boxT; med.style.transform = medT;
  if (era === 'vhs') med.style.rotate = '90deg';
  const boxTo = (t, dur, ease = OUT, delay = 0) => { const a = A(box, [{ transform: boxT }, { transform: t }], dur, ease, delay); boxT = t; return a; };
  const medTo = (frames, dur, ease = OUT, delay = 0) => { const a = A(med, [{ transform: medT }, ...frames], dur, ease, delay); medT = frames[frames.length - 1].transform; return a; };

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
      medTo([{ transform: bt(800, 150, 0, ms) }], 800, OUT);
      A(med, [{ rotate: '0deg' }, { rotate: '40deg' }], 1900, IO);
      await step(800);
      boxTo(bt(800, 900, 0, ps, 18), 800, IN);
      A(box, [{ opacity: 1 }, { opacity: 0 }], 400, 'linear', 400);
      medTo([{ transform: bt(800, 400, 0, ms) }], 900, IO, 200);
    } else if (era === 'film') {
      A(face, [{ transform: `translateZ(${d / 2}px)` }, { transform: `translateZ(${d / 2 + 60}px) translateY(-520px) rotate(24deg)` }], 800, IN);
      A(med, [{ opacity: 0 }, { opacity: 1 }], 300, 'linear', 120);
      boxTo(bt(800, 900, 0, ps, 25), 800, IN, 500);
      medTo([{ transform: bt(800, 400, 0, ms) }, { transform: bt(800, 380, 0, ms * 1.05) }], 900, IO);
    } else {
      face.style.transformOrigin = 'left center';
      A(face, [{ transform: `translateZ(${d / 2}px) rotateY(0deg)` }, { transform: `translateZ(${d / 2}px) rotateY(-155deg)` }], 700, IO);
      A(med, [{ opacity: 0 }, { opacity: 1 }], 400, 'linear', 250);
      medTo([{ transform: bt(800, 400, 0, ms * .92) }, { transform: bt(800, 360, 0, ms, 12) }], 900, IO, 200);
      boxTo(bt(800, 900, 0, ps, 25), 800, IN, 600);
      A(box, [{ opacity: 1 }, { opacity: 0 }], 400, 'linear', 900);
    }
    await step(1100);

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
        medTo([{ transform: bt(scx, ly - 50, 0, lw / m.w * 1.04, 0) }], 1200, IO);
        await step(1250);
        medTo([{ transform: bt(scx, ly + 4, 0, lw / m.w * .98, 62) }], 520, IN);
        A(med, [{ clipPath: 'inset(0 0 0 0)', opacity: 1 }, { clipPath: 'inset(0 0 100% 0)', opacity: 1 }], 520, IN, 120);
        await step(700);
      } else if (E.tray) {
        const [tx, ty, tw, th] = E.tray;
        A(tray, [{ height: '0px' }, { height: th + 'px' }], 450, OUT, 500);
        medTo([{ transform: bt(tx + tw / 2, ty + th / 2, 0, tw * .9 / m.w, 0) }], 1150, IO);
        await step(1200);
        medTo([{ transform: bt(tx + tw / 2, ty + th / 2, 0, tw * .9 / m.w, 70) }], 300, OUT);
        await step(320);
        A(tray, [{ height: th + 'px' }, { height: '0px' }], 480, IO);
        medTo([{ transform: bt(tx + tw / 2, ty, 0, tw * .9 / m.w, 70) }], 480, IO);
        A(med, [{ opacity: 1 }, { opacity: 0 }], 300, 'linear', 200);
        await step(560);
      } else {
        medTo([{ transform: bt(scx, ly - 40, 0, lw / m.w * .95, 0) }], 1200, IO);
        await step(1250);
        medTo([{ transform: bt(scx, ly + 2, 0, lw / m.w * .95, 86) }], 500, IN);
        A(med, [{ opacity: 1 }, { opacity: 0 }], 250, 'linear', 300);
        await step(600);
      }
      // the machine answers
      if (disp) { disp.textContent = E.disp[6]; A(disp, [{ opacity: .25 }, { opacity: 1 }, { opacity: .5 }, { opacity: 1 }], 600, 'linear'); }
      if (dot) A(dot, [{ opacity: 0 }, { opacity: 1 }], 400, 'linear');
      await step(650);
    }

    // into the screen
    const z = Math.max(innerWidth / (sw * base()), innerHeight / (sh * base())) * 1.03;
    camTo(sx + sw / 2, sy + sh / 2, z, 1400, 'cubic-bezier(.7,0,.25,1)');
    A(scr, [{ opacity: 0 }, { opacity: 1 }], 300, 'linear', 300);
    A(intro, [{ opacity: 0 }, { opacity: 1 }], 200, 'linear', 300);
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

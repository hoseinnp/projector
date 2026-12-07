// What each era's box looks like: the front of the case and the spines on the shelf.
// The title's own poster is the printed art; the plastic, board and wear come from the replaceable
// drawings in ui/era/ (see ui/era/README.md), so the art can change without touching load.js.
import { BADGE } from './scenes.js';
import { FAM, famOf, art, esc, posterHTML } from './data.js';

// the same title always gets the same print, so a shelf doesn't reshuffle between plays
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const posterBg = (s, shade = .5) => s.poster ? `linear-gradient(rgba(0,0,0,${shade}),rgba(0,0,0,${shade})),url("${art(s.poster)}") 50% 50%/auto 100%` : '';

/** What a spine needs to know about a title: { title, year, acc, poster }. */
export const spineInfo = it => ({ title: it.title, year: it.year, acc: FAM[famOf(it)]?.acc || '#888', poster: it.poster || '' });

/**
 * One spine, as inline style and inner HTML, for a box `d` px thick.
 * Used for the neighbors on the shelf and the side of the box that comes out. `i` varies the print of repeats.
 */
export function spine(era, s, d, i = 0) {
  const h = hash(s.title + '/' + i), t = esc(s.title || ''), small = d < 30;
  const ink = (light, dark) => `background:${light ? '#ece6d8' : dark};color:${light ? '#17140f' : '#f3efe6'}`;
  switch (era) {
    case 'film': {
      // a can on edge: rolled metal, with a strip of paper tape carrying the title
      const tape = ['#efe6cf', '#e9d8a6', '#f2efe8', s.acc][h % 4];
      return { style: 'background:linear-gradient(90deg,#3a3a3e,#9c9ca2 30%,#c8c8ce 42%,#76767c 62%,#2e2e32);color:#1f1a12;border-radius:3px',
        html: `<i class="pk-tape" style="background:${tape}"><b>${t}</b></i>` };
    }
    case 'vhs': {
      // printed card sleeve: art or a solid house color, big title, the format mark at the foot
      const light = !s.poster && h % 3 === 0, dark = `color-mix(in srgb,${['#b8141f', '#16306b', s.acc, '#1b1b1d', s.acc][h % 5]} ${45 + h % 40}%,#0b0b0d)`;
      return { style: s.poster ? `background:${posterBg(s, .45)};color:#f3efe6` : ink(light, dark),
        html: `<small class="pk-y">${s.year || ''}</small><b class="pk-t" style="font-size:${Math.min(20, Math.round(d * .34))}px">${t}</b><small class="pk-f">VHS</small>` };
    }
    case 'ld': {
      const light = !s.poster && h % 2 === 0;
      return { style: s.poster ? `background:${posterBg(s, .55)};color:#f3efe6` : ink(light, '#0c0c0e'), html: `<b class="pk-t" style="font-size:9px">${t}</b>` };
    }
    case 'dvd':
      // the insert's spine, seen through the black case's clear sleeve
      return { style: `background:${posterBg(s, .62) || `color-mix(in srgb,${s.acc} ${8 + h % 22}%,#08080a)`};color:#f3efe6;box-shadow:inset 0 0 0 2px #0b0b0d`,
        html: `<small class="pk-h">DVD</small><b class="pk-t" style="font-size:${small ? 10 : 13}px">${t}</b>` };
    default: {
      // Blu-ray and 4K: the case's colored header with the format, then the insert
      const head = era === 'br' ? 'linear-gradient(90deg,#123a8a,#2f72e0 55%,#123a8a)' : 'linear-gradient(90deg,#000,#1c1c20 55%,#000)';
      return { style: `background:${posterBg(s, .62) || `color-mix(in srgb,${s.acc} ${8 + h % 22}%,#07070a)`};color:#f3efe6;box-shadow:inset 0 0 0 2px ${era === 'br' ? '#1d5fd6' : '#060607'}`,
        html: `<span class="pk-head" style="background:${head}"><small>${era === 'br' ? 'Blu-ray' : '4K UHD'}</small></span><b class="pk-t" style="font-size:${small ? 10 : 13}px">${t}</b>` };
    }
  }
}

/** The front of the box: the face that turns toward you. */
export function front(era, it) {
  const cover = r => `<div class="cover" style="inset:${r}">${posterHTML(it, false)}</div>`;
  const acc = FAM[famOf(it)]?.acc || '#888';
  switch (era) {
    case 'film': return `<div class="f" style="border-radius:50%;background:radial-gradient(circle at 38% 32%,#e4e4e8,#8a8a8f 45%,#4a4a4e 75%,#2a2a2e)">
      <div class="pk-art pk-film"></div>
      <div class="pk-label"><i style="background:${acc}"></i><b>${esc(it.title)}</b><span>35MM · ${it.year || ''} · REEL 1</span></div></div>`;
    case 'vhs': return `<div class="f" style="background:#111">${cover('0')}<div class="pk-grain"></div><div class="pk-print"></div>
      <div class="band" style="top:auto;bottom:10px;left:10px;right:auto;width:70px;height:30px">${BADGE.vhs}</div><div class="pk-art pk-vhs"></div><div class="sheen" style="opacity:.35"></div></div>`;
    case 'ld': return `<div class="f" style="background:#0a0a0c"><div class="band" style="height:40px;background:#050506">${BADGE.ld}</div>${cover('40px 0 0 0')}<div class="pk-grain"></div>
      <div class="pk-art pk-ld"></div><div class="sheen" style="opacity:.7"></div></div>`;
    case 'dvd': return `<div class="f" style="background:#0b0b0d;border-radius:5px"><div class="pk-insert" style="inset:6px 6px 6px 9px"><div class="band" style="height:26px;background:#000">${BADGE.dvd}</div>${cover('26px 0 0 0')}<div class="pk-grain"></div></div>
      <div class="pk-art pk-dvd"></div><div class="sheen" style="opacity:.6"></div></div>`;
    case 'br': return `<div class="f" style="background:#1d5fd6;border-radius:5px"><div class="pk-insert" style="inset:5px 5px 5px 8px"><div class="band" style="height:24px;background:linear-gradient(90deg,#0a58d0,#1e90ff)">${BADGE.br}</div>${cover('24px 0 0 0')}<div class="pk-grain"></div></div>
      <div class="pk-art pk-br"></div><div class="sheen" style="opacity:.6"></div></div>`;
    default: return `<div class="f" style="background:#060607;border-radius:5px"><div class="pk-insert" style="inset:5px 5px 5px 8px"><div class="band" style="height:26px;background:#000;justify-content:flex-start;padding-left:6px;box-shadow:0 1px 0 #8a8a90">${BADGE.k}</div>${cover('27px 0 0 0')}<div class="pk-grain"></div></div>
      <div class="pk-art pk-k"></div><div class="sheen" style="opacity:.6"></div></div>`;
  }
}

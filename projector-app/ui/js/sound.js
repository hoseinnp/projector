// Clicks and cuts are synthesized, run through a small hall. The film load also plays a short
// recording of a real projector (ui/print/projector.ogg).
const S = { ctx: null, on: true };
export const setSound = on => { S.on = on; if (S.out) S.out.gain.value = on ? .8 : 0; };

export function unlock() {
  if (S.ctx) return S.ctx.state === 'suspended' && S.ctx.resume();
  try {
    const C = new AudioContext(), comp = C.createDynamicsCompressor(), out = C.createGain(), rev = C.createConvolver(), send = C.createGain(), wet = C.createGain();
    comp.threshold.value = -20; comp.ratio.value = 3.5; out.gain.value = S.on ? .8 : 0; comp.connect(out); out.connect(C.destination);
    const n = Math.floor(C.sampleRate * 2.6), ir = C.createBuffer(2, n, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3) * Math.min(1, t * 60); } }
    rev.buffer = ir; wet.gain.value = .42; send.connect(rev); rev.connect(wet); wet.connect(comp);
    const nb = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    Object.assign(S, { ctx: C, comp, out, send, nb }); C.resume();
  } catch (e) { S.ctx = null; }
}
const live = () => S.ctx && S.ctx.state === 'running' && S.on;

function tone({ f = 440, f2 = 0, type = 'sine', dur = .4, gain = .1, a = .006, at = 0, lp = 0, lp2 = 0, q = .7, send = .3, det = 0, vib = 0 }) {
  if (!live()) return; const C = S.ctx, t0 = C.currentTime + at, o = C.createOscillator(), g = C.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur); if (det) o.detune.value = det;
  if (vib) { const l = C.createOscillator(), lg = C.createGain(); l.frequency.value = 5.4; lg.gain.value = f * vib; l.connect(lg); lg.connect(o.frequency); l.start(t0); l.stop(t0 + dur + .1); }
  let node = o; if (lp) { const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = q; fl.frequency.setValueAtTime(lp, t0); if (lp2) fl.frequency.exponentialRampToValueAtTime(lp2, t0 + Math.min(dur, 1.6)); o.connect(fl); node = fl; }
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + a); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  node.connect(g); g.connect(S.comp); if (send) { const s = C.createGain(); s.gain.value = send; g.connect(s); s.connect(S.send); }
  o.start(t0); o.stop(t0 + dur + .05);
}
function hiss({ dur = .1, f = 1000, f2 = 0, type = 'bandpass', q = 1, gain = .1, a = .004, at = 0, send = .2 }) {
  if (!live()) return; const C = S.ctx, t0 = C.currentTime + at, s = C.createBufferSource(), fl = C.createBiquadFilter(), g = C.createGain();
  s.buffer = S.nb; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t0); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + a); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  s.connect(fl); fl.connect(g); g.connect(S.comp); if (send) { const x = C.createGain(); x.gain.value = send; g.connect(x); x.connect(S.send); }
  s.start(t0, Math.random()); s.stop(t0 + dur + .03);
}
const clunk = (at, k = 1) => { hiss({ dur: .05, f: 900 * k, q: 2, gain: .3, at, send: .1 }); tone({ f: 120 * k, f2: 60 * k, dur: .16, gain: .3, at, send: .1 }); };
const motor = (at, dur, f = 140) => { tone({ f, f2: f * 1.04, type: 'sawtooth', dur, gain: .02, a: .08, at, lp: 600, send: .05 }); hiss({ dur, f: 1400, q: 4, gain: .02, a: .1, at, send: .05 }); };
const clips = {};
function clip(name, gain = .4) {
  if (!live()) return;
  const play = buf => {
    const C = S.ctx, s = C.createBufferSource(), g = C.createGain();
    s.buffer = buf; g.gain.value = gain; s.connect(g); g.connect(S.comp); s.start();
  };
  if (clips[name]) return play(clips[name]);
  if (clips[name + "P"]) return;
  clips[name + "P"] = fetch(new URL("../print/media/" + name + ".ogg", import.meta.url)).then(r => r.arrayBuffer()).then(b => S.ctx.decodeAudioData(b)).then(buf => { clips[name] = buf; play(buf); }).catch(() => {});
}
function projector() {
  if (!live()) return;
  const play = buf => {
    const C = S.ctx, s = C.createBufferSource(), g = C.createGain();
    s.buffer = buf; g.gain.value = .22; s.connect(g); g.connect(S.comp); s.start();
  };
  if (S.proj) return play(S.proj);
  if (S.projP) return;
  S.projP = fetch(new URL('../print/projector.ogg', import.meta.url)).then(r => r.arrayBuffer()).then(b => S.ctx.decodeAudioData(b)).then(buf => { S.proj = buf; play(buf); }).catch(() => {});
}

export const SFX = {
  tick() { tone({ f: 2600, f2: 2250, dur: .05, gain: .014, send: .1 }); },
  detent() { hiss({ dur: .018, f: 3200, q: 4, gain: .12, send: .1 }); tone({ f: 180, f2: 120, dur: .05, gain: .06, send: .05 }); },
  select() { [0, .055].forEach(at => hiss({ dur: .02, f: 1800, q: 3, gain: .22, at, send: .15 })); tone({ f: 92, f2: 46, dur: .18, gain: .22, send: .1 }); },
  back() { hiss({ dur: .02, f: 1400, q: 3, gain: .16, send: .1 }); tone({ f: 70, f2: 50, dur: .14, gain: .14, send: .1 }); },
  cut() { hiss({ dur: .55, f: 180, f2: 900, q: .6, gain: .06, a: .08, send: .7 }); tone({ f: 48, f2: 32, dur: .45, gain: .12, at: .12, send: .45 }); },
  cutBack() { hiss({ dur: .28, f: 220, f2: 700, q: .7, gain: .035, a: .04, send: .4 }); tone({ f: 42, f2: 34, dur: .22, gain: .05, at: .06, send: .25 }); },
  open() { [392, 523.25, 659.25].forEach((f, i) => tone({ f, dur: 1.2, gain: .02, a: .15, at: i * .06, send: .7 })); },
  done() { [659.25, 987.77].forEach((f, i) => tone({ f, dur: .7, gain: .03, at: i * .09, send: .5 })); },
  error() { tone({ f: 180, f2: 150, type: 'triangle', dur: .3, gain: .08, send: .2 }); },
  spin() { for (let i = 0; i < 18; i++) hiss({ dur: .02, f: 2200, q: 3, gain: .08, at: i * (.04 + i * .006), send: .1 }); },
  // the load sequence, one per machine
  shelf() { hiss({ dur: .5, f: 500, f2: 1600, q: .8, gain: .05, a: .2, send: .5 }); },
  shutter() { clip('shutter', .5); },
  pull() { hiss({ dur: .35, f: 700, f2: 300, type: 'lowpass', gain: .08, a: .02, send: .2 }); tone({ f: 200, f2: 120, dur: .12, gain: .05, at: .3 }); },
  load: {
    film(at = 0) { // a real projector under a few synthesized sprocket ticks
      projector();
      for (let i = 0; i < 16; i++) { const t = at + .3 + i * .14; hiss({ dur: .016, f: 2400, q: 5, gain: .03, at: t, send: .1 }); }
    },
    vhs(at = 0) { // flap, cassette pulled in, drum spin up, play
      clip('latch', .55); clunk(at, .8); motor(at + .25, 1.4, 120); clunk(at + 1.0, 1.2); tone({ f: 60, f2: 240, type: 'sawtooth', dur: 1.4, gain: .025, at: at + .9, lp: 500, send: .1 }); hiss({ dur: 1.4, f: 5000, q: .5, gain: .015, at: at + 1.6, send: .2 });
    },
    ld(at = 0) { clip('latch', .4); motor(at, .9, 100); clunk(at + .9, .7); tone({ f: 40, f2: 380, type: 'triangle', dur: 2.4, gain: .04, at: at + 1.1, lp: 900, send: .2 }); hiss({ dur: 2, f: 3000, f2: 7000, q: 2, gain: .01, at: at + 1.4, send: .3 }); },
    dvd(at = 0) { clip('latch', .4); motor(at, .7, 130); clunk(at + .7); tone({ f: 80, f2: 900, type: 'triangle', dur: 1.6, gain: .025, at: at + .9, lp: 1400, send: .2 }); hiss({ dur: .05, f: 2400, q: 6, gain: .05, at: at + 2.1 }); },
    br(at = 0) { clip('latch', .4); motor(at, .6, 150); clunk(at + .6, 1.1); tone({ f: 120, f2: 1400, dur: 1.3, gain: .02, at: at + .8, lp: 3000, send: .3 }); [523.25, 783.99].forEach((f, i) => tone({ f, dur: 1, gain: .02, at: at + 1.9 + i * .08, send: .7 })); },
    k(at = 0) { clip('latch', .4); motor(at, .6, 160); clunk(at + .6, 1.2); tone({ f: 140, f2: 1800, dur: 1.2, gain: .02, at: at + .8, lp: 3600, send: .3 }); [392, 587.33, 880].forEach((f, i) => tone({ f, dur: 1.6, gain: .022, at: at + 1.9 + i * .09, send: .8 })); },
  },
  screen: {
    film() { for (let i = 0; i < 6; i++) tone({ f: 1000, dur: .06, gain: .03, at: i * .28 + .05, send: .2 }); },
    vhs() { hiss({ dur: 1.2, f: 4000, q: .3, gain: .03, send: .1 }); tone({ f: 15734 / 4, dur: 1.2, gain: .002 }); },
    ld() { tone({ f: 880, dur: .1, gain: .02 }); },
    dvd() { tone({ f: 523.25, dur: .3, gain: .02, send: .4 }); },
    br() { tone({ f: 60, f2: 30, dur: 1.4, gain: .18, send: .6 }); },
    k() { tone({ f: 50, f2: 28, dur: 1.8, gain: .22, send: .7 }); hiss({ dur: 1.2, f: 200, f2: 4000, q: .5, gain: .04, a: .5, send: .7 }); },
  },
};

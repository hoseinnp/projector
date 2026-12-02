// Era rooms (the backgrounds picked on the picker page) and era-true format badges.
// Every scene is drawn on a 1600x900 canvas; ERA gives the screen, slot and display
// positions on that canvas so the load sequence can line up with the drawing.

let seed = 1;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const R = (a, b) => a + (b - a) * rnd();
const pick = a => a[Math.floor(rnd() * a.length)];
const f = n => n.toFixed(1);
const lg = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
const wrap = (p, defs, body) => `<svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true"><defs>${[4, 14, 40, 90].map(s => `<filter id="${p}b${s}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${s}"/></filter>`).join('')}<radialGradient id="${p}v" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>${defs}</defs>${body}<rect width="1600" height="900" fill="url(#${p}v)"/></svg>`;
const glow = (p, cx, cy, rx, ry, c, o = .6, b = 90) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c}" opacity="${o}" filter="url(#${p}b${b})"/>`;
const beam = (p, pts, c, o = .18, b = 14) => `<polygon points="${pts}" fill="${c}" opacity="${o}" filter="url(#${p}b${b})"/>`;
const car = (x, y, k, c) => `<path d="M${x} ${y}h${150 * k}q${18 * k} 0 ${22 * k} -${20 * k}l${-8 * k} -${16 * k}q${-30 * k} -${8 * k} -${50 * k} -${10 * k}l${-26 * k} -${26 * k}h${-60 * k}l${-24 * k} ${26 * k}q${-20 * k} 2 ${-30 * k} ${14 * k}z" fill="${c}"/>`;

const SC = {
  film() {
    seed = 52; const p = 'sf';
    let cars = ''; for (let i = 0; i < 9; i++) cars += car(-40 + i * 190, 760, 1, '#2a1f2e'); for (let i = 0; i < 7; i++) cars += car(-120 + i * 270, 890, 1.45, '#1a1220');
    let posts = ''; for (let i = 0; i < 10; i++) posts += `<rect x="${110 + i * 170}" y="690" width="4" height="70" fill="#1a1420"/><rect x="${103 + i * 170}" y="684" width="18" height="12" rx="3" fill="#1a1420"/>`;
    return wrap(p, lg(p + 'sk', [[0, '#1d1640'], [.55, '#7a3a6a'], [.8, '#e9774a'], [1, '#f7c36a']]) + lg(p + 'sc', [[0, '#f6efe6'], [1, '#e8d8c8']]),
      `<rect width="1600" height="640" fill="url(#${p}sk)"/>${glow(p, 300, 620, 260, 90, '#ffd38a', .6)}<rect y="610" width="1600" height="290" fill="#120c14"/>
      <rect x="560" y="610" width="14" height="120" fill="#120c14"/><rect x="1026" y="610" width="14" height="120" fill="#120c14"/>
      <rect x="500" y="160" width="600" height="320" fill="url(#${p}sc)"/>${glow(p, 800, 320, 340, 190, '#fff6e8', .3, 40)}
      ${beam(p, '1560,800 1580,780 1100,160 1100,480', '#fff2dc', .1, 40)}${posts}${cars}`);
  },
  vhs() {
    seed = 62; const p = 'sv';
    let wood = ''; for (let x = 0; x < 1600; x += 58) wood += `<rect x="${x}" y="0" width="58" height="760" fill="${pick(['#3b2414', '#35200f', '#41281a'])}"/><line x1="${x}" y1="0" x2="${x}" y2="760" stroke="#1d1007" stroke-width="3"/>`;
    let scan = ''; for (let y = 214; y < 450; y += 6) scan += `<line x1="628" y1="${y}" x2="972" y2="${y}" stroke="#000" stroke-opacity=".18" stroke-width="2"/>`;
    let shag = ''; for (let i = 0; i < 500; i++) shag += `<circle cx="${f(R(0, 1600))}" cy="${f(R(762, 900))}" r="${f(R(1, 3))}" fill="#7a4a22" opacity="${f(R(.2, .6))}"/>`;
    return wrap(p, lg(p + 's', [[0, '#5277d0'], [1, '#1c2c5e']]),
      `${wood}${glow(p, 800, 330, 420, 240, '#4f78ff', .42)}${glow(p, 1340, 300, 160, 220, '#ffb45a', .45)}
      <polygon points="1290,180 1390,180 1420,280 1260,280" fill="#e8b06a"/><rect x="1336" y="280" width="8" height="300" fill="#2a1a0c"/>
      <rect x="0" y="760" width="1600" height="140" fill="#4a2a12"/>${shag}
      <rect x="520" y="470" width="560" height="300" fill="#4a2c16"/><rect x="520" y="470" width="560" height="10" fill="#7a5030"/><rect x="560" y="600" width="480" height="150" fill="#2a170b"/>
      <rect x="585" y="170" width="430" height="310" rx="34" fill="#1a1a1b"/><rect x="622" y="206" width="356" height="248" rx="42" fill="url(#${p}s)"/>${scan}${glow(p, 800, 330, 150, 90, '#c9dcff', .35, 40)}
      <rect x="640" y="630" width="320" height="56" rx="4" fill="#151516"/><rect x="660" y="648" width="150" height="10" rx="2" fill="#050505"/>`);
  },
  ld() {
    seed = 71; const p = 'sl';
    const comp = (y, h, disp) => `<rect x="500" y="${y}" width="600" height="${h}" rx="4" fill="url(#${p}m)"/><rect x="520" y="${y + h * .3}" width="140" height="${h * .4}" rx="3" fill="#120d08"/><rect x="528" y="${y + h * .38}" width="124" height="${h * .24}" fill="${disp}" opacity=".85"/>${[0, 1, 2].map(i => `<circle cx="${960 + i * 44}" cy="${y + h / 2}" r="${h * .22}" fill="#9a958c" stroke="#5c5850" stroke-width="2"/>`).join('')}`;
    return wrap(p, lg(p + 'w', [[0, '#21160e'], [1, '#0c0805']]) + lg(p + 'm', [[0, '#d8d4cc'], [1, '#8f8a82']]) + lg(p + 'a', [[0, '#e3b04b'], [1, '#7a2e52']], 1, 1),
      `<rect width="1600" height="900" fill="url(#${p}w)"/>${glow(p, 220, 180, 260, 220, '#ffb45a', .5)}<polygon points="160,120 280,120 310,210 130,210" fill="#e6b070"/>
      <rect x="560" y="88" width="480" height="214" rx="18" fill="#2a1d14"/><rect x="560" y="88" width="480" height="8" rx="4" fill="#4a3424"/><rect x="590" y="112" width="360" height="170" rx="18" fill="#0d1420"/>${glow(p, 770, 197, 160, 70, '#6f8fc8', .25, 40)}
      ${[140, 180, 220].map(y => `<circle cx="995" cy="${y}" r="11" fill="#8a7a66" stroke="#3a2a1c" stroke-width="3"/>`).join('')}
      <rect x="470" y="300" width="660" height="540" fill="#3a2414"/><rect x="470" y="300" width="660" height="10" fill="#6a4426"/>
      ${comp(330, 80, '#ffb547')}${comp(430, 70, '#7fd4ff')}${comp(520, 64, '#ffb547')}
      <rect x="500" y="610" width="600" height="90" rx="4" fill="url(#${p}m)"/><rect x="530" y="640" width="380" height="8" rx="3" fill="#2a2722"/><rect x="940" y="636" width="130" height="28" fill="#0b1830"/>
      <g transform="rotate(-7 300 620)"><rect x="160" y="470" width="290" height="290" fill="url(#${p}a)"/><rect x="180" y="490" width="250" height="160" fill="#000" opacity=".25"/></g>
      <rect x="0" y="840" width="1600" height="60" fill="#0a0604"/>`);
  },
  dvd() {
    seed = 81; const p = 'sd';
    const tower = x => `<rect x="${x}" y="300" width="120" height="480" rx="8" fill="#0b0c10"/>${[370, 470, 570, 680].map(y => `<circle cx="${x + 60}" cy="${y}" r="${y > 600 ? 40 : 28}" fill="#16181e" stroke="#262a33" stroke-width="4"/>`).join('')}`;
    return wrap(p, lg(p + 's', [[0, '#0e2f8a'], [1, '#071a52']]), `<rect width="1600" height="900" fill="#060912"/>${glow(p, 800, 380, 560, 300, '#2a5cff', .38)}
      <rect x="420" y="150" width="760" height="440" rx="12" fill="#0a0a0c"/><rect x="440" y="168" width="720" height="404" fill="url(#${p}s)"/>
      ${tower(220)}${tower(1260)}<rect x="400" y="690" width="800" height="90" rx="6" fill="#0d0e12"/><rect x="560" y="710" width="300" height="34" rx="4" fill="#15161b"/><rect x="580" y="725" width="140" height="5" fill="#050506"/>
      ${[0, 1, 2].map(i => `<circle cx="${780 + i * 18}" cy="727" r="4" fill="#3f8cff"/>`).join('')}<rect x="0" y="780" width="1600" height="120" fill="#04060c"/>`);
  },
  br() {
    seed = 91; const p = 'sb';
    return wrap(p, lg(p + 'i', [[0, '#1d3b74'], [.6, '#e07a3a'], [1, '#2a1430']], 1, 1), `<rect width="1600" height="900" fill="#0a0c10"/>${glow(p, 800, 380, 620, 330, '#1d6bff', .4)}
      <rect x="350" y="140" width="900" height="500" rx="6" fill="#030406"/><rect x="362" y="152" width="876" height="476" fill="url(#${p}i)" opacity=".5"/>
      <rect x="280" y="700" width="1040" height="64" rx="4" fill="#111318"/><rect x="700" y="712" width="200" height="22" rx="4" fill="#07080a"/><rect x="720" y="722" width="110" height="3" fill="#1b1d22"/><circle cx="870" cy="723" r="7" fill="none" stroke="#3f8cff" stroke-width="2.5"/>
      <path d="M100 900 Q 120 800 260 800 H 1340 Q 1480 800 1500 900 Z" fill="#050608"/><rect x="180" y="770" width="1240" height="40" rx="20" fill="#07080b"/>`);
  },
  k() {
    seed = 101; const p = 'sk';
    let sl = ''; for (let x = 0; x < 250; x += 22) sl += `<rect x="${x}" y="0" width="14" height="900" fill="#100f13"/><rect x="${1600 - x - 14}" y="0" width="14" height="900" fill="#100f13"/>`;
    const chair = x => `<path d="M${x} 900 V 770 q 0 -40 40 -40 h 200 q 40 0 40 40 V 900 z" fill="#0d0b0f"/><rect x="${x + 10}" y="730" width="260" height="4" rx="2" fill="#ff9a4a" opacity=".45"/>`;
    return wrap(p, lg(p + 'i', [[0, '#2a1650'], [.5, '#ff7a2f'], [.62, '#ffcf6b'], [.63, '#1a0f20'], [1, '#07050a']]), `<rect width="1600" height="900" fill="#050507"/>${sl}${glow(p, 800, 400, 560, 280, '#ff8a3d', .25)}
      <rect x="300" y="120" width="1000" height="562" fill="#000"/><rect x="306" y="126" width="988" height="550" fill="url(#${p}i)"/>${glow(p, 800, 470, 90, 60, '#fff1c8', .9, 14)}
      <rect x="600" y="688" width="400" height="38" rx="4" fill="#0b0a0d"/><rect x="680" y="694" width="240" height="24" rx="3" fill="#141317"/><rect x="700" y="704" width="140" height="3" fill="#050506"/><circle cx="900" cy="706" r="3" fill="#f3efe6"/>
      ${chair(360)}${chair(660)}${chair(960)}`);
  },
};
const cache = {};
export const sceneSVG = era => cache[era] || (cache[era] = SC[era]());

// screen: where the picture appears; slot: where media goes in; tray: tray-loading players; disp: the player's own display
export const ERA = {
  film: { name: 'Film reel', years: 'before 1977', machine: 'projector', box: { w: 300, h: 300, d: 46 }, screen: [500, 160, 600, 320, 0], booth: [1540, 790], shelfY: 760 },
  vhs: { name: 'VHS', years: '1977 to 1997', machine: 'VCR', box: { w: 200, h: 350, d: 62 }, screen: [622, 206, 356, 248, 42], slot: [660, 648, 150, 10], disp: [846, 643, 108, 32, '#63ff7a', '12:00', 'PLAY'], shelfY: 760 },
  ld: { name: 'LaserDisc', years: '1980 to 1990', machine: 'LaserDisc player', box: { w: 330, h: 330, d: 20 }, screen: [590, 112, 360, 170, 18], slot: [530, 640, 380, 8], tray: [556, 648, 328, 58], disp: [940, 636, 130, 28, '#7fd4ff', 'CHAP 01', 'PLAY'], shelfY: 860 },
  dvd: { name: 'DVD', years: '1997 to 2006', machine: 'DVD player', box: { w: 200, h: 280, d: 22 }, screen: [440, 168, 720, 404, 0], slot: [580, 725, 140, 5], tray: [584, 730, 132, 30], shelfY: 860 },
  br: { name: 'Blu-ray', years: '2006 to 2015', machine: 'Blu-ray player', box: { w: 200, h: 250, d: 20 }, screen: [362, 152, 876, 476, 0], slot: [720, 722, 110, 3], ring: [870, 723], shelfY: 860 },
  k: { name: '4K UHD', years: '2016 on', machine: '4K player', box: { w: 200, h: 250, d: 20 }, screen: [306, 126, 988, 550, 0], slot: [700, 704, 140, 3], tray: [704, 707, 132, 24], led: [900, 706], shelfY: 860 },
};

export function eraOf(item, laserdisc) {
  const y = item.year || 0;
  if (!y) return item.resolution === '2160p' ? 'k' : 'br';
  if (y < 1977) return 'film';
  if (laserdisc && y >= 1980 && y <= 1990) return 'ld';
  if (y < 1997) return 'vhs';
  if (y < 2006) return 'dvd';
  if (y < 2016) return 'br';
  return 'k';
}

const AF = 'font-family="Bahnschrift,\'Segoe UI\',sans-serif"';
const bsv = (body, defs = '') => `<svg viewBox="0 0 260 110" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
export const BADGE = {
  film: bsv(`<rect x="18" y="24" width="224" height="62" fill="#0c0b0a" stroke="#c9a35a" stroke-width="2"/>${Array.from({ length: 14 }, (_, i) => `<rect x="${26 + i * 15.5}" y="29" width="8" height="7" rx="1" fill="#c9a35a" opacity=".85"/><rect x="${26 + i * 15.5}" y="74" width="8" height="7" rx="1" fill="#c9a35a" opacity=".85"/>`).join('')}<text x="130" y="64" text-anchor="middle" font-family="'Cascadia Mono',Consolas,monospace" font-weight="600" font-size="24" letter-spacing="3" fill="#f1d79a">35 MM</text>`),
  vhs: bsv(`${['#e63946', '#f4a261', '#e9c46a'].map((c, i) => `<polygon points="${24 + i * 6},${34 + i * 16} ${74 + i * 6},${34 + i * 16} ${66 + i * 6},${46 + i * 16} ${16 + i * 6},${46 + i * 16}" fill="${c}"/>`).join('')}<text x="92" y="74" ${AF} font-weight="700" font-size="56" fill="#fff" transform="skewX(-12) translate(16 0)">VHS</text>`),
  ld: bsv(`${['#ff5f6d', '#ffc371', '#7cff6b', '#47c6ff', '#a17cff'].map((c, i) => `<circle cx="56" cy="55" r="${38 - i * 5}" fill="none" stroke="${c}" stroke-width="4.5" opacity=".9"/>`).join('')}<circle cx="56" cy="55" r="7" fill="#17161b"/><text x="104" y="62" ${AF} font-weight="300" font-size="17" letter-spacing="2" fill="#e8e8f0">LASERDISC</text>`),
  dvd: bsv(`<text x="130" y="66" text-anchor="middle" ${AF} font-weight="700" font-size="58" fill="url(#bsd)">DVD</text><ellipse cx="130" cy="84" rx="76" ry="10" fill="none" stroke="#e6e6e6" stroke-width="3"/><ellipse cx="130" cy="84" rx="12" ry="3" fill="#e6e6e6"/>`, lg('bsd', [[0, '#ffffff'], [1, '#9a9aa2']])),
  br: bsv(`<rect x="12" y="30" width="236" height="50" rx="25" fill="url(#bsb)"/><circle cx="42" cy="55" r="15" fill="none" stroke="#fff" stroke-width="3"/><circle cx="42" cy="55" r="3.5" fill="#fff"/><text x="68" y="64" ${AF} font-weight="700" font-size="24" letter-spacing="1" fill="#fff">BLU-RAY</text><text x="190" y="63" ${AF} font-weight="400" font-size="12" letter-spacing="2" fill="#cfe4ff">DISC</text>`, lg('bsb', [[0, '#0a58d0'], [1, '#1e90ff']], 1, 0)),
  k: bsv(`<rect x="12" y="20" width="236" height="70" rx="6" fill="#0b0b0c" stroke="#3a3a3e"/><text x="28" y="76" ${AF} font-weight="700" font-size="52" fill="url(#bs4)">4K</text><text x="122" y="62" ${AF} font-weight="300" font-size="16" letter-spacing="3" fill="#dcdcdc">ULTRA HD</text><rect x="122" y="70" width="110" height="1.5" fill="#6a6a70"/>`, lg('bs4', [[0, '#ffffff'], [.5, '#9a9aa2'], [1, '#e8e8ee']])),
};

export const GATE = `<svg viewBox="100 24 100 112" aria-hidden="true"><defs><linearGradient id="gate-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f6fd8"/><stop offset="1" stop-color="#ffb547"/></linearGradient></defs><rect x="124" y="38" width="52" height="84" fill="url(#gate-g)"/><rect x="105" y="28" width="90" height="104" rx="5" fill="none" stroke="currentColor" stroke-width="5"/>${Array.from({ length: 6 }, (_, i) => `<rect x="111" y="${38 + i * 15}" width="6" height="9" rx="1.5" fill="currentColor"/><rect x="183" y="${38 + i * 15}" width="6" height="9" rx="1.5" fill="currentColor"/>`).join('')}</svg>`;

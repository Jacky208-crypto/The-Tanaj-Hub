// The pictures in Tehom's sea. Each one is painted once, pixel by pixel, onto a
// small canvas of its own; ocean.js then only has to copy them.

// The same "random" numbers every time.
export const noise = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  draw((x, y, color, pw = 1, ph = 1) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), pw, ph); });
  return canvas;
}

// A dark line around the shape. The result is 1 pixel bigger on every side.
function outline(source, color) {
  const w = source.width + 2;
  const h = source.height + 2;
  return paint(w, h, (dot) => {
    const { data } = source.getContext('2d').getImageData(0, 0, source.width, source.height);
    const full = (x, y) => x >= 0 && y >= 0 && x < source.width && y < source.height && data[(y * source.width + x) * 4 + 3] > 0;
    for (let y = -1; y <= source.height; y++) {
      for (let x = -1; x <= source.width; x++) {
        if (full(x, y)) {
          const i = (y * source.width + x) * 4;
          dot(x + 1, y + 1, `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`);
        } else if (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1)) dot(x + 1, y + 1, color);
      }
    }
  });
}

// Rows of characters, one per pixel; '.' is empty.
const fromRows = (rows, colors) => paint(Math.max(...rows.map((r) => r.length)), rows.length, (dot) => {
  rows.forEach((row, y) => [...row].forEach((k, x) => { if (colors[k]) dot(x, y, colors[k]); }));
});

// Two-tone shading without smooth gradients: a checkerboard where they meet.
const dither = (x, y, f) => f > 0.62 || (f > 0.38 && (x + y) % 2 === 0);

// ---- The diver: a dove (yonah) in a brass helmet ----

const DOVE = {
  w: '#ffffff', s: '#cfdcec', d: '#93a8c4', b: '#e0a63a', B: '#9c6420', y: '#ffe08a',
  g: '#9fe6ee', e: '#18213a', o: '#ff9a4d', p: '#ffc2c8',
};
const DOVE_BODY = [
  '..................bbbbb.....',
  '................bbyyybbb....',
  '...............byyggggbbb...',
  '..............byggwwwwggbB..',
  '..............bygwwwwwwggB..',
  '.............bygwwwweewggbB.',
  '.............bygwwwweewogbB.',
  'ww...........bygwwwwwwoooBB.',
  'swww.........bbgwwwwppwogbB.',
  '.swwww....wwwwbbgwwwwwggbB..',
  's.sswwwwwwwwwwwBbbgggbbBB...',
  'swwwwwwwwwwwwwwwBBbbbBBB....',
  '.sswwwwwwwwwwwwwwwBBBww.....',
  '...sswwwwwwwwwwwwwwwwwww....',
  '.....sswwwwwwwwwwwwwwwws....',
  '......dsswwwwwwwwwwwwws.....',
  '.......ddssswwwwwwwsss......',
  '.........dddsssssssd........',
  '.............o...o..........',
  '............ooo.ooo.........',
];
const WINGS = [
  ['.ss........', '.swss......', '..swwss....', '...swwwss..', '....sswwwss', '......sssss'],
  ['...........', '...........', 'ssssssss...', 'swwwwwwwss.', '.sswwwwwwss', '...sssssss.'],
  ['...........', '...........', '...........', '.sssssssss.', '..swwwwwwss', '..swwwwwss.', '...swwwss..', '....dssd...', '.....dd....'],
];
export const DOVE_SIZE = [30, 22];

// What a streak earns. `at` is where it sits on the dove.
const GEAR = {
  olive: { at: [22, 8], rows: ['....l.l', 'nnnnnln', '..l.l..', '.l.l...'], colors: { l: '#7fc25a', n: '#6d5a2c' } },
  coat: { at: [10, 11], rows: ['rryyggbbppr..', '.rryyggbbppr.', '...yyggbbpp..', '..rry........', '..ryy........', '.rry.........'], colors: { r: '#e0455a', y: '#ffd152', g: '#4fbf78', b: '#4a8fe8', p: '#a566d6' } },
  turban: { at: [14, -4], rows: ['....wwwww...', '..wwwswwwww.', '.wwswwwswwww', '.gggggggggg.', '..wswwwsww..'], colors: { w: '#ffffff', s: '#c6d3e6', g: '#ffcf45' } },
  helmet: { at: [14, -6], rows: ['.....rrrr...', '...rrrrrrr..', '....cccc....', '..ccCcccCc..', '.ccCccccCcc.', '.CCCCCCCCCC.', '.Cc......cC.'], colors: { r: '#d8374a', c: '#d98a4a', C: '#8c4a22' } },
  crown: { at: [14, -5], rows: ['.y...y...y..', '.yy.yry.yy..', '.yyyyyyyyy..', '.yryygyyry..', '.oooooooooo.'], colors: { y: '#ffd84d', o: '#d49a22', r: '#ff5470', g: '#4fe0c0' } },
};
const HEADROOM = 6;

function dove(frame, gear) {
  const extra = GEAR[gear];
  return outline(paint(DOVE_SIZE[0], DOVE_SIZE[1] + HEADROOM, (dot) => {
    const put = (rows, colors, x0, y0) => rows.forEach((row, y) => [...row].forEach((k, x) => { if (colors[k]) dot(x0 + x, y0 + HEADROOM + y, colors[k]); }));
    put(DOVE_BODY, DOVE, 0, 0);
    if (gear === 'coat') put(extra.rows, extra.colors, ...extra.at);
    put(WINGS[frame], DOVE, 3, 8 - (frame === 0 ? 2 : 0));
    if (extra && gear !== 'coat') put(extra.rows, extra.colors, ...extra.at);
  }), '#14203a');
}

// ---- Above the water ----

const SHIP = [
  '..................mm..................',
  '..................mrrr................',
  '..................mrr.................',
  '......nnnnnnnnnnnnnnnnnnnnnnnnn.......',
  '.......cccrrrcccrrrcccrrrcccrr........',
  '.......cccrrrcccrrrcccrrrcccrr........',
  '.......cccrrrcccrrrcccrrrcccrrr.......',
  '........ccrrrcccrrrcccrrrcccrrr.......',
  '........ccrrrcccrrrcccrrrcccrrr.......',
  '........CCRRRCCCRRRCCCRRRCCCRRR.......',
  '.......CCCRRRCCCRRRCCCRRRCCCRR........',
  '..................mm..................',
  '..h...............mm...............h..',
  '.hh...............mm...............hh.',
  '.hhh..............mm..............hhh.',
  '.hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh.',
  '..hyyhyyhyyhyyhyyhyyhyyhyyhyyhyyhyyh..',
  '..hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh..',
  '...HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH...',
  '....HHHHHHHHHHHHHHHHHHHHHHHHHHHHHH....',
  '......HHHHHHHHHHHHHHHHHHHHHHHHHH......',
];

// Yafo, the port Yonah sailed from, on its hill.
const yafo = () => paint(150, 54, (dot) => {
  const hill = (x) => 8 + 22 * Math.sin((Math.PI * Math.min(150, x + 14)) / 178) ** 1.4;
  const house = (x, w, h, k) => {
    const base = 54 - Math.round(hill(x + w / 2)) + 5;
    const wall = ['#f0d3a2', '#e6bf8a', '#f7e2b8'][k % 3];
    dot(x, base - h, wall, w, h);
    dot(x + w - Math.ceil(w / 3), base - h, 'rgba(120,70,60,0.28)', Math.ceil(w / 3), h);
    dot(x, base - h, '#fff1cf', w, 1);
    if (k % 4 === 1) for (let r = 0; r < 4; r++) dot(x + 1 + r, base - h - 1 - r, r > 1 ? '#8fd0cf' : '#5fa9b2', w - 2 - r * 2);
    for (let wx = x + 2; wx < x + w - 2; wx += 4) for (let wy = base - h + 3; wy < base - 3; wy += 5) dot(wx, wy, noise(wx * 3 + wy) > 0.45 ? '#6a3f4c' : '#ffc95e', 2, 2);
  };
  for (let i = 0; i < 13; i++) house(12 + i * 10, 10 + Math.floor(noise(i) * 4), 13 + Math.floor(noise(i + 30) * 11), i);
  for (let x = 0; x < 150; x++) {
    const h = Math.round(hill(x));
    for (let y = 0; y < h; y++) dot(x, 54 - h + y, y < 2 ? '#9fae62' : dither(x, y, y / 16) ? '#a5714f' : '#c18f5f');
  }
  for (let i = 0; i < 10; i++) house(8 + i * 13, 9 + Math.floor(noise(i + 60) * 4), 7 + Math.floor(noise(i + 90) * 5), i + 2);
  for (const [x, y] of [[6, 41], [70, 21], [138, 36]]) {
    dot(x, y - 11, '#7a4c34', 1, 12);
    for (const [px, py] of [[-4, -10], [-3, -11], [-2, -12], [-1, -12], [0, -12], [1, -12], [2, -12], [3, -11], [4, -10], [-3, -13], [3, -13], [-4, -12], [4, -12]]) dot(x + px, y + py, '#3f7d4d', 1, 2);
  }
});

const cloud = (k) => paint(46, 14, (dot) => {
  for (let i = 0; i < 6; i++) {
    const r = 3 + Math.floor(noise(i + k * 9) * 4);
    for (let y = -r; y <= 0; y++) {
      const half = Math.round(Math.sqrt(r * r - y * y) * 1.5);
      dot(9 + i * 5 - half, 11 + y, y < -r / 2 ? '#fffaf0' : '#ffe3cf', half * 2, 1);
    }
  }
  dot(3, 12, '#f3c1b5', 38, 1);
});

// ---- Fish and other animals. All of them look to the right. ----

const FISH = [
  { rows: ['....aaa....', 'a..aAAAaa..', 'aaaAAAAAewa', 'aaaaAAAAAAa', 'a..bbbbbb..', '....bbb....'], colors: { a: '#ff9d3f', A: '#ffc15c', b: '#ffe6a6', e: '#1a1830', w: '#ffffff' } },
  { rows: ['......aa...', 'a...aaaaa..', 'aa.aAaAaAe.', 'aaaaAaAaAaa', 'a...aAaAa..', '......bb...'], colors: { a: '#3b6fe0', A: '#ffe25e', b: '#3b6fe0', e: '#0d1026' } },
  { rows: ['a..aaaa..', 'aaaAAAAe.', 'aaabbbbbb', 'a..bbbb..'], colors: { a: '#e6558c', A: '#ff86ae', b: '#ffd0dc', e: '#1a1030' } },
  { rows: ['a.aaaaa.', 'aabbbbea', 'a.bbbbb.'], colors: { a: '#4fb3c8', b: '#b9eef0', e: '#0f2338' } },
];
const TURTLE = [
  '.........gggggg.........',
  '.......ggGgggGggg.......',
  '......gGggGGggGggg.ttt..',
  '.....ggggGggggGgggttttt.',
  't....gGGgggGGgggGgttett.',
  'tt.ttggggggggggggttttttt',
  '.ttttssssssssssssstttt..',
  '....tttsssssssstt.......',
  '...tttt......tttt.......',
  '..ttt.........tttt......',
  '................tt......',
];
const ANGLER = [
  '..............nnn...',
  '............nn...n..',
  '...........n.....L..',
  '......aaaaan....LLL.',
  '....aaaaaaaaaa...L..',
  'a..aaAaaaaaaaeea....',
  'aa.aaaAAaaaaaeeaa...',
  'aaaaaaaaaaaaaaaawaw.',
  'aaaaaAAaaaaaammmmm..',
  'aa.aaaaaaaaaammmwmw.',
  'a...aaaAAaaaaaaaaa..',
  '......aaaaaaaaaa....',
  '........aa..aa......',
];
const OCTOPUS = [
  '......ooooo........', '....oooOOooo.......', '...ooOOooooooo.....', '...ooooooooooo.....', '...ooowwoowwoo.....', '...ooowkoowkoo.....',
  '....ooooooooo......', '...ooooooooooo.....', '..ooPooPooPoooo....', '.ooo.oo.oo.oo.oo...', 'oo...oo.oo..oo.oo..', 'o...oo..oo...oo.oo.', 'oo.oo....oo...o..o.', '.oo.......oo.oo....',
];

// The great fish of Yonah, looking right. `glow`: somebody inside has a lamp.
const greatFish = () => outline(paint(170, 64, (dot) => {
  const mid = 33;
  for (let x = 20; x < 170; x++) {
    const f = (x - 20) / 150;
    const up = 24 * Math.min(1, f * 2.1 + 0.12) ** 0.8 * Math.sqrt(Math.max(0, 1 - Math.max(0, (f - 0.55) / 0.45) ** 3));
    const down = up * (f > 0.4 ? 1.08 : 0.8);
    for (let y = Math.round(mid - up); y <= mid + down; y++) {
      const v = (y - mid + up) / (up + down);
      let color = dither(x, y, v * 1.7) ? '#3f74a6' : '#5b98c4';
      if (v < 0.09) color = '#8cc6e2';
      if (v > 0.6 && f > 0.3) color = (y % 4 === 0) ? '#8fb2c9' : '#dcebf0';
      else if (v > 0.7) color = '#2d5684';
      if (f > 0.35 && f < 0.6 && v < 0.5 && noise(x * 7 + y * 3) > 0.985) color = '#a9dcee';
      dot(x, y, color);
    }
  }
  for (let x = 118; x < 168; x++) dot(x, mid + 5 + Math.round(5 * Math.sin((x - 118) / 17)), '#1a3355', 1, 2); // mouth
  dot(127, 27, '#1a3355', 7, 6); dot(128, 28, '#ffffff', 5, 4); dot(130, 28, '#101a30', 3, 4); dot(131, 28, '#ffffff');
  for (let i = 0; i < 24; i++) { // tail
    dot(22 - i, mid - 2 - Math.round(i * 0.95), i < 12 ? '#3f74a6' : '#5b98c4', 1, 11 - Math.floor(i / 3));
    dot(22 - i, mid - 3 + Math.round(i * 0.7), '#2d5684', 1, 10 - Math.floor(i / 3));
  }
  for (let i = 0; i < 20; i++) dot(108 - i, mid + 14 + Math.round(i * 0.6), i % 5 === 0 ? '#5b98c4' : '#2d5684', 1, 11 - Math.floor(i / 2.4)); // fin
  for (let i = 0; i < 12; i++) dot(76 - i, mid - 26 + i * 0.4, '#3f74a6', 1, 7);
  for (let y = -9; y <= 9; y++) for (let x = -14; x <= 14; x++) { // Yonah, inside
    const d = (x / 14) ** 2 + (y / 9) ** 2;
    if (d < 1) dot(82 + x, mid + 2 + y, d < 0.45 || dither(x, y, 1 - d) ? '#ffd77a' : '#c98f4a');
  }
  dot(80, mid - 2, '#5a3024', 5, 4); dot(81, mid - 1, '#f2c79a', 3, 3); dot(79, mid + 2, '#a8443e', 7, 7); dot(77, mid + 3, '#f2c79a', 2, 2); dot(86, mid + 3, '#f2c79a', 2, 2);
}), '#0a1830');

// Leviathan's body, straight; ocean.js bends it. The head is on the left.
const LEV = 250;
const leviathan = () => paint(LEV, 34, (dot) => {
  for (let x = 0; x < LEV; x++) {
    const half = x < 40 ? 9 + x / 14 : 12 * (1 - ((x - 40) / (LEV - 40)) ** 1.5) + 0.8;
    for (let y = Math.round(18 - half); y <= 18 + half; y++) {
      const v = (y - 18 + half) / (half * 2);
      const scale = (x + (Math.floor(y / 3) % 2) * 3) % 6 === 0 || y % 3 === 0;
      let color = v < 0.62 ? (scale ? '#0f6d78' : '#1fa39c') : (x % 5 === 0 ? '#c99a4e' : '#f4d58a');
      if (v < 0.16) color = '#6ff0cf';
      dot(x, y, color);
    }
    if (x % 11 < 6 && x < LEV - 14) dot(x, Math.round(18 - half) - (6 - (x % 11)), x % 11 < 2 ? '#ffb347' : '#ff6f61', 1, 7 - (x % 11));
    if (x % 16 === 8 && x > 30) dot(x, 17, '#d8fff2', 2, 2);
  }
});
const LEV_HEAD = [
  '..................hh......hh..',
  '................hhh.....hhh...',
  '...............hhh....hhh.....',
  '..............hhhh...hhh......',
  '...........gggghhhgghhhgg.....',
  '........gggGGGGGgggggGGGggf...',
  '......ggGGGGGGGGGGGGGGGGGGff..',
  '....ggGGGGGGyyyGGGGGGGGGGGfff.',
  '..ggGGGGGGGGykyyGGGGGGgGGGGff.',
  '.gnGGGGGGGGGyyyGGGGGGGgGGGGfff',
  'gGGGGGGGGGGGGGGGGGGGGgGGGGGff.',
  'gggggggggggggggGGGGGGgGGGGfff.',
  '.w.w.w.w.w.w.mmgGGGGGGgGGGff..',
  '...mmmmmmmmmmmmgGGGGGGGgGGGff.',
  '.....w.w.w.w.mbbbGGGGGGgGff...',
  '....bbbbbbbbbbbbbbbGGGGGGf....',
  '.....bbbbbbbbbbbbbbbbbGGG.....',
  '........bbbbbbbbbbbbbbbb......',
];

// Paroh's chariot, where it sank.
const chariot = () => outline(paint(74, 40, (dot) => {
  const wheel = (cx, cy, r) => {
    for (let a = 0; a < 90; a++) { const t = (a / 90) * Math.PI * 2; dot(cx + Math.cos(t) * r, cy + Math.sin(t) * r, '#e2b04e', 2, 2); }
    for (let a = 0; a < 6; a++) for (let i = 0; i < r; i++) dot(cx + Math.cos((a * Math.PI) / 3 + 0.3) * i, cy + Math.sin((a * Math.PI) / 3 + 0.3) * i, '#a8752e');
    dot(cx - 1, cy - 1, '#ffe08a', 4, 4);
  };
  for (let i = 0; i < 40; i++) dot(30 + i, 27 - i * 0.35, '#8a5a30', 1, 2);
  for (let x = 0; x < 24; x++) for (let y = 0; y < 17 - (x < 6 ? 5 - x : 0); y++) dot(12 + x, 8 + (x < 6 ? 5 - x : 0) + y, y < 2 || x > 21 ? '#ffd76a' : x % 6 === 2 && y > 3 && y < 13 ? '#3fa7a2' : dither(x, y, y / 18) ? '#94432f' : '#bd5a3b');
  wheel(22, 27, 10); wheel(58, 32, 7);
  dot(50, 2, '#c9d2dc', 1, 22); dot(49, 0, '#eef4fa', 3, 4);
}), '#0a1426');

const CORAL = [
  { rows: ['..a...a...', 'a.a.a.a..a', 'a.aaa.a.aa', 'aaa.aaaaa.', '..a..aa...', '..aaaaa...', '...aaa....', '...aa.....', '...aa.....'], tones: ['#ff6f7d', '#ff9a5a', '#c971f0'] },
  { rows: ['...aaaa...', '.aaAaaAaa.', 'aaAaaAaaAa', 'aAaaAaaAaa', 'aaaaaaaaaa'], tones: ['#f2b84b', '#ff86ae', '#6fd6b4'] },
  { rows: ['a....a...', 'aA..aA.a.', 'aA.aaA.aA', 'aA.aA..aA', 'aAaaA.aaA', '.aaaaaaA.', '..aaaaA..'], tones: ['#7a8cff', '#3fc8c0', '#ffd152'] },
  { rows: ['.aa....', 'aAAa.a.', 'aAAaaAa', '.aa.aAa', '.aa..a.', '.aa..a.'], tones: ['#ff7f9e', '#b98cff', '#7ff0ff'] },
];
const darker = (hex, f) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f)).join()})`;

// Everything, painted the first time the sea is drawn.
let all = null;
export function art() {
  all ||= {
    ship: outline(fromRows(SHIP, { m: '#6d432c', n: '#8a5a38', c: '#fff4dc', C: '#e8d2b0', r: '#d8495a', R: '#ad3247', h: '#a8693c', H: '#74432a', y: '#ffd76a' }), '#2c1a24'),
    yafo: yafo(),
    clouds: [0, 1, 2, 3].map(cloud),
    fish: FISH.map((f) => outline(fromRows(f.rows, f.colors), '#13254a')),
    turtle: outline(fromRows(TURTLE, { g: '#3f9e62', G: '#7fce72', t: '#9bd08a', s: '#e6d48e', e: '#12203a' }), '#12304a'),
    angler: outline(fromRows(ANGLER, { a: '#4b3a78', A: '#6d58a4', n: '#8a78bd', L: '#c8fff2', e: '#ffe98a', w: '#f4fbff', m: '#1a0f2c' }), '#0a0a1e'),
    octopus: outline(fromRows(OCTOPUS, { o: '#c4508f', O: '#f08abf', P: '#ffb3d6', w: '#ffffff', k: '#1a1030' }), '#210f33'),
    greatFish: greatFish(),
    leviathan: outline(leviathan(), '#04222c'),
    leviathanHead: outline(fromRows(LEV_HEAD, { h: '#ffe6ae', g: '#127a80', G: '#25b3a6', y: '#fff27a', k: '#4a0f1e', n: '#06343c', f: '#ff6f61', w: '#ffffff', m: '#5a1230', b: '#f4d58a' }), '#04222c'),
    chariot: chariot(),
    corals: CORAL.flatMap((k) => k.tones.map((tone) => outline(fromRows(k.rows, { a: tone, A: darker(tone, 0.72) }), darker(tone, 0.35)))),
    doves: {},
  };
  return all;
}

export function doveFrame(frame, gear) {
  const { doves } = art();
  const key = `${frame}${gear || ''}`;
  doves[key] ||= dove(frame, gear);
  return doves[key];
}

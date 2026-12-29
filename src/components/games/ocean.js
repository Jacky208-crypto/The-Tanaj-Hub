// The sea in Tehom, drawn on a canvas at a third of the size and scaled up,
// which is what gives it the pixel-art look. drawOcean() draws one frame.

const PIXEL = 3;
export const PX_PER_METRE = 1.7;
const BOTTOM = 7000;

// Water color by depth in metres.
const WATER = [[0, [52, 112, 160]], [120, [40, 92, 142]], [500, [26, 64, 110]], [1200, [16, 42, 82]], [2500, [10, 26, 56]], [4500, [6, 14, 34]], [7000, [2, 5, 14]]];
function waterAt(depth) {
  const i = WATER.findIndex(([d]) => d > depth);
  if (i <= 0) return WATER[i < 0 ? WATER.length - 1 : 0][1];
  const [d0, a] = WATER[i - 1];
  const [d1, b] = WATER[i];
  const f = (depth - d0) / (d1 - d0);
  return a.map((v, k) => Math.round(v + (b[k] - v) * f));
}
const rgb = ([r, g, b], a = 1) => `rgba(${r},${g},${b},${a})`;

// Sprites: one character per pixel, '.' is empty.
const BOAT = [
  '.........m............',
  '......rrrm............',
  '....rrrrrm............',
  '......rrrm............',
  '.........m............',
  '.......bbbbbbb........',
  '.......bwbwbwb........',
  'bb.....bbbbbbb.....bbb',
  'bbbbbbbbbbbbbbbbbbbbb.',
  '.bbbbbbbbbbbbbbbbbbb..',
  '..bbbbbbbbbbbbbbbbb...',
];
const DIVER = [ // a small goldfish with a lamp
  '.....oo......',
  'o...oooooo...',
  'oo.oooooooo..',
  'oooooooowoo..',
  '.ooooooookoo.',
  'oooyyyoooooo.',
  'oo.yyyyyooo..',
  'o....yyy.....',
];
const FISH = ['.ffff..f', 'fffffff.', '.ffff..f'];
const ANGLER = [
  '....l.......',
  '...f.f......',
  '...f..ffff..',
  '..fffffffff.',
  '.ffeffffffff',
  '.t.tfffffff.',
  '.fffffffff.f',
  '...ffffff...',
];
const CLOUD = ['......ccccc.........', '...cccccccccc..ccc..', '.ccccccccccccccccccc', 'cccccccccccccccccccc', '..cccc...cccccccc...'];
const WHEEL = ['...wwwwww...', '..w..w...w..', '.w...w....w.', 'w....w.....w', 'wwwwwwwwwwww', 'w....w.....w', '.w...w....w.', '..w..w...w..', '...wwwwww...'];

function sprite(c, rows, x, y, colors, flip = false) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const color = colors[row[flip ? row.length - 1 - i : i]];
      if (color) { c.fillStyle = color; c.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1); }
    }
  });
}

// The same "random" numbers every frame.
const noise = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const wrap = (v, size) => ((v % size) + size) % size;

export function sizeCanvas(canvas) {
  const w = Math.ceil(canvas.clientWidth / PIXEL);
  const h = Math.ceil(canvas.clientHeight / PIXEL);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

// `depth` (metres) is at `diverY` on the screen, `t` is seconds, `sinking` 0–1.
// Returns the screen y of the surface, in CSS pixels.
export function drawOcean(canvas, { depth, diverY, t, sinking = 0 }) {
  const c = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const scale = PX_PER_METRE / PIXEL; // canvas pixels per metre
  const top = diverY / PIXEL - depth * scale - 18; // where the surface is
  const depthAt = (y) => (y - top) / scale;

  // Sky
  if (top > 0) {
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      c.fillStyle = `rgb(${Math.round(142 + 88 * f)},${Math.round(196 + 44 * f)},${Math.round(226 + 20 * f)})`;
      c.fillRect(0, Math.floor(top * f), W, Math.ceil(top / steps) + 1);
    }
    const sunX = W * 0.84;
    const sunY = top * 0.3;
    for (const [r, a] of [[20, 0.18], [15, 0.3], [11, 1]]) {
      c.fillStyle = `rgba(250,224,140,${a})`;
      for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(r * r - y * y));
        c.fillRect(Math.round(sunX - half), Math.round(sunY + y), half * 2, 1);
      }
    }
    for (let i = 0; i < 4; i++) {
      sprite(c, CLOUD, wrap(noise(i) * W + t * (1 + i * 0.4), W + 40) - 30, top * (0.12 + 0.17 * i), { c: 'rgba(255,255,255,0.88)' });
    }
    sprite(c, BOAT, W * 0.5 - 11, top - 9 + Math.sin(t * 1.3) * 1.2, { b: '#16243a', w: '#7fd4f0', m: '#16243a', r: '#e0607e' });
  }

  // Water, in bands so the pixels show
  const from = Math.max(0, Math.floor(top));
  for (let y = from; y < H; y += 3) {
    c.fillStyle = rgb(waterAt(Math.max(0, depthAt(y))));
    c.fillRect(0, y, W, 3);
  }
  if (top > -4) {
    for (let x = 0; x < W; x += 2) {
      const y = Math.round(top + Math.sin(x * 0.09 + t * 1.4) * 1.3);
      c.fillStyle = 'rgb(52,112,160)';
      c.fillRect(x, y, 2, 4);
      c.fillStyle = 'rgba(214,240,250,0.9)';
      c.fillRect(x, y, 2, 1);
    }
  }

  // Rays of light near the surface
  const light = Math.max(0, 1 - depth / 800);
  if (light > 0) {
    for (let i = 0; i < 5; i++) {
      const x = W * (0.1 + 0.2 * i) + Math.sin(t * 0.3 + i) * 6;
      c.fillStyle = `rgba(190,230,255,${0.05 * light})`;
      c.beginPath();
      c.moveTo(x, from); c.lineTo(x + 12, from); c.lineTo(x + 46, H); c.lineTo(x + 14, H);
      c.fill();
    }
  }

  // Seaweed at the sides
  const weed = (x, base, height, k) => {
    for (let i = 0; i < height; i += 2) {
      const y = base - i;
      if (y < from || y > H) continue;
      const sway = Math.round(Math.sin(t * 0.9 + i * 0.12 + k) * (i / height) * 4);
      c.fillRect(x + sway, y, 2, 2);
      if (i % 8 === 0) c.fillRect(x + sway + 2, y, 5, 2);
      if (i % 8 === 4) c.fillRect(x + sway - 5, y, 5, 2);
    }
  };
  for (let i = 0; i < 6; i++) {
    c.fillStyle = 'rgba(8,24,46,0.75)';
    const side = i % 2 ? W - 14 - (i * 7) : 12 + i * 7;
    weed(side, top + (560 + i * 45) * scale, 90 + i * 12, i);
  }

  // Specks drifting past
  for (let i = 0; i < 70; i++) {
    const near = 0.4 + noise(i + 9) * 0.6;
    const x = wrap(noise(i) * W + Math.sin(t * 0.4 + i) * 3, W);
    const y = wrap(noise(i + 50) * H - depth * scale * near - t * 2 * near, H);
    if (y < top + 3) continue;
    const glow = depth > 2200 && i % 4 === 0;
    c.fillStyle = glow ? `rgba(110,240,230,${0.35 + 0.35 * Math.sin(t * 2 + i)})` : 'rgba(200,230,255,0.32)';
    c.fillRect(Math.round(x), Math.round(y), 1, 1);
  }

  // Fish: silhouettes at fixed depths, fewer the deeper you go
  for (let i = 0; i < 46; i++) {
    const at = 60 + i * i * 2.6 + noise(i) * 60;
    const y = top + at * scale;
    if (y < top + 4 || y > H + 6 || y < -8) continue;
    const speed = (3 + noise(i + 3) * 7) * (i % 2 ? 1 : -1);
    const x = wrap(noise(i + 7) * W + t * speed, W + 20) - 10;
    if (at > 2400 && i % 3 === 0) sprite(c, ANGLER, x, y, { f: '#0d1830', e: '#d8f7ff', t: '#d8f7ff', l: Math.sin(t * 3 + i) > -0.4 ? '#9dfcf0' : '#3a7f86' }, speed > 0);
    else sprite(c, FISH, x, y, { f: 'rgba(8,20,40,0.85)' }, speed < 0);
  }

  // The great fish, at 2,000 m
  const whaleY = top + 1960 * scale;
  if (whaleY > -60 && whaleY < H + 60) {
    const x = wrap(t * 4, W + 200) - 110;
    c.fillStyle = 'rgba(5,14,32,0.92)';
    for (let i = 0; i < 84; i++) {
      const half = Math.round(17 * Math.sin(Math.PI * Math.min(1, (i + 3) / 92)) ** 0.7);
      c.fillRect(Math.round(x + i), Math.round(whaleY - half), 1, Math.round(half * 1.7));
    }
    for (let i = 0; i < 16; i++) c.fillRect(Math.round(x - i), Math.round(whaleY - i * 0.9 - 2), 1, 5 + (i > 9 ? 3 : 0));
    c.fillStyle = '#bfe9f5';
    c.fillRect(Math.round(x + 72), Math.round(whaleY - 4), 2, 2);
  }

  // Wheels of the chariots of Mitzrayim, at 3,000 m
  sprite(c, WHEEL, W * 0.12, top + 2960 * scale, { w: 'rgba(196,160,92,0.5)' });
  sprite(c, WHEEL, W * 0.8, top + 3040 * scale, { w: 'rgba(196,160,92,0.32)' });

  // Leviathan, at 5,000 m
  const levY = top + 4960 * scale;
  if (levY > -40 && levY < H + 40) {
    const start = wrap(-t * 7, W + 260) - 200;
    for (let i = 0; i < 180; i++) {
      const thick = 2 + Math.round(6 * Math.sin((Math.PI * Math.min(i + 14, 180)) / 194));
      const y = levY + Math.sin(i * 0.09 + t * 1.6) * 9;
      c.fillStyle = i % 9 < 2 ? 'rgba(78,214,196,0.5)' : 'rgba(24,62,84,0.95)';
      c.fillRect(Math.round(start + i), Math.round(y - thick / 2), 1, thick);
    }
    c.fillStyle = '#ffd36b';
    c.fillRect(Math.round(start + 4), Math.round(levY + Math.sin(0.36 + t * 1.6) * 9 - 2), 2, 2);
  }

  // The sea floor, with the gates of the deep
  const floor = top + (BOTTOM + 60) * scale;
  if (floor < H + 30) {
    c.fillStyle = '#0b1424';
    for (let x = 0; x < W; x += 3) c.fillRect(x, Math.round(floor - noise(x) * 5), 3, H);
    const gate = Math.round(W / 2);
    c.fillStyle = '#1d2c47';
    c.fillRect(gate - 34, Math.round(floor - 52), 12, 54);
    c.fillRect(gate + 22, Math.round(floor - 52), 12, 54);
    c.fillRect(gate - 40, Math.round(floor - 60), 80, 9);
    c.fillStyle = `rgba(255,211,107,${0.25 + 0.12 * Math.sin(t * 1.5)})`;
    c.fillRect(gate - 22, Math.round(floor - 51), 44, 53);
  }

  // Bubbles, more of them on the way down
  const diver = { x: W * 0.5, y: diverY / PIXEL };
  for (let i = 0; i < 6 + Math.round(sinking * 26); i++) {
    const life = wrap(t * (0.35 + noise(i) * 0.4) + noise(i + 20), 1);
    const x = diver.x + (noise(i + 40) - 0.5) * (14 + sinking * 70) + Math.sin(t * 3 + i) * 2;
    const y = diver.y - life * 80;
    if (y < top + 2) continue;
    c.strokeStyle = `rgba(205,238,250,${0.65 * (1 - life)})`;
    c.lineWidth = 1;
    const r = 1 + Math.round(noise(i + 5) * 2);
    c.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, r, r);
  }

  // The diver, with a lamp once it gets dark
  const bob = Math.sin(t * 2.2) * 1.6;
  if (depth > 700) {
    const strength = Math.min(0.2, (depth - 700) / 9000 + 0.06);
    c.fillStyle = `rgba(255,232,160,${strength})`;
    c.beginPath();
    c.moveTo(diver.x + 6, diver.y + bob + 4); c.lineTo(diver.x + 62, diver.y + bob - 14); c.lineTo(diver.x + 62, diver.y + bob + 26);
    c.fill();
  }
  sprite(c, DIVER, diver.x - 6, diver.y + bob, { o: '#ff8a3d', y: '#ffc46b', w: '#ffffff', k: '#1a1022' });

  return top * PIXEL;
}

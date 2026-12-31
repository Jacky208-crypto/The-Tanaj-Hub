// The sea in Tehom, drawn on a canvas at a third of the size and scaled up,
// which is what gives it the pixel-art look. drawOcean() draws one frame; the
// pictures in it come from oceanArt.js.

import { art, doveFrame, noise } from './oceanArt';

const PIXEL = 3;
export const PX_PER_METRE = 1.7;
const BOTTOM = 7000;

// ---- Colors, with a dither pattern between neighbours ----

const WATER = [
  [0, [64, 190, 200]], [70, [40, 158, 190]], [300, [28, 118, 172]], [800, [24, 82, 146]], [1500, [28, 58, 122]],
  [2500, [32, 38, 98]], [3700, [28, 24, 72]], [5200, [16, 15, 48]], [7000, [7, 8, 28]],
];
const SKY = [[0, [70, 128, 190]], [0.4, [132, 186, 212]], [0.7, [250, 214, 168]], [1, [255, 170, 134]]];
function mix(stops, at) {
  const i = stops.findIndex(([d]) => d > at);
  if (i <= 0) return stops[i < 0 ? stops.length - 1 : 0][1];
  const [d0, a] = stops[i - 1];
  const [d1, b] = stops[i];
  return a.map((v, k) => Math.round(v + ((b[k] - v) * (at - d0)) / (d1 - d0)));
}
const STEPS = 60;
const SKY_STEPS = 18;
const CURVE = 0.45; // more shades near the surface, where the color changes fastest
const waterStep = (depth) => STEPS * Math.min(1, Math.max(0, depth) / BOTTOM) ** CURVE;
const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
const WATER_STEPS = Array.from({ length: STEPS + 2 }, (_, i) => mix(WATER, BOTTOM * (i / STEPS) ** (1 / CURVE)));
const WATER_PACKED = WATER_STEPS.map(pack);
const SKY_PACKED = Array.from({ length: SKY_STEPS + 2 }, (_, i) => pack(mix(SKY, i / SKY_STEPS)));
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const shade = (depth, f) => `rgb(${WATER_STEPS[Math.round(waterStep(depth))].map((v) => Math.round(v * f)).join()})`;

const wrap = (v, size) => ((v % size) + size) % size;

export function sizeCanvas(canvas) {
  const w = Math.ceil(canvas.clientWidth / PIXEL);
  const h = Math.ceil(canvas.clientHeight / PIXEL);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

const buffers = new WeakMap();
function drawBackground(canvas, c, top, depthAt) {
  const { width: W, height: H } = canvas;
  let image = buffers.get(canvas);
  if (!image || image.width !== W || image.height !== H) { image = c.createImageData(W, H); buffers.set(canvas, image); }
  const out = new Uint32Array(image.data.buffer);
  for (let y = 0; y < H; y++) {
    const sky = y < top;
    const step = sky ? (SKY_STEPS * y) / top : waterStep(depthAt(y));
    const colors = sky ? SKY_PACKED : WATER_PACKED;
    const low = Math.floor(step);
    for (let k = 0; k < 4; k++) {
      const color = colors[low + (step - low > BAYER[(y % 4) * 4 + k] ? 1 : 0)];
      for (let x = k; x < W; x += 4) out[y * W + x] = color;
    }
  }
  c.putImageData(image, 0, 0);
}

function stamp(c, image, x, y, flip = false) {
  if (!flip) { c.drawImage(image, Math.round(x), Math.round(y)); return; }
  c.save();
  c.translate(Math.round(x) + image.width, Math.round(y));
  c.scale(-1, 1);
  c.drawImage(image, 0, 0);
  c.restore();
}

// Copies a picture column by column, moving each one up or down by bend(x).
function stampBent(c, image, x, y, bend) {
  for (let i = 0; i < image.width; i += 2) c.drawImage(image, i, 0, 2, image.height, Math.round(x) + i, Math.round(y + bend(i)), 2, image.height);
}

function circle(c, x, y, r, color) {
  c.fillStyle = color;
  for (let j = -r; j <= r; j++) {
    const half = Math.round(Math.sqrt(r * r - j * j));
    c.fillRect(Math.round(x - half), Math.round(y + j), half * 2, 1);
  }
}

// Swims back and forth across the middle, so it's there whenever you arrive.
// Calls draw() with everything mirrored on the way back; `right`: it's painted looking right.
function patrol(c, W, width, t, right, draw) {
  const x = Math.round(W / 2 + Math.sin(t) * (W * 0.32));
  c.save();
  c.translate(x, 0);
  if ((Math.cos(t) > 0) !== right) c.scale(-1, 1);
  draw(-Math.round(width / 2));
  c.restore();
}

// How far the rock reaches in from the side at this depth.
function rock(depth, side, W) {
  const base = Math.min(58, W * 0.13);
  const near = Math.min(1, Math.max(0, depth - 30) / 260);
  const roots = 1 + 0.8 * Math.max(0, Math.min(1, (depth - 5600) / 500)) * Math.max(0, Math.min(1, (6750 - depth) / 300));
  const n = 0.62 + 0.24 * Math.sin(depth / 47 + side * 2) + 0.14 * Math.sin(depth / 17 + side * 5) + 0.08 * Math.sin(depth / 6.3 + side);
  return Math.round(base * near * roots * n);
}

// `depth` (metres) is at `diverY` on the screen, `t` is seconds, `sinking` 0–1,
// `gear` what the dove wears, `dove` where it is: { x: 0–1, y: CSS pixels, left: looks left }. Returns the screen y of the surface, in CSS pixels.
export function drawOcean(canvas, { depth, diverY, t, sinking = 0, gear = null, dove = { x: 0.5, y: diverY, left: false } }) {
  const c = canvas.getContext('2d');
  c.imageSmoothingEnabled = false;
  const A = art();
  const W = canvas.width;
  const H = canvas.height;
  const scale = PX_PER_METRE / PIXEL; // canvas pixels per metre
  const top = Math.round(diverY / PIXEL - depth * scale - 5); // where the surface is
  const depthAt = (y) => (y - top) / scale;
  const yOf = (d) => top + d * scale;
  const seen = (y, h) => y > -h && y < H + h;
  const from = Math.max(0, top);

  drawBackground(canvas, c, top, depthAt);

  // ---- Sky, Yafo and the ship to Tarshish ----
  if (top > 0) {
    const sunX = W * 0.36;
    c.save();
    c.beginPath(); c.rect(0, 0, W, top); c.clip();
    circle(c, sunX, top - 5, 34, 'rgba(255,240,190,0.16)');
    circle(c, sunX, top - 5, 25, 'rgba(255,240,190,0.25)');
    circle(c, sunX, top - 5, 16, '#fff3c4');
    c.restore();
    A.clouds.forEach((image, i) => stamp(c, image, wrap(noise(i + 2) * W + t * (0.8 + i * 0.35), W + 60) - 50, top * (0.08 + 0.17 * i)));
    c.fillStyle = 'rgba(150,120,160,0.55)';
    for (let x = 0; x < W; x += 2) { const h = Math.round(7 + 5 * Math.sin(x / 23) + 3 * Math.sin(x / 9)); c.fillRect(x, top - h, 2, h); }
    stamp(c, A.yafo, W - Math.min(120, W * 0.42), top - 52);
    for (let i = 0; i < 4; i++) { // gulls
      const x = wrap(noise(i + 4) * W - t * (5 + i), W + 20) - 10;
      const y = top * (0.42 + 0.1 * i) + Math.sin(t + i) * 3;
      const up = Math.sin(t * 6 + i * 2) > 0 ? -1 : 1;
      c.fillStyle = '#fffaf0';
      c.fillRect(Math.round(x), Math.round(y), 2, 1); c.fillRect(Math.round(x - 2), Math.round(y + up), 2, 1); c.fillRect(Math.round(x + 2), Math.round(y + up), 2, 1);
    }
    stamp(c, A.ship, W * 0.16 - 20, top - 19 + Math.sin(t * 1.1) * 1.4);
  }
  if (top > -6) {
    for (let x = 0; x < W; x += 2) {
      const wave = Math.round(Math.sin(x * 0.09 + t * 1.4) * 1.3 + Math.sin(x * 0.21 - t) * 0.7);
      c.fillStyle = 'rgb(64,190,200)'; c.fillRect(x, top + wave, 2, 5);
      c.fillStyle = '#f2fdff'; c.fillRect(x, top + wave, 2, 1);
      c.fillStyle = 'rgba(190,244,244,0.7)'; c.fillRect(x, top + wave + 1, 2, 1);
    }
    for (let i = 0; i < 16; i++) { // the sun on the water
      c.fillStyle = `rgba(255,244,196,${0.35 + 0.3 * Math.sin(t * 2 + i * 1.7)})`;
      c.fillRect(Math.round(W * 0.36 + (noise(i) - 0.5) * 38), top + 5 + i * 2, 4 + Math.round(noise(i + 9) * 9), 1);
    }
  }

  // ---- Light from above ----
  const light = Math.max(0, 1 - depth / 1100);
  if (light > 0) {
    for (let i = 0; i < 6; i++) {
      const x = W * (0.02 + 0.18 * i) + Math.sin(t * 0.3 + i) * 7;
      const wide = 7 + noise(i) * 16;
      c.fillStyle = `rgba(214,250,255,${(0.06 + 0.035 * Math.sin(t * 0.7 + i * 2)) * light})`;
      for (let y = from; y < H; y += 2) c.fillRect(Math.round(x + (y - top) * 0.36), y, Math.round(wide + (y - top) * 0.05), 2);
    }
  }

  // ---- Rock walls: a pale one far away, a dark one near ----
  for (const [far, reach, tone] of [[true, 1.65, 0.8], [false, 1, 0.5]]) {
    for (let y = Math.max(from, 0); y < H; y++) {
      const d = far ? depthAt(y) * 0.86 + 90 : depthAt(y);
      if (depthAt(y) < 20) continue;
      for (const side of [0, 1]) {
        const w = Math.round(rock(d, side + (far ? 3 : 0), W) * reach * Math.min(1, (depthAt(y) - 20) / 90));
        if (w < 1) continue;
        c.fillStyle = shade(depthAt(y), tone);
        c.fillRect(side ? W - w : 0, y, w, 1);
        c.fillStyle = shade(depthAt(y), tone * 1.5);
        c.fillRect(side ? W - w : w - 2, y, 2, 1);
        if (!far && y % 3 === 0) { c.fillStyle = shade(depthAt(y), 0.38); c.fillRect(Math.round((side ? W - w : 0) + noise(Math.round(d)) * w), y, 5, 1); }
      }
    }
  }
  // What grows on them: coral in the light, crystals in the dark
  for (let i = 0; i < 30; i++) {
    const d = 70 + i * 42;
    const y = yOf(d);
    if (!seen(y, 14)) continue;
    const side = i % 2;
    const image = A.corals[(i * 5) % A.corals.length];
    const w = rock(d, side, W);
    stamp(c, image, side ? W - w - image.width + 5 : w - 5, y - image.height, Boolean(side));
  }
  for (let i = 0; i < 34; i++) {
    const d = 2350 + i * 130;
    const y = yOf(d);
    if (!seen(y, 20)) continue;
    const side = i % 2;
    const w = rock(d, side, W);
    const x = side ? W - w : w;
    const on = 0.6 + 0.4 * Math.sin(t * 1.5 + i);
    const [body, edge, glow] = [['#5ce1e6', '#d6ffff', '92,225,230'], ['#c77dff', '#f3dcff', '199,125,255'], ['#ff8fab', '#ffe3ea', '255,143,171']][i % 3];
    circle(c, x, y, 13, `rgba(${glow},${0.1 * on})`);
    circle(c, x, y, 8, `rgba(${glow},${0.13 * on})`);
    [[-4, 6], [0, 11], [4, 7]].forEach(([dx, h]) => {
      for (let k = 0; k < h; k++) { c.fillStyle = k > h - 3 || k % 4 === 0 ? edge : body; c.fillRect(Math.round(x + dx - (k < h - 2 ? 1 : 0)), Math.round(y - k), k < h - 2 ? 3 : 1, 1); }
    });
  }

  // ---- The reeds that wrapped Yonah's head ----
  for (let i = 0; i < 12; i++) {
    const base = yOf(690 + (i % 4) * 26);
    const tall = 80 + noise(i) * 70;
    if (base < 0 || base - tall > H) continue;
    const side = i % 2;
    const x0 = side ? W - 6 - noise(i + 3) * W * 0.2 : 6 + noise(i + 3) * W * 0.2;
    for (let k = 0; k < tall; k += 2) {
      const y = Math.round(base - k);
      if (y < from + 3 || y > H) continue;
      const x = Math.round(x0 + Math.sin(t * 0.9 + k * 0.07 + i) * (k / tall) * 7);
      c.fillStyle = i % 3 ? '#1d7a62' : '#2fa06e';
      c.fillRect(x, y, 3, 2);
      c.fillStyle = i % 3 ? '#2fa06e' : '#79cf7e';
      if (k % 10 === 0) c.fillRect(x + 3, y - 1, 5, 2);
      if (k % 10 === 4) c.fillRect(x - 5, y - 1, 5, 2);
    }
  }

  // ---- Specks drifting past ----
  for (let i = 0; i < 80; i++) {
    const near = 0.4 + noise(i + 9) * 0.6;
    const x = wrap(noise(i) * W + Math.sin(t * 0.4 + i) * 3, W);
    const y = wrap(noise(i + 50) * H - depth * scale * near - t * 2 * near, H);
    if (y < top + 4) continue;
    const glows = depth > 2000 && i % 3 === 0;
    c.fillStyle = glows ? `rgba(130,250,235,${0.45 + 0.4 * Math.sin(t * 2 + i)})` : 'rgba(226,246,255,0.4)';
    c.fillRect(Math.round(x), Math.round(y), glows && i % 2 ? 2 : 1, glows && i % 2 ? 2 : 1);
  }

  // ---- Schools of fish, then what lives further down ----
  for (let s = 0; s < 16; s++) {
    const d = 55 + s * 100 + noise(s) * 40;
    const y = yOf(d);
    if (!seen(y, 40)) continue;
    const kind = s % A.fish.length;
    const right = s % 2 === 0;
    const count = [3, 3, 5, 9][kind];
    const x = wrap(noise(s + 7) * W + t * (6 + noise(s + 3) * 8) * (right ? 1 : -1), W + 90) - 60;
    for (let i = 0; i < count; i++) {
      const fy = y + (noise(s * 9 + i) - 0.5) * 34 + Math.sin(t * 2 + i) * 1.5;
      if (fy > top + 5) stamp(c, A.fish[kind], x + (i % 5) * 13 + noise(i + s) * 9, fy, !right);
    }
  }
  const swim = (image, d, speed, k, flip) => {
    const y = yOf(d) + Math.sin(t * 1.1 + k) * 4;
    if (seen(y, 40)) stamp(c, image, wrap(noise(k + 11) * W + t * speed, W + 80) - 40, y, flip);
  };
  swim(A.turtle, 330, 5, 1, false);
  swim(A.turtle, 840, -4, 2, true);
  swim(A.octopus, 1330, 3, 3, false);
  swim(A.octopus, 1720, -3, 4, true);
  for (let i = 0; i < 12; i++) { // jellyfish
    const d = 1000 + i * 125 + (i > 5 ? 900 : 0);
    const y = yOf(d) + Math.sin(t * 0.8 + i) * 8;
    if (!seen(y, 40)) continue;
    const x = Math.round(W * (0.14 + 0.72 * noise(i + 21)) + Math.sin(t * 0.3 + i) * 8);
    const tone = ['255,150,200', '150,210,255', '200,160,255'][i % 3];
    const open = Math.round(Math.sin(t * 2.2 + i) * 1.4);
    circle(c, x, y, 13, `rgba(${tone},0.1)`);
    for (let j = 0; j < 7; j++) {
      const half = Math.round(Math.sqrt(49 - (7 - j) ** 2)) + (j > 4 ? open : 0);
      c.fillStyle = `rgba(${tone},${j < 2 ? 0.95 : 0.68})`;
      c.fillRect(x - half, Math.round(y) - 7 + j, half * 2, 1);
    }
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(x - 3, Math.round(y) - 5, 2, 1);
    c.fillStyle = `rgba(${tone},0.6)`;
    for (let k = -2; k <= 2; k++) for (let j = 0; j < 13 + (k % 2) * 4; j++) c.fillRect(Math.round(x + k * 2.5 + Math.sin(t * 2.4 + j * 0.45 + k) * 1.6), Math.round(y) + j, 1, 1);
  }
  for (let i = 0; i < 7; i++) {
    const d = 2560 + i * 330;
    const y = yOf(d);
    if (!seen(y, 40)) continue;
    const right = i % 2 === 0;
    const x = wrap(noise(i + 31) * W + t * 4 * (right ? 1 : -1), W + 60) - 30;
    const lamp = 0.7 + 0.3 * Math.sin(t * 3 + i);
    circle(c, x + (right ? 18 : 4), y + 5, 14, `rgba(180,255,240,${0.1 * lamp})`);
    circle(c, x + (right ? 18 : 4), y + 5, 7, `rgba(180,255,240,${0.2 * lamp})`);
    stamp(c, A.angler, x, y, !right);
  }

  // ---- The great fish, at 2,000 m ----
  const fishY = yOf(2050) - 32;
  if (seen(fishY, 90)) {
    patrol(c, W, 170, t * 0.09, true, (x) => stampBent(c, A.greatFish, x, fishY + Math.sin(t * 0.7) * 3, (i) => (i < 75 ? Math.sin(t * 1.8) * ((75 - i) / 75) ** 1.5 * 9 : 0)));
  }

  // ---- Paroh's chariots, on ledges at 3,000 m ----
  for (const [d, side] of [[3010, 0], [3150, 1]]) {
    const y = yOf(d);
    if (!seen(y, 60)) continue;
    const w = rock(d, side, W);
    const reach = w + Math.min(84, W * 0.3);
    for (let j = 0; j < 22; j++) {
      const len = Math.round(reach * (1 - (j / 22) ** 1.6 * 0.75) + noise(j + side * 30) * 5);
      c.fillStyle = j < 2 ? shade(d, 1.5) : shade(d, 0.55);
      c.fillRect(side ? W - len : 0, Math.round(y + j), len, 1);
    }
    stamp(c, A.chariot, side ? W - reach + 4 : reach - 78, y - 38, Boolean(side));
  }

  // ---- Leviathan, at 5,000 m ----
  const levY = yOf(5055) - 18;
  if (seen(levY, 70)) {
    const bend = (i) => Math.sin(i * 0.045 + t * 1.7) * (5 + i * 0.035);
    patrol(c, W, Math.min(270, W * 0.7), t * 0.12, false, (x) => {
      for (let i = 20; i < 250; i += 26) circle(c, x + 24 + i, levY + 18 + bend(i), 20, 'rgba(70,240,200,0.05)');
      stampBent(c, A.leviathan, x + 22, levY, bend);
      stamp(c, A.leviathanHead, x, levY + 7 + bend(4));
    });
  }

  // ---- The bottom, with the gates of the deep ----
  const floor = Math.round(yOf(BOTTOM + 45));
  if (floor < H + 90) {
    const mid = Math.round(W / 2);
    const on = 0.75 + 0.25 * Math.sin(t * 1.5);
    for (const r of [74, 56, 40]) circle(c, mid, floor - 30, r, `rgba(255,205,110,${0.07 * on})`);
    c.fillStyle = '#141a3a';
    for (let x = 0; x < W; x += 3) c.fillRect(x, floor - Math.round(noise(x) * 6 + 5 * Math.abs(x - mid) / mid), 3, H);
    c.fillStyle = '#2c3566';
    for (let x = 0; x < W; x += 3) c.fillRect(x, floor - Math.round(noise(x) * 6 + 5 * Math.abs(x - mid) / mid), 3, 1);
    c.fillStyle = `rgb(255,${Math.round(205 + 20 * on)},${Math.round(110 + 50 * on)})`; c.fillRect(mid - 24, floor - 62, 48, 64);
    c.fillStyle = '#fff6cf'; c.fillRect(mid - 5, floor - 62, 10, 64);
    for (const dir of [-1, 1]) { // the doors, ajar
      const x = dir < 0 ? mid - 27 : mid + 9;
      c.fillStyle = '#7b4a2b'; c.fillRect(x, floor - 62, 18, 64);
      c.fillStyle = '#a9703c'; for (let k = 0; k < 4; k++) c.fillRect(x + 3, floor - 58 + k * 15, 12, 11);
      c.fillStyle = '#ffd76a'; c.fillRect(dir < 0 ? x + 14 : x + 1, floor - 32, 3, 5);
      const px = dir < 0 ? mid - 42 : mid + 30;
      c.fillStyle = '#5a6399'; c.fillRect(px, floor - 66, 12, 68);
      c.fillStyle = '#8a95cc'; c.fillRect(px + 1, floor - 66, 3, 68);
      c.fillStyle = '#3c447a'; c.fillRect(px + 9, floor - 66, 3, 68);
      c.fillStyle = '#8a95cc'; c.fillRect(px - 2, floor - 68, 16, 4); c.fillRect(px - 2, floor - 2, 16, 4);
    }
    c.fillStyle = '#5a6399'; c.fillRect(mid - 48, floor - 78, 96, 11);
    c.fillStyle = '#8a95cc'; c.fillRect(mid - 48, floor - 78, 96, 2);
    c.fillStyle = '#ffd76a'; for (let k = -4; k <= 4; k++) c.fillRect(mid + k * 10 - 1, floor - 74, 3, 3);
  }

  // ---- The dove, in a pool of light once it gets dark ----
  const x = W * dove.x;
  const bob = Math.sin(t * 2.2) * 1.6;
  const y = dove.y / PIXEL + bob;
  const dark = Math.min(1, Math.max(0, (depth - 700) / 2500));
  if (dark > 0) for (const r of [46, 34, 22]) circle(c, x, y, r, `rgba(255,236,176,${0.06 * dark})`);

  for (let i = 0; i < 7 + Math.round(sinking * 34); i++) {
    const life = wrap(t * (0.35 + noise(i) * 0.4) + noise(i + 20), 1);
    const bx = Math.round(x + 6 + (noise(i + 40) - 0.5) * (16 + sinking * 74) + Math.sin(t * 3 + i) * 2);
    const by = Math.round(y - 8 - life * 84);
    if (by < top + 3) continue;
    const r = 2 + Math.round(noise(i + 5) * 3);
    c.strokeStyle = `rgba(220,248,255,${0.85 * (1 - life)})`;
    c.lineWidth = 1;
    c.strokeRect(bx + 0.5, by + 0.5, r, r);
    if (r > 3) { c.fillStyle = `rgba(255,255,255,${0.9 * (1 - life)})`; c.fillRect(bx + 1, by + 1, 1, 1); }
  }
  if (sinking > 0.15) { // streaks of water rushing up
    c.fillStyle = `rgba(235,252,255,${0.35 * sinking})`;
    for (let i = 0; i < 22; i++) c.fillRect(Math.round(noise(i + 70) * W), Math.round(wrap(noise(i) * H - t * 260, H + 30) - 30), 1, 10 + Math.round(noise(i + 5) * 18));
  }

  const beat = [0, 1, 2, 1][Math.floor(t * (sinking > 0.05 ? 12 : 5)) % 4];
  const image = doveFrame(beat, gear);
  c.save();
  c.translate(Math.round(x), Math.round(y));
  if (dove.left) c.scale(-1, 1);
  c.rotate(sinking * 0.5);
  c.drawImage(image, -16, -18);
  c.restore();

  return top * PIXEL;
}

// The dove alone, for the wardrobe.
export function drawDove(canvas, gear) {
  const image = doveFrame(1, gear);
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d').drawImage(image, 0, 0);
}

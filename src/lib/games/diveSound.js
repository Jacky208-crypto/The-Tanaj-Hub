// The sounds of Tehom, made on the spot (no audio files): water, low thuds and
// a few bright notes. They're on unless the player turned sound off.

import { audio, soundOn } from '../liveSound';

// Rises quickly and fades away over `len` seconds.
function fade(c, at, len, gain) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(gain, at + Math.min(0.02, len / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  g.connect(c.destination);
  return g;
}

// A tone that slides from one pitch to another, `wait` seconds from now.
function tone(from, to, len, { type = 'sine', gain = 0.12, wait = 0 } = {}) {
  const c = audio();
  if (!c) return;
  const at = c.currentTime + wait;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + len * 0.8);
  osc.connect(fade(c, at, len, gain));
  osc.start(at);
  osc.stop(at + len + 0.05);
}

// Rushing water: noise through a filter that opens or closes.
let hiss = null;
function water(from, to, len, { gain = 0.14, filter = 'lowpass', wait = 0 } = {}) {
  const c = audio();
  if (!c) return;
  if (!hiss) {
    hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const at = c.currentTime + wait;
  const source = c.createBufferSource();
  source.buffer = hiss;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + len);
  source.connect(f).connect(fade(c, at, len, gain));
  source.start(at);
  source.stop(at + len);
}

const notes = (list, gap, len, gain, wait = 0) => list.forEach((f, i) => tone(f, f, len, { type: 'triangle', gain, wait: wait + i * gap }));

const SOUNDS = {
  // Down to the next question
  descend: () => { water(2100, 230, 1.1); tone(115, 46, 0.45, { gain: 0.3 }); notes([880, 587], 0.2, 0.3, 0.1); },
  // The answer drops into the water
  plop: () => { tone(1100, 1100, 0.07, { gain: 0.1 }); tone(320, 62, 0.35, { gain: 0.14 }); water(1500, 170, 1.3, { gain: 0.16 }); },
  refused: () => { tone(155, 60, 0.28, { gain: 0.24 }); water(450, 380, 0.3, { gain: 0.18, filter: 'bandpass' }); },
  meant: () => notes([740, 988], 0.09, 0.14, 0.09),
  heartbeat: () => { tone(860, 860, 0.09, { gain: 0.15 }); tone(860, 860, 0.09, { gain: 0.06, wait: 0.13 }); },
  // Where it landed, one for each tier
  plankton: () => { tone(145, 68, 0.3, { gain: 0.28 }); water(520, 420, 0.22, { gain: 0.12 }); },
  clever: () => { tone(145, 68, 0.3, { gain: 0.24 }); notes([494, 466], 0.13, 0.22, 0.1, 0.05); },
  schooler: () => { tone(120, 60, 0.35, { gain: 0.26 }); notes([523, 659], 0.1, 0.22, 0.11, 0.05); },
  rare: () => { tone(82, 44, 0.7, { gain: 0.36 }); water(950, 190, 0.8, { gain: 0.18 }); notes([523, 784], 0.13, 0.35, 0.11, 0.12); },
  deepcut: () => { tone(72, 40, 0.9, { gain: 0.36 }); water(1100, 170, 1, { gain: 0.18 }); notes([440, 659, 880], 0.13, 0.4, 0.12, 0.1); },
  tehom: () => { tone(62, 38, 1.2, { gain: 0.36 }); notes([587, 740, 880, 1175, 1480], 0.12, 0.5, 0.14); water(2600, 7000, 1.5, { gain: 0.05, filter: 'highpass' }); },
  missed: () => { tone(225, 50, 0.7, { gain: 0.24 }); water(420, 260, 0.6, { gain: 0.14 }); },
  // Back up at the end
  surface: () => { water(280, 3200, 1.7, { gain: 0.17 }); tone(80, 620, 1.5, { gain: 0.09 }); },
};

export function playDive(name) {
  if (!soundOn(true)) return;
  try { SOUNDS[name](); } catch { /* audio not available */ }
}

// Passing a tier's line on the way down; each one sounds a little higher.
export function playLine(i) {
  if (!soundOn(true)) return;
  try { tone(700 * 1.12 ** i, 1400 * 1.12 ** i, 0.14, { type: 'triangle', gain: 0.12 }); } catch { /* audio not available */ }
}

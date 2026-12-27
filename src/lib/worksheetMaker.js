// Builds worksheet exercises out of the pesukim themselves, so every perek in
// Tanach has them (the question bank isn't needed).
//
// makeSheet() is pure: the same verses, options and seed always give the same
// sheet, so a version can be printed again and its key always matches it.

import {
  isDivineName, lettersOf, readingText, softenNames, splitAtEtnachta, stripNikud, stripTeamim,
} from './hebrewText';

export const EXERCISES = ['cloze', 'match', 'order', 'translate', 'questions'];

// What each level changes: words blanked per pasuk, whether the missing words
// are listed, whether the text has nikud.
export const LEVELS = {
  support: { blanks: 1, wordBank: true, nikud: true },
  standard: { blanks: 2, wordBank: true, nikud: true },
  challenge: { blanks: 3, wordBank: false, nikud: false },
};

// A small seeded random generator (mulberry32).
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A shuffle that never comes out in the original order (when there are 2+).
function jumble(list, rand) {
  for (let i = 0; i < 20; i++) {
    const out = shuffle(list, rand);
    if (out.some((x, n) => x !== list[n])) return out;
  }
  return [...list.slice(1), list[0]];
}

const byVerse = (a, b) => a.verse - b.verse;
const pickSome = (list, n, rand) => shuffle(list, rand).slice(0, n).sort(byVerse);
const cut = (text, words) => {
  const w = text.split(' ');
  return w.length > words ? `${w.slice(0, words).join(' ')}…` : text;
};

//   verses   [{ verse, he, tr }]   he = Hebrew with te'amim, tr = translation or ''
//   options  { exercises: [...], level, softNames, seed }
// Returns the exercises that could be built, in order:
//   cloze      { type, items: [{ verse, parts: [text | null], answers }], bank }
//   match      { type, starts: [{ verse, text }], ends: [text], answers: [index] }
//   order      { type, items: [{ verse, text, he }], answers: [place] }
//   translate  { type, items: [{ verse, text, answer }] }
export function makeSheet(verses, { exercises, level = 'standard', softNames = true, seed = 1 }) {
  const rules = LEVELS[level];
  const names = softNames ? softenNames : (s) => s;
  const show = (s) => names(rules.nikud ? stripTeamim(s) : stripNikud(s));
  const wordsOf = (v) => readingText(v.he).split(' ').filter((w) => lettersOf(w));

  // Each exercise has its own random stream, so ticking one on or off doesn't
  // change the others.
  const make = {
    cloze(rand) {
      const usable = verses.map((v) => {
        const words = wordsOf(v);
        const spots = words.map((w, i) => i)
          .filter((i) => lettersOf(words[i]).length >= 3 && !words[i].includes('\u05BE') && !isDivineName(words[i]));
        return { verse: v.verse, words, spots };
      }).filter((v) => v.words.length >= 5 && v.words.length <= 30 && v.spots.length > rules.blanks);
      const items = pickSome(usable, 6, rand).map(({ verse, words, spots }) => {
        const gone = new Set(shuffle(spots, rand).slice(0, rules.blanks));
        const parts = [];
        const answers = [];
        let run = [];
        words.forEach((w, i) => {
          if (!gone.has(i)) { run.push(show(w)); return; }
          if (run.length) parts.push(run.join(' '));
          run = [];
          parts.push(null);
          answers.push(show(w).replace(/[\u05C3:]/g, ''));
        });
        if (run.length) parts.push(run.join(' '));
        return { verse, parts, answers };
      });
      if (!items.length) return null;
      return { items, bank: rules.wordBank ? shuffle(items.flatMap((x) => x.answers), rand) : null };
    },

    match(rand) {
      const seen = new Set();
      const usable = verses.map((v) => {
        const halves = splitAtEtnachta(v.he);
        return halves && { verse: v.verse, start: show(halves[0].join(' ')), end: show(halves[1].join(' ')), sizes: halves.map((h) => h.length) };
      }).filter((v) => {
        if (!v || v.sizes.some((n) => n < 2 || n > 11)) return false;
        // Two pesukim with the same ending (or start) would have two right answers.
        const keys = [`s${stripNikud(v.start)}`, `e${stripNikud(v.end)}`];
        if (keys.some((k) => seen.has(k))) return false;
        keys.forEach((k) => seen.add(k));
        return true;
      });
      if (usable.length < 3) return null;
      const picked = pickSome(usable, 6, rand);
      const order = jumble(picked.map((_, i) => i), rand);
      return {
        starts: picked.map((p) => ({ verse: p.verse, text: p.start })),
        ends: order.map((i) => picked[i].end),
        answers: picked.map((_, i) => order.indexOf(i)),
      };
    },

    order(rand) {
      if (verses.length < 4) return null;
      // Spread over the whole passage: one pasuk from each stretch.
      const n = Math.min(6, verses.length);
      const picked = Array.from({ length: n }, (_, i) => {
        const from = Math.floor((i * verses.length) / n);
        const to = Math.floor(((i + 1) * verses.length) / n);
        return verses[from + Math.floor(rand() * (to - from))];
      });
      const mixed = jumble(picked, rand);
      return {
        items: mixed.map((v) => ({
          verse: v.verse, he: !v.tr, text: v.tr ? cut(v.tr, 20) : cut(show(readingText(v.he)), 10),
        })),
        answers: mixed.map((v) => picked.indexOf(v) + 1),
      };
    },

    translate(rand) {
      const usable = verses.filter((v) => v.tr && wordsOf(v).length >= 4 && wordsOf(v).length <= 16);
      if (!usable.length) return null;
      return { items: pickSome(usable, 3, rand).map((v) => ({ verse: v.verse, text: show(readingText(v.he)), answer: v.tr })) };
    },
  };

  return EXERCISES
    .map((type, i) => (exercises.includes(type) && make[type] ? { type, made: make[type](seeded(seed * 31 + i)) } : null))
    .filter((x) => x?.made)
    .map(({ type, made }) => ({ type, ...made }));
}

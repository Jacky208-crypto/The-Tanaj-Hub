// The rules of each game, with nothing about how it looks.
// Also used by the scripts in scripts/games, so no browser-only code here.

// ---- Shem HaYom ----

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;

// 'correct' | 'present' | 'absent' for each letter. A letter is only marked as
// many times as the answer has it.
export function scoreGuess(guess, answer) {
  const marks = Array(guess.length).fill('absent');
  const left = {};
  [...answer].forEach((c, i) => {
    if (guess[i] === c) marks[i] = 'correct';
    else left[c] = (left[c] || 0) + 1;
  });
  [...guess].forEach((c, i) => {
    if (marks[i] === 'correct' || !left[c]) return;
    marks[i] = 'present';
    left[c] -= 1;
  });
  return marks;
}

// ---- Degalim ----

export const MAX_MISTAKES = 4;

// ---- Tehom ----

export const PROMPTS = 7;
export const PROMPT_SECONDS = 25;
export const METRES_PER_POINT = 10;
// Points → the tier's name in gameStrings.js. 700 points is a perfect dive.
// 'clever' (Too clever) isn't a little rarer than plankton: it's an answer that
// feels niche but that everyone says.
export const TIERS = { 10: 'plankton', 15: 'clever', 30: 'schooler', 60: 'rare', 85: 'deepcut', 100: 'tehom' };
// The whole dive is named after a tier too, by its score.
export const BEARINGS = [
  { from: 0, tier: 'plankton' }, { from: 151, tier: 'schooler' }, { from: 251, tier: 'rare' }, { from: 351, tier: 'deepcut' }, { from: 450, tier: 'tehom' },
];
export const bearingOf = (score) => BEARINGS.findLast((b) => score >= b.from).tier;

// What is met on the way down, in metres, and where the Tanach speaks of it.
// The words are `marks` in gameStrings.js, in the same order.
export const MARKS = [
  { depth: 150 }, { depth: 550, ref: 'yona 2:6' }, { depth: 1000, ref: 'tehilim 107:24' }, { depth: 2000, ref: 'yona 2:1' },
  { depth: 3000, ref: 'shemot 15:5' }, { depth: 4000, ref: 'bereshit 1:2' }, { depth: 5000, ref: 'tehilim 104:26' },
  { depth: 6000, ref: 'yona 2:7' }, { depth: 7000, ref: 'iyov 38:16' },
];
// Gear for the dove: how many days in a row earn it. Once earned, it stays.
export const GEAR = [
  { id: 'olive', days: 1, ref: 'bereshit 8:11' }, { id: 'coat', days: 3, ref: 'bereshit 37:3' }, { id: 'turban', days: 7, ref: 'shemot 28:37' },
  { id: 'helmet', days: 14, ref: 'shmuela 17:5' }, { id: 'crown', days: 30, ref: 'shmuelb 12:30' },
];

// { "10": ["…"], "100": ["…"] } → [{ text, points }]
export function flattenAnswers(answers) {
  return Object.entries(answers).flatMap(([points, list]) => list.map((text) => ({ text, points: Number(points) })));
}

// ---- Guess the sefer ----

export const PESUKIM = 5;
export const PASUK_SECONDS = 30;
export const PEREK_SECONDS = 30;

// The 24 sefarim as they stand on the shelf. The ones that hold several of the
// site's books ask which one together with the perek.
export const SHELVES = [
  [
    { id: 'bereshit' }, { id: 'shemot' }, { id: 'vaikra' }, { id: 'bamidbar' }, { id: 'devarim' },
  ],
  [
    { id: 'yehoshua' }, { id: 'shoftim' },
    { id: 'shmuel', books: ['shmuela', 'shmuelb'] },
    { id: 'melajim', books: ['melajima', 'melajimb'] },
    { id: 'yeshayahu' }, { id: 'yirmiyahu' }, { id: 'yejezkel' },
    { id: 'treiasar', books: ['hoshea', 'yoel', 'amosh', 'ovadia', 'yona', 'mija', 'nahum', 'habakuk', 'tzefania', 'jagai', 'zejaria', 'malaji'] },
  ],
  [
    { id: 'tehilim' }, { id: 'mishle' }, { id: 'iyov' }, { id: 'shir-hashirim' }, { id: 'rut' }, { id: 'eja' },
    { id: 'kohelet' }, { id: 'ester' }, { id: 'daniel' },
    { id: 'ezranehemia', books: ['ezra', 'nehemia'] },
    { id: 'divre', books: ['divre-hayamim-a', 'divre-hayamim-b'] },
  ],
];
export const booksIn = (sefer) => sefer.books || [sefer.id];
export const seferOf = (book) => SHELVES.flat().find((s) => booksIn(s).includes(book));
const shelfOf = (id) => SHELVES.findIndex((shelf) => shelf.some((s) => s.id === id));

export const BEST_SEFER = 100;
export const BEST_PEREK = 100;

// Close counts: the sefer next to it 60, two away 40, the right shelf 20.
export function seferPoints(pickedId, rightId) {
  if (pickedId === rightId) return BEST_SEFER;
  const shelf = shelfOf(rightId);
  if (shelfOf(pickedId) !== shelf) return 0;
  const at = (id) => SHELVES[shelf].findIndex((s) => s.id === id);
  const away = Math.abs(at(pickedId) - at(rightId));
  return away === 1 ? 60 : away === 2 ? 40 : 20;
}

// The exact perek 100, one away 60, up to three away 30. In a sefer with several
// books (Shmuel, Trei Asar…) it has to be the right book.
export function perekPoints(picked, right) {
  if (!picked || picked.book !== right.book) return 0;
  const away = Math.abs(picked.chapter - right.chapter);
  return away === 0 ? BEST_PEREK : away === 1 ? 60 : away <= 3 ? 30 : 0;
}

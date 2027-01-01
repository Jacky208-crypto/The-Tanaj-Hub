// Text helpers for the games: the "English | Español | עברית" strings the
// puzzles are written in, and recognising typed answers however they're spelled.
// Also used by the scripts in scripts/games, so no browser-only code here.

import { stripNikud } from '../hebrewText.js';

const LANG_INDEX = { english: 0, spanish: 1, hebrew: 2 };

// "Reuven | Rubén | ראובן | Reuben" → [en, es, he, ...other accepted spellings]
export const parts = (s) => String(s).split('|').map((x) => x.trim());

// The part of a puzzle string for the site's language (English if it's empty).
export function say(s, language) {
  const p = parts(s);
  return p[LANG_INDEX[language]] || p[0];
}

// ---- Hebrew letters ----

const FINALS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const TO_FINAL = Object.fromEntries(Object.entries(FINALS).map(([f, l]) => [l, f]));

export const plainHebrew = (s) => stripNikud(s.normalize('NFC')).replace(/[^\u05D0-\u05EA]/g, '')
  .replace(/[ךםןףץ]/g, (c) => FINALS[c]);
export const finalForm = (letter) => TO_FINAL[letter] || letter;

// ---- Typed answers ----

const isHebrew = (s) => /[\u05D0-\u05EA]/.test(s);

// The same name is written many ways: Yitzchak / Itzjak / Isaac's "Itzhak",
// Chevron / Hevron / Jevrón. This folds the usual ones into one key.
function latinKey(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/gu(?=[ei])/g, 'g') // Spanish: Guidón, Quislev
    .replace(/qu(?=[ei])/g, 'k')
    .replace(/ei/g, 'e') // Beit / Bet
    .replace(/tz|ts/g, 'z')
    .replace(/sch|sh/g, 's')
    .replace(/ch|kh|j/g, 'h')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ck|[qc]/g, 'k')
    .replace(/[wb]/g, 'v')
    .replace(/oo|ou/g, 'u')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1')
    .replace(/(?<=.)h$/, '');
}

// Words that don't change which answer it is: "King David", "Har Sinai".
const LATIN_EXTRA = /^(the|king|queen|prophet|mount|mt|mountain|har|city of|river|el|la|los|las|rey|reina|profeta|monte|rio|río|ciudad de|sefer)\s+/i;
const HEBREW_EXTRA = /^(המלך|מלך|המלכה|הנביא|הר|נחל|נהר|ספר|עיר)\s+/;

function keysOf(text) {
  const raw = text.trim();
  if (!raw) return [];
  if (isHebrew(raw)) {
    const forms = [raw, raw.replace(HEBREW_EXTRA, '')];
    return [...new Set(forms.map(plainHebrew).filter(Boolean))].map((k) => `he:${k}`);
  }
  const forms = [raw, raw.replace(LATIN_EXTRA, '')];
  return [...new Set(forms.map(latinKey).filter(Boolean))].map((k) => `la:${k}`);
}

export function answerKeys(answer) {
  return [...new Set(parts(answer).flatMap(keysOf))];
}

// Whether `typed` is one of the spellings of `answer`, not just close to one.
export function isExact(typed, answer) {
  const keys = keysOf(typed);
  return answerKeys(answer).some((k) => keys.includes(k));
}

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

// Short names one letter apart are usually different people, so only longer
// ones forgive a typo.
const typosAllowed = (key) => (key.length >= 9 + 3 ? 2 : key.length >= 5 + 3 ? 1 : 0); // +3 for "he:"

// What people add to a name: whose son he is, his title, what kind of place it
// is. "Setur ben Michael" is Setur, "Har HaMor" is HaMor. Only tried when the
// whole of what was typed isn't an answer, so "Ben Hadad" stays Ben Hadad.
const LATIN_TAIL = /(\S)\s+(?:(?:ben|bin|ibn|bar|bat|son of|daughter of|brother of|wife of|father of|mother of|king of|hijo de|hija de|hermano de|esposa de|mujer de|padre de|madre de|rey de|melech|m[eé]lej|eshet|achi|of|de|del|from)\s.*|(?:the|el|la)\s+\S+|ha-?(?:kohen|cohen|melech|m[eé]lej|sofer|s[oó]fer|tzadik|rasha|\S*[ií]))$/i;
const LATIN_HEAD = /^(?:(?:the|el|la|los|las)\s+)?(?:(?:king|queen|mount|mountain|mountains|hill|hills|desert|valley|river|land|city|gate|cave|book|tribe|children|sons|rey|reina|monte|montes|montaña|colina|desierto|valle|r[ií]o|tierra|ciudad|puerta|cueva|libro|tribu|hijos)\s+(?:of|de|del)(?:\s+(?:the|el|la|los|las))?|har|harei|givat|guivat|midbar|emek|[eé]mek|eretz|[eé]retz|nachal|n[aá]jal|nahar|ir|shaar|sh[aá]ar|mearat|sefer|s[eé]fer|megillat|meguilat|hamelech|melech|m[eé]lej|shevet|sh[eé]vet|bnei|bn[eé]|prophet|profeta|navi)\s+/i;
const HEBREW_TAIL = /(\S)\s+(?:(?:בן|בת|בר|אחי|אשת|אבי|אם|מלך|מלכת)\s.*|ה\S+)$/;
const HEBREW_HEAD = /^(?:הר|הרי|הררי|גבעת|מדבר|עמק|ארץ|נחל|נהר|עיר|שער|מערת|ספר|מגילת|מגלת|מלך|המלך|שבט|בני|הנביא)\s+/;
const tidy = (text) => text.replace(/\([^)]*\)/g, ' ').replace(/[,;:]/g, ' ').replace(/\s+/g, ' ').trim();
const withoutTail = (text) => tidy(text).replace(isHebrew(text) ? HEBREW_TAIL : LATIN_TAIL, '$1');
function plainer(text) {
  const head = isHebrew(text) ? HEBREW_HEAD : LATIN_HEAD;
  const bare = (s) => s.replace(head, '');
  // The article: הכרמל / כרמל, HaKarmel / Karmel.
  const noArticle = (s) => s.replace(/^ה(?=\S{3})|^ha-?(?=\S{4})/i, '');
  const [raw, short] = [tidy(text), withoutTail(text)];
  return [...new Set([raw, short, bare(raw), bare(short), noArticle(bare(raw)), noArticle(bare(short))])].filter(Boolean);
}

// Which of `answers` was meant by `typed`? Its index, or -1. What fits two
// different answers equally well fits neither.
export function matchAnswer(typed, answers) {
  const all = answers.map(answerKeys);
  const whole = closest(keysOf(typed), all);
  if (whole >= 0) return whole;
  const forms = plainer(typed);
  // "Setur ben Michael" may also have a typo in "Setur"; for the rest, what is
  // left after taking words away has to be exactly an answer.
  for (const form of forms) {
    const keys = keysOf(form);
    const at = all.findIndex((ks) => ks.some((k) => keys.includes(k)));
    if (at >= 0) return at;
  }
  const name = withoutTail(typed);
  const near = name === typed.trim() ? -1 : closest(keysOf(name), all);
  return near >= 0 ? near : fullSpelling(keysOf(name), all);
}

// Hebrew written with one ו or י more or less: סיתור / סתור. Names of three
// letters are left out: שמע and שמוע, חנן and חנון are different people.
function fullSpelling(keys, all) {
  const same = (a, b) => {
    if (!a.startsWith('he:') || !b.startsWith('he:')) return false;
    const [long, short] = a.length > b.length ? [a.slice(3), b.slice(3)] : [b.slice(3), a.slice(3)];
    return short.length >= 4 && long.length === short.length + 1
      && [...long].some((c, i) => i > 0 && 'וי'.includes(c) && long.slice(0, i) + long.slice(i + 1) === short);
  };
  const hits = all.flatMap((ks, i) => (ks.some((k) => keys.some((mine) => same(mine, k))) ? [i] : []));
  return hits.length === 1 ? hits[0] : -1;
}

function closest(keys, all) {
  if (!keys.length) return -1;
  const exact = all.findIndex((ks) => ks.some((k) => keys.includes(k)));
  if (exact >= 0) return exact;

  let best = -1;
  let bestDistance = Infinity;
  let tie = false;
  all.forEach((ks, i) => {
    let d = Infinity;
    for (const k of ks) for (const mine of keys) {
      if (k.slice(0, 3) !== mine.slice(0, 3)) continue;
      const max = Math.min(typosAllowed(mine), typosAllowed(k));
      const n = max ? distance(mine, k, max) : Infinity;
      if (n <= max) d = Math.min(d, n);
    }
    if (d < bestDistance) { best = i; bestDistance = d; tie = false; }
    else if (d === bestDistance && d < Infinity) tie = true;
  });
  return tie ? -1 : best;
}

// ---- Places in the text ----

// "bereshit 24:15" → { book: 'bereshit', chapter: 24, verse: 15 } (verse optional)
export function parseRef(ref) {
  const m = String(ref).match(/^([a-z-]+) (\d+)(?::(\d+))?$/);
  return m && { book: m[1], chapter: Number(m[2]), verse: m[3] ? Number(m[3]) : undefined };
}

const HE_NUM = [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק'], [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'], [40, 'מ'], [30, 'ל'], [20, 'כ'], [10, 'י'], [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'], [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']];
export function hebrewNumber(n) {
  let out = '';
  for (let rest = n; rest > 0;) {
    if (rest === 15) return `${out}טו`;
    if (rest === 16) return `${out}טז`;
    const [value, letter] = HE_NUM.find(([v]) => v <= rest);
    out += letter;
    rest -= value;
  }
  return out;
}

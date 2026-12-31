// Checks a day's puzzles against the actual text of the Tanach, and fills in
// what can be looked up (the full pasuk, with nikud, for "Guess the sefer").

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { allBooks, getBookById } from '../../src/data/books.js';
import { answerKeys, parseRef, parts, plainHebrew } from '../../src/lib/games/text.js';
import { PESUKIM, PROMPTS, TIERS, WORD_LENGTH, seferOf } from '../../src/lib/games/rules.js';

export const TEXT = JSON.parse(gunzipSync(readFileSync(new URL('./tanach-he.json.gz', import.meta.url))));

// Every pasuk as plain words (no nikud, maqaf = space): " בראשית ברא … "
const words = (s) => s.replace(/\u05BE/g, ' ').split(/\s+/).map(plainHebrew).filter(Boolean);
const VERSES = allBooks.flatMap(({ id }) => TEXT[id].flatMap((chapter, c) => chapter.map((verse, v) => ({
  book: id, chapter: c + 1, verse: v + 1, plain: ` ${words(verse).join(' ')} `,
}))));
const ALL_PLAIN = VERSES.map((v) => v.plain).join('\n');

const getVerse = ({ book, chapter, verse }) => TEXT[book]?.[chapter - 1]?.[verse - 1];

// Is this name or phrase in the Tanach (with ו, ב, ל, ה… in front or not)?
export function inTanach(hebrew) {
  const w = words(hebrew).join(' ');
  return Boolean(w) && new RegExp(`[ \\n][ובלמכהש]{0,3}${w} `).test(ALL_PLAIN);
}

// Where `quote` (typed without nikud) sits in the vocalized pasuk: [start, end].
function locate(quote, verse) {
  const wanted = words(quote);
  const tokens = [...verse.matchAll(/[^\s\u05BE]+/g)].filter((m) => plainHebrew(m[0]));
  for (let i = 0; i + wanted.length <= tokens.length; i++) {
    if (wanted.every((w, j) => plainHebrew(tokens[i + j][0]) === w)) {
      const last = tokens[i + wanted.length - 1];
      return [tokens[i].index, last.index + last[0].replace(/[\u05C3\s]+$/, '').length];
    }
  }
  return null;
}

// → { errors, warnings, filled }. `recent` is what recent.sql returns: past
// days, so nothing comes back too soon.
export function checkDay(day, recent = []) {
  const errors = [];
  const warnings = [];
  const bad = (m) => errors.push(m);
  const hmm = (m) => warnings.push(m);
  const filled = structuredClone(day);
  const past = (key) => new Set(recent.flatMap((r) => r[key] || []));

  const tri = (s, where) => {
    const p = typeof s === 'string' ? parts(s) : [];
    if (p.length < 3 || p.slice(0, 3).some((x) => !x)) { bad(`${where}: needs "English | Español | עברית", got ${JSON.stringify(s)}`); return ['', '', '']; }
    if (!/[\u05D0-\u05EA]/.test(p[2])) bad(`${where}: the third part isn't Hebrew: ${s}`);
    if (/[\u05D0-\u05EA]/.test(p[0] + p[1])) bad(`${where}: Hebrew in the English or Spanish part: ${s}`);
    return p;
  };
  const refOk = (ref, where, needVerse) => {
    const r = parseRef(ref);
    if (!r || !getBookById(r.book)) { bad(`${where}: ref should look like "bereshit 24:15", got ${ref}`); return null; }
    if (!TEXT[r.book][r.chapter - 1] || (r.verse && !getVerse(r))) { bad(`${where}: ${ref} doesn't exist`); return null; }
    if (needVerse && !r.verse) { bad(`${where}: ${ref} needs a pasuk`); return null; }
    return r;
  };

  // ---- Shem HaYom: one word per language ----
  const usedWords = past('words');
  for (const lang of ['english', 'spanish', 'hebrew']) {
    const w = day.shem?.[lang];
    const at = `shem.${lang}`;
    if (!w) { bad(`${at} is missing`); continue; }
    const plain = lang === 'hebrew' ? plainHebrew(w.answer || '') : w.answer;
    if (lang === 'hebrew' ? [...plain].length !== WORD_LENGTH : !/^[A-ZÑ]{5}$/.test(plain || '')) bad(`${at}: "${w.answer}" isn't ${WORD_LENGTH} letters${lang === 'hebrew' ? '' : ' in capitals'}`);
    if (!['person', 'place'].includes(w.kind)) bad(`${at}.kind must be person or place`);
    if (!w.about) bad(`${at}.about is missing`);
    if (usedWords.has(plain) || usedWords.has(w.answer)) bad(`${at}: ${w.answer} was used recently`);
    const name = lang === 'hebrew' ? w.answer : w.he;
    const r = refOk(w.ref, `${at}.ref`, true);
    if (!name) bad(`${at}.he (the name in Hebrew) is missing`);
    else if (r && !new RegExp(` [ובלמכהש]{0,3}${words(name).join(' ')} `).test(` ${words(getVerse(r)).join(' ')} `)) bad(`${at}: ${name} isn't in ${w.ref}`);
    if (lang === 'hebrew' && filled.shem) filled.shem.hebrew.answer = plain;
  }

  // ---- Degalim ----
  const groups = day.degalim?.groups || [];
  if (groups.length !== 4) bad(`degalim needs 4 groups, has ${groups.length}`);
  const seen = [new Map(), new Map(), new Map()];
  const usedGroups = past('groups');
  groups.forEach((g, i) => {
    const title = tri(g.title, `degalim group ${i + 1} title`);
    if (usedGroups.has(g.title)) bad(`degalim: the group "${title[0]}" was used recently`);
    if (g.items?.length !== 4) bad(`degalim group "${title[0]}" needs 4 items`);
    if (!g.why) bad(`degalim group "${title[0]}" needs "why" (where each item is in the Tanach)`);
    else tri(g.why, `degalim group "${title[0]}" why`);
    (g.items || []).forEach((item) => {
      const p = tri(item, `degalim "${title[0]}"`);
      p.slice(0, 3).forEach((x, l) => {
        const k = x.toLowerCase();
        if (seen[l].has(k)) bad(`degalim: "${x}" appears twice`);
        seen[l].set(k, true);
        if (x.length > 18) hmm(`degalim: "${x}" is long for a tile`);
      });
      if (p[2] && !inTanach(p[2])) hmm(`degalim: "${p[2]}" isn't in the text of the Tanach as written`);
    });
    // "…is a valley too, but the kings need it" admits that an item fits twice.
    if (/\bneed(s|ed)?\b|elsewhere|necesitan?\b|hac[ií]an? falta|נדרש|צריכי/i.test(g.why || '')) bad(`degalim group "${title[0]}": "why" says an item fits another group too; every item may fit only one, so change the item`);
  });
  // The false group: four items that look like a group nobody asked for.
  const traps = day.degalim?.traps || [];
  if (!traps.length) bad('degalim needs "traps": at least one false group of four items');
  const groupOfItem = new Map(groups.flatMap((g, i) => (g.items || []).map((x) => [parts(x)[0], i])));
  traps.forEach((t) => {
    const title = tri(t.title, 'degalim trap title')[0];
    const items = new Set(t.items || []);
    if (items.size < 4) bad(`degalim trap "${title}" needs at least 4 items`);
    items.forEach((x) => { if (!groupOfItem.has(x)) bad(`degalim trap "${title}": "${x}" isn't one of the 16 (use the English)`); });
    const from = [...items].map((x) => groupOfItem.get(x));
    if (from.some((i) => from.filter((j) => j === i).length > 2)) bad(`degalim trap "${title}": no more than 2 of its items may come from the same group`);
    if (groups.some((g) => g.title === t.title)) bad(`degalim trap "${title}" is one of the real groups`);
  });

  // ---- Tehom ----
  const prompts = day.tehom?.prompts || [];
  if (prompts.length !== PROMPTS) bad(`tehom needs ${PROMPTS} prompts, has ${prompts.length}`);
  const usedPrompts = past('prompts');
  prompts.forEach((p, i) => {
    const at = `tehom ${i + 1} "${parts(p.q || '')[0]}"`;
    tri(p.q, at);
    if (usedPrompts.has(p.q)) bad(`${at} was used recently`);
    refOk(p.ref, `${at} ref`);
    const tiers = Object.keys(p.answers || {});
    tiers.filter((t) => !TIERS[t]).forEach((t) => bad(`${at}: no such tier ${t} (${Object.keys(TIERS).join(', ')})`));
    const list = Object.values(p.answers || {}).flat();
    if (list.length < 7) bad(`${at}: only ${list.length} answers; it needs a list with at least 7`);
    if (tiers.length < 3) bad(`${at}: spread the answers over at least 3 tiers`);
    if (p.answers?.['100']?.length !== 1) bad(`${at}: needs exactly one 100-point answer (Tehom), has ${p.answers?.['100']?.length || 0}`);
    const owner = new Map();
    list.forEach((a) => {
      const t = tri(a, at);
      if (t[2] && !inTanach(t[2])) hmm(`${at}: "${t[2]}" isn't in the text of the Tanach as written`);
      answerKeys(a).forEach((k) => {
        if (owner.has(k) && owner.get(k) !== a) bad(`${at}: "${parts(a)[0]}" and "${parts(owner.get(k))[0]}" can't be told apart (${k})`);
        owner.set(k, a);
      });
    });
  });

  // ---- Guess the sefer ----
  const pesukim = day.sefer?.pesukim || [];
  if (pesukim.length !== PESUKIM) bad(`sefer needs ${PESUKIM} pesukim, has ${pesukim.length}`);
  const usedRefs = past('pesukim');
  const sefarim = new Set();
  pesukim.forEach((p, i) => {
    const at = `sefer ${i + 1} (${p.ref})`;
    const r = refOk(p.ref, at, true);
    if (!r) return;
    if (usedRefs.has(p.ref)) bad(`${at} was used recently`);
    sefarim.add(seferOf(r.book).id);
    const verse = getVerse(r);
    if (/[()[\]]/.test(verse)) bad(`${at}: has a ketiv/qere note; choose another`);
    const mark = locate(p.quote || '', verse);
    if (!mark) { bad(`${at}: the quote isn't in that pasuk. It says: ${verse}`); return; }
    if (words(p.quote).length < 3) bad(`${at}: quote at least 3 words`);
    if (words(p.quote).length > 16) hmm(`${at}: the quote is long (${words(p.quote).length} words)`);
    const needle = ` ${words(p.quote).join(' ')} `;
    const elsewhere = VERSES.filter((v) => v.plain.includes(needle) && (v.book !== r.book || v.chapter !== r.chapter));
    if (elsewhere.length) bad(`${at}: the same words are also in ${elsewhere.slice(0, 5).map((v) => `${v.book} ${v.chapter}:${v.verse}`).join(', ')}; make the quote longer or choose another`);
    // The translation belongs to the quote, not to the pasuk around it.
    const means = parts(p.means || '');
    if (means.length !== 2 || means.some((x) => !x) || /[\u05D0-\u05EA]/.test(p.means)) bad(`${at}: "means" needs "English | Español" for the quoted words only`);
    else means.forEach((x) => { if (x.split(/\s+/).length > words(p.quote).length * 3 + 2) hmm(`${at}: "${x}" is long for the quote; does it add something?`); });
    filled.sefer.pesukim[i] = { ref: p.ref, quote: p.quote, means: p.means, text: verse, mark };
  });
  if (pesukim.length === PESUKIM && sefarim.size < PESUKIM) bad('sefer: use five different sefarim');

  return { errors, warnings, filled };
}

// What the next days have to avoid, from a finished day.
export const summary = (day) => ({
  words: Object.values(day.shem).map((w) => w.answer),
  groups: day.degalim.groups.map((g) => g.title),
  prompts: day.tehom.prompts.map((p) => p.q),
  pesukim: day.sefer.pesukim.map((p) => p.ref),
});

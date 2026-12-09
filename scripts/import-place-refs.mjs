// Fills places.refs (which verses name each place) from OpenBible.info's
// Bible Geocoding data (CC BY 4.0, https://www.openbible.info/geo/), then
// writes the result to the database and to supabase/content/places.json.
//
//   npm run import:place-refs                  downloads ancient.jsonl itself
//   npm run import:place-refs -- ancient.jsonl use a local copy
//   npm run import:place-refs -- --dry         report only, change nothing
//
// refs looks like {"bereshit": {"12": [1, 6]}}: book id → chapter → verses.
// A place is matched to an OpenBible entry by name or alias (nearest one when
// several share a name), then by a near-identical spelling plus map position; a match is only kept when the
// books it appears in agree with the place's own `books`.
// Needs supabase/content_setup.sql's `refs` column and SUPABASE_SECRET_KEY.

import { readFileSync } from 'node:fs';
import { adminClient, sortRows, writeContent } from './lib/supabaseAdmin.mjs';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const verbose = args.includes('--verbose'); // list every match made by coordinates
const file = args.find((a) => !a.startsWith('--'));
const SOURCE = 'https://raw.githubusercontent.com/openbibleinfo/Bible-Geocoding-Data/main/data/ancient.jsonl';

// OpenBible's OSIS book codes → ids in src/data/books.js.
const BOOKS = {
  Gen: 'bereshit', Exod: 'shemot', Lev: 'vaikra', Num: 'bamidbar', Deut: 'devarim',
  Josh: 'yehoshua', Judg: 'shoftim', '1Sam': 'shmuela', '2Sam': 'shmuelb', '1Kgs': 'melajima', '2Kgs': 'melajimb',
  Isa: 'yeshayahu', Jer: 'yirmiyahu', Ezek: 'yejezkel', Hos: 'hoshea', Joel: 'yoel', Amos: 'amosh', Obad: 'ovadia',
  Jonah: 'yona', Mic: 'mija', Nah: 'nahum', Hab: 'habakuk', Zeph: 'tzefania', Hag: 'jagai', Zech: 'zejaria', Mal: 'malaji',
  Ps: 'tehilim', Prov: 'mishle', Job: 'iyov', Song: 'shir-hashirim', Ruth: 'rut', Lam: 'eja', Eccl: 'kohelet',
  Esth: 'ester', Dan: 'daniel', Ezra: 'ezra', Neh: 'nehemia', '1Chr': 'divre-hayamim-a', '2Chr': 'divre-hayamim-b',
};

// OpenBible numbers verses the English way; the site follows the Hebrew text.
// These three books are shifted in a way that is easy to correct exactly.
function toHebrew(book, chapter, verse) {
  if (book === 'Joel') {
    if (chapter === 2 && verse >= 28) return [3, verse - 27];
    if (chapter === 3) return [4, verse];
  } else if (book === 'Mal') {
    if (chapter === 4) return [3, verse + 18];
  } else if (book === 'Jonah') {
    if (chapter === 1 && verse === 17) return [2, 1];
    if (chapter === 2) return [2, verse + 1];
  }
  return [chapter, verse];
}

// Places whose name shares nothing with OpenBible's (Mitzrayim is Egypt).
const OVERRIDES = {
  Mitzrayim: 'Egypt', Ofir: 'Ophir', Eufrates: 'Euphrates', 'Bavel 1': 'Babylon 1',
  'Sea of Galil': 'Chinnereth', 'Sea of Mitzrayim': 'Red Sea 1', Shitim: 'Abel-shittim',
  'Chislot-Tabor': 'Chesulloth',
};

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
// Sephardic and English spellings of one name (Beit-El / Bethel, Akko / Acco)
// share their consonants, so compare those.
const skeleton = (s) => s.toLowerCase()
  .replace(/beit/g, 'beth').replace(/ph/g, 'f').replace(/th|tz|ts/g, (m) => (m === 'th' ? 't' : 'z'))
  .replace(/[cq]/g, 'k').replace(/[vw]/g, 'b').replace(/[^a-z]/g, '')
  .replace(/[aeiouyjh]/g, '').replace(/(.)\1+/g, '$1');
function similarity(a, b) {
  if (!a || !b) return 0;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}
const distance = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 0.8);

const text = file
  ? readFileSync(file, 'utf8')
  : await fetch(SOURCE).then((r) => { if (!r.ok) throw new Error(`Download failed: HTTP ${r.status}`); return r.text(); });

const entries = text.split('\n').filter(Boolean).map((line) => {
  const row = JSON.parse(line);
  const refs = {};
  for (const v of row.verses || []) {
    const [osis, ch, vs] = v.osis.split('.');
    if (!BOOKS[osis] || !ch || !vs) continue; // New Testament, or a verse range we can't place
    const [chapter, verse] = toHebrew(osis, Number(ch), Number(vs.split('-')[0]));
    const list = ((refs[BOOKS[osis]] ??= {})[chapter] ??= []);
    if (!list.includes(verse)) list.push(verse);
  }
  for (const book of Object.values(refs)) for (const ch of Object.keys(book)) book[ch].sort((a, b) => a - b);
  const points = [];
  for (const ident of row.identifications || []) {
    for (const res of ident.resolutions || []) {
      if (res.lonlat) { const [lng, lat] = res.lonlat.split(',').map(Number); points.push([lat, lng]); }
    }
  }
  return { name: row.friendly_id, refs, points, books: Object.keys(refs) };
}).filter((e) => e.books.length);

const byName = new Map();
for (const e of entries) {
  const k = norm(e.name);
  if (!byName.has(k)) byName.set(k, []);
  byName.get(k).push(e);
}

const db = adminClient();
const places = await db.selectAll('places', 'id');
const nearest = (p, e) => Math.min(99, ...e.points.map((pt) => distance([p.lat, p.lng], pt)));
const nameScore = (p, e) =>
  Math.max(...[p.name, ...(p.aliases || [])].map((n) => similarity(skeleton(n), skeleton(e.name))));
const agrees = (p, e) => e.books.some((b) => p.books.includes(b));

const stats = { name: 0, coords: 0, none: 0, wrongBooks: 0 };
const unmatched = [];
for (const p of places) {
  const named = [...new Set([p.name, ...(p.aliases || [])].flatMap((n) => byName.get(norm(n)) || []))]
    .filter((e) => agrees(p, e))
    .sort((a, b) => nearest(p, a) - nearest(p, b));
  let hit = named[0];
  let how = 'name';
  if (!hit && OVERRIDES[p.name]) {
    hit = entries.find((e) => e.name === OVERRIDES[p.name]);
    how = 'name';
  }
  if (!hit) {
    // Same place spelled differently: a close name, and close on the map.
    const close = entries
      .filter((e) => agrees(p, e) && nearest(p, e) < 1.5 && nameScore(p, e) >= 0.8)
      .sort((a, b) => nameScore(p, b) - nameScore(p, a) || nearest(p, a) - nearest(p, b));
    hit = close[0];
    how = 'coords';
  }
  if (hit && verbose && how === 'coords') console.log(`  ${p.name} ← ${hit.name}`);
  if (hit) { p.refs = hit.refs; stats[how]++; } else { p.refs = {}; stats.none++; unmatched.push(p.name); }
}

console.log(`${places.length} places: ${stats.name} matched by name, ${stats.coords} by coordinates, ${stats.none} left without verses.`);
if (unmatched.length) console.log(`No verses for: ${unmatched.slice(0, 40).join(', ')}${unmatched.length > 40 ? ', …' : ''}`);
if (dry) process.exit(0);

await db.upsert('places', places);
writeContent('places', sortRows(places, 'id'));
console.log('Saved to the database and supabase/content/places.json.');

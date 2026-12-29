// Builds the files the games check against, from the public-domain "Tanach with
// Nikkud" text and the site's translations. They only need rebuilding if the
// rules here change:   node scripts/games/build-data.mjs <folder>
// <folder> holds one <bookId>.json per book: { he, en, es } arrays of verses.
//
//   scripts/games/tanach-he.json.gz   the Hebrew text, to check pesukim and names
//   public/games/words-he.json        every 5-letter word in the Tanach
//   public/games/words-latin.json     5-letter English, Spanish and name guesses
// The word files are one long string, cut every 5 letters by the site.

import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { allBooks } from '../../src/data/books.js';
import { plainHebrew } from '../../src/lib/games/text.js';

const dir = process.argv[2];
const root = new URL('../../', import.meta.url);
const text = {};
const hebrew = new Set();
const latin = new Set();

const addLatin = (s) => {
  const plain = s.replace(/<[^>]+>/g, ' ').replace(/&[^;\s]+;/g, ' ')
    .replace(/ñ/gi, '1').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/1/g, 'ñ').toUpperCase();
  for (const w of plain.split(/[^A-ZÑ]+/)) if (w.length === 5) latin.add(w);
};

for (const { id } of allBooks) {
  const book = JSON.parse(readFileSync(`${dir}/${id}.json`, 'utf8'));
  text[id] = book.he;
  for (const verse of book.he.flat()) {
    for (const w of verse.split(/[\s\u05BE]+/)) {
      const plain = plainHebrew(w);
      if (plain.length === 5) hebrew.add(plain);
    }
  }
  [book.en, book.es].flat(2).forEach((v) => addLatin(String(v)));
}
for (const file of ['quiz_questions', 'places', 'note_entries', 'midrashim']) {
  addLatin(readFileSync(new URL(`supabase/content/${file}.json`, root), 'utf8').replace(/\\n/g, ' '));
}

writeFileSync(new URL('scripts/games/tanach-he.json.gz', root), gzipSync(JSON.stringify(text), { level: 9 }));
writeFileSync(new URL('public/games/words-he.json', root), JSON.stringify([...hebrew].sort().join('')));
writeFileSync(new URL('public/games/words-latin.json', root), JSON.stringify([...latin].sort().join('')));
console.log(`Hebrew words: ${hebrew.size}, Latin words: ${latin.size}`);

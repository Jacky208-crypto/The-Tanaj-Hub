import { cached, prefetch, DAY } from './cache';
import { cleanVerse } from './cleanVerse';
import { applySpanishFixes } from './spanishText';

// Fetching and cleaning Sefaria verse text, shared by the chapter reader and
// the "insert a pasuk" picker in My Notes.

// Sefaria's newly-added Spanish translation of the whole Tanakh.
const SPANISH_VERSION = 'spanish|Tanaj Español, trans. Rav Yehuda Ribco, 2026 [es]';

// Sefaria's text of a perek never changes under us, so it is kept for a month.
const TEXT_MAX_AGE = 30 * DAY;

export function fetchSpanishFromSefaria(sefariaBookName, chapterNum) {
  return cached(`text:es:${sefariaBookName}.${chapterNum}`, () => loadSpanish(sefariaBookName, chapterNum), { maxAge: TEXT_MAX_AGE });
}

async function loadSpanish(sefariaBookName, chapterNum) {
  const url =
    `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(sefariaBookName)}.${chapterNum}` +
    `?version=${encodeURIComponent(SPANISH_VERSION)}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();

  const verses = data.versions?.[0]?.text;
  if (!verses?.length) throw new Error('No verses returned — chapter may be empty.');
  return applySpanishFixes(sefariaBookName, chapterNum, verses).map(v => cleanVerse(v, 'spanish'));
}

// Hebrew + JPS English for a whole chapter.
export function fetchChapterText(sefariaBookName, chapterNum) {
  return cached(`text:he-en:v2:${sefariaBookName}.${chapterNum}`, () => loadChapterText(sefariaBookName, chapterNum), { maxAge: TEXT_MAX_AGE });
}

async function loadChapterText(sefariaBookName, chapterNum) {
  const res = await fetch(
    `https://www.sefaria.org/api/texts/${encodeURIComponent(sefariaBookName)}.${chapterNum}?commentary=0&context=0&pad=0&ven=Tanakh:%20The%20Holy%20Scriptures,%20published%20by%20JPS`
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return {
    english: data.text.map(v => cleanVerse(v, 'english')),
    hebrew: data.he.map(v => cleanVerse(v, 'hebrew')),
  };
}

// One chapter's verses in 'hebrew' | 'english' | 'spanish'.
export async function fetchChapterVerses(sefariaBookName, chapterNum, lang) {
  if (lang === 'spanish') return fetchSpanishFromSefaria(sefariaBookName, chapterNum);
  const text = await fetchChapterText(sefariaBookName, chapterNum);
  return text[lang] || text.hebrew;
}

// Quietly fetch a perek the reader is likely to open next. `lang` is the
// language being read: Hebrew and English arrive in one request, Spanish is a
// second one, fetched only when Spanish is the language in use.
export function prefetchChapter(sefariaBookName, chapterNum, lang) {
  prefetch(`text:he-en:v2:${sefariaBookName}.${chapterNum}`, () => loadChapterText(sefariaBookName, chapterNum), { maxAge: TEXT_MAX_AGE });
  if (lang === 'spanish') {
    prefetch(`text:es:${sefariaBookName}.${chapterNum}`, () => loadSpanish(sefariaBookName, chapterNum), { maxAge: TEXT_MAX_AGE });
  }
}

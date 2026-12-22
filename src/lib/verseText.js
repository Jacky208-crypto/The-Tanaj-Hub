import { cached, prefetch, DAY } from './cache';
import { applySpanishFixes, cleanSpanishNames, unwrapSpanishBrackets } from './spanishText';

// Fetching and cleaning Sefaria verse text, shared by the chapter reader and
// the "insert a pasuk" picker in My Notes.

// Sefaria's JPS English is HTML: translator footnotes sit inline as
// <sup class="footnote-marker">a</sup><i class="footnote">Meaning of Heb. uncertain.</i>,
// the divine name is small caps (L<small>ORD</small>), and poetry lines are
// split with <br>. Footnotes have to go while they are still tagged: once the
// tags are stripped their text is indistinguishable from the verse.
function stripSefariaHtml(text) {
  return String(text)
    .replace(/<sup class="footnote-marker">[\s\S]*?<\/sup>/g, '')
    .replace(/<i class="footnote">[\s\S]*?<\/i>/g, '')
    .replace(/<sup class="endFootnote">[\s\S]*?<\/sup>/g, '')
    // Small caps: L<small>ORD</small> → Lord, G<small>OD</small> → God.
    .replace(/([A-Z])<small>([A-Z]+)<\/small>/g, (_, first, rest) => first + rest.toLowerCase())
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&[#a-z0-9]+;/gi, ' ');
}

export function cleanVerse(text, lang) {
  if (!text) return '';

  let cleaned = stripSefariaHtml(text)
    // Ezekiel 24 carries the verse numbers of a reordered text, e.g. "{24}".
    .replace(/\{[^}]+\}/g, '')
    .replace(/^\d+\./, '');

  if (lang === 'english') {
    // JPS brackets words the translator supplied ("[Abraham] planted a
    // tamarisk"), and its parentheses are part of the verse: keep both texts,
    // drop only the bracket marks.
    cleaned = cleaned.replace(/\[([^\]]*)\]/g, '$1');
  }
  if (lang === 'spanish') {
    cleaned = cleanSpanishNames(unwrapSpanishBrackets(cleaned))
      .replace(/\([^)]*\)/g, '')
      .replace(/\[[^\]]*\]/g, '');
  }
  // Hebrew: keep ketiv (written) / qere (read) pairs exactly as Sefaria shows
  // them, e.g. "(מלך) [הַמֶּֽלֶךְ]" — stripping them drops words from the pasuk.
  return cleaned
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?’”])/g, '$1')
    .replace(/([“‘])\s+/g, '$1')
    .trim();
}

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

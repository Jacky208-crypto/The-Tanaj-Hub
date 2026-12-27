// Lessons (supabase/classes_setup.sql section 21): an ordered list of blocks a
// teacher edits, shows on the board and prints as a source sheet.
//
//   { type: 'pesukim', book, chapter, from, to }   the text is loaded when shown
//   { type: 'commentary', title, he_title, ref, he: [..], tr: [..] }   plain text
//   { type: 'text', style: 'heading' | 'body' | 'private', text }
//   { type: 'question', text, answer }
//   { type: 'choice', q: { question_*, options_*, correct_index } }   from the bank
// Every block also has an `id`, unique inside its lesson.

import { useEffect, useState } from 'react';
import { bookLabel, getBookById } from '../data/books';
import { fetchChapterText, fetchSpanishFromSefaria } from './verseText';
import { fetchChapterCommentary, fetchTranslation } from './sefariaCommentary';
import { bankQuizFor, drawSource } from './library';

export const MAX_BLOCKS = 80;
export const newId = () => Math.random().toString(36).slice(2, 10);
export const withId = (block) => ({ id: newId(), ...block });

export function pesukimRef(b, language) {
  const range = b.to > b.from ? `${b.from}–${b.to}` : b.from;
  return `${bookLabel(b.book, language)} ${b.chapter}:${range}`;
}

// A perek as [{ verse, he, tr }]. Hebrew lessons have no translation.
export async function loadPerek(bookId, chapter, language) {
  const { sefaria } = getBookById(bookId);
  const [text, spanish] = await Promise.all([
    fetchChapterText(sefaria, chapter),
    language === 'spanish' ? fetchSpanishFromSefaria(sefaria, chapter).catch(() => []) : null,
  ]);
  const tr = language === 'hebrew' ? [] : spanish ?? text.english;
  return text.hebrew.map((he, i) => ({ verse: i + 1, he, tr: tr[i] || '' }));
}

// The pesukim of a block: null while loading, [] when they couldn't be loaded.
export function usePesukim(block, language) {
  const { book, chapter, from, to } = block;
  const key = `${book}.${chapter}.${language}`;
  const [loaded, setLoaded] = useState({ key: null, rows: null });
  useEffect(() => {
    let active = true;
    loadPerek(book, chapter, language)
      .then((rows) => { if (active) setLoaded({ key, rows }); })
      .catch(() => { if (active) setLoaded({ key, rows: [] }); });
    return () => { active = false; };
  }, [book, chapter, language, key]);
  return loaded.key === key ? loaded.rows.filter((r) => r.verse >= from && r.verse <= to) : null;
}

// Sefaria's light HTML as plain text. Lessons are shared between co-teachers,
// so only text is ever stored and shown, never markup.
export function plainText(html) {
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, ' '), 'text/html');
  return doc.body.textContent.replace(/\s+/g, ' ').trim();
}

// A commentary block from a passage of fetchSourceText().
export async function commentaryBlock(passage, title, heTitle, language) {
  let tr = [];
  if (language === 'english') tr = passage.en;
  if (language === 'spanish' || (language === 'english' && !tr.length)) {
    const code = language === 'spanish' ? 'es' : 'en';
    // No translation available: the block keeps the Hebrew (and any English).
    tr = await fetchTranslation([passage], code).then((r) => r[passage.ref] || []).catch(() => passage.en);
  }
  return withId({
    type: 'commentary', title, he_title: heTitle, ref: passage.ref,
    he: passage.he.map(plainText), tr: tr.map(plainText),
  });
}

const choiceBlock = (q) => withId({
  type: 'choice',
  q: Object.fromEntries(['question_en', 'question_es', 'question_he', 'options_en', 'options_es', 'options_he', 'correct_index']
    .filter((k) => q[k] != null).map((k) => [k, q[k]])),
});

// Bank questions on a perek, as blocks ([] when the sefer has none).
export async function questionBlocks(book, chapter, count) {
  if (!bankQuizFor(book)) return [];
  return (await drawSource({ book, chapters: String(chapter), count })).map(choiceBlock);
}

const CHUNK = 6; // pesukim shown together

// A first draft for a passage: the pesukim in short sections, each followed by
// one Rashi, then questions from the bank. Only the text has to load; Rashi and
// the questions are left out if they can't be reached.
export async function draftLesson({ book, chapter, from, to }, language) {
  const { sefaria } = getBookById(book);
  const [perek, rashi, questions] = await Promise.all([
    loadPerek(book, chapter, language),
    fetchChapterCommentary('Rashi', sefaria, chapter).catch(() => []),
    questionBlocks(book, chapter, 4).catch(() => []),
  ]);
  const start = Math.min(from || 1, perek.length);
  const end = Math.min(Math.max(to || perek.length, start), perek.length);

  const sections = [];
  for (let v = start; v <= end; v += CHUNK) sections.push([v, Math.min(v + CHUNK - 1, end)]);
  // A one- or two-pasuk leftover joins the section before it.
  const last = sections[sections.length - 1];
  if (sections.length > 1 && last[1] - last[0] < 2) { sections.pop(); sections[sections.length - 1][1] = last[1]; }

  // One Rashi per section: the fullest one that still fits on a screen.
  const size = (p) => p.he.join(' ').length;
  const blocks = await Promise.all(sections.map(async ([a, b]) => {
    const best = rashi.filter((p) => p.verse >= a && p.verse <= b && size(p) <= 600).sort((x, y) => size(y) - size(x))[0];
    return [
      withId({ type: 'pesukim', book, chapter, from: a, to: b }),
      ...(best ? [await commentaryBlock(best, 'Rashi', 'רש"י', language)] : []),
    ];
  }));
  return [...blocks.flat(), ...questions];
}

// ---- the passage picker's fields ----

export const EMPTY_PASSAGE = { book: 'bereshit', chapter: '1', from: '', to: '' };

// The fields as numbers, or null when the perek doesn't exist. `to` is null
// for "to the end".
export function readPassage(p) {
  const chapter = Number(p.chapter);
  const max = getBookById(p.book)?.chapters;
  if (!max || !Number.isInteger(chapter) || chapter < 1 || chapter > max) return null;
  const from = Math.max(1, Math.floor(Number(p.from)) || 1);
  const to = Math.floor(Number(p.to)) || null;
  return { book: p.book, chapter, from, to: to && Math.max(from, to) };
}

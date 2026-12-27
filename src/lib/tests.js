// Helpers shared by the test player, the tests library and the printed paper.
//
// A test item is {type: 'mc' | 'free', question_en/_es/_he, options_en/_es/_he,
// correct_index, answer_en/_es/_he, source_en/_es/_he, book?, chapter?}.
// Practice papers store items like this; the exam simulator turns random
// quiz_questions rows into them.

import { allBooks, getBookById } from '../data/books';

const SUFFIX = { english: 'en', spanish: 'es', hebrew: 'he' };
export const LANGUAGES = [
  { id: 'english', label: 'English' },
  { id: 'spanish', label: 'Español' },
  { id: 'hebrew', label: 'עברית' },
];
export const dirOf = (lang) => (lang === 'hebrew' ? 'rtl' : 'ltr');

// A multiple-choice item from a quiz_questions row.
export function itemFromQuestion(q) {
  return { ...q, type: 'mc' };
}

// A free-response item from a quiz_questions row: the correct option becomes
// the model answer (in each language). Questions that only make sense with the
// options in front of you ("which of the following…") are not usable this way.
const NEEDS_OPTIONS = /\b(of|from) (the following|these|them)\b|\bwhich one of\b/i;
export const usableAsFree = (q) => !NEEDS_OPTIONS.test(q.question_en || '');
export function freeFromQuestion(q) {
  const item = { ...q, type: 'free' };
  for (const code of ['en', 'es', 'he']) {
    const opts = q[`options_${code}`];
    if (opts?.[q.correct_index]) item[`answer_${code}`] = opts[q.correct_index];
  }
  delete item.options_en; delete item.options_es; delete item.options_he; delete item.correct_index;
  return item;
}

// One field of an item in a language, falling back to English.
export function field(item, name, lang) {
  return item[`${name}_${SUFFIX[lang]}`] || item[`${name}_en`] || '';
}

// The options of an item in a language (English when it isn't translated).
export function optionsOf(item, lang) {
  return item[`options_${SUFFIX[lang]}`] || item.options_en || [];
}

// The same text in each chosen language, without repeating identical text
// (untranslated items fall back to English).
export function variants(languages, get) {
  const seen = new Set();
  const out = [];
  for (const lang of languages) {
    const text = get(lang);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push({ lang, text });
  }
  return out;
}

// What the right answer to an item reads as, in each chosen language.
export function answerTexts(item, languages) {
  return variants(languages, (l) => (item.type === 'free'
    ? field(item, 'answer', l)
    : optionsOf(item, l)[item.correct_index]));
}

// Short answers can't be graded by the computer; this is how much of a point
// the student gave themselves.
export const MARKS = { right: 1, partly: 0.5, missed: 0 };

export function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

// Items shaped for the printable Worksheet. A free answer becomes its only
// "option", so the key can print it; `free` keeps it off the student's page.
export function worksheetQuestions(items) {
  return items.map((item, i) => {
    const free = item.type === 'free';
    const q = { id: i, free, correct_index: free ? 0 : item.correct_index };
    for (const l of ['en', 'es', 'he']) {
      if (item[`question_${l}`]) q[`question_${l}`] = item[`question_${l}`];
      if (item.type === 'free') {
        const answer = item[`answer_${l}`];
        const source = item[`source_${l}`];
        if (answer) q[`options_${l}`] = [source ? `${answer} (${source})` : answer];
      } else if (item[`options_${l}`]) {
        q[`options_${l}`] = item[`options_${l}`];
      }
    }
    return q;
  });
}

// Book labels, longest first, so "Shmuel Bet" wins over a shorter match.
const LABELS = [...allBooks].sort((a, b) => b.label.length - a.label.length);

// Single-book quizzes whose key isn't the book id.
const QUIZ_KEY_BOOK = { shmuelAlef: 'shmuela', shmuelBet: 'shmuelb', melajimAlef: 'melajima', melajimBet: 'melajimb' };

// The sefer (and perek) of an item. Bank questions carry `book` (multi-book
// quizzes) or are named by their single-book quiz; ready-made papers are
// classified from their source ("Shmuel Bet 19:14").
export function withSefer(item) {
  if (item.book) return item;
  const fromQuiz = QUIZ_KEY_BOOK[item.quiz_key] || (getBookById(item.quiz_key) && item.quiz_key);
  if (fromQuiz) return { ...item, book: fromQuiz };
  const source = (item.source_en || '').trim().toLowerCase();
  const book = LABELS.find((b) => source.startsWith(b.label.toLowerCase()));
  if (!book) return item;
  const chapter = Number(source.slice(book.label.length).match(/\d+/)?.[0]) || null;
  return { ...item, book: book.id, ...(chapter ? { chapter } : {}) };
}

// Teacher library sets (supabase/classes_setup.sql section 20): a teacher's
// own quiz or full-length test, mixing bank questions (drawn by sefer and
// perakim) with questions the teacher wrote.
//
// A set's own_questions use the test-item shape (see lib/tests.js), with the
// text under the set's language: {type: 'mc' | 'free', question_he, options_he,
// correct_index, answer_he, source_he, book?, chapter?}.

import { QUIZ_BOOKS, QUIZ_CHAPTERS, getBookById, parseChapters } from '../data/books';
import { getRandomQuestions } from './content';
import { freeFromQuestion, itemFromQuestion, usableAsFree, withSefer } from './tests';

export const SUFFIX = { english: 'en', spanish: 'es', hebrew: 'he' };

// Single-book quizzes whose key isn't the book id.
const BOOK_QUIZ = { shmuela: 'shmuelAlef', shmuelb: 'shmuelBet', melajima: 'melajimAlef', melajimb: 'melajimBet' };

// The bank quiz a book's questions live in: {quizKey, multi} or null.
export function bankQuizFor(bookId) {
  const single = BOOK_QUIZ[bookId] || bookId;
  if (QUIZ_CHAPTERS[single]) return { quizKey: single, multi: false };
  const multi = Object.keys(QUIZ_BOOKS).find((k) => QUIZ_BOOKS[k].includes(bookId));
  return multi ? { quizKey: multi, multi: true } : null;
}

// Every book that has bank questions, in Tanach order.
export function bankBooks(allBooks) {
  return allBooks.filter((b) => bankQuizFor(b.id));
}

// Checks a bank rule; returns an error key or null.
export function sourceError(source) {
  if (!source.book || !bankQuizFor(source.book)) return 'library.errSourceBook';
  const count = Number(source.count);
  if (!Number.isInteger(count) || count < 1 || count > 100) return 'library.errSourceCount';
  if (source.chapters?.trim()) {
    try { parseChapters(source.chapters, getBookById(source.book).chapters); } catch { return 'library.errSourceChapters'; }
  }
  return null;
}

// Random bank questions for one rule, as quiz_questions rows (with `book`).
// Free-response tests drop questions that need their options, so they draw extra.
export async function drawSource(source, { free = false } = {}) {
  const { quizKey, multi } = bankQuizFor(source.book);
  const book = getBookById(source.book);
  const chapters = source.chapters?.trim() ? parseChapters(source.chapters, book.chapters) : [];
  const count = Number(source.count) || 10;
  const rows = await getRandomQuestions(
    [quizKey],
    free ? Math.ceil(count * 1.5) + 5 : count,
    !multi && chapters.length ? { [quizKey]: chapters } : undefined,
    multi ? { [quizKey]: { [source.book]: chapters } } : undefined,
  );
  const usable = (rows || []).filter((q) => !free || usableAsFree(q));
  return usable.slice(0, count).map((q) => ({ ...q, book: q.book || source.book }));
}

// Bank questions for every rule of a set, rule by rule.
export async function drawBank(set) {
  const free = set.kind === 'test' && set.format === 'free';
  const groups = await Promise.all((set.sources || []).map((s) => drawSource(s, { free })));
  return groups.flat();
}

// ---- tests ----

// One test paper: the bank questions (as mc or free items), then the
// teacher's own questions.
export async function drawTestItems(set) {
  const rows = await drawBank(set);
  const bank = rows.map(set.format === 'free' ? freeFromQuestion : itemFromQuestion);
  return [...bank, ...(set.own_questions || [])].map(withSefer);
}

// The paper a student sits: the locked one, or a fresh draw.
export async function testItemsFor(set) {
  if (set.draw === 'fixed' && set.items?.length) return set.items.map(withSefer);
  return drawTestItems(set);
}

// ---- quizzes ----

// A test item (bank or own) as a QuizPlayer question. Short answers become a
// single "option" that is always asked as free response.
function asQuizQuestion(item, i) {
  if (item.type !== 'free') return { id: item.id ?? `own-${i}`, quiz_key: item.quiz_key ?? null, ...item };
  const q = { id: item.id ?? `own-${i}`, quiz_key: null, book: item.book ?? null, chapter: item.chapter ?? null, correct_index: 0, freeOnly: true };
  for (const code of ['en', 'es', 'he']) {
    if (item[`question_${code}`]) q[`question_${code}`] = item[`question_${code}`];
    if (item[`answer_${code}`]) q[`options_${code}`] = [item[`answer_${code}`]];
  }
  if (!q.options_en) q.options_en = q.options_he || q.options_es;
  if (!q.question_en) q.question_en = q.question_he || q.question_es;
  return q;
}

// The questions for one run of a library quiz.
export async function quizQuestionsFor(set) {
  if (set.draw === 'fixed' && set.items?.length) return set.items.map(asQuizQuestion);
  const rows = await drawBank(set);
  return [...rows, ...(set.own_questions || [])].map(asQuizQuestion);
}

// The QuizPlayer `quiz` object for a library quiz (assigned or previewed).
export function setQuiz(set, a) {
  return {
    label: set.title,
    displayLabel: set.title,
    loadQuestions: () => quizQuestionsFor(set),
    assignmentId: a?.id,
    mode: a?.mode || undefined,
    noRetry: a?.allow_retries === false,
  };
}

// ---- live games ----

// A live game needs options to tap, so short answers can't be played.
export const playsLive = (set) => (set.draw === 'fixed' && set.items?.length
  ? set.items.some((q) => q.type !== 'free')
  : (set.own_questions || []).some((q) => q.type !== 'free') || (set.format !== 'free' && (set.sources || []).length > 0));

// The multiple-choice questions of a library quiz or test.
export async function liveQuestionsFor(set) {
  const items = await testItemsFor(set);
  return items
    .filter((q) => q.type !== 'free' && q.options_en?.length > 1)
    .map((q, i) => ({ ...q, id: q.id ?? `${set.id}-${i}` }));
}

// ---- writing own questions ----

// An own question from the editor's fields, stored under the set's language
// (with an English copy so every player can show it).
export function ownQuestion({ type, question, options, correct, answer, source, book, chapter }, language) {
  const code = SUFFIX[language] || 'en';
  const item = { type };
  const put = (name, value) => {
    item[`${name}_${code}`] = value;
    if (code !== 'en') item[`${name}_en`] = value;
  };
  put('question', question.trim());
  if (type === 'mc') {
    const kept = options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
    put('options', kept.map((x) => x.o));
    item.correct_index = Math.max(0, kept.findIndex((x) => x.i === correct));
  } else {
    put('answer', answer.trim());
  }
  if (source?.trim()) put('source', source.trim());
  if (book) item.book = book;
  if (book && Number(chapter)) item.chapter = Number(chapter);
  return item;
}

// The editor's fields for an own question (for editing it again).
export function ownQuestionFields(item, language) {
  const code = SUFFIX[language] || 'en';
  const get = (name) => item[`${name}_${code}`] ?? item[`${name}_en`];
  const options = [...(get('options') || [])];
  while (options.length < 4) options.push('');
  return {
    type: item.type,
    question: get('question') || '',
    options,
    correct: item.correct_index ?? 0,
    answer: get('answer') || '',
    source: get('source') || '',
    book: item.book || '',
    chapter: item.chapter ? String(item.chapter) : '',
  };
}

// How many questions a set asks.
export function setSize(set) {
  if (set.draw === 'fixed' && set.items?.length) return set.items.length;
  return (set.sources || []).reduce((n, s) => n + (Number(s.count) || 0), 0) + (set.own_questions || []).length;
}

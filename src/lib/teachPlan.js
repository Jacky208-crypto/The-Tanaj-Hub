// Spreads a sefer over school days: one reading per lesson, with an optional
// review quiz every few lessons.

import { getBookById, parseChapters } from '../data/books';
import { bankQuizFor } from './library';

export const MAX_PLAN = 80; // assignments one plan can create

const hebrewDate = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' });

// Yom Tov and Jol Hamoed, by Hebrew date, including the second days kept
// outside Israel.
export function isYomTov(date) {
  const parts = Object.fromEntries(hebrewDate.formatToParts(date).map((p) => [p.type, p.value]));
  const day = Number(parts.day);
  switch (parts.month) {
    case 'Tishri': case 'Tishrei': return day <= 2 || day === 10 || (day >= 15 && day <= 23);
    case 'Nisan': return day >= 15 && day <= 22;
    case 'Sivan': return day === 6 || day === 7;
    default: return false;
  }
}

// "2026-12-27" → local midnight (new Date(text) would be UTC).
export function dayFrom(text) {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dateInput(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// A due day means "by the end of that day" locally.
export function endOfDay(text) {
  if (!text) return null;
  const d = dayFrom(text);
  d.setHours(23, 59);
  return d.toISOString();
}

// [3,4,5,9] → "3-5, 9"
export function chaptersText(list) {
  const runs = [];
  for (const c of list) {
    const last = runs[runs.length - 1];
    if (last && last[1] === c - 1) last[1] = c; else runs.push([c, c]);
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(', ');
}

//   { book, chapters: '' = all, start: 'YYYY-MM-DD', weekdays: [0-6], perLesson,
//     quizEvery: 0 = none, skipYomTov }
// Returns [{ kind: 'reading' | 'quiz', date: 'YYYY-MM-DD', chapters: 'a-b' }].
// A review quiz takes its own day, after the lessons it covers. Throws when the
// perakim don't parse.
export function buildPlan({ book, chapters, start, weekdays, perLesson, quizEvery, skipYomTov }) {
  const info = getBookById(book);
  if (!info || !start || !weekdays.length) return [];
  const list = chapters.trim()
    ? parseChapters(chapters, info.chapters)
    : Array.from({ length: info.chapters }, (_, i) => i + 1);

  const day = dayFrom(start);
  const nextDay = () => {
    while (!weekdays.includes(day.getDay()) || (skipYomTov && isYomTov(day))) day.setDate(day.getDate() + 1);
    const text = dateInput(day);
    day.setDate(day.getDate() + 1);
    return text;
  };

  const withQuiz = quizEvery > 0 && bankQuizFor(book);
  const out = [];
  let covered = [];
  let lessons = 0;
  for (let i = 0; i < list.length; i += perLesson) {
    const part = list.slice(i, i + perLesson);
    out.push({ kind: 'reading', date: nextDay(), chapters: chaptersText(part) });
    covered = [...covered, ...part];
    lessons += 1;
    const last = i + perLesson >= list.length;
    if (withQuiz && (lessons % quizEvery === 0 || last)) {
      out.push({ kind: 'quiz', date: nextDay(), chapters: chaptersText(covered) });
      covered = [];
    }
  }
  return out;
}

// One plan row as an assignment (see addAssignments in supabaseClient.js).
export function planAssignment(row, { book, classId, questionCount }) {
  const base = { classId, chapters: row.chapters, dueAt: endOfDay(row.date) };
  if (row.kind === 'reading') return { ...base, kind: 'reading', book };
  const { quizKey, multi } = bankQuizFor(book);
  return { ...base, kind: 'quiz', quizKey, book: multi ? book : '', questionCount };
}

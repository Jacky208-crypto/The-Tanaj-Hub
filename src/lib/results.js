// What a class's results (getClassResults) say about each student. Shared by
// the Results tab and the printed student reports.

import { RESULT_POINTS } from '../components/QuizReport';
import { isQuizKind } from './assignments';
import { bankQuizFor } from './library';
import { QUIZ_BOOKS, QUIZ_CHAPTERS } from '../data/books';

export const pctOf = (a) => (a.total ? Number(a.score) / a.total : 0);
export const pctText = (p) => `${Math.round(p * 100)}%`;

export const isOverdue = (a, now = Date.now()) => Boolean(a.due_at) && new Date(a.due_at).getTime() < now;

// Same instant, two formats ("…Z" and "…+00:00"), so compare times, not text.
export const isLate = (iso, a) => Boolean(a.due_at) && new Date(iso) > new Date(a.due_at);

// One student's attempts on one quiz assignment → best, tries, late.
export function summarize(attempts, assignment) {
  if (!attempts?.length) return null;
  const best = attempts.reduce((b, a) => (pctOf(a) > pctOf(b) ? a : b));
  // Attempts arrive oldest first.
  return { best, tries: attempts.length, late: isLate(attempts[0].created_at, assignment), pct: pctOf(best) };
}

// Points per perek, from the details of quiz attempts (questions without a
// perek, like teachers' own questions, are skipped).
export function perekStats(attempts) {
  const rows = new Map();
  for (const attempt of attempts) {
    for (const d of attempt.details || []) {
      if (!d.chapter || !(d.book || d.quiz_key)) continue;
      const key = `${d.book || d.quiz_key}|${d.chapter}`;
      const row = rows.get(key) || { key, book: d.book, quiz_key: d.quiz_key, chapter: d.chapter, asked: 0, missed: 0 };
      row.asked += 1;
      row.missed += 1 - (RESULT_POINTS[d.result] ?? 0);
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

// Everything one student did on `assignments`.
export function studentSummary({ attempts, responses }, assignments, userId) {
  const mine = attempts.filter((x) => x.user_id === userId);
  const answers = new Map(responses.filter((x) => x.user_id === userId).map((r) => [r.assignment_id, r]));
  const rows = assignments.map((a) => {
    const quiz = isQuizKind(a) ? summarize(mine.filter((x) => x.assignment_id === a.id), a) : null;
    const response = answers.get(a.id);
    const done = Boolean(isQuizKind(a) ? quiz : response);
    return { a, quiz, done, late: quiz ? quiz.late : Boolean(response) && isLate(response.done_at, a), overdue: !done && isOverdue(a) };
  });
  const scored = rows.filter((r) => r.quiz);
  return {
    rows,
    done: rows.filter((r) => r.done).length,
    late: rows.filter((r) => r.late).length,
    overdue: rows.filter((r) => r.overdue),
    average: scored.length ? scored.reduce((sum, r) => sum + r.quiz.pct, 0) / scored.length : null,
    perakim: perekStats(mine),
  };
}

// A practice quiz on one perek row, as addAssignment() fields, or null when
// the bank has nothing for it.
export function practiceFor(row, classId) {
  const base = { classId, kind: 'quiz', questionCount: 10, chapters: String(row.chapter) };
  if (QUIZ_CHAPTERS[row.quiz_key]) return { ...base, quizKey: row.quiz_key };
  if (QUIZ_BOOKS[row.quiz_key]?.includes(row.book)) return { ...base, quizKey: row.quiz_key, book: row.book };
  const bank = row.book && bankQuizFor(row.book);
  return bank ? { ...base, quizKey: bank.quizKey, book: bank.multi ? row.book : '' } : null;
}

import { QUIZ_BOOKS, QUIZ_CHAPTERS, bookLabel, getBookById, parseChapters } from '../data/books';

// Assignment kinds students answer with a quiz or test (their results have scores).
export const isQuizKind = (a) => !a.kind || a.kind === 'quiz' || a.kind === 'custom' || a.kind === 'test';

const SUFFIX = { english: 'en', spanish: 'es', hebrew: 'he' };

// A class's language, as its teacher picks it.
export const LANGUAGE_NAMES = { english: 'English', spanish: 'Español', hebrew: 'עברית' };

// A class question (supabase/classes_setup.sql section 13) in the shape
// QuizPlayer uses for quiz_questions (one language: the teacher's).
function asPlayerQuestion(q) {
  return {
    id: q.id, quiz_key: null, book: null, chapter: null,
    question_en: q.question, options_en: q.options, correct_index: q.correct_index,
  };
}

// The QuizPlayer `quiz` object for a "class questions" assignment.
export function customQuiz(a, questions, label) {
  return {
    label,
    quizKeys: [],
    fixedQuestions: questions.map(asPlayerQuestion),
    count: a.question_count || 10,
    assignmentId: a.id,
    mode: a.mode || undefined,
    noRetry: a.allow_retries === false,
  };
}

// The QuizPlayer `quiz` object for a teacher's assignment.
export function assignmentQuiz(a, label) {
  const quiz = {
    label,
    quizKeys: [a.quiz_key],
    count: a.question_count || 10,
    assignmentId: a.id,
    mode: a.mode || undefined,
    noRetry: a.allow_retries === false,
  };
  try {
    if (QUIZ_BOOKS[a.quiz_key] && a.book) {
      quiz.books = {
        [a.quiz_key]: { [a.book]: a.chapters ? parseChapters(a.chapters, getBookById(a.book).chapters) : [] },
      };
    } else if (QUIZ_CHAPTERS[a.quiz_key] && a.chapters) {
      quiz.chapters = { [a.quiz_key]: parseChapters(a.chapters, QUIZ_CHAPTERS[a.quiz_key]) };
    }
  } catch {
    // Chapters are checked when the teacher saves; if not, ask the whole quiz.
  }
  return quiz;
}

// The headline for an assignment of any kind.
//   quiz → "Bereshit"   reading → "Read Bereshit 12-15"   discussion → the question
//   test → the paper's title (`tests` = practice_tests rows, when loaded)
export function assignmentTitle(a, quizzes, t, language, tests = []) {
  if (a.set_id) return a.teacher_sets?.title || t('library.missingSet');
  if (a.kind === 'test') {
    const test = tests.find((x) => x.slug === a.test_slug);
    return test ? (test[`title_${SUFFIX[language]}`] || test.title_en) : a.test_slug;
  }
  if (a.kind === 'reading') {
    return t('classes.readingTitle', { ref: [bookLabel(a.book, language), a.chapters].filter(Boolean).join(' ') });
  }
  if (a.kind === 'discussion') return a.prompt;
  if (a.kind === 'custom') return t('classes.kindCustom');
  if (a.kind === 'map') return t('classes.mapTitle', { n: a.place_ids?.length ?? 0 });
  const quiz = quizzes.find((q) => q.key === a.quiz_key);
  return quiz ? (quiz[`label_${SUFFIX[language]}`] || quiz.label_en) : a.quiz_key;
}

// The first perek a reading/discussion points at (for "Open the text").
export function firstChapter(a) {
  const book = a.book && getBookById(a.book);
  if (!book) return null;
  try {
    return (a.chapters && parseChapters(a.chapters, book.chapters)[0]) || 1;
  } catch {
    return 1;
  }
}

// "10 questions · Yona · perakim 1-2 · Multiple choice · One try"
//   test → "Full test · 40 questions · 60 min · One try"
export function assignmentSummary(a, t, language, tests = []) {
  if (a.set_id) {
    const set = a.teacher_sets;
    return [
      t(a.kind === 'test' ? 'classes.kindTest' : 'classes.kindQuiz'),
      t('library.fromLibrary'),
      a.kind === 'test' && set && (set.minutes ? t('tests.minutes', { n: set.minutes }) : t('tests.untimed')),
      a.kind === 'quiz' && a.mode === 'choice' && t('quizPlayer.modeChoice'),
      a.kind === 'quiz' && a.mode === 'free' && t('quizPlayer.modeFree'),
      a.allow_retries === false && t('classes.oneTry'),
    ].filter(Boolean).join(' · ');
  }
  if (a.kind === 'test') {
    const test = tests.find((x) => x.slug === a.test_slug);
    return [
      t('classes.kindTest'),
      test && t('tests.questions', { n: test.questions.length }),
      test && (test.minutes ? t('tests.minutes', { n: test.minutes }) : t('tests.untimed')),
      a.allow_retries === false && t('classes.oneTry'),
    ].filter(Boolean).join(' · ');
  }
  if (a.kind === 'reading') return t('classes.kindReading');
  if (a.kind === 'map') return a.prompt ? `${t('classes.kindMap')} · ${a.prompt}` : t('classes.kindMap');
  if (a.kind === 'discussion') {
    const ref = [a.book && bookLabel(a.book, language), a.chapters].filter(Boolean).join(' ');
    return [t('classes.kindDiscussion'), ref].filter(Boolean).join(' · ');
  }
  return [
    t('classes.nQuestions', { n: a.question_count || 10 }),
    a.book && bookLabel(a.book, language),
    a.chapters && t('classes.chaptersShort', { c: a.chapters }),
    a.mode === 'choice' && t('quizPlayer.modeChoice'),
    a.mode === 'free' && t('quizPlayer.modeFree'),
    a.allow_retries === false && t('classes.oneTry'),
  ].filter(Boolean).join(' · ');
}

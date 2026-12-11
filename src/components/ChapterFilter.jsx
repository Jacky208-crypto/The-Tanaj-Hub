import { useState } from 'react';
import { QUIZ_CHAPTERS, QUIZ_BOOKS, getBookById, bookLabel, parseChapters } from '../data/books';
import { pick } from '../lib/content';
import styles from './ChapterFilter.module.css';

// The perakim picker used by the exam builder: single-book quizzes get a perakim
// box ("1-20, 24-28"); multi-book ones (Neviim Ajaronim…) first pick books, then
// perakim. `build()` returns {chapters, books} for getRandomQuestions, or throws
// an Error whose message is already translated.
export function useChapterFilter({ quizzes, selectedKeys, language, t }) {
  const [text, setText] = useState({}); // quiz key or "quizKey/bookId" → "1-20, 24-28"
  const [picked, setPicked] = useState({}); // quiz key → [book ids]
  const [error, setError] = useState(null);

  const selected = (quizzes || []).filter((q) => selectedKeys.includes(q.key));
  const single = selected.filter((q) => QUIZ_CHAPTERS[q.key]);
  const multi = selected.filter((q) => QUIZ_BOOKS[q.key]);

  const parse = (field, label, max) => {
    try {
      return parseChapters(text[field]?.trim() ?? '', max);
    } catch (e) {
      throw new Error(t('quiz.chaptersInvalid', { book: label, part: e.message, n: max }));
    }
  };

  const build = () => {
    const chapters = {};
    const books = {};
    try {
      for (const q of single) {
        const list = parse(q.key, pick(q, 'label', language), QUIZ_CHAPTERS[q.key]);
        if (list.length) chapters[q.key] = list;
      }
      for (const q of multi) {
        const list = picked[q.key] ?? [];
        if (!list.length) continue;
        books[q.key] = Object.fromEntries(list.map((b) =>
          [b, parse(`${q.key}/${b}`, bookLabel(b, language), getBookById(b).chapters)]));
      }
    } catch (e) {
      setError(e.message);
      throw e;
    }
    setError(null);
    return { chapters, books };
  };

  const toggleBook = (quizKey, bookId) => {
    setPicked((prev) => {
      const list = prev[quizKey] ?? [];
      return { ...prev, [quizKey]: list.includes(bookId) ? list.filter((b) => b !== bookId) : [...list, bookId] };
    });
    setError(null);
  };

  const row = (field, label, max) => (
    <label key={field} className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <input
        className={styles.input}
        value={text[field] ?? ''}
        placeholder={t('quiz.chaptersAll', { n: max })}
        onChange={(e) => { setText((prev) => ({ ...prev, [field]: e.target.value })); setError(null); }}
        dir="ltr"
      />
    </label>
  );

  const node = (single.length || multi.length) ? (
    <div className={styles.box}>
      <p className={styles.title}>{t('quiz.chaptersTitle')}</p>
      <p className={styles.hint}>{t('quiz.chaptersHint')}</p>
      {single.map((q) => row(q.key, pick(q, 'label', language), QUIZ_CHAPTERS[q.key]))}
      {multi.map((q) => {
        const list = picked[q.key] ?? [];
        return (
          <div key={q.key} className={styles.group}>
            <p className={styles.title}>{pick(q, 'label', language)}</p>
            <p className={styles.hint}>{t('quiz.booksHint')}</p>
            <div className={styles.chips}>
              {QUIZ_BOOKS[q.key].map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={list.includes(b)}
                  className={`${styles.chip} ${list.includes(b) ? styles.chipOn : ''}`}
                  onClick={() => toggleBook(q.key, b)}
                >
                  {bookLabel(b, language)}
                </button>
              ))}
            </div>
            {QUIZ_BOOKS[q.key].filter((b) => list.includes(b))
              .map((b) => row(`${q.key}/${b}`, bookLabel(b, language), getBookById(b).chapters))}
          </div>
        );
      })}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  ) : null;

  return { node, build };
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Worksheet from '../components/Worksheet';
import { useLanguage } from '../context/LanguageContext';
import { getQuizzes, getRandomQuestions, pick } from '../lib/content';
import { translator } from '../lib/translate';
import { usePageTitle } from '../lib/pageTitle';
import styles from '../components/Worksheet.module.css';

const LANGUAGES = [
  { id: 'english', label: 'English' },
  { id: 'spanish', label: 'Español' },
  { id: 'hebrew', label: 'עברית' },
];
// Extra questions fetched so free-response mode can drop the ones that only
// make sense with options in front of you.
const SPARE = 10;
const NEEDS_OPTIONS = /\b(of|from) (the following|these|them)\b|\bwhich one of\b/i;

const parseJson = (text) => {
  try { return text ? JSON.parse(text) : undefined; } catch { return undefined; }
};

// "Print quiz": a printable A4 version of a custom quiz built on /quiz, open
// to everyone. The quiz settings travel in the URL so a refresh keeps them.
// With `exam` it prints an exam simulator paper (/tests/exam/print): longer,
// no books chosen means all of them, and the time limit is shown on the paper.
export default function QuizPrint({ exam = false }) {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const [quizzes, setQuizzes] = useState([]);
  const [pool, setPool] = useState(null);
  const [round, setRound] = useState(0); // "New questions"
  const [error, setError] = useState(false);

  const pickedKeys = (params.get('quizzes') || '').split(',').filter(Boolean);
  const quizKeys = exam && !pickedKeys.length ? quizzes.map((q) => q.key) : pickedKeys;
  const count = Math.min(Math.max(Number(params.get('count')) || (exam ? 35 : 10), 1), exam ? 60 : 50);
  const spare = exam ? Math.ceil(count / 2) + 5 : SPARE;
  const minutes = exam ? Number(params.get('minutes')) || 0 : 0;
  const chapters = parseJson(params.get('chapters'));
  const books = parseJson(params.get('books'));
  const types = (params.get('types') || '').split(',').filter(Boolean);
  const format = params.get('format') === 'free' ? 'free' : 'mc';
  const showKey = params.get('key') !== '0';
  const langs = useMemo(() => {
    const picked = (params.get('langs') || '').split(',').filter((l) => LANGUAGES.some((x) => x.id === l));
    return picked.length ? picked : [language];
  }, [params, language]);

  // What the database is asked for; a change here draws new questions.
  const requestKey = JSON.stringify([quizKeys, count, chapters, books, types, round]);

  useEffect(() => {
    getQuizzes().then((q) => setQuizzes(q || []))
      // An exam on every book can't be drawn without the list of quizzes.
      .catch(() => { if (exam) setError(true); });
  }, [exam]);

  useEffect(() => {
    if (!quizKeys.length) return undefined;
    let active = true;
    setPool(null);
    setError(false);
    getRandomQuestions(quizKeys, count + spare, chapters, books, types)
      .then((rows) => { if (active) setPool(rows || []); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
    // requestKey stands in for the parsed settings above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const questions = useMemo(() => {
    if (!pool) return null;
    const usable = format === 'free' ? pool.filter((q) => !NEEDS_OPTIONS.test(q.question_en || '')) : pool;
    return usable.slice(0, count);
  }, [pool, format, count]);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) next.set(k, v);
    setParams(next, { replace: true });
  };

  const toggleLanguage = (id) => {
    const on = langs.includes(id);
    if (on && langs.length === 1) return; // at least one language
    update({ langs: (on ? langs.filter((l) => l !== id) : [...langs, id]).join(',') });
  };

  const labels = pickedKeys.map((k) => quizzes.find((q) => q.key === k)).filter(Boolean)
    .map((q) => pick(q, 'label', langs[0]));
  const title = labels.length ? labels.join(', ') : exam ? translator(langs[0])('tests.examTitle') : t('a11y.customQuiz');
  usePageTitle(t('quiz.printTitle', { name: title }));

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <div className={`${styles.toolbar} ${styles.noPrint}`}>
          <button className={styles.back} onClick={() => navigate(exam ? '/tests' : '/quiz')}>{t(exam ? 'tests.backToTests' : 'quiz.back')}</button>

          <div className={styles.toolbarRow} role="group" aria-label={t('quiz.printFormat')}>
            <span className={styles.toolbarLabel}>{t('quiz.printFormat')}</span>
            {['mc', 'free'].map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                className={`${styles.chip} ${format === f ? styles.chipOn : ''}`}
                onClick={() => update({ format: f })}
              >
                {t(f === 'mc' ? 'quiz.formatMultipleChoice' : 'quiz.formatFreeResponse')}
              </button>
            ))}
          </div>

          <div className={styles.toolbarRow} role="group" aria-label={t('quiz.printLanguages')}>
            <span className={styles.toolbarLabel}>{t('quiz.printLanguages')}</span>
            {LANGUAGES.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={langs.includes(l.id)}
                className={`${styles.chip} ${langs.includes(l.id) ? styles.chipOn : ''}`}
                onClick={() => toggleLanguage(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>

          <div className={styles.toolbarRow}>
            <label className={styles.check}>
              <input type="checkbox" checked={showKey} onChange={(e) => update({ key: e.target.checked ? '1' : '0' })} />
              {t('quiz.printAnswerKey')}
            </label>
            <button className={styles.secondary} onClick={() => setRound((r) => r + 1)}>
              {t('classes.newQuestions')}
            </button>
            <button className={styles.primary} onClick={() => window.print()} disabled={!questions?.length}>
              {t('classes.print')}
            </button>
          </div>
        </div>

        {!exam && !quizKeys.length && <p className={styles.note}>{t('quiz.printNoQuiz')}</p>}
        {error && <div className={styles.error}>{t('classes.errGeneric')}</div>}
        {(exam || quizKeys.length > 0) && !error && !questions && <p className={styles.note}>{t('content.loading')}</p>}
        {questions && !questions.length && <p className={styles.note}>{t('quiz.printEmpty')}</p>}
        {questions?.length > 0 && (
          <Worksheet
            title={title}
            subtitle={minutes ? translator(langs[0])('tests.minutes', { n: minutes }) : undefined}
            questions={questions}
            languages={langs}
            format={format}
            showKey={showKey}
          />
        )}
      </div>
    </div>
  );
}

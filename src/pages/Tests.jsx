import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { getPracticeTests, getQuizzes, pick } from '../lib/content';
import { LANGUAGES } from '../lib/tests';
import { usePageTitle } from '../lib/pageTitle';
import ContentStatus from '../components/ContentStatus';
import styles from './Tests.module.css';

const COUNTS = [20, 35, 50];
const TIMES = [30, 60, 0]; // minutes; 0 = untimed

// Ready-made practice papers, plus an exam simulator that draws a full-length
// multiple-choice exam from the question bank.
export default function Tests() {
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  usePageTitle(t('tests.title'));
  const [tests, setTests] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const [langs, setLangs] = useState([language]);
  const [books, setBooks] = useState([]);
  const [count, setCount] = useState(35);
  const [minutes, setMinutes] = useState(60);

  useEffect(() => {
    let active = true;
    Promise.all([getPracticeTests(), getQuizzes()])
      .then(([tt, qq]) => { if (active) { setTests(tt); setQuizzes(qq || []); } })
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [reload]);

  const toggle = (list, setList, value, keepOne) => {
    const on = list.includes(value);
    if (on && keepOne && list.length === 1) return;
    setList(on ? list.filter((x) => x !== value) : [...list, value]);
  };
  const langParam = `langs=${langs.join(',')}`;

  const startExam = () => {
    const q = new URLSearchParams({ count: String(count), minutes: String(minutes), langs: langs.join(',') });
    if (books.length) q.set('quizzes', books.join(','));
    navigate(`/tests/exam?${q}`);
  };

  const chip = (on, onClick, label, key) => (
    <button key={key} type="button" aria-pressed={on} className={`${styles.chip} ${on ? styles.chipOn : ''}`} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <div className={styles.inner}>
        <button className={styles.back} onClick={() => navigate('/quiz')}>{t('tests.backToQuiz')}</button>
        <h1 className={styles.title}>{t('tests.title')}</h1>
        <p className={styles.lead}>{t('tests.lead')}</p>

        <div className={styles.row} role="group" aria-label={t('tests.languages')}>
          <span className={styles.rowLabel}>{t('tests.languages')}</span>
          {LANGUAGES.map((l) => chip(langs.includes(l.id), () => toggle(langs, setLangs, l.id, true), l.label, l.id))}
        </div>

        <h2 className={styles.subtitle}>{t('tests.readyMade')}</h2>
        {!tests && <ContentStatus error={error} onRetry={() => { setError(null); setReload((r) => r + 1); }} />}
        {tests && !tests.length && <p className={styles.note}>{t('tests.none')}</p>}
        <div className={styles.cards}>
          {tests?.map((test) => (
            <div key={test.slug} className={styles.card}>
              <span className={styles.badge}>{t(`tests.track_${test.track}`)}{test.year ? ` · ${test.year}` : ''}</span>
              <h3 className={styles.cardTitle}>{pick(test, 'title', language)}</h3>
              <p className={styles.cardText}>{pick(test, 'description', language)}</p>
              <p className={styles.meta}>
                {t('tests.questions', { n: test.questions.length })}
                {test.minutes ? ` · ${t('tests.minutes', { n: test.minutes })}` : ` · ${t('tests.untimed')}`}
              </p>
              <div className={styles.cardActions}>
                <button className={styles.primary} onClick={() => navigate(`/tests/${test.slug}?${langParam}`)}>{t('tests.start')}</button>
                <button className={styles.secondary} onClick={() => navigate(`/tests/${test.slug}/print?${langParam}`)}>{t('tests.print')}</button>
              </div>
            </div>
          ))}
        </div>

        <h2 className={styles.subtitle}>{t('tests.simulator')}</h2>
        <div className={styles.builder}>
          <p className={styles.note}>{t('tests.simulatorHint')}</p>
          <p className={styles.rowLabel}>{t('tests.books')}</p>
          <div className={styles.chips}>
            {quizzes.map((q) => chip(books.includes(q.key), () => toggle(books, setBooks, q.key), pick(q, 'label', language), q.key))}
          </div>
          <div className={styles.row}>
            <span className={styles.rowLabel}>{t('tests.numberOfQuestions')}</span>
            {COUNTS.map((n) => chip(count === n, () => setCount(n), n, n))}
          </div>
          <div className={styles.row}>
            <span className={styles.rowLabel}>{t('tests.timeLimit')}</span>
            {TIMES.map((m) => chip(minutes === m, () => setMinutes(m), m ? t('tests.minutes', { n: m }) : t('tests.untimed'), m))}
          </div>
          <button className={styles.primary} onClick={startExam}>{t('tests.startExam')}</button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { getPracticeTests, getQuizzes, pick } from '../lib/content';
import { LANGUAGES } from '../lib/tests';
import { QUESTION_TYPES } from '../data/questionTypes';
import { usePageTitle } from '../lib/pageTitle';
import { useChapterFilter } from '../components/ChapterFilter';
import ContentStatus from '../components/ContentStatus';
import styles from './Tests.module.css';

const COUNT_MIN = 20;
const COUNT_MAX = 60;
const TIME_MIN = 10;
const TIME_MAX = 80;
const TIME_STEP = 5;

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
  const [types, setTypes] = useState([]); // question type ids (none = all)
  const [count, setCount] = useState(35);
  const [minutes, setMinutes] = useState(60);
  const [untimed, setUntimed] = useState(false);
  const [format, setFormat] = useState('mc'); // 'mc' | 'free'
  const filter = useChapterFilter({ quizzes, selectedKeys: books, language, t });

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

  const startExam = (print = false) => {
    let picked;
    try { picked = filter.build(); } catch { return; } // the message shows under the perakim boxes
    const q = new URLSearchParams({ count: String(count), minutes: String(untimed ? 0 : minutes), langs: langs.join(','), format });
    if (books.length) q.set('quizzes', books.join(','));
    if (Object.keys(picked.chapters).length) q.set('chapters', JSON.stringify(picked.chapters));
    if (Object.keys(picked.books).length) q.set('books', JSON.stringify(picked.books));
    if (types.length) q.set('types', types.join(','));
    navigate(`/tests/exam${print ? '/print' : ''}?${q}`);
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
          {filter.node}
          <p className={styles.rowLabel}>{t('quiz.typesTitle')}</p>
          <p className={styles.note}>{t('quiz.typesHint')}</p>
          <div className={styles.chips} role="group" aria-label={t('quiz.typesTitle')}>
            {QUESTION_TYPES.map((qt) => chip(types.includes(qt.id), () => toggle(types, setTypes, qt.id), pick(qt, 'label', language), qt.id))}
          </div>
          <div className={styles.row} role="group" aria-label={t('quiz.printFormat')}>
            <span className={styles.rowLabel}>{t('quiz.printFormat')}</span>
            {chip(format === 'mc', () => setFormat('mc'), t('quiz.formatMultipleChoice'), 'mc')}
            {chip(format === 'free', () => setFormat('free'), t('quiz.formatFreeResponse'), 'free')}
          </div>
          <label className={styles.sliderRow}>
            <span className={styles.rowLabel}>{t('tests.numberOfQuestions')}</span>
            <input type="range" min={COUNT_MIN} max={COUNT_MAX} step={1} value={count} onChange={(e) => setCount(Number(e.target.value))} />
            <output className={styles.sliderValue}>{count}</output>
          </label>
          <label className={styles.sliderRow}>
            <span className={styles.rowLabel}>{t('tests.timeLimit')}</span>
            <input type="range" min={TIME_MIN} max={TIME_MAX} step={TIME_STEP} value={minutes} disabled={untimed} onChange={(e) => setMinutes(Number(e.target.value))} />
            <output className={styles.sliderValue}>{untimed ? t('tests.untimed') : t('tests.minutes', { n: minutes })}</output>
          </label>
          <div className={styles.row}>
            {chip(untimed, () => setUntimed((u) => !u), t('tests.untimed'), 'untimed')}
          </div>
          <div className={styles.cardActions}>
            <button className={styles.primary} onClick={() => startExam()}>{t('tests.startExam')}</button>
            <button className={styles.secondary} onClick={() => startExam(true)}>{t('tests.print')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

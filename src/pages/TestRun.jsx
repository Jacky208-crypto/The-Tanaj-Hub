import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import TestPlayer from '../components/TestPlayer';
import ContentStatus from '../components/ContentStatus';
import { useLanguage } from '../context/LanguageContext';
import { getPracticeTests, getQuizzes, getRandomQuestions, pick } from '../lib/content';
import { LANGUAGES, itemFromQuestion, freeFromQuestion, usableAsFree, withSefer } from '../lib/tests';
import { QUESTION_TYPE_IDS } from '../data/questionTypes';
import { accountSuffix, getSet, saveQuizAttempt } from '../lib/supabaseClient';
import { testItemsFor } from '../lib/library';
import { usePageTitle } from '../lib/pageTitle';
import styles from './Tests.module.css';

const readJson = (key) => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};

// Runs one test: a ready-made paper (/tests/:slug), a teacher's library test
// (/tests/custom/:setId) or a simulator exam drawn from the question bank
// (/tests/exam?count=35&minutes=60&quizzes=…).
// With ?assignment=<id> it is a class assignment: the result is saved for the
// teacher and "back" returns to Your classes.
export default function TestRun() {
  const { slug, setId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { language, t } = useLanguage();
  const [setup, setSetup] = useState(null); // {title, items, minutes}
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0); // "Try again" draws a new exam
  const isExam = !setId && slug === 'exam';
  const assignmentId = isExam ? null : params.get('assignment');
  const [saveState, setSaveState] = useState(null); // saving → saved | error

  const langs = (params.get('langs') || '').split(',').filter((l) => LANGUAGES.some((x) => x.id === l));
  const languages = langs.length ? langs : [language];
  const count = Math.min(Math.max(Number(params.get('count')) || 35, 5), 100);
  const minutes = Number(params.get('minutes')) || null;
  const quizKeys = (params.get('quizzes') || '').split(',').filter(Boolean);
  const parseJson = (v) => { try { return v ? JSON.parse(v) : undefined; } catch { return undefined; } };
  const chapters = parseJson(params.get('chapters'));
  const books = parseJson(params.get('books'));
  const types = (params.get('types') || '').split(',').filter((id) => QUESTION_TYPE_IDS.includes(id));
  const free = params.get('format') === 'free';
  // Unfinished answers belong to whoever opened the test.
  const [account] = useState(accountSuffix);
  const storageKey = (isExam
    ? `test:exam:${params.toString()}`
    : `test:${setId ? `set:${setId}` : slug}${assignmentId ? `:${assignmentId}` : ''}`) + account;
  usePageTitle(setup ? setup.title : null);

  useEffect(() => {
    let active = true;
    setSetup(null);
    setError(null);
    const done = (s) => { if (active) setSetup(s); };
    const fail = (e) => { if (active) setError(e.message || 'error'); };
    if (setId) {
      getSet(setId).then((set) => {
        if (!set) return fail(new Error(t('tests.notFound')));
        const base = { title: set.title, minutes: set.minutes };
        // Resume the same random draw after a refresh.
        const savedItems = readJson(`${storageKey}:items`);
        if (set.draw === 'random' && savedItems && readJson(storageKey)) {
          return done({ ...base, items: savedItems.map(withSefer) });
        }
        return testItemsFor(set).then((items) => {
          if (!items.length) return fail(new Error(t('tests.noQuestions')));
          if (set.draw === 'random') {
            try { localStorage.setItem(`${storageKey}:items`, JSON.stringify(items)); } catch { /* ignore */ }
          }
          return done({ ...base, items });
        });
      }).catch(fail);
    } else if (!isExam) {
      getPracticeTests().then((rows) => {
        const row = rows.find((r) => r.slug === slug);
        if (!row) return fail(new Error(t('tests.notFound')));
        return done({
          title: pick(row, 'title', language),
          titleEn: pick(row, 'title', 'english'),
          items: row.questions.map(withSefer),
          minutes: row.minutes,
        });
      }).catch(fail);
    } else {
      // Resume the same exam after a refresh; otherwise draw a new one.
      const savedItems = readJson(`${storageKey}:items`);
      if (savedItems && readJson(storageKey)) {
        done({ title: t('tests.examTitle'), items: savedItems.map(withSefer), minutes });
      } else {
        (quizKeys.length ? Promise.resolve(quizKeys) : getQuizzes().then((q) => q.map((x) => x.key)))
          // Free response drops questions that need the options, so draw extra.
          .then((keys) => getRandomQuestions(keys, free ? Math.ceil(count * 1.5) + 5 : count, chapters, books, types))
          .then((rows) => {
            const items = free
              ? (rows || []).filter(usableAsFree).slice(0, count).map(freeFromQuestion).map(withSefer)
              : (rows || []).map(itemFromQuestion).map(withSefer);
            if (!items.length) return fail(new Error(t('tests.noQuestions')));
            try { localStorage.setItem(`${storageKey}:items`, JSON.stringify(items)); } catch { /* ignore */ }
            return done({ title: t('tests.examTitle'), items, minutes });
          }).catch(fail);
      }
    }
    return () => { active = false; };
    // The settings come from the URL; attempt redraws the exam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, setId, params.toString(), attempt]);

  const restart = () => {
    try { localStorage.removeItem(`${storageKey}:items`); localStorage.removeItem(storageKey); } catch { /* ignore */ }
    setAttempt((a) => a + 1);
  };

  const exit = () => navigate(assignmentId ? '/my-classes' : setId ? '/teach/library' : '/tests');
  const saveResult = ({ score, total, mode, details }) => {
    if (!assignmentId) return;
    setSaveState('saving');
    saveQuizAttempt({ quizLabel: setup.titleEn || setup.title, score, total, mode, details, assignmentId })
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('error'));
  };

  if (error) {
    return (
      <div className={styles.page}><div className={styles.inner}>
        <button className={styles.back} onClick={exit}>{assignmentId ? t('classes.backToClasses') : t('tests.backToTests')}</button>
        <p className={styles.note}>{error}</p>
      </div></div>
    );
  }
  if (!setup) {
    return <div className={styles.page}><div className={styles.inner}><ContentStatus error={null} /></div></div>;
  }
  return (
    <div className={styles.page} dir={language === 'hebrew' ? 'rtl' : 'ltr'}>
      <TestPlayer
        key={attempt}
        title={setup.title}
        items={setup.items}
        minutes={setup.minutes}
        languages={languages}
        storageKey={storageKey}
        onExit={exit}
        onRestart={assignmentId ? undefined : restart}
        exitLabel={assignmentId ? t('classes.backToClasses') : undefined}
        onResult={assignmentId ? saveResult : undefined}
        saveNote={saveState && t(`tests.save_${saveState}`)}
      />
    </div>
  );
}
